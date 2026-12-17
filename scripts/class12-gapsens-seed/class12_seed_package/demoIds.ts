/** Class 12 demo IDs. */

export const DEMO_SCHOOL_ID = "demo-school-gapsens";
export const DEMO_ACADEMIC_YEAR = "2026";
export const DEMO_ADMIN_UID = "demo-admin-uid";
export const DEMO_TEACHER1_UID = "demo-teacher1-uid";
export const DEMO_TEACHER2_UID = "demo-teacher2-uid";
export const DEMO_TEACHER1_ID = DEMO_TEACHER1_UID;
export const DEMO_TEACHER2_ID = DEMO_TEACHER2_UID;

export const DEMO_STUDENT_UIDS: readonly string[] = Array.from({ length: 20 }, (_, i) => `demo-student12-${String(i + 1).padStart(2, "0")}-uid`);
export const DEMO_STUDENT_IDS: readonly string[] = DEMO_STUDENT_UIDS.map((uid) => uid.replace("-uid", "-id"));

export const DEMO_CLASS_12 = "demo-class-12";
export const DEMO_SECTION_12A = "demo-section-12a";
export const DEMO_SECTION_12B = "demo-section-12b";

export const DEMO_SUBJ_ML = "demo-subj-ml";
export const DEMO_SUBJ_NLP = "demo-subj-nlp";

export const CONCEPT_ML_FOUNDATIONS = "ml-foundations";
export const CONCEPT_ML_DATA_PREPROCESSING = "ml-data-preprocessing";
export const CONCEPT_ML_MODEL_EVALUATION = "ml-model-evaluation";
export const CONCEPT_ML_SVM = "ml-svm";
export const CONCEPT_NLP_TEXT_PREPROCESSING = "nlp-text-preprocessing";
export const CONCEPT_NLP_EMBEDDINGS = "nlp-embeddings";
export const CONCEPT_NLP_CLASSIFICATION = "nlp-classification";

const enc = encodeURIComponent;
export const assignmentId = (teacherId: string, classId: string, sectionId: string, subjectId: string, academicYear: string): string => [teacherId, classId, sectionId, subjectId, academicYear].map(enc).join("_");
export const isDemoId = (id: string): boolean => id.startsWith("demo-");

export const LEGACY_DEMO_UIDS: readonly string[] = [
  "demo-student-1-uid","demo-student-2-uid","demo-student-3-uid","demo-student-4-uid","demo-student-5-uid",
  "demo-student-6-uid","demo-student-7-uid","demo-student-8-uid","demo-student-9-uid","demo-student-10-uid",
];
export const ALL_DEMO_UIDS: readonly string[] = [DEMO_ADMIN_UID, DEMO_TEACHER1_UID, DEMO_TEACHER2_UID, ...DEMO_STUDENT_UIDS, ...LEGACY_DEMO_UIDS];
