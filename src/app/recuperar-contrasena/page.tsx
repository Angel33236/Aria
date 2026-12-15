"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowRight, LoaderCircle, LockKeyhole } from "lucide-react";
import { authErrorMessage } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

function getSafeNextPath(value: string | null) {
  if (!value?.startsWith("/")) return "/mi-cuenta";
  const destination = new URL(value, window.location.origin);
  return destination.origin === window.location.origin
    ? `${destination.pathname}${destination.search}${destination.hash}`
    : "/mi-cuenta";
}

export default function RecoverPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage("");

    try {
      const { error } = await createClient().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/restablecer-contrasena?next=${encodeURIComponent(getSafeNextPath(new URLSearchParams(window.location.search).get("next")))}`,
      });
      setMessage(error
        ? authErrorMessage(error, "No se pudo enviar el correo de recuperación.")
        : "Si el correo está registrado, revisa la bandeja de entrada y el correo no deseado. Abre el enlace más reciente en este mismo navegador.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo solicitar la recuperación."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-card">
        <span className="brand-script">Aria</span>
        <span className="eyebrow">Recuperar acceso</span>
        <h1>Vuelve a<br /><em>tu espacio.</em></h1>
        <p>Te enviaremos un enlace seguro para crear una contraseña nueva.</p>
        <form className="auth-form" onSubmit={submit}>
          <label>
            Correo electrónico
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="tu@correo.com"
            />
          </label>
          <button className="button" type="submit" disabled={submitting}>
            {submitting ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />}
            {submitting ? "Enviando…" : "Enviar enlace"}
          </button>
          {message && <p className="auth-message" role="status" aria-live="polite">{message}</p>}
          <div className="auth-safe"><LockKeyhole size={14} /> No indicaremos si el correo está registrado.</div>
        </form>
        <Link className="back-link" href="/iniciar-sesion">Volver a iniciar sesión</Link>
      </div>
    </main>
  );
}
