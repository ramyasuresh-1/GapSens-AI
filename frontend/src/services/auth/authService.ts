import { onAuthStateChanged, signOut, type User } from "firebase/auth";

import { auth } from "../../config/firebase";
import type { AuthUser } from "../../types";

const toAuthUser = (user: User): AuthUser => ({ uid: user.uid, email: user.email, displayName: user.displayName });

export const getCurrentUser = (): AuthUser | null => (auth?.currentUser ? toAuthUser(auth.currentUser) : null);

export const subscribeToAuthState = (callback: (user: AuthUser | null) => void): (() => void) => {
  if (!auth) {
    callback(null);
    return () => undefined;
  }
  return onAuthStateChanged(auth, (user) => callback(user ? toAuthUser(user) : null));
};

export const signOutUser = async (): Promise<void> => {
  if (auth) await signOut(auth);
};
