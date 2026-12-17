export type UserRole = "ADMIN" | "TEACHER" | "STUDENT";

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface UserProfile {
  uid: string;
  role: UserRole;
  displayName?: string;
}
