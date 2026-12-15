import Link from "next/link";
import { getPublicBusinessSettings } from "@/lib/catalog-server";

export async function Footer() {
  const business = await getPublicBusinessSettings();
  return <footer className="site-footer"><div><span className="brand-script footer-brand">Aria</span><p>{business.description}</p></div><div className="footer-links"><Link href="/productos">Productos</Link><Link href="/telas">Telas</Link><Link href="/#contacto">Contacto</Link><Link href="/mi-cuenta">Área privada</Link></div><div className="footer-contact"><span>¿Hablamos?</span><a href={`mailto:${business.contact_email}`}>{business.contact_email}</a><a href={business.instagram_url} target="_blank" rel="noreferrer">@aria.costura</a></div><div className="footer-bottom"><span>© 2026 {business.brand_name}</span><span>Hecho a mano en España · <Link href="/privacidad">Privacidad</Link></span></div></footer>;
}
