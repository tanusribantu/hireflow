"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { db, auth } from "../../../lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { Badge, Card } from "../../components/ui";

type MatchResult = {
  matchScore: "Strong" | "Partial" | "Low";
  matchedSkills: string[];
  missingSkills: string[];
};

export default function JobDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { id } = params;
  const [job, setJob] = useState<any | null>(null);
  const [user, setUser] = useState<any>(null);
  const [isRecruiter, setIsRecruiter] = useState(false);
  const [hasApplied, setHasApplied] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [savingBucket, setSavingBucket] = useState(false);
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const snap = await getDoc(doc(db, "jobs", id));
      if (!snap.exists()) return setJob(null);
      setJob({ id: snap.id, ...(snap.data() as any) });
    }
    load();

    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        setIsRecruiter(false);
        setHasApplied(false);
        setIsSaved(false);
        setMatchResult(null);
        setMatchError(null);
        return;
      }

      try {
        setMatchResult(null);
        const profileSnapshot = await getDoc(doc(db, "users", u.uid));
        const profile = profileSnapshot.data() as { role?: string } | undefined;
        const recruiter = profile?.role === "recruiter";
        setIsRecruiter(recruiter);

        if (!recruiter) {
          setMatchLoading(true);
          setMatchError(null);
          const matchResponse = await fetch("/api/match/calculate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ candidateId: u.uid, jobId: id }),
          });
          const matchData = await matchResponse.json();
          if (!matchResponse.ok) {
            throw new Error(matchData.error || "Unable to calculate match");
          }
          setMatchResult(matchData as MatchResult);
        } else {
          setMatchResult(null);
        }
      } catch (error) {
        console.error("Failed to load candidate match:", error);
        setMatchError("Match details are unavailable right now.");
      } finally {
        setMatchLoading(false);
      }

      try {
        const token = await u.getIdToken();
        const response = await fetch("/api/applications/my-applications", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const data = await response.json();
          setHasApplied((data.applications || []).some((application: any) => application.jobId === id));
        }

        const savedResponse = await fetch("/api/saved-jobs", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (savedResponse.ok) {
          const savedData = await savedResponse.json();
          setIsSaved((savedData.savedJobs || []).some((savedItem: any) => savedItem.jobId === id));
        }
      } catch (error) {
        console.error("Failed to load application / saved job state:", error);
      }
    });
    return () => unsub();
  }, [id]);

  async function handleToggleSave() {
    if (!user) return router.push("/auth/signin");
    if (isRecruiter) return;
    setSavingBucket(true);
    setMessage(null);
    try {
      const token = await user.getIdToken();
      if (isSaved) {
        const res = await fetch(`/api/saved-jobs?jobId=${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to remove from bucket list");
        setIsSaved(false);
        setMessage("Removed from your bucket list.");
      } else {
        const res = await fetch("/api/saved-jobs", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ jobId: id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save to bucket list");
        setIsSaved(true);
        setMessage("Saved to your bucket list.");
      }
    } catch (err: any) {
      setMessage(err.message || "Failed to update bucket list");
    } finally {
      setSavingBucket(false);
    }
  }

  async function handleApply() {
    if (!user) return router.push("/auth/signin");
    if (hasApplied) return;
    setApplying(true);
    setMessage(null);
    try {
      const res = await fetch("/api/applications/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: user.uid, jobId: id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Failed to apply");
        return;
      }

      setMessage("Applied successfully.");
      setApplying(false);
      router.push("/applications");
    } catch (err: any) {
      setMessage(err.message || "Failed to apply");
    } finally {
      setApplying(false);
    }
  }

  if (job === null) {
    return (
      <div className="card max-w-2xl text-center">
        <h1 className="text-2xl font-bold text-[var(--ink)]">Job not found</h1>
        <p className="mt-2 text-[var(--ink-soft)]">This role may have been removed or is no longer accepting applications.</p>
        <Link href="/jobs" className="btn-primary mt-5">
          Back to jobs
        </Link>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="card max-w-2xl">
        <div className="animate-pulse space-y-3">
          <div className="h-6 w-1/3 rounded bg-[var(--line)]" />
          <div className="h-4 w-full rounded bg-[var(--line)]" />
          <div className="h-4 w-5/6 rounded bg-[var(--line)]" />
          <div className="h-4 w-2/3 rounded bg-[var(--line)]" />
        </div>
      </div>
    );
  }

  const isDeadlinePassed = Boolean(
    job?.applicationDeadline && new Date(`${job.applicationDeadline}T23:59:59`).getTime() < Date.now()
  );

  return (
    <div className="mx-auto max-w-4xl">
      <div className="card">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.14em] text-[var(--blue)]">Open role</p>
            <h1 className="mt-1 text-3xl font-bold text-[var(--ink)]">{job.title}</h1>
            {job.applicationDeadline && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge variant={isDeadlinePassed ? "status-rejected" : "status-screening"}>
                  {isDeadlinePassed ? "Deadline passed" : `Deadline: ${job.applicationDeadline}`}
                </Badge>
                {isDeadlinePassed ? (
                  <span className="text-xs font-semibold text-[#A33A3A]">Applications closed</span>
                ) : (
                  <span className="text-xs text-[var(--ink-faint)]">
                    Apply by end of day {job.applicationDeadline}
                  </span>
                )}
                {isSaved && (
                  <span className="rounded-full border border-[var(--gold)] bg-[var(--paper-raised)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink)]">
                    ★ In your bucket list
                  </span>
                )}
              </div>
            )}
            {!job.applicationDeadline && isSaved && (
              <div className="mt-3">
                <span className="rounded-full border border-[var(--gold)] bg-[var(--paper-raised)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink)]">
                  ★ In your bucket list
                </span>
              </div>
            )}
            {matchLoading && <p className="mt-3 text-sm text-slate-500">Calculating your match...</p>}
            {matchResult && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Badge variant={matchResult.matchScore === "Strong" ? "match-strong" : matchResult.matchScore === "Partial" ? "match-partial" : "match-low"}>
                  {matchResult.matchScore} Match
                </Badge>
                <span className="text-sm text-[var(--ink-faint)]">Based on your profile skills</span>
              </div>
            )}
            {matchError && <p className="mt-3 text-sm text-[var(--ink-faint)]">{matchError}</p>}
          </div>
          <Badge variant="status-new">
            {job.location} • {job.employmentType}
          </Badge>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-[1.4fr_0.6fr]">
          <div>
            <h2 className="text-lg font-semibold text-[var(--ink)]">Role description</h2>
            <p className="mt-3 text-[var(--ink-soft)]">{job.description}</p>
          </div>
          <Card className="bg-[var(--paper)] shadow-none space-y-4">
            {job.applicationDeadline && (
              <div className="border-b border-[var(--line)] pb-3">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Application deadline</h3>
                <p className="mt-1 text-sm font-semibold text-[var(--ink)]">
                  {new Date(`${job.applicationDeadline}T00:00:00`).toLocaleDateString(undefined, {
                    weekday: "short",
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </p>
                {isDeadlinePassed && (
                  <span className="mt-1 inline-block text-xs font-semibold text-[#A33A3A]">
                    Applications closed
                  </span>
                )}
              </div>
            )}
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Requirements</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {(job.requiredSkills || []).map((item: any) => (
                  <span key={typeof item === "string" ? item : item.skill} className="rounded-full border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-sm text-[var(--ink-soft)]">{typeof item === "string" ? item : item.skill}</span>
                ))}
              </div>
            </div>
          </Card>
        </div>

        {matchResult && (
          <div className="mt-6 grid gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-[#438158]">You have</h3>
              <p className="mt-2 text-sm text-[var(--ink-soft)]">
                {matchResult.matchedSkills.length > 0 ? matchResult.matchedSkills.join(", ") : "No matching skills yet"}
              </p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--ink-soft)]">Missing</h3>
              <p className="mt-2 text-sm text-[var(--ink-soft)]">
                {matchResult.missingSkills.length > 0 ? matchResult.missingSkills.join(", ") : "None - you match every listed skill"}
              </p>
            </div>
          </div>
        )}

        {message && <div className={`mt-5 rounded-xl px-3 py-2 text-sm ${message.includes("successfully") || message.includes("Saved") ? "border border-emerald-200 bg-emerald-50 text-emerald-700" : "border border-red-200 bg-red-50 text-red-700"}`}>{message}</div>}

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            onClick={handleApply}
            disabled={applying || hasApplied || isDeadlinePassed}
            className={hasApplied || isDeadlinePassed ? "btn-secondary cursor-not-allowed opacity-75" : "btn-primary"}
          >
            {hasApplied ? "Applied" : isDeadlinePassed ? "Deadline passed" : applying ? "Applying…" : "Apply now"}
          </button>
          {!isRecruiter && (
            <button
              type="button"
              onClick={handleToggleSave}
              disabled={savingBucket}
              className={`btn-secondary flex items-center gap-1.5 transition ${
                isSaved ? "!border-[var(--gold)] !text-[var(--ink)] bg-[var(--paper-raised)]" : ""
              }`}
            >
              <span className={isSaved ? "text-[var(--gold)]" : "text-[var(--ink-faint)]"}>
                {isSaved ? "★" : "☆"}
              </span>
              <span>{savingBucket ? "Updating…" : isSaved ? "Saved in bucket list" : "Save to bucket list"}</span>
            </button>
          )}
          <Link href="/jobs" className="btn-secondary">
            Back to jobs
          </Link>
        </div>
      </div>
    </div>
  );
}
