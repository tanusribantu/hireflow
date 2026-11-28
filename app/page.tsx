"use client";

import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { auth, db } from "../lib/firebase";
import PipelineNarrative from "./components/PipelineNarrative";
import styles from "./components/LandingPage.module.css";

const stages = ["New", "Screening", "Interview", "Offer"];

export default function Home() {
  const router = useRouter();
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setCheckingAuth(false);
        return;
      }

      const profile = await getDoc(doc(db, "users", user.uid));
      router.replace(profile.data()?.role === "recruiter" ? "/my-listings" : "/jobs");
    });

    return () => unsubscribe();
  }, [router]);

  if (checkingAuth) {
    return <div className="min-h-screen bg-[var(--paper)]" aria-label="Loading Hireflow" />;
  }

  return (
    <main className="bg-[var(--paper)] text-[var(--ink)]">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-10">
        <Link href="/" className="flex items-center gap-3" aria-label="Hireflow home">
          <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[var(--blue)] font-bold text-white">H</span>
          <span className="text-lg font-bold tracking-[-0.03em]">Hireflow</span>
        </Link>
        <div className="hidden items-center gap-8 text-sm font-semibold text-[var(--ink-soft)] md:flex">
          <a href="#how-it-works" className="transition hover:text-[var(--ink)]">How it works</a>
          <a href="#matching" className="transition hover:text-[var(--ink)]">Matching</a>
          <a href="#verification" className="transition hover:text-[var(--ink)]">Trust layer</a>
        </div>
        <div className="flex items-center gap-3 text-sm font-semibold">
          <Link href="/auth/signin" className="hidden px-3 py-2 text-[var(--ink-soft)] transition hover:text-[var(--ink)] sm:inline-flex">Sign in</Link>
          <Link href="/auth/signup" className="rounded-full bg-[var(--blue)] px-5 py-2.5 text-white shadow-[0_8px_22px_rgba(36,81,245,0.22)] transition hover:bg-[var(--blue-deep)]">Get started</Link>
        </div>
      </nav>

      <section className="mx-auto grid max-w-7xl items-center gap-14 px-6 pb-24 pt-16 lg:grid-cols-[1.02fr_.98fr] lg:px-10 lg:pb-32 lg:pt-24">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--paper-raised)] px-3.5 py-2 text-xs font-bold uppercase tracking-[0.16em] text-[var(--blue)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--gold)]" />
            Hiring, with signal
          </div>
          <h1 className="max-w-2xl font-[var(--font-fraunces)] text-5xl leading-[1.02] tracking-[-0.045em] sm:text-6xl lg:text-[5.3rem]">Better matches.<br /><span className="text-[var(--blue)]">Less guesswork.</span></h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-[var(--ink-soft)]">Hireflow gives candidates a clearer path to opportunity and recruiters a sharper view of the people behind every application.</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/auth/signup" className="rounded-full bg-[var(--blue)] px-6 py-3.5 text-sm font-bold text-white shadow-[0_10px_25px_rgba(36,81,245,0.24)] transition hover:bg-[var(--blue-deep)]">Build your profile <span className="ml-2">-&gt;</span></Link>
            <Link href="/auth/signup" className="rounded-full border border-[var(--line)] bg-[var(--paper-raised)] px-6 py-3.5 text-sm font-bold text-[var(--ink)] transition hover:border-[var(--blue)] hover:text-[var(--blue)]">Post a job</Link>
          </div>
          <div className="mt-10 flex items-center gap-4 text-sm text-[var(--ink-faint)]">
            <div className="flex -space-x-2">
              {["bg-[#D9E2FF]", "bg-[#F8DAB1]", "bg-[#D7EBDD]", "bg-[#E9D7F2]"].map((color) => <span key={color} className={`h-8 w-8 rounded-full border-2 border-[var(--paper)] ${color}`} />)}
            </div>
            <span>For ambitious people and thoughtful teams.</span>
          </div>
        </div>

        <div className="relative rounded-[2rem] border border-[var(--line)] bg-[var(--paper-raised)] p-5 shadow-[0_24px_80px_rgba(20,24,43,0.08)] sm:p-7">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-5">
            <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--ink-faint)]">Your pipeline</p><p className="mt-1 font-[var(--font-fraunces)] text-2xl">A clearer way forward.</p></div>
            <span className="rounded-full bg-[#EAF0FF] px-3 py-1.5 text-xs font-bold text-[var(--blue)]">Live view</span>
          </div>
          <div className="mt-8 overflow-hidden">
            <div className="grid grid-cols-4 gap-3">
              {stages.map((stage, index) => <div key={stage} className="min-w-0"><div className="mb-3 flex items-center gap-2 text-xs font-bold text-[var(--ink-faint)]"><span className={`${styles.stageDot} ${styles[`stageDot${index}`]} h-2 w-2 rounded-full`} />{stage}</div><div className="h-32 rounded-xl border border-dashed border-[var(--line)] bg-[var(--paper)]" /></div>)}
              <div className={`${styles.pipelineCard} absolute left-5 top-[9.2rem] w-[calc(25%-1.1rem)] sm:left-7 sm:w-[calc(25%-1.4rem)]`}>
                <div className="rounded-xl border border-[#C9D5FF] bg-[#F4F7FF] p-3 shadow-[0_12px_22px_rgba(36,81,245,0.12)] dark:bg-[#202A54]">
                  <div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--blue)] text-[10px] font-bold text-white">AR</span><div className="min-w-0"><p className="truncate text-xs font-bold text-[var(--ink)]">Alex Rivera</p><p className="truncate text-[10px] text-[var(--ink-soft)]">Product Designer</p></div></div>
                  <div className="mt-3 flex gap-1"><span className="rounded bg-[#DCE6FF] px-1.5 py-1 text-[9px] font-bold text-[var(--blue-deep)]">Strong match</span><span className="rounded bg-[#FFF0D9] px-1.5 py-1 text-[9px] font-bold text-[#9B641D]">98%</span></div>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-7 flex items-center justify-between border-t border-[var(--line)] pt-5 text-xs text-[var(--ink-faint)]"><span>Move with confidence</span><span className="font-bold text-[var(--blue)]">4 stages connected</span></div>
        </div>
      </section>

      <section className="border-y border-[var(--line)] bg-[var(--paper-raised)]">
        <div className="mx-auto grid max-w-7xl gap-0 px-6 lg:grid-cols-2 lg:px-10">
          <div className="border-b border-[var(--line)] py-14 lg:border-b-0 lg:border-r lg:py-20 lg:pr-16"><p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--blue)]">For candidates</p><h2 className="mt-4 max-w-md font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em]">Make your work easier to see.</h2><p className="mt-5 max-w-md leading-7 text-[var(--ink-soft)]">Build a profile that reflects your skills, evidence, and momentum. Find roles where your strengths actually fit.</p><Link href="/auth/signup" className="mt-8 inline-flex font-bold text-[var(--blue)]">Build your profile <span className="ml-2">-&gt;</span></Link></div>
          <div className="py-14 lg:py-20 lg:pl-16"><p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--gold)]">For recruiters</p><h2 className="mt-4 max-w-md font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em]">See the signal sooner.</h2><p className="mt-5 max-w-md leading-7 text-[var(--ink-soft)]">Post with clarity, compare fairly, and move the right people through a pipeline built for thoughtful decisions.</p><Link href="/auth/signup" className="mt-8 inline-flex font-bold text-[var(--blue)]">Post a job <span className="ml-2">-&gt;</span></Link></div>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto w-full max-w-7xl px-6 py-24 lg:px-10 lg:py-32">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--blue)]">How it works</p>
          <h2 className="mt-4 font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] sm:text-5xl">
            Good hiring is a sequence,<br />
            <span className="text-[var(--ink-soft)]">not a single moment.</span>
          </h2>
        </div>
        <div className="mt-12">
          <PipelineNarrative />
        </div>
      </section>

      <section id="matching" className="bg-[var(--blue)] text-white"><div className="mx-auto grid max-w-7xl gap-14 px-6 py-20 lg:grid-cols-[.9fr_1.1fr] lg:px-10 lg:py-28"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#B9C8FF]">Matching with context</p><h2 className="mt-4 max-w-lg font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] sm:text-5xl">A score is useful.<br />A reason is better.</h2><p className="mt-6 max-w-md leading-7 text-[#D6DEFF]">Hireflow shows where a match comes from, so candidates can close gaps and recruiters can make decisions with more context.</p></div><div className="rounded-2xl bg-white p-6 text-[var(--ink)] shadow-[0_20px_50px_rgba(13,34,117,0.3)] sm:p-8"><div className="flex items-end justify-between border-b border-[var(--line)] pb-6"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Match overview</p><p className="mt-2 font-[var(--font-fraunces)] text-3xl">Product Designer</p></div><div className="text-right"><p className="font-[var(--font-fraunces)] text-5xl text-[var(--blue)]">86%</p><p className="text-xs font-bold text-[var(--blue)]">Strong match</p></div></div><div className="mt-7 space-y-5">{[["Skills", "Strong", "bg-[var(--blue)]", "w-[86%]"], ["Experience", "Good", "bg-[var(--gold)]", "w-[72%]"], ["Evidence", "Verified", "bg-[#62A879]", "w-[91%]"]].map(([label, status, color, width]) => <div key={label}><div className="flex justify-between text-sm font-semibold"><span>{label}</span><span className="text-[var(--ink-soft)]">{status}</span></div><div className="mt-2 h-2 rounded-full bg-[#EEF0F6]"><div className={`h-2 rounded-full ${color} ${width}`} /></div></div>)}</div><p className="mt-7 border-t border-[var(--line)] pt-5 text-sm leading-6 text-[var(--ink-soft)]">Matched on React, Figma, user research, and 4 project-backed skills.</p></div></div></section>

      <section id="verification" className="mx-auto grid max-w-7xl gap-14 px-6 py-24 lg:grid-cols-2 lg:px-10 lg:py-32"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--gold)]">Built on trust</p><h2 className="mt-4 max-w-lg font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] sm:text-5xl">Proof where it matters.</h2><p className="mt-6 max-w-lg leading-7 text-[var(--ink-soft)]">Profiles carry more weight when skills have evidence and companies have a verified identity. Hireflow keeps that context visible without making the process heavier.</p></div><div className="grid gap-4 sm:grid-cols-2"><div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-6"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF0D9] text-xl text-[#9B641D]">✓</span><h3 className="mt-7 text-lg font-bold">Verified skills</h3><p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">Quiz and project evidence give skills the context they deserve.</p></div><div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-6"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E7F4EB] text-xl text-[#438158]">✓</span><h3 className="mt-7 text-lg font-bold">Verified companies</h3><p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">Work-domain confirmation helps candidates spot trustworthy teams.</p></div></div></section>

      <footer className="border-t border-[var(--line)]"><div className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-8 text-sm text-[var(--ink-faint)] sm:flex-row sm:items-center sm:justify-between lg:px-10"><Link href="/" className="font-bold text-[var(--ink)]">Hireflow</Link><div className="flex gap-6"><Link href="/auth/signin" className="transition hover:text-[var(--ink)]">Sign in</Link><Link href="/auth/signup" className="transition hover:text-[var(--ink)]">Get started</Link><span>© {new Date().getFullYear()} Hireflow</span></div></div></footer>
    </main>
  );
}
