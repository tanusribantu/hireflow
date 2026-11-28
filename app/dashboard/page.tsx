"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { auth, db } from "../../lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";

export default function DashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/auth/signin");
        return;
      }

      const snap = await getDoc(doc(db, "users", user.uid));
      const data = snap.exists() ? snap.data() : { role: "candidate", name: user.email || "User" };
      setProfile(data);
      setLoading(false);
    });
    return () => unsub();
  }, [router]);

  if (loading) {
    return <div className="card max-w-3xl">Loading your dashboard…</div>;
  }

  const isRecruiter = profile?.role === "recruiter";

  return (
    <div className="space-y-6">
      <div className="card overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">{isRecruiter ? "Recruiter workspace" : "Candidate workspace"}</p>
            <h1 className="mt-3 font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">Welcome back, {profile?.name || "there"}</h1>
            <p className="mt-3 max-w-2xl leading-7 text-[var(--ink-soft)]">{isRecruiter ? "Manage openings and move candidates through the pipeline." : "Keep exploring roles and tracking the status of each application."}</p>
          </div>
          <span className="badge badge-verified-company self-start sm:self-auto">{isRecruiter ? "Hiring view" : "Candidate view"}</span>
        </div>
      </div>

      {isRecruiter ? (
        <div className="grid gap-4 md:grid-cols-3">
          <Link href="/jobs/new" className="card group block transition hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[0_18px_40px_rgba(36,81,245,0.12)]">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--gold)]">Create</p>
            <h2 className="mt-3 text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--blue)]">Post a job</h2>
          </Link>
          <Link href="/my-listings" className="card group block transition hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[0_18px_40px_rgba(36,81,245,0.12)]">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--blue)]">Review</p>
            <h2 className="mt-3 text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--blue)]">My listings</h2>
          </Link>
          <Link href="/applicants" className="card group block transition hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[0_18px_40px_rgba(36,81,245,0.12)]">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--blue)]">Track</p>
            <h2 className="mt-3 text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--blue)]">Applicants</h2>
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/jobs" className="card group block transition hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[0_18px_40px_rgba(36,81,245,0.12)]">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--blue)]">Explore</p>
            <h2 className="mt-3 text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--blue)]">Browse jobs</h2>
          </Link>
          <Link href="/saved-jobs" className="card group block transition hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[0_18px_40px_rgba(36,81,245,0.12)]">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--gold)]">Saved</p>
            <h2 className="mt-3 text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--blue)]">Bucket list</h2>
          </Link>
          <Link href="/applications" className="card group block transition hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[0_18px_40px_rgba(36,81,245,0.12)]">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--blue)]">Track</p>
            <h2 className="mt-3 text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--blue)]">My applications</h2>
          </Link>
          <Link href="/profile" className="card group block transition hover:-translate-y-0.5 hover:border-[var(--blue)] hover:shadow-[0_18px_40px_rgba(36,81,245,0.12)]">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--blue)]">Complete</p>
            <h2 className="mt-3 text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--blue)]">Profile</h2>
          </Link>
        </div>
      )}
    </div>
  );
}
