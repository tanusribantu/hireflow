"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { auth, db } from "../../../lib/firebase";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [companyEmail, setCompanyEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"candidate" | "recruiter">("candidate");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    let uid: string | null = null;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      uid = cred.user.uid;
    } catch (err: any) {
      console.error("Auth error during signup:", err);
      setError(err?.message || "Signup failed during authentication");
      setLoading(false);
      return;
    }

    try {
      const writePromise = setDoc(doc(db, "users", uid!), {
        role,
        name,
        email,
        ...(role === "recruiter" ? { companyEmail: companyEmail || email, companyVerified: false } : {}),
        phone: null,
        emailVerified: false,
        phoneVerified: false,
        createdAt: new Date().toISOString(),
      });

      const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), 5000));
      const result = await Promise.race([writePromise.then(() => "ok"), timeout]);

      if (result === "timeout") {
        console.warn("Firestore write timed out; continuing and letting write finish in background.");
        writePromise.catch((err) => console.error("Deferred Firestore write failed:", err));
        setError("Profile save is taking longer than expected. You can finish setup from your profile page.");
      }
    } catch (err: any) {
      console.error("Firestore error writing user profile:", err);
      setError(err?.message || "Failed to save user profile. You can retry from your profile page.");
      setLoading(false);
      return;
    }

    setLoading(false);
    if (role === "candidate") {
      router.push("/profile");
    } else {
      router.push("/jobs/new");
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-120px)] items-center justify-center py-10 sm:py-16">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Start with signal</p>
          <h1 className="mt-3 font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">Create your account</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--ink-soft)]">Start your hiring or job search journey in under a minute.</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="signup-name" className="block text-sm font-semibold text-[var(--ink)]">Full name</label>
            <input
              id="signup-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-sm font-semibold text-[var(--ink)]">Email</label>
            <input
              id="signup-email"
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
            />
          </div>

          {role === "recruiter" && (
            <div>
              <label htmlFor="signup-company-email" className="block text-sm font-semibold text-[var(--ink)]">Company email</label>
              <input
                id="signup-company-email"
                required
                type="email"
                value={companyEmail}
                onChange={(e) => setCompanyEmail(e.target.value)}
                placeholder="you@company.com"
                className="input-field"
              />
              <p className="mt-1 text-xs leading-5 text-[var(--ink-faint)]">Use a work-domain address. Personal email providers cannot verify a company.</p>
            </div>
          )}

          <div>
            <label htmlFor="signup-password" className="block text-sm font-semibold text-[var(--ink)]">Password</label>
            <input
              id="signup-password"
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[var(--ink)]">I am a</label>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole("candidate")}
                className={`rounded-full border px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#B9C8FF] ${
                  role === "candidate" ? "border-[var(--blue)] bg-[var(--blue)] text-white shadow-[0_8px_22px_rgba(36,81,245,0.18)]" : "border-[var(--line)] bg-[var(--paper-raised)] text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                }`}>
                Candidate
              </button>
              <button
                type="button"
                onClick={() => setRole("recruiter")}
                className={`rounded-full border px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#B9C8FF] ${
                  role === "recruiter" ? "border-[var(--blue)] bg-[var(--blue)] text-white shadow-[0_8px_22px_rgba(36,81,245,0.18)]" : "border-[var(--line)] bg-[var(--paper-raised)] text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                }`}>
                Recruiter
              </button>
            </div>
          </div>

          {error && <div className="rounded-xl border border-[#F2C7C7] bg-[#FFF2F2] px-3 py-2 text-sm text-[#A33A3A]">{error}</div>}

          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--ink-soft)]">
          Already have an account? <Link href="/auth/signin" className="font-semibold text-[var(--blue)] hover:text-[var(--blue-deep)]">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
