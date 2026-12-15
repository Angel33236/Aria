type SupabaseErrorLike = {
  code?: string;
  message?: string;
  status?: number;
};

export function authErrorMessage(error: unknown, fallback: string) {
  const candidate = error as SupabaseErrorLike | null;
  const code = candidate?.code?.toLowerCase() ?? "";
  const message = candidate?.message?.toLowerCase() ?? "";

  if (code === "email_address_not_authorized" || message.includes("email address not authorized") || message.includes("email address not authorised")) {
    return "El servicio de correo de ARIA aún no admite esta dirección. Contacta con aria.costuraa@gmail.com para completar el registro.";
  }
  if (code === "over_email_send_rate_limit" || message.includes("email rate limit exceeded")) {
    return "Se ha alcanzado el límite de correos de confirmación. Espera antes de solicitar otro enlace.";
  }
  if (code === "signup_disabled") {
    return "El registro está temporalmente desactivado. Contacta con ARIA.";
  }
  if (message.includes("error sending confirmation email") || message.includes("error sending recovery email")) {
    return "El servicio de correo no ha podido enviar el enlace. Contacta con ARIA si el problema continúa.";
  }
  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "El correo o la contraseña no coinciden.";
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "No se pudo iniciar sesión. Comprueba que la confirmación de correo está desactivada en Supabase.";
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
