import Link from "next/link";
import Image from "next/image";
import { Instagram } from "lucide-react";
import { GlobalSearch } from "@/components/GlobalSearch";
import { MobileNavigation } from "@/components/MobileNavigation";
import { getPublicBusinessSettings } from "@/lib/catalog-server";
import { CartHeaderButton } from "@/components/CartProvider";
import { AuthHeaderActions } from "@/components/AuthHeaderActions";

export async function Header() {
  const business = await getPublicBusinessSettings();
  return (
    <header className="site-header">
      <Link href="/" className="brand" aria-label="ARIA, inicio">
        <Image src="/img/logo.jpeg" alt="Aria" width={105} height={54} className="brand-logo" priority />
        <span className="brand-caption">COSTURA ARTESANAL</span>
      </Link>
      <nav className="desktop-nav" aria-label="Navegación principal">
        <Link href="/">Inicio</Link><Link href="/productos">Productos</Link><Link href="/telas">Telas</Link><Link href="/sobre-nosotras">Sobre nosotras</Link><Link href="/#contacto">Contacto</Link>
      </nav>
      <div className="header-actions">
        <GlobalSearch />
        <a href={business.instagram_url} target="_blank" rel="noreferrer" aria-label="Instagram de ARIA"><Instagram size={18} /></a>
        <CartHeaderButton />
        <AuthHeaderActions />
        <MobileNavigation />
      </div>
    </header>
  );
}
