"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { collection, getDocs, query, where } from "firebase/firestore";
import { Suspense, useEffect, useState } from "react";
import { auth, db } from "../../lib/firebase";
import { MIN_INTERVIEW_REJECTION_REASON_LENGTH, isInterviewStageStatus, isScreeningStageStatus } from "../../lib/constants";
import { InterviewRejectionField } from "../components/InterviewRejectionField";
import { LoadingCardList } from "../components/LoadingSkeleton";
import { Badge, Card, Select } from "../components/ui";

const columns = [
  { label: "New", statuses: ["Applied"] },
  { label: "Screening", statuses: ["Under Review", "Shortlisted"] },
  { label: "Interview Scheduled", statuses: ["Interview Scheduled"] },
  { label: "Interview Completed", statuses: ["Interview Completed"] },
  { label: "Offer", statuses: ["Offer"] },
  { label: "Rejected", statuses: ["Rejected"] },
];

const matchFilterOptions = ["All", "Low", "Partial", "Strong"] as const;
type MatchFilter = (typeof matchFilterOptions)[number];

function matchBadgeVariant(matchScore: string | null): "match-strong" | "match-partial" | "match-low" {
  if (matchScore === "Strong") return "match-strong";
  if (matchScore === "Partial") return "match-partial";
  return "match-low";
}

function statusBadgeVariant(status: string): "status-new" | "status-screening" | "status-interview" | "status-offer" | "status-rejected" {
  if (status === "Rejected") return "status-rejected";
  if (status === "Offer") return "status-offer";
  if (status === "Interview Scheduled" || status === "Interview Completed") return "status-interview";
  if (status === "Under Review" || status === "Shortlisted") return "status-screening";
  return "status-new";
}

function normalizeSkillName(skill: string) {
  return skill.trim().toLowerCase();
}

function chooseHigherEvidenceTier(current: string | undefined, incoming: string) {
  const weights: Record<string, number> = {
    "self-reported": 1,
    "project-backed": 2,
    "quiz-verified": 3,
  };
  const currentWeight = current ? weights[current] ?? 0 : 0;
  const incomingWeight = weights[incoming] ?? 0;
  return incomingWeight > currentWeight ? incoming : current ?? incoming;
}

function buildCandidateSkillEvidence(candidate: any) {
  const evidenceMap: Record<string, string> = {};
  for (const skill of Array.isArray(candidate?.skills) ? candidate.skills : []) {
    if (typeof skill !== "string") continue;
    const normalized = normalizeSkillName(skill);
    evidenceMap[normalized] = chooseHigherEvidenceTier(evidenceMap[normalized], "self-reported");
  }
  for (const project of Array.isArray(candidate?.projects) ? candidate.projects : []) {
    if (!project || !Array.isArray(project.demonstratesSkills)) continue;
    for (const skill of project.demonstratesSkills) {
      if (typeof skill !== "string") continue;
      const normalized = normalizeSkillName(skill);
      evidenceMap[normalized] = chooseHigherEvidenceTier(evidenceMap[normalized], "project-backed");
    }
  }
  for (const entry of Array.isArray(candidate?.verifiedSkills) ? candidate.verifiedSkills : []) {
    const skillName = typeof entry === "string" ? entry : entry?.skill;
    if (typeof skillName !== "string") continue;
    const normalized = normalizeSkillName(skillName);
    evidenceMap[normalized] = chooseHigherEvidenceTier(evidenceMap[normalized], "quiz-verified");
  }
  return evidenceMap;
}

