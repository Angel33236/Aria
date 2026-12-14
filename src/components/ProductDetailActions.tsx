"use client";

import { useState } from "react";
import { Instagram, ShoppingBag } from "lucide-react";
import type { Product } from "@/lib/types";
import type { CartFabric } from "@/components/CartProvider";
import { useCart } from "@/components/CartProvider";

export function ProductDetailActions({
  product,
  fabrics,
  instagramUrl,
}: {
  product: Product;
  fabrics: CartFabric[];
  instagramUrl: string;
}) {
  const [fabricId, setFabricId] = useState("");
  const { addItem, ready } = useCart();
  return (
    <div className="detail-actions">
      <a className="button" href={instagramUrl} target="_blank" rel="noreferrer"><Instagram size={17} /> Consultar por Instagram</a>
      {fabrics.length > 0 && (
        <label className="detail-fabric-select">Tela preferida
          <select value={fabricId} onChange={(event) => setFabricId(event.target.value)}>
            <option value="">Sin preferencia</option>
            {fabrics.map((fabric) => <option value={fabric.id} key={fabric.id}>{fabric.name}</option>)}
          </select>
        </label>
      )}
      <button className="button button-outline add-to-cart" type="button" disabled={!ready || !product.available} onClick={() => addItem(product.id, { fabricId })}>
        <ShoppingBag size={16} /> {product.available ? "Añadir al carrito" : "No disponible"}
      </button>
    </div>
  );
}
