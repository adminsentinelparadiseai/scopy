import React, { useState, useEffect, useRef } from "react";
import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  where, 
  onSnapshot 
} from "firebase/firestore";
import { 
  ShieldCheck, 
  GraduationCap, 
  MessageSquareText, 
  Calendar as CalendarIcon, 
  Clock, 
  ArrowLeft, 
  CheckCircle2, 
  Sparkles, 
  Send, 
  User, 
  Mail, 
  Globe, 
  Building,
  Video,
  Info
} from "lucide-react";
import { db } from "../firebase";
import { CALL_TYPES, CallType, Booking, ChatMessage } from "../types";
import { motion, AnimatePresence } from "motion/react";
import Logo from "./Logo";

const STANDARD_SLOTS = ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"];
const BUSINESS_TIMEZONE = "America/New_York";

const COMMON_TIMEZONES = [
  { value: "America/New_York", label: "Eastern Time (ET) - New York" },
  { value: "America/Chicago", label: "Central Time (CT) - Chicago" },
  { value: "America/Denver", label: "Mountain Time (MT) - Denver" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT) - Los Angeles" },
  { value: "America/Anchorage", label: "Alaska Time (AKT) - Anchorage" },
  { value: "America/Adak", label: "Hawaii-Aleutian Time (HAT) - Adak" },
  { value: "Pacific/Honolulu", label: "Hawaii Time (HT) - Honolulu" },
  { value: "Europe/London", label: "Greenwich Mean Time (GMT/BST) - London" },
  { value: "Europe/Paris", label: "Central European Time (CET/CEST) - Paris" },
  { value: "Europe/Athens", label: "Eastern European Time (EET/EEST) - Athens" },
  { value: "Asia/Dubai", label: "Gulf Standard Time (GST) - Dubai" },
  { value: "Asia/Kolkata", label: "India Standard Time (IST) - Mumbai/Kolkata" },
  { value: "Asia/Singapore", label: "Singapore Time (SGT) - Singapore" },
  { value: "Asia/Tokyo", label: "Japan Standard Time (JST) - Tokyo" },
  { value: "Australia/Sydney", label: "Eastern Australia Time (AEST/AEDT) - Sydney" },
  { value: "UTC", label: "Coordinated Universal Time (UTC)" }
];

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

// Get the absolute Date object for a specific business date and business slot
function getAbsoluteDateForBusinessSlot(dateStr: string, slotStr: string): Date {
  if (!dateStr || !slotStr) return new Date();
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hour, minute] = slotStr.split(":").map(Number);
  return parseDateInTimezone(year, month, day, hour, minute, BUSINESS_TIMEZONE);
}

