import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export async function requireOrderAdmin(supabase: SupabaseServerClient): Promise<
  | { authorized: true }
  | { authorized: false; status: 401 | 403 | 503; error: string }
> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError && userError.name !== "AuthSessionMissingError") return { authorized: false, status: 503, error: "No se pudo validar la sesión." };
  if (!user) return { authorized: false, status: 401, error: "Inicia sesión para continuar." };

  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin");
  if (roleError) return { authorized: false, status: 503, error: "No se pudo comprobar el permiso de administración." };
  if (!isAdmin) return { authorized: false, status: 403, error: "No tienes permiso para gestionar pedidos." };
  return { authorized: true };
}
