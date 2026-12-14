"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ShoppingBag, Trash2 } from "lucide-react";
import { CartLoading, useCart } from "@/components/CartProvider";
import { euro } from "@/lib/catalog";

export function CartPageClient() {
  const { lines, products, fabrics, ready, subtotal, updateItem, removeItem, clearCart, beginCheckout } = useCart();
  const productMap = new Map(products.map((product) => [product.id, product]));

  if (!ready) return <CartLoading />;

  return (
    <main className="cart-page">
      <header className="cart-page-heading">
        <span className="eyebrow">Tu selección ARIA</span>
        <h1>Tu carrito</h1>
        <p>Revisa tus piezas antes de tramitar el pedido. No se realizará ningún pago online.</p>
      </header>
      {lines.length === 0
        ? <section className="cart-empty cart-page-empty">
            <ShoppingBag size={34} />
            <h2>Tu carrito está esperando una pieza bonita.</h2>
            <p>Añade productos y aparecerán aquí.</p>
            <Link href="/productos" className="button">Explorar productos <ArrowRight size={16} /></Link>
          </section>
        : <div className="cart-page-layout">
            <section className="cart-page-items" aria-label="Productos del carrito">
              <div className="cart-page-actions">
                <Link href="/productos"><ArrowLeft size={15} /> Seguir comprando</Link>
                <button type="button" onClick={() => {
                  if (window.confirm("¿Quieres vaciar el carrito?")) clearCart();
                }}><Trash2 size={14} /> Vaciar carrito</button>
              </div>
              {lines.map((line) => {
                const product = productMap.get(line.productId);
                if (!product) {
                  return <article className="cart-page-item unavailable" key={line.id}>
                    <p>Este producto ya no está disponible en el catálogo.</p>
                    <button type="button" onClick={() => removeItem(line.id)}>Quitar del carrito</button>
                  </article>;
                }
                return (
                  <article className="cart-page-item" key={line.id}>
                    <Image src={product.image} alt={product.name} width={120} height={120} unoptimized />
                    <div className="cart-page-item-copy">
                      <div className="cart-item-heading">
                        <div><span className="eyebrow">{product.category}</span><h2>{product.name}</h2></div>
                        <button type="button" onClick={() => removeItem(line.id)} aria-label={`Eliminar ${product.name}`}><Trash2 size={16} /></button>
                      </div>
                      <p className="cart-item-unit-price">{euro(product.price)} por unidad · {product.available ? "Disponible por encargo" : "Disponibilidad a confirmar"}</p>
                      <div className="cart-item-fields">
                        <label>Tela
                          <select value={line.fabricId} onChange={(event) => updateItem(line.id, { fabricId: event.target.value })}>
                            <option value="">Sin preferencia</option>
                            {fabrics.map((fabric) => <option value={fabric.id} key={fabric.id}>{fabric.name}</option>)}
                          </select>
                        </label>
                        <label>Color o variante
                          <input value={line.color} maxLength={100} onChange={(event) => updateItem(line.id, { color: event.target.value })} placeholder={product.tone} />
                        </label>
                        <label>Personalización
                          <input value={line.personalization} maxLength={500} onChange={(event) => updateItem(line.id, { personalization: event.target.value })} placeholder="Iniciales, acabado…" />
                        </label>
                        <label className="cart-item-notes">Observaciones
                          <textarea rows={2} maxLength={1000} value={line.notes} onChange={(event) => updateItem(line.id, { notes: event.target.value })} />
                        </label>
                      </div>
                      <div className="cart-page-item-bottom">
                        <label>Cantidad
                          <input type="number" min="1" max="99" value={line.quantity} onChange={(event) => updateItem(line.id, { quantity: Number(event.target.value) || 1 })} />
                        </label>
                        <strong>Subtotal orientativo: {euro(product.price * line.quantity)}</strong>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
            <aside className="cart-page-summary">
              <span className="eyebrow">Resumen</span>
              <h2>Importe orientativo</h2>
              <p><span>Productos</span><strong>{euro(subtotal)}</strong></p>
              <p><span>Gastos de envío</span><strong>Pendientes de confirmar</strong></p>
              <p className="cart-summary-total"><span>Total orientativo</span><strong>{euro(subtotal)}</strong></p>
              <small>El precio definitivo y los gastos de envío se confirmarán antes de preparar el pedido. No hay pagos online.</small>
              <button className="button" type="button" onClick={beginCheckout}>Tramitar pedido <ArrowRight size={16} /></button>
              <Link href="/productos" className="cart-secondary-link">Seguir comprando</Link>
            </aside>
          </div>}
    </main>
  );
}
