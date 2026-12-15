"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth-errors";

type AuthMode = "login" | "register";

function getSafeNextPath(value: string | null, origin: string) {
  if (!value?.startsWith("/")) return "/mi-cuenta";
  const destination = new URL(value, origin);
  return destination.origin === origin ? `${destination.pathname}${destination.search}${destination.hash}` : "/mi-cuenta";
}

export function AuthForm({ mode, nextPath = "/mi-cuenta" }: { mode: AuthMode; nextPath?: string }) {
  const isRegister = mode === "register";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [pendingEmail, setPendingEmail] = useState("");

  const resendConfirmation = async () => {
    if (!pendingEmail || submitting) return;
    setSubmitting(true);
    try {
      const next = getSafeNextPath(nextPath, window.location.origin);
      const { error } = await createClient().auth.resend({
        type: "signup",
        email: pendingEmail,
        options: { emailRedirectTo: window.location.origin + "/auth/callback?next=" + encodeURIComponent(next) },
      });
      setMessage(error ? authErrorMessage(error, "No se pudo reenviar la confirmación.")
        : "Si tu cuenta está pendiente de confirmar, revisa la bandeja de entrada y el correo no deseado. Abre el enlace en este navegador.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo solicitar la confirmación."));
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setMessage("Introduce un correo electrónico válido.");
      return;
    }
    if (!password) {
      setMessage("Introduce tu contraseña.");
      return;
    }
    if (isRegister && password.length < 8) {
      setMessage("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (isRegister && !name.trim()) {
      setMessage("Introduce tu nombre.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const destinationPath = getSafeNextPath(nextPath, window.location.origin);
      const result = isRegister
        ? await supabase.auth.signUp({
            email: normalizedEmail,
            password,
            options: {
              data: { display_name: name.trim() },
              emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destinationPath)}`,
            },
          })
        : await supabase.auth.signInWithPassword({ email: normalizedEmail, password });

      if (result.error) {
        if (result.error.code === "email_not_confirmed") setPendingEmail(normalizedEmail);
        setMessage(authErrorMessage(result.error, isRegister ? "No se pudo crear la cuenta." : "No se pudo iniciar sesión."));
        return;
      }

      if (isRegister && !result.data.session) {
        setPendingEmail(normalizedEmail);
        setMessage("Solicitud recibida. Revisa tu correo para confirmar la dirección; si ya tienes una cuenta, inicia sesión o recupera la contraseña.");
        return;
      }

      window.location.assign(destinationPath);
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo completar la operación."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="auth-form" onSubmit={submit}>
      {isRegister && (
        <label>
          Nombre
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            placeholder="Tu nombre"
            required
          />
        </label>
      )}
      <label>
        Correo electrónico
        <input
          value={email}
          onChange={(event) => { setEmail(event.target.value); setPendingEmail(""); }}
          type="email"
          autoComplete="email"
          placeholder="tu@correo.com"
          required
        />
      </label>
      <label>
        Contraseña
        <span className="password-field">
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type={passwordVisible ? "text" : "password"}
            autoComplete={isRegister ? "new-password" : "current-password"}
            placeholder={isRegister ? "Mínimo 8 caracteres" : "Tu contraseña"}
            minLength={isRegister ? 8 : undefined}
            required
          />
          <button
            className="password-toggle"
            type="button"
            aria-label={passwordVisible ? "Ocultar contraseña" : "Mostrar contraseña"}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </span>
      </label>
      <button className="button" type="submit" disabled={submitting}>
        {submitting ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />}
        {submitting ? "Un momento…" : isRegister ? "Crear mi cuenta" : "Iniciar sesión"}
      </button>
      {!isRegister && <Link className="forgot-link" href={`/recuperar-contrasena?next=${encodeURIComponent(nextPath)}`}>¿Has olvidado tu contraseña?</Link>}
      {message && <p className="auth-message" role="status" aria-live="polite">{message}</p>}
      {pendingEmail && <button className="button button-outline" disabled={submitting} type="button" onClick={resendConfirmation}>Reenviar confirmación</button>}
      <div className="auth-switch">
        {isRegister
          ? <>¿Ya tienes cuenta? <Link href={`/iniciar-sesion?next=${encodeURIComponent(nextPath)}`}>Inicia sesión</Link></>
          : <>¿Todavía no tienes cuenta? <Link href={`/registrarse?next=${encodeURIComponent(nextPath)}`}>Regístrate</Link></>}
      </div>
      <div className="auth-safe"><LockKeyhole size={14} /> Consulta nuestra <Link href="/privacidad">política de privacidad</Link>.</div>
    </form>
  );
}
