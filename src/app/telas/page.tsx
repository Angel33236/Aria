import { FabricCatalog } from "@/components/FabricCatalog";
import { getPublicFabrics } from "@/lib/catalog-server";

export const dynamic = "force-dynamic";

export default async function FabricsPage() {
  const fabrics = await getPublicFabrics();
  return <main className="catalog-page fabrics-page"><div className="catalog-header"><span className="eyebrow">Elige tu textura</span><h1>Una tela para<br /><em>cada historia.</em></h1><p>Descubre nuestra selección de telas disponibles para personalizar tus piezas ARIA.</p></div><FabricCatalog fabrics={fabrics} /></main>;
}
