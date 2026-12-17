import type { Assessment, AssessmentResult, Attendance, LearningMaterial, MaterialAssignment } from "../../types";
import { getAttendanceBySchool } from "../firestore/attendanceService";
import { listAssessmentsForSchool, listResultsForSchool } from "../firestore/academicService";
import { listClasses, listSections, listStudents, listSubjects } from "../firestore/organizationService";
import { listEntities, where } from "../firestore/firestoreRepository";
import { analyzeLearningGaps, type LearningDataPoint } from "./learningGapEngine";
import { prerequisiteModel } from "./aiLearningService";
import type { InterventionRecord } from "./interventionTracking";

export type AdminSchoolSnapshot = { assessments: Assessment[]; results: AssessmentResult[]; attendance: Attendance[]; gaps: ReturnType<typeof analyzeLearningGaps>; interventions: InterventionRecord[]; materials: LearningMaterial[]; materialAssignments: MaterialAssignment[]; classes: Awaited<ReturnType<typeof listClasses>>; sections: Awaited<ReturnType<typeof listSections>>; subjects: Awaited<ReturnType<typeof listSubjects>>; students: Awaited<ReturnType<typeof listStudents>> };

export async function loadAdminSchoolSnapshot(schoolId: string, startDate = "", endDate = ""): Promise<AdminSchoolSnapshot> {
  const [assessments, results, attendance, interventions, materials, materialAssignments, classes, sections, subjects, students] = await Promise.all([
    listAssessmentsForSchool(schoolId),
    listResultsForSchool(schoolId),
    getAttendanceBySchool(schoolId, startDate || "0000-01-01", endDate || "9999-12-31"),
    listEntities<InterventionRecord>("interventions", [where("schoolId", "==", schoolId)]),
    listEntities<LearningMaterial>("learningMaterials", [where("schoolId", "==", schoolId)]),
    listEntities<MaterialAssignment>("materialAssignments", [where("schoolId", "==", schoolId)]),
    listClasses(schoolId), listSections(schoolId), listSubjects(schoolId), listStudents(schoolId),
  ]);
  const assessmentById = new Map(assessments.map((assessment) => [assessment.assessmentId, assessment]));
  const attendanceByStudent = new Map<string, Attendance[]>();
  for (const item of attendance) attendanceByStudent.set(item.studentUid, [...(attendanceByStudent.get(item.studentUid) ?? []), item]);
  const points: LearningDataPoint[] = results.flatMap((result) => { const assessment = assessmentById.get(result.assessmentId); return assessment ? [{ assessment, result, attendance: attendanceByStudent.get(result.studentUid) ?? [] }] : []; });
  return { assessments, results, attendance, gaps: analyzeLearningGaps(points, prerequisiteModel), interventions, materials, materialAssignments, classes, sections, subjects, students };
}