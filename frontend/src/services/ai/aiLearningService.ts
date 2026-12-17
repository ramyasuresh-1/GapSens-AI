import type { Assessment, AssessmentResult, Attendance } from "../../types";
import { getAttendanceByStudent, getAttendanceByTeacher } from "../firestore/attendanceService";
import { listAssessmentsForStudentOfflineAware, listAssessmentsForTeacher, listResultsForAssessment, listResultsForStudentOfflineAware } from "../firestore/academicService";
import { analyzeLearningGaps, type ConceptPrerequisite, type LearningDataPoint, type LearningGapRecord } from "./learningGapEngine";

export const prerequisiteModel: ConceptPrerequisite[] = [
  { id: "multiplication", subjectId: "math", name: "Multiplication", prerequisiteConceptIds: [] },
  { id: "division", subjectId: "math", name: "Division", prerequisiteConceptIds: ["multiplication"] },
  { id: "fractions", subjectId: "math", name: "Fractions", prerequisiteConceptIds: ["division"] },
  { id: "ml-data-preprocessing", subjectId: "demo-subj-ml", name: "Data Pre-processing", prerequisiteConceptIds: [] },
  { id: "ml-foundations", subjectId: "demo-subj-ml", name: "Supervised Learning Foundations", prerequisiteConceptIds: ["ml-data-preprocessing"] },
  { id: "ml-model-evaluation", subjectId: "demo-subj-ml", name: "Model Evaluation", prerequisiteConceptIds: ["ml-foundations"] },
  { id: "ml-svm", subjectId: "demo-subj-ml", name: "Support Vector Machines", prerequisiteConceptIds: ["ml-foundations"] },

];

const combine = (assessments: Assessment[], results: AssessmentResult[], attendance: Attendance[]): LearningDataPoint[] => {
  const assessmentById = new Map(assessments.map((assessment) => [assessment.assessmentId, assessment]));
  const attendanceByStudent = new Map<string, Attendance[]>();
  for (const item of attendance) attendanceByStudent.set(item.studentUid, [...(attendanceByStudent.get(item.studentUid) ?? []), item]);
  const attachedAttendance = new Set<string>();
  return results.flatMap((result) => {
    const assessment = assessmentById.get(result.assessmentId);
    if (!assessment) return [];
    const studentAttendance = attachedAttendance.has(result.studentUid) ? [] : attendanceByStudent.get(result.studentUid) ?? [];
    attachedAttendance.add(result.studentUid);
    if (result.questionResults?.length) {
      const scores = new Map<string, { marksObtained: number; maxMarks: number }>();
      for (const questionResult of result.questionResults) {
        if (!questionResult.conceptId || questionResult.conceptMappingStatus === "UNMAPPED" || questionResult.marksObtained === null || questionResult.marksObtained === undefined || questionResult.maxMarks === null || questionResult.maxMarks === undefined) continue;
        const current = scores.get(questionResult.conceptId) ?? { marksObtained: 0, maxMarks: 0 };
        scores.set(questionResult.conceptId, { marksObtained: current.marksObtained + questionResult.marksObtained, maxMarks: current.maxMarks + questionResult.maxMarks });
      }
      return [...scores.entries()].map(([conceptId, score]) => {
        const question = assessment.questions?.find((item) => item.conceptId === conceptId);
        const evidenceQuestion = result.questionResults?.find((item) => item.conceptId === conceptId);
        const percentage = score.maxMarks > 0 ? Number(((score.marksObtained / score.maxMarks) * 100).toFixed(2)) : 0;
        return { assessment: { ...assessment, conceptId, conceptName: question?.conceptName ?? evidenceQuestion?.conceptName ?? conceptId, maxMarks: score.maxMarks }, result: { ...result, marksObtained: score.marksObtained, maxMarks: score.maxMarks, percentage }, attendance: studentAttendance };
      });
    }
    if (assessment.questions?.length && result.conceptScores) {
      return assessment.questions.flatMap((question) => {
        const score = result.conceptScores?.[question.conceptId];
        if (!score) return [];
        return [{ assessment: { ...assessment, conceptId: question.conceptId, conceptName: question.conceptName, maxMarks: question.maxMarks }, result: { ...result, marksObtained: score.marksObtained, maxMarks: score.maxMarks, percentage: score.percentage }, attendance: studentAttendance }];
      });
    }
    return [{ assessment, result, attendance: studentAttendance }];
  });
};

export async function listLearningGapsForTeacher(schoolId: string, teacherUid: string): Promise<LearningGapRecord[]> {
  const assessments = await listAssessmentsForTeacher(schoolId, teacherUid);
  const resultSets = await Promise.all(assessments.map((assessment) => listResultsForAssessment(schoolId, assessment.assessmentId)));
  const results = resultSets.flat();
  // Attendance is optional context — if the query fails (e.g. scope mismatch on historical records)
  // we proceed without it rather than failing the entire gap analysis.
  const attendance = await getAttendanceByTeacher(schoolId, teacherUid).catch(() => []);
  return analyzeLearningGaps(combine(assessments, results, attendance), prerequisiteModel);
}

export async function listLearningGapsForStudent(schoolId: string, studentUid: string): Promise<LearningGapRecord[]> {
  const results = await listResultsForStudentOfflineAware(schoolId, studentUid);
  const assessmentsById = new Map((await listAssessmentsForStudentOfflineAware(schoolId, studentUid)).map((assessment) => [assessment.assessmentId, assessment]));
  const assessments = results.map((result) => assessmentsById.get(result.assessmentId)).filter((assessment): assessment is Assessment => Boolean(assessment));
  // Attendance is optional context — proceed without it if unavailable
  const attendance = await getAttendanceByStudent(schoolId, studentUid).catch(() => []);
  return analyzeLearningGaps(combine(assessments, results, attendance), prerequisiteModel);
}