import { useEffect, useState, type FormEvent } from "react";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingSpinner } from "../../components/feedback/LoadingSpinner";
import { PageHeader } from "../../components/common/PageHeader";
import { isFirebaseConfigured } from "../../config/firebase";
import { useAuth } from "../../hooks/AuthContext";
import { createAssignment, deactivateOrganizationEntity, listAssignments, listClasses, listSections, listSubjects, listTeachers } from "../../services/firestore/organizationService";
import type { ClassEntity, Section, Subject, Teacher, TeacherAssignment } from "../../types";

export function AssignmentManagementPage() {
  const { profile, user } = useAuth();
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [form, setForm] = useState({ teacherId: "", classId: "", sectionId: "", subjectId: "", academicYear: "" });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listAssignments(profile.schoolId), listTeachers(profile.schoolId), listClasses(profile.schoolId), listSections(profile.schoolId), listSubjects(profile.schoolId)])
      .then(([nextAssignments, nextTeachers, nextClasses, nextSections, nextSubjects]) => { setAssignments(nextAssignments); setTeachers(nextTeachers); setClasses(nextClasses); setSections(nextSections); setSubjects(nextSubjects); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Assignments could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !user) return;
    setSaving(true); setError("");
    try { const created = await createAssignment({ ...form, schoolId: profile.schoolId, status: "ACTIVE" }, user.uid); setAssignments((current) => [...current, created]); setForm({ teacherId: "", classId: "", sectionId: "", subjectId: "", academicYear: "" }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Assignment could not be created."); } finally { setSaving(false); }
  };

  return <><PageHeader eyebrow="School structure" title="Teacher assignments" description="Connect a teacher to one class, section, and subject for an academic year." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured. Add environment values to manage assignments.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<div className="mt-8 grid gap-6 lg:grid-cols-2"><Card><h2 className="text-lg font-semibold text-white">Current assignments</h2>{loading ? <div className="mt-6"><LoadingSpinner /></div> : assignments.length === 0 ? <div className="mt-6"><EmptyState title="No assignments created." /></div> : <div className="mt-4 space-y-2">{assignments.map((assignment) => <div key={assignment.assignmentId} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 p-3 text-sm text-slate-300"><span>{teachers.find((item) => item.teacherId === assignment.teacherId)?.name ?? assignment.teacherId} · {classes.find((item) => item.classId === assignment.classId)?.className ?? assignment.classId} · {sections.find((item) => item.sectionId === assignment.sectionId)?.sectionName ?? assignment.sectionId} · {subjects.find((item) => item.subjectId === assignment.subjectId)?.subjectName ?? assignment.subjectId}</span><button type="button" className="shrink-0 text-amber-300" onClick={() => user && void deactivateOrganizationEntity("teacherAssignments", assignment.assignmentId, user.uid).then(() => setAssignments((current) => current.filter((item) => item.assignmentId !== assignment.assignmentId)))}>Deactivate</button></div>)}</div>}</Card><Card><h2 className="text-lg font-semibold text-white">Create assignment</h2><form onSubmit={submit} className="mt-4 space-y-3">{(["teacherId", "classId", "sectionId", "subjectId", "academicYear"] as const).map((field) => <input required key={field} value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })} placeholder={field.replace("Id", " ID")} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />)}<Button disabled={saving || !isFirebaseConfigured}>{saving ? "Saving..." : "Assign teacher"}</Button></form></Card></div></>;
}
