"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Image, Mail, Package, Settings, ShoppingBag, Truck, UserRound, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const links = [
  ["Resumen", "/admin", UserRound],
  ["Pedidos", "/admin/pedidos", ShoppingBag],
  ["Inventario", "/admin/inventario", Package],
  ["Productos", "/admin/productos", Package],
  ["Telas", "/admin/telas", BookOpen],
  ["Novedades y promociones", "/admin/creaciones", Image],
  ["Configuración del negocio", "/admin/configuracion", Settings],
  ["Envíos", "/admin/envios", Truck],
  ["Usuarios", "/admin/usuarios", Users],
  ["Correos", "/admin/correos", Mail],

  ["Perfil", "/admin/perfil", UserRound],
] as const;

export function AdminNavClient({ initialPendingCount }: { initialPendingCount: number }) {
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const [pendingCount, setPendingCount] = useState(initialPendingCount);
  const [announcement, setAnnouncement] = useState("");
  const previousCount = useRef(initialPendingCount);

  const refreshCount = useCallback(async () => {
    const { count, error } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_review")
      .is("archived_at", null);
    if (error) {
      console.error("No se pudo actualizar el contador de pedidos pendientes.", error.message);
      return;
    }
    const nextCount = count ?? 0;
    if (nextCount > previousCount.current) {
      setAnnouncement("Ha llegado una nueva solicitud de pedido.");
    }
    previousCount.current = nextCount;
    setPendingCount(nextCount);
  }, [supabase]);

  useEffect(() => {
    void refreshCount();
    const channel = supabase
      .channel("aria-admin-order-counter")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => { void refreshCount(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [refreshCount, supabase]);

  useEffect(() => {
    if (!announcement) return;
    const timeout = window.setTimeout(() => setAnnouncement(""), 6000);
    return () => window.clearTimeout(timeout);
  }, [announcement]);

  return (
    <>
      <nav className="admin-nav" aria-label="Secciones de administración">
        {links.map(([label, href, Icon]) => {
          const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
          return (
            <Link href={href} key={href} aria-current={active ? "page" : undefined}>
              <Icon size={16} /><span>{label}</span>
              {href === "/admin/pedidos" && pendingCount > 0 && <span className="admin-nav-count" aria-label={`${pendingCount} solicitudes pendientes`}>{pendingCount}</span>}
            </Link>
          );
        })}
        <Link href="/productos"><ShoppingBag size={16} /><span>Web pública</span></Link>
      </nav>
      <p className="admin-order-announcement" aria-live="polite">{announcement}</p>
    </>
  );
}
