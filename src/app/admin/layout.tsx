import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) {
    console.error("No se pudo validar la sesión para el área de administración:", error.message);
    throw new Error("No se pudo validar la sesión para administración. Inténtalo de nuevo en unos instantes.");
  }
  if (!user) redirect("/iniciar-sesion?next=/admin");
  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin");
  if (roleError) {
    console.error("No se pudo validar el permiso de administrador:", roleError.message);
    throw new Error("No se pudo comprobar el permiso de administrador. Verifica las migraciones de Supabase.");
  }
  if (!isAdmin) redirect("/mi-cuenta?acceso=administracion");
  return children;
}
