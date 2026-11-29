import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "../../../lib/firebaseAdmin";
import { validateJobInput } from "../../../lib/validateJob";

export async function POST(req: NextRequest) {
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
    const userSnapshot = await adminDb.collection("users").doc(decoded.uid).get();
    if (!userSnapshot.exists || userSnapshot.data()?.role !== "recruiter") {
      return NextResponse.json(
        { success: false, error: "Only recruiter accounts can post jobs" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const validation = validateJobInput(body);
    if (!validation.valid || !validation.normalized) {
      const firstError = Object.values(validation.errors)[0] || "Invalid job posting data";
      return NextResponse.json(
        { success: false, error: firstError, errors: validation.errors },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const job = {
      recruiterId: decoded.uid,
      title: validation.normalized.title,
      description: validation.normalized.description,
      requiredSkills: validation.normalized.requiredSkills,
      atsEnabled: validation.normalized.atsEnabled,
      location: validation.normalized.location,
      employmentType: validation.normalized.employmentType,
      experienceLevel: validation.normalized.experienceLevel,
      salaryRange: validation.normalized.salaryRange,
      status: "open",
      createdAt: now,
      applicationDeadline: validation.normalized.applicationDeadline,
      deadlineHistory: [{ deadline: validation.normalized.applicationDeadline, changedAt: now }],
    };

    const docRef = await adminDb.collection("jobs").add(job);
    return NextResponse.json({ success: true, id: docRef.id, job: { id: docRef.id, ...job } }, { status: 201 });
  } catch (error: any) {
    console.error("Failed to create job:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Unable to create job" },
      { status: 500 }
    );
  }
}
