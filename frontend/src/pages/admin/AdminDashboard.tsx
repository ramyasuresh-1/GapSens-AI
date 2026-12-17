import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listClasses, listStudents, listSubjects, listTeachers } from "../../services/firestore/organizationService";

export function AdminDashboard() {
  const { profile } = useAuth();
  const [counts, setCounts] = useState({ teachers: 0, students: 0, classes: 0, subjects: 0 });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listTeachers(profile.schoolId), listStudents(profile.schoolId), listClasses(profile.schoolId), listSubjects(profile.schoolId)])
      .then(([teachers, students, classes, subjects]) => setCounts({ teachers: teachers.length, students: students.length, classes: classes.length, subjects: subjects.length }))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "School data could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  return <><PageHeader eyebrow="Administration" title="School dashboard" description="Manage the school identity and academic structure used by future GapSens modules." actions={<Badge tone="success">Live school data</Badge>} />{!isFirebaseConfigured && <ErrorState>Firebase is not configured. Add environment values to load school data.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-6 border-cyan-400/20"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-cyan-300">GapSens AI</p><p className="mt-1 text-white">Understand school-wide learning patterns and next actions.</p></div><Link to="/admin/school-intelligence" className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Open School Intelligence</Link></div></Card><div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(counts).map(([label, value]) => <Card key={label}><p className="text-sm capitalize text-slate-400">Total {label}</p><p className="mt-2 text-3xl font-semibold text-white">{value}</p></Card>)}</div><nav className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{["teachers", "students", "classes", "sections", "subjects"].map((resource) => <Link key={resource} to={`/admin/${resource}`} className="rounded-lg border border-slate-800 bg-slate-900 p-4 text-sm font-semibold capitalize text-slate-200 hover:border-cyan-300">Manage {resource}</Link>)}</nav></>;
}
