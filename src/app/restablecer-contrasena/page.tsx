"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";
import { authErrorMessage } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [complete, setComplete] = useState(false);
  const [nextPath, setNextPath] = useState("/mi-cuenta");

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const requestedPath = new URLSearchParams(window.location.search).get("next");
    const destination = requestedPath?.startsWith("/")
      ? new URL(requestedPath, window.location.origin)
      : new URL("/mi-cuenta", window.location.origin);
    if (destination.origin === window.location.origin) {
      setNextPath(`${destination.pathname}${destination.search}${destination.hash}`);
    }
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const linkError = hashParams.get("error_description") ?? hashParams.get("error");

    if (linkError) {
      setMessage(authErrorMessage({ message: linkError }, "El enlace de recuperación no es válido."));
    }

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && (event === "PASSWORD_RECOVERY" || session)) setReady(true);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setMessage(authErrorMessage(error, "No se pudo validar el enlace de recuperación."));
        setReady(false);
        return;
      }
      if (data.session) {
        setReady(true);
        return;
      }
      if (!linkError) {
        setMessage("El enlace ha caducado o ya se ha utilizado. Solicita uno nuevo.");
      }
    }).catch((error: unknown) => {
      if (active) setMessage(authErrorMessage(error, "No se pudo validar el enlace de recuperación."));
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (password.length < 8) {
      setMessage("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirmation) {
      setMessage("Las contraseñas no coinciden.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage(authErrorMessage(error, "No se pudo cambiar la contraseña."));
        return;
      }

      const { error: signOutError } = await supabase.auth.signOut();
      setComplete(true);
      setMessage(signOutError
        ? "La contraseña se cambió correctamente, pero no se pudo cerrar la sesión. Cierra sesión manualmente antes de continuar."
        : "Contraseña actualizada. Ya puedes iniciar sesión con tu nueva contraseña.");
      if (!signOutError) {
        window.setTimeout(() => router.replace(`/iniciar-sesion?password=actualizada&next=${encodeURIComponent(nextPath)}`), 1200);
      }
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cambiar la contraseña."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-card">
        <span className="brand-script">Aria</span>
        <span className="eyebrow">Nueva contraseña</span>
        <h1>Recupera<br /><em>tu espacio.</em></h1>
        <p>Elige una contraseña segura de al menos 8 caracteres.</p>
        {ready && !complete ? (
          <form className="auth-form" onSubmit={submit}>
            <label>
              Nueva contraseña
              <span className="password-field">
                <input
                  type={visible ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  autoComplete="new-password"
                  required
                />
                <button className="password-toggle" type="button" aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setVisible((value) => !value)}>
                  {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            <label>
              Repite la contraseña
              <input
                type={visible ? "text" : "password"}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="new-password"
                required
              />
            </label>
            <button className="button" type="submit" disabled={submitting}>
              {submitting ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />}
              {submitting ? "Guardando…" : "Guardar contraseña"}
            </button>
          </form>
        ) : !ready && !message ? (
          <p role="status"><LoaderCircle className="spin" size={16} /> Validando el enlace…</p>
        ) : null}
        {message && <p className={complete ? "auth-message" : "profile-error"} role="status" aria-live="polite">{message}</p>}
        {!ready && <Link className="button" href={`/recuperar-contrasena?next=${encodeURIComponent(nextPath)}`}>Solicitar otro enlace</Link>}
        <div className="auth-safe"><LockKeyhole size={14} /> El enlace es temporal y de un solo uso.</div>
        <Link className="back-link" href={`/iniciar-sesion?next=${encodeURIComponent(nextPath)}`}>Volver a iniciar sesión</Link>
      </div>
    </main>
  );
}
