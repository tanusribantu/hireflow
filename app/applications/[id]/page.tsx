"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { db, auth } from "../../../lib/firebase";
import { MIN_INTERVIEW_REJECTION_REASON_LENGTH, isInterviewStageStatus } from "../../../lib/constants";
import { doc, getDoc, getDocFromServer } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import ApplicationProgress from "../../components/ApplicationProgress";
import { InterviewRejectionField } from "../../components/InterviewRejectionField";
import { Badge, Card, Select } from "../../components/ui";

function statusVariant(status: string): "status-new" | "status-screening" | "status-interview" | "status-offer" | "status-rejected" {
  if (status === "Rejected") return "status-rejected";
  if (status === "Offer") return "status-offer";
  if (status === "Interview Scheduled" || status === "Interview Completed") return "status-interview";
  if (status === "Under Review" || status === "Shortlisted") return "status-screening";
  return "status-new";
}

export default function ApplicationPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { id } = params;
  const [app, setApp] = useState<any | null>(null);
  const [job, setJob] = useState<any | null>(null);
  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState<string | null>(null);
  const [canUpdate, setCanUpdate] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [newStatus, setNewStatus] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const snap = await getDocFromServer(doc(db, "applications", id));
      if (!snap.exists()) return setApp(null);
      const data = { id: snap.id, ...(snap.data() as any) };
      setApp(data);
      if (data.jobId) {
        const j = await getDocFromServer(doc(db, "jobs", data.jobId));
        if (j.exists()) setJob({ id: j.id, ...(j.data() as any) });
      }
    }
    load();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        setRole(null);
        setCanUpdate(false);
        return;
      }

      const profileSnapshot = await getDocFromServer(doc(db, "users", u.uid));
      const profile = profileSnapshot.exists() ? profileSnapshot.data() : null;
      setRole(profile?.role || null);
    });
    return () => unsub();
  }, [id]);

  useEffect(() => {
    setCanUpdate(role === "recruiter" && Boolean(user && job?.recruiterId === user.uid));
  }, [job, role, user]);

  useEffect(() => {
    if (app) setNewStatus(app.status || "Applied");
  }, [app]);

  if (app === null) return <div className="card">Application not found</div>;
  if (!app) return <div className="card">Loading…</div>;

  const status = app.status || (app.statusHistory && app.statusHistory[app.statusHistory.length-1]?.status) || 'Applied';
  const isInterviewRejection = newStatus === "Rejected" && isInterviewStageStatus(status);
  const isUpdateDisabled =
    updating || (isInterviewRejection && rejectionReason.trim().length < MIN_INTERVIEW_REJECTION_REASON_LENGTH);

  async function handleUpdate() {
    setUpdating(true);
    setMessage(null);
    setErrorMessage(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/applications/update-status', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          applicationId: id,
          newStatus,
          ...(isInterviewRejection ? { rejectionReason } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update');
      // reload
      const snap = await getDocFromServer(doc(db, 'applications', id));
      setApp({ id: snap.id, ...(snap.data() as any) });
      setRejectionReason("");
      setMessage('Status updated');
    } catch (err: any) {
      setErrorMessage(err.message || 'Update failed');
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Card>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Application tracker</p>
            <h2 className="mt-2 text-xl font-semibold text-[var(--ink)]">{job?.title || app.jobId}</h2>
          </div>
          <div className="text-right text-sm text-[var(--ink-faint)]">Applied: {new Date(app.appliedAt).toLocaleString()}</div>
        </div>

        <div className="mt-6">
          <Badge variant={statusVariant(status)}>{status}</Badge>
          <ApplicationProgress currentStatus={status} />
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-soft)]">Candidate</h3>
            <p className="mt-2 text-sm text-[var(--ink)]">{app.candidateId}</p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-soft)]">Job</h3>
            <p className="mt-2 text-sm text-[var(--ink)]">{job ? job.title : app.jobId}</p>
          </div>
        </div>

        <div className="mt-6 border-t border-[var(--line)] pt-6">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Status history</h3>
          <ul className="mt-3 space-y-2 text-sm text-[var(--ink-soft)]">
            {(app.statusHistory || []).map((s: any, i: number) => (
              <li key={i} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--paper)] px-3 py-2">
                <Badge variant={statusVariant(s.status)}>{s.status}</Badge>
                <span>{new Date(s.timestamp).toLocaleString()}</span>
              </li>
            ))}
          </ul>
          {status === "Rejected" && app.rejectionReason && (
            <p className="mt-3 rounded-xl border border-[#F2C7C7] bg-[#FFF2F2] px-3 py-2 text-sm text-[#A33A3A]">
              Reason{app.rejectionReasonSource === "system" ? " (system-generated)" : ""}: {app.rejectionReason}
            </p>
          )}
        </div>

        {canUpdate && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Update status</h3>
            <div className="mt-2 flex items-center gap-2">
              <Select
                value={newStatus}
                onChange={(e) => {
                  const nextStatus = e.target.value;
                  setNewStatus(nextStatus);
                  setMessage(null);
                  setErrorMessage(null);
                  if (nextStatus !== "Rejected") setRejectionReason("");
                }}
              >
                <option>Applied</option>
                <option>Under Review</option>
                <option>Shortlisted</option>
                <option>Interview Scheduled</option>
                <option>Interview Completed</option>
                <option>Offer</option>
                <option>Rejected</option>
              </Select>
              <button onClick={handleUpdate} disabled={isUpdateDisabled} className="btn-primary">{updating? 'Updating…':'Update'}</button>
            </div>
            {isInterviewRejection && (
              <div className="mt-3 rounded-xl border border-[#F2C7C7] bg-[#FFF8F8] p-3">
                <InterviewRejectionField
                  id="application-rejection-reason"
                  value={rejectionReason}
                  disabled={updating}
                  onChange={setRejectionReason}
                />
              </div>
            )}
            {errorMessage && (
              <div role="alert" className="mt-2 rounded-xl border border-[#F2C7C7] bg-[#FFF2F2] px-3 py-2 text-sm text-[#A33A3A]">
                {errorMessage}
              </div>
            )}
            {message && <div className="mt-2 text-sm text-[#438158]">{message}</div>}
          </div>
        )}
      </Card>
    </div>
  );
}
