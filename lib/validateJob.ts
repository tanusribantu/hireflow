import { EMPLOYMENT_TYPE_OPTIONS, type EmploymentTypeValue } from "./constants";

export const MIN_JOB_DESCRIPTION_LENGTH = 20;
export const MAX_JOB_DEADLINE_DAYS = 365;

const EMPLOYMENT_TYPE_VALUES: ReadonlySet<string> = new Set(
  EMPLOYMENT_TYPE_OPTIONS.map((option) => option.value)
);

export type JobValidationField =
  | "title"
  | "description"
  | "requiredSkills"
  | "location"
  | "employmentType"
  | "experienceLevel"
  | "salaryMin"
  | "salaryMax"
  | "applicationDeadline";

export type JobValidationErrors = Partial<Record<JobValidationField, string>>;

export interface NormalizedRequiredSkill {
  skill: string;
  importance: "must-have" | "nice-to-have";
}

export interface NormalizedJobInput {
  title: string;
  description: string;
  requiredSkills: NormalizedRequiredSkill[];
  atsEnabled: boolean;
  location: string;
  employmentType: EmploymentTypeValue;
  experienceLevel: string;
  salaryRange: { min: number; max: number };
  applicationDeadline: string;
}

export interface JobValidationResult {
  valid: boolean;
  errors: JobValidationErrors;
  normalized?: NormalizedJobInput;
}

const KOLKATA_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Returns today's YYYY-MM-DD calendar date in Asia/Kolkata. */
export function getKolkataTodayDateString(now: Date = new Date()): string {
  return KOLKATA_DATE_FORMATTER.format(now);
}

