"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../../lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { Badge, Card } from "../components/ui";
import { LoadingCardList } from "../components/LoadingSkeleton";
import type { SavedJobRecord } from "../../lib/types";

export default function SavedJobsPage() {
  const router = useRouter();
  const [savedJobs, setSavedJobs] = useState<SavedJobRecord[]>([]);
  const [appliedJobIds, setAppliedJobIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) return;

      const profileSnap = await getDoc(doc(db, "users", currentUser.uid));
      if (profileSnap.exists() && profileSnap.data()?.role === "recruiter") {
        router.push("/my-listings");
        return;
      }

      const token = await currentUser.getIdToken();

      // Load saved jobs
      const savedRes = await fetch("/api/saved-jobs", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const savedData = await savedRes.json();
      if (!savedRes.ok) throw new Error(savedData.error || "Failed to load saved jobs");

      // Load applications to indicate applied status
      const appRes = await fetch("/api/applications/my-applications", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const appData = await appRes.json();
      const appliedSet = new Set<string>();
      if (appRes.ok) {
        (appData.applications || []).forEach((app: any) => appliedSet.add(app.jobId));
      }

      setSavedJobs(savedData.savedJobs || []);
      setAppliedJobIds(appliedSet);
    } catch (err: any) {
      console.error("Failed to load bucket list:", err);
      setError(err.message || "Failed to load bucket list");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        router.push("/auth/signin");
        return;
      }
      loadData();
    });
    return () => unsub();
  }, [router]);

  async function handleRemove(jobId: string) {
    const currentUser = auth.currentUser;
    if (!currentUser) return;

    setActionLoadingId(jobId);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch(`/api/saved-jobs?jobId=${encodeURIComponent(jobId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to remove job from bucket list");
      }
      setSavedJobs((prev) => prev.filter((item) => item.jobId !== jobId));
    } catch (err: any) {
      console.error("Error removing saved job:", err);
      alert(err.message || "Unable to remove job");
    } finally {
      setActionLoadingId(null);
    }
  }

  function getDeadlineInfo(deadlineStr?: string) {
    if (!deadlineStr) return null;
    const deadlineDate = new Date(`${deadlineStr}T23:59:59`);
    const now = new Date();
    const isPassed = deadlineDate.getTime() < now.getTime();
    const diffDays = Math.ceil((deadlineDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

    return {
      deadlineStr,
      isPassed,
      diffDays,
      isApproaching: !isPassed && diffDays <= 3,
    };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-[var(--blue)]">Candidate</p>
          <h1 className="mt-1 text-3xl font-bold text-[var(--ink)]">Candidate Bucket List</h1>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Saved job postings you want to monitor and apply to before their deadlines.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/jobs" className="btn-secondary">
            Browse jobs
          </Link>
          <Link href="/applications" className="btn-secondary">
            My applications
          </Link>
        </div>
      </div>

      {loading ? (
        <LoadingCardList count={3} />
      ) : error ? (
        <Card className="text-center">
          <p className="text-red-600">{error}</p>
        </Card>
      ) : savedJobs.length === 0 ? (
        <Card className="text-center py-12">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--paper-raised)] text-2xl text-[var(--gold)]">
            ★
          </div>
          <h2 className="mt-4 text-xl font-semibold text-[var(--ink)]">Your bucket list is empty</h2>
          <p className="mt-2 text-sm text-[var(--ink-soft)] max-w-md mx-auto">
            You haven’t saved any roles yet. Save jobs while browsing to keep track of openings and their application deadlines.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/jobs" className="btn-primary">
              Browse openings
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {savedJobs.map((saved) => {
            const job = saved.job;
            const deadlineInfo = getDeadlineInfo(job?.applicationDeadline);
            const hasApplied = appliedJobIds.has(saved.jobId);
            const isPassed = deadlineInfo?.isPassed || false;

            return (
              <Card key={saved.id} className="transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold text-[var(--ink)]">
                        {job?.title || "Job opening"}
                      </h2>
                      {job?.companyVerified && (
                        <Badge variant="verified-company">Verified Company</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[var(--ink-soft)]">
                      {job?.location || "Remote"} • {job?.employmentType || "Full-time"}
                      <span className="ml-2 text-xs text-[var(--ink-faint)]">
                        • Saved on {new Date(saved.savedAt).toLocaleDateString()}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {hasApplied ? (
                      <Badge variant="status-screening">Applied</Badge>
                    ) : isPassed ? (
                      <Badge variant="status-rejected">Deadline passed</Badge>
                    ) : deadlineInfo?.isApproaching ? (
                      <Badge variant="status-screening">
                        Deadline approaching ({deadlineInfo.diffDays} {deadlineInfo.diffDays === 1 ? "day" : "days"} left)
                      </Badge>
                    ) : deadlineInfo ? (
                      <Badge variant="status-new">Deadline: {deadlineInfo.deadlineStr}</Badge>
                    ) : (
                      <Badge variant="status-new">Open</Badge>
                    )}
                  </div>
                </div>

                {job?.description && (
                  <p className="mt-3 text-sm text-[var(--ink-soft)] line-clamp-2">
                    {job.description}
                  </p>
                )}

                {job?.requiredSkills && job.requiredSkills.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {job.requiredSkills.map((item: any) => (
                      <span
                        key={typeof item === "string" ? item : item.skill}
                        className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-0.5 text-xs text-[var(--ink-soft)]"
                      >
                        {typeof item === "string" ? item : item.skill}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
                  <button
                    type="button"
                    onClick={() => handleRemove(saved.jobId)}
                    disabled={actionLoadingId === saved.jobId}
                    className="btn-ghost text-xs text-[#A33A3A] hover:bg-[#FDF2F2]"
                  >
                    {actionLoadingId === saved.jobId ? "Removing…" : "Remove from bucket list"}
                  </button>

                  <div className="flex items-center gap-2">
                    <Link href={`/jobs/${saved.jobId}`} className="btn-secondary text-xs">
                      View details
                    </Link>
                    {hasApplied ? (
                      <Link href="/applications" className="btn-secondary text-xs">
                        View application
                      </Link>
                    ) : (
                      <Link
                        href={`/jobs/${saved.jobId}`}
                        className={`text-xs ${isPassed ? "btn-secondary cursor-not-allowed opacity-60" : "btn-primary"}`}
                      >
                        {isPassed ? "Deadline passed" : "Apply now"}
                      </Link>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
