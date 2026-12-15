"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { authErrorMessage } from "@/lib/auth-errors";
import { isMissingAuthSession } from "@/lib/supabase/auth-errors";
import { createClient } from "@/lib/supabase/client";
import { AuthContext, type AuthContextValue, type AuthUser } from "@/components/auth-context";

function toAuthUser(user: SupabaseUser): AuthUser {
  return {
    id: user.id,
    email: user.email ?? "",
    displayName: String(user.user_metadata.display_name ?? ""),
    createdAt: user.created_at,
  };
}

async function profilePhotoUrl(
  supabase: ReturnType<typeof createClient>,
  path: string | null,
) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path) || path.startsWith("/")) return path;
  const { data, error } = await supabase.storage.from("profile-media").createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [state, setState] = useState<Omit<AuthContextValue, "refreshProfile" | "signOut">>({
    user: null,
    profile: null,
    isAdmin: null,
    loading: true,
    authError: "",
    roleError: "",
    profileError: "",
  });
  const activeUserId = useRef<string | null>(null);
  const requestId = useRef(0);

  const loadProfile = useCallback(async (userId: string, fallbackName: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("display_name,photo_url")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    return {
      displayName: data?.display_name || fallbackName,
      photoUrl: await profilePhotoUrl(supabase, data?.photo_url ?? null),
    };
  }, [supabase]);

  const applyUser = useCallback(async (user: SupabaseUser | null, authError = "") => {
    const currentRequest = ++requestId.current;
    activeUserId.current = user?.id ?? null;
    if (!user) {
      setState({
        user: null,
        profile: null,
        isAdmin: false,
        loading: false,
        authError,
        roleError: "",
        profileError: "",
      });
      return;
    }

    const view = toAuthUser(user);
    setState((current) => ({
      ...current,
      user: view,
      profile: current.user?.id === user.id ? current.profile : null,
      isAdmin: current.user?.id === user.id ? current.isAdmin : null,
      loading: false,
      authError,
      roleError: "",
      profileError: "",
    }));

    const [roleResult, profileResult] = await Promise.all([
      supabase.rpc("is_admin"),
      loadProfile(user.id, view.displayName)
        .then((profile) => ({ profile, error: null as Error | null }))
        .catch((error: unknown) => ({
          profile: null,
          error: error instanceof Error ? error : new Error("No se pudo cargar el perfil."),
        })),
    ]);
    if (currentRequest !== requestId.current) return;

    const roleError = roleResult.error
      ? authErrorMessage(roleResult.error, "No se pudo comprobar el permiso de administración.")
      : typeof roleResult.data !== "boolean"
        ? "Supabase devolvió un permiso de administración no válido."
        : "";
    if (roleResult.error) console.error("No se pudo comprobar el permiso de administración.", roleResult.error.message);
    if (profileResult.error) {
      console.error("No se pudo cargar el perfil de cabecera.", profileResult.error.message);
      setState((current) => current.user?.id === user.id
        ? { ...current, isAdmin: roleError ? null : roleResult.data, roleError, profileError: authErrorMessage(profileResult.error, "No se pudo cargar tu perfil.") }
        : current);
      return;
    }
    setState((current) => current.user?.id === user.id
      ? {
          ...current,
          isAdmin: roleError ? null : roleResult.data,
          roleError,
          profile: profileResult.profile,
          profileError: "",
        }
      : current);
  }, [loadProfile, supabase]);

  const refreshProfile = useCallback(async () => {
    const userId = activeUserId.current;
    if (!userId) return;
    const currentRequest = requestId.current;
    const fallbackName = state.user?.displayName ?? "";
    try {
      const profile = await loadProfile(userId, fallbackName);
      if (currentRequest === requestId.current && activeUserId.current === userId) {
        setState((current) => current.user?.id === userId
          ? { ...current, profile, profileError: "" }
          : current);
      }
    } catch (error) {
      const message = authErrorMessage(error, "No se pudo actualizar la información de cabecera.");
      console.error("No se pudo actualizar la información de cabecera.", error instanceof Error ? error.message : message);
      setState((current) => current.user?.id === userId ? { ...current, profileError: message } : current);
    }
  }, [loadProfile, state.user?.displayName]);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, [supabase]);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;
      authEventReceived = true;
      window.setTimeout(() => {
        if (active) void applyUser(session?.user ?? null);
      }, 0);
    });

    const bootstrap = async () => {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!active || authEventReceived) return;
      if (!error) {
        await applyUser(user);
        return;
      }
      if (isMissingAuthSession(error)) {
        await applyUser(null);
        return;
      }
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (!active || authEventReceived) return;
      if (session?.user && !sessionError) {
        await applyUser(session.user, authErrorMessage(error, "No se pudo validar la sesión con el servidor."));
        return;
      }
      setState((current) => ({
        ...current,
        loading: false,
        authError: authErrorMessage(sessionError ?? error, "No se pudo comprobar la sesión."),
      }));
    };

    void bootstrap();
    return () => {
      active = false;
      subscription.unsubscribe();
      requestId.current += 1;
    };
  }, [applyUser, supabase]);

  const value = useMemo(() => ({ ...state, refreshProfile, signOut }), [refreshProfile, signOut, state]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
