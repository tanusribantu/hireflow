"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { auth, db } from "../../../lib/firebase";
import { collection, addDoc } from "firebase/firestore";
import { Card, Input, Select, Textarea } from "../../components/ui";

type RequiredSkill = {
  skill: string;
  importance: "must-have" | "nice-to-have";
};

export default function NewJobPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [requiredSkills, setRequiredSkills] = useState<RequiredSkill[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [atsEnabled, setAtsEnabled] = useState(true);
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState("full-time");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [salaryMin, setSalaryMin] = useState(0);
  const [salaryMax, setSalaryMax] = useState(0);
  const [applicationDeadline, setApplicationDeadline] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addSkill() {
    const skill = skillInput.trim();
    if (!skill || requiredSkills.some((item) => item.skill.toLowerCase() === skill.toLowerCase())) {
      setSkillInput("");
      return;
    }
    setRequiredSkills((current) => [...current, { skill, importance: "must-have" }]);
    setSkillInput("");
  }

  function removeSkill(skillToRemove: string) {
    setRequiredSkills((current) => current.filter((item) => item.skill !== skillToRemove));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("You must be signed in as a recruiter to post a job.");

      if (!applicationDeadline) {
        throw new Error("Application deadline is required.");
      }

      const job = {
        recruiterId: user.uid,
        title,
        description,
        requiredSkills,
        atsEnabled,
        location,
        employmentType,
        experienceLevel,
        salaryRange: { min: Number(salaryMin), max: Number(salaryMax) },
        status: "open",
        createdAt: new Date().toISOString(),
        applicationDeadline,
        deadlineHistory: [{ deadline: applicationDeadline, changedAt: new Date().toISOString() }],
      } as any;

      await addDoc(collection(db, "jobs"), job);
      setSaving(false);
      router.push("/my-listings");
    } catch (err: any) {
      console.error("Job post error:", err);
      setError(err.message || "Failed to create job");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Recruiter workspace</p>
            <h1 className="mt-3 font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">Create a job posting</h1>
          </div>
          <Link href="/my-listings" className="btn-secondary">
            My listings
          </Link>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label htmlFor="job-title" className="block text-sm font-semibold text-[var(--ink)]">Title</label>
            <Input id="job-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>

          <div>
            <label htmlFor="job-description" className="block text-sm font-semibold text-[var(--ink)]">Description</label>
            <Textarea id="job-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={5} required />
          </div>

          <div>
            <label htmlFor="job-skill-input" className="block text-sm font-semibold text-[var(--ink)]">Required skills</label>
            <div className="mt-2 rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-3 transition focus-within:border-[var(--blue)] focus-within:ring-2 focus-within:ring-[#D6DEFF]">
              <div className="flex flex-wrap gap-2">
                {requiredSkills.map((item) => (
                  <div key={item.skill} className="flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--paper-raised)] pl-3 text-sm text-[var(--ink-soft)]">
                    <span>{item.skill}</span>
                    <Select
                      value={item.importance}
                      onChange={(event) => setRequiredSkills((current) => current.map((skill) => skill.skill === item.skill ? { ...skill, importance: event.target.value as RequiredSkill["importance"] } : skill))}
                      className="mt-0 w-auto border-0 bg-transparent py-1 pl-1 pr-7 text-xs font-semibold text-[var(--ink-soft)] shadow-none focus:ring-0"
                      aria-label={`${item.skill} importance`}
                    >
                      <option value="must-have">Must-have</option>
                      <option value="nice-to-have">Nice-to-have</option>
                    </Select>
                    <button type="button" onClick={() => removeSkill(item.skill)} className="px-2 text-[var(--ink-faint)] transition hover:text-[#A33A3A]" aria-label={`Remove ${item.skill}`}>
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <input
                id="job-skill-input"
                value={skillInput}
                onChange={(event) => setSkillInput(event.target.value.replace(/,/g, ""))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === ",") {
                    event.preventDefault();
                    addSkill();
                  }
                }}
                onPaste={(event) => event.preventDefault()}
                maxLength={60}
                placeholder={requiredSkills.length ? "Add another skill" : "Type one skill, then press Enter"}
                className="mt-2 w-full border-0 bg-transparent p-0 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--ink-faint)] focus:ring-0"
              />
            </div>
            <p className="mt-1 text-xs text-[var(--ink-faint)]">Add one skill at a time with Enter or comma.</p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#D6DEFF] bg-[#F4F7FF] px-4 py-4 text-sm text-[var(--ink-soft)]">
            <input type="checkbox" checked={atsEnabled} onChange={(event) => setAtsEnabled(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-[var(--line)] text-[var(--blue)] focus:ring-[#B9C8FF]" />
            <span>
              <span className="block font-semibold text-[var(--ink)]">Enable ATS matching for this job</span>
              <span className="mt-1 block text-xs leading-5 text-[var(--ink-faint)]">When enabled, applicants receive a weighted match score based on their profile evidence.</span>
            </span>
          </label>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="job-location" className="block text-sm font-semibold text-[var(--ink)]">Location</label>
              <Input id="job-location" value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
            <div>
              <label htmlFor="job-employment-type" className="block text-sm font-semibold text-[var(--ink)]">Employment type</label>
              <Select id="job-employment-type" value={employmentType} onChange={(e) => setEmploymentType(e.target.value)}>
                <option value="full-time">Full-time</option>
                <option value="internship">Internship</option>
                <option value="remote">Remote</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="job-experience" className="block text-sm font-semibold text-[var(--ink)]">Experience level</label>
              <Input id="job-experience" value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="job-salary-min" className="block text-sm font-semibold text-[var(--ink)]">Salary min</label>
                <Input id="job-salary-min" type="number" value={salaryMin} onChange={(e) => setSalaryMin(Number(e.target.value))} />
              </div>
              <div>
                <label htmlFor="job-salary-max" className="block text-sm font-semibold text-[var(--ink)]">Salary max</label>
                <Input id="job-salary-max" type="number" value={salaryMax} onChange={(e) => setSalaryMax(Number(e.target.value))} />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="job-deadline" className="block text-sm font-semibold text-[var(--ink)]">
              Application deadline <span className="text-[#A33A3A]">*</span>
            </label>
            <Input
              id="job-deadline"
              type="date"
              value={applicationDeadline}
              onChange={(e) => setApplicationDeadline(e.target.value)}
              required
            />
            <p className="mt-1 text-xs text-[var(--ink-faint)]">
              Candidates must submit applications before this date. You can extend or change it later.
            </p>
          </div>

          {error && <div className="rounded-xl border border-[#F2C7C7] bg-[#FFF2F2] px-3 py-2 text-sm text-[#A33A3A]">{error}</div>}

          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Posting…" : "Post job"}
            </button>
            <Link href="/my-listings" className="btn-secondary">
              Cancel
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}
