import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "../../../lib/firebaseAdmin";
import { isDeadlinePassed } from "../../../lib/validateJob";

async function verifyCandidate(req: NextRequest) {
  if (!adminAuth || !adminDb) {
    return { error: "Server not configured with Firebase service account", status: 500 };
  }
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) {
    return { error: "Missing Firebase ID token", status: 401 };
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email };
  } catch (err: any) {
    return { error: "Invalid or expired authentication token", status: 401 };
  }
}

export async function GET(req: NextRequest) {
  const authResult = await verifyCandidate(req);
  if ("error" in authResult) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  const db = adminDb!;
  try {
    const savedJobsSnap = await db
      .collection("users")
      .doc(authResult.uid)
      .collection("savedJobs")
      .get();

    const savedJobs = await Promise.all(
      savedJobsSnap.docs.map(async (docSnap) => {
        const data = docSnap.data();
        const jobId = data.jobId || docSnap.id;
        const jobSnap = await db.collection("jobs").doc(jobId).get();

        let jobData: any = null;
        if (jobSnap.exists) {
          const rawJob = jobSnap.data() || {};
          let companyVerified = rawJob.companyVerified || false;
          if (rawJob.recruiterId && !companyVerified) {
            const recruiterSnap = await db.collection("users").doc(rawJob.recruiterId).get();
            companyVerified = recruiterSnap.data()?.companyVerified || false;
          }
          jobData = {
            id: jobSnap.id,
            ...rawJob,
            companyVerified,
          };
        }

        const derivedStatus: "saved" | "missed" = jobData?.applicationDeadline
          ? isDeadlinePassed(jobData.applicationDeadline)
            ? "missed"
            : "saved"
          : data.status === "missed"
            ? "missed"
            : "saved";

        return {
          id: docSnap.id,
          jobId,
          savedAt: data.savedAt || new Date().toISOString(),
          status: derivedStatus,
          job: jobData,
        };
      })
    );

    // Sort by savedAt descending
    savedJobs.sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());

    return NextResponse.json({ savedJobs });
  } catch (error: any) {
    console.error("Failed to fetch saved jobs:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch saved jobs" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await verifyCandidate(req);
  if ("error" in authResult) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  const db = adminDb!;
  try {
    const body = await req.json();
    const { jobId } = body as { jobId?: string };

    if (!jobId) {
      return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
    }

    // Check if user is a recruiter (recruiters do not save jobs to bucket list)
    const userSnap = await db.collection("users").doc(authResult.uid).get();
    if (userSnap.exists && userSnap.data()?.role === "recruiter") {
      return NextResponse.json({ error: "Recruiter accounts cannot save jobs to a candidate bucket list" }, { status: 403 });
    }

    // Confirm job exists
    const jobSnap = await db.collection("jobs").doc(jobId).get();
    if (!jobSnap.exists) {
      return NextResponse.json({ error: "Job does not exist" }, { status: 404 });
    }

    const now = new Date().toISOString();
    const savedJobData = {
      jobId,
      savedAt: now,
      status: "saved",
    };

    await db
      .collection("users")
      .doc(authResult.uid)
      .collection("savedJobs")
      .doc(jobId)
      .set(savedJobData);

    return NextResponse.json({ success: true, savedJob: { id: jobId, ...savedJobData } });
  } catch (error: any) {
    console.error("Failed to save job:", error);
    return NextResponse.json({ error: error.message || "Failed to save job" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const authResult = await verifyCandidate(req);
  if ("error" in authResult) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  const db = adminDb!;
  try {
    const { searchParams } = new URL(req.url);
    let jobId = searchParams.get("jobId");

    if (!jobId) {
      try {
        const body = await req.json();
        jobId = body.jobId;
      } catch {
        // ignore if no body
      }
    }

    if (!jobId) {
      return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
    }

    await db
      .collection("users")
      .doc(authResult.uid)
      .collection("savedJobs")
      .doc(jobId)
      .delete();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to remove saved job:", error);
    return NextResponse.json({ error: error.message || "Failed to remove saved job" }, { status: 500 });
  }
}
