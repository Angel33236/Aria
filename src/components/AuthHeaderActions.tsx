"use client";

import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/components/auth-context";

function initials(value: string) {
  return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase("es") ?? "").join("") || "A";
}

export function AuthHeaderActions() {
  const { user, profile, isAdmin, loading, authError, roleError } = useAuth();

  if (loading) {
    return <span className="header-auth-pending" role="status">Comprobando sesión…</span>;
  }

  if (!user) {
    return (
      <>
        <Link href="/iniciar-sesion" className="auth-header-link">Iniciar sesión</Link>
        <Link href="/registrarse" className="button button-small">Registrarse</Link>
        {authError && <span className="header-auth-error" role="status">{authError}</span>}
      </>
    );
  }

  const label = profile?.displayName || user.displayName || user.email;
  return (
    <div className="header-session-actions">
      <Link href="/mi-cuenta" className="header-account-link" aria-label={`Mi cuenta: ${label}`}>
        <span className="header-account-avatar">
          {profile?.photoUrl
            ? <Image src={profile.photoUrl} alt="" width={30} height={30} unoptimized />
            : <span aria-hidden="true">{initials(label)}</span>}
        </span>
        <span className="header-account-name">{label}</span>
      </Link>
      {isAdmin && <Link href="/admin" className="header-admin-link">Panel de administración</Link>}
      {authError && <span className="header-auth-error" role="status">{authError}</span>}
      {roleError && <span className="header-role-warning" role="status">{roleError}</span>}
    </div>
  );
}
