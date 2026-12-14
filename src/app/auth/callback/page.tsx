"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { authErrorMessage } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Validando tu correo…");

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const query = new URLSearchParams(window.location.search);
    const requestedPath = query.get("next");
    const destination = requestedPath?.startsWith("/")
      ? new URL(requestedPath, window.location.origin)
      : new URL("/mi-cuenta", window.location.origin);
    const nextPath = destination.origin === window.location.origin
      ? `${destination.pathname}${destination.search}${destination.hash}`
      : "/mi-cuenta";
    const finish = () => {
      if (active) router.replace(nextPath);
    };
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED")) finish();
    });

    const complete = async () => {
      try {
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const linkError = query.get("error_description") ?? hash.get("error_description");
        if (linkError) throw new Error(linkError);

        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (data.session) {
          finish();
          return;
        }
        if (active) setMessage("No se pudo confirmar la sesión. El enlace puede haber caducado o ya haberse utilizado.");
      } catch (error) {
        if (active) setMessage(authErrorMessage(error, "No se pudo confirmar el correo."));
      }
    };

    void complete();
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [router]);

  return (
    <main className="auth-page">
      <div className="auth-card">
        <span className="brand-script">Aria</span>
        <span className="eyebrow">Verificación de cuenta</span>
        <h1>Un último<br /><em>pasito.</em></h1>
        <p role="status" aria-live="polite"><LoaderCircle className="spin" size={16} /> {message}</p>
        {message.startsWith("No se pudo") && <Link className="button" href="/iniciar-sesion">Ir a iniciar sesión</Link>}
      </div>
    </main>
  );
}
