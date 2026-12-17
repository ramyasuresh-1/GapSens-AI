import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import type { UserRole } from "../types";
import { LoadingPage } from "../components/feedback/LoadingPage";
import { useAuth } from "../hooks/AuthContext";

export function ProtectedRoute({ children, requiredRole }: { children: ReactNode; requiredRole?: UserRole }) {
  const { user, profile, loading } = useAuth();
  if (loading) {
    console.debug("[Auth] ProtectedRoute decision", { decision: "loading", requiredRole });
    return <LoadingPage />;
  }
  if (!user || !profile) {
    console.debug("[Auth] ProtectedRoute decision", { decision: "redirect-login", hasUser: Boolean(user), hasProfile: Boolean(profile), requiredRole });
    return <Navigate to="/login" replace />;
  }
  if (profile.profileStatus === "INACTIVE") return <Navigate to="/403" replace />;
  if (requiredRole && profile.role !== requiredRole) {
    console.debug("[Auth] ProtectedRoute decision", { decision: "redirect-forbidden", actualRole: profile.role, requiredRole });
    return <Navigate to="/403" replace />;
  }
  console.debug("[Auth] ProtectedRoute decision", { decision: "allow", uid: user.uid, role: profile.role, requiredRole });
  return children;
}
