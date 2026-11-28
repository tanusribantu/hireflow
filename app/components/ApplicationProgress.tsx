"use client";

import React from "react";

const STATUSES = [
  "Applied",
  "Under Review",
  "Shortlisted",
  "Interview Scheduled",
  "Interview Completed",
  "Offer",
  "Rejected",
];

export default function ApplicationProgress({ currentStatus }: { currentStatus: string }) {
  const currentIndex = Math.max(0, STATUSES.indexOf(currentStatus));

  return (
    <div className="w-full">
      <div className="mb-3 flex items-start justify-between gap-1 text-xs text-[var(--ink-soft)] sm:text-sm">
        {STATUSES.map((s, i) => (
          <div key={s} className="min-w-0 flex-1 text-center">
            <div className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${i <= currentIndex ? "bg-[var(--blue)] text-white shadow-[0_5px_14px_rgba(36,81,245,0.2)]" : "border border-[var(--line)] bg-[var(--paper-raised)] text-[var(--ink-faint)]"}`}>{i + 1}</div>
            <div className="mt-2 leading-tight">{s}</div>
          </div>
        ))}
      </div>

      <div className="relative h-2 overflow-hidden rounded-full bg-[var(--line)]">
        <div className="absolute left-0 top-0 h-2 rounded-full bg-[var(--blue)] transition-[width] duration-300" style={{ width: `${(currentIndex / (STATUSES.length - 1)) * 100}%` }} />
      </div>
    </div>
  );
}
