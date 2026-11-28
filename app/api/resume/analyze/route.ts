import { NextRequest, NextResponse } from "next/server";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { adminAuth, adminDb } from "../../../../lib/firebaseAdmin";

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

    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const decoded = await adminAuth.verifyIdToken(token);
    const body = await request.json() as { resumeUrl?: string };
    if (!body.resumeUrl) return NextResponse.json({ error: "resumeUrl is required" }, { status: 400 });

    const profileSnapshot = await adminDb.collection("users").doc(decoded.uid).get();
    const profile = profileSnapshot.data();
    if (!profile || profile.role !== "candidate" || profile.resumeUrl !== body.resumeUrl) {
      return NextResponse.json({ error: "Resume does not belong to this candidate" }, { status: 403 });
    }

    const response = await fetch(body.resumeUrl);
    if (!response.ok) return NextResponse.json({ error: "Unable to download the stored resume" }, { status: 502 });
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("pdf") && !body.resumeUrl.toLowerCase().includes(".pdf")) {
      return NextResponse.json({ error: "Resume analysis currently supports PDF files only" }, { status: 415 });
    }

    const parsed = await pdfParse(Buffer.from(await response.arrayBuffer()));
    const text = parsed.text.replace(/\s+/g, " ").trim();
    const skills = KNOWN_SKILLS.filter((skill) => containsSkill(text, skill));

    return NextResponse.json({ skills });
  } catch (error) {
    console.error("Resume analysis failed:", error);
    return NextResponse.json({ error: "Unable to analyze this resume PDF" }, { status: 500 });
  }
}