import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Card } from "../../components/ui/Card";
import { ErrorState } from "../../components/feedback/ErrorState";
import { EmptyState } from "../../components/feedback/EmptyState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import {
  listStudentsForSection,
  listTeacherAssignments,
  listTeacherAuthorizedSections,
  listTeacherClassScopes,
  listTeacherScopes,
  listTeacherSubjectScopes,
  listTeachers,
} from "../../services/firestore/organizationService";
import {
  listEntitiesByIds,
  getEntity,
} from "../../services/firestore/firestoreRepository";
import type {
  ClassEntity,
  Section,
  Student,
  Subject,
  TeacherAssignment,
} from "../../types";

export function TeacherDashboard() {
  const { profile } = useAuth();
  const [data, setData] = useState<{
    assignments: TeacherAssignment[];
    classes: ClassEntity[];
    sections: Section[];
    subjects: Subject[];
    students: Student[];
  }>({
    assignments: [],
    classes: [],
    sections: [],
    subjects: [],
    students: [],
  });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;

    const uid = profile.uid;
    const schoolId = profile.schoolId;

    // ── DIAGNOSTIC PROBE ──────────────────────────────────────────────────
    // Runs EVERY operation independently with its own try/catch.
    // Uses console.log (always visible) not console.debug (hidden by default).
    // The probe NEVER throws — failures are logged and execution continues.
    // Dashboard load runs AFTER probe() resolves regardless of probe results.
    const probe = async (): Promise<void> => {
      console.log("[Diag] PROBE STARTED", { uid, schoolId, profileStatus: profile.profileStatus, role: profile.role });

      let resolvedTeacherId: string = uid; // fallback so ops 3+ still run even if op 2 fails
      let resolvedClassId = "";
      let resolvedSectionId = "";

      // ── 1. users/{uid} ────────────────────────────────────────────────
      console.log("[Diag] START 1 users/{uid}", { path: `users/${uid}` });
      try {
        const doc = await getEntity<Record<string, unknown>>("users", uid);
        console.log("[Diag] SUCCESS 1 users/{uid}", { uid, role: doc?.role, profileStatus: doc?.profileStatus, schoolId: doc?.schoolId });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Diag] FAILURE 1 users/{uid}", { code: err.code, message: err.message, uid, schoolId });
      }

      // ── 2. listTeachers ──────────────────────────────────────────────
      console.log("[Diag] START 2 listTeachers", { collection: "teachers", filter: { schoolId, uid } });
      try {
        const teachers = await listTeachers(schoolId, uid);
        resolvedTeacherId = teachers[0]?.teacherId ?? uid;
        resolvedClassId = "";
        resolvedSectionId = "";
        console.log("[Diag] SUCCESS 2 listTeachers", {
          returned: teachers.length,
          teacherIds: teachers.map((t) => t.teacherId),
          teacherUids: teachers.map((t) => t.uid),
          resolvedTeacherId,
        });
        if (teachers.length === 0) {
          console.error("[Diag] FAILURE 2 listTeachers — 0 docs returned", {
            uid, schoolId,
            note: "Either teachers/{uid} doc is missing, or its uid field != " + uid +
              ", or isTeacher() rule blocked the list (profileStatus not ACTIVE or schoolId mismatch)",
          });
        }
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Diag] FAILURE 2 listTeachers", {
          code: err.code, message: err.message, uid, schoolId,
          rule: "allow read: isTeacher() && resource.data.uid==request.auth.uid && sameSchool()",
        });
      }

      // ── 3. listTeacherAssignments ────────────────────────────────────
      console.log("[Diag] START 3 listTeacherAssignments", { collection: "teacherAssignments", filter: { schoolId, teacherId: resolvedTeacherId } });
      let probeAssignments: Array<{ assignmentId: string; classId: string; sectionId: string; subjectId: string }> = [];
      try {
        const results = await listTeacherAssignments(schoolId, resolvedTeacherId);
        probeAssignments = results.map((a) => ({ assignmentId: a.assignmentId, classId: a.classId, sectionId: a.sectionId, subjectId: a.subjectId }));
        if (probeAssignments.length > 0) {
          resolvedClassId = probeAssignments[0].classId;
          resolvedSectionId = probeAssignments[0].sectionId;
        }
        console.log("[Diag] SUCCESS 3 listTeacherAssignments", {
          returned: results.length,
          teacherId: resolvedTeacherId,
          assignments: probeAssignments,
        });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Diag] FAILURE 3 listTeacherAssignments", {
          code: err.code, message: err.message, uid, schoolId, teacherId: resolvedTeacherId,
          rule: "allow read: ownsTeacherAssignment(resource.data.teacherId) — isTeacher() && get(teachers/{teacherId}).data.uid==request.auth.uid",
        });
      }

      // ── 4. listTeacherClassScopes ────────────────────────────────────
      console.log("[Diag] START 4 listTeacherClassScopes", { collection: "teacherClassScopes", filter: { schoolId, teacherUid: uid } });
      try {
        const scopes = await listTeacherClassScopes(schoolId, uid);
        console.log("[Diag] SUCCESS 4 listTeacherClassScopes", {
          returned: scopes.length,
          classIds: scopes.map((s) => (s as Record<string, unknown>).classId),
          expectedDocIdPattern: uid + "_{classId}",
        });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Diag] FAILURE 4 listTeacherClassScopes", {
          code: err.code, message: err.message, uid, schoolId,
          rule: "allow read: isTeacher() && resource.data.teacherUid==request.auth.uid && sameSchool()",
          note: "Docs must exist with teacherUid==" + uid,
        });
      }

      // ── 5. listTeacherScopes ─────────────────────────────────────────
      console.log("[Diag] START 5 listTeacherScopes", { collection: "teacherScopes", filter: { schoolId, teacherUid: uid } });
      try {
        const scopes = await listTeacherScopes(schoolId, uid);
        console.log("[Diag] SUCCESS 5 listTeacherScopes", {
          returned: scopes.length,
          entries: scopes.map((s) => {
            const sc = s as Record<string, unknown>;
            return `${uid}_${sc.classId}_${sc.sectionId}`;
          }),
        });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Diag] FAILURE 5 listTeacherScopes", {
          code: err.code, message: err.message, uid, schoolId,
          rule: "allow read: isTeacher() && resource.data.teacherUid==request.auth.uid && sameSchool()",
          note: "Docs must exist with teacherUid==" + uid,
        });
      }

      // ── 6. listTeacherSubjectScopes ──────────────────────────────────
      console.log("[Diag] START 6 listTeacherSubjectScopes", { collection: "teacherSubjectScopes", filter: { schoolId, teacherUid: uid } });
      try {
        const scopes = await listTeacherSubjectScopes(schoolId, uid);
        console.log("[Diag] SUCCESS 6 listTeacherSubjectScopes", {
          returned: scopes.length,
          entries: scopes.map((s) => {
            const sc = s as Record<string, unknown>;
            return `${uid}_${sc.subjectId}_${sc.classId}`;
          }),
        });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Diag] FAILURE 6 listTeacherSubjectScopes", {
          code: err.code, message: err.message, uid, schoolId,
          rule: "allow read: isTeacher() && resource.data.teacherUid==request.auth.uid && sameSchool()",
        });
      }

      // ── 7. classes/{classId} ─────────────────────────────────────────
      console.log("[Diag] START 7 classes", { probeAssignments });
      for (const a of probeAssignments) {
        try {
          const doc = await getEntity<Record<string, unknown>>("classes", a.classId);
          console.log("[Diag] SUCCESS 7 classes/" + a.classId, {
            classId: doc?.classId, schoolId: doc?.schoolId,
            ruleChecks: `exists(teacherClassScopes/${uid}_${a.classId})`,
          });
        } catch (e) {
          const err = e as { code?: string; message?: string };
          console.error("[Diag] FAILURE 7 classes/" + a.classId, {
            code: err.code, message: err.message, uid, schoolId, classId: a.classId,
            rule: "allow get: ownsTeacherClass(resource.data.classId) — exists(teacherClassScopes/{uid}_{classId})",
            note: "Does teacherClassScopes/" + uid + "_" + a.classId + " exist?",
          });
        }
      }

      // ── 8. sections/{sectionId} ──────────────────────────────────────
      console.log("[Diag] START 8 sections", { probeAssignments });
      for (const a of probeAssignments) {
        try {
          const doc = await getEntity<Record<string, unknown>>("sections", a.sectionId);
          console.log("[Diag] SUCCESS 8 sections/" + a.sectionId, {
            sectionId: doc?.sectionId, classId: doc?.classId, schoolId: doc?.schoolId,
            ruleChecks: `exists(teacherClassScopes/${uid}_${a.classId})`,
          });
        } catch (e) {
          const err = e as { code?: string; message?: string };
          console.error("[Diag] FAILURE 8 sections/" + a.sectionId, {
            code: err.code, message: err.message, uid, schoolId, sectionId: a.sectionId, classId: a.classId,
            rule: "allow get: ownsTeacherClass(resource.data.classId) — exists(teacherClassScopes/{uid}_{classId})",
          });
        }
      }

      // ── 9. students (listStudentsForSection on first assignment) ─────
      console.log("[Diag] START 9 subjects/students", { classId: resolvedClassId, sectionId: resolvedSectionId });
      if (resolvedClassId && resolvedSectionId) {
        try {
          const students = await listStudentsForSection(schoolId, resolvedClassId, resolvedSectionId);
          console.log("[Diag] SUCCESS 9 listStudentsForSection", {
            returned: students.length,
            classId: resolvedClassId, sectionId: resolvedSectionId,
            rule: `ownsTeacherScope — exists(teacherScopes/${uid}_${resolvedClassId}_${resolvedSectionId})`,
          });
        } catch (e) {
          const err = e as { code?: string; message?: string };
          console.error("[Diag] FAILURE 9 listStudentsForSection", {
            code: err.code, message: err.message, uid, schoolId,
            classId: resolvedClassId, sectionId: resolvedSectionId,
            rule: `ownsTeacherScope — exists(teacherScopes/${uid}_${resolvedClassId}_${resolvedSectionId})`,
          });
        }
      } else {
        console.log("[Diag] SKIP 9 listStudentsForSection — no assignments resolved from op 3");
      }

      console.log("[Diag] PROBE FINISHED");
    };

    // ── EXECUTE: probe first (never throws), then instrumented sequential load ─
    void (async () => {
      await probe();

      // ── INSTRUMENTED REAL DASHBOARD LOAD ──────────────────────────────
      // Sequential — NO Promise.all — so every individual failure is visible.
      console.log("[Load] START dashboard load", { uid, schoolId });

      // Step A: resolve teacher document
      console.log("[Load] START listTeachers", { collection: "teachers", schoolId, uid });
      let teacherId: string;
      try {
        const teachers = await listTeachers(schoolId, uid);
        teacherId = teachers[0]?.teacherId ?? uid;
        console.log("[Load] SUCCESS listTeachers", { returned: teachers.length, teacherId });
        if (!teachers[0]) {
          console.error("[Load] FAILURE listTeachers — 0 docs, aborting load", { uid, schoolId });
          setLoading(false);
          return;
        }
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Load] FAILURE listTeachers", { code: err.code, message: err.message, uid, schoolId, collection: "teachers", query: `WHERE schoolId==${schoolId} AND uid==${uid}` });
        setError(err.code === "permission-denied" ? "Missing or insufficient permissions. Check [Load] FAILURE entries in the browser console." : (err.message ?? "Could not load teacher record."));
        setLoading(false);
        return;
      }

      // Step B: assignments
      console.log("[Load] START listTeacherAssignments", { collection: "teacherAssignments", schoolId, teacherId });
      let assignments: TeacherAssignment[];
      try {
        assignments = await listTeacherAssignments(schoolId, teacherId);
        console.log("[Load] SUCCESS listTeacherAssignments", { returned: assignments.length, assignmentIds: assignments.map((a) => a.assignmentId) });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Load] FAILURE listTeacherAssignments", { code: err.code, message: err.message, uid, schoolId, teacherId, collection: "teacherAssignments", query: `WHERE schoolId==${schoolId} AND teacherId==${teacherId}` });
        setError(err.code === "permission-denied" ? "Missing or insufficient permissions. Check [Load] FAILURE entries in the browser console." : (err.message ?? "Could not load assignments."));
        setLoading(false);
        return;
      }

      // Step C: class scopes → class documents
      let classes: ClassEntity[] = [];
      console.log("[Load] START listTeacherClasses", { collection: "teacherClassScopes→classes", schoolId, uid });
      try {
        // Step C1: class scopes
        const classScopes = await listTeacherClassScopes(schoolId, uid);
        const classIds = [...new Set(classScopes.map((s) => (s as Record<string, unknown>).classId as string))];
        console.log("[Load] SUCCESS listTeacherClassScopes", { returned: classScopes.length, classIds });

        // Step C2: class documents by id — uses listEntitiesByIds → WHERE __name__ IN [classIds]
        console.log("[Load] START classes by id", { collection: "classes", classIds, query: `WHERE __name__ IN [${classIds.join(",")}]`, uid, schoolId });
        classes = await listEntitiesByIds<ClassEntity>("classes", classIds);
        console.log("[Load] SUCCESS classes by id", { returned: classes.length, classNames: classes.map((c) => c.classId) });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Load] FAILURE listTeacherClasses", { code: err.code, message: err.message, uid, schoolId, collection: "classes or teacherClassScopes", query: `listEntitiesByIds("classes", classIds) — rule: ownsTeacherClass(resource.data.classId) && sameSchool()` });
      }

      // Step D: section documents — use listTeacherAuthorizedSections which fetches
      // sections by their document IDs from teacherScopes (authorized get, not list).
      // listTeacherSections previously used listEntitiesByValues("sections","classId",...)
      // which is a collection list query that the sections security rule blocks.
      let sections: Section[] = [];
      console.log("[Load] START listTeacherAuthorizedSections", { collection: "teacherScopes→sections by id", schoolId, uid });
      try {
        sections = await listTeacherAuthorizedSections(schoolId, uid);
        console.log("[Load] SUCCESS listTeacherAuthorizedSections", { returned: sections.length, sectionIds: sections.map((s) => s.sectionId) });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Load] FAILURE listTeacherAuthorizedSections", { code: err.code, message: err.message, uid, schoolId, collection: "sections", query: "listEntitiesByIds(sections, sectionIds) from teacherScopes" });
      }

      // Step E: subject scopes → subject documents
      let subjects: Subject[] = [];
      console.log("[Load] START listTeacherSubjects", { collection: "teacherSubjectScopes→subjects", schoolId, uid });
      try {
        const subjectScopes = await listTeacherSubjectScopes(schoolId, uid);
        const subjectIds = [...new Set(subjectScopes.map((s) => (s as Record<string, unknown>).subjectId as string))];
        console.log("[Load] SUCCESS listTeacherSubjectScopes for subjects step", { returned: subjectScopes.length, subjectIds });

        console.log("[Load] START subjects by id", { collection: "subjects", subjectIds, query: `WHERE __name__ IN [${subjectIds.join(",")}]`, uid, schoolId });
        subjects = await listEntitiesByIds<Subject>("subjects", subjectIds);
        console.log("[Load] SUCCESS subjects by id", { returned: subjects.length, subjectNames: subjects.map((s) => s.subjectId) });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[Load] FAILURE listTeacherSubjects", { code: err.code, message: err.message, uid, schoolId, collection: "subjects", query: `listEntitiesByIds("subjects", subjectIds) — rule: ownsTeacherSubject(resource.data.subjectId, resource.data.classId) && sameSchool()` });
      }

      // Step F: student rosters — fetch once per unique section, not once per assignment.
      // Fetching per assignment causes duplication when a teacher has multiple subjects
      // in the same section (e.g. Math 8A + Science 8A both yield the same 8A roster).
      let students: Student[] = [];
      const fetchedSections = new Set<string>();
      for (const a of assignments) {
        const sectionKey = `${a.classId}|${a.sectionId}`;
        if (fetchedSections.has(sectionKey)) continue;
        fetchedSections.add(sectionKey);
        console.log("[Load] START listStudentsForSection", { collection: "students", schoolId, classId: a.classId, sectionId: a.sectionId, uid, query: `WHERE schoolId==${schoolId} AND classId==${a.classId} AND sectionId==${a.sectionId}` });
        try {
          const roster = await listStudentsForSection(schoolId, a.classId, a.sectionId);
          console.log("[Load] SUCCESS listStudentsForSection", { classId: a.classId, sectionId: a.sectionId, returned: roster.length });
          students = students.concat(roster);
        } catch (e) {
          const err = e as { code?: string; message?: string };
          console.error("[Load] FAILURE listStudentsForSection", { code: err.code, message: err.message, uid, schoolId, classId: a.classId, sectionId: a.sectionId, collection: "students", query: `WHERE schoolId==${schoolId} AND classId==${a.classId} AND sectionId==${a.sectionId}` });
        }
      }

      console.log("[Load] dashboard load complete", { assignments: assignments.length, classes: classes.length, sections: sections.length, subjects: subjects.length, students: students.length });
      setData({ assignments, classes, sections, subjects, students });
      setLoading(false);
    })();
  }, [profile]);

  if (loading) return <LoadingPage />;
  return (
    <>
      <PageHeader
        eyebrow="Teacher workspace"
        title={`Welcome, ${profile?.name ?? "Teacher"}`}
        description="Your assigned classes and student rosters."
      />
      <Card className="mt-6 border-cyan-400/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-cyan-300">GapSens AI</p>
            <p className="mt-1 text-white">Ask about your students, gaps, risk, and next steps.</p>
          </div>
          <div className="flex flex-wrap gap-2"><Link to="/teacher/learning-control-center" className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Open Control Center</Link><Link to="/teacher/ai" className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300">Open AI Copilot</Link></div>
        </div>
      </Card>
      {!isFirebaseConfigured && (
        <ErrorState>
          Firebase is not configured. Add environment values to load
          assignments.
        </ErrorState>
      )}
      {profile && profile.profileStatus !== "ACTIVE" && (
        <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-300">
          Your account status is <strong>{profile.profileStatus}</strong>. An administrator must set your account to Active before you can access assignments and class data.
        </div>
      )}
      {error && <ErrorState>{error}</ErrorState>}
      {!error && data.assignments.length === 0 && profile?.profileStatus === "ACTIVE" ? (
        <div className="mt-8">
          <EmptyState title="No classes assigned.">
            Assignments created by an administrator will appear here.
          </EmptyState>
        </div>
      ) : !error && data.assignments.length === 0 ? null : (
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          {data.assignments.map((assignment) => {
            const classItem = data.classes.find(
              (item) => item.classId === assignment.classId,
            );
            const section = data.sections.find(
              (item) => item.sectionId === assignment.sectionId,
            );
            const subject = data.subjects.find(
              (item) => item.subjectId === assignment.subjectId,
            );
            const roster = data.students.filter(
              (item) =>
                item.classId === assignment.classId &&
                item.sectionId === assignment.sectionId,
            );
            return (
              <Card key={assignment.assignmentId}>
                <p className="text-lg font-semibold text-white">
                  {classItem?.className ?? assignment.classId} -{" "}
                  {section?.sectionName ?? assignment.sectionId}
                </p>
                <p className="mt-1 text-sm text-cyan-300">
                  {subject?.subjectName ?? assignment.subjectId}
                </p>
                <p className="mt-4 text-sm text-slate-400">
                  {roster.length} students
                </p>
                <div className="mt-4 space-y-2">
                  {roster.map((student) => (
                    <div
                      key={student.studentId}
                      className="rounded border border-slate-800 px-3 py-2 text-sm text-slate-300"
                    >
                      <span className="font-semibold text-white">
                        {student.registrationNumber}
                      </span>{" "}
                      {student.name}
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
