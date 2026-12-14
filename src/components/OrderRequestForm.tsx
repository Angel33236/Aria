"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, LoaderCircle, Plus, Trash2 } from "lucide-react";
import type { Product } from "@/lib/types";
import { euro } from "@/lib/catalog";

type FabricOption = { id: string; name: string };
type DeliveryMethod = "pickup" | "shipping";
type RequestItem = {
  key: number;
  productId: string;
  quantity: number;
  fabricId: string;
  color: string;
  personalization: string;
  notes: string;
};
type OrderResult = {
  order: { id: string; reference: string; estimatedTotal: number | null };
  created: boolean;
  emailStatuses: Record<string, "sent" | "failed" | "not_sent">;
  emailConfigurationMissing: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function makeItem(key: number, productId: string): RequestItem {
  return { key, productId, quantity: 1, fabricId: "", color: "", personalization: "", notes: "" };
}

function isOrderResult(value: unknown): value is OrderResult {
  if (!isRecord(value) || !isRecord(value.order) || !isRecord(value.emailStatuses)) {
    return false;
  }
  return typeof value.created === "boolean"
    && typeof value.order.id === "string"
    && typeof value.order.reference === "string"
    && (typeof value.order.estimatedTotal === "number" || value.order.estimatedTotal === null)
    && Object.values(value.emailStatuses).every((status) => status === "sent" || status === "failed" || status === "not_sent")
    && typeof value.emailConfigurationMissing === "boolean";
}

export function OrderRequestForm({
  products,
  fabrics,
  selectedProductId,
  selectedFabricId,
  profile,
}: {
  products: Product[];
  fabrics: FabricOption[];
  selectedProductId: string;
  selectedFabricId: string;
  profile: { name: string; email: string; phone: string };
}) {
  const firstProduct = products.find((product) => product.id === selectedProductId) ?? products[0];
  const initialFabricId = fabrics.some((fabric) => fabric.id === selectedFabricId) ? selectedFabricId : "";
  const [items, setItems] = useState<RequestItem[]>(firstProduct ? [{ ...makeItem(1, firstProduct.id), fabricId: initialFabricId }] : []);
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>("pickup");
  const [shippingAddress, setShippingAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [company, setCompany] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<OrderResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const submittingRef = useRef(false);
  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const estimate = items.reduce((total, item) => {
    const product = productsById.get(item.productId);
    return total + (product ? product.price * item.quantity : 0);
  }, 0);

  const updateItem = (key: number, update: Partial<RequestItem>) => {
    setItems((current) => current.map((item) => item.key === key ? { ...item, ...update } : item));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMessage("");
    const requestKey = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(requestKey);

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: requestKey,
          customerName: name,
          customerEmail: email,
          customerPhone: phone,
          deliveryMethod,
          shippingAddress,
          postalCode,
          city,
          province,
          customerNotes,
          privacyAccepted,
          company,
          items: items.map(({ productId, quantity, fabricId, color, personalization, notes }) => ({
            productId,
            quantity,
            fabricId,
            color,
            personalization,
            notes,
          })),
        }),
      });
      const responseBody: unknown = await response.json();
      if (!response.ok || !isOrderResult(responseBody)) {
        const message = typeof responseBody === "object" && responseBody !== null
          && "error" in responseBody && typeof responseBody.error === "string"
          ? responseBody.error
          : "No se pudo guardar la solicitud.";
        throw new Error(message);
      }
      setResult(responseBody);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "No se pudo enviar la solicitud. Inténtalo de nuevo.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!products.length || !firstProduct) {
    return <p className="order-error" role="alert">No hay productos disponibles para solicitar. Vuelve a intentarlo más tarde.</p>;
  }

  if (result) {
    const customerEmailSent = result.emailStatuses.customer_received === "sent";
    return (
      <section className="order-confirmation" aria-live="polite">
        <span className="eyebrow">{result.created ? "Solicitud guardada" : "Solicitud ya recibida"}</span>
        <h2>Gracias por confiar en ARIA.</h2>
        <p>Tu referencia es <strong>{result.order.reference}</strong>.</p>
        {result.order.estimatedTotal !== null && <p>Precio orientativo confirmado: <strong>{euro(result.order.estimatedTotal)}</strong>.</p>}
        {customerEmailSent
          ? <p>Te hemos enviado un correo de confirmación. ARIA revisará la disponibilidad y se pondrá en contacto contigo.</p>
          : <p>La solicitud quedó guardada, pero no se pudo enviar el correo de confirmación. ARIA podrá consultarla y reenviar el aviso desde el panel.</p>}
        {result.emailConfigurationMissing && <p className="order-muted">El proveedor de correo todavía necesita configuración.</p>}
        <Link className="button" href="/productos"><ArrowLeft size={16} /> Volver al catálogo</Link>
      </section>
    );
  }

  return (
    <form className="order-form" onSubmit={submit}>
      <section className="order-panel">
        <div className="order-panel-heading"><span>01</span><div><h2>Tu solicitud</h2><p>Añade lo que te gustaría encargar.</p></div></div>
        <div className="order-items">
          {items.map((item, index) => {
            const product = productsById.get(item.productId) ?? products[0]!;
            return (
              <article className="order-item" key={item.key}>
                <div className="order-item-heading"><span>Producto {index + 1}</span>{items.length > 1 && <button className="order-remove" type="button" onClick={() => setItems((current) => current.filter((entry) => entry.key !== item.key))} aria-label={`Quitar producto ${index + 1}`}><Trash2 size={15} /></button>}</div>
                <div className="order-item-product">
                  <Image src={product.image} alt={product.name} width={76} height={76} unoptimized />
                  <div><strong>{product.name}</strong><span>{product.available ? "Disponible por encargo" : "Disponibilidad a confirmar"} · {euro(product.price)}</span></div>
                </div>
                <label>Producto<select value={item.productId} onChange={(event) => updateItem(item.key, { productId: event.target.value })}>{products.map((option) => <option value={option.id} key={option.id}>{option.name}</option>)}</select></label>
                <div className="order-fields-two">
                  <label>Cantidad<input type="number" min="1" max="99" required value={item.quantity} onChange={(event) => updateItem(item.key, { quantity: Number(event.target.value) })} /></label>
                  {fabrics.length > 0 && <label>Tela preferida<select value={item.fabricId} onChange={(event) => updateItem(item.key, { fabricId: event.target.value })}><option value="">Sin preferencia</option>{fabrics.map((fabric) => <option value={fabric.id} key={fabric.id}>{fabric.name}</option>)}</select></label>}
                </div>
                <label>Color o variante<input value={item.color} maxLength={100} onChange={(event) => updateItem(item.key, { color: event.target.value })} placeholder={product.tone || "Indica tu preferencia"} /></label>
                <label>Personalización<input value={item.personalization} maxLength={500} onChange={(event) => updateItem(item.key, { personalization: event.target.value })} placeholder="Por ejemplo, iniciales o acabado" /></label>
                <label>Notas de este producto<textarea value={item.notes} maxLength={1000} rows={2} onChange={(event) => updateItem(item.key, { notes: event.target.value })} /></label>
                <p className="order-item-total">Orientativo: {euro(product.price * item.quantity)}</p>
              </article>
            );
          })}
        </div>
        {items.length < 8 && <button className="order-add" type="button" onClick={() => setItems((current) => [...current, makeItem(Math.max(0, ...current.map((item) => item.key)) + 1, products[0]!.id)])}><Plus size={16} /> Añadir otro producto</button>}
      </section>

      <section className="order-panel">
        <div className="order-panel-heading"><span>02</span><div><h2>Datos de contacto</h2><p>ARIA los usará para confirmar disponibilidad y entrega.</p></div></div>
        <div className="order-fields-two">
          <label>Nombre y apellidos<input autoComplete="name" required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>Teléfono<input type="tel" autoComplete="tel" required minLength={6} maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        </div>
        <label>Correo electrónico<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <div className="order-panel-heading order-delivery-heading"><span>03</span><div><h2>Entrega</h2><p>Los detalles finales se acordarán contigo.</p></div></div>
        <fieldset className="order-delivery-options">
          <legend>¿Cómo prefieres recibirlo?</legend>
          <label><input type="radio" name="deliveryMethod" value="pickup" checked={deliveryMethod === "pickup"} onChange={() => setDeliveryMethod("pickup")} /> Recogida, a confirmar</label>
          <label><input type="radio" name="deliveryMethod" value="shipping" checked={deliveryMethod === "shipping"} onChange={() => setDeliveryMethod("shipping")} /> Envío, a confirmar</label>
        </fieldset>
        {deliveryMethod === "shipping" && <div className="order-address-fields">
          <label>Dirección<input autoComplete="street-address" required minLength={5} maxLength={250} value={shippingAddress} onChange={(event) => setShippingAddress(event.target.value)} /></label>
          <div className="order-fields-two">
            <label>Código postal<input autoComplete="postal-code" required minLength={3} maxLength={20} value={postalCode} onChange={(event) => setPostalCode(event.target.value)} /></label>
            <label>Localidad<input autoComplete="address-level2" required minLength={2} maxLength={100} value={city} onChange={(event) => setCity(event.target.value)} /></label>
          </div>
          <label>Provincia<input autoComplete="address-level1" required minLength={2} maxLength={100} value={province} onChange={(event) => setProvince(event.target.value)} /></label>
        </div>}
        <label>Observaciones adicionales<textarea maxLength={2000} rows={4} value={customerNotes} onChange={(event) => setCustomerNotes(event.target.value)} placeholder="Cuéntanos cualquier detalle importante." /></label>
      </section>

      <aside className="order-summary">
        <div className="order-panel-heading"><span>04</span><div><h2>Resumen</h2><p>Importe aproximado, sin compromiso.</p></div></div>
        {items.map((item) => {
          const product = productsById.get(item.productId) ?? products[0]!;
          return <div className="order-summary-line" key={item.key}><span>{item.quantity} × {product.name}</span><strong>{euro(product.price * item.quantity)}</strong></div>;
        })}
        <div className="order-summary-total"><span>Precio orientativo</span><strong>{euro(estimate)}</strong></div>
        <p>Enviar esta solicitud no implica ningún pago ni confirma definitivamente el pedido. ARIA confirmará la disponibilidad, el precio final y las condiciones de entrega.</p>
        <label className="order-privacy"><input type="checkbox" required checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} /><span>He leído y acepto la <Link href="/privacidad" target="_blank" rel="noopener noreferrer">política de privacidad</Link>.</span></label>
        <label className="order-honeypot" aria-hidden="true">Empresa<input tabIndex={-1} autoComplete="off" value={company} onChange={(event) => setCompany(event.target.value)} /></label>
        {errorMessage && <p className="order-error" role="alert">{errorMessage}</p>}
        <button className="button order-submit" type="submit" disabled={submitting || !items.length}>
          {submitting ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />}
          {submitting ? "Enviando solicitud…" : "Enviar solicitud"}
        </button>
      </aside>
    </form>
  );
}
