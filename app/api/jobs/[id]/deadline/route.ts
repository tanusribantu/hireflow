import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../../../../../lib/firebaseAdmin";
import { validateJobDeadline } from "../../../../../lib/validateJob";

export async function PATCH(req: NextRequest, context: { params: { id: string } }) {
  if (!adminAuth || !adminDb) {
    return NextResponse.json(
      { success: false, error: "Server not configured with Firebase service account" },
      { status: 500 }
    );
  }

  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) {
      return NextResponse.json({ success: false, error: "Missing Firebase ID token" }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const jobId = context.params?.id;
    if (!jobId) {
      return NextResponse.json({ success: false, error: "Missing job ID" }, { status: 400 });
    }

    const jobRef = adminDb.collection("jobs").doc(jobId);
    const jobSnapshot = await jobRef.get();
    if (!jobSnapshot.exists) {
      return NextResponse.json({ success: false, error: "Job not found" }, { status: 404 });
    }

    if (jobSnapshot.data()?.recruiterId !== decoded.uid) {
      return NextResponse.json(
        { success: false, error: "Only the owning recruiter can update this deadline" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { applicationDeadline } = body as { applicationDeadline?: unknown };
    const deadlineError = validateJobDeadline(applicationDeadline);
    if (deadlineError) {
      return NextResponse.json({ success: false, error: deadlineError }, { status: 400 });
    }

    const trimmedDeadline = (applicationDeadline as string).trim();
    const changedAt = new Date().toISOString();

    await jobRef.update({
      applicationDeadline: trimmedDeadline,
      deadlineHistory: FieldValue.arrayUnion({ deadline: trimmedDeadline, changedAt }),
    });

    return NextResponse.json({ success: true, applicationDeadline: trimmedDeadline });
  } catch (error: any) {
    console.error("Failed to update job deadline:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Unable to update deadline" },
      { status: 500 }
    );
  }
}
