import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import {
  getSchool,
  getStudentClass,
  getStudentSection,
  getStudentSubject,
  getTeacher,
  listStudentByUid,
  listStudentSubjects,
} from "../../services/firestore/organizationService";
import {
  getAssessment,
  listResultsForStudent,
} from "../../services/firestore/academicService";
import {
  listAcademicAssignmentsForStudent,
  listMaterialsForStudent,
} from "../../services/firestore/academicService";
import type {
  ClassEntity,
  School,
  Section,
  Student,
  Subject,
  Teacher,
} from "../../types";
import type {
  AcademicAssignment,
  Assessment,
  AssessmentResult,
  LearningMaterial,
} from "../../types";

export function StudentDashboard() {
  const { profile } = useAuth();
  const [student, setStudent] = useState<Student | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classItem, setClassItem] = useState<ClassEntity | null>(null);
  const [section, setSection] = useState<Section | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");
  const [results, setResults] = useState<
    Array<{ result: AssessmentResult; assessment: Assessment | null }>
  >([]);
  const [academicAssignments, setAcademicAssignments] = useState<
    AcademicAssignment[]
  >([]);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listStudentByUid(profile.schoolId, profile.uid)
      .then(async (students) => {
        const current = students.find((item) => item.uid === profile.uid);
        if (!current) {
          setStudent(null);
          return;
        }
        const [schoolData, classData, sectionData, links] = await Promise.all([
          getSchool(profile.schoolId),
          getStudentClass(profile.schoolId, current.classId),
          getStudentSection(profile.schoolId, current.sectionId),
          listStudentSubjects(current.studentId, profile.schoolId, profile.uid),
        ]);
        const subjectData = await Promise.all(
          [...new Set(links.map((link) => link.subjectId))].map((subjectId) =>
            getStudentSubject(profile.schoolId, subjectId),
          ),
        );
        setStudent(current);
        setSchool(schoolData);
        setClassItem(classData);
        setSection(sectionData);
        setSubjects(
          subjectData.filter((subject): subject is Subject => Boolean(subject)),
        );
        const teacherIds = [
          ...new Set(
            links
              .map((link) => link.teacherId)
              .filter((teacherId): teacherId is string => Boolean(teacherId)),
          ),
        ];
        setTeachers(
          (
            await Promise.all(
              teacherIds.map((teacherId) =>
                getTeacher(profile.schoolId, teacherId),
              ),
            )
          ).filter((teacher): teacher is Teacher => Boolean(teacher)),
        );
        const subjectIds = [...new Set(links.map((link) => link.subjectId))];
        const resources = await Promise.all(
          subjectIds.map(async (subjectId) =>
            Promise.all([
              listAcademicAssignmentsForStudent(
                profile.schoolId,
                current.classId,
                current.sectionId,
                subjectId,
              ),
              listMaterialsForStudent(
                profile.schoolId,
                current.classId,
                current.sectionId,
                subjectId,
              ),
            ]),
          ),
        );
        setAcademicAssignments(
          resources.flatMap(([assignments]) => assignments),
        );
        setMaterials(
          resources.flatMap(([, subjectMaterials]) => subjectMaterials),
        );
      })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "Student profile could not be loaded.",
        ),
      )
      .finally(() => setLoading(false));
  }, [profile]);

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listResultsForStudent(profile.schoolId, profile.uid)
      .then(async (studentResults) => {
        const assessments = await Promise.all(
          studentResults.map((result) => getAssessment(result.assessmentId)),
        );
        setResults(
          studentResults.map((result, index) => ({
            result,
            assessment: assessments[index],
          })),
        );
      })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "Academic results could not be loaded.",
        ),
      );
  }, [profile]);

  if (loading) return <LoadingPage />;
  return (
    <>
      <PageHeader
        eyebrow="Student workspace"
        title={student?.name ?? "Student profile"}
        description="Your permanent identity and academic structure."
      />
      <Card className="mt-6 border-cyan-400/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-cyan-300">GapSens Learning Assistant</p>
            <p className="mt-1 text-white">Ask about your learning, gaps, and next steps.</p>
          </div>
          <Link to="/student/ai" className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Open Learning Assistant</Link>
        </div>
      </Card>
      <Card className="mt-4 border-cyan-400/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-cyan-300">Personalized learning</p>
            <p className="mt-1 text-white">Follow your next learning step from gap to reassessment.</p>
          </div>
          <Link to="/student/learning-path" className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Open My Learning Path</Link>
        </div>
      </Card>
      {!isFirebaseConfigured && (
        <ErrorState>
          Firebase is not configured. Add environment values to load your
          profile.
        </ErrorState>
      )}
      {error && <ErrorState>{error}</ErrorState>}
      {!student && isFirebaseConfigured ? (
        <div className="mt-8">
          <EmptyState title="Student profile not found.">
            Ask an administrator to connect your account to a student record.
          </EmptyState>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Card>
            <p className="text-sm text-slate-400">Permanent Student ID</p>
            <p className="mt-2 text-xl font-semibold text-white">
              {student?.studentId ?? "Not assigned"}
            </p>
            <p className="mt-4 text-sm text-slate-400">Registration number</p>
            <p className="mt-1 text-white">
              {student?.registrationNumber ?? "Not assigned"}
            </p>
          </Card>
          <Card>
            <p className="text-sm text-slate-400">School</p>
            <p className="mt-2 text-xl font-semibold text-white">
              {school?.schoolName ?? "Not assigned"}
            </p>
            <p className="mt-4 text-sm text-slate-400">Class / Section</p>
            <p className="mt-1 text-white">
              {classItem?.className ?? "-"} / {section?.sectionName ?? "-"}
            </p>
          </Card>
          <Card className="sm:col-span-2">
            <h2 className="text-lg font-semibold text-white">
              Assigned subjects
            </h2>
            {subjects.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="No subjects assigned." />
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {subjects.map((subject) => (
                  <div
                    key={subject.subjectId}
                    className="rounded-lg border border-slate-800 p-3 text-sm text-slate-300"
                  >
                    {subject.subjectName}{" "}
                    <span className="text-slate-500">
                      ({subject.subjectCode})
                    </span>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-6 text-sm text-slate-500">
              Assigned teacher records available: {teachers.length}.
              Assignments, quizzes, attendance, performance, learning gaps, and
              recommendations are reserved for later phases.
            </p>
          </Card>
          <Card className="sm:col-span-2">
            <h2 className="text-lg font-semibold text-white">
              Academic performance
            </h2>
            {results.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="No assessment results yet." />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="pb-2">Assessment</th>
                      <th className="pb-2">Date</th>
                      <th className="pb-2">Type</th>
                      <th className="pb-2">Percentage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results
                      .sort((left, right) =>
                        (right.assessment?.assessmentDate ?? "").localeCompare(
                          left.assessment?.assessmentDate ?? "",
                        ),
                      )
                      .map(({ result, assessment }) => (
                        <tr
                          key={result.resultId}
                          className="border-t border-slate-800"
                        >
                          <td className="py-3 text-white">
                            {assessment?.title ?? result.assessmentId}
                          </td>
                          <td className="py-3 text-slate-300">
                            {assessment?.assessmentDate ?? "-"}
                          </td>
                          <td className="py-3 text-slate-300">
                            {assessment?.assessmentType ?? "-"}
                          </td>
                          <td className="py-3 text-cyan-300">
                            {result.percentage}%
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card className="sm:col-span-2">
            <h2 className="text-lg font-semibold text-white">
              Assignments and learning materials
            </h2>
            {academicAssignments.length === 0 && materials.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="No academic resources yet." />
              </div>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {academicAssignments.map((assignment) => (
                  <div
                    key={assignment.assignmentId}
                    className="rounded-lg border border-slate-800 p-3 text-sm"
                  >
                    <p className="font-semibold text-white">
                      {assignment.title}
                    </p>
                    <p className="mt-1 text-slate-400">
                      Due {assignment.dueDate} · {assignment.status}
                    </p>
                  </div>
                ))}
                {materials.map((material) => (
                  <div
                    key={material.materialId}
                    className="rounded-lg border border-slate-800 p-3 text-sm"
                  >
                    <p className="font-semibold text-white">{material.title}</p>
                    <p className="mt-1 text-slate-400">{material.fileType}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
