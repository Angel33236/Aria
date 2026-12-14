type SupabaseErrorLike = {
  code?: string;
  message?: string;
  status?: number;
};

export function authErrorMessage(error: unknown, fallback: string) {
  const candidate = error as SupabaseErrorLike | null;
  const code = candidate?.code?.toLowerCase() ?? "";
  const message = candidate?.message?.toLowerCase() ?? "";

  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "El correo o la contraseña no coinciden.";
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Confirma tu correo electrónico desde el enlace que te enviamos antes de iniciar sesión.";
  }
  if (code === "user_already_exists" || code === "email_exists" || message.includes("user already registered")) {
    return "Ya existe una cuenta con ese correo. Inicia sesión o solicita recuperar la contraseña.";
  }
  if (code === "weak_password" || message.includes("password should be at least")) {
    return "La contraseña debe tener al menos 8 caracteres.";
  }
  if (candidate?.status === 429 || message.includes("rate limit")) {
    return "Se han realizado demasiados intentos. Espera unos minutos y vuelve a probar.";
  }
  if (message.includes("failed to fetch") || message.includes("fetch failed")) {
    return "No se pudo conectar con Supabase. Comprueba tu conexión e inténtalo de nuevo.";
  }
  if (message.includes("auth session missing") || message.includes("session_not_found")) {
    return "El enlace ha caducado o ya se ha utilizado. Solicita uno nuevo.";
  }
  if (message.startsWith("faltan next_public_supabase_")) {
    return "La configuración de Supabase está incompleta. Revisa las variables de entorno y reinicia el servidor.";
  }

  const detail = candidate?.message?.trim();
  return detail ? `${fallback} Detalle: ${detail}` : fallback;
}
