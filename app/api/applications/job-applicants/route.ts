import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "../../../../lib/firebaseAdmin";
import { computeMatch } from "../../../../lib/match";
import type { ApplicantView, MatchSummary } from "../../../../lib/types";

const MAX_APPLICATIONS = 500;
const CANDIDATE_BATCH_SIZE = 100;

function createMissingCandidateMatch(): MatchSummary {
  return {
    verdict: null,
    reason: "Candidate profile not found",
    mustHaveTotal: 0,
    mustHaveMatched: 0,
    missingMustHaves: [],
    matchedSkills: [],
    missingSkills: [],
  };
}

export async function GET(req: NextRequest) {
  if (!adminAuth || !adminDb) {
    return NextResponse.json({ error: "Server not configured with Firebase service account" }, { status: 500 });
  }
  const db = adminDb;

  const jobId = req.nextUrl.searchParams.get("jobId");
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!jobId) return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
  if (!token) return NextResponse.json({ error: "Missing Firebase ID token" }, { status: 401 });

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const jobSnapshot = await db.collection("jobs").doc(jobId).get();
    if (!jobSnapshot.exists) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const rawJob = jobSnapshot.data() as Record<string, any>;
    if (rawJob?.recruiterId !== decoded.uid) {
      return NextResponse.json({ error: "Only the job owner can view applicants" }, { status: 403 });
    }

    const snapshot = await db.collection("applications")
      .where("jobId", "==", jobId)
      .get();

    const sortedDocs = snapshot.docs
      .map((applicationDoc) => ({
        id: applicationDoc.id,
        data: applicationDoc.data() as Record<string, any>,
      }))
      .sort((a, b) => (new Date(b.data.appliedAt || 0).getTime() || 0) - (new Date(a.data.appliedAt || 0).getTime() || 0));

    const truncated = sortedDocs.length > MAX_APPLICATIONS;
    const cappedDocs = sortedDocs.slice(0, MAX_APPLICATIONS);

    const candidateIds = Array.from(
      new Set(
        cappedDocs
          .map(({ data }) => (typeof data.candidateId === "string" ? data.candidateId.trim() : ""))
          .filter((id) => id.length > 0)
      )
    );

    const candidateMap = new Map<string, any>();
    for (let i = 0; i < candidateIds.length; i += CANDIDATE_BATCH_SIZE) {
      const batchIds = candidateIds.slice(i, i + CANDIDATE_BATCH_SIZE);
      const refs = batchIds.map((candidateId) => db.collection("users").doc(candidateId));
      const candidateSnapshots = await db.getAll(...refs);
      for (const candidateSnapshot of candidateSnapshots) {
        if (candidateSnapshot.exists) {
          candidateMap.set(candidateSnapshot.id, candidateSnapshot.data());
        }
      }
    }

    const applications: ApplicantView[] = cappedDocs.map(({ id, data }) => {
      const candidateId = typeof data.candidateId === "string" ? data.candidateId.trim() : "";
      const cand = candidateId ? candidateMap.get(candidateId) : undefined;

      const candidate = cand
        ? {
            name: typeof cand.name === "string" && cand.name ? cand.name : "Candidate",
            email: typeof cand.email === "string" ? cand.email : "",
          }
        : { name: "Candidate", email: "" };

      const match = cand ? computeMatch(cand, rawJob) : createMissingCandidateMatch();

      return {
        id,
        jobId: typeof data.jobId === "string" ? data.jobId : jobId,
        status: data.status || "Applied",
        statusHistory: Array.isArray(data.statusHistory) ? data.statusHistory : [],
        appliedAt: typeof data.appliedAt === "string" ? data.appliedAt : "",
        rejectionReason: data.rejectionReason,
        rejectionReasonSource: data.rejectionReasonSource,
        interview: data.interview,
        candidate,
        match,
      };
    });

    return NextResponse.json({
      job: {
        id: jobSnapshot.id,
        title: rawJob.title,
        status: rawJob.status,
        location: rawJob.location,
        employmentType: rawJob.employmentType,
        experienceLevel: rawJob.experienceLevel,
        requiredSkills: rawJob.requiredSkills,
        atsEnabled: rawJob.atsEnabled,
        applicationDeadline: rawJob.applicationDeadline,
      },
      applications,
      truncated,
    });
  } catch (error: any) {
    console.error("Failed to load job applicants:", error);
    return NextResponse.json({ error: "Unable to load applicants" }, { status: 401 });
  }
}