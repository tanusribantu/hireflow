"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { useEffect, useState } from "react";
import { auth } from "../../lib/firebase";
import { LoadingCardList } from "../components/LoadingSkeleton";
import { Badge } from "../components/ui";

function statusVariant(status: string): "status-new" | "status-screening" | "status-interview" | "status-offer" | "status-rejected" {
  if (status === "Rejected") return "status-rejected";
  if (status === "Offer") return "status-offer";
  if (status === "Interview Scheduled" || status === "Interview Completed") return "status-interview";
  if (status === "Under Review" || status === "Shortlisted") return "status-screening";
  return "status-new";
}

export default function MyApplicationsPage() {
  const router = useRouter();
  const [apps, setApps] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadApplications(user: any) {
    const token = await user.getIdToken();
    const response = await fetch("/api/applications/my-applications", {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load applications");
    setApps(data.applications || []);
  }

  useEffect(() => {
    let refreshTimer: number | undefined;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/auth/signin");
        return;
      }

      try {
        await loadApplications(user);
        refreshTimer = window.setInterval(() => {
          loadApplications(user).catch((refreshError) => console.error("Failed to refresh applications:", refreshError));
        }, 10000);
      } catch (loadError: any) {
        console.error("Failed to load my applications:", loadError);
        setError(loadError.message || "Unable to load applications");
      } finally {
        setLoading(false);
      }
    });

    return () => {
      unsubscribe();
      if (refreshTimer !== undefined) window.clearInterval(refreshTimer);
    };
  }, [router]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-[var(--blue)]">Candidate</p>
          <h1 className="mt-1 text-3xl font-bold text-[var(--ink)]">My Applications</h1>
        </div>
        <Link href="/jobs" className="btn-primary">
          Browse jobs
        </Link>
      </div>

      {loading ? (
        <LoadingCardList count={3} />
      ) : error ? (
        <div className="card text-center">
          <p className="text-red-600">{error}</p>
        </div>
      ) : apps.length === 0 ? (
        <div className="card text-center">
          <h2 className="text-xl font-semibold text-[var(--ink)]">No applications yet</h2>
          <p className="mt-2 text-[var(--ink-soft)]">Start by exploring open roles and applying to the jobs that match your skills.</p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/jobs" className="btn-primary">
              Explore jobs
            </Link>
            <Link href="/profile" className="btn-secondary">
              Update profile
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {apps.map((application) => (
            <Link key={application.id} href={`/applications/${application.id}`} className="card block transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-sm font-medium uppercase tracking-[0.12em] text-[var(--ink-faint)]">{application.job?.location || "Remote"}</p>
                  <h2 className="mt-1 text-xl font-semibold text-[var(--ink)]">{application.job?.title || "Role"}</h2>
                </div>
                <Badge variant={statusVariant(application.status || "Applied")}>{application.status || "Applied"}</Badge>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-[var(--ink-soft)]">
                <span>{application.job?.employmentType || "Full-time"}</span>
                <span>•</span>
                <span>{(application.job?.requiredSkills || []).slice(0, 3).join(", ") || "Skills not listed"}</span>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[var(--line)] pt-4 text-sm">
                <div>
                  <span>Applied {new Date(application.appliedAt || Date.now()).toLocaleDateString()}</span>
                  {application.status === "Rejected" && application.rejectionReason && (
                    <p className="mt-2 rounded-xl border border-[#F2C7C7] bg-[#FFF2F2] px-3 py-2 text-[#A33A3A]">
                      Reason{application.rejectionReasonSource === "system" ? " (system-generated)" : ""}: {application.rejectionReason}
                    </p>
                  )}
                </div>
                <span className="font-semibold text-[var(--blue)]">View update →</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
