"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { X, ZoomIn } from "lucide-react";

export type FabricCardItem = {
  id: string;
  name: string;
  detail: string;
  image: string;
  color: string;
  availabilityState?: "available" | "out_of_stock";
};

export function FabricCatalog({ fabrics }: { fabrics: FabricCardItem[] }) {
  const [color, setColor] = useState("Todos");
  const [zoomedFabric, setZoomedFabric] = useState<FabricCardItem | null>(null);
  const colors = useMemo(() => ["Todos", ...new Set(fabrics.map((fabric) => fabric.color).filter(Boolean))], [fabrics]);
  const filtered = color === "Todos" ? fabrics : fabrics.filter((fabric) => fabric.color === color);

  return (
    <>
      <div className="filter-row">
        <span>{filtered.length} {filtered.length === 1 ? "tela" : "telas"} disponibles</span>
        {colors.map((item) => (
          <button type="button" className={color === item ? "filter-active" : ""} key={item} onClick={() => setColor(item)}>
            {item}
          </button>
        ))}
      </div>
      {filtered.length ? (
        <div className="fabric-gallery">
          {filtered.map((fabric) => (
            <article className="fabric-tile" key={fabric.id}>
              <div className="fabric-catalog-image"><Image src={fabric.image} alt={fabric.name} fill sizes="(max-width: 700px) 100vw, 25vw" /><button type="button" aria-label={`Ampliar ${fabric.name}`} onClick={() => setZoomedFabric(fabric)}><ZoomIn size={17} /></button></div>
              <h3>{fabric.name}</h3>
              <span>{fabric.detail}</span>
              <small className={`fabric-status${fabric.availabilityState === "out_of_stock" ? " unavailable" : " available"}`}>{fabric.availabilityState === "out_of_stock" ? "Agotada temporalmente" : "Disponible"}</small>
            </article>
          ))}
        </div>
      ) : <div className="empty-state"><span>✦</span><h2>No hay telas publicadas</h2><p>Vuelve a consultar más adelante.</p></div>}
      {zoomedFabric && (
        <div className="fabric-image-zoom" role="dialog" aria-modal="true" aria-label={`Imagen ampliada de ${zoomedFabric.name}`} onMouseDown={(event) => {
          if (event.target === event.currentTarget) setZoomedFabric(null);
        }}>
          <button type="button" onClick={() => setZoomedFabric(null)} aria-label="Cerrar imagen ampliada"><X size={20} /></button>
          <Image src={zoomedFabric.image} alt={zoomedFabric.name} fill sizes="90vw" />
        </div>
      )}
    </>
  );
}
