import React, { useState, useEffect } from "react";
import { 
  collection, 
  getDocs, 
  doc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query 
} from "firebase/firestore";
import { 
  googleSignIn, 
  logout, 
  getAccessToken,
  initAuth 
} from "../firebase";
import { db } from "../firebase";
import { Booking, CALL_TYPES, CallType } from "../types";
import { 
  Calendar as CalendarIcon, 
  Check, 
  RefreshCw, 
  Settings, 
  Trash2, 
  Link as LinkIcon, 
  Code, 
  Clock, 
  Grid, 
  CheckCircle,
  AlertCircle,
  Copy,
  Info,
  LogOut,
  Mail,
  User,
  ShieldAlert,
  ListFilter
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { User as FirebaseUser } from "firebase/auth";

const BUSINESS_TIMEZONE = "America/New_York";

// Helper to get date/time components in a specific timezone
function getPartsInTimezone(date: Date, timeZone: string) {
  if (!date || isNaN(date.getTime())) {
    return { year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0 };
  }
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric",
      hour12: false
    });
    const parts = formatter.formatToParts(date);
    const map = new Map(parts.map(p => [p.type, p.value]));
    let hour = parseInt(map.get("hour")!, 10);
    if (isNaN(hour)) hour = 0;
    if (hour === 24) hour = 0;
    return {
      year: parseInt(map.get("year")!, 10) || 1970,
      month: parseInt(map.get("month")!, 10) || 1,
      day: parseInt(map.get("day")!, 10) || 1,
      hour,
      minute: parseInt(map.get("minute")!, 10) || 0,
      second: parseInt(map.get("second")!, 10) || 0,
    };
  } catch (e) {
    return { year: 1970, month: 1, day: 1, hour: 0, minute: 0, second: 0 };
  }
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
  if (isNaN(year) || isNaN(month) || isNaN(day) || isNaN(hour) || isNaN(minute)) {
    return new Date();
  }
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (isNaN(utcGuess.getTime())) return new Date();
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
  if (!datePart) return new Date();
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  return parseDateInTimezone(year, month, day, hour, minute, BUSINESS_TIMEZONE);
}

