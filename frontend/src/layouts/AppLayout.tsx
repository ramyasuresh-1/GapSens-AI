import type { ReactNode } from "react";
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { APP_NAME } from "../config/constants";
import type { UserRole } from "../types";
import { OfflineIndicator } from "../components/feedback/OfflineIndicator";
import { useAuth } from "../hooks/AuthContext";
import { translateDisplay, useI18n, type Language } from "../i18n";

export function AppLayout({
  role,
  children,
}: {
  role: UserRole;
  children?: ReactNode;
}) {
  const { profile, signOut } = useAuth();
  const { language, setLanguage, t } = useI18n();
  const base = `/${role.toLowerCase()}`;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const groups = role === "TEACHER" ? [
    ["Learning", ["action-center", "learning-control-center", "learning-gaps", "knowledge-graph"]],
    ["Students", ["risk-analysis", "interventions", "intervention-progress"]],
    ["Academic", ["academic", "materials", "attendance", "announcements"]],
    ["AI", ["ai"]],
    ["System", ["notifications"]],
  ] : [["Workspace", role === "ADMIN" ? ["action-center", "school-intelligence", "ai-insights", "reports/executive", "academic", "attendance", "announcements", "notifications", "users", "enrollments", "teachers", "students", "classes", "sections", "subjects", "assignments", "student-subjects", "school-profile"] : ["action-center", "academic", "ai", "materials", "attendance", "announcements", "notifications"]]];
  const labelFor = (item: string) => translateDisplay(({ "action-center": t("navigation.actionCenter"), academic: t("navigation.academic"), ai: t("navigation.ai"), materials: t("navigation.materials"), attendance: t("navigation.attendance"), announcements: t("navigation.announcements"), notifications: t("navigation.notifications"), learning: t("navigation.learning"), students: t("navigation.students"), system: t("navigation.system") }[item] ?? item.split("/").map((part) => part.replace(/-/g, " ")).join(" / ").replace(/\b\w/g, (letter) => letter.toUpperCase())), language);
  const iconFor = (item: string) => ({ "action-center": "◆", "learning-control-center": "◎", "learning-gaps": "△", "knowledge-graph": "◌", "risk-analysis": "◈", interventions: "↗", "intervention-progress": "◷", academic: "▦", materials: "▤", attendance: "✓", announcements: "≡", notifications: "◉", ai: "✦" }[item] ?? "•");
  const displayName = profile?.name ?? role;
  const initials = displayName.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const navigation = <nav className="space-y-6" aria-label={`${role} navigation`}>
    <NavLink end className={({ isActive }) => `group flex items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-semibold ${isActive ? "bg-[var(--surface-soft)] text-[var(--text)]" : "text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]"}`} to={`${base}/dashboard`} onClick={() => setSidebarOpen(false)}><span className="w-5 text-center text-[var(--primary)]">⌂</span>{t("navigation.dashboard")}</NavLink>
    {groups.map(([group, items]) => <div key={group as string}><p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-[#60778f]">{translateDisplay(group as string, language)}</p><div className="space-y-1">{(items as string[]).map((item) => <NavLink key={item} className={({ isActive }) => `group flex items-center gap-3 rounded-[8px] px-3 py-2 text-sm capitalize ${isActive ? "bg-[var(--surface-soft)] font-semibold text-[var(--text)]" : "text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]"}`} to={`${base}/${item}`} onClick={() => setSidebarOpen(false)}><span className="w-5 text-center text-xs text-[var(--primary)]">{iconFor(item)}</span>{labelFor(item)}</NavLink>)}</div></div>)}
  </nav>;
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur">
          <div className="flex h-[72px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3"><button type="button" className="rounded-[8px] border border-[var(--border)] px-3 py-2 text-lg text-[var(--muted)] md:hidden" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}>☰</button><Link to="/" className="flex items-center gap-3 font-bold tracking-tight text-[var(--text)]"><span className="grid h-9 w-9 place-items-center rounded-[8px] bg-[var(--primary)] text-sm font-black text-[var(--bg)]">G</span><span>{APP_NAME}<small className="ml-2 hidden text-[10px] font-normal uppercase tracking-[0.16em] text-[var(--muted)] sm:inline">Learning intelligence</small></span></Link></div>
          <div className="flex items-center gap-3"><label className="sr-only" htmlFor="language-selector">{t("navigation.language")}</label><select id="language-selector" aria-label={t("navigation.language")} value={language} onChange={(event) => setLanguage(event.target.value as Language)} className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-2 text-xs text-[var(--text)]"><option value="en">English</option><option value="ta">தமிழ்</option><option value="hi">हिन्दी</option></select><div className="hidden text-right sm:block"><p className="text-xs font-semibold text-[var(--text)]">{displayName}</p><p className="text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">{role}</p></div><span className="grid h-9 w-9 place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-soft)] text-xs font-bold text-[var(--primary)]">{initials}</span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="hidden text-sm text-[var(--muted)] hover:text-[var(--text)] sm:block"
            >
              {t("navigation.signOut")}
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-[1600px]">
        <aside className="hidden w-64 shrink-0 border-r border-[var(--border)] px-4 py-7 md:block"><p className="mb-6 px-3 text-xs font-semibold text-[var(--muted)]">{role === "TEACHER" ? t("navigation.teacherCommand") : role === "STUDENT" ? t("navigation.studentWorkspace") : t("navigation.adminWorkspace")}</p>{navigation}</aside>
        {sidebarOpen && <div className="fixed inset-0 z-40 bg-[#030914]/75 md:hidden" onClick={() => setSidebarOpen(false)}><aside className="h-full w-72 border-r border-[var(--border)] bg-[var(--bg-raised)] px-4 py-7" onClick={(event) => event.stopPropagation()}><div className="mb-7 flex items-center justify-between px-3"><span className="text-sm font-bold">Navigation</span><button type="button" className="text-xl text-[var(--muted)]" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}>×</button></div>{navigation}</aside></div>}
        <main className="min-w-0 flex-1 px-5 py-7 sm:px-8 lg:px-10">{children}</main>
      </div>
      <footer className="border-t border-[var(--border)] px-6 py-5 text-center text-xs text-[#60778f]">
        GapSens AI — {t("navigation.learningIntelligence")}
      </footer>
      <OfflineIndicator />
    </div>
  );
}
