"use client";

import { MAX_REJECTION_REASON_LENGTH, MIN_INTERVIEW_REJECTION_REASON_LENGTH } from "../../lib/constants";
import { Textarea } from "./ui";

interface InterviewRejectionFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Shared detailed rejection reason textarea for interview-stage rejections. */
export function InterviewRejectionField({ id, value, onChange, disabled }: InterviewRejectionFieldProps) {
  const trimmedLength = value.trim().length;
  const remaining = Math.max(0, MIN_INTERVIEW_REJECTION_REASON_LENGTH - trimmedLength);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[11px] font-semibold text-[#A33A3A]">
          Detailed rejection reason (required)
        </label>
        <span
          className={`text-[11px] font-medium ${
            remaining === 0 ? "text-[#438158]" : "text-[#A33A3A]"
          }`}
        >
          {trimmedLength}/{MIN_INTERVIEW_REJECTION_REASON_LENGTH} min (max {MAX_REJECTION_REASON_LENGTH})
        </span>
      </div>
      <Textarea
        id={id}
        rows={3}
        value={value}
        maxLength={MAX_REJECTION_REASON_LENGTH}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        placeholder={`Provide specific interview feedback (at least ${MIN_INTERVIEW_REJECTION_REASON_LENGTH} characters)...`}
        className="mt-0 bg-[var(--paper-raised)] text-xs"
      />
      {remaining > 0 && (
        <p className="text-[11px] text-[#A33A3A]">
          Enter at least {remaining} more character{remaining === 1 ? "" : "s"} to confirm rejection.
        </p>
      )}
    </div>
  );
}