export default function ClientScheduler() {
  const [selectedType, setSelectedType] = useState<CallType | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(""); // YYYY-MM-DD
  const [selectedSlot, setSelectedSlot] = useState<string>(""); // HH:MM
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [activeTab, setActiveTab] = useState<"calendar" | "ai">("calendar");
  const [calendarViewMode, setCalendarViewMode] = useState<"daily" | "weekly" | "monthly">("weekly");

  // Client Local Timezone Detection State
  const [userTimezone, setUserTimezone] = useState<string>(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
    } catch (e) {
      return "America/New_York";
    }
  });

  // Booking Form State
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState<Booking | null>(null);

  // Conversational AI (Chatbot) State
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { role: "model", text: "Hello. I am Scopy, your premium AI Scheduling Partner. Are you looking to schedule an Enterprise ISO 45001 Auditing assessment, explore elite selective admissions to our private Sentinel Academy, or coordinate an EHS advisory consultation?" }
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Next 14 business days helper
  const [availableDates, setAvailableDates] = useState<{ label: string; dateString: string; isWeekend: boolean }[]>([]);

  useEffect(() => {
    // Generate dates: 14 calendar days starting from tomorrow
    const dates = [];
    const today = new Date();
    for (let i = 1; i <= 14; i++) {
      const nextDate = new Date(today);
      nextDate.setDate(today.getDate() + i);
      
      const dayOfWeek = nextDate.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      
      const options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" };
      const label = nextDate.toLocaleDateString("en-US", options);
      
      const year = nextDate.getFullYear();
      const month = String(nextDate.getMonth() + 1).padStart(2, "0");
      const day = String(nextDate.getDate()).padStart(2, "0");
      const dateString = `${year}-${month}-${day}`;

      dates.push({ label, dateString, isWeekend });
    }
    setAvailableDates(dates);
    
    // Auto-select first non-weekend date
    const firstWeekday = dates.find(d => !d.isWeekend);
    if (firstWeekday) {
      setSelectedDate(firstWeekday.dateString);
    }
  }, []);

  // Listen to live bookings to calculate real-time slots availability
  useEffect(() => {
    const q = query(
      collection(db, "bookings"),
      where("status", "==", "confirmed")
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: Booking[] = [];
      snapshot.forEach((doc) => {
        list.push({ id: doc.id, ...doc.data() } as Booking);
      });
      setBookings(list);
    }, (error) => {
      console.error("Error reading live bookings snapshots:", error);
    });

    return () => unsubscribe();
  }, []);

  // Scroll chat window to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatLoading]);

  // Compute available slots based on selected date and active bookings in absolute UTC mapping
  const getFreeSlots = (dateString: string) => {
    if (!dateString) return [];
    return STANDARD_SLOTS.filter(slot => {
      const slotDateObj = getAbsoluteDateForBusinessSlot(dateString, slot);
      // Check for confirmed slot matches in absolute milliseconds format
      const isBusy = bookings.some(b => {
        const bookingDate = parseBookingDateTime(b.dateTime);
        return bookingDate.getTime() === slotDateObj.getTime();
      });
      return !isBusy;
    });
  };

  // Convert New York target business hour segment to beautiful responsive client timezone display
  const formatSlotForUser = (dateString: string, slotStr: string) => {
    if (!dateString) return slotStr;
    const slotDateObj = getAbsoluteDateForBusinessSlot(dateString, slotStr);
    
    // Format visual hour segment in client local timezone
    const userTimeStr = slotDateObj.toLocaleTimeString("en-US", {
      timeZone: userTimezone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    });
    
    // Verify any calendar day shifting (under high offset situations)
    const bizParts = getPartsInTimezone(slotDateObj, BUSINESS_TIMEZONE);
    const userParts = getPartsInTimezone(slotDateObj, userTimezone);
    
    let dayDiffLabel = "";
    if (userParts.day !== bizParts.day || userParts.month !== bizParts.month) {
      const labelDate = new Date(Date.UTC(userParts.year, userParts.month - 1, userParts.day));
      const formattedShort = labelDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      dayDiffLabel = ` (${formattedShort})`;
    }
    
    // Core Eastern operating business hour equivalent
    const bizTimeStr = slotDateObj.toLocaleTimeString("en-US", {
      timeZone: BUSINESS_TIMEZONE,
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    });
    
    if (userTimezone === BUSINESS_TIMEZONE || (userTimeStr === bizTimeStr && dayDiffLabel === "")) {
      return userTimeStr;
    }
    
    return `${userTimeStr}${dayDiffLabel} / ${bizTimeStr} ET`;
  };

  // Generate monthly calendar array for current month
  const getMonthlyGrid = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth(); // 0-indexed
    
    // First day of current month
    const firstDay = new Date(year, month, 1);
    const startDayOfWeek = firstDay.getDay(); // 0 = Sun, 1 = Mon ...
    
    // Total days in current month
    const totalDays = new Date(year, month + 1, 0).getDate();
    
    const grid = [];
    
    // Pad previous month days
    for (let i = startDayOfWeek; i > 0; i--) {
      const prevD = new Date(year, month, 1 - i);
      grid.push({ 
        date: prevD, 
        isCurrentMonth: false, 
        dateString: `${prevD.getFullYear()}-${String(prevD.getMonth() + 1).padStart(2, "0")}-${String(prevD.getDate()).padStart(2, "0")}` 
      });
    }
    
    // Current month days
    for (let i = 1; i <= totalDays; i++) {
      const currD = new Date(year, month, i);
      grid.push({ 
        date: currD, 
        isCurrentMonth: true, 
        dateString: `${year}-${String(month + 1).padStart(2, "0")}-${String(i).padStart(2, "0")}` 
      });
    }
    
    // Pad next month
    const currentLen = grid.length;
    const targetLen = currentLen <= 35 ? 35 : 42;
    for (let i = 1; i <= targetLen - currentLen; i++) {
      const nextD = new Date(year, month + 1, i);
      grid.push({ 
        date: nextD, 
        isCurrentMonth: false, 
        dateString: `${nextD.getFullYear()}-${String(nextD.getMonth() + 1).padStart(2, "0")}-${String(nextD.getDate()).padStart(2, "0")}` 
      });
    }
    
    return grid;
  };

  const currentAvailableSlots = getFreeSlots(selectedDate);

  // Submit standard Booking Form
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedType || !selectedDate || !selectedSlot || !formName || !formEmail) return;

    setIsSubmitting(true);
    try {
      const slotUtcDate = getAbsoluteDateForBusinessSlot(selectedDate, selectedSlot);
      const dateStringCombined = slotUtcDate.toISOString();
      const payload = {
        name: formName,
        email: formEmail,
        type: selectedType,
        dateTime: dateStringCombined,
        notes: formNotes,
        clientTimezone: userTimezone
      };

      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to finalize scheduling call.");
      }

      setBookingSuccess(data.booking);
    } catch (err: any) {
      console.error("Error booking call:", err);
      alert(`Registration encountered an issue: ${err.message || err}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit message to AI conversational Assistant
  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatLoading) return;

    const userText = chatInput;
    setChatInput("");
    
    const newMessages = [...chatMessages, { role: "user" as const, text: userText }];
    setChatMessages(newMessages);
    setChatLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newMessages })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to process chat conversation.");
      }

      setChatMessages(prev => [...prev, { role: "model" as const, text: data.text }]);
      
      // If the AI successfully executed a tool response booking under the hood, we can update or notify
      if (data.toolExecuted === "bookAppointment" && data.toolResult?.status === "success") {
        setBookingSuccess(data.toolResult.details);
      }
    } catch (err: any) {
      console.error("AI booking controller error:", err);
      setChatMessages(prev => [
        ...prev, 
        { role: "model" as const, text: "I'm having a little trouble connecting to my brain right now. Can you please check back or try the manual scheduling calendar?" }
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const getIconComponent = (iconName: string) => {
    switch (iconName) {
      case 'ShieldCheck': return <ShieldCheck className="w-5 h-5 text-indigo-600" />;
      case 'GraduationCap': return <GraduationCap className="w-5 h-5 text-emerald-600" />;
      case 'MessageSquareText': return <MessageSquareText className="w-5 h-5 text-blue-600" />;
      default: return <Clock className="w-5 h-5" />;
    }
  };

  // Human friendly formatting
  const formatTime = (hhmm: string) => {
    const [hours, minutes] = hhmm.split(":");
    const hr = parseInt(hours);
    const ampm = hr >= 12 ? "PM" : "AM";
    const formattedHr = hr % 12 || 12;
    return `${formattedHr}:${minutes} ${ampm}`;
  };

  const formatDateHuman = (dateStr: string) => {
    if (!dateStr) return "";
    const [year, month, day] = dateStr.split("-");
    const d = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    return d.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  };

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
      {/* Visual Header */}
      <div className="flex flex-col items-center mb-10 text-center animate-fade-in pt-4">
        <div className="inline-flex items-center space-x-2 px-4 py-1.5 bg-amber-950/40 border border-amber-500/25 rounded-full text-xs font-bold text-amber-400 tracking-wide mb-4 shadow-[0_0_15px_rgba(245,158,11,0.05)] animate-pulse">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>ENTERPRISE ULTRA-LUXURY SECURITY & LEISURE PORTAL</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-white bg-gradient-to-r from-white via-slate-100 to-amber-400 bg-clip-text text-transparent">
          S C O P Y
        </h1>
        <p className="mt-2 text-sm text-slate-400 max-w-xl font-medium leading-relaxed">
          Elite coordination engine for top-tier ISO 45001 enterprise pre-audits, EHS gap reviews, and admissions review for our select, private Sentinel Academy leadership wing.
        </p>
      </div>

      <AnimatePresence mode="wait">
        {bookingSuccess ? (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bento-card p-8 sm:p-12 max-w-2xl mx-auto text-center border-t-4 border-[#D4AF37] shadow-2xl relative overflow-hidden"
            id="scopy-success-screen"
          >
            {/* Ambient luxury grid decoration */}
            <div className="absolute inset-0 bg-radial-gradient from-amber-500/5 to-transparent pointer-events-none opacity-40"></div>
            
            <div className="flex justify-center mb-6 relative z-10">
              <div className="w-16 h-16 bg-amber-950/60 rounded-2xl flex items-center justify-center border border-[#D4AF37]/30 shadow-lg">
                <CheckCircle2 className="w-10 h-10 text-amber-400" />
              </div>
            </div>
            <h2 className="text-3xl font-black text-white tracking-tight relative z-10">Engagement Confirmed</h2>
            <p className="mt-2 text-slate-400 font-medium max-w-md mx-auto relative z-10">
              Our partner committee has locked in your priority workspace slot. A secure corporate briefing packet is being prepared.
            </p>

            <div className="mt-8 bg-slate-950/80 border border-slate-800 rounded-2xl p-6 text-left space-y-4 relative z-10">
              <div className="flex items-start space-x-3">
                <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
                  {getIconComponent(CALL_TYPES[bookingSuccess.type]?.icon)}
                </div>
                <div>
                  <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-[#D4AF37]">Engagement Focus</h4>
                  <p className="text-base font-bold text-white mt-0.5">{CALL_TYPES[bookingSuccess.type]?.title}</p>
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
                  <CalendarIcon className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-[#D4AF37]">Temporal Coordinate</h4>
                  <p className="text-base font-bold text-white mt-0.5">
                    {(() => {
                      const finalDate = parseBookingDateTime(bookingSuccess.dateTime);
                      return finalDate.toLocaleDateString("en-US", {
                        timeZone: userTimezone,
                        weekday: "long",
                        year: "numeric",
                        month: "long",
                        day: "numeric"
                      });
                    })()}
                  </p>
                  <p className="text-sm text-amber-400 font-bold mt-0.5">
                    at {(() => {
                      const finalDate = parseBookingDateTime(bookingSuccess.dateTime);
                      return finalDate.toLocaleTimeString("en-US", {
                        timeZone: userTimezone,
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true
                      });
                    })()} ({userTimezone === Intl.DateTimeFormat().resolvedOptions().timeZone ? "Your Local Time" : userTimezone})
                  </p>
                </div>
              </div>

              <div className="flex items-start space-x-3 border-t border-slate-900 pt-4">
                <div className="p-2 bg-slate-900 border border-slate-850 rounded-xl">
                  <User className="w-5 h-5 text-slate-400" />
                </div>
                <div>
                  <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest font-mono text-[#D4AF37]">Executive Principal</h4>
                  <p className="text-sm text-slate-200 font-bold mt-0.5">
                    {bookingSuccess.name} <span className="text-slate-500 font-normal">({bookingSuccess.email})</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row justify-center items-center gap-3 relative z-10">
              <button 
                onClick={() => {
                  setBookingSuccess(null);
                  setSelectedType(null);
                  setSelectedSlot("");
                  setFormName("");
                  setFormEmail("");
                  setFormNotes("");
                }}
                className="w-full sm:w-auto px-8 py-3.5 bg-[#D4AF37] hover:bg-[#E5C158] text-slate-950 rounded-2xl font-black text-sm transition-all cursor-pointer shadow-lg shadow-[#D4AF37]/20"
              >
                Schedule Another Call
              </button>
              <a 
                href={`mailto:${bookingSuccess.email}?subject=My Scopy Booking Details&body=Hi ${bookingSuccess.name}, your ${CALL_TYPES[bookingSuccess.type]?.title} has been booked details: ${bookingSuccess.dateTime}`}
                className="w-full sm:w-auto px-8 py-3.5 bg-slate-900 hover:bg-slate-850 text-white border border-slate-800 rounded-2xl font-bold text-sm transition-all text-center shadow-sm"
              >
                Add to Client Calendar
              </a>
            </div>
            
            <p className="mt-6 text-xs text-slate-400 flex items-center justify-center space-x-1.5 font-medium">
              <Info className="w-4 h-4 text-indigo-500" />
              <span>Embedded on SentinelParadise.ai? The host calendar receives this update seamlessly.</span>
            </p>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Hand: Branding Bento and Category selector */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              
              {/* BRANDING BENTO CARD */}
              <div className="bento-card p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center space-x-3 mb-4">
                    <Logo size={46} />
                    <div>
                      <h3 className="font-bold text-white text-base leading-tight">Sentinel Paradise</h3>
                      <p className="text-[10px] font-extrabold text-amber-400 uppercase tracking-widest font-mono">Security & Leisure</p>
                    </div>
                  </div>
                  
                  <p className="text-xs text-slate-400 leading-relaxed font-semibold">
                    Schedule direct corporate audits, gap analyses, or secure admissions review with Scopy. Our firm operates luxury-tier pre-assessments and our private Lead Auditor academy.
                  </p>
                </div>

                <div className="mt-6 border-t border-slate-850 pt-4 space-y-2.5">
                  <div className="flex items-center space-x-2 text-xs font-semibold text-slate-300">
                    <Globe className="w-4 h-4 text-amber-400" />
                    <span>SentinelParadise.ai</span>
                  </div>
                  <div className="flex items-center space-x-2 text-xs font-semibold text-slate-300">
                    <Building className="w-4 h-4 text-amber-500" />
                    <span>Private Executive Academy Wing</span>
                  </div>
                  <div className="flex items-center space-x-2 text-xs font-semibold text-slate-300">
                    <Video className="w-4 h-4 text-amber-400" />
                    <span>Secure Virtual Brief Room</span>
                  </div>
                </div>
              </div>

              {/* CALENDAR SYNC BENTO CARD (From design theme style) */}
              <div className="bento-card-dark p-6 flex flex-col justify-between relative overflow-hidden group">
                <div className="absolute right-0 top-0 translate-x-4 -translate-y-4 w-24 h-24 bg-amber-500/5 rounded-full blur-xl group-hover:scale-150 transition-all duration-700"></div>
                <div className="flex justify-between items-start mb-6">
                  <div className="p-2.5 bg-amber-950/40 rounded-xl border border-amber-500/20">
                    <Clock className="w-5 h-5 text-amber-400" />
                  </div>
                  <span className="px-2.5 py-0.5 bg-amber-500/20 text-amber-400 rounded-full text-[10px] font-bold tracking-wider uppercase border border-amber-500/30">
                    REALTIME SYNC
                  </span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-white mb-1">Calendar Integration Active</h4>
                  <p className="text-xs text-slate-400 font-medium leading-relaxed">
                    Instantly scanning our firm partners' availability to eliminate double bookings automatically.
                  </p>
                </div>
              </div>

              {/* QUICK LINK SHARE BENTO CARD */}
              <div className="bento-card p-6 flex flex-col justify-between">
                <div>
                  <h4 className="text-[10px] font-extrabold text-slate-400 tracking-wider uppercase mb-1">SECURE PORTAL PATH</h4>
                  <p className="text-xs text-slate-400 font-medium mb-3">Copy this direct digital scheduler path to distribute to board members.</p>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    readOnly
                    value={window.location.origin}
                    className="flex-grow text-[10px] font-mono bg-slate-950 border border-slate-800 rounded-xl p-2 text-slate-400 focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(window.location.origin);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className={`px-3 py-2 text-[10px] font-bold rounded-xl transition-all cursor-pointer ${
                      copiedLink
                        ? "bg-amber-600 text-slate-950 font-extrabold"
                        : "bg-amber-500/20 text-amber-400 border border-amber-500/30 hover:bg-amber-500/30"
                    }`}
                  >
                    {copiedLink ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>

            </div>

            {/* Right Hand Column: Selection Grid of Cards & Main calendar display */}
            <div className="lg:col-span-8 flex flex-col gap-6">
              
              {/* Category selector row styled as 3 modern Bento Cards side-by-side */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {Object.values(CALL_TYPES).map((type) => {
                  const isSel = selectedType === type.id;
                  return (
                    <button
                      key={type.id}
                      onClick={() => setSelectedType(type.id)}
                      className={`text-left p-6 rounded-3xl border transition-all flex flex-col justify-between cursor-pointer relative overflow-hidden min-h-[170px] ${
                        isSel 
                          ? "bg-slate-900 border-amber-500 text-white shadow-lg shadow-amber-500/10" 
                          : "bg-slate-900/40 border-slate-850 hover:border-slate-700 hover:bg-slate-900 text-slate-200 shadow-sm"
                      }`}
                      id={`call-type-card-${type.id}`}
                    >
                      <div className="flex justify-between items-start w-full mb-4">
                        <div className={`p-2.5 rounded-xl ${isSel ? "bg-amber-950/50 text-amber-400 border border-amber-500/20" : "bg-slate-800 text-slate-400 border border-slate-750"}`}>
                          {getIconComponent(type.id)}
                        </div>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${isSel ? "bg-[#D4AF37] text-slate-950" : "bg-slate-850 text-slate-400"}`}>
                          {type.duration} MIN
                        </span>
                      </div>
                      <div>
                        <h4 className="text-sm font-black truncate tracking-tight">{type.title}</h4>
                        <p className={`text-[11px] mt-1 leading-normal line-clamp-2 font-medium ${isSel ? "text-slate-300" : "text-slate-400"}`}>
                          {type.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* TABS SELECTOR BENTO BOX */}
              <div className="bg-slate-950 border border-slate-850 p-1.5 flex gap-1.5 rounded-3xl">
                <button
                  onClick={() => setActiveTab("calendar")}
                  className={`flex-1 flex items-center justify-center space-x-2 py-3 rounded-2xl text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    activeTab === "calendar" 
                      ? "bg-slate-900 text-white shadow-lg border border-slate-800" 
                      : "text-slate-400 hover:text-white"
                  }`}
                  id="tab-interactive"
                >
                  <CalendarIcon className="w-4 h-4 text-amber-400" />
                  <span>Interactive Calendar</span>
                </button>
                <button
                  onClick={() => setActiveTab("ai")}
                  className={`flex-1 flex items-center justify-center space-x-2 py-3 rounded-2xl text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    activeTab === "ai" 
                      ? "bg-slate-900 text-white shadow-lg border border-slate-800" 
                      : "text-slate-400 hover:text-white"
                  }`}
                  id="tab-ai-chatbot"
                >
                  <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
                  <span>AI Scheduling Partner</span>
                </button>
              </div>

              {/* THE ACTIVE VIEW CARD */}
              <div className="bento-card p-6 sm:p-8 flex-grow">
                {activeTab === "calendar" ? (
                  <div>
                    {!selectedType ? (
                      <div className="py-12 text-center animate-fade-in">
                        <div className="flex justify-center mb-4">
                          <div className="w-14 h-14 bg-amber-950/40 rounded-2xl flex items-center justify-center text-amber-400 border border-amber-500/20 shadow-lg">
                            <Info className="w-7 h-7" />
                          </div>
                        </div>
                        <h3 className="text-xl font-bold text-white">Select a Call Category Above</h3>
                        <p className="text-sm text-slate-400 max-w-sm mx-auto mt-1 font-medium leading-relaxed">
                          Choose a strategy, assessment, or private Academy admissions review from the cards above to unlock live schedule coordinates.
                        </p>
                      </div>
                    ) : (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-6"
                      >
                        {/* Timezone Selector Banner */}
                        <div className="flex flex-col md:flex-row items-center gap-3 bg-amber-950/15 border border-amber-500/15 p-4 rounded-2xl text-xs shadow-lg">
                          <div className="flex items-center gap-2 font-bold text-amber-300 flex-grow w-full md:w-auto">
                            <Globe className="w-4 h-4 text-amber-400 animate-pulse" />
                            <div className="flex flex-col">
                              <span className="text-[11px] font-black text-amber-400 tracking-wider">AUTOMATIC TIMEZONE DETECTION</span>
                              <span className="text-[10px] text-slate-400 font-medium">
                                Showing slots in <strong className="text-amber-400 font-extrabold">{userTimezone}</strong> (detected from device location)
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 w-full md:w-auto justify-end">
                            <label htmlFor="user-timezone-select" className="shrink-0 font-extrabold text-amber-400 uppercase tracking-wider text-[10px]">Change Zone:</label>
                            <select
                                id="user-timezone-select"
                                value={userTimezone}
                                onChange={(e) => {
                                  setUserTimezone(e.target.value);
                                  setSelectedSlot(""); // reset selected slot on timezone change to avoid inconsistency
                                }}
                                className="w-full md:w-auto px-3 py-1.5 bg-slate-950 border border-slate-800 text-white rounded-xl text-[11px] font-bold focus:outline-none focus:border-amber-500 shadow-sm cursor-pointer"
                            >
                              {COMMON_TIMEZONES.map((tz) => (
                                <option key={tz.value} value={tz.value}>
                                  {tz.label}
                                </option>
                              ))}
                              {!COMMON_TIMEZONES.some(tz => tz.value === userTimezone) && (
                                <option value={userTimezone}>
                                  {userTimezone} (Your Location)
                                </option>
                              )}
                            </select>
                          </div>
                        </div>

                        {/* Calendar View Switcher Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-850 pb-4">
                          <div>
                            <span className="text-[10px] font-black text-amber-400 uppercase tracking-widest block">LIVE CALENDAR VIEW</span>
                            <h4 className="text-sm font-black text-slate-300">Choose your scheduling exploration layout:</h4>
                          </div>
                          
                          <div className="flex bg-slate-950 p-1 rounded-xl gap-1 border border-slate-850 self-start">
                            <button
                              type="button"
                              onClick={() => {
                                setCalendarViewMode("daily");
                                if (!selectedDate && availableDates.length > 0) {
                                  setSelectedDate(availableDates[0].dateString);
                                }
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                                calendarViewMode === "daily"
                                  ? "bg-slate-900 text-amber-400 shadow-lg border border-slate-800"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              Daily
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCalendarViewMode("weekly");
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                                calendarViewMode === "weekly"
                                  ? "bg-slate-900 text-amber-400 shadow-lg border border-slate-800"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              Weekly
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCalendarViewMode("monthly");
                                if (!selectedDate && availableDates.length > 0) {
                                  setSelectedDate(availableDates[0].dateString);
                                }
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                                calendarViewMode === "monthly"
                                  ? "bg-slate-900 text-amber-400 shadow-lg border border-slate-800"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              Monthly Calendar
                            </button>
                          </div>
                        </div>

                        {/* VIEW 1: DAILY VIEW */}
                        {calendarViewMode === "daily" && (
                          <div className="space-y-4">
                            <div className="flex items-center justify-between bg-slate-950 p-3 rounded-2xl border border-slate-850">
                              <button
                                type="button"
                                onClick={() => {
                                  const idx = availableDates.findIndex(d => d.dateString === selectedDate);
                                  if (idx > 0) {
                                    setSelectedDate(availableDates[idx - 1].dateString);
                                    setSelectedSlot("");
                                  }
                                }}
                                disabled={availableDates.findIndex(d => d.dateString === selectedDate) <= 0}
                                className="px-3 py-1.5 bg-slate-900 text-xs font-bold text-slate-300 rounded-xl border border-slate-800 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                ← Prev Day
                              </button>
                              
                              <div className="text-center">
                                <span className="text-[9px] font-black tracking-widest text-amber-400 block uppercase">
                                  {selectedDate ? "SELECTED TARGET DATE" : "NO DATE SELECTED"}
                                </span>
                                <span className="text-sm font-black text-white">
                                  {selectedDate 
                                    ? availableDates.find(d => d.dateString === selectedDate)?.label || selectedDate
                                    : "Please choose a day"}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  const idx = availableDates.findIndex(d => d.dateString === selectedDate);
                                  if (idx >= 0 && idx < availableDates.length - 1) {
                                    setSelectedDate(availableDates[idx + 1].dateString);
                                    setSelectedSlot("");
                                  }
                                }}
                                disabled={availableDates.findIndex(d => d.dateString === selectedDate) >= availableDates.length - 1}
                                className="px-3 py-1.5 bg-slate-900 text-xs font-bold text-slate-300 rounded-xl border border-slate-800 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                Next Day →
                              </button>
                            </div>

                            <div>
                              <h3 className="text-xs font-black text-slate-400 tracking-wider uppercase mb-3">Available Hours for this target date:</h3>
                              {!selectedDate ? (
                                <p className="text-xs text-slate-400 font-bold text-center py-4">Choose a day to see hour segments</p>
                              ) : getFreeSlots(selectedDate).length === 0 ? (
                                <div className="p-6 bg-slate-950 rounded-2xl text-center border border-slate-850">
                                  <p className="text-sm text-slate-400 font-semibold">No standard segments are free today (Google Calendar busy/blocked). Try another day!</p>
                                </div>
                              ) : (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                  {getFreeSlots(selectedDate).map((slot) => {
                                    const isSelected = selectedSlot === slot;
                                    return (
                                      <button
                                        key={slot}
                                        type="button"
                                        onClick={() => setSelectedSlot(slot)}
                                        className={`p-3 rounded-xl border text-center text-xs font-extrabold tracking-wider transition-all cursor-pointer ${
                                          isSelected 
                                            ? "bg-[#D4AF37] border-[#D4AF37] text-slate-950 ring-4 ring-[#D4AF37]/20 font-black"
                                            : "bg-slate-950 border-slate-850 hover:bg-slate-900 text-slate-300 hover:border-slate-700"
                                        }`}
                                      >
                                        {formatSlotForUser(selectedDate, slot)}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* VIEW 2: WEEKLY VIEW */}
                        {calendarViewMode === "weekly" && (
                          <div className="space-y-4">
                            <div>
                              <span className="text-[10px] font-black text-amber-400 uppercase tracking-widest block mb-2">WEEKLY SLOTS OVERVIEW</span>
                              <p className="text-xs text-slate-400 font-semibold mb-4">Click straight on an available hour bubble under any of the weekdays to immediately set date and time.</p>
                            </div>
                            
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              {availableDates.filter(d => !d.isWeekend).slice(0, 8).map((dayData) => {
                                const daySlots = getFreeSlots(dayData.dateString);
                                return (
                                  <div key={dayData.dateString} className="bg-slate-950 p-4 rounded-2xl border border-slate-850 flex flex-col hover:border-slate-800 transition-colors">
                                    <div className="border-b border-slate-850 pb-2 mb-2 text-center">
                                      <span className="text-[9px] font-black text-amber-400 block uppercase tracking-wider">
                                        {dayData.label.split(",")[0]}
                                      </span>
                                      <span className="text-xs font-black text-white">
                                        {dayData.label.split(",")[1]}
                                      </span>
                                    </div>
                                    <div className="flex-grow flex flex-col gap-1.5">
                                      {daySlots.length === 0 ? (
                                        <span className="text-[10px] text-slate-500 text-center py-4 font-bold bg-slate-900/40 rounded-xl border border-slate-850/50">All busy / synced</span>
                                      ) : (
                                        daySlots.map((slot) => {
                                          const isSelected = selectedDate === dayData.dateString && selectedSlot === slot;
                                          return (
                                            <button
                                              key={slot}
                                              type="button"
                                              onClick={() => {
                                                setSelectedDate(dayData.dateString);
                                                setSelectedSlot(slot);
                                              }}
                                              className={`w-full py-2 px-2 text-center rounded-xl text-[10px] font-extrabold transition-all border cursor-pointer ${
                                                isSelected
                                                  ? "bg-[#D4AF37] border-[#D4AF37] text-slate-950 ring-2 ring-[#D4AF37]/20 font-black scale-[1.02]"
                                                  : "bg-slate-900 border-slate-800 hover:border-amber-500/30 hover:bg-amber-950/20 text-slate-300 hover:text-amber-400"
                                              }`}
                                            >
                                              {formatSlotForUser(dayData.dateString, slot)}
                                            </button>
                                          );
                                        })
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* VIEW 3: MONTHLY VIEW */}
                        {calendarViewMode === "monthly" && (
                          <div className="space-y-4">
                            <div>
                              <span className="text-[10px] font-black text-amber-400 uppercase tracking-widest block mb-1">MONTHLY AVAILABILITY MATRIX</span>
                              <p className="text-xs text-slate-400 font-semibold mb-3">Click on a grid date to analyze status, then choose from the available hours listed below.</p>
                            </div>
                            
                            <div className="bg-slate-950 p-4 rounded-3xl border border-slate-850">
                              {/* Grid headers */}
                              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-500 mb-2 font-mono">
                                <div>SUN</div>
                                <div>MON</div>
                                <div>TUE</div>
                                <div>WED</div>
                                <div>THU</div>
                                <div>FRI</div>
                                <div>SAT</div>
                              </div>
                              
                              {/* Grid content */}
                              <div className="grid grid-cols-7 gap-1.5">
                                {getMonthlyGrid().map((cell, idx) => {
                                  const isSelected = selectedDate === cell.dateString;
                                  const freeCount = getFreeSlots(cell.dateString).length;
                                  const isWeekend = cell.date.getDay() === 0 || cell.date.getDay() === 6;
                                  
                                  return (
                                    <button
                                      key={`${cell.dateString}-${idx}`}
                                      type="button"
                                      disabled={!cell.isCurrentMonth}
                                      onClick={() => {
                                        setSelectedDate(cell.dateString);
                                        setSelectedSlot("");
                                      }}
                                      className={`p-2 rounded-xl text-left border flex flex-col justify-between h-14 min-w-0 transition-all cursor-pointer ${
                                        !cell.isCurrentMonth
                                          ? "bg-slate-950/20 border-transparent text-slate-700 opacity-20 cursor-not-allowed"
                                          : isSelected
                                            ? "bg-[#D4AF37] border-[#D4AF37] text-slate-950 shadow-lg ring-2 ring-[#D4AF37]/30"
                                            : isWeekend
                                              ? "bg-slate-900/60 border-slate-850 text-slate-500"
                                              : "bg-slate-900 border-slate-800 hover:bg-amber-950/15 hover:border-amber-500/25 text-slate-200"
                                      }`}
                                    >
                                      <span className="text-[11px] font-black block">
                                        {cell.date.getDate()}
                                      </span>
                                      
                                      {cell.isCurrentMonth && !isWeekend && (
                                        <span className={`text-[8px] font-black block tracking-tighter truncate ${
                                          isSelected ? "text-slate-950" : freeCount > 0 ? "text-amber-400" : "text-slate-500"
                                        }`}>
                                          {freeCount > 0 ? `${freeCount} slots` : "No slots"}
                                        </span>
                                      )}
                                      
                                      {cell.isCurrentMonth && isWeekend && (
                                        <span className="text-[8px] text-slate-650 block font-normal">Off</span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Monthly chosen slots selector */}
                            <div className="border-t border-slate-850 pt-4 mt-2">
                              {selectedDate && (
                                <div>
                                  <h4 className="text-xs font-black text-slate-350 block mb-2 uppercase tracking-wide">
                                    Available hours for {selectedDate}:
                                  </h4>
                                  {getFreeSlots(selectedDate).length === 0 ? (
                                    <p className="text-xs text-slate-500 font-bold bg-slate-950 p-4 rounded-xl text-center border border-slate-850">
                                      All slots busy on this target day (from Google Calendar sync / booked sessions).
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                      {getFreeSlots(selectedDate).map((slot) => {
                                        const isSelected = selectedSlot === slot;
                                        return (
                                          <button
                                            key={slot}
                                            type="button"
                                            onClick={() => setSelectedSlot(slot)}
                                            className={`p-3 rounded-xl border text-center text-xs font-extrabold tracking-wider transition-all cursor-pointer ${
                                              isSelected 
                                                ? "bg-[#D4AF37] border-[#D4AF37] text-slate-950 ring-4 ring-[#D4AF37]/20"
                                                : "bg-slate-950 border-slate-850 hover:bg-slate-900 text-slate-300"
                                            }`}
                                          >
                                            {formatSlotForUser(selectedDate, slot)}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Step 3: Registration and details */}
                        {selectedSlot && (
                          <motion.form 
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            onSubmit={handleBookingSubmit}
                            className="border-t border-slate-850 pt-6 space-y-4"
                          >
                            <h3 className="text-xs font-black text-slate-400 tracking-wider uppercase">3. Provide Engagement Parameters</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <label className="text-xs font-extrabold text-slate-300 flex items-center space-x-1">
                                  <User className="w-3.5 h-3.5 text-amber-400" />
                                  <span>Full Name *</span>
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={formName}
                                  onChange={(e) => setFormName(e.target.value)}
                                  placeholder="E.g. Senior VP of Operations"
                                  className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:border-amber-500 focus:bg-slate-900 text-white"
                                />
                              </div>

                              <div className="space-y-1.5">
                                <label className="text-xs font-extrabold text-slate-300 flex items-center space-x-1">
                                  <Mail className="w-3.5 h-3.5 text-amber-400" />
                                  <span>Email Address *</span>
                                </label>
                                <input
                                  type="email"
                                  required
                                  value={formEmail}
                                  onChange={(e) => setFormEmail(e.target.value)}
                                  placeholder="E.g. corporate@sentinelparadise.com"
                                  className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:border-amber-500 focus:bg-slate-900 text-white"
                                />
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-xs font-extrabold text-slate-300">ISO 45001 Audit Scope or Private Academy Review Goals (Optional)</label>
                              <textarea
                                rows={3}
                                value={formNotes}
                                onChange={(e) => setFormNotes(e.target.value)}
                                placeholder="Specify multi-site logistics request or selective safety leadership training expectations..."
                                className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:border-amber-500 focus:bg-slate-900 text-white resize-none"
                              />
                            </div>

                            <div className="pt-2">
                              <button
                                type="submit"
                                disabled={isSubmitting}
                                className="w-full bg-[#D4AF37] hover:bg-[#E5C158] text-slate-950 font-black py-4 px-4 rounded-2xl text-[10px] uppercase tracking-widest transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
                                id="btn-confirm-booking"
                              >
                                <span>{isSubmitting ? "Locking down coordinate..." : "Confirm Secure Engagement"}</span>
                              </button>
                            </div>
                          </motion.form>
                        )}
                      </motion.div>
                    )}
                  </div>
                ) : (
                  /* Conversational AI Chatbot Screen (API Conversations) */
                  <div className="flex flex-col h-[525px] overflow-hidden border border-slate-850 rounded-2xl bg-slate-900">
                    {/* Chat banner */}
                    <div className="bg-slate-950 text-white px-5 py-4 flex items-center justify-between border-b border-slate-850">
                      <div className="flex items-center space-x-3">
                        <div className="w-3 h-3 bg-amber-400 rounded-full animate-pulse" />
                        <div>
                          <h4 className="text-[10px] font-black uppercase tracking-widest text-amber-400 leading-none">Scopy Executive AI</h4>
                          <p className="text-sm font-black text-white mt-1">ISO 45001 Scheduling Partner</p>
                        </div>
                      </div>
                      <div className="text-[10px] font-bold bg-slate-900 border border-[#D4AF37]/20 text-amber-400 px-2.5 py-0.5 rounded-lg font-mono">
                        GEMINI COMPLIANCE MODE
                      </div>
                    </div>

                    {/* Message list logs */}
                    <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-slate-950/30">
                      {chatMessages.map((msg, idx) => {
                        const isModel = msg.role === "model";
                        return (
                          <div
                            key={idx}
                            className={`flex items-start gap-2.5 ${isModel ? "" : "flex-row-reverse"}`}
                          >
                            <div className={`p-4 rounded-2xl text-xs leading-relaxed max-w-[85%] shadow-md font-medium ${
                              isModel 
                                ? "bg-slate-900 text-slate-100 border border-slate-850" 
                                : "bg-[#D4AF37] text-slate-950 font-extrabold"
                            }`}>
                              {msg.text}
                            </div>
                          </div>
                        );
                      })}
                      {chatLoading && (
                        <div className="flex items-start gap-2.5">
                          <div className="bg-slate-900 text-slate-400 py-3.5 px-5 rounded-2xl text-xs shadow-sm border border-slate-850 flex items-center gap-1.5 font-bold">
                            <span className="w-2 h-2 bg-amber-400 rounded-full animate-bounce" />
                            <span className="w-2 h-2 bg-amber-400 rounded-full animate-bounce [animation-delay:0.2s]" />
                            <span className="w-1.5 h-1.5 bg-amber-400 rounded-full animate-bounce [animation-delay:0.4s]" />
                          </div>
                        </div>
                      )}
                      <div ref={chatBottomRef} />
                    </div>

                    {/* Message Input line */}
                    <form onSubmit={handleSendChatMessage} className="p-3 border-t border-slate-850 bg-slate-950 flex items-center space-x-2">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="E.g. Book an audit discovery call for next Monday at 10am..."
                        className="flex-grow px-4 py-3 bg-slate-900 border border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:border-amber-500 focus:bg-slate-900 text-white placeholder-slate-500"
                      />
                      <button
                        type="submit"
                        disabled={!chatInput.trim() || chatLoading}
                        className="p-3 bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-45 text-slate-950 font-black rounded-xl transition-all cursor-pointer shadow-sm"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                )}
              </div>

            </div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

