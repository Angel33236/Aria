import { createClient } from "@/lib/supabase/server";
import { AdminNavClient } from "./AdminNavClient";

export async function AdminNav() {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending_review")
    .is("archived_at", null);
  if (error) throw new Error(`No se pudo consultar las solicitudes pendientes: ${error.message}`);
  return <AdminNavClient initialPendingCount={count ?? 0} />;
}
