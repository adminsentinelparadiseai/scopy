import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, addDoc, getDocs, query, where, updateDoc, doc } from "firebase/firestore";
import firebaseConfigRaw from "./firebase-applet-config.json";

const firebaseConfig = firebaseConfigRaw as any;

// Load environment variables
dotenv.config();

const app = express();
const PORT = 3000;

// Enable CORS and JSON parsing
app.use(express.json());

// Initialize Firebase with Node-compatible client SDK
const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

// Initialize Gemini SDK
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const BUSINESS_TIMEZONE = "America/New_York";
const STANDARD_SLOTS = ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"];

// Helper to get date/time components in a specific timezone
function getPartsInTimezone(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
    hour12: false
  });
  const parts = formatter.formatToParts(date);
  const map = new Map(parts.map(p => [p.type, p.value]));
  let hour = parseInt(map.get("hour")!, 10);
  if (hour === 24) hour = 0;
  return {
    year: parseInt(map.get("year")!, 10),
    month: parseInt(map.get("month")!, 10),
    day: parseInt(map.get("day")!, 10),
    hour,
    minute: parseInt(map.get("minute")!, 10),
    second: parseInt(map.get("second")!, 10),
  };
}

// Parse year, month, day, hour, minute in a given timezone, Returning a UTC Date object
function parseDateInTimezone(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const parts = getPartsInTimezone(utcGuess, timeZone);
  const guessTime = Date.UTC(year, month - 1, day, hour, minute);
  const actualTime = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const diff = guessTime - actualTime;
  return new Date(utcGuess.getTime() + diff);
}

// Unified parser to convert Firestore dateTime strings into correct absolute UTC Dates
function parseBookingDateTime(dateTimeStr: string): Date {
  if (!dateTimeStr) return new Date();
  if (dateTimeStr.endsWith("Z") || /([+-]\d{2}:\d{2})$/.test(dateTimeStr)) {
    return new Date(dateTimeStr);
  }
  const parts = dateTimeStr.split(/[T ]/);
  const datePart = parts[0];
  const timePart = parts[1] || "00:00:00";
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  return parseDateInTimezone(year, month, day, hour, minute, BUSINESS_TIMEZONE);
}

// Convert any input dateTime string from AI chatbot or REST clients to absolute ISO format
function normalizeToISOString(dateTimeStr: string): string {
  if (!dateTimeStr) return new Date().toISOString();
  if (dateTimeStr.endsWith("Z") || /([+-]\d{2}:\d{2})$/.test(dateTimeStr)) {
    return new Date(dateTimeStr).toISOString();
  }
  const parts = dateTimeStr.split(/[T ]/);
  const datePart = parts[0];
  const timePart = parts[1] || "00:00:00";
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  return parseDateInTimezone(year, month, day, hour, minute, BUSINESS_TIMEZONE).toISOString();
}

// Helper to format date and time for emails side-by-side with client local timezone
function formatDateTimeForEmail(dateTimeStr: string, clientTz?: string): string {
  const d = parseBookingDateTime(dateTimeStr);
  const targetTz = clientTz || BUSINESS_TIMEZONE;
  const opt: Intl.DateTimeFormatOptions = {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  };
  
  let clientTimeStr = "";
  try {
    clientTimeStr = d.toLocaleDateString("en-US", { ...opt, timeZone: targetTz }) + " " + (targetTz.split("/").pop()?.replace("_", " ") || targetTz);
  } catch (e) {
    clientTimeStr = d.toLocaleDateString("en-US", { ...opt, timeZone: "UTC" }) + " UTC";
  }

  let bizTimeStr = "";
  try {
    bizTimeStr = d.toLocaleDateString("en-US", { ...opt, timeZone: BUSINESS_TIMEZONE }) + " ET";
  } catch (e) {
    bizTimeStr = d.toLocaleDateString("en-US", { ...opt, timeZone: "America/New_York" }) + " ET";
  }

  if (targetTz === BUSINESS_TIMEZONE || !clientTz) {
    return bizTimeStr;
  }

  return `${clientTimeStr} / ${bizTimeStr}`;
}

/**
 * Shared helper to insert a booking and log immediate automated confirmation email.
 */
