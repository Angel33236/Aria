import Image from "next/image";
import { getPublicCreations } from "@/lib/catalog-server";

export async function PublicCreations() {
  const creations = await getPublicCreations();

  if (!creations.length) {
    return <div className="empty-state"><span>✦</span><p>Pronto compartiremos nuevas creaciones del taller.</p></div>;
  }

  return (
    <div className="product-grid">
      {creations.map((creation) => (
        <article className="product-card" key={creation.id}>
          {creation.photo_url && (
            <div className="product-image">
              <Image src={creation.photo_url} alt={creation.title} fill sizes="(max-width: 700px) 100vw, 33vw" unoptimized />
            </div>
          )}
          <div className="product-meta"><h3>{creation.title}</h3></div>
          {creation.description && <p className="product-tone">{creation.description}</p>}
        </article>
      ))}
    </div>
  );
}
