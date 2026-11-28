import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "../../../../lib/firebaseAdmin";

const GENERIC_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "mail.com", "gmx.com", "yandex.com",
]);
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function getEmailDomain(email: string) {
  return email.trim().toLowerCase().split("@")[1] || "";
}

async function sendConfirmationEmail(email: string, confirmationUrl: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.VERIFICATION_FROM_EMAIL || "Hireflow <onboarding@resend.dev>",
      to: [email],
      subject: "Confirm your Hireflow company email",
      html: `<p>Confirm your company email for Hireflow:</p><p><a href="${confirmationUrl}">Verify company email</a></p><p>This link expires in 24 hours.</p>`,
    }),
  });
  return response.ok;
}

export async function POST(request: NextRequest) {
  try {
    if (!adminAuth || !adminDb) return NextResponse.json({ error: "Firebase Admin is not configured" }, { status: 503 });
    const authToken = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!authToken) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const decoded = await adminAuth.verifyIdToken(authToken);
    const profileRef = adminDb.collection("users").doc(decoded.uid);
    const profileSnapshot = await profileRef.get();
    const profile = profileSnapshot.data();
    if (!profile || profile.role !== "recruiter") return NextResponse.json({ error: "Only recruiters can verify a company" }, { status: 403 });

    const body = await request.json() as { companyEmail?: string };
    const companyEmail = (body.companyEmail || profile.companyEmail || profile.email || "").trim().toLowerCase();
    const domain = getEmailDomain(companyEmail);
    if (!/^\S+@\S+\.\S+$/.test(companyEmail) || GENERIC_EMAIL_DOMAINS.has(domain)) {
      return NextResponse.json({ verified: false, error: "Use a company email address, not a generic personal email provider." }, { status: 400 });
    }

    const rawToken = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();
    await adminDb.collection("companyVerificationTokens").doc(hashToken(rawToken)).set({
      userId: decoded.uid,
      companyEmail,
      expiresAt,
    });
    await profileRef.set({ companyEmail, companyVerified: false }, { merge: true });

    const confirmationUrl = `${request.nextUrl.origin}/api/company/verify?token=${rawToken}`;
    const sent = await sendConfirmationEmail(companyEmail, confirmationUrl);
    if (!sent && process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "Email delivery is not configured. Set RESEND_API_KEY and try again." }, { status: 503 });
    }

    return NextResponse.json({
      verified: false,
      message: sent ? "Confirmation email sent." : "Confirmation link generated for local testing.",
      ...(sent ? {} : { confirmationUrl }),
    });
  } catch (error) {
    console.error("Company verification request failed:", error);
    return NextResponse.json({ error: "Unable to start company verification" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!adminDb) return new NextResponse("Firebase Admin is not configured", { status: 503 });
    const token = request.nextUrl.searchParams.get("token");
    if (!token) return new NextResponse("Missing verification token", { status: 400 });

    const tokenRef = adminDb.collection("companyVerificationTokens").doc(hashToken(token));
    const tokenSnapshot = await tokenRef.get();
    const tokenData = tokenSnapshot.data();
    if (!tokenSnapshot.exists || !tokenData || new Date(tokenData.expiresAt).getTime() < Date.now()) {
      return new NextResponse("This company verification link is invalid or expired.", { status: 400 });
    }

    await adminDb.collection("users").doc(tokenData.userId).set({
      companyEmail: tokenData.companyEmail,
      companyVerified: true,
    }, { merge: true });
    await tokenRef.delete();
    return new NextResponse("Company email verified. You can return to Hireflow.", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  } catch (error) {
    console.error("Company verification confirmation failed:", error);
    return new NextResponse("Unable to verify company email.", { status: 500 });
  }
}