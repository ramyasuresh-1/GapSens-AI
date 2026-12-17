import { useEffect, useState } from "react";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/feedback/EmptyState";
import { ErrorState } from "../components/feedback/ErrorState";
import { LoadingPage } from "../components/feedback/LoadingPage";
import { PageHeader } from "../components/common/PageHeader";
import { useAuth } from "../hooks/AuthContext";
import { isFirebaseConfigured } from "../config/firebase";
import { listVisibleAnnouncements } from "../services/firestore/announcementService";
import type { Announcement, UserRole } from "../types";
import { translateDisplay, useI18n } from "../i18n";

const keyFor = (uid: string) => `gapsens:notifications:${uid}`;

export function NotificationsPage({ role }: { role: UserRole }) {
  const { profile } = useAuth();
  const { language } = useI18n();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    const stored = localStorage.getItem(keyFor(profile.uid));
    if (stored) void Promise.resolve().then(() => setReadIds(JSON.parse(stored) as string[]));
    void listVisibleAnnouncements(profile).then(setAnnouncements).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Notifications could not be loaded.")).finally(() => setLoading(false));
  }, [profile]);
  if (loading) return <LoadingPage />;
  const markRead = (announcementId: string) => { if (!profile || readIds.includes(announcementId)) return; const next = [...readIds, announcementId]; setReadIds(next); localStorage.setItem(keyFor(profile.uid), JSON.stringify(next)); };
  return <><PageHeader eyebrow={`${role} workspace`} title="Notifications" description="Announcement updates and read status for your authorized school scope." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-white">{translateDisplay("Notification history", language)}</h2><span className="text-sm text-cyan-300">{announcements.filter((announcement) => !readIds.includes(announcement.announcementId)).length} {translateDisplay("Unread", language)}</span></div>{announcements.length === 0 ? <div className="mt-4"><EmptyState title="No notifications available." /></div> : <div className="mt-4 space-y-3">{announcements.map((announcement) => { const isRead = readIds.includes(announcement.announcementId); return <button type="button" key={announcement.announcementId} onClick={() => markRead(announcement.announcementId)} className={`block w-full rounded-lg border p-4 text-left ${isRead ? "border-slate-800" : "border-cyan-400/50 bg-cyan-400/5"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-widest text-cyan-300">{announcement.type}</p><p className="mt-1 font-semibold text-white">{announcement.title}</p></div><span className="text-xs text-slate-500">{translateDisplay(isRead ? "Read" : "Unread", language)}</span></div><p className="mt-2 text-sm text-slate-300">{announcement.message}</p></button>; })}</div>}</Card></>;
}
