export type UserRole = "candidate" | "recruiter";

export interface UserProfile {
  role: UserRole;
  name: string;
  email: string;
  phone?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
  skills?: string[];
  projects?: Array<{ title: string; description: string; demonstratesSkills: string[] }>;
  experience?: Array<{ company: string; role: string; startDate: string; endDate?: string }>;
  education?: Array<{ institution: string; degree: string; year: string }>;
  resumeUrl?: string;
  resumePath?: string;
  verifiedSkills?: Array<{ skill: string; verifiedAt: string }>;
  companyName?: string;
  companyEmail?: string;
  companyVerified?: boolean;
  notificationsEnabled?: boolean;
}

export interface JobPosting {
  recruiterId: string;
  title: string;
  description: string;
  requiredSkills: Array<{ skill: string; importance: "must-have" | "nice-to-have" }>;
  atsEnabled: boolean;
  location: string;
  employmentType: "full-time" | "internship" | "remote";
  experienceLevel: string;
  salaryRange: { min: number; max: number };
  status: "open" | "closed";
  createdAt: string;
  companyVerified?: boolean;
  applicationDeadline?: string;
  deadlineHistory?: Array<{ deadline: string; changedAt: string }>;
}

export type ApplicationStatus =
  | "Applied"
  | "Under Review"
  | "Shortlisted"
  | "Interview Scheduled"
  | "Interview Completed"
  | "Offer"
  | "Rejected";

export interface ApplicationRecord {
  candidateId: string;
  jobId: string;
  status: ApplicationStatus;
  statusHistory: Array<{ status: string; timestamp: string }>;
  matchScore: "Strong" | "Partial" | "Low";
  rejectionReason?: string;
  rejectionReasonSource?: "recruiter" | "system";
  appliedAt: string;
  interview?: {
    proposedSlots: string[];
    confirmedSlot?: string;
    mode?: "online" | "in-person";
    link?: string;
  };
}

export interface SavedJobRecord {
  id: string;
  jobId: string;
  savedAt: string;
  status: "saved" | "missed";
  job?: JobPosting & { id: string };
}

export type NotificationType = "deadline-reminder" | "deadline-missed" | "application-update" | "system";

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  jobId?: string;
  read: boolean;
  readAt?: string | null;
  createdAt: string;
  channel?: "in-app" | "email" | "both";
  emailSent?: boolean;
}

export type SkillEvidenceTier = "self-reported" | "project-backed" | "quiz-verified";
export type SkillImportance = "must-have" | "nice-to-have";
export type MatchVerdict = "Strong" | "Partial" | "Low";

export interface MatchSummary {
  verdict: MatchVerdict | null;
  reason: string;
  mustHaveTotal: number;
  mustHaveMatched: number;
  missingMustHaves: string[];
  matchedSkills: Array<{
    skill: string;
    evidenceTier: SkillEvidenceTier;
    importance: SkillImportance;
  }>;
  missingSkills: Array<{
    skill: string;
    importance: SkillImportance;
  }>;
}

export interface ApplicantView {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  statusHistory: Array<{ status: string; timestamp: string }>;
  appliedAt: string;
  rejectionReason?: string;
  rejectionReasonSource?: "recruiter" | "system";
  interview?: ApplicationRecord["interview"];
  candidate: {
    name: string;
    email: string;
  };
  match: MatchSummary;
}


