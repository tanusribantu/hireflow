import { NextRequest, NextResponse } from "next/server";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { adminDb } from "../../../../lib/firebaseAdmin";
import { daysUntilDeadline, isDeadlinePassed } from "../../../../lib/validateJob";

type DeadlineNotificationType = "deadline-reminder" | "deadline-missed";

function isAlreadyExistsError(error: any): boolean {
  return (
    error?.code === 6 ||
    error?.code === "6" ||
    error?.code === "ALREADY_EXISTS" ||
    String(error?.message || "").includes("ALREADY_EXISTS")
  );
}

function buildNotificationDocId(jobId: string, deadline: string, type: DeadlineNotificationType): string {
  return `${jobId}__${deadline}__${type}`;
}

/** Creates a deadline notification atomically before sending email, returning "created" or "duplicate". */
async function createDeadlineNotificationOnce(params: {
  db: Firestore;
  candidateId: string;
  candidateEmail: string;
  jobId: string;
  deadline: string;
  type: DeadlineNotificationType;
  title: string;
  message: string;
  emailHtml: string;
  nowIso: string;
  legacyNotifKeys: Set<string>;
}): Promise<"created" | "duplicate"> {
  const { db, candidateId, candidateEmail, jobId, deadline, type, title, message, emailHtml, nowIso, legacyNotifKeys } = params;
  if (legacyNotifKeys.has(`${jobId}:${type}`)) {
    return "duplicate";
  }

  const notifRef = db
    .collection("users")
    .doc(candidateId)
    .collection("notifications")
    .doc(buildNotificationDocId(jobId, deadline, type));

  try {
    await notifRef.create({
      type,
      title,
      message,
      jobId,
      deadline,
      read: false,
      createdAt: nowIso,
      channel: "in-app",
      emailSent: false,
    });
  } catch (createError: any) {
    if (isAlreadyExistsError(createError)) {
      return "duplicate";
    }
    throw createError;
  }

  const emailSent = await sendDeadlineEmail(candidateEmail, title, emailHtml);
  if (emailSent) {
    await notifRef.update({ channel: "both", emailSent: true });
  }

  return "created";
}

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
  let candidatesProcessed = 0;
  let savedJobsScanned = 0;
  let remindersCreated = 0;
  let missedCreated = 0;
  let duplicatesSkipped = 0;
  let savedJobsReset = 0;
  const logEvents: string[] = [];

  try {
    // 1. Fetch all candidates
    const candidatesSnap = await db.collection("users").where("role", "==", "candidate").get();

    for (const candDoc of candidatesSnap.docs) {
      candidatesProcessed++;
      const candidate = candDoc.data();
      const candidateId = candDoc.id;
      const notificationsOptedOut = candidate.notificationsEnabled === false;

      // 2. Fetch candidate's saved jobs
      const savedJobsSnap = await db.collection("users").doc(candidateId).collection("savedJobs").get();
      if (savedJobsSnap.empty) continue;

      // 3. Fetch existing notifications without a stored deadline (legacy docs) so nobody is re-notified
      const legacyNotifKeys = new Set<string>();
      if (!notificationsOptedOut) {
        const notifsSnap = await db.collection("users").doc(candidateId).collection("notifications").get();
        for (const d of notifsSnap.docs) {
          const data = d.data();
          if (!data.deadline && data.jobId && data.type) {
            legacyNotifKeys.add(`${data.jobId}:${data.type}`);
          }
        }
      }

      for (const savedJobDoc of savedJobsSnap.docs) {
        savedJobsScanned++;
        const savedJob = savedJobDoc.data();
        const jobId = savedJob.jobId || savedJobDoc.id;

        // Fetch job posting
        const jobSnap = await db.collection("jobs").doc(jobId).get();
        if (!jobSnap.exists) continue;
        const job = jobSnap.data() || {};
        if (!job.applicationDeadline) continue;

        const isPassed = isDeadlinePassed(job.applicationDeadline, now);
        const diffDays = daysUntilDeadline(job.applicationDeadline, now);

        // Check if candidate already applied
        const appSnap = await db
          .collection("applications")
          .where("candidateId", "==", candidateId)
          .where("jobId", "==", jobId)
          .limit(1)
          .get();
        const hasApplied = !appSnap.empty;

        // Scenario A: Deadline has passed (Asia/Kolkata)
        if (isPassed) {
          if (savedJob.status !== "missed") {
            await savedJobDoc.ref.update({
              status: "missed",
              missedAt: now.toISOString(),
            });
            logEvents.push(`Marked job ${jobId} as missed for candidate ${candidateId}`);
          }

          if (!notificationsOptedOut && !hasApplied) {
            const title = `Deadline Passed: ${job.title}`;
            const message = `The application deadline for ${job.title} (${job.applicationDeadline}) has passed.`;
            const emailHtml = `
              <p>Hi ${candidate.name || "there"},</p>
              <p>The application deadline for <strong>${job.title}</strong> closed on <strong>${job.applicationDeadline}</strong>.</p>
              <p>This role has been marked as missed in your Hireflow bucket list.</p>
            `;

            const outcome = await createDeadlineNotificationOnce({
              db,
              candidateId,
              candidateEmail: candidate.email,
              jobId,
              deadline: job.applicationDeadline,
              type: "deadline-missed",
              title,
              message,
              emailHtml,
              nowIso: now.toISOString(),
              legacyNotifKeys,
            });

            if (outcome === "duplicate") {
              duplicatesSkipped++;
            } else {
              missedCreated++;
              logEvents.push(`Sent deadline-missed notification for job ${jobId} to candidate ${candidateId}`);
            }
          }
        } else {
          // Self-heal saved job if recruiter extended deadline to a non-passed date
          if (savedJob.status === "missed") {
            await savedJobDoc.ref.update({
              status: "saved",
              missedAt: FieldValue.delete(),
            });
            savedJobsReset++;
            logEvents.push(`Reset job ${jobId} from missed to saved for candidate ${candidateId}`);
          }

          // Scenario B: Deadline is within reminder window (0 to 3 Asia/Kolkata calendar days left)
          if (!notificationsOptedOut && !hasApplied && diffDays !== null && diffDays >= 0 && diffDays <= 3) {
            const dayLabel = diffDays === 0 ? "today" : diffDays === 1 ? "tomorrow" : `in ${diffDays} days`;
            const title = `Upcoming Deadline: ${job.title}`;
            const message = `The application deadline for ${job.title} is closing ${dayLabel} (${job.applicationDeadline}). Apply before applications close!`;
            const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
            const emailHtml = `
              <p>Hi ${candidate.name || "there"},</p>
              <p>A role in your bucket list — <strong>${job.title}</strong> — has a deadline approaching ${dayLabel} on <strong>${job.applicationDeadline}</strong>.</p>
              <p><a href="${appBaseUrl}/jobs/${jobId}">View job details & apply now</a></p>
            `;

            const outcome = await createDeadlineNotificationOnce({
              db,
              candidateId,
              candidateEmail: candidate.email,
              jobId,
              deadline: job.applicationDeadline,
              type: "deadline-reminder",
              title,
              message,
              emailHtml,
              nowIso: now.toISOString(),
              legacyNotifKeys,
            });

            if (outcome === "duplicate") {
              duplicatesSkipped++;
            } else {
              remindersCreated++;
              logEvents.push(`Sent deadline-reminder notification for job ${jobId} to candidate ${candidateId}`);
            }
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      candidatesProcessed,
      savedJobsScanned,
      remindersCreated,
      missedCreated,
      duplicatesSkipped,
      savedJobsReset,
      logEvents,
    });
  } catch (error: any) {
    console.error("Cron execution error:", error);
    return NextResponse.json({ error: error.message || "Cron job failed" }, { status: 500 });
  }
}
