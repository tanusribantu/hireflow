import type {
  MatchSummary,
  MatchVerdict,
  SkillEvidenceTier,
  SkillImportance,
} from "./types";

export interface CandidateMatchInput {
  skills?: unknown;
  projects?: unknown;
  verifiedSkills?: unknown;
}

export interface JobMatchInput {
  atsEnabled?: unknown;
  requiredSkills?: unknown;
}

const EVIDENCE_WEIGHTS: Record<SkillEvidenceTier, number> = {
  "self-reported": 1,
  "project-backed": 2,
  "quiz-verified": 3,
};

const IMPORTANCE_WEIGHTS: Record<SkillImportance, number> = {
  "nice-to-have": 1,
  "must-have": 3,
};

/** Normalizes a skill or label string matching match-service/main.cpp normalizeText(). */
export function normalizeSkillName(skill: string): string {
  return skill.trim().toLowerCase();
}

function normalizeImportance(importance: unknown): SkillImportance {
  if (typeof importance !== "string") return "nice-to-have";
  const normalized = normalizeSkillName(importance);
  if (normalized === "must have" || normalized === "must-have" || normalized === "must_have") {
    return "must-have";
  }
  return "nice-to-have";
}

function chooseHigherEvidenceTier(
  current: SkillEvidenceTier | undefined,
  incoming: SkillEvidenceTier
): SkillEvidenceTier {
  const currentWeight = current ? EVIDENCE_WEIGHTS[current] : 0;
  return EVIDENCE_WEIGHTS[incoming] > currentWeight ? incoming : current ?? incoming;
}

function chooseHigherImportance(
  current: SkillImportance | undefined,
  incoming: SkillImportance
): SkillImportance {
  const currentWeight = current ? IMPORTANCE_WEIGHTS[current] : 0;
  return IMPORTANCE_WEIGHTS[incoming] > currentWeight ? incoming : current ?? incoming;
}

function scoreBucket(percentage: number): MatchVerdict {
  if (percentage > 70) return "Strong";
  if (percentage >= 40) return "Partial";
  return "Low";
}

/**
 * Builds a map of normalized skill name -> highest evidence tier
 * from candidate skills, project demonstrations, and verified quiz skills.
 */
export function buildCandidateSkillEvidence(
  candidate: CandidateMatchInput | null | undefined
): Record<string, SkillEvidenceTier> {
  const evidenceMap: Record<string, SkillEvidenceTier> = {};
  if (!candidate || typeof candidate !== "object") {
    return evidenceMap;
  }

  for (const skill of Array.isArray(candidate.skills) ? candidate.skills : []) {
    if (typeof skill !== "string") continue;
    const normalized = normalizeSkillName(skill);
    if (!normalized) continue;
    evidenceMap[normalized] = chooseHigherEvidenceTier(evidenceMap[normalized], "self-reported");
  }

  for (const project of Array.isArray(candidate.projects) ? candidate.projects : []) {
    if (!project || typeof project !== "object") continue;
    const demonstrates = (project as { demonstratesSkills?: unknown }).demonstratesSkills;
    if (!Array.isArray(demonstrates)) continue;
    for (const skill of demonstrates) {
      if (typeof skill !== "string") continue;
      const normalized = normalizeSkillName(skill);
      if (!normalized) continue;
      evidenceMap[normalized] = chooseHigherEvidenceTier(evidenceMap[normalized], "project-backed");
    }
  }

  for (const entry of Array.isArray(candidate.verifiedSkills) ? candidate.verifiedSkills : []) {
    const skillName =
      typeof entry === "string"
        ? entry
        : entry && typeof entry === "object"
          ? (entry as { skill?: unknown }).skill
          : null;
    if (typeof skillName !== "string") continue;
    const normalized = normalizeSkillName(skillName);
    if (!normalized) continue;
    evidenceMap[normalized] = chooseHigherEvidenceTier(evidenceMap[normalized], "quiz-verified");
  }

  return evidenceMap;
}

function emptyMatchSummary(reason: string): MatchSummary {
  return {
    verdict: null,
    reason,
    mustHaveTotal: 0,
    mustHaveMatched: 0,
    missingMustHaves: [],
    matchedSkills: [],
    missingSkills: [],
  };
}

