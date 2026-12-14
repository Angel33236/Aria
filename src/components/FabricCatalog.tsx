"use client";

import Image from "next/image";
import { useMemo, useState } from "react";

export type FabricCardItem = {
  id: string;
  name: string;
  detail: string;
  image: string;
  color: string;
};

export function FabricCatalog({ fabrics }: { fabrics: FabricCardItem[] }) {
  const [color, setColor] = useState("Todos");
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
              <div><Image src={fabric.image} alt={fabric.name} fill sizes="(max-width: 700px) 100vw, 25vw" /></div>
              <h3>{fabric.name}</h3>
              <span>{fabric.detail}</span>
            </article>
          ))}
        </div>
      ) : <div className="empty-state"><span>✦</span><h2>No hay telas publicadas</h2><p>Vuelve a consultar más adelante.</p></div>}
    </>
  );
}
