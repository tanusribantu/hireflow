"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { auth, db } from "../../lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";

async function uploadResumeToServer(
  token: string,
  file: File
): Promise<{ resumePath: string; resumeUpdatedAt: string }> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/resume/upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.resumePath) {
    throw new Error(data?.error || "Resume upload failed");
  }

  return {
    resumePath: data.resumePath,
    resumeUpdatedAt: data.resumeUpdatedAt || new Date().toISOString(),
  };
}

function dedupeSkills(items: string[]): string[] {
  const seen = new Set<string>();
  const parsed: string[] = [];
  for (const part of items) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const normalized = trimmed.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    parsed.push(trimmed);
  }
  return parsed;
}

function parseSkillsInput(raw: string): string[] {
  return dedupeSkills(raw.split(","));
}

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<any>({});
  const [skillsInput, setSkillsInput] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageIsError, setMessageIsError] = useState(false);
  const [scanningResume, setScanningResume] = useState(false);
  const [viewingResume, setViewingResume] = useState(false);
  const [resumeViewError, setResumeViewError] = useState<string | null>(null);
  const [resumeSkills, setResumeSkills] = useState<string[]>([]);
  const [selectedResumeSkills, setSelectedResumeSkills] = useState<string[]>([]);
  const resumeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) return router.push("/auth/signin");
      const snap = await getDoc(doc(db, "users", user.uid));
      if (snap.exists()) {
        const snapData = snap.data();
        setProfile(snapData);
        setSkillsInput(Array.isArray(snapData.skills) ? snapData.skills.join(", ") : "");
      }
      setLoading(false);
    });
    return () => unsub();
  }, [router]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setMessageIsError(false);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Not authenticated");

      let uploadedResume: { resumePath: string; resumeUpdatedAt: string } | null = null;
      let resumeUploadError: string | null = null;
      if (resumeFile) {
        try {
          const token = await user.getIdToken();
          uploadedResume = await uploadResumeToServer(token, resumeFile);
        } catch (uploadError: any) {
          console.error("Resume upload failed:", uploadError);
          resumeUploadError = uploadError?.message || "Resume upload failed";
        } finally {
          setResumeFile(null);
          if (resumeInputRef.current) {
            resumeInputRef.current.value = "";
          }
        }
      }

      const parsedSkills = parseSkillsInput(skillsInput);
      const {
        resumeUrl: _legacy,
        resumePath: _prevResumePath,
        resumeUpdatedAt: _prevResumeUpdatedAt,
        ...rest
      } = profile;
      const data = {
        ...rest,
        ...(uploadedResume
          ? {
              resumePath: uploadedResume.resumePath,
              resumeUpdatedAt: uploadedResume.resumeUpdatedAt,
            }
          : {}),
        skills: parsedSkills,
        experience: profile.experience || [],
        education: profile.education || [],
        notificationsEnabled: profile.notificationsEnabled !== false,
      };

      await setDoc(doc(db, "users", user.uid), data, { merge: true });
      setProfile((current: any) => ({
        ...current,
        ...(uploadedResume
          ? {
              resumePath: uploadedResume.resumePath,
              resumeUpdatedAt: uploadedResume.resumeUpdatedAt,
            }
          : {}),
        skills: parsedSkills,
      }));
      setSkillsInput(parsedSkills.join(", "));
      if (resumeUploadError) {
        setMessageIsError(true);
        setMessage(`Profile saved, but resume upload failed: ${resumeUploadError}`);
      } else {
        setMessageIsError(false);
        setMessage("Profile saved.");
      }
    } catch (err: any) {
      setMessageIsError(true);
      setMessage(err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleResumeScan() {
    setScanningResume(true);
    setMessage(null);
    setMessageIsError(false);
    try {
      const user = auth.currentUser;
      if (!user || !profile.resumePath) throw new Error("Upload and save a PDF resume before scanning it.");
      const token = await user.getIdToken();
      const response = await fetch("/api/resume/analyze", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Resume scan failed");
      setResumeSkills(data.skills || []);
      setSelectedResumeSkills(data.skills || []);
      if (!(data.skills || []).length) setMessage("No skills from the known skills list were found.");
    } catch (error: any) {
      setMessageIsError(true);
      setMessage(error.message || "Resume scan failed");
    } finally {
      setScanningResume(false);
    }
  }

  async function handleViewResume() {
    setViewingResume(true);
    setResumeViewError(null);
    const tab = window.open("", "_blank");
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Not authenticated");
      const token = await user.getIdToken();
      const response = await fetch("/api/resume/link", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.url) {
        throw new Error(data?.error || "Could not open resume");
      }
      if (tab) {
        tab.location.href = data.url;
      } else {
        window.open(data.url, "_blank");
      }
    } catch (error: any) {
      tab?.close();
      setResumeViewError(error?.message || "Could not open resume");
    } finally {
      setViewingResume(false);
    }
  }

  async function addSelectedResumeSkills() {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Not authenticated");
      const skills = dedupeSkills([...parseSkillsInput(skillsInput), ...selectedResumeSkills]);
      await setDoc(doc(db, "users", user.uid), { skills }, { merge: true });
      setProfile((current: any) => ({ ...current, skills }));
      setSkillsInput(skills.join(", "));
      setMessageIsError(false);
      setMessage("Selected resume skills added to your profile.");
    } catch (error: any) {
      setMessageIsError(true);
      setMessage(error.message || "Could not update profile skills");
    }
  }

  if (loading) {
    return (
      <div className="card max-w-3xl">
        <div className="animate-pulse space-y-4">
          <div className="h-6 w-28 rounded bg-[var(--line)]" />
          <div className="h-10 w-full rounded bg-[var(--line)]" />
          <div className="h-10 w-full rounded bg-[var(--line)]" />
          <div className="h-20 w-full rounded bg-[var(--line)]" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="card">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--blue)]">Candidate workspace</p>
            <h1 className="mt-3 font-[var(--font-fraunces)] text-4xl leading-tight tracking-[-0.035em] text-[var(--ink)]">Profile</h1>
          </div>
          <button onClick={() => router.push("/jobs")} className="btn-secondary">
            Browse jobs
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-6 space-y-4">
          <div>
            <label htmlFor="profile-name" className="block text-sm font-semibold text-[var(--ink)]">Display name</label>
            <input
              id="profile-name"
              value={profile.name || ""}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="profile-skills" className="block text-sm font-semibold text-[var(--ink)]">Skills (comma separated)</label>
            <input
              id="profile-skills"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              onBlur={() => {
                const parsed = parseSkillsInput(skillsInput);
                setProfile((current: any) => ({ ...current, skills: parsed }));
                setSkillsInput(parsed.join(", "));
              }}
              className="input-field"
            />
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-[var(--ink)]">Projects</h2>
              <button type="button" onClick={() => setProfile((current: any) => ({ ...current, projects: [...(current.projects || []), { title: "", description: "", demonstratesSkills: [] }] }))} className="btn-secondary text-sm">
                Add project
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {(profile.projects || []).map((project: any, index: number) => (
                <div key={`${project.title || "project"}-${index}`} className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="md:col-span-2">
                      <label htmlFor={`project-title-${index}`} className="block text-sm font-semibold text-[var(--ink)]">Project title</label>
                      <input
                        id={`project-title-${index}`}
                        value={project.title || ""}
                        onChange={(e) => setProfile((current: any) => ({
                          ...current,
                          projects: (current.projects || []).map((item: any, itemIndex: number) => itemIndex === index ? { ...item, title: e.target.value } : item),
                        }))}
                        className="input-field"
                        placeholder="e.g. Hiring dashboard"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label htmlFor={`project-description-${index}`} className="block text-sm font-semibold text-[var(--ink)]">Description</label>
                      <textarea
                        id={`project-description-${index}`}
                        rows={2}
                        value={project.description || ""}
                        onChange={(e) => setProfile((current: any) => ({
                          ...current,
                          projects: (current.projects || []).map((item: any, itemIndex: number) => itemIndex === index ? { ...item, description: e.target.value } : item),
                        }))}
                        className="input-field"
                        placeholder="What did this project build?"
                      />
                    </div>
                  </div>

                  <div className="mt-3">
                    <p className="text-sm font-semibold text-[var(--ink)]">Skills this project demonstrates</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(profile.skills || []).length === 0 ? (
                        <p className="text-xs text-[var(--ink-faint)]">Add some skills above before tagging a project.</p>
                      ) : (profile.skills || []).map((skill: string) => {
                        const checked = (project.demonstratesSkills || []).includes(skill);
                        return (
                          <label key={`${skill}-${index}`} className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1.5 text-xs text-[var(--ink-soft)]">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setProfile((current: any) => ({
                                ...current,
                                projects: (current.projects || []).map((item: any, itemIndex: number) => {
                                  if (itemIndex !== index) return item;
                                  const demonstratesSkills = item.demonstratesSkills || [];
                                  return {
                                    ...item,
                                    demonstratesSkills: checked
                                      ? demonstratesSkills.filter((entry: string) => entry !== skill)
                                      : [...demonstratesSkills, skill],
                                  };
                                }),
                              }))}
                              className="h-3.5 w-3.5 rounded border-[var(--line)] text-[var(--blue)] focus:ring-[#B9C8FF]"
                            />
                            {skill}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-4 flex justify-end">
                    <button type="button" onClick={() => setProfile((current: any) => ({ ...current, projects: (current.projects || []).filter((_: any, itemIndex: number) => itemIndex !== index) }))} className="text-sm font-semibold text-[#A33A3A] hover:text-[#7F2929]">
                      Remove project
                    </button>
                  </div>
                </div>
              ))}

              {!(profile.projects || []).length && (
                <p className="text-sm text-[var(--ink-faint)]">No projects yet. Add one to show project-backed skill evidence.</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="profile-experience" className="block text-sm font-semibold text-[var(--ink)]">Experience (JSON array or leave blank)</label>
            <textarea
              id="profile-experience"
              rows={3}
              value={profile.experience ? JSON.stringify(profile.experience, null, 2) : ""}
              onChange={(e) => {
                try {
                  setProfile({ ...profile, experience: JSON.parse(e.target.value) });
                } catch {
                  setProfile({ ...profile, experience: profile.experience || [] });
                }
              }}
              className="input-field font-mono text-xs"
            />
          </div>

          <div>
            <label htmlFor="profile-education" className="block text-sm font-semibold text-[var(--ink)]">Education (JSON array or leave blank)</label>
            <textarea
              id="profile-education"
              rows={2}
              value={profile.education ? JSON.stringify(profile.education, null, 2) : ""}
              onChange={(e) => {
                try {
                  setProfile({ ...profile, education: JSON.parse(e.target.value) });
                } catch {
                  setProfile({ ...profile, education: profile.education || [] });
                }
              }}
              className="input-field font-mono text-xs"
            />
          </div>

          <div>
            <label htmlFor="profile-resume" className="block text-sm font-semibold text-[var(--ink)]">Resume (PDF)</label>
            <input
              ref={resumeInputRef}
              id="profile-resume"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setResumeFile(e.target.files ? e.target.files[0] : null)}
              className="mt-1 block w-full rounded-xl border border-dashed border-[var(--line)] bg-[var(--paper)] px-3 py-3 text-sm text-[var(--ink-soft)] file:mr-3 file:rounded-full file:border-0 file:bg-[var(--blue)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[var(--blue-deep)]"
            />
            {profile.resumePath && (
              <div className="mt-2">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-[var(--ink-soft)]">
                    Resume uploaded ✓
                    {profile.resumeUpdatedAt && !Number.isNaN(Date.parse(profile.resumeUpdatedAt))
                      ? ` (${new Date(profile.resumeUpdatedAt).toLocaleDateString()})`
                      : ""}
                  </p>
                  <button
                    type="button"
                    onClick={handleViewResume}
                    disabled={viewingResume}
                    className="btn-secondary px-3 py-1 text-xs"
                  >
                    {viewingResume ? "Opening..." : "View"}
                  </button>
                </div>
                {resumeViewError && (
                  <p className="mt-1 text-xs text-[#A33A3A]" role="alert">
                    {resumeViewError}
                  </p>
                )}
              </div>
            )}
            {profile.resumePath && (
              <div className="mt-4 rounded-2xl border border-[#D6DEFF] bg-[#F4F7FF] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-[var(--ink)]">Resume skill scan</h2>
                    <p className="mt-1 text-sm text-[var(--ink-soft)]">Review detected skills before adding them to your profile.</p>
                  </div>
                  <button type="button" onClick={handleResumeScan} disabled={scanningResume} className="btn-secondary">
                    {scanningResume ? "Scanning..." : "Scan my resume"}
                  </button>
                </div>
                {resumeSkills.length > 0 && (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {resumeSkills.map((skill) => (
                        <label key={skill} className="flex items-center gap-2 rounded-full border border-[#C9D5FF] bg-[var(--paper-raised)] px-3 py-1.5 text-sm font-medium text-[var(--ink-soft)]">
                          <input
                            type="checkbox"
                            checked={selectedResumeSkills.includes(skill)}
                            onChange={() => setSelectedResumeSkills((current) => current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill])}
                            className="h-4 w-4 rounded border-[var(--line)] text-[var(--blue)] focus:ring-[#B9C8FF]"
                          />
                          {skill}
                        </label>
                      ))}
                    </div>
                    <button type="button" onClick={addSelectedResumeSkills} disabled={!selectedResumeSkills.length} className="btn-primary text-sm">
                      Add selected skills
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--ink)]">Notification preferences</h2>
                <p className="mt-1 text-xs leading-5 text-[var(--ink-soft)]">
                  Receive deadline reminders and status updates for your saved bucket list roles and applications.
                </p>
              </div>
              <label className="relative inline-flex cursor-pointer items-center">
                <input
                  type="checkbox"
                  checked={profile.notificationsEnabled !== false}
                  onChange={(e) => setProfile({ ...profile, notificationsEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-[var(--line)] text-[var(--blue)] focus:ring-[#B9C8FF]"
                />
                <span className="ml-2 text-sm font-medium text-[var(--ink)]">
                  {profile.notificationsEnabled !== false ? "Enabled" : "Disabled"}
                </span>
              </label>
            </div>
          </div>

          {message && (
            <div
              className={`rounded-xl border px-3 py-2 text-sm ${
                messageIsError
                  ? "border-[#E6B8B8] bg-[#FDF2F2] text-[#A33A3A]"
                  : "border-[#BFE0C8] bg-[#F0FAF2] text-[#438158]"
              }`}
            >
              {message}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Saving…" : "Save profile"}
            </button>
            <button type="button" onClick={() => router.push("/applications")} className="btn-secondary">
              View applications
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
