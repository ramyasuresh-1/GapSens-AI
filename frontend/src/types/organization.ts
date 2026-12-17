export type EntityStatus = "ACTIVE" | "INACTIVE";
export type ProfileStatus = "ACTIVE" | "INACTIVE" | "PENDING";

export interface AuditFields {
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface School extends AuditFields {
  schoolId: string;
  schoolName: string;
  organizationName: string;
  address: string;
  city: string;
  state: string;
  country: string;
  academicYear: string;
  status: EntityStatus;
}

export interface UserProfile extends AuditFields {
  uid: string;
  role: import("./auth").UserRole;
  name: string;
  email: string;
  phone?: string;
  schoolId: string;
  profileStatus: ProfileStatus;
}

export interface Admin extends AuditFields {
  adminId: string;
  uid: string;
  schoolId: string;
  name: string;
  email: string;
  role: "ADMIN";
}

export interface Teacher extends AuditFields {
  teacherId: string;
  uid: string;
  schoolId: string;
  name: string;
  email: string;
  employeeId: string;
  role: "TEACHER";
  status: EntityStatus;
}

export interface ClassEntity extends AuditFields {
  classId: string;
  schoolId: string;
  className: string;
  academicYear: string;
  status: EntityStatus;
}

export interface Section extends AuditFields {
  sectionId: string;
  schoolId: string;
  classId: string;
  sectionName: string;
  academicYear: string;
  status: EntityStatus;
}

export interface Subject extends AuditFields {
  subjectId: string;
  schoolId: string;
  subjectName: string;
  subjectCode: string;
  classId: string;
  status: EntityStatus;
}

export interface Student extends AuditFields {
  studentId: string;
  uid?: string;
  schoolId: string;
  name: string;
  registrationNumber: string;
  classId: string;
  sectionId: string;
  dateOfBirth?: string;
  gender?: string;
  status: EntityStatus;
}

export interface TeacherAssignment extends AuditFields {
  assignmentId: string;
  teacherId: string;
  schoolId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  academicYear: string;
  status: EntityStatus;
}

export interface StudentSubject extends AuditFields {
  studentSubjectId: string;
  studentId: string;
  studentUid: string;
  schoolId: string;
  subjectId: string;
  classId: string;
  sectionId: string;
  teacherId?: string;
  status: EntityStatus;
}
