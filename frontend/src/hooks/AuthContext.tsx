import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";

import { auth } from "../config/firebase";
import { getUserProfile } from "../services/firestore/organizationService";
import { getCurrentUser, signOutUser, subscribeToAuthState } from "../services/auth/authService";
import type { AuthUser, UserProfile } from "../types";

interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  profileError: string | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(getCurrentUser);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => subscribeToAuthState((nextUser) => {
    console.debug("[Auth] authenticated Firebase UID", { uid: nextUser?.uid ?? null });
    setUser(nextUser);
    setProfileError(null);
    if (!nextUser) {
      setProfile(null);
      setLoading(false);
      return;
    }
    void getUserProfile(nextUser.uid)
      .then((nextProfile) => {
        setProfile(nextProfile);
        if (nextProfile) console.debug("[Auth] profile loaded", { uid: nextProfile.uid, role: nextProfile.role });
        else setProfileError(`No Firestore profile found at users/${nextUser.uid}.`);
      })
      .catch((reason: unknown) => {
        setProfile(null);
        setProfileError(reason instanceof Error ? reason.message : "The Firestore user profile could not be loaded.");
      })
      .finally(() => setLoading(false));
  }), []);

  const value: AuthContextValue = {
    user,
    profile,
    profileError,
    loading,
    signIn: async (email, password) => {
      if (!auth) throw new Error("Firebase Authentication is not configured.");
      console.debug("[Auth] sign-in started", { email });
      try {
        const credential = await signInWithEmailAndPassword(auth, email, password);
        console.debug("[Auth] signInWithEmailAndPassword succeeded", { uid: credential.user.uid });
      } catch (reason) {
        const error = reason as { code?: string; message?: string };
        console.error("[Auth] signInWithEmailAndPassword failed", {
          code: error.code ?? "unknown",
          message: error.message ?? String(reason),
        });
        throw reason;
      }
    },
    signOut: signOutUser,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}

