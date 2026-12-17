import type { UserRole } from "../types";

export const roleHome = (role: UserRole): string => `/${role.toLowerCase()}/dashboard`;