export default function OwnerPortal() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [syncLogs, setSyncLogs] = useState<string[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeFilter, setActiveFilter] = useState<CallType | "all">("all");

  useEffect(() => {
    // Sync auth status with Google Firebase Auth
    const unsubscribe = initAuth(
      (currentUser, token) => {
        setUser(currentUser);
        if (token) setAccessToken(token);
      },
      () => {
        setUser(null);
        setAccessToken(null);
      }
    );

    return () => unsubscribe();
  }, []);

  // Listen to live database bookings
  useEffect(() => {
    const q = query(collection(db, "bookings"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: Booking[] = [];
      snapshot.forEach((snapshotDoc) => {
        list.push({ id: snapshotDoc.id, ...snapshotDoc.data() } as Booking);
      });
      // Sort bookings by dateTime ascending
      list.sort((a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime());
      setBookings(list);
    }, (error) => {
      console.error("Error fetching admin bookings:", error);
    });

    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        addLog("Authenticated with Google Calendar scope successfully.");
      }
    } catch (err: any) {
      console.error("Authentication error:", err);
      addLog(`Auth failed: ${err.message}`);
    }
  };

  const handleSignOut = async () => {
    const confirmSignout = window.confirm("Are you sure you want to decouple calendar integration?");
    if (confirmSignout) {
      await logout();
      setUser(null);
      setAccessToken(null);
      addLog("Decoupled Google OAuth context.");
    }
  };

  const addLog = (message: string) => {
    const time = new Date().toLocaleTimeString();
    setSyncLogs((prev) => [`[${time}] ${message}`, ...prev.slice(0, 15)]);
  };

  // Sync bookings to Google Calendar using Google Calendar REST APIs
  const handleSyncToGoogleCalendar = async () => {
    const token = getAccessToken() || accessToken;
    if (!token) {
      addLog("Sync paused: Please connect your Google Calendar above first.");
      return;
    }

    // Filter unsynced bookings
    const unsyncedBookings = bookings.filter((b) => !b.googleCalendarEventId && b.status === "confirmed");

    if (unsyncedBookings.length === 0) {
      addLog("All bookings are already synced with your Google Calendar.");
      return;
    }

    setIsSyncing(true);
    addLog(`Initiating sync for ${unsyncedBookings.length} unsynced booking(s)...`);

    let successCount = 0;

    for (const b of unsyncedBookings) {
      try {
        const typeDetail = CALL_TYPES[b.type];
        const startDateTime = new Date(b.dateTime);
        const endDateTime = new Date(startDateTime.getTime() + typeDetail.duration * 60 * 1000);

        // Format description
        const parsedDesc = `Scopy Scheduled Call\nAttendee: ${b.name}\nEmail: ${b.email}\nCategory: ${typeDetail.title}\n\nClient notes: ${b.notes || "No notes provided."}`;

        const eventPayload = {
          summary: `Scopy: ${typeDetail.title} - ${b.name}`,
          description: parsedDesc,
          start: {
            dateTime: startDateTime.toISOString(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
          end: {
            dateTime: endDateTime.toISOString(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
          attendees: [{ email: b.email }],
          reminders: {
            useDefault: true,
          },
        };

        const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(eventPayload),
        });

        const data = await res.json();

        if (res.ok && data.id) {
          // Update firestore document to cache googleEventId
          const docRef = doc(db, "bookings", b.id);
          await updateDoc(docRef, { googleCalendarEventId: data.id });
          addLog(`Success: Synced event for ${b.name} (${typeDetail.title})`);
          successCount++;
        } else {
          console.error("Google event build failure response:", data);
          throw new Error(data.error?.message || "Failed to submit event to Google Calendar API.");
        }
      } catch (err: any) {
        console.error("Event syncing failure error:", err);
        addLog(`Error syncing booking ID ${b.id}: ${err.message}`);
      }
    }

    setIsSyncing(false);
    addLog(`Sync completed. Successfully pushed ${successCount} scheduling(s) to Google Calendar.`);
  };

  // Mutating operation - Cancellations require explicit validation dialog check
  const handleCancelBooking = async (b: Booking) => {
    const isConfirmed = window.confirm(
      `CRITICAL CONFIRMATION: Are you sure you want to cancel the scheduled booking for "${b.name}"? This will modify the audit scheduler log.`
    );
    if (!isConfirmed) return;

    try {
      const docRef = doc(db, "bookings", b.id);
      await updateDoc(docRef, { status: "cancelled" });

      // If synced to Google Calendar, delete the event
      const token = getAccessToken() || accessToken;
      if (b.googleCalendarEventId && token) {
        try {
          addLog(`Cancelling synced Google Calendar Event ID: ${b.googleCalendarEventId}`);
          await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${b.googleCalendarEventId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
          addLog("Event successfully removed from Google Calendar.");
        } catch (calErr: any) {
          console.error("Error removing Google event:", calErr);
          addLog(`Failed to delete Google calendar event: ${calErr.message}`);
        }
      }

      addLog(`Cancelled booking for ${b.name}`);
    } catch (err: any) {
      console.error("Error cancelling booking document:", err);
      alert(`Operation failed: ${err.message}`);
    }
  };

  const handleDeleteBookingRecord = async (bId: string) => {
    const isConfirmed = window.confirm(
      "Are you sure you want to permanently delete this booking record from Scopy database? This action is IRREVERSIBLE."
    );
    if (!isConfirmed) return;

    try {
      await deleteDoc(doc(db, "bookings", bId));
      addLog("Permanently purged booking record.");
    } catch (err: any) {
      console.error("Error deleting record:", err);
      alert("Delete failed.");
    }
  };

  const getEmbedSnippet = () => {
    const appUrl = window.location.origin;
    return `<iframe src="${appUrl}" width="100%" height="700px" style="border:none; border-radius:16px; box-shadow: 0 4px 30px rgba(0, 0, 0, 0.03);" allow="camera; microphone; geolocation"></iframe>`;
  };

  const getShareLink = () => {
    return window.location.href;
  };

  const copyEmbedToClipboard = () => {
    navigator.clipboard.writeText(getEmbedSnippet());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyShareLinkToClipboard = () => {
    navigator.clipboard.writeText(getShareLink());
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const filteredBookings = bookings.filter((b) => {
    if (activeFilter === "all") return true;
    return b.type === activeFilter;
  });

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6 animate-fade-in">
      {/* Admin Title Banner - styled beautifully as a hero bento block */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-800">
        <div>
          <div className="flex items-center space-x-2 text-indigo-400 font-bold tracking-widest text-xs mb-1">
            <Settings className="w-4 h-4 animate-spin-slow text-indigo-400" />
            <span>PORTAL MANAGEMENT CONSOLE</span>
          </div>
          <h1 className="text-3xl font-black font-sans tracking-tight">Scopy Workspace</h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1 font-medium">
            Primary admin coordinator for SentinelParadise.ai audits and Sentinel Academy discovery calls.
          </p>
        </div>

        <div className="mt-4 md:mt-0">
          {!user ? (
            <button
              onClick={handleLogin}
              className="bg-white text-slate-800 hover:bg-slate-50 border border-slate-200 px-6 py-3 rounded-2xl font-bold text-xs flex items-center space-x-2 transition-all shadow-md cursor-pointer uppercase tracking-wider"
              id="gsi-login-button"
            >
              <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4 h-4">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
              </svg>
              <span>Connect Google Calendar</span>
            </button>
          ) : (
            <div className="flex items-center space-x-3 bg-slate-800 p-3 rounded-2xl border border-slate-700/50">
              <img src={user.photoURL || ""} alt="" className="w-8 h-8 rounded-full border border-indigo-500/30" />
              <div className="text-right">
                <p className="text-xs font-bold text-white leading-none">{user.displayName}</p>
                <span className="text-[9px] text-emerald-400 font-bold block flex items-center justify-end mt-0.5">
                  <CheckCircle className="w-2.5 h-2.5 mr-0.5 inline" /> Google Calendar Active
                </span>
              </div>
              <button 
                onClick={handleSignOut}
                className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors bg-slate-700/50 rounded-xl hover:bg-slate-700 cursor-pointer ms-1"
                title="Disconnect from Google"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* Left Side: 4 cols for configuration widgets and stats */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          
          {/* Synchronizer widget bento card */}
          <div className="bento-card p-6 flex flex-col gap-4">
            <h3 className="font-extrabold text-slate-900 text-xs tracking-wider uppercase flex items-center space-x-2">
              <CalendarIcon className="w-4 h-4 text-indigo-600" />
              <span>Calendar Sync Engine</span>
            </h3>

            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-slate-200 flex items-start space-x-3 bg-slate-50">
                {accessToken ? (
                  <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5 animate-pulse" />
                )}
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-widest leading-none">Authentication Scope</h4>
                  <p className="text-[11px] text-slate-500 leading-normal mt-1.5 font-semibold">
                    {accessToken 
                      ? "Google OAuth2 is authenticated. Direct writes to primary calendar is fully enabled." 
                      : "Inactive. Connect your Google account using the button above to activate writes."}
                  </p>
                </div>
              </div>

              <div className="flex space-x-2">
                <button
                  disabled={!accessToken || isSyncing}
                  onClick={handleSyncToGoogleCalendar}
                  className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-extrabold py-3.5 rounded-2xl text-xs uppercase tracking-widest transition duration-150 flex items-center justify-center space-x-2 shadow-sm cursor-pointer"
                  id="btn-sync-calendar"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                  <span>{isSyncing ? "Pushing..." : "Push New Bookings"}</span>
                </button>
              </div>

              {/* Console Logs */}
              <div>
                <h4 className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-2">Sync Action Console Output</h4>
                <div className="bg-slate-950 text-emerald-400 font-mono text-[9px] p-4 rounded-xl h-36 overflow-y-auto leading-relaxed border border-slate-900 shadow-inner">
                  {syncLogs.length === 0 ? (
                    <span className="text-slate-500 italic">Console idle. No calendar push commands executed in this session.</span>
                  ) : (
                    syncLogs.map((log, idx) => <p key={idx}>{log}</p>)
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Embed HTML snippet generator card */}
          <div className="bento-card p-6 flex flex-col gap-3">
            <h3 className="font-extrabold text-slate-900 text-xs tracking-wider uppercase flex items-center space-x-2">
              <Code className="w-4 h-4 text-indigo-600" />
              <span>SentinelParadise.ai Embedding</span>
            </h3>
            <p className="text-xs text-slate-500 font-medium leading-relaxed">
              Inject the custom Scopy client widget onto your system webpages easily.
            </p>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">iFrame snippet code</label>
                <div className="relative">
                  <textarea
                    readOnly
                    value={getEmbedSnippet()}
                    rows={4}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-[10px] text-slate-600 focus:outline-none resize-none leading-relaxed shadow-inner"
                  />
                  <button
                    onClick={copyEmbedToClipboard}
                    className="absolute right-2.5 bottom-2.5 p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-500 hover:text-indigo-600 transition-colors cursor-pointer"
                    title="Copy snippet"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-snug font-medium">
                  Copy and paste this direct code block inside any section of SentinelParadise.ai.
                </p>
              </div>

              {/* Direct share link */}
              <div className="border-t border-slate-100 pt-3 space-y-1.5">
                <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Direct share scheduler link</label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    readOnly
                    value={getShareLink()}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-[10px] text-slate-600 focus:outline-none"
                  />
                  <button
                    onClick={copyShareLinkToClipboard}
                    className="p-2.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-505 hover:text-indigo-600 transition-colors cursor-pointer shrink-0"
                    title="Copy direct share link"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <LinkIcon className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Right Side: 8 cols for Bookings list workspace */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div className="bento-card p-6 sm:p-8 flex-grow flex flex-col gap-6">
            
            {/* Table headers and filtering block */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-200 pb-4 gap-4">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base leading-tight">Appointments Registry Ledger</h3>
                <p className="text-xs text-slate-400 mt-0.5 font-semibold">Displaying {filteredBookings.length} total scheduling logs in active registry</p>
              </div>

              <div className="flex items-center space-x-2 bg-slate-100 border border-slate-200 p-1.5 rounded-xl shrink-0">
                <ListFilter className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
                <select
                  value={activeFilter}
                  onChange={(e) => setActiveFilter(e.target.value as any)}
                  className="text-xs font-bold text-slate-750 bg-transparent border-none focus:outline-none pr-3 cursor-pointer"
                >
                  <option value="all">All Category Calls</option>
                  <option value="auditing">Auditing Session</option>
                  <option value="student-discovery">Sentinel Academy Admissions</option>
                  <option value="consultation">Strategic Advisory Consultation</option>
                </select>
              </div>
            </div>

            {/* List item segments */}
            {filteredBookings.length === 0 ? (
              <div className="py-20 text-center space-y-3 flex-grow flex flex-col justify-center items-center">
                <div className="w-14 h-14 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 border border-slate-200">
                  <Grid className="w-6 h-6 animate-pulse text-indigo-505" />
                </div>
                <h4 className="font-extrabold text-slate-705 text-sm">No recorded listings</h4>
                <p className="text-xs text-slate-400 max-w-xs font-semibold leading-relaxed">
                  Candidate student appointments or auditor consultations will render live instantly as soon as bookings occur.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredBookings.map((b) => {
                  const typeDetail = CALL_TYPES[b.type];
                  const d = parseBookingDateTime(b.dateTime);
                  const isCancelled = b.status === "cancelled";

                  return (
                    <div 
                      key={b.id}
                      className={`p-5 rounded-2xl border transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 ${
                        isCancelled ? "bg-rose-50/20 border-rose-100 opacity-70" : "bg-white border-slate-200 shadow-sm hover:border-slate-300"
                      }`}
                      id={`ledger-card-${b.id}`}
                    >
                      <div className="flex items-start space-x-3 flex-1 min-w-0">
                        <div className={`p-3 rounded-xl shrink-0 ${isCancelled ? "bg-slate-100 text-slate-400" : "bg-indigo-55 bg-indigo-50 text-indigo-700"}`}>
                          <CalendarIcon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                            <span className="text-sm font-extrabold text-slate-900">{b.name}</span>
                            <span className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                              b.type === "auditing" ? "bg-indigo-50 text-indigo-700 border border-indigo-150" 
                              : b.type === "student-discovery" ? "bg-emerald-50 text-emerald-700 border border-emerald-150" 
                              : "bg-blue-50 text-blue-700 border border-blue-150"
                            }`}>
                              {typeDetail?.title}
                            </span>
                          </div>
                          
                          <div className="flex items-center space-x-3 text-[10px] text-slate-500 mt-2 flex-wrap gap-y-1 font-semibold">
                            <span className="flex items-center space-x-1 font-mono">
                              <Mail className="w-3.5 h-3.5 text-slate-400" />
                              <span>{b.email}</span>
                            </span>
                            <span className="flex items-center space-x-1 font-mono">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              <span>{typeDetail?.duration} min</span>
                            </span>
                          </div>

                          {b.notes && (
                            <p className="text-[11px] italic text-slate-500 border-l-2 border-slate-200 pl-2.5 mt-2.5 leading-relaxed font-semibold">
                              &ldquo;{b.notes}&rdquo;
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right Hand: Actions details & cancel rules */}
                      <div className="flex sm:flex-col items-end gap-2.5 w-full sm:w-auto shrink-0 justify-between sm:justify-start border-t sm:border-0 border-slate-100 pt-3 sm:pt-0">
                        <div className="text-left sm:text-right">
                          <p className="text-[10px] font-black text-slate-400 block uppercase tracking-wider">
                            {d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </p>
                          <span className="text-sm font-black text-slate-900 block mt-0.5">
                            {d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>

                        <div className="flex items-center space-x-1.5">
                          {b.googleCalendarEventId && (
                            <span className="text-[9px] font-black bg-emerald-50 text-emerald-600 px-2 py-0.5 rounded-lg border border-emerald-100 flex items-center space-x-1 uppercase tracking-wider" title="Google Event Connected">
                              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full inline-block animate-pulse" />
                              <span>Google Active</span>
                            </span>
                          )}

                          {isCancelled ? (
                            <span className="text-[9px] font-black bg-rose-100 text-rose-700 px-2.5 py-0.5 rounded-lg uppercase tracking-wider">
                              CANCELLED
                            </span>
                          ) : (
                            <button
                              onClick={() => handleCancelBooking(b)}
                              className="px-2.5 py-1.5 hover:bg-rose-50 text-[10px] font-bold text-slate-500 hover:text-rose-600 transition-colors border border-slate-200 hover:border-rose-100 rounded-lg cursor-pointer flex items-center space-x-1"
                              title="Cancel appointment"
                              id={`btn-cancel-${b.id}`}
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Cancel</span>
                            </button>
                          )}

                          <button
                            onClick={() => handleDeleteBookingRecord(b.id)}
                            className="p-1.5 hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-850 transition-colors rounded-lg cursor-pointer"
                            title="Delete log permanently"
                            id={`btn-delete-${b.id}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          
          {/* Calendar Help Alert */}
          <div className="bg-indigo-50 border border-indigo-100 p-5 rounded-3xl flex items-start space-x-3 shadow-sm">
            <Info className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            <div className="text-xs text-indigo-900 leading-relaxed font-semibold">
              <span className="font-extrabold uppercase">Scopy Sync Workflows:</span> Bookings made in client scheduling or conversational chatbot instantly pop up on this dashboard list. Push them directly to Google Calendar using the action engine logs. Disconnected? Bookings still persist in the secure Firestore register completely safely!
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
