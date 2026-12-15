import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { AdminManager } from "@/components/AdminManager";
import { AdminNav } from "@/components/AdminNav";
import { OrdersManager } from "@/components/OrdersManager";

const sections = ["productos", "telas", "creaciones", "configuracion", "envios", "usuarios", "correos", "inventario"] as const;
type AdminSection = (typeof sections)[number];

export default async function AdminSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ order?: string }>;
}) {
  const { section } = await params;
  if (section === "costes") redirect("/admin/configuracion");
  if (section === "pedidos") {
    return (
      <main className="admin-page">
        <div className="admin-shell">
          <Link className="back-link" href="/admin"><ArrowLeft size={16} /> Volver al estudio</Link>
          <AdminNav />
          <section className="admin-manager">
            <span className="eyebrow">Tienda escaparate</span>
            <h1>Solicitudes de pedido</h1>
            <p className="admin-manager-intro">Gestiona las solicitudes y confirma cada detalle directamente con el cliente. No se realizan pagos desde la web.</p>
            <OrdersManager initialOrderReference={(await searchParams).order ?? ""} />
          </section>
        </div>
      </main>
    );
  }
  if (!sections.includes(section as AdminSection)) notFound();

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <Link className="back-link" href="/admin"><ArrowLeft size={16} /> Volver al estudio</Link>
        <AdminNav />
        <AdminManager section={section as AdminSection} />
      </div>
    </main>
  );
}