function parseCalendarDate(dateStr: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

function addCalendarDays(dateStr: string, days: number): string {
  const parsed = parseCalendarDate(dateStr);
  if (!parsed) return dateStr;
  const utcDate = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
  const y = String(utcDate.getUTCFullYear()).padStart(4, "0");
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Returns the maximum allowed YYYY-MM-DD deadline (today + 365 days in Asia/Kolkata). */
export function getMaxJobDeadlineDateString(now: Date = new Date()): string {
  return addCalendarDays(getKolkataTodayDateString(now), MAX_JOB_DEADLINE_DAYS);
}

/** Returns true when today's Asia/Kolkata calendar date is strictly after the deadline date. */
export function isDeadlinePassed(deadline: unknown, now: Date = new Date()): boolean {
  if (typeof deadline !== "string") return false;
  const trimmed = deadline.trim();
  if (!parseCalendarDate(trimmed)) return false;
  return getKolkataTodayDateString(now) > trimmed;
}

/** Returns whole Asia/Kolkata calendar days from today until deadline, or null if invalid. */
export function daysUntilDeadline(deadline: unknown, now: Date = new Date()): number | null {
  if (typeof deadline !== "string") return null;
  const trimmed = deadline.trim();
  const parsedDeadline = parseCalendarDate(trimmed);
  if (!parsedDeadline) return null;

  const parsedToday = parseCalendarDate(getKolkataTodayDateString(now));
  if (!parsedToday) return null;

  const deadlineUtcMs = Date.UTC(parsedDeadline.year, parsedDeadline.month - 1, parsedDeadline.day);
  const todayUtcMs = Date.UTC(parsedToday.year, parsedToday.month - 1, parsedToday.day);
  return Math.round((deadlineUtcMs - todayUtcMs) / 86_400_000);
}

/** Validates an application deadline date string and returns an error message or null. */
export function validateJobDeadline(deadline: unknown, now: Date = new Date()): string | null {
  if (typeof deadline !== "string" || !deadline.trim()) {
    return "Application deadline is required.";
  }

  const trimmed = deadline.trim();
  if (!parseCalendarDate(trimmed)) {
    return "Enter a valid calendar date (YYYY-MM-DD).";
  }

  const today = getKolkataTodayDateString(now);
  if (trimmed < today) {
    return "Application deadline cannot be earlier than today (Asia/Kolkata).";
  }

  const maxDate = addCalendarDays(today, MAX_JOB_DEADLINE_DAYS);
  if (trimmed > maxDate) {
    return `Application deadline cannot be more than ${MAX_JOB_DEADLINE_DAYS} days ahead.`;
  }

  return null;
}

/** Validates a full job creation payload and returns field errors plus normalized data when valid. */
export function validateJobInput(input: unknown, now: Date = new Date()): JobValidationResult {
  const data = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const errors: JobValidationErrors = {};

  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (!title) {
    errors.title = "Job title is required.";
  }

  const description = typeof data.description === "string" ? data.description.trim() : "";
  if (!description) {
    errors.description = "Job description is required.";
  } else if (description.length < MIN_JOB_DESCRIPTION_LENGTH) {
    errors.description = `Job description must be at least ${MIN_JOB_DESCRIPTION_LENGTH} characters.`;
  }

  const normalizedSkills: NormalizedRequiredSkill[] = [];
  if (!Array.isArray(data.requiredSkills) || data.requiredSkills.length === 0) {
    errors.requiredSkills = "Add at least one required skill.";
  } else {
    let invalidSkillFound = false;
    for (const entry of data.requiredSkills) {
      if (!entry || typeof entry !== "object") {
        invalidSkillFound = true;
        break;
      }
      const skillName = typeof (entry as any).skill === "string" ? (entry as any).skill.trim() : "";
      const importance = (entry as any).importance;
      if (!skillName || (importance !== "must-have" && importance !== "nice-to-have")) {
        invalidSkillFound = true;
        break;
      }
      normalizedSkills.push({ skill: skillName, importance });
    }
    if (invalidSkillFound || normalizedSkills.length === 0) {
      errors.requiredSkills = "Each required skill must have a name and valid importance.";
    }
  }

  const location = typeof data.location === "string" ? data.location.trim() : "";
  if (!location) {
    errors.location = "Location is required.";
  }

  const employmentType = typeof data.employmentType === "string" ? data.employmentType : "";
  if (!EMPLOYMENT_TYPE_VALUES.has(employmentType)) {
    errors.employmentType = "Select a valid employment type.";
  }

  const experienceLevel = typeof data.experienceLevel === "string" ? data.experienceLevel.trim() : "";
  if (!experienceLevel) {
    errors.experienceLevel = "Experience level is required.";
  }

  const rawSalaryRange =
    data.salaryRange && typeof data.salaryRange === "object"
      ? (data.salaryRange as Record<string, unknown>)
      : {};
  const minSalary = rawSalaryRange.min;
  const maxSalary = rawSalaryRange.max;

  const isValidMin = typeof minSalary === "number" && Number.isFinite(minSalary) && minSalary >= 0;
  const isValidMax = typeof maxSalary === "number" && Number.isFinite(maxSalary) && maxSalary >= 0;

  if (!isValidMin) {
    errors.salaryMin = "Salary min must be a valid non-negative number.";
  }
  if (!isValidMax) {
    errors.salaryMax = "Salary max must be a valid non-negative number.";
  }
  if (isValidMin && isValidMax && maxSalary < minSalary) {
    errors.salaryMax = "Salary max must be greater than or equal to salary min.";
  }

  const deadlineError = validateJobDeadline(data.applicationDeadline, now);
  if (deadlineError) {
    errors.applicationDeadline = deadlineError;
  }

  const valid = Object.keys(errors).length === 0;
  if (!valid) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors,
    normalized: {
      title,
      description,
      requiredSkills: normalizedSkills,
      atsEnabled: typeof data.atsEnabled === "boolean" ? data.atsEnabled : true,
      location,
      employmentType: employmentType as EmploymentTypeValue,
      experienceLevel,
      salaryRange: {
        min: minSalary as number,
        max: maxSalary as number,
      },
      applicationDeadline: (data.applicationDeadline as string).trim(),
    },
  };
}
