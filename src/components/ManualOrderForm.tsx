"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { euro } from "@/lib/catalog";

import { useCart } from "@/components/CartProvider";
import { CustomizationFields } from "@/components/CustomizationFields";
import { getCustomizationSurcharge, type SelectedCustomizations } from "@/lib/customizations";

const newLine = () => ({ productId: "", fabricId: "", quantity: "1", options: {} as SelectedCustomizations, details: "" });
type Line = ReturnType<typeof newLine>;

export function ManualOrderForm({ close, saved }: {
  close: () => void;
  saved: (id: string, message: string) => void;
}) {
  const { products, fabrics } = useCart();
  const [threshold, setThreshold] = useState<number | null>(null);
  const [lines, setLines] = useState([newLine()]);
  const [shipping, setShipping] = useState("0");
  const [channel, setChannel] = useState("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  useEffect(() => {
    void createClient().from("shipping_settings").select("free_shipping_threshold").eq("id", 1).maybeSingle()
      .then(({ data }) => setThreshold(data?.free_shipping_threshold ?? null));
  }, []);
  const update = (index: number, patch: Partial<Line>) =>
    setLines(current => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  const unitPrice = (line: Line) => {
    const product = products.find(p => p.id === line.productId);
    return product ? product.price + getCustomizationSurcharge(product, JSON.stringify(line.options)) : 0;
  };
  const subtotal = lines.reduce((sum, line) => sum + Math.round(unitPrice(line) * 100) * Number(line.quantity), 0) / 100;
  const free = threshold !== null && subtotal >= threshold;
  const total = subtotal + (free ? 0 : Number(shipping));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const notify = values.has("notify");
    if (notify && !window.confirm("¿Guardar y enviar una copia a " + values.get("email") + "?")) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await createClient().rpc("admin_create_manual_order", {
        p_key: key, p_order: { ...Object.fromEntries(values), privacy: values.has("privacy"), notify, lines, shipping: free ? "0" : shipping, channel },
      });
      if (error || !data?.id) {
        setError((error?.code === "P0001" || error?.code === "22023") ? error.message : "No se pudo guardar. Revisa los datos y tus permisos.");
        return;
      }
      let message = "Pedido " + data.reference + " guardado.";
      if (data.duplicate) message += " Ya estaba registrado. Comprueba los avisos en Correos.";
      if (data.notification) {
        try {
          const response = await fetch("/api/admin/orders/" + data.id + "/resend", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ notificationId: data.notification }),
          });
          const body = await response.json();
          message += body.result?.status === "sent" ? " Brevo aceptó el correo." : " Revisa el aviso pendiente o fallido en Correos.";
        } catch {
          message += " No se pudo confirmar el envío. Revisa Correos.";
        }
      }
      saved(data.id, message);
    } catch {
      setError("No se pudo confirmar el registro. Reintenta sin cerrar este formulario para evitar duplicados.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="manager-form manual-order" onSubmit={submit}>
    <fieldset disabled={busy}>
      <div className="manager-form-heading"><h2>Nuevo pedido</h2><button className="button button-outline button-small" type="button" onClick={close}>Cancelar</button></div>
      <p>Registra un encargo recibido fuera de la tienda. Quedará pendiente de revisión y sin vincular a una cuenta.</p>
      <div className="manager-form-grid">
        <label>Nombre y apellidos<input required name="name" minLength={2} maxLength={120} /></label>
        <label>Correo del cliente<input required type="email" name="email" maxLength={254} /></label>
        <label>Teléfono<input required name="phone" type="tel" minLength={6} maxLength={40} /></label>
        <label>Canal<select value={channel} onChange={e => setChannel(e.target.value)}><option value="email">Correo electrónico</option><option value="instagram">Instagram</option></select></label>
        {channel === "instagram" && <label>Usuario de Instagram<input name="instagram" pattern="@?[A-Za-z0-9._]{1,30}" /></label>}
        <label className="manager-wide">Dirección de envío<input required name="address" minLength={5} maxLength={250} /></label>
        <label>Código postal<input required name="postal" minLength={2} maxLength={20} /></label>
        <label>Localidad<input required name="city" minLength={2} maxLength={100} /></label>
        <label>Provincia<input name="province" maxLength={100} /></label>
        <label>País<input required name="country" defaultValue="España" minLength={2} maxLength={100} /></label>
      </div>
      {lines.map((line, i) => {
        const product = products.find(p => p.id === line.productId);
        return <section key={i} className="manual-line">
        <div className="manager-form-heading"><h3>Producto {i + 1}</h3>
          {lines.length > 1 && <button className="button button-outline button-small" type="button" onClick={() => setLines(lines.filter((_, n) => n !== i))}><Trash2 size={15}/> Quitar</button>}
        </div>
        <div className="manager-form-grid">
          <label>Producto del catálogo<select required value={line.productId} onChange={e => update(i, { ...newLine(), productId: e.target.value })}>
            <option value="">Elige una pieza</option>
            {products.filter(p => p.available).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
          <label>Cantidad<input required type="number" min="1" max="99" value={line.quantity} onChange={e => update(i, { quantity: e.target.value })} /></label>
          {product && product.fabricMode !== "none" && <label>Tela<select required value={line.fabricId} onChange={e => update(i, { fabricId: e.target.value })}>
            <option value="">Selecciona una tela</option>
            {fabrics.filter(f => f.availabilityState !== "out_of_stock" && (product.fabricMode === "all" || product.compatibleFabricIds.includes(f.id)))
              .map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></label>}
          {product && <CustomizationFields prefix={"manual-" + i} options={product.customizationOptions} selectedOptions={line.options}
            updateOption={(id, value) => update(i, { options: { ...line.options, [id]: value } })} />}
          <label className="manager-wide">Indicaciones para esta pieza<input maxLength={500} value={line.details} onChange={e => update(i, { details: e.target.value })} /></label>
        </div>
        {product && <strong>{euro(unitPrice(line))} por unidad</strong>}
      </section>;
      })}
      <button className="button button-outline button-small" disabled={lines.length >= 50} type="button" onClick={() => setLines([...lines, newLine()])}><Plus size={16}/> Añadir producto</button>
      <div className="manager-form-grid">
        <label>Gastos de envío (€)<input required type="number" min="0" step="0.01" max="99999.99" readOnly={free} value={free ? "0" : shipping} onChange={e => setShipping(e.target.value)} /></label>
        <label>Nota interna<input name="note" maxLength={1000}/></label>
      </div>
      <strong>Total estimado {free ? "con envío gratis" : "con envío"} · {euro(total)}</strong>
      <a href="/privacidad" target="_blank" rel="noreferrer">Consultar la política de privacidad ↗</a>
      <label className="manager-inline-check"><input required type="checkbox" name="privacy"/> El cliente ha aceptado la política de privacidad.</label>
      <label className="manager-inline-check"><input type="checkbox" name="notify"/> Enviar una copia del pedido al cliente</label>
      {error && <p role="alert">{error}</p>}
      <button className="button" type="submit">{busy ? "Guardando…" : "Guardar pedido"}</button>
    </fieldset>
  </form>;
}
