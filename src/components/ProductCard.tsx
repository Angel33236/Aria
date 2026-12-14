import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { euro } from "@/lib/catalog";
import type { Product } from "@/lib/types";
import { AddToCartButton } from "@/components/CartProvider";

export function ProductCard({ product }: { product: Product }) {
  return <article className="product-card"><Link href={`/productos/${product.id}`} className="product-image"><Image src={product.image} alt={product.name} fill sizes="(max-width: 700px) 100vw, 33vw" /><span className="image-arrow"><ArrowUpRight size={17} /></span></Link><div className="product-meta"><div><span className="eyebrow">{product.category}</span><h3>{product.name}</h3></div><strong>{euro(product.price)}</strong></div><p className="product-tone">Disponible en {product.tone}</p><AddToCartButton product={product} /></article>;
}
