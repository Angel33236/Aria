import { ProductCatalog } from "@/components/ProductCatalog";
import { getPublicProducts } from "@/lib/catalog-server";

export const dynamic = "force-dynamic";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [params, products] = await Promise.all([searchParams, getPublicProducts()]);
  return <main className="catalog-page"><div className="catalog-header"><span className="eyebrow">La colección ARIA</span><h1>Pequeñas cosas,<br /><em>grandes detalles.</em></h1><p>Accesorios textiles pensados para acompañarte. Elige tu favorito y solicita tu pedido desde su ficha.</p></div><ProductCatalog products={products} initialQuery={params.q ?? ""} /></main>;
}