function calculateWeightedMatch(candidate: any, job: any) {
  const evidenceMap = buildCandidateSkillEvidence(candidate);
  const requiredSkills = Array.isArray(job?.requiredSkills) ? job.requiredSkills : [];

  if (!requiredSkills.length) {
    return { matchScore: null, matchedSkills: [], missingSkills: [] };
  }

  let weightedTotal = 0;
  let maxPossible = 0;
  const matchedSkills: Array<{ skill: string; evidenceTier: string }> = [];
  const missingSkills: Array<{ skill: string; importance: string }> = [];

  for (const requiredSkill of requiredSkills) {
    const skillName = typeof requiredSkill === "string" ? requiredSkill : requiredSkill?.skill;
    if (typeof skillName !== "string") continue;
    const normalized = normalizeSkillName(skillName);
    const importance = typeof requiredSkill === "string" ? "nice-to-have" : requiredSkill?.importance === "must-have" ? "must-have" : "nice-to-have";
    const importanceWeight = importance === "must-have" ? 3 : 1;
    maxPossible += 3 * importanceWeight;

    const evidenceTier = evidenceMap[normalized];
    if (!evidenceTier) {
      missingSkills.push({ skill: skillName.trim(), importance });
      continue;
    }

    const evidenceWeight = evidenceTier === "quiz-verified" ? 3 : evidenceTier === "project-backed" ? 2 : 1;
    weightedTotal += evidenceWeight * importanceWeight;
    matchedSkills.push({ skill: skillName.trim(), evidenceTier });
  }

  if (maxPossible === 0) {
    return { matchScore: null, matchedSkills: [], missingSkills: [] };
  }

  const percentage = (weightedTotal / maxPossible) * 100;
  const matchScore = percentage > 70 ? "Strong" : percentage >= 40 ? "Partial" : "Low";

  return { matchScore, matchedSkills, missingSkills };
}

function ApplicantsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [pendingStatusById, setPendingStatusById] = useState<Record<string, string>>({});
  const [actionErrorById, setActionErrorById] = useState<Record<string, string>>({});
  const [resumeLoadingById, setResumeLoadingById] = useState<Record<string, boolean>>({});
  const [resumeErrorById, setResumeErrorById] = useState<Record<string, string>>({});
  const [matchFilter, setMatchFilter] = useState<MatchFilter>("All");

  async function loadApplicants(user: any) {
    const jobsSnap = await getDocs(query(collection(db, "jobs"), where("recruiterId", "==", user.uid)));
    const jobDocs = jobsSnap.docs.map((jobDoc) => ({ id: jobDoc.id, ...(jobDoc.data() as any) }));
    const jobIdFilter = searchParams.get("jobId");
    const filteredJobs = jobIdFilter ? jobDocs.filter((job) => job.id === jobIdFilter) : jobDocs;
    const token = await user.getIdToken();
    const results = await Promise.all(filteredJobs.map(async (job) => {
      const response = await fetch(`/api/applications/job-applicants?jobId=${encodeURIComponent(job.id)}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load applicants");
      const applications = (data.applications || []).map((application: any) => ({
        ...application,
        ...(application.candidate ? calculateWeightedMatch(application.candidate, job) : { matchScore: null, matchedSkills: [], missingSkills: [] }),
      }));
      return { ...job, applications };
    }));
    setItems(results);
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/auth/signin");
        return;
      }
      try {
        setLoading(true);
        setError(null);
        await loadApplicants(user);
      } catch (loadError: any) {
        console.error("Failed to load recruiter applicants:", loadError);
        setError(loadError.message || "Unable to load applicants");
      } finally {
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [router, searchParams]);

  function clearPendingRejection(applicationId: string) {
    setPendingStatusById((pending) => {
      const next = { ...pending };
      delete next[applicationId];
      return next;
    });
    setActionErrorById((prev) => {
      const next = { ...prev };
      delete next[applicationId];
      return next;
    });
  }

  async function updateStatus(application: any, newStatus: string, rejectionReason?: string) {
    const user = auth.currentUser;
    if (!user) {
      router.push("/auth/signin");
      return;
    }
    setUpdatingId(application.id);
    setActionErrorById((prev) => {
      const next = { ...prev };
      delete next[application.id];
      return next;
    });
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/applications/update-status", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ applicationId: application.id, newStatus, rejectionReason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to update status");
      await loadApplicants(user);
      clearPendingRejection(application.id);
      setReasonById((prev) => {
        const next = { ...prev };
        delete next[application.id];
        return next;
      });
    } catch (updateError: any) {
      console.error("Failed to update application status:", updateError);
      setActionErrorById((prev) => ({
        ...prev,
        [application.id]: updateError.message || "Unable to update status",
      }));
    } finally {
      setUpdatingId(null);
    }
  }

  function handleStatusSelection(application: any, newStatus: string) {
    const currentStatus = application.status || "Applied";
    setActionErrorById((prev) => {
      const next = { ...prev };
      delete next[application.id];
      return next;
    });

    if (newStatus === currentStatus) {
      clearPendingRejection(application.id);
      return;
    }

    const requiresRejectionPrompt =
      newStatus === "Rejected" && (isScreeningStageStatus(currentStatus) || isInterviewStageStatus(currentStatus));
    if (requiresRejectionPrompt) {
      setPendingStatusById({ ...pendingStatusById, [application.id]: newStatus });
      return;
    }

    clearPendingRejection(application.id);
    updateStatus(application, newStatus);
  }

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

  const filteredJobs = items.map((job) => ({
    ...job,
    applications: (job.applications || []).filter((application: any) => matchFilter === "All" || application.matchScore === matchFilter),
  }));

  const activeJobId = searchParams.get("jobId");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Recruiter workspace</p>
          <h1 className="mt-2 font-[var(--font-fraunces)] text-3xl sm:text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">
            Applicant pipeline
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Kanban workflow to track, filter, and advance candidates through hiring stages.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/my-listings" className="btn-secondary">
            My listings
          </Link>
          <Link href="/jobs/new" className="btn-primary">
            Post a job
          </Link>
        </div>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="text-sm font-semibold text-[var(--ink)]">Match score filter</p>
            <p className="text-xs text-[var(--ink-faint)]">Filter applicants by ATS match strength band.</p>
          </div>
          {activeJobId && (
            <div className="flex items-center gap-2 rounded-full border border-[#D6DEFF] bg-[#F4F7FF] px-3 py-1 text-xs text-[var(--blue)]">
              <span>Filtered by job</span>
              <Link href="/applicants" className="font-bold hover:underline" title="Clear job filter">
                ✕ Clear
              </Link>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          <label htmlFor="match-filter-select" className="text-xs font-medium text-[var(--ink-soft)]">
            Band:
          </label>
          <Select
            id="match-filter-select"
            value={matchFilter}
            onChange={(event) => setMatchFilter(event.target.value as MatchFilter)}
            aria-label="Filter by match score"
            className="mt-0 w-auto min-w-[130px] text-sm"
          >
            {matchFilterOptions.map((option) => (
              <option key={option} value={option}>
                {option === "All" ? "All match scores" : `${option} match`}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {loading ? (
        <LoadingCardList count={3} />
      ) : error ? (
        <Card className="text-center">
          <p className="text-[#A33A3A] font-semibold">{error}</p>
        </Card>
      ) : filteredJobs.length === 0 ? (
        <Card className="text-center py-12">
          <h2 className="text-xl font-semibold text-[var(--ink)]">No applicants found</h2>
          <p className="mt-2 text-sm text-[var(--ink-soft)]">
            {activeJobId
              ? "No applications found for this specific job listing."
              : "Candidates will appear here as soon as they submit applications."}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {activeJobId && (
              <Link href="/applicants" className="btn-secondary">
                View all jobs
              </Link>
            )}
            <Link href="/jobs/new" className="btn-primary">
              Post a new job
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-10">
          {filteredJobs.map((job) => {
            const totalApplicants = (job.applications || []).length;
            return (
              <section key={job.id} className="space-y-4">
                <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-5 shadow-[0_4px_16px_rgba(20,24,43,0.03)] sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-xl font-bold text-[var(--ink)]">{job.title}</h2>
                      <Badge variant="status-new">{job.status || "open"}</Badge>
                      <span className="text-xs text-[var(--ink-faint)]">
                        {totalApplicants} {totalApplicants === 1 ? "candidate" : "candidates"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-soft)]">
                      {job.location} {job.employmentType ? `• ${job.employmentType}` : ""}
                    </p>
                  </div>
                  <Link href={`/jobs/${job.id}/applicants`} className="btn-secondary self-start sm:self-auto">
                    Open job view →
                  </Link>
                </div>

                <div className="flex gap-4 overflow-x-auto pb-4 pt-1">
                  {columns.map((column) => {
                    const applications = (job.applications || []).filter((application: any) =>
                      column.statuses.includes(application.status || "Applied")
                    );
                    const columnBadgeVariant = statusBadgeVariant(column.statuses[0]);

                    return (
                      <div
                        key={column.label}
                        className="flex min-w-[290px] max-w-[320px] flex-1 flex-col rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-3.5"
                      >
                        <div className="flex items-center justify-between pb-2">
                          <h3 className="text-sm font-bold tracking-tight text-[var(--ink)]">{column.label}</h3>
                          <Badge variant={columnBadgeVariant}>{applications.length}</Badge>
                        </div>

                        <div className="mt-2 flex-1 space-y-3">
                          {applications.map((application: any) => {
                            const isUpdating = updatingId === application.id;
                            const isPendingRejection = pendingStatusById[application.id] === "Rejected";

                            return (
                              <article
                                key={application.id}
                                className={`rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-4 shadow-[0_4px_18px_rgba(20,24,43,0.04)] transition ${
                                  isUpdating ? "opacity-60" : "hover:border-[var(--blue)]/40 hover:shadow-[0_8px_24px_rgba(20,24,43,0.08)]"
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <h4 className="truncate font-semibold text-[var(--ink)]">
                                      {application.candidate?.name || "Candidate"}
                                    </h4>
                                    {application.candidate?.email && (
                                      <p className="truncate text-xs text-[var(--ink-faint)]">
                                        {application.candidate.email}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex-shrink-0">
                                    {application.matchScore ? (
                                      <Badge variant={matchBadgeVariant(application.matchScore)}>
                                        {application.matchScore}
                                      </Badge>
                                    ) : (
                                      <Badge variant="match-low">N/A</Badge>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  <Badge variant={statusBadgeVariant(application.status || "Applied")}>
                                    {application.status || "Applied"}
                                  </Badge>
                                  <button
                                    type="button"
                                    disabled={Boolean(resumeLoadingById[application.id])}
                                    onClick={() => handleOpenResume(application.id)}
                                    className="text-xs font-semibold text-[var(--blue)] hover:underline disabled:opacity-50"
                                  >
                                    {resumeLoadingById[application.id] ? "Loading..." : "Resume"}
                                  </button>
                                </div>
                                {resumeErrorById[application.id] && (
                                  <p className="mt-1 text-xs font-medium text-[#A33A3A]">
                                    {resumeErrorById[application.id]}
                                  </p>
                                )}

                                {Array.isArray(application.candidate?.skills) && application.candidate.skills.length > 0 && (
                                  <div className="mt-3 flex flex-wrap gap-1">
                                    {application.candidate.skills.slice(0, 3).map((skill: string) => (
                                      <span
                                        key={skill}
                                        className="rounded-md border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-[11px] text-[var(--ink-soft)]"
                                      >
                                        {skill}
                                      </span>
                                    ))}
                                    {application.candidate.skills.length > 3 && (
                                      <span className="self-center text-[10px] text-[var(--ink-faint)]">
                                        +{application.candidate.skills.length - 3}
                                      </span>
                                    )}
                                  </div>
                                )}

                                <div className="mt-3.5 border-t border-[var(--line)] pt-3">
                                  <label
                                    htmlFor={`stage-select-${application.id}`}
                                    className="block text-[10px] font-bold uppercase tracking-wider text-[var(--ink-faint)]"
                                  >
                                    Move pipeline stage
                                  </label>
                                  <Select
                                    id={`stage-select-${application.id}`}
                                    value={pendingStatusById[application.id] || application.status || "Applied"}
                                    disabled={isUpdating}
                                    onChange={(event) => handleStatusSelection(application, event.target.value)}
                                    className="mt-1 text-xs"
                                  >
                                    {columns
                                      .flatMap((stage) => stage.statuses)
                                      .map((status) => (
                                        <option key={status} value={status}>
                                          {status}
                                        </option>
                                      ))}
                                  </Select>

                                  {isPendingRejection && (() => {
                                    const isInterviewRejection = isInterviewStageStatus(application.status);
                                    const trimmedReason = (reasonById[application.id] || "").trim();
                                    const isConfirmDisabled =
                                      isUpdating ||
                                      (isInterviewRejection &&
                                        trimmedReason.length < MIN_INTERVIEW_REJECTION_REASON_LENGTH);

                                    return (
                                      <div className="mt-2.5 space-y-2 rounded-xl border border-[#F2C7C7] bg-[#FFF8F8] p-2.5">
                                        {isInterviewRejection ? (
                                          <InterviewRejectionField
                                            id={`rejection-reason-${application.id}`}
                                            value={reasonById[application.id] || ""}
                                            disabled={isUpdating}
                                            onChange={(value) =>
                                              setReasonById({ ...reasonById, [application.id]: value })
                                            }
                                          />
                                        ) : (
                                          <>
                                            <p className="text-[11px] font-semibold text-[#A33A3A]">Quick rejection reason</p>
                                            <Select
                                              value={reasonById[application.id] || ""}
                                              aria-label="Rejection reason"
                                              onChange={(event) =>
                                                setReasonById({ ...reasonById, [application.id]: event.target.value })
                                              }
                                              className="mt-0 bg-[var(--paper-raised)] text-xs"
                                            >
                                              <option value="">Optional rejection reason</option>
                                              <option>Skills mismatch</option>
                                              <option>Experience level</option>
                                              <option>Location</option>
                                              <option>Position filled</option>
                                            </Select>
                                          </>
                                        )}
                                        <div className="flex gap-2">
                                          <button
                                            type="button"
                                            disabled={isConfirmDisabled}
                                            onClick={() =>
                                              updateStatus(application, "Rejected", reasonById[application.id])
                                            }
                                            className="btn-secondary flex-1 text-xs font-semibold text-[#A33A3A] hover:bg-[#FDE8E8]"
                                          >
                                            {isUpdating ? "Updating..." : "Confirm rejection"}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isUpdating}
                                            onClick={() => clearPendingRejection(application.id)}
                                            className="btn-ghost px-3 text-xs"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })()}

                                  {actionErrorById[application.id] && (
                                    <p
                                      role="alert"
                                      className="mt-2 rounded-lg border border-[#F2C7C7] bg-[#FFF2F2] px-2.5 py-1.5 text-xs font-medium text-[#A33A3A]"
                                    >
                                      {actionErrorById[application.id]}
                                    </p>
                                  )}

                                  {isUpdating && (
                                    <p className="mt-2 text-center text-xs font-medium text-[var(--blue)]">
                                      Updating status...
                                    </p>
                                  )}
                                </div>
                              </article>
                            );
                          })}

                          {applications.length === 0 && (
                            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--line)] py-8 text-center text-xs text-[var(--ink-faint)]">
                              No candidates in this stage
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ApplicantsPage() {
  return <Suspense fallback={<LoadingCardList count={3} />}><ApplicantsPageContent /></Suspense>;
}