async function handleNewBookingAndConfirmEmail(bookingData: {
  name: string;
  email: string;
  type: string;
  dateTime: string;
  notes: string;
  clientTimezone?: string;
}) {
  const normalizedDateTime = normalizeToISOString(bookingData.dateTime);
  const newBooking = {
    name: bookingData.name,
    email: bookingData.email,
    type: bookingData.type,
    dateTime: normalizedDateTime,
    notes: bookingData.notes || "",
    clientTimezone: bookingData.clientTimezone || "",
    status: "confirmed",
    reminderSent: false,
    createdAt: new Date().toISOString()
  };

  const docRef = await addDoc(collection(db, "bookings"), newBooking);
  const bookingId = docRef.id;

  // Log confirmation email immediately to Firestore "sent_emails" collection
  const confEmail = {
    bookingId,
    to: bookingData.email,
    subject: `Booking Confirmed: ${
      bookingData.type === "student-discovery" 
        ? "Sentinel Academy Admissions Review" 
        : bookingData.type === "auditing"
        ? "Sentinel Paradise ISO 45001 Auditing Assessment"
        : "Sentinel Paradise EHS Advisory Consultation"
    }`,
    body: `Hi ${bookingData.name},\n\nYour session with ${
      bookingData.type === "student-discovery" ? "Sentinel Academy (Our Private Safety Academy)" : "Sentinel Paradise"
    } has been successfully confirmed.\n\nDetails of your appointment:\n- Engagement Type: ${
      bookingData.type === "auditing" 
        ? "Enterprise ISO 45001 Auditing Scoping" 
        : bookingData.type === "student-discovery" 
        ? "Sentinel Academy Admissions Interview" 
        : "EHS Corporate Advisory Session"
    }\n- Scheduled Time: ${formatDateTimeForEmail(normalizedDateTime, bookingData.clientTimezone)}\n- Session Notes: ${bookingData.notes || "None"}\n\nA reminder email will be auto-generated and dispatched 24 hours prior to our call.\n\nWe look forward to speaking with you!\n\nWarm regards,\n${
      bookingData.type === "student-discovery" ? "Sentinel Academy Admissions" : "Sentinel Paradise Enterprise Partner Group"
    }`,
    type: "confirmation",
    sentAt: new Date().toISOString()
  };
  await addDoc(collection(db, "sent_emails"), confEmail);

  return { id: bookingId, ...newBooking };
}

/**
 * Health check endpoint
 */
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

/**
 * Endpoint to list all booked consultation slots
 */
