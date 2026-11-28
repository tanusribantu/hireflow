import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "../../../../lib/firebaseAdmin";

// Helper to send email via Resend if RESEND_API_KEY is configured
async function sendDeadlineEmail(toEmail: string, subject: string, htmlContent: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !toEmail) return false;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.NOTIFICATION_FROM_EMAIL || "Hireflow <notifications@resend.dev>",
        to: [toEmail],
        subject,
        html: htmlContent,
      }),
    });
    return res.ok;
  } catch (err) {
    console.error("Error sending email via Resend:", err);
    return false;
  }
}

export async function GET(req: NextRequest) {
  // Support both GET (standard Vercel Cron invocation) and POST (manual triggers)
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}

async function handleCron(req: NextRequest) {
  // Optional security check for Vercel Cron secret
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!adminDb) {
    return NextResponse.json({ error: "Firebase Admin is not configured" }, { status: 500 });
  }

  const db = adminDb;
  const now = new Date();
  let totalCandidatesChecked = 0;
  let savedJobsScanned = 0;
  let remindersSent = 0;
  let missedSent = 0;
  const logEvents: string[] = [];

  try {
    // 1. Fetch all candidates
    const candidatesSnap = await db.collection("users").where("role", "==", "candidate").get();

    for (const candDoc of candidatesSnap.docs) {
      totalCandidatesChecked++;
      const candidate = candDoc.data();
      const candidateId = candDoc.id;

      // Honor candidate opt-out setting
      if (candidate.notificationsEnabled === false) {
        continue;
      }

      // 2. Fetch candidate's saved jobs
      const savedJobsSnap = await db.collection("users").doc(candidateId).collection("savedJobs").get();
      if (savedJobsSnap.empty) continue;

      // 3. Fetch all existing notifications for this candidate to ensure EXACTLY ONCE firing per job/type
      const notifsSnap = await db.collection("users").doc(candidateId).collection("notifications").get();
      const sentNotificationKeys = new Set(
        notifsSnap.docs.map((d) => {
          const data = d.data();
          return `${data.jobId}:${data.type}`;
        })
      );

      for (const savedJobDoc of savedJobsSnap.docs) {
        savedJobsScanned++;
        const savedJob = savedJobDoc.data();
        const jobId = savedJob.jobId || savedJobDoc.id;

        // Fetch job posting
        const jobSnap = await db.collection("jobs").doc(jobId).get();
        if (!jobSnap.exists) continue;
        const job = jobSnap.data() || {};
        if (!job.applicationDeadline) continue;

        // Calculate deadline
        // Use end of day UTC/local: T23:59:59
        const deadlineDate = new Date(`${job.applicationDeadline}T23:59:59`);
        const isPassed = now.getTime() > deadlineDate.getTime();
        const diffMs = deadlineDate.getTime() - now.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

        // Check if candidate already applied
        const appSnap = await db
          .collection("applications")
          .where("candidateId", "==", candidateId)
          .where("jobId", "==", jobId)
          .limit(1)
          .get();
        const hasApplied = !appSnap.empty;

        // Scenario A: Deadline has passed
        if (isPassed) {
          // If still marked active saved, mark it missed
          if (savedJob.status !== "missed") {
            await savedJobDoc.ref.update({
              status: "missed",
              missedAt: now.toISOString(),
            });
            logEvents.push(`Marked job ${jobId} as missed for candidate ${candidateId}`);
          }

          // If not applied and missed notification hasn't been sent yet, send exactly once
          const missedKey = `${jobId}:deadline-missed`;
          if (!hasApplied && !sentNotificationKeys.has(missedKey)) {
            const title = `Deadline Passed: ${job.title}`;
            const message = `The application deadline for ${job.title} (${job.applicationDeadline}) has passed.`;
            const emailHtml = `
              <p>Hi ${candidate.name || "there"},</p>
              <p>The application deadline for <strong>${job.title}</strong> closed on <strong>${job.applicationDeadline}</strong>.</p>
              <p>This role has been marked as missed in your Hireflow bucket list.</p>
            `;

            const emailSent = await sendDeadlineEmail(candidate.email, title, emailHtml);
            await db.collection("users").doc(candidateId).collection("notifications").add({
              type: "deadline-missed",
              title,
              message,
              jobId,
              read: false,
              createdAt: now.toISOString(),
              channel: emailSent ? "both" : "in-app",
              emailSent,
            });

            sentNotificationKeys.add(missedKey);
            missedSent++;
            logEvents.push(`Sent deadline-missed notification for job ${jobId} to candidate ${candidateId}`);
          }
        } else if (!hasApplied && diffDays <= 3 && diffDays >= 0) {
          // Scenario B: Deadline is within reminder window (3 days), not applied, not sent yet
          const reminderKey = `${jobId}:deadline-reminder`;
          if (!sentNotificationKeys.has(reminderKey)) {
            const dayLabel = diffDays === 0 ? "today" : diffDays === 1 ? "tomorrow" : `in ${diffDays} days`;
            const title = `Upcoming Deadline: ${job.title}`;
            const message = `The application deadline for ${job.title} is closing ${dayLabel} (${job.applicationDeadline}). Apply before applications close!`;
            const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
            const emailHtml = `
              <p>Hi ${candidate.name || "there"},</p>
              <p>A role in your bucket list — <strong>${job.title}</strong> — has a deadline approaching ${dayLabel} on <strong>${job.applicationDeadline}</strong>.</p>
              <p><a href="${appBaseUrl}/jobs/${jobId}">View job details & apply now</a></p>
            `;

            const emailSent = await sendDeadlineEmail(candidate.email, title, emailHtml);
            await db.collection("users").doc(candidateId).collection("notifications").add({
              type: "deadline-reminder",
              title,
              message,
              jobId,
              read: false,
              createdAt: now.toISOString(),
              channel: emailSent ? "both" : "in-app",
              emailSent,
            });

            sentNotificationKeys.add(reminderKey);
            remindersSent++;
            logEvents.push(`Sent deadline-reminder notification for job ${jobId} to candidate ${candidateId}`);
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      totalCandidatesChecked,
      savedJobsScanned,
      remindersSent,
      missedSent,
      logEvents,
    });
  } catch (error: any) {
    console.error("Cron execution error:", error);
    return NextResponse.json({ error: error.message || "Cron job failed" }, { status: 500 });
  }
}
