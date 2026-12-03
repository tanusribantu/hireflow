import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../../../../lib/firebaseAdmin";
import {
  RESUME_BUCKET,
  extractResumeStoragePath,
  getSupabaseAdmin,
  isOwnResumePath,
  isPdfBuffer,
} from "../../../../lib/supabaseAdmin";

export const runtime = "nodejs";

const MAX_RESUME_SIZE_BYTES = 4 * 1024 * 1024;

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

    const userRef = adminDb.collection("users").doc(uid);
    const userSnap = await userRef.get();
    const existingProfile = userSnap.data();
    if (existingProfile?.role && existingProfile.role !== "candidate") {
      return NextResponse.json({ error: "Only candidates can upload resumes" }, { status: 403 });
    }

    const previousPath =
      typeof existingProfile?.resumePath === "string" && existingProfile.resumePath.trim()
        ? existingProfile.resumePath.trim()
        : extractResumeStoragePath(existingProfile?.resumeUrl);

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Invalid multipart form data" }, { status: 400 });
    }

    const fileEntry = formData.get("file");
    if (!fileEntry || typeof fileEntry === "string" || typeof fileEntry.arrayBuffer !== "function") {
      return NextResponse.json({ error: "Resume PDF file is required" }, { status: 400 });
    }

    if (fileEntry.size === 0) {
      return NextResponse.json({ error: "Resume file is empty" }, { status: 400 });
    }

    if (fileEntry.size > MAX_RESUME_SIZE_BYTES) {
      return NextResponse.json({ error: "Resume PDF must be 4 MB or smaller" }, { status: 413 });
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const fileName = "name" in fileEntry && typeof fileEntry.name === "string" ? fileEntry.name : "";
    const isPdfMime = fileEntry.type === "application/pdf";
    const isPdfExt = fileName.toLowerCase().endsWith(".pdf");

    if ((!isPdfMime && !isPdfExt) || !isPdfBuffer(buffer)) {
      return NextResponse.json({ error: "Only valid PDF files are supported" }, { status: 415 });
    }

    // Never trust or include the client filename in the storage object path.
    const storagePath = `${uid}/${Date.now()}.pdf`;

    const { error: uploadError } = await supabase.storage
      .from(RESUME_BUCKET)
      .upload(storagePath, buffer, {
        contentType: "application/pdf",
        upsert: false,
      });

    if (uploadError) {
      console.error("Supabase resume upload failed:", uploadError);
      return NextResponse.json(
        { error: uploadError.message || "Unable to upload resume to storage" },
        { status: 502 }
      );
    }

    const resumeUpdatedAt = new Date().toISOString();

    try {
      await userRef.set(
        {
          resumePath: storagePath,
          resumeUpdatedAt,
          resumeUrl: FieldValue.delete(),
        },
        { merge: true }
      );
    } catch (firestoreError) {
      console.error("Failed to save resume metadata to Firestore:", firestoreError);
      try {
        await supabase.storage.from(RESUME_BUCKET).remove([storagePath]);
      } catch (cleanupError) {
        console.warn("Cleanup of orphaned resume upload failed:", cleanupError);
      }
      return NextResponse.json(
        { error: "Failed to save resume metadata to profile" },
        { status: 500 }
      );
    }

    if (isOwnResumePath(previousPath, uid) && previousPath !== storagePath) {
      try {
        const { error: deleteError } = await supabase.storage
          .from(RESUME_BUCKET)
          .remove([previousPath]);
        if (deleteError) {
          console.warn("Non-fatal: failed to delete previous resume:", deleteError.message);
        }
      } catch (deleteError) {
        console.warn("Non-fatal: failed to delete previous resume:", deleteError);
      }
    }

    return NextResponse.json({ resumePath: storagePath, resumeUpdatedAt });
  } catch (error) {
    console.error("Resume upload route failed:", error);
    return NextResponse.json({ error: "Unable to upload resume" }, { status: 500 });
  }
}
