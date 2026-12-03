"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { useEffect, useState } from "react";
import { auth } from "../../../../lib/firebase";
import type { ApplicantView, MatchVerdict } from "../../../../lib/types";
import { LoadingCardList } from "../../../components/LoadingSkeleton";
import { Badge, Card } from "../../../components/ui";

function statusBadgeVariant(status: string): "status-new" | "status-screening" | "status-interview" | "status-offer" | "status-rejected" {
  if (status === "Rejected") return "status-rejected";
  if (status === "Offer") return "status-offer";
  if (status === "Interview Scheduled" || status === "Interview Completed") return "status-interview";
  if (status === "Under Review" || status === "Shortlisted") return "status-screening";
  return "status-new";
}

function matchBadgeVariant(verdict: MatchVerdict | string | null | undefined): "match-strong" | "match-partial" | "match-low" {
  if (verdict === "Strong") return "match-strong";
  if (verdict === "Partial") return "match-partial";
  return "match-low";
}

export default function JobApplicantsPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [job, setJob] = useState<any>(null);
  const [applications, setApplications] = useState<ApplicantView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resumeLoadingById, setResumeLoadingById] = useState<Record<string, boolean>>({});
  const [resumeErrorById, setResumeErrorById] = useState<Record<string, string>>({});

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/auth/signin");
        return;
      }

      try {
        const token = await user.getIdToken();
        const response = await fetch(`/api/applications/job-applicants?jobId=${encodeURIComponent(params.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load applicants");
        setJob(data.job);
        setApplications(data.applications || []);
      } catch (loadError: any) {
        console.error("Failed to load applicants:", loadError);
        setError(loadError.message || "Unable to load applicants");
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [params.id, router]);

  async function handleOpenResume(applicationId: string) {
    const tab = window.open("", "_blank");
    setResumeLoadingById((prev) => ({ ...prev, [applicationId]: true }));
    setResumeErrorById((prev) => {
      const next = { ...prev };
      delete next[applicationId];
      return next;
    });

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error("Missing auth token");
      }

      const response = await fetch("/api/resume/link", {
        method: "POST",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ applicationId }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.url) {
        throw new Error("Resume not available");
      }

      if (tab) {
        tab.location.href = data.url;
      } else {
        window.open(data.url, "_blank");
      }
    } catch {
      tab?.close();
      setResumeErrorById((prev) => ({ ...prev, [applicationId]: "Resume not available" }));
    } finally {
      setResumeLoadingById((prev) => {
        const next = { ...prev };
        delete next[applicationId];
        return next;
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Recruiter workspace</p>
          <h1 className="mt-2 font-[var(--font-fraunces)] text-3xl sm:text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">
            Job applicants
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            {job?.title ? `Reviewing candidates for ${job.title}` : "Reviewing applicants"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/applicants?jobId=${params.id}`} className="btn-secondary">
            ← Pipeline view
          </Link>
          <Link href="/my-listings" className="btn-secondary">
            My listings
          </Link>
        </div>
      </div>

      {job && (
        <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-[var(--ink)]">{job.title}</h2>
              <Badge variant="status-new">{job.status || "open"}</Badge>
              <span className="text-xs text-[var(--ink-faint)]">
                {applications.length} {applications.length === 1 ? "applicant" : "applicants"}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-soft)]">
              {job.location} {job.employmentType ? `• ${job.employmentType}` : ""}
            </p>
            {Array.isArray(job.requiredSkills) && job.requiredSkills.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-[var(--ink-faint)]">Skills:</span>
                {job.requiredSkills.map((item: any) => {
                  const skillName = typeof item === "string" ? item : item.skill;
                  return (
                    <span
                      key={skillName}
                      className="rounded-md border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-[11px] text-[var(--ink-soft)]"
                    >
                      {skillName}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          <Link href={`/jobs/${job.id}`} className="btn-ghost self-start sm:self-auto text-xs">
            View public post ↗
          </Link>
        </Card>
      )}

      {loading ? (
        <LoadingCardList count={3} />
      ) : error ? (
        <Card className="text-center">
          <p className="font-semibold text-[#A33A3A]">{error}</p>
        </Card>
      ) : applications.length === 0 ? (
        <Card className="py-12 text-center">
          <h2 className="text-xl font-semibold text-[var(--ink)]">No applications yet</h2>
          <p className="mt-2 text-sm text-[var(--ink-soft)]">
            Candidates who apply to this role will appear here with their match score and profile details.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href={`/applicants?jobId=${params.id}`} className="btn-secondary">
              Open pipeline Kanban
            </Link>
            <Link href={`/jobs/${params.id}`} className="btn-primary">
              View public listing
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {applications.map((application) => {
            const candidateName = application.candidate?.name || "Candidate";
            const candidateEmail = application.candidate?.email || "";
            const status = application.status || "Applied";
            const mustHaveMatched = application.match?.mustHaveMatched ?? 0;
            const mustHaveTotal = application.match?.mustHaveTotal ?? 0;
            const missingMustHaves = application.match?.missingMustHaves || [];
            const visibleMissing = missingMustHaves.slice(0, 3);
            const extraMissing = missingMustHaves.length - visibleMissing.length;

            return (
              <Card
                key={application.id}
                className="transition hover:-translate-y-0.5 hover:border-[var(--blue)]/40 hover:shadow-[0_12px_32px_rgba(20,24,43,0.08)]"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-lg font-bold text-[var(--ink)]">{candidateName}</h3>
                      <Badge variant={statusBadgeVariant(status)}>{status}</Badge>
                      <Badge
                        variant={matchBadgeVariant(application.match?.verdict)}
                        title={application.match?.reason || ""}
                      >
                        {application.match?.verdict ? `${application.match.verdict} match` : "Not scored"}
                      </Badge>
                    </div>

                    {candidateEmail && (
                      <p className="text-xs text-[var(--ink-faint)]">{candidateEmail}</p>
                    )}

                    <p className="pt-1 text-xs text-[var(--ink-soft)]">
                      {mustHaveMatched} of {mustHaveTotal} must-haves
                      {missingMustHaves.length > 0 && (
                        <span className="text-[var(--ink-faint)]">
                          {" "}— missing: {visibleMissing.join(", ")}
                          {extraMissing > 0 ? ` +${extraMissing}` : ""}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <p className="text-xs text-[var(--ink-faint)]">
                      Applied {new Date(application.appliedAt || Date.now()).toLocaleDateString()}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(resumeLoadingById[application.id])}
                        onClick={() => handleOpenResume(application.id)}
                        className="btn-ghost text-xs disabled:opacity-50"
                      >
                        {resumeLoadingById[application.id] ? "Loading..." : "Resume"}
                      </button>
                      <Link href={`/applications/${application.id}`} className="btn-primary text-xs">
                        Review application →
                      </Link>
                    </div>
                    {resumeErrorById[application.id] && (
                      <p className="text-xs font-medium text-[#A33A3A]">
                        {resumeErrorById[application.id]}
                      </p>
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