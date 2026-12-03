import { NextRequest, NextResponse } from "next/server";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { adminAuth, adminDb } from "../../../../lib/firebaseAdmin";
import {
  RESUME_BUCKET,
  getSupabaseAdmin,
  isOwnResumePath,
  isPdfBuffer,
} from "../../../../lib/supabaseAdmin";

export const runtime = "nodejs";

const KNOWN_SKILLS = [
  "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Express", "Python", "Java", "C++", "C#", ".NET",
  "Go", "Rust", "PHP", "Ruby", "SQL", "PostgreSQL", "MySQL", "MongoDB", "Firebase", "AWS", "Azure", "Docker",
  "Kubernetes", "Git", "HTML", "CSS", "Tailwind CSS", "Sass", "GraphQL", "REST", "Redis", "Linux", "Figma",
  "Jest", "Cypress", "Playwright", "Selenium", "TensorFlow", "PyTorch", "Pandas", "NumPy", "Machine Learning",
  "Data Analysis", "Agile", "Scrum", "Project Management",
];

function containsSkill(text: string, skill: string) {
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9+#.])${escaped}(?=$|[^a-z0-9+#.])`, "i").test(text);
}

export async function POST(request: NextRequest) {
  try {
    if (!adminAuth || !adminDb) {
      return NextResponse.json({ error: "Firebase Admin is not configured" }, { status: 503 });
    }

    const authHeader = request.headers.get("authorization");
    const token = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    let uid: string;
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      return NextResponse.json({ error: "Invalid or expired authentication token" }, { status: 401 });
    }

    const profileSnapshot = await adminDb.collection("users").doc(uid).get();
    const profile = profileSnapshot.data();
    if (profile?.role && profile.role !== "candidate") {
      return NextResponse.json({ error: "Only candidates can analyze resumes" }, { status: 403 });
    }

    const resumePath = typeof profile?.resumePath === "string" ? profile.resumePath.trim() : "";
    if (!isOwnResumePath(resumePath, uid)) {
      return NextResponse.json({ error: "No resume uploaded" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase Storage is not configured" }, { status: 503 });
    }

    const { data: blob, error: downloadError } = await supabase.storage
      .from(RESUME_BUCKET)
      .download(resumePath);

    if (downloadError || !blob) {
      console.error("Supabase resume download failed:", downloadError);
      const rawStatus =
        (downloadError as { statusCode?: unknown; status?: unknown } | null)?.statusCode ??
        (downloadError as { status?: unknown } | null)?.status;
      const status =
        Number(rawStatus) === 404 || /not found/i.test(downloadError?.message || "") ? 404 : 500;
      return NextResponse.json(
        { error: downloadError?.message || "Unable to download the stored resume from Supabase" },
        { status }
      );
    }

    if (blob.type && blob.type !== "application/octet-stream" && !blob.type.toLowerCase().includes("pdf")) {
      return NextResponse.json({ error: "Resume analysis currently supports PDF files only" }, { status: 415 });
    }

    const pdfBuffer = Buffer.from(await blob.arrayBuffer());
    if (!isPdfBuffer(pdfBuffer)) {
      return NextResponse.json({ error: "Stored resume is not a valid PDF file" }, { status: 415 });
    }

    let parsedText: string;
    try {
      const parsed = await pdfParse(pdfBuffer);
      parsedText = typeof parsed?.text === "string" ? parsed.text : "";
    } catch (parseError) {
      console.error("Resume PDF parse failed:", parseError);
      return NextResponse.json(
        { error: "Unable to read text from this PDF file. Please upload a valid, unencrypted PDF." },
        { status: 422 }
      );
    }

    const text = parsedText.replace(/\s+/g, " ").trim();
    const skills = KNOWN_SKILLS.filter((skill) => containsSkill(text, skill));

    return NextResponse.json({ skills });
  } catch (error) {
    console.error("Resume analysis failed:", error);
    return NextResponse.json({ error: "Unable to analyze this resume PDF" }, { status: 500 });
  }
}