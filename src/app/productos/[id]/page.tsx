import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { ProductCard } from "@/components/ProductCard";
import { ProductDetailActions } from "@/components/ProductDetailActions";
import { ProductGallery } from "@/components/ProductGallery";
import { euro } from "@/lib/catalog";
import { getPublicBusinessSettings, getPublicFabrics, getPublicProducts } from "@/lib/catalog-server";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, products, fabrics, business] = await Promise.all([
    params,
    getPublicProducts(),
    getPublicFabrics(),
    getPublicBusinessSettings(),
  ]);
  const index = products.findIndex((item) => item.id === id);
  if (index < 0) notFound();
  const product = products[index]!;
  const previous = products[index - 1];
  const next = products[index + 1];
  const related = products.filter((item) => item.id !== product.id && item.category === product.category).concat(products.filter((item) => item.id !== product.id && item.category !== product.category)).slice(0, 2);
  return (
    <main className="detail-page">
      <Link className="back-link" href="/productos"><ArrowLeft size={16} /> Volver al catálogo</Link>
      <div className="detail-grid">
        <ProductGallery images={product.galleryImages?.length ? product.galleryImages : [product.image]} name={product.name} />
        <div className="detail-copy">
          <span className="eyebrow">{product.category}</span>
          <h1>{product.name}</h1>
        <div className="detail-price">{product.originalPrice != null && <s>{euro(product.originalPrice)}</s>}<strong>{euro(product.price)}</strong></div>
          <p>{product.description}</p>
          <div className="detail-info">
            <span>✓ {product.available ? "Disponible por encargo" : "Consultar disponibilidad"}</span>
            {product.fabricMode !== "none" && <span>✓ Elige tu combinación de tela</span>}
            <span>✓ {product.preparationTime ? `Preparación estimada: ${product.preparationTime}` : "Preparado con mimo"}</span>
          </div>
          <ProductDetailActions product={product} fabrics={fabrics} instagramUrl={business.instagram_url} />
        </div>
      </div>
      <section className="related-products">
        <div className="section-heading">
          <div><span className="eyebrow">Sigue descubriendo ARIA</span><h2>También puede gustarte</h2></div>
          <div className="product-nav">
            {previous ? <Link href={`/productos/${previous.id}`} aria-label="Producto anterior"><ArrowLeft size={17} /></Link> : <span aria-hidden="true"><ArrowLeft size={17} /></span>}
            {next ? <Link href={`/productos/${next.id}`} aria-label="Producto siguiente"><ArrowRight size={17} /></Link> : <span aria-hidden="true"><ArrowRight size={17} /></span>}
          </div>
        </div>
        <div className="product-grid">{related.map((item) => <ProductCard key={item.id} product={item} />)}</div>
      </section>
    </main>
  );
}
