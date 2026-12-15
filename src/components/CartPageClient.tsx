"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ShoppingBag, Trash2 } from "lucide-react";
import { CartLoading, useCart } from "@/components/CartProvider";
import { euro } from "@/lib/catalog";
import { formatCustomizations, getCustomizationSurcharge, parseCustomizations } from "@/lib/customizations";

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
                const compatibleFabrics = fabrics.filter((fabric) =>
                  product.fabricMode === "all" || product.compatibleFabricIds.includes(fabric.id),
                );
                const selectedFabric = fabrics.find((fabric) => fabric.id === line.fabricId);
                const fabricUnavailable = product.fabricMode === "none"
                  ? Boolean(line.fabricId)
                  : !selectedFabric || selectedFabric.availabilityState === "out_of_stock"
                    || (product.fabricMode === "selected" && !product.compatibleFabricIds.includes(line.fabricId));
                const noCompatibleFabric = product.fabricMode !== "none"
                  && !compatibleFabrics.some((fabric) => fabric.availabilityState !== "out_of_stock");
                const customizationSummary = formatCustomizations(product, line.personalization);
                const personalization = parseCustomizations(line.personalization);
                return (
                  <article className="cart-page-item" key={line.id}>
                    <Image src={product.image} alt={product.name} width={120} height={120} unoptimized />
                    <div className="cart-page-item-copy">
                      <div className="cart-item-heading">
                        <div><span className="eyebrow">{product.category}</span><h2>{product.name}</h2></div>
                        <button type="button" onClick={() => removeItem(line.id)} aria-label={`Eliminar ${product.name}`}><Trash2 size={16} /></button>
                      </div>
                      <p className="cart-item-unit-price">{euro(product.price + getCustomizationSurcharge(product, line.personalization))} por unidad · {product.available ? "Disponible por encargo" : "Disponibilidad a confirmar"}</p>
                      {fabricUnavailable && <p className="cart-unavailable-warning" role="alert">La tela elegida ya no está disponible. Selecciona otra antes de confirmar el pedido.</p>}
                      {noCompatibleFabric && <p className="cart-unavailable-warning" role="alert">Actualmente no hay telas disponibles para este producto.</p>}
                      <div className="cart-item-fields">
                        {(product.fabricMode !== "none" || line.fabricId) && <label>Tela <span className="field-optional">{product.fabricMode === "none" ? "(ya no necesaria)" : "(obligatoria)"}</span>
                          <select value={line.fabricId} onChange={(event) => updateItem(line.id, { fabricId: event.target.value })}>
                            <option value="">{product.fabricMode === "none" ? "No requiere tela" : "Selecciona una tela"}</option>
                            {selectedFabric && !compatibleFabrics.some((fabric) => fabric.id === selectedFabric.id) && <option value={selectedFabric.id} disabled>{selectedFabric.name} · No compatible</option>}
                            {compatibleFabrics.map((fabric) => <option value={fabric.id} key={fabric.id} disabled={fabric.availabilityState === "out_of_stock"}>{fabric.name}{fabric.availabilityState === "out_of_stock" ? " · Agotada" : ""}</option>)}
                          </select>
                        </label>}
                        <label>Color o variante
                          <input value={line.color} maxLength={100} onChange={(event) => updateItem(line.id, { color: event.target.value })} placeholder={product.tone} />
                        </label>
                        {product.customizationOptions.filter((option) => option.enabled).map((option) => {
                          const selected = personalization[option.id];
                          const saveOption = (value: string | string[] | number) => updateItem(line.id, {
                            personalization: JSON.stringify({ ...personalization, [option.id]: value }),
                          });
                          if (option.type === "select") return <label key={option.id}>{option.name}{option.required && " *"}
                            <select required={option.required} value={typeof selected === "string" ? selected : ""} onChange={(event) => saveOption(event.target.value)}><option value="">Selecciona</option>{option.values.filter((value) => value.enabled).map((value) => <option value={value.id} key={value.id}>{value.label}{value.price ? ` (+${euro(value.price)})` : ""}</option>)}</select>
                          </label>;
                          if (option.type === "radio" || option.type === "checkbox") return <fieldset className="cart-customization-choice" key={option.id}><legend>{option.name}{option.required && " *"}</legend>{option.values.filter((value) => value.enabled).map((value) => {
                            const selectedValues = Array.isArray(selected) ? selected : [];
                            const checked = option.type === "checkbox" ? selectedValues.includes(value.id) : selected === value.id;
                            return <label key={value.id}><input type={option.type === "checkbox" ? "checkbox" : "radio"} name={`cart-${line.id}-${option.id}`} checked={checked} onChange={(event) => saveOption(option.type === "checkbox"
                              ? event.target.checked ? [...selectedValues, value.id] : selectedValues.filter((id) => id !== value.id)
                              : value.id)} /> {value.label}{value.price ? ` (+${euro(value.price)})` : ""}</label>;
                          })}</fieldset>;
                          if (option.type === "text") return <label key={option.id}>{option.name}{option.required && " *"}<input required={option.required} maxLength={300} value={typeof selected === "string" ? selected : ""} onChange={(event) => saveOption(event.target.value)} /></label>;
                          return <label key={option.id}>{option.name}{option.required && " *"}<input type="number" min="0" step="any" required={option.required} value={typeof selected === "number" ? selected : ""} onChange={(event) => saveOption(event.target.value === "" ? "" : Number(event.target.value))} /></label>;
                        })}
                        {product.customizationOptions.length === 0 && <label>Personalización
                              <input value={line.personalization} maxLength={500} onChange={(event) => updateItem(line.id, { personalization: event.target.value })} placeholder="Iniciales, acabado…" />
                            </label>}
                        {customizationSummary && product.customizationOptions.length > 0 && <p className="cart-customization-summary"><strong>Resumen:</strong> {customizationSummary}</p>}
                        <label className="cart-item-notes">Observaciones
                          <textarea rows={2} maxLength={1000} value={line.notes} onChange={(event) => updateItem(line.id, { notes: event.target.value })} />
                        </label>
                      </div>
                      <div className="cart-page-item-bottom">
                        <label>Cantidad
                          <input type="number" min="1" max="99" value={line.quantity} onChange={(event) => updateItem(line.id, { quantity: Number(event.target.value) || 1 })} />
                        </label>
                        <strong>Subtotal orientativo: {euro((product.price + getCustomizationSurcharge(product, line.personalization)) * line.quantity)}</strong>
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
              <button className="button" type="button" onClick={beginCheckout} disabled={lines.some((line) => {
                const product = productMap.get(line.productId);
                if (!product || !product.available) return true;
                if (product.fabricMode === "none" && line.fabricId) return true;
                const fabric = fabrics.find((entry) => entry.id === line.fabricId);
                if (product.fabricMode !== "none" && (!fabric || fabric.availabilityState === "out_of_stock"
                  || (product.fabricMode === "selected" && !product.compatibleFabricIds.includes(fabric.id)))) return true;
                const options = parseCustomizations(line.personalization);
                return product.customizationOptions.some((option) => {
                  const value = options[option.id];
                  if (option.type === "number" && value !== undefined
                    && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) return true;
                  return option.enabled && option.required
                    && (value === undefined || value === "" || (Array.isArray(value) && value.length === 0));
                });
              })}>Tramitar pedido <ArrowRight size={16} /></button>
              <Link href="/productos" className="cart-secondary-link">Seguir comprando</Link>
            </aside>
          </div>}
    </main>
  );
}
