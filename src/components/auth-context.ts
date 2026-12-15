"use client";

import { createContext, useContext } from "react";

export type AuthUser = {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
};

export type AuthProfile = {
  displayName: string;
  photoUrl: string;
};

export type AuthContextValue = {
  user: AuthUser | null;
  profile: AuthProfile | null;
  isAdmin: boolean | null;
  loading: boolean;
  authError: string;
  roleError: string;
  profileError: string;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth debe utilizarse dentro de AuthProvider.");
  return value;
}