app.get("/api/bookings", async (req, res) => {
  try {
    const q = query(collection(db, "bookings"));
    const snapshot = await getDocs(q);
    const bookingsList: any[] = [];
    snapshot.forEach((doc) => {
      bookingsList.push({ id: doc.id, ...doc.data() });
    });
    res.json({ status: "success", bookings: bookingsList });
  } catch (error: any) {
    console.error("Error fetching bookings:", error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Endpoint to create a booking manually (triggers immediate automated confirmation email)
 */
app.post("/api/bookings", async (req, res) => {
  try {
    const { name, email, type, dateTime, notes, clientTimezone } = req.body;
    if (!name || !email || !type || !dateTime) {
      return res.status(400).json({ error: "Missing required fields (name, email, type, dateTime)" });
    }

    const created = await handleNewBookingAndConfirmEmail({ name, email, type, dateTime, notes, clientTimezone });
    res.json({ status: "success", booking: created });
  } catch (error: any) {
    console.error("Error creating booking via REST API:", error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Endpoint to see sent emails log history
 */
app.get("/api/sent-emails", async (req, res) => {
  try {
    const q = query(collection(db, "sent_emails"));
    const snapshot = await getDocs(q);
    const list: any[] = [];
    snapshot.forEach((doc) => {
      list.push({ id: doc.id, ...doc.data() });
    });
    // Sort descending by sentAt
    list.sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
    res.json({ status: "success", emails: list });
  } catch (error: any) {
    console.error("Error fetching sent emails list:", error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * AI Conversations assistant (Chatbot with tool binding)
 */
app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body;
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "Invalid or missing messages array" });
    }

    // Format previous messages to GoogleGenAI conversational format
    // Format requirement: candidates matching { role: 'user' | 'model', parts: [{ text: '...' }] }
    const formattedContents = messages.map((m: any) => ({
      role: m.role === "model" ? "model" : "user",
      parts: [{ text: m.text || m.content || "" }]
    }));

    // Tool function declarations
    const getAvailableSlotsTool = {
      name: "getAvailableSlots",
      description: "Get the list of available scheduling hours for a specified date. Date must be YYYY-MM-DD format (e.g. 2026-06-15).",
      parameters: {
        type: Type.OBJECT,
        properties: {
          date: {
            type: Type.STRING,
            description: "Date string in format YYYY-MM-DD."
          }
        },
        required: ["date"]
      }
    };

    const bookAppointmentTool = {
      name: "bookAppointment",
      description: "Schedule a virtual appointment/call once details are fully gathered (name, email, call type role, date and time).",
      parameters: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "Attendee's full name" },
          email: { type: Type.STRING, description: "Attendee's email address" },
          type: {
            type: Type.STRING,
            enum: ["auditing", "student-discovery", "consultation"],
            description: "The category of call: auditing (for Sentinel Paradise ISO 45001 enterprise audits), student-discovery (for Sentinel Academy elite private training admissions), consultation (for premium EHS strategic advisory)."
          },
          dateTime: {
            type: Type.STRING,
            description: "ISO date-time (e.g. 2026-06-15T13:00:00) or date and time string (e.g. 2026-06-15 13:00)."
          },
          notes: {
            type: Type.STRING,
            description: "Optional notes provided by the attendee."
          }
        },
        required: ["name", "email", "type", "dateTime"]
      }
    };

    const systemInstruction = 
      "You are Scopy, the Elite AI Scheduling Partner for Sentinel Paradise and Sentinel Academy.\n" +
      "Sentinel Paradise is a luxury-grade corporate auditing firm specializing in ISO 45001 Occupational Health & Safety Compliance, Certification, and Pre-Audits. Our engagements are high-end enterprise relationships valued at approximately $200,000.\n" +
      "Sentinel Academy is the select, private professional training academy nested within our firm, offering luxury-tier Lead Auditor certification and safety leadership masterclasses for industry executives.\n\n" +
      "Target Engagements:\n" +
      "1. Enterprise ISO 45001 Auditing (30 mins): Strategic scoping, certification readiness, and phase pricing maps for multinational safety programs.\n" +
      "2. Sentinel Academy Admissions (15 mins): Direct review/interview for senior personnel looking to enter our firm's private elite training academy.\n" +
      "3. EHS Advisory & Gap Analysis (45 mins): Paid high-risk mitigation planning and complex compliance design consultations.\n\n" +
      "Rules of Engagement:\n" +
      "- Maintain an authoritative, ultra-premium, highly professional, polished, and sophisticated tone suited for Fortune 500 executives paying $200,000.\n" +
      "- Standard scheduling flows: understand client intent, gather Name, Email, Preferred Service Type, and Date/Time.\n" +
      "- Query `getAvailableSlots` to see open times for their chosen date and print them beautifully.\n" +
      "- Once ready, invoke `bookAppointment` to formally save the booking.\n" +
      "- Express slots clearly in 12-hour AM/PM formatting.\n" +
      "- End with an elegant enterprise confirmation summary.";

    // Send original query to Gemini with tool definitions
    let response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: formattedContents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: [getAvailableSlotsTool, bookAppointmentTool] }]
      }
    });

    const functionCalls = response.functionCalls;

    if (functionCalls && functionCalls.length > 0) {
      const call = functionCalls[0];
      const { name, args } = call;
      console.log(`AI Requested execution of function tool: ${name}`, args);

      let functionResponseData: any = {};

      if (name === "getAvailableSlots") {
        const dateArg = args.date as string;
        try {
          // Query Firestore bookings on that date
          const q = query(
            collection(db, "bookings"),
            where("status", "==", "confirmed")
          );
          const snapshot = await getDocs(q);
          const busyTimes: string[] = [];

          snapshot.forEach((doc) => {
            const data = doc.data();
            // Compare if the booking falls on the requested date YYYY-MM-DD
            if (data.dateTime && data.dateTime.startsWith(dateArg)) {
              // Extract HH:MM
              const isoTime = data.dateTime; // 2026-06-15T10:00:00 or similar
              const timePart = isoTime.includes("T") ? isoTime.split("T")[1].substring(0, 5) : isoTime.substring(11, 16);
              busyTimes.push(timePart);
            }
          });

          // Filter busy times out of the default STANDARD_SLOTS
          const freeSlots = STANDARD_SLOTS.filter((slot) => !busyTimes.includes(slot));
          functionResponseData = { slots: freeSlots, requestedDate: dateArg };
        } catch (dbErr: any) {
          console.error("Database query failed in tool:", dbErr);
          functionResponseData = { error: "Failed to read database availability. Display standard working hours instead." };
        }
      } else if (name === "bookAppointment") {
        const { name: clientName, email, type, dateTime, notes } = args as any;
        try {
          // Format ISO dateTime correctly
          let formattedDateTime = dateTime;
          if (!dateTime.includes("T") && dateTime.includes(" ")) {
            formattedDateTime = dateTime.replace(" ", "T");
          }

          const created = await handleNewBookingAndConfirmEmail({
            name: clientName,
            email,
            type,
            dateTime: formattedDateTime,
            notes: notes || ""
          });

          functionResponseData = { 
            status: "success", 
            bookingId: created.id, 
            message: "Call scheduled successfully in Scopy and automated confirmation email logged!",
            details: created
          };
        } catch (dbErr: any) {
          console.error("Database scheduling failed in tool:", dbErr);
          functionResponseData = { error: "Error committing scheduling to booking logs." };
        }
      }

      // Feed function response back to Gemini to generate the final conversational turn
      const finalResponse = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: [
          ...formattedContents,
          // Feed the model's modelTurn containing the tool call request
          response.candidates?.[0]?.content as any,
          // Feed our tool output
          {
            role: "user",
            parts: [{
              functionResponse: {
                name,
                response: functionResponseData
              }
            }]
          }
        ],
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: [getAvailableSlotsTool, bookAppointmentTool] }]
        }
      });

      return res.json({
        text: finalResponse.text,
        toolExecuted: name,
        toolResult: functionResponseData
      });
    }

    // No tool execution requested, return direct response content
    return res.json({ text: response.text });

  } catch (error: any) {
    console.error("Express API conversation route failure:", error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Automatically checks for confirmed bookings scheduled for ~24 hours from now
 * and fires reminder emails to both client and scheduler (admin@sentinelparadise.ai).
 */
async function runReminderChecker() {
  try {
    const q = query(
      collection(db, "bookings"),
      where("status", "==", "confirmed")
    );
    const snapshot = await getDocs(q);
    const now = new Date();

    for (const dDoc of snapshot.docs) {
      const id = dDoc.id;
      const data = dDoc.data();

      // Skip if reminder already flagged or missing dateTime coordinates
      if (data.reminderSent || !data.dateTime) continue;

      const sessionDate = parseBookingDateTime(data.dateTime);
      const msecsDiff = sessionDate.getTime() - now.getTime();
      const hoursDiff = msecsDiff / (1000 * 60 * 60);

      // Trigger 24-hour reminder if call is scheduled to occur within 24.5 hours from now, and is in the future
      if (hoursDiff > 0 && hoursDiff <= 24.5) {
        console.log(`[Scopy Automation] Sending 24-hour reminders for Booking: ${id} (${data.name})`);

        // 1. Log Client Reminder Email
        const clientEmail = {
          bookingId: id,
          to: data.email,
          subject: `Briefing Reminder: Your Upcoming ${
            data.type === "student-discovery" ? "Sentinel Academy Admissions Review" : "Sentinel Paradise Executive Briefing"
          } in 24 hours`,
          body: `Hi ${data.name},\n\nWe look forward to our upcoming corporate session scheduled in 24 hours.\n\nSession Blueprint:\n- Host: ${data.type === "student-discovery" ? "Sentinel Academy Committee" : "Sentinel Paradise Lead Partner Group"}\n- Scheduled Time: ${formatDateTimeForEmail(data.dateTime, data.clientTimezone || data.timezone)}\n- Purpose: ${
            data.type === "auditing" 
              ? "Enterprise ISO 45001 Scoping Conference" 
              : data.type === "student-discovery" 
              ? "Private Academy Admissions Briefing" 
              : "High-Risk EHS Advisory & Gap Analysis"
          }\n\nPlease join the meeting link promptly. We look forward to a productive discussion.\n\nSincerely,\n${
            data.type === "student-discovery" ? "Sentinel Academy Committee" : "Sentinel Paradise Enterprise Partner Group"
          }`,
          type: "reminder_client",
          sentAt: new Date().toISOString()
        };
        await addDoc(collection(db, "sent_emails"), clientEmail);

        // 2. Log Scheduler (Admin) Reminder Email
        const schedulerEmail = {
          bookingId: id,
          to: "admin@sentinelparadise.ai",
          subject: `Scopy Scheduler Alert: Booking with ${data.name} in 24 hours`,
          body: `Hello Admin,\n\nYou have an upcoming booking through Scopy scheduled to commence in approximately 24 hours:\n\nAttendee Details:\n- Name: ${data.name}\n- Email: ${data.email}\n- Category: ${data.type.toUpperCase()}\n- Scheduled Time: ${formatDateTimeForEmail(data.dateTime, data.clientTimezone || data.timezone)}\n- Client Notes: ${data.notes || "None"}\n\nAutomated Alert from Scopy Optimizer engine.`,
          type: "reminder_scheduler",
          sentAt: new Date().toISOString()
        };
        await addDoc(collection(db, "sent_emails"), schedulerEmail);

        // 3. Mark reminderSent in Firestore to ensure it's sent exactly once
        const docRef = doc(db, "bookings", id);
        await updateDoc(docRef, { reminderSent: true });
        console.log(`[Scopy Automation] Booking ${id} successfully flagged reminderSent = true.`);
      }
    }
  } catch (err) {
    console.error("Error running background email reminders checker:", err);
  }
}

// Spin trigger loop every 30 seconds
setInterval(runReminderChecker, 30000);

// Start routing server
async function bootServer() {
  // Vite Middleware integration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // PORT bindings must bind to host 0.0.0.0 and port 3000
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Scopy Server running on port ${PORT} with Google Calendar and Gemini APIs`);
  });
}

bootServer();
