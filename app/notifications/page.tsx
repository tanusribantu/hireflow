"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../lib/firebase";
import { Badge, Card } from "../components/ui";
import { LoadingCardList } from "../components/LoadingSkeleton";
import type { NotificationRecord } from "../../lib/types";

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  async function loadNotifications() {
    setLoading(true);
    setError(null);
    try {
      const user = auth.currentUser;
      if (!user) return;

      const token = await user.getIdToken();
      const res = await fetch("/api/notifications", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load notifications");

      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (err: any) {
      console.error("Failed to load notifications:", err);
      setError(err.message || "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        router.push("/auth/signin");
        return;
      }
      loadNotifications();
    });
    return () => unsub();
  }, [router]);

  async function handleToggleRead(notificationId: string, currentRead: boolean) {
    const user = auth.currentUser;
    if (!user) return;

    setUpdatingId(notificationId);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          notificationId,
          read: !currentRead,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update notification");
      }

      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: !currentRead, readAt: !currentRead ? new Date().toISOString() : null } : n))
      );
      setUnreadCount((prev) => (currentRead ? prev + 1 : Math.max(0, prev - 1)));
    } catch (err: any) {
      console.error("Error toggling notification read status:", err);
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleMarkAllRead() {
    const user = auth.currentUser;
    if (!user || unreadCount === 0) return;

    setMarkingAll(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ markAllRead: true }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to mark all as read");
      }

      setNotifications((prev) =>
        prev.map((n) => ({ ...n, read: true, readAt: new Date().toISOString() }))
      );
      setUnreadCount(0);
    } catch (err: any) {
      console.error("Error marking all as read:", err);
    } finally {
      setMarkingAll(false);
    }
  }

  const filteredNotifications = notifications.filter((n) => {
    if (filter === "unread") return !n.read;
    return true;
  });

  function getBadgeForType(type: string) {
    switch (type) {
      case "deadline-reminder":
        return <Badge variant="status-screening">Deadline reminder</Badge>;
      case "deadline-missed":
        return <Badge variant="status-rejected">Deadline passed</Badge>;
      case "application-update":
        return <Badge variant="status-new">Application update</Badge>;
      default:
        return <Badge variant="verified-company">System</Badge>;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-[var(--blue)]">Alerts</p>
          <h1 className="mt-1 text-3xl font-bold text-[var(--ink)]">Notifications</h1>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Stay on top of application deadlines and status updates for your bucket list roles.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll}
              className="btn-secondary text-xs"
            >
              {markingAll ? "Marking…" : `Mark all as read (${unreadCount})`}
            </button>
          )}
          <Link href="/saved-jobs" className="btn-secondary text-xs">
            Bucket list
          </Link>
          <Link href="/profile" className="btn-secondary text-xs">
            Preferences
          </Link>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-1 max-w-xs">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              filter === "all"
                ? "bg-[var(--paper-raised)] text-[var(--blue)] shadow-sm"
                : "text-[var(--ink-soft)] hover:text-[var(--blue)]"
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("unread")}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              filter === "unread"
                ? "bg-[var(--paper-raised)] text-[var(--blue)] shadow-sm"
                : "text-[var(--ink-soft)] hover:text-[var(--blue)]"
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingCardList count={3} />
      ) : error ? (
        <Card className="text-center">
          <p className="text-red-600">{error}</p>
        </Card>
      ) : filteredNotifications.length === 0 ? (
        <Card className="text-center py-12">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--paper-raised)] text-2xl text-[var(--blue)]">
            🔔
          </div>
          <h2 className="mt-4 text-xl font-semibold text-[var(--ink)]">
            {filter === "unread" ? "No unread notifications" : "No notifications yet"}
          </h2>
          <p className="mt-2 text-sm text-[var(--ink-soft)] max-w-md mx-auto">
            {filter === "unread"
              ? "You're all caught up! Switch to 'All' to review your past notification history."
              : "When deadlines approach for your saved bucket list roles, you will receive reminders here."}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {filter === "unread" ? (
              <button type="button" onClick={() => setFilter("all")} className="btn-secondary">
                View all notifications
              </button>
            ) : (
              <Link href="/jobs" className="btn-primary">
                Browse jobs
              </Link>
            )}
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredNotifications.map((notif) => (
            <Card
              key={notif.id}
              className={`transition hover:-translate-y-0.5 hover:shadow-md ${
                !notif.read ? "border-l-4 !border-l-[var(--blue)] bg-[#F8FAFF]" : ""
              }`}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="pt-0.5">
                    {!notif.read && (
                      <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--blue)]" title="Unread" />
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[var(--ink)]">{notif.title}</h2>
                      {getBadgeForType(notif.type)}
                      {notif.channel === "both" && (
                        <span className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">
                          Email + In-app
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[var(--ink-soft)] leading-relaxed">
                      {notif.message}
                    </p>
                    <p className="mt-2 text-xs text-[var(--ink-faint)]">
                      {new Date(notif.createdAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {notif.read && notif.readAt && (
                        <span className="ml-2">
                          • Read {new Date(notif.readAt).toLocaleDateString()}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="mt-2 sm:mt-0 flex flex-wrap items-center gap-2 self-end sm:self-start">
                  {notif.jobId && (
                    <Link href={`/jobs/${notif.jobId}`} className="btn-secondary text-xs py-1 px-3">
                      View job
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => handleToggleRead(notif.id, notif.read)}
                    disabled={updatingId === notif.id}
                    className="btn-ghost text-xs py-1 px-2.5 text-[var(--ink-soft)]"
                  >
                    {updatingId === notif.id
                      ? "Updating…"
                      : notif.read
                      ? "Mark as unread"
                      : "Mark as read"}
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
