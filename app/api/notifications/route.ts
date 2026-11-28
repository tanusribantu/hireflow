import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "../../../lib/firebaseAdmin";
import type { NotificationType } from "../../../lib/types";

async function verifyUser(req: NextRequest) {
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
  const authResult = await verifyUser(req);
  if ("error" in authResult) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  const db = adminDb!;
  try {
    const notifsSnap = await db
      .collection("users")
      .doc(authResult.uid)
      .collection("notifications")
      .get();

    let unreadCount = 0;
    const notifications = notifsSnap.docs.map((docSnap) => {
      const data = docSnap.data();
      const isRead = Boolean(data.read);
      if (!isRead) unreadCount++;

      return {
        id: docSnap.id,
        userId: authResult.uid,
        type: (data.type || "system") as NotificationType,
        title: data.title || "Notification",
        message: data.message || "",
        jobId: data.jobId || null,
        read: isRead,
        readAt: data.readAt || null,
        createdAt: data.createdAt || new Date().toISOString(),
        channel: data.channel || "in-app",
        emailSent: Boolean(data.emailSent),
      };
    });

    notifications.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return NextResponse.json({ notifications, unreadCount });
  } catch (error: any) {
    console.error("Failed to fetch notifications:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch notifications" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const authResult = await verifyUser(req);
  if ("error" in authResult) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  const db = adminDb!;
  try {
    const body = await req.json();
    const { notificationId, markAllRead, read = true } = body;
    const now = new Date().toISOString();

    if (markAllRead) {
      const notifsSnap = await db
        .collection("users")
        .doc(authResult.uid)
        .collection("notifications")
        .where("read", "==", false)
        .get();

      const batch = db.batch();
      notifsSnap.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, { read: true, readAt: now });
      });
      await batch.commit();

      return NextResponse.json({ success: true, updatedCount: notifsSnap.docs.length });
    }

    if (!notificationId) {
      return NextResponse.json({ error: "Missing notificationId" }, { status: 400 });
    }

    const notifRef = db
      .collection("users")
      .doc(authResult.uid)
      .collection("notifications")
      .doc(notificationId);

    const docSnap = await notifRef.get();
    if (!docSnap.exists) {
      return NextResponse.json({ error: "Notification not found" }, { status: 404 });
    }

    await notifRef.update({
      read: Boolean(read),
      readAt: Boolean(read) ? now : null,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to update notification:", error);
    return NextResponse.json({ error: error.message || "Failed to update notification" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await verifyUser(req);
  if ("error" in authResult) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  const db = adminDb!;
  try {
    const body = await req.json();
    const { targetUserId, type, title, message, jobId, channel = "in-app", emailSent = false } = body;

    const recipientId = targetUserId || authResult.uid;
    const now = new Date().toISOString();

    const notifData = {
      type: type || "system",
      title: title || "Hireflow Notification",
      message: message || "",
      jobId: jobId || null,
      read: false,
      readAt: null,
      createdAt: now,
      channel,
      emailSent: Boolean(emailSent),
    };

    const docRef = await db
      .collection("users")
      .doc(recipientId)
      .collection("notifications")
      .add(notifData);

    return NextResponse.json({ success: true, notification: { id: docRef.id, ...notifData } });
  } catch (error: any) {
    console.error("Failed to create notification:", error);
    return NextResponse.json({ error: error.message || "Failed to create notification" }, { status: 500 });
  }
}
