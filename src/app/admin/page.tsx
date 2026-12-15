import Link from "next/link";
import { ArrowRight, Image as ImageIcon, LockKeyhole, Mail, Package, ShoppingBag, UserRound } from "lucide-react";
import { AdminNav } from "@/components/AdminNav";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) throw new Error(`No se pudo validar la sesión: ${userError.message}`);
  if (!user) throw new Error("Debes iniciar sesión para acceder al panel.");

  const [products, fabrics, creations, users, orders] = await Promise.all([
    supabase.from("products").select("id", { count: "exact", head: true }).eq("published", true),
    supabase.from("fabrics").select("id", { count: "exact", head: true }).eq("published", true),
    supabase.from("creations").select("id,title,published").order("updated_at", { ascending: false }).limit(3),
    supabase.rpc("list_registered_users"),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending_review").is("archived_at", null),
  ]);
  if (products.error) throw new Error(`No se pudo consultar el catálogo: ${products.error.message}`);
  if (fabrics.error) throw new Error(`No se pudo consultar las telas: ${fabrics.error.message}`);
  if (creations.error) throw new Error(`No se pudo consultar el taller: ${creations.error.message}`);
  if (users.error) throw new Error(`No se pudo consultar las cuentas: ${users.error.message}`);
  if (orders.error) throw new Error(`No se pudieron consultar las solicitudes: ${orders.error.message}`);

  const displayName = String(user.user_metadata.display_name ?? user.email?.split("@")[0] ?? "amiga");
  return (
    <main className="admin-page">
      <div className="admin-shell">
        <div className="admin-topbar">
          <div><span className="eyebrow">Estudio ARIA</span><h1>¡Hola, {displayName}! 🌸</h1></div>
          <Link className="admin-profile-link" href="/mi-cuenta"><UserRound size={17} /> Mi perfil</Link>
        </div>
        <AdminNav />
        <div className="admin-notice"><LockKeyhole size={16} /><span><b>Área de administración</b> · Sesión verificada para {user.email}.</span></div>
        <div className="admin-stats">
          <div><Package size={20} /><span><b>{products.count ?? 0}</b><small>Productos publicados</small></span></div>
          <div><ImageIcon size={20} /><span><b>{fabrics.count ?? 0}</b><small>Telas publicadas</small></span></div>
          <div><UserRound size={20} /><span><b>{users.data?.length ?? 0}</b><small>Cuentas registradas</small></span></div>
          <div><ShoppingBag size={20} /><span><b>{orders.count ?? 0}</b><small>Solicitudes pendientes</small></span></div>
        </div>
        <div className="admin-dashboard-grid">
          <section className="admin-panel">
            <span className="eyebrow">Acciones rápidas</span>
            <h2>¿Qué quieres hacer?</h2>
            <div className="quick-actions">
              <Link href="/admin/productos"><Package size={19} /><span><b>Gestionar productos</b><small>Precios, imágenes y publicaciones</small></span><ArrowRight size={15} /></Link>
              <Link href="/admin/pedidos"><ShoppingBag size={19} /><span><b>Revisar solicitudes</b><small>Pedidos y mensajes de clientes</small></span><ArrowRight size={15} /></Link>
              <Link href="/admin/telas"><ImageIcon size={19} /><span><b>Gestionar telas</b><small>Actualiza las opciones disponibles</small></span><ArrowRight size={15} /></Link>
              <Link href="/admin/inventario"><Package size={19} /><span><b>Consultar inventario</b><small>Unidades, reservas y materiales privados</small></span><ArrowRight size={15} /></Link>
              <Link href="/admin/correos"><Mail size={19} /><span><b>Correos electrónicos</b><small>Entregas, fallos y reintentos controlados</small></span><ArrowRight size={15} /></Link>
              <Link href="/admin/usuarios"><UserRound size={19} /><span><b>Ver cuentas</b><small>Consulta altas y últimos accesos</small></span><ArrowRight size={15} /></Link>
            </div>
          </section>
          <section className="admin-panel workshop-panel">
            <span className="eyebrow">Nuestro taller</span>
            <h2>Últimas creaciones</h2>
            {creations.data?.length
              ? <ul className="admin-latest-list">{creations.data.map((creation) => <li key={creation.id}>{creation.title}<small>{creation.published ? "Publicada" : "Oculta"}</small></li>)}</ul>
              : <div className="empty-state"><span>✦</span><p>Aún no hay creaciones guardadas.</p></div>}
            <Link className="text-link" href="/admin/creaciones">Abrir nuestro taller <ArrowRight size={15} /></Link>
          </section>
        </div>
        <Link href="/" className="back-link">Volver a la web pública</Link>
      </div>
    </main>
  );
}
