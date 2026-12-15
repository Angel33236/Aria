import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Instagram, Mail, Sparkles } from "lucide-react";
import { ProductCard } from "@/components/ProductCard";
import { images } from "@/lib/catalog";
import { getPublicBusinessSettings, getPublicFabrics, getPublicProducts, getPublicPromotions, type PublicPromotion } from "@/lib/catalog-server";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [products, fabrics, business, promotions] = await Promise.all([
    getPublicProducts(),
    getPublicFabrics(),
    getPublicBusinessSettings(),
    getPublicPromotions(),
  ]);
  const announcement = promotions.find((promotion) => promotion.placement === "announcement");
  const banners = promotions.filter((promotion) => promotion.placement === "banner");
  const cards = promotions.filter((promotion) => promotion.placement === "card");
  return <main>
    {announcement && <PromotionAnnouncement promotion={announcement} />}
    <section className="hero"><div className="hero-copy"><span className="eyebrow">Costura artesanal · Hecho en España</span><h1>Creaciones<br /><em>hechas con cariño</em></h1><p>Accesorios textiles para hacer más bonitos los pequeños momentos de cada día.</p><div className="hero-actions"><Link className="button" href="/productos">Descubrir productos <ArrowRight size={17} /></Link><Link className="button button-fabric-link" href="/telas">Explorar telas <ArrowRight size={15} /></Link></div><div className="hero-note"><Sparkles size={16} /><span>Piezas únicas, cosidas<br />una a una para ti</span></div></div><div className="hero-visual"><div className="hero-sun" /><Image src={images.pinkLanyard} alt="Cuelgamóvil rosa de ARIA" fill priority sizes="(max-width: 700px) 100vw, 50vw" /><span className="hero-label">01 / colección<br /><b>Vichy</b></span></div></section>
    {banners.map((promotion) => <PromotionBanner promotion={promotion} key={promotion.id} />)}
    {cards.length > 0 && <section className="section promotion-news"><div className="section-heading"><div><span className="eyebrow">Lo último de ARIA</span><h2>Novedades y promociones</h2></div></div><div className="promotion-grid">{cards.map((promotion) => <PromotionCard promotion={promotion} key={promotion.id} />)}</div></section>}
    <section className="intro section"><div className="section-kicker">Nuestra forma de hacer</div><div className="intro-grid"><h2>Lo bonito está<br /><em>en los detalles.</em></h2><div><p>En ARIA creamos accesorios que tienen algo especial: están hechos despacio, pensando en durar y en acompañarte de verdad.</p><Link className="text-link" href="/#historia">Conoce nuestra historia <ArrowRight size={15} /></Link></div></div></section><section className="section products-section"><div className="section-heading"><div><span className="eyebrow">Hecho para ti</span><h2>Favoritos de ARIA</h2></div><Link className="text-link" href="/productos">Ver toda la colección <ArrowRight size={15} /></Link></div><div className="product-grid">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div></section><section className="fabric-banner section"><div className="fabric-copy"><span className="eyebrow">Elige tu combinación</span><h2>Telas con<br /><em>personalidad</em></h2><p>Vichy, colores suaves y estampados que hablan de ti. Descubre las telas disponibles para personalizar tu encargo.</p><Link className="button button-light" href="/telas">Ver telas disponibles <ArrowRight size={17} /></Link></div><div className="fabric-collage"><Image src={images.collection} alt="Selección de telas vichy en tonos pastel" fill sizes="(max-width: 700px) 100vw, 50vw" /></div></section><section className="section fabric-list"><div className="section-heading"><div><span className="eyebrow">Texturas y color</span><h2>La carta de telas</h2></div><Link className="text-link" href="/telas">Ver todas <ArrowRight size={15} /></Link></div><div className="fabric-cards">{fabrics.slice(0, 3).map((fabric) => <div className="fabric-card" key={fabric.name}><div className="fabric-swatch" style={{ backgroundImage: `url('${fabric.image}')` }} /><span>{fabric.name}</span><small>{fabric.detail}</small></div>)}</div></section><section id="historia" className="story section"><div className="story-mark">A</div><div><span className="eyebrow">Sobre ARIA</span><h2>Una puntada<br /><em>a la vez.</em></h2><p>ARIA nace de la ilusión por crear cosas bonitas con las manos. Cada pieza se prepara con mimo, desde la elección de la tela hasta la última puntada.</p><Link className="text-link" href="/#contacto">Hablemos de tu idea <ArrowRight size={15} /></Link></div></section><section id="contacto" className="contact section"><div><span className="eyebrow">¿Tienes una idea?</span><h2>Cuéntanos qué<br /><em>te gustaría crear.</em></h2></div><div className="contact-actions"><a className="contact-card" href={business.instagram_url} target="_blank" rel="noreferrer"><Instagram size={19} /><span><b>Escríbenos por Instagram</b><small>{business.instagram_url.replace(/^https?:\/\/(www\.)?instagram\.com\//, "@").replace(/\/$/, "")}</small></span><ArrowRight size={16} /></a><a className="contact-card" href={`mailto:${business.contact_email}`}><Mail size={19} /><span><b>Envíanos un correo</b><small>{business.contact_email}</small></span><ArrowRight size={16} /></a></div></section></main>;
}

function PromotionAnnouncement({ promotion }: { promotion: PublicPromotion }) {
  const href = safePromotionHref(promotion.button_url);
  return <aside className="promotion-announcement"><span>{promotion.title}</span>{promotion.description && <span>{promotion.description}</span>}{href && <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}>{promotion.button_text || "Descubrir"} <ArrowRight size={14} /></a>}</aside>;
}

function PromotionBanner({ promotion }: { promotion: PublicPromotion }) {
  const href = safePromotionHref(promotion.button_url);
  return <section className="promotion-banner">
    {promotion.photo_url && <Image src={promotion.photo_url} alt="" fill sizes="100vw" />}
    <div className="promotion-banner-copy"><span className="eyebrow">Novedades ARIA</span><h2>{promotion.title}</h2><p>{promotion.description}</p>{href && <a className="button" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}>{promotion.button_text || "Descubrir"} <ArrowRight size={16} /></a>}</div>
  </section>;
}

function PromotionCard({ promotion }: { promotion: PublicPromotion }) {
  const href = safePromotionHref(promotion.button_url);
  return <article className={`promotion-card${promotion.featured ? " featured" : ""}`}>
    {promotion.photo_url && <div className="promotion-card-image"><Image src={promotion.photo_url} alt={promotion.title} fill sizes="(max-width: 700px) 100vw, 33vw" /></div>}
    <div><span className="eyebrow">{promotion.featured ? "Novedad destacada" : "Novedad ARIA"}</span><h3>{promotion.title}</h3><p>{promotion.description}</p>{href && <a className="text-link" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}>{promotion.button_text || "Ver más"} <ArrowRight size={14} /></a>}</div>
  </article>;
}

function safePromotionHref(value: string) {
  const href = value.trim();
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  try {
    const url = new URL(href);
    return ["https:", "http:", "mailto:", "tel:"].includes(url.protocol) ? href : "";
  } catch {
    return "";
  }
}
