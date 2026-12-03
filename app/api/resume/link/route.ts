import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "../../../../lib/firebaseAdmin";
import {
  RESUME_BUCKET,
  getSupabaseAdmin,
  isOwnResumePath,
} from "../../../../lib/supabaseAdmin";

export const runtime = "nodejs";

const SIGNED_URL_EXPIRES_IN_SECONDS = 300;

export async function POST(request: NextRequest) {
  try {
    if (!adminAuth || !adminDb) {
      return NextResponse.json({ error: "Firebase Admin is not configured" }, { status: 503 });
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase Storage is not configured" }, { status: 503 });
    }

    const authHeader = request.headers.get("authorization");
    const token = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (!token) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    let uid: string;
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      return NextResponse.json({ error: "Invalid or expired authentication token" }, { status: 401 });
    }

    let body: Record<string, unknown> = {};
    try {
      const rawBody = await request.text();
      if (rawBody.trim()) {
        const parsed: unknown = JSON.parse(rawBody);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
        }
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }

    const hasApplicationId = "applicationId" in body && body.applicationId !== undefined;
    let candidateUid: string;

    if (!hasApplicationId) {
      const userSnap = await adminDb.collection("users").doc(uid).get();
      if (userSnap.data()?.role === "recruiter") {
        return NextResponse.json({ error: "Recruiters must specify an applicationId" }, { status: 403 });
      }
      candidateUid = uid;
      const resumePath = typeof userSnap.data()?.resumePath === "string" ? userSnap.data()?.resumePath.trim() : "";
      return await respondWithSignedResumeUrl(supabase, resumePath, candidateUid);
    }

    const rawApplicationId = body.applicationId;
    if (typeof rawApplicationId !== "string" || !rawApplicationId.trim() || rawApplicationId.includes("/")) {
      return NextResponse.json({ error: "Invalid applicationId" }, { status: 400 });
    }
    const applicationId = rawApplicationId.trim();

    const applicationSnap = await adminDb.collection("applications").doc(applicationId).get();
    if (!applicationSnap.exists) {
      return NextResponse.json({ error: "Application not found" }, { status: 404 });
    }

    const application = applicationSnap.data();
    const jobId = typeof application?.jobId === "string" ? application.jobId.trim() : "";
    const appCandidateId = typeof application?.candidateId === "string" ? application.candidateId.trim() : "";
    if (!jobId || jobId.includes("/") || !appCandidateId || appCandidateId.includes("/")) {
      return NextResponse.json({ error: "Application not found" }, { status: 404 });
    }

    const jobSnap = await adminDb.collection("jobs").doc(jobId).get();
    if (!jobSnap.exists) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (jobSnap.data()?.recruiterId !== uid) {
      return NextResponse.json({ error: "Not authorized to access this resume" }, { status: 403 });
    }

    candidateUid = appCandidateId;
    const candidateSnap = await adminDb.collection("users").doc(candidateUid).get();
    const resumePath =
      typeof candidateSnap.data()?.resumePath === "string" ? candidateSnap.data()?.resumePath.trim() : "";

    return await respondWithSignedResumeUrl(supabase, resumePath, candidateUid);
  } catch (error) {
    console.error("Resume link route failed:", error);
    return NextResponse.json({ error: "Unable to generate resume link" }, { status: 500 });
  }
}

async function respondWithSignedResumeUrl(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  resumePath: unknown,
  candidateUid: string
) {
  if (!isOwnResumePath(resumePath, candidateUid)) {
    return NextResponse.json({ error: "Resume not found" }, { status: 404 });
  }

  const { data, error } = await supabase.storage
    .from(RESUME_BUCKET)
    .createSignedUrl(resumePath, SIGNED_URL_EXPIRES_IN_SECONDS);

  if (error || !data?.signedUrl) {
    console.error("Failed to create signed resume URL:", error);
    return NextResponse.json({ error: "Unable to generate resume link" }, { status: 500 });
  }

  return NextResponse.json({
    url: data.signedUrl,
    expiresIn: SIGNED_URL_EXPIRES_IN_SECONDS,
  });
}
