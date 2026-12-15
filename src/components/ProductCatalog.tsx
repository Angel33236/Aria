"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { ProductCard } from "@/components/ProductCard";
import type { Product } from "@/lib/types";

const categories = ["Todos", "Cuelgamóviles", "Fundas", "Accesorios"];

export function ProductCatalog({ products, initialQuery = "" }: { products: Product[]; initialQuery?: string }) {
  const [category, setCategory] = useState("Todos");
  const [query, setQuery] = useState(initialQuery);
  const filtered = useMemo(() => products.filter((product) => {
    const matchesCategory = category === "Todos" || (category === "Fundas" ? product.category.includes("Fundas") : category === "Accesorios" ? !product.category.includes("Fundas") && !product.category.includes("Cuelgamóviles") : product.category === category);
    return matchesCategory && `${product.name} ${product.category} ${product.tone} ${product.description} ${product.keywords.join(" ")}`.toLowerCase().includes(query.toLowerCase());
  }), [category, products, query]);
  return <><div className="filter-row"><span>{filtered.length} de {products.length} piezas</span><label className="catalog-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar" aria-label="Buscar productos" /></label>{categories.map((item) => <button className={category === item ? "filter-active" : ""} key={item} onClick={() => setCategory(item)}>{item}</button>)}</div>{filtered.length ? <div className="product-grid catalog-grid">{filtered.map((product) => <ProductCard key={product.id} product={product} />)}</div> : <div className="empty-state"><span>✦</span><h2>No hemos encontrado piezas</h2><p>Prueba con otro nombre o categoría.</p></div>}</>;
}
