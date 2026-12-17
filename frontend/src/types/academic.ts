import type { AuditFields, EntityStatus } from "./organization";

export type AssessmentType = "TEST" | "QUIZ" | "ASSIGNMENT";
export type AcademicAssignmentStatus = "DRAFT" | "PUBLISHED" | "CLOSED";
export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE";
export type AnnouncementType = "SCHOOL" | "CLASS" | "SECTION";
export type AnnouncementStatus = "DRAFT" | "PUBLISHED" | "EXPIRED";
export type AnnouncementPriority = "NORMAL" | "IMPORTANT" | "URGENT";

export interface AssessmentQuestion {
  questionId: string;
  questionNumber: string;
  conceptId: string;
  conceptName: string;
  maxMarks: number;
  questionText?: string;
  expectedAnswer?: string;
}

export type QuestionCorrectness = "CORRECT" | "WRONG" | "UNVERIFIED";
export type ConceptMappingStatus = "MAPPED" | "UNMAPPED";

export interface AssessmentQuestionResult {
  questionNumber: string;
  questionText?: string;
  extractedAnswer?: string;
  expectedAnswer?: string;
  isCorrect?: boolean | null;
  correctness?: QuestionCorrectness;
  evidenceSource?: string;
  confidence?: number | null;
  conceptId: string | null;
  conceptName: string | null;
  conceptMappingStatus?: ConceptMappingStatus;
  evidence?: string;
  misconception?: string;
  marksObtained?: number | null;
  maxMarks?: number | null;
}

export interface Announcement extends AuditFields {
  announcementId: string;
  schoolId: string;
  title: string;
  message: string;
  type: AnnouncementType;
  status: AnnouncementStatus;
  priority: AnnouncementPriority;
  classId?: string;
  sectionId?: string;
  createdByUid: string;
  createdByRole: import("./auth").UserRole;
  publishedAt?: string;
  publishAt?: string;
  expiresAt?: string;
}

export interface Attendance extends AuditFields {
  attendanceId: string;
  schoolId: string;
  classId: string;
  sectionId: string;
  teacherUid: string;
  studentUid: string;
  date: string;
  status: AttendanceStatus;
  remarks?: string;
}

export interface Assessment extends AuditFields {
  assessmentId: string;
  schoolId: string;
  teacherId: string;
  teacherUid: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  title: string;
  conceptId?: string;
  conceptName?: string;
  assessmentType: AssessmentType;
  description?: string;
  assessmentDate: string;
  maxMarks: number;
  academicYear: string;
  studentUids: string[];
  questions?: AssessmentQuestion[];
}

export interface AssessmentResult extends AuditFields {
  resultId: string;
  assessmentId: string;
  studentId: string;
  studentUid: string;
  schoolId: string;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  conceptScores?: Record<string, { conceptId: string; conceptName: string; marksObtained: number; maxMarks: number; percentage: number; correctQuestions: number; totalQuestions: number }>;
  questionResults?: AssessmentQuestionResult[];
  remarks?: string;
  gradedAt: string;
  updatedAt: string;
}

export interface AcademicAssignment extends AuditFields {
  assignmentId: string;
  schoolId: string;
  teacherId: string;
  teacherUid: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  title: string;
  description?: string;
  assignedDate: string;
  dueDate: string;
  status: AcademicAssignmentStatus;
}

export interface Quiz extends AuditFields {
  quizId: string;
  schoolId: string;
  teacherId: string;
  teacherUid: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  title: string;
  quizDate: string;
}

export interface LearningMaterial extends AuditFields {
  materialId: string;
  schoolId: string;
  teacherId: string;
  teacherUid: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  title: string;
  description?: string;
  conceptId?: string;
  conceptName?: string;
  prerequisiteConceptId?: string;
  difficulty?: "FOUNDATION" | "CORE" | "ADVANCED";
  materialType?: "PDF" | "WORKSHEET" | "NOTES" | "VIDEO" | "LINK" | "PRACTICE_SET" | "QUIZ" | "STUDY_GUIDE";
  tags?: string[];
  learningObjective?: string;
  estimatedMinutes?: number;
  visibility?: "CLASS" | "SECTION";
  resourceUrl?: string;
  fileName?: string;
  fileSize?: number;
  storagePath?: string;
  uploadedAt?: string;
  uploadedBy?: string;
  fileType: string;
  fileUrl: string;
  status: EntityStatus;
}

export type MaterialAssignmentStatus = "ASSIGNED" | "STARTED" | "COMPLETED";

export interface MaterialAssignment extends AuditFields {
  materialAssignmentId: string;
  materialId: string;
  schoolId: string;
  studentUid: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  assignedBy: string;
  assignedAt: string;
  status: MaterialAssignmentStatus;
  startedAt?: string;
  completedAt?: string;
}
