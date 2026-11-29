"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { auth, db } from "../../lib/firebase";
import {
  getKolkataTodayDateString,
  getMaxJobDeadlineDateString,
  validateJobDeadline,
} from "../../lib/validateJob";
import { LoadingCardList } from "../components/LoadingSkeleton";
import { Badge, Card, Input } from "../components/ui";

export default function MyListingsPage() {
  const router = useRouter();
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [companyEmail, setCompanyEmail] = useState("");
  const [companyVerified, setCompanyVerified] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [confirmationUrl, setConfirmationUrl] = useState<string | null>(null);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [editingDeadline, setEditingDeadline] = useState("");
  const [savingDeadline, setSavingDeadline] = useState(false);
  const [deadlineFeedback, setDeadlineFeedback] = useState<{ id: string; message: string; isError?: boolean } | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/auth/signin");
        return;
      }

      try {
        const profileSnapshot = await getDocs(query(collection(db, "users"), where("role", "==", "recruiter")));
        const profile = profileSnapshot.docs.find((profileDoc) => profileDoc.id === user.uid)?.data() as any;
        setCompanyEmail(profile?.companyEmail || user.email || "");
        setCompanyVerified(Boolean(profile?.companyVerified));
        const q = query(collection(db, "jobs"), where("recruiterId", "==", user.uid));
        const snap = await getDocs(q);
        const results = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as any) }));
        setJobs(results.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()));
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  async function requestVerification() {
    setVerificationMessage(null);
    setConfirmationUrl(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("You must be signed in.");
      const token = await user.getIdToken();
      const response = await fetch("/api/company/verify", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ companyEmail }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Verification request failed");
      setVerificationMessage(data.message);
      setConfirmationUrl(data.confirmationUrl || null);
    } catch (error: any) {
      setVerificationMessage(error.message || "Verification request failed");
    }
  }

  function startEditingDeadline(job: any) {
    setEditingJobId(job.id);
    setEditingDeadline(job.applicationDeadline || "");
    setDeadlineFeedback(null);
  }

  function cancelEditingDeadline() {
    setEditingJobId(null);
    setEditingDeadline("");
    setDeadlineFeedback(null);
  }

  async function handleSaveDeadline(jobId: string) {
    const deadlineError = validateJobDeadline(editingDeadline);
    if (deadlineError) {
      setDeadlineFeedback({ id: jobId, message: deadlineError, isError: true });
      return;
    }
    setSavingDeadline(true);
    setDeadlineFeedback(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("You must be signed in.");
      const token = await user.getIdToken();
      const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/deadline`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ applicationDeadline: editingDeadline.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to update deadline");
      }

      const updatedDeadline = data.applicationDeadline || editingDeadline.trim();
      setJobs((prevJobs) =>
        prevJobs.map((j) => (j.id === jobId ? { ...j, applicationDeadline: updatedDeadline } : j))
      );
      setDeadlineFeedback({ id: jobId, message: "Deadline updated successfully!" });
      setEditingJobId(null);
    } catch (err: any) {
      console.error("Failed to update deadline:", err);
      setDeadlineFeedback({ id: jobId, message: err.message || "Failed to update deadline", isError: true });
    } finally {
      setSavingDeadline(false);
    }
  }

  const minDeadline = getKolkataTodayDateString();
  const maxDeadline = getMaxJobDeadlineDateString();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Recruiter workspace</p>
          <h1 className="mt-3 font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">My listings</h1>
        </div>
        <Link href="/jobs/new" className="btn-primary">
          Post a job
        </Link>
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex-1">
            <label htmlFor="company-email" className="block text-sm font-semibold text-[var(--ink)]">Company email</label>
            <Input id="company-email" value={companyEmail} onChange={(event) => setCompanyEmail(event.target.value)} className="max-w-md" type="email" />
            <p className="mt-1 text-xs leading-5 text-[var(--ink-faint)]">Use a work-domain address to verify your company.</p>
          </div>
          {companyVerified ? (
            <Badge variant="verified-company">Verified Company</Badge>
          ) : (
            <button type="button" onClick={requestVerification} className="btn-primary">Verify company</button>
          )}
        </div>
        {verificationMessage && <p className="mt-4 rounded-xl border border-[#BFE0C8] bg-[#F0FAF2] px-3 py-2 text-sm text-[#438158]">{verificationMessage}</p>}
        {confirmationUrl && (
          <div className="mt-4 rounded-2xl border border-[#D6DEFF] bg-[#F4F7FF] p-4">
            <p className="text-sm font-semibold text-[var(--ink)]">Local confirmation link</p>
            <p className="mt-1 text-xs leading-5 text-[var(--ink-soft)]">Email delivery is not configured, so use this link to complete verification in this environment.</p>
            <a href={confirmationUrl} target="_blank" rel="noreferrer" className="mt-3 block break-all text-sm font-semibold text-[var(--blue)] hover:text-[var(--blue-deep)]">Open confirmation link</a>
          </div>
        )}
      </Card>

      {loading ? (
        <LoadingCardList count={3} />
      ) : jobs.length === 0 ? (
        <Card className="text-center">
          <h2 className="text-xl font-semibold text-[var(--ink)]">No jobs posted yet</h2>
          <p className="mt-2 text-[var(--ink-soft)]">Create your first opening to start collecting candidates in one place.</p>
          <div className="mt-6 flex justify-center">
            <Link href="/jobs/new" className="btn-primary">
              Create listing
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <Card key={job.id}>
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-semibold text-[var(--ink)]">{job.title}</h2>
                    <Badge variant="status-new">
                      {job.status || "open"}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-[var(--ink-soft)]">{job.location} • {job.employmentType}</p>
                </div>
                <div className="flex gap-2">
                  <Link href={`/applicants?jobId=${job.id}`} className="btn-secondary">
                    View applicants
                  </Link>
                  <Link href={`/jobs/${job.id}`} className="btn-primary">
                    Open listing
                  </Link>
                </div>
              </div>

              <p className="mt-4 text-[var(--ink-soft)]">{job.description}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-[var(--ink-soft)]">
                {(job.requiredSkills || []).map((item: any) => (
                  <span key={typeof item === "string" ? item : item.skill} className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1">
                    {typeof item === "string" ? item : item.skill}
                  </span>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3.5">
                {editingJobId === job.id ? (() => {
                  const inlineDeadlineError = validateJobDeadline(editingDeadline);
                  return (
                    <div className="space-y-2">
                      <label htmlFor={`edit-deadline-${job.id}`} className="block text-xs font-bold text-[var(--ink)]">
                        Change application deadline (extend or prepone):
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          id={`edit-deadline-${job.id}`}
                          type="date"
                          min={minDeadline}
                          max={maxDeadline}
                          value={editingDeadline}
                          onChange={(e) => {
                            setEditingDeadline(e.target.value);
                            setDeadlineFeedback(null);
                          }}
                          className="mt-0 w-auto text-xs"
                        />
                        <button
                          type="button"
                          disabled={savingDeadline || Boolean(inlineDeadlineError)}
                          onClick={() => handleSaveDeadline(job.id)}
                          className="btn-primary text-xs py-2 px-4"
                        >
                          {savingDeadline ? "Saving…" : "Save deadline"}
                        </button>
                        <button
                          type="button"
                          disabled={savingDeadline}
                          onClick={cancelEditingDeadline}
                          className="btn-secondary text-xs py-2 px-3.5"
                        >
                          Cancel
                        </button>
                      </div>
                      {inlineDeadlineError && (
                        <p role="alert" className="text-xs font-medium text-[#A33A3A]">
                          {inlineDeadlineError}
                        </p>
                      )}
                    </div>
                  );
                })() : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                        Deadline:
                      </span>
                      {job.applicationDeadline ? (
                        <Badge variant="status-screening">{job.applicationDeadline}</Badge>
                      ) : (
                        <span className="text-xs text-[var(--ink-soft)]">No deadline set</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => startEditingDeadline(job)}
                      className="btn-ghost text-xs py-1.5 px-3"
                    >
                      {job.applicationDeadline ? "Change deadline" : "Set deadline"}
                    </button>
                  </div>
                )}
                {deadlineFeedback && deadlineFeedback.id === job.id && (
                  <p
                    className={`mt-2 text-xs font-semibold ${
                      deadlineFeedback.isError ? "text-[#A33A3A]" : "text-[#438158]"
                    }`}
                  >
                    {deadlineFeedback.message}
                  </p>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
