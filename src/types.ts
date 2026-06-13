export type CallType = 'auditing' | 'student-discovery' | 'consultation';

export interface CallTypeDetail {
  id: CallType;
  title: string;
  duration: number; // in minutes
  description: string;
  audience: string;
  icon: string;
}

export const CALL_TYPES: Record<CallType, CallTypeDetail> = {
  'auditing': {
    id: 'auditing',
    title: 'Enterprise ISO 45001 Auditing',
    duration: 30,
    description: 'Establish the scope of certification, readiness assessment, and milestone scheduling for a premier ISO 45001 Occupational Health & Safety Compliance audit.',
    audience: 'Executive Officers & EHS Directors',
    icon: 'ShieldCheck'
  },
  'student-discovery': {
    id: 'student-discovery',
    title: 'Sentinel Academy Admissions',
    duration: 15,
    description: 'Explore selective admissions for our private, executive-level ISO 45001 Lead Auditor and safety leadership training programs.',
    audience: 'Prospective Lead Auditors & Safety Managers',
    icon: 'GraduationCap'
  },
  'consultation': {
    id: 'consultation',
    title: 'EHS Advisory & Gap Analysis',
    duration: 45,
    description: 'Engage our senior lead auditors for elite gap analysis, preemptive safety compliance reviews, or high-risk mitigation strategy.',
    audience: 'Corporate General Counsel & EHS Vice Presidents',
    icon: 'MessageSquareText'
  }
};

export interface Booking {
  id: string;
  name: string;
  email: string;
  type: CallType;
  dateTime: string; // ISO String or YYYY-MM-DDTHH:mm
  notes?: string;
  status: 'confirmed' | 'cancelled';
  googleCalendarEventId?: string;
  createdAt: string;
}

export interface WorkingHours {
  start: string; // e.g. "09:00"
  end: string;   // e.g. "17:00"
  days: number[]; // e.g. [1, 2, 3, 4, 5] (Monday to Friday)
}

export interface ScopySettings {
  adminEmail: string;
  workingHours: WorkingHours;
  durations: Record<CallType, number>;
  chatbotInstruction: string;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}
