"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { auth, db } from "../../../lib/firebase";
import { signInWithEmailAndPassword } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const userDoc = await getDoc(doc(db, "users", credential.user.uid));
      const role = userDoc.exists() ? (userDoc.data()?.role as "candidate" | "recruiter" | undefined) : "candidate";

      if (role === "recruiter") {
        router.push("/my-listings");
      } else {
        router.push("/jobs");
      }
    } catch (err: any) {
      console.error("Sign-in error:", err);
      setError(err.message || "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-120px)] items-center justify-center py-10 sm:py-16">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Welcome back</p>
          <h1 className="mt-3 font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">Sign in to Hireflow</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--ink-soft)]">Sign in to continue your hiring journey.</p>
        </div>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="signin-email" className="block text-sm font-semibold text-[var(--ink)]">Email</label>
            <input
              id="signin-email"
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="signin-password" className="block text-sm font-semibold text-[var(--ink)]">Password</label>
            <input
              id="signin-password"
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
            />
          </div>

          {error && <div className="rounded-xl border border-[#F2C7C7] bg-[#FFF2F2] px-3 py-2 text-sm text-[#A33A3A]">{error}</div>}

          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--ink-soft)]">
          Need an account? <Link href="/auth/signup" className="font-semibold text-[var(--blue)] hover:text-[var(--blue-deep)]">Create one</Link>
        </p>
      </div>
    </div>
  );
}