function buildMatchReason(params: {
  mustHaveTotal: number;
  mustHaveMatched: number;
  missingMustHaves: string[];
  matchedSkills: MatchSummary["matchedSkills"];
  missingSkills: MatchSummary["missingSkills"];
}): string {
  const { mustHaveTotal, mustHaveMatched, missingMustHaves, matchedSkills, missingSkills } = params;

  let lead: string;
  if (mustHaveTotal > 0) {
    if (missingMustHaves.length === 0) {
      lead = `Has all ${mustHaveTotal} must-have${mustHaveTotal === 1 ? "" : "s"}`;
    } else {
      const shownMissing = missingMustHaves.slice(0, 3).join(", ");
      const extraCount = missingMustHaves.length - 3;
      const missingText = extraCount > 0 ? `${shownMissing} (+${extraCount} more)` : shownMissing;
      lead = `Has ${mustHaveMatched} of ${mustHaveTotal} must-have${mustHaveTotal === 1 ? "" : "s"}; missing: ${missingText}`;
    }
  } else {
    const totalListed = matchedSkills.length + missingSkills.length;
    lead = `Matches ${matchedSkills.length} of ${totalListed} listed skill${totalListed === 1 ? "" : "s"}`;
  }

  if (matchedSkills.length === 0) {
    return `${lead}.`;
  }

  const quizCount = matchedSkills.filter((s) => s.evidenceTier === "quiz-verified").length;
  const projectCount = matchedSkills.filter((s) => s.evidenceTier === "project-backed").length;

  let evidenceNote: string;
  if (quizCount > 0 && projectCount > 0) {
    evidenceNote = `${quizCount} quiz-verified and ${projectCount} backed by projects`;
  } else if (quizCount > 0) {
    evidenceNote = `${quizCount} ${quizCount === 1 ? "skill" : "skills"} quiz-verified`;
  } else if (projectCount > 0) {
    evidenceNote = `${projectCount} ${projectCount === 1 ? "skill" : "skills"} backed by projects`;
  } else {
    evidenceNote = "matched skills are self-reported";
  }

  return `${lead} — ${evidenceNote}.`;
}

/**
 * Computes weighted ATS match summary mirroring match-service/main.cpp.
 */
export function computeMatch(
  candidate: CandidateMatchInput | null | undefined,
  job: JobMatchInput | null | undefined
): MatchSummary {
  if (job?.atsEnabled === false) {
    return emptyMatchSummary("ATS scoring is off for this job");
  }

  const rawRequired = Array.isArray(job?.requiredSkills) ? job.requiredSkills : [];
  if (rawRequired.length === 0) {
    return emptyMatchSummary("No required skills listed on this job");
  }

  const requiredMap = new Map<string, { display: string; importance: SkillImportance }>();
  for (const entry of rawRequired) {
    let rawName: unknown;
    let rawImportance: unknown;

    if (typeof entry === "string") {
      rawName = entry;
      rawImportance = "nice-to-have";
    } else if (entry && typeof entry === "object") {
      rawName = (entry as { skill?: unknown }).skill;
      rawImportance = (entry as { importance?: unknown }).importance;
    }

    if (typeof rawName !== "string") continue;
    const trimmed = rawName.trim();
    const normalized = normalizeSkillName(trimmed);
    if (!normalized) continue;

    const importance = normalizeImportance(rawImportance);
    const existing = requiredMap.get(normalized);
    if (!existing) {
      requiredMap.set(normalized, { display: trimmed, importance });
    } else {
      requiredMap.set(normalized, {
        display: existing.display,
        importance: chooseHigherImportance(existing.importance, importance),
      });
    }
  }

  if (requiredMap.size === 0) {
    return emptyMatchSummary("No required skills listed on this job");
  }

  const evidenceMap = buildCandidateSkillEvidence(candidate);

  let matchedContribution = 0;
  let maxPossible = 0;
  let mustHaveTotal = 0;
  let mustHaveMatched = 0;
  const missingMustHaves: string[] = [];
  const matchedSkills: MatchSummary["matchedSkills"] = [];
  const missingSkills: MatchSummary["missingSkills"] = [];

  for (const [normalized, { display, importance }] of requiredMap.entries()) {
    const importanceWeight = IMPORTANCE_WEIGHTS[importance];
    maxPossible += 3 * importanceWeight;
    if (importance === "must-have") {
      mustHaveTotal += 1;
    }

    const evidenceTier = evidenceMap[normalized];
    if (evidenceTier) {
      matchedContribution += EVIDENCE_WEIGHTS[evidenceTier] * importanceWeight;
      if (importance === "must-have") {
        mustHaveMatched += 1;
      }
      matchedSkills.push({
        skill: display,
        evidenceTier,
        importance,
      });
    } else {
      if (importance === "must-have") {
        missingMustHaves.push(display);
      }
      missingSkills.push({
        skill: display,
        importance,
      });
    }
  }

  if (maxPossible === 0) {
    return emptyMatchSummary("No required skills listed on this job");
  }

  const percentage = (matchedContribution / maxPossible) * 100;
  const verdict = scoreBucket(percentage);
  const reason = buildMatchReason({
    mustHaveTotal,
    mustHaveMatched,
    missingMustHaves,
    matchedSkills,
    missingSkills,
  });

  return {
    verdict,
    reason,
    mustHaveTotal,
    mustHaveMatched,
    missingMustHaves,
    matchedSkills,
    missingSkills,
  };
}
