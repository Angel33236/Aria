"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useAuth } from "@/components/auth-context";

const links = [
  ["Inicio", "/"],
  ["Productos", "/productos"],
  ["Telas", "/telas"],
  ["Sobre nosotras", "/sobre-nosotras"],
  ["Contacto", "/#contacto"],
  ["Mi cuenta", "/mi-cuenta"],
] as const;

export function MobileNavigation() {
  const [open, setOpen] = useState(false);
  const { isAdmin } = useAuth();
  return (
    <>
      <button
        className="menu-button"
        type="button"
        aria-label={open ? "Cerrar menú" : "Abrir menú"}
        aria-expanded={open}
        aria-controls="mobile-navigation"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={21} /> : <Menu size={21} />}
      </button>
      {open && (
        <nav className="mobile-nav" id="mobile-navigation" aria-label="Navegación móvil">
          {links.map(([label, href]) => (
            <Link href={href} key={href} onClick={() => setOpen(false)}>{label}</Link>
          ))}
          {isAdmin && <Link href="/admin" onClick={() => setOpen(false)}>Panel de administración</Link>}
        </nav>
      )}
    </>
  );
}
