export const MIN_INTERVIEW_REJECTION_REASON_LENGTH = 30;
export const MAX_REJECTION_REASON_LENGTH = 1000;

export const INTERVIEW_STAGE_STATUSES = [
  "Interview Scheduled",
  "Interview Completed",
] as const;

export const SCREENING_STAGE_STATUSES = [
  "Applied",
  "Under Review",
  "Shortlisted",
] as const;

/** Returns true when the application's current status is an interview stage. */
export function isInterviewStageStatus(status: string | undefined | null): boolean {
  return typeof status === "string" && (INTERVIEW_STAGE_STATUSES as readonly string[]).includes(status);
}

/** Returns true when the application's current status is a screening/pre-interview stage. */
export function isScreeningStageStatus(status: string | undefined | null): boolean {
  return typeof status === "string" && (SCREENING_STAGE_STATUSES as readonly string[]).includes(status);
}

export const EMPLOYMENT_TYPE_OPTIONS = [
  { value: "full-time", label: "Full-time" },
  { value: "internship", label: "Internship" },
  { value: "remote", label: "Remote" },
] as const;

export type EmploymentTypeValue = (typeof EMPLOYMENT_TYPE_OPTIONS)[number]["value"];

