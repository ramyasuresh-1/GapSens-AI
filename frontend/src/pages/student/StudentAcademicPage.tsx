import { useEffect, useState } from "react";

import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import {
  listAssessmentsForStudentOfflineAware,
  listResultsForStudentOfflineAware,
} from "../../services/firestore/academicService";
import { summarizeResults } from "../../services/firestore/academicAnalytics";
import { listMaterialsForStudentLibrary } from "../../services/firestore/materialService";
import { StudentAnswerAnalysis } from "../../components/academic/StudentAnswerAnalysis";
import {
  getSchool,
  getStudentClass,
  getStudentSection,
  getStudentSubject,
  getTeacher,
  listStudentByUid,
  listStudentSubjects,
} from "../../services/firestore/organizationService";
import type {
  Assessment,
  AssessmentResult,
  ClassEntity,
  School,
  Section,
  Student,
  StudentSubject,
  Subject,
  Teacher,
  LearningMaterial,
} from "../../types";

type ProgressRow = {
  subject: Subject;
  teacher?: Teacher;
  links: StudentSubject[];
  results: Array<{ result: AssessmentResult; assessment: Assessment | null }>;
};

export function StudentAcademicPage() {
  const { profile } = useAuth();
  const [student, setStudent] = useState<Student | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [classItem, setClassItem] = useState<ClassEntity | null>(null);
  const [section, setSection] = useState<Section | null>(null);
  const [rows, setRows] = useState<ProgressRow[]>([]);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listStudentByUid(profile.schoolId, profile.uid)
      .then(async (students) => {
        const current = students.find((item) => item.uid === profile.uid);
        if (!current) return;
        const [schoolData, classData, sectionData, links, results] =
          await Promise.all([
            getSchool(profile.schoolId),
            getStudentClass(profile.schoolId, current.classId),
            getStudentSection(profile.schoolId, current.sectionId),
            listStudentSubjects(
              current.studentId,
              profile.schoolId,
              profile.uid,
            ),
            listResultsForStudentOfflineAware(profile.schoolId, profile.uid),
          ]);
        const assessmentsById = new Map((await listAssessmentsForStudentOfflineAware(profile.schoolId, profile.uid)).map((assessment) => [assessment.assessmentId, assessment]));
        const assessments = results.map((result) => assessmentsById.get(result.assessmentId) ?? null);
        const subjectIds = [...new Set(links.map((link) => link.subjectId))];
        const subjects = (
          await Promise.all(
            subjectIds.map((subjectId) =>
              getStudentSubject(profile.schoolId, subjectId),
            ),
          )
        ).filter((subject): subject is Subject => Boolean(subject));
        const teacherIds = [
          ...new Set(
            links
              .map((link) => link.teacherId)
              .filter((teacherId): teacherId is string => Boolean(teacherId)),
          ),
        ];
        const teachers = (
          await Promise.all(
            teacherIds.map((teacherId) =>
              getTeacher(profile.schoolId, teacherId),
            ),
          )
        ).filter((teacher): teacher is Teacher => Boolean(teacher));
        const materialSets = await Promise.all(
          [...new Set(links.map((link) => link.subjectId))].map((subjectId) =>
            listMaterialsForStudentLibrary(profile.schoolId, current.classId, current.sectionId, subjectId),
          ),
        );
        setStudent(current);
        setSchool(schoolData);
        setClassItem(classData);
        setSection(sectionData);
        setRows(
          subjects.map((subject) => ({
            subject,
            links: links.filter((link) => link.subjectId === subject.subjectId),
            teacher: teachers.find(
              (teacher) =>
                links.find((link) => link.subjectId === subject.subjectId)
                  ?.teacherId === teacher.teacherId,
            ),
            results: results
              .map((result, index) => ({
                result,
                assessment: assessments[index],
              }))
              .filter(
                ({ assessment }) => assessment?.subjectId === subject.subjectId,
              ),
          })),
        );
        setMaterials(materialSets.flat());
      })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "Academic progress could not be loaded.",
        ),
      )
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const allResults = rows.flatMap((row) => row.results.map(({ result }) => result));
  const summary = summarizeResults(allResults);
  return (
    <>
      <PageHeader
        eyebrow="Student workspace"
        title="Academic progress"
        description="Review your assigned subjects, assessments, and marks."
      />
      {!isFirebaseConfigured && (
        <ErrorState>Firebase is not configured.</ErrorState>
      )}
      {error && <ErrorState>{error}</ErrorState>}
      {!student && isFirebaseConfigured ? (
        <div className="mt-8">
          <EmptyState title="Student profile not found." />
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <Card>
              <p className="text-sm text-slate-400">Student</p>
              <p className="mt-2 text-xl font-semibold text-white">
                {student?.name}
              </p>
              <p className="mt-4 text-sm text-slate-400">
                Permanent student ID
              </p>
              <p className="mt-1 text-white">{student?.studentId}</p>
              <p className="mt-4 text-sm text-slate-400">Registration number</p>
              <p className="mt-1 text-white">
                {student?.registrationNumber || "Not assigned"}
              </p>
            </Card>
            <Card>
              <p className="text-sm text-slate-400">School</p>
              <p className="mt-2 text-xl font-semibold text-white">
                {school?.schoolName ?? "-"}
              </p>
              <p className="mt-4 text-sm text-slate-400">Class / Section</p>
              <p className="mt-1 text-white">
                {classItem?.className ?? "-"} / {section?.sectionName ?? "-"}
              </p>
            </Card>
          </div>
          <Card className="mt-6">
            <h2 className="text-lg font-semibold text-white">Results summary</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-4">
              <div><p className="text-sm text-slate-400">Assessments</p><p className="mt-1 text-2xl text-white">{summary.totalAssessments}</p></div>
              <div><p className="text-sm text-slate-400">Marks obtained</p><p className="mt-1 text-2xl text-white">{summary.totalMarks}</p></div>
              <div><p className="text-sm text-slate-400">Maximum marks</p><p className="mt-1 text-2xl text-white">{summary.totalMaximumMarks}</p></div>
              <div><p className="text-sm text-slate-400">Overall percentage</p><p className="mt-1 text-2xl text-cyan-300">{summary.overallPercentage}%</p></div>
            </div>
          </Card>
          <div className="mt-6 space-y-4">
            {rows.length === 0 ? (
              <EmptyState title="No subjects assigned." />
            ) : (
              rows.map((row) => (
                <Card key={row.subject.subjectId}>
                  <div className="flex flex-wrap justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-white">
                        {row.subject.subjectName}
                      </h2>
                      <p className="text-sm text-slate-400">
                        {row.subject.subjectCode} ·{" "}
                        {row.teacher?.name ?? "Teacher not assigned"}
                      </p>
                    </div>
                    <span className="text-sm text-cyan-300">
                      {row.results.length ? "In progress" : "No results yet"}
                    </span>
                  </div>
                  {row.results.length === 0 ? (
                    <div className="mt-4">
                      <EmptyState title="No assessment marks recorded." />
                    </div>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="text-slate-500">
                          <tr>
                            <th className="pb-2">Assessment</th>
                            <th className="pb-2">Academic year</th>
                            <th className="pb-2">Marks</th>
                            <th className="pb-2">Percentage</th>
                            <th className="pb-2">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {row.results.map(({ result, assessment }) => (
                            <tr
                              key={result.resultId}
                              className="border-t border-slate-800"
                            >
                              <td className="py-3 text-white">
                                {assessment?.title ?? result.assessmentId}
                              </td>
                              <td className="py-3">
                                {assessment?.academicYear ?? "-"}
                              </td>
                              <td className="py-3">
                                {result.marksObtained} / {result.maxMarks}
                              </td>
                              <td className="py-3 text-cyan-300">
                                {result.percentage}%
                              </td>
                              <td className="py-3">
                                Recorded
                                {result.remarks ? ` · ${result.remarks}` : ""}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              ))
            )}
          </div>
          {rows.flatMap((row) => row.results.map(({ result, assessment }) => assessment ? (
            <StudentAnswerAnalysis key={result.resultId} assessment={assessment} result={result} materials={materials} />
          ) : null))}
        </>
      )}
    </>
  );
}
