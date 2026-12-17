import { useCallback, useEffect, useState, type FormEvent } from "react";

import { ErrorState } from "../../components/feedback/ErrorState";
import { EmptyState } from "../../components/feedback/EmptyState";
import { LoadingSpinner } from "../../components/feedback/LoadingSpinner";
import { PageHeader } from "../../components/common/PageHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { isFirebaseConfigured } from "../../config/firebase";
import { useAuth } from "../../hooks/AuthContext";
import { createClass, createSection, createStudent, createSubject, createTeacher, deactivateOrganizationEntity, listClasses, listSections, listStudents, listSubjects, listTeachers, updateOrganizationEntity } from "../../services/firestore/organizationService";
import type { ClassEntity, Section, Student, Subject, Teacher } from "../../types";

type Resource = "teachers" | "students" | "classes" | "sections" | "subjects";
type Row = Teacher | Student | ClassEntity | Section | Subject;
const titles: Record<Resource, string> = { teachers: "Teachers", students: "Students", classes: "Classes", sections: "Sections", subjects: "Subjects" };
const fields: Record<Resource, string[]> = { teachers: ["uid", "name", "email", "employeeId"], students: ["uid", "name", "registrationNumber", "classId", "sectionId"], classes: ["className", "academicYear"], sections: ["classId", "sectionName", "academicYear"], subjects: ["subjectName", "subjectCode", "classId"] };

export function AdminManagementPage({ resource }: { resource: Resource }) {
  const { profile, user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    if (!profile || !isFirebaseConfigured) return;
    const loaders = { teachers: listTeachers, students: listStudents, classes: listClasses, sections: listSections, subjects: listSubjects };
    void loaders[resource](profile.schoolId).then(setRows).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Data could not be loaded.")).finally(() => setLoading(false));
  }, [profile, resource]);
  useEffect(() => { void load(); }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !user) return;
    setSaving(true); setError("");
    try {
      if (editingId) await updateOrganizationEntity(collectionFor(resource), editingId, form, user.uid);
      else if (resource === "teachers") await createTeacher({ uid: form.uid ?? "", schoolId: profile.schoolId, name: form.name ?? "", email: form.email ?? "", employeeId: form.employeeId ?? "", status: "ACTIVE" }, user.uid);
      else if (resource === "students") await createStudent({ uid: form.uid ?? "", schoolId: profile.schoolId, name: form.name ?? "", registrationNumber: form.registrationNumber ?? "", classId: form.classId ?? "", sectionId: form.sectionId ?? "", status: "ACTIVE" }, user.uid);
      else if (resource === "classes") await createClass({ schoolId: profile.schoolId, className: form.className ?? "", academicYear: form.academicYear ?? "", status: "ACTIVE" }, user.uid);
      else if (resource === "sections") await createSection({ schoolId: profile.schoolId, classId: form.classId ?? "", sectionName: form.sectionName ?? "", academicYear: form.academicYear ?? "", status: "ACTIVE" }, user.uid);
      else await createSubject({ schoolId: profile.schoolId, subjectName: form.subjectName ?? "", subjectCode: form.subjectCode ?? "", classId: form.classId ?? "", status: "ACTIVE" }, user.uid);
      setForm({}); setEditingId(null); load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The record could not be saved."); }
    finally { setSaving(false); }
  };

  const filtered = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  return <><PageHeader eyebrow="School structure" title={titles[resource]} description={`Create, edit, search, and deactivate ${titles[resource].toLowerCase()}.`} /><div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]"><Card><label className="text-sm text-slate-400" htmlFor="search">Search</label><input id="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${titles[resource].toLowerCase()}`} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />{loading ? <div className="mt-8"><LoadingSpinner /></div> : filtered.length === 0 ? <div className="mt-6"><EmptyState title={`No ${titles[resource].toLowerCase()} found.`}>Create the first record using the form.</EmptyState></div> : <div className="mt-6 space-y-2">{filtered.map((row) => { const id = getRowId(row); return <div key={id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 p-3 text-sm text-slate-300"><span>{getRowLabel(row)}</span><span className="flex shrink-0 gap-2"><button type="button" className="text-cyan-300" onClick={() => { setEditingId(id); setForm(rowToForm(row)); }}>Edit</button><button type="button" className="text-amber-300" onClick={() => { if (user) void deactivateOrganizationEntity(collectionFor(resource), id, user.uid).then(load).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not deactivate record.")); }}>Deactivate</button></span></div>; })}</div>}</Card><Card><h2 className="text-lg font-semibold text-white">{editingId ? "Edit" : "Create"} {resource.slice(0, -1)}</h2>{!isFirebaseConfigured && <div className="mt-4"><ErrorState>Firebase is not configured.</ErrorState></div>}<form onSubmit={submit} className="mt-4 space-y-3">{fields[resource].map((field) => <input key={field} required value={form[field] ?? ""} onChange={(event) => setForm({ ...form, [field]: event.target.value })} placeholder={fieldLabel(field)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />)}{error && <ErrorState>{error}</ErrorState>}<Button type="submit" disabled={saving || !isFirebaseConfigured}>{saving ? "Saving..." : editingId ? "Save changes" : "Create"}</Button></form></Card></div></>;
}

function collectionFor(resource: Resource): string { return resource; }
function fieldLabel(field: string): string { return field.replace(/[A-Z]/g, (letter) => ` ${letter}`).replace(/^./, (letter) => letter.toUpperCase()); }
function getRowId(row: Row): string { const ids = row as Partial<Record<"teacherId" | "studentId" | "classId" | "sectionId" | "subjectId", string>>; return ids.teacherId ?? ids.studentId ?? ids.sectionId ?? ids.subjectId ?? ids.classId ?? "unknown"; }
function getRowLabel(row: Row): string { if ("employeeId" in row) return `${row.name} - ${row.employeeId} (${row.status})`; if ("registrationNumber" in row) return `${row.name} - ${row.registrationNumber} (${row.status})`; if ("className" in row) return `${row.className} - ${row.academicYear} (${row.status})`; if ("sectionName" in row) return `${row.sectionName} - ${row.academicYear} (${row.status})`; return `${row.subjectName} (${row.subjectCode}, ${row.status})`; }
function rowToForm(row: Row): Record<string, string> { const value = row as unknown as Record<string, unknown>; return Object.fromEntries(Object.entries(value).filter(([key]) => ["name", "email", "employeeId", "registrationNumber", "classId", "sectionId", "className", "academicYear", "sectionName", "subjectName", "subjectCode"].includes(key)).map(([key, item]) => [key, String(item ?? "")])); }
