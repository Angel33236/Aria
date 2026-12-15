"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, Instagram, LoaderCircle, Mail, MapPin } from "lucide-react";
import { useCart, type CartLine } from "@/components/CartProvider";
import { createClient } from "@/lib/supabase/client";
import { euro } from "@/lib/catalog";
import { formatCustomizations, getCustomizationSurcharge, parseCustomizations } from "@/lib/customizations";

type ShippingAddress = {
  id: string;
  recipient_name: string;
  address_line1: string;
  address_line2: string;
  postal_code: string;
  city: string;
  province: string;
  country: string;
  delivery_instructions: string;
  is_default: boolean;
};

type ShippingZone = {
  id: string;
  name: string;
  country: string;
  province: string;
  postal_prefixes: string[];
  fee: number | null;
};

type CheckoutResult = {
  order: {
    id: string;
    reference: string;
    created: boolean;
    email: string;
    customerName: string;
    customerPhone: string;
    checkoutMethod: "email" | "instagram";
    instagramUsername: string;
    address: {
      line1: string;
      line2: string;
      postalCode: string;
      city: string;
      province: string;
      country: string;
      deliveryInstructions: string;
    };
    customerNotes: string;
    subtotal: number;
    estimatedTotal: number;
    shippingCost: number;
    shippingCostConfirmed: boolean;
    items: Array<{
      name: string;
      image_url: string;
      unit_price: number;
      quantity: number;
      line_total: number;
      fabric_name: string;
      color: string;
      personalization: string;
      notes: string;
    }>;
  };
  emailStatuses: Record<string, "sent" | "failed" | "not_sent">;
  emailConfigurationMissing: boolean;
};

type AddressForm = Omit<ShippingAddress, "id" | "is_default">;

const blankAddress: AddressForm = {
  recipient_name: "",
  address_line1: "",
  address_line2: "",
  postal_code: "",
  city: "",
  province: "",
  country: "",
  delivery_instructions: "",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCheckoutItem(value: unknown): value is CheckoutResult["order"]["items"][number] {
  return isRecord(value)
    && typeof value.name === "string"
    && typeof value.image_url === "string"
    && typeof value.unit_price === "number"
    && typeof value.quantity === "number"
    && typeof value.line_total === "number"
    && typeof value.fabric_name === "string"
    && typeof value.color === "string"
    && typeof value.personalization === "string"
    && typeof value.notes === "string";
}

function isCheckoutResult(value: unknown): value is CheckoutResult {
  if (!isRecord(value) || !isRecord(value.order) || !isRecord(value.order.address)
    || !isRecord(value.emailStatuses) || !Array.isArray(value.order.items)) return false;
  const address = value.order.address;
  return typeof value.order.id === "string"
    && typeof value.order.reference === "string"
    && typeof value.order.created === "boolean"
    && typeof value.order.email === "string"
    && typeof value.order.customerName === "string"
    && typeof value.order.customerPhone === "string"
    && (value.order.checkoutMethod === "email" || value.order.checkoutMethod === "instagram")
    && typeof value.order.instagramUsername === "string"
    && typeof address.line1 === "string"
    && typeof address.line2 === "string"
    && typeof address.postalCode === "string"
    && typeof address.city === "string"
    && typeof address.province === "string"
    && typeof address.country === "string"
    && typeof address.deliveryInstructions === "string"
    && typeof value.order.subtotal === "number"
    && typeof value.order.estimatedTotal === "number"
    && typeof value.order.shippingCost === "number"
    && typeof value.order.shippingCostConfirmed === "boolean"
    && value.order.items.every(isCheckoutItem)
    && Object.values(value.emailStatuses).every((status) => status === "sent" || status === "failed" || status === "not_sent")
    && typeof value.emailConfigurationMissing === "boolean";
}

function addressFromSaved(value: ShippingAddress): AddressForm {
  return {
    recipient_name: value.recipient_name,
    address_line1: value.address_line1,
    address_line2: value.address_line2,
    postal_code: value.postal_code,
    city: value.city,
    province: value.province,
    country: value.country,
    delivery_instructions: value.delivery_instructions,
  };
}

function shippingQuote(
  address: AddressForm,
  subtotal: number,
  zones: ShippingZone[],
  settings: { default_fee: number | null; free_shipping_threshold: number | null },
) {
  const zone = zones
    .filter((candidate) => candidate.country.trim().toLocaleLowerCase("es") === address.country.trim().toLocaleLowerCase("es"))
    .filter((candidate) => !candidate.province.trim() || candidate.province.trim().toLocaleLowerCase("es") === address.province.trim().toLocaleLowerCase("es"))
    .filter((candidate) => !candidate.postal_prefixes.length || candidate.postal_prefixes.some((prefix) => address.postal_code.trim().toLocaleUpperCase("es").startsWith(prefix.trim().toLocaleUpperCase("es"))))
    .sort((a, b) => Number(Boolean(b.province)) - Number(Boolean(a.province))
      || Number(b.postal_prefixes.length > 0) - Number(a.postal_prefixes.length > 0))[0];
  if (zone && settings.free_shipping_threshold !== null && subtotal >= settings.free_shipping_threshold) {
    return { confirmed: true, cost: 0 };
  }
  if (zone?.fee !== null && zone?.fee !== undefined) return { confirmed: true, cost: zone.fee };
  if (settings.default_fee !== null) return { confirmed: true, cost: settings.default_fee };
  return { confirmed: false, cost: 0 };
}

export function CheckoutClient({
  profile,
  addresses: initialAddresses,
  zones,
  shippingSettings,
  instagramUrl,
}: {
  profile: { name: string; email: string; phone: string };
  addresses: ShippingAddress[];
  zones: ShippingZone[];
  shippingSettings: { default_fee: number | null; free_shipping_threshold: number | null };
  instagramUrl: string;
}) {
  const router = useRouter();
  const { lines, products, fabrics, ready, subtotal, clearCart } = useCart();
  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const [addresses, setAddresses] = useState(initialAddresses);
  const [addressId, setAddressId] = useState(initialAddresses.find((address) => address.is_default)?.id ?? "");
  const [address, setAddress] = useState<AddressForm>(() => {
    const saved = initialAddresses.find((entry) => entry.is_default) ?? initialAddresses[0];
    return saved ? addressFromSaved(saved) : { ...blankAddress, recipient_name: profile.name };
  });
  const [saveAddress, setSaveAddress] = useState(false);
  const [customerName, setCustomerName] = useState(profile.name);
  const [customerPhone, setCustomerPhone] = useState(profile.phone);
  const [customerNotes, setCustomerNotes] = useState("");
  const [method, setMethod] = useState<"email" | "instagram">("email");
  const [instagramUsername, setInstagramUsername] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [messageCopied, setMessageCopied] = useState(false);
  const [instagramConfirmed, setInstagramConfirmed] = useState(false);

  const quote = shippingQuote(address, subtotal, zones, shippingSettings);
  const estimatedTotal = subtotal + (quote.confirmed ? quote.cost : 0);

  const updateAddress = (field: keyof AddressForm, value: string) => {
    setAddress((current) => ({ ...current, [field]: value }));
  };

  const selectAddress = (id: string) => {
    setAddressId(id);
    const selected = addresses.find((entry) => entry.id === id);
    if (selected) {
      setAddress(addressFromSaved(selected));
      setCustomerName(selected.recipient_name);
    } else {
      setAddress({ ...blankAddress, recipient_name: customerName });
    }
  };

  const saveCurrentAddress = async () => {
    const supabase = createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!user) throw new Error("Tu sesión ha caducado. Inicia sesión de nuevo.");
    const data = {
      user_id: user.id,
      ...address,
      recipient_name: customerName.trim(),
      updated_at: new Date().toISOString(),
    };
    if (addressId) {
      const { error } = await supabase.from("shipping_addresses").update(data).eq("id", addressId).eq("user_id", user.id);
      if (error) throw error;
      setAddresses((current) => current.map((entry) => entry.id === addressId ? { ...entry, ...data } : entry));
    } else {
      const { data: saved, error } = await supabase
        .from("shipping_addresses")
        .insert({ ...data, is_default: addresses.length === 0 })
        .select("id,recipient_name,address_line1,address_line2,postal_code,city,province,country,delivery_instructions,is_default")
        .single();
      if (error) throw error;
      setAddresses((current) => [...current, saved]);
      setAddressId(saved.id);
    }
  };

  const continueFromAddress = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setStep(2);
  };

  const continueFromMethod = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setStep(3);
  };

  const confirmOrder = async () => {
    if (submitting) return;
    if (!privacyAccepted) {
      setMessage("Debes aceptar la política de privacidad para continuar.");
      return;
    }
    if (!lines.length) {
      setMessage("El carrito está vacío.");
      return;
    }
    setSubmitting(true);
    setMessage("");
    try {
      if (saveAddress) await saveCurrentAddress();
      const key = idempotencyKey || crypto.randomUUID();
      setIdempotencyKey(key);
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: key,
          customerName,
          customerPhone,
          address: {
            line1: address.address_line1,
            line2: address.address_line2,
            postalCode: address.postal_code,
            city: address.city,
            province: address.province,
            country: address.country,
            deliveryInstructions: address.delivery_instructions,
          },
          customerNotes,
          checkoutMethod: method,
          instagramUsername,
          privacyAccepted,
          items: lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            fabricId: line.fabricId,
            color: line.color,
            personalization: line.personalization,
            notes: line.notes,
          })),
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok || !isCheckoutResult(body)) {
        throw new Error(isRecord(body) && typeof body.error === "string" ? body.error : "No se pudo guardar el pedido.");
      }
      setResult(body);
      clearCart();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo confirmar el pedido. Inténtalo de nuevo.");
      if (error instanceof Error && /tela|producto|opci[oó]n|personalizaci[oó]n/i.test(error.message)) {
        router.refresh();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const instagramMessage = useMemo(() => {
    if (!result) return "";
    const itemLines = result.order.items.map((item) => {
      const options = [item.fabric_name, item.color, item.personalization].filter(Boolean).join(" · ");
      return `- ${item.name}${options ? ` (${options})` : ""} x${item.quantity}`;
    }).join("\n");
    const total = result.order.shippingCostConfirmed
      ? euro(result.order.estimatedTotal)
      : `${euro(result.order.subtotal)} + gastos de envío pendientes de confirmar`;
    return `Hola, ARIA. Acabo de registrar una solicitud de pedido desde vuestra página web.\n\nReferencia: ${result.order.reference}\n\nProductos:\n${itemLines}\n\nTotal orientativo: ${total}.\n\nMe gustaría confirmar disponibilidad y continuar con el pedido. ¡Muchas gracias!`;
  }, [result]);

  const copyInstagramMessage = async () => {
    try {
      await navigator.clipboard.writeText(instagramMessage);
      setMessageCopied(true);
      setMessage("Mensaje copiado. Ahora puedes pegarlo en Instagram.");
    } catch {
      setMessage("No se pudo copiar automáticamente. Selecciona y copia el texto que aparece abajo.");
    }
  };

  const confirmInstagramSent = async () => {
    if (!result) return;
    setSubmitting(true);
    setMessage("");
    try {
      const { error } = await createClient().rpc("confirm_instagram_order_contact", { p_order_id: result.order.id });
      if (error) throw error;
      setInstagramConfirmed(true);
      setMessage("Contacto por Instagram marcado como enviado. El pedido ya estaba registrado en ARIA.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo actualizar el estado del contacto.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!ready) return <main className="checkout-page"><p className="cart-loading"><LoaderCircle className="spin" size={18} /> Preparando tu carrito…</p></main>;
  if (!result && lines.length === 0) {
    return <main className="checkout-page"><section className="checkout-empty"><h1>Tu carrito está vacío</h1><p>Añade primero las piezas que quieres encargar.</p><Link className="button" href="/productos">Volver al catálogo</Link></section></main>;
  }

  if (result) {
    const customerEmailSent = result.emailStatuses.customer_received === "sent";
    return (
      <main className="checkout-page">
        <section className="checkout-confirmation">
          <span className="eyebrow">{result.order.created ? "Pedido registrado" : "Pedido ya registrado"}</span>
          <h1>Gracias por confiar en ARIA.</h1>
          <p>Referencia <strong>{result.order.reference}</strong></p>
          <p>{result.order.checkoutMethod === "instagram"
            ? "La solicitud ya está guardada en el panel. Instagram no envía el mensaje automáticamente: cópialo y envíalo desde tu cuenta."
            : customerEmailSent
              ? "La solicitud está registrada y te hemos enviado una confirmación por correo."
              : "La solicitud está registrada. El correo de confirmación no pudo enviarse; ARIA puede consultarla y reintentarlo desde el panel."}</p>
          {result.emailConfigurationMissing && <p className="checkout-notice">El servicio de correo necesita configuración. El pedido se conserva y no se ha simulado el envío del aviso.</p>}
          <div className="checkout-confirmation-summary">
            {result.order.items.map((item, index) => <p key={`${item.name}-${index}`}>{item.quantity} × {item.name} <strong>{euro(item.line_total)}</strong></p>)}
            <p><span>Envío</span><strong>{result.order.shippingCostConfirmed ? euro(result.order.shippingCost) : "Pendiente de confirmar"}</strong></p>
            <p className="checkout-total"><span>Total orientativo</span><strong>{euro(result.order.estimatedTotal)}</strong></p>
          </div>
          {result.order.checkoutMethod === "instagram" && (
            <div className="checkout-instagram-result">
              <label>Mensaje para Instagram
                <textarea rows={9} readOnly value={instagramMessage} onFocus={(event) => event.currentTarget.select()} />
              </label>
              <div className="checkout-actions">
                <button className="button" type="button" onClick={() => void copyInstagramMessage()}><Copy size={16} /> {messageCopied ? "Mensaje copiado" : "Copiar mensaje"}</button>
                <a className="button button-outline" href={instagramUrl} target="_blank" rel="noreferrer"><Instagram size={16} /> Abrir Instagram</a>
              </div>
              <button className="checkout-contact-confirm" type="button" onClick={() => void confirmInstagramSent()} disabled={submitting || instagramConfirmed}>
                {instagramConfirmed ? <Check size={15} /> : null}{instagramConfirmed ? "Contacto marcado como enviado" : "Ya envié el mensaje"}
              </button>
              <p>La confirmación de contacto solo se marca cuando tú pulsas el botón; abrir Instagram no se considera un mensaje enviado.</p>
            </div>
          )}
          {message && <p className="checkout-message" role="status">{message}</p>}
          <div className="checkout-actions"><Link className="button button-outline" href="/mi-cuenta#my-orders-title">Ver mis pedidos</Link><Link className="button" href="/productos">Seguir comprando</Link></div>
        </section>
      </main>
    );
  }

  const totalLineCount = lines.reduce((total, line) => total + line.quantity, 0);
  const configuredCountries = [...new Set(zones.map((zone) => zone.country))];
  const selectedCountryQuote = shippingQuote(address, subtotal, zones, shippingSettings);
  const unavailableLineIds = lines.flatMap((line) => {
    const product = productMap.get(line.productId);
    if (!product) return [line.id];
    if (!product.available) return [line.id];
    if (product.fabricMode !== "none") {
      const selectedFabric = fabrics.find((fabric) => fabric.id === line.fabricId);
      if (!selectedFabric || selectedFabric.availabilityState === "out_of_stock"
        || (product.fabricMode === "selected" && !product.compatibleFabricIds.includes(line.fabricId))) return [line.id];
    }
    const selected = parseCustomizations(line.personalization);
    if (product.customizationOptions.some((option) => {
      const optionValue = selected[option.id];
      return option.enabled && option.required
        && (optionValue === undefined || optionValue === "" || (Array.isArray(optionValue) && optionValue.length === 0));
    })) {
      return [line.id];
    }
    return [];
  });

  return (
    <main className="checkout-page">
      <header className="checkout-heading">
        <span className="eyebrow">Finalizar pedido · {totalLineCount} unidades</span>
        <h1>Tramitar tu pedido</h1>
        <p>Sin pagos online. ARIA confirmará disponibilidad, importe y envío contigo.</p>
      </header>
      <ol className="checkout-steps" aria-label="Pasos del pedido">
        {["Datos y dirección", "Tramitación", "Revisar"].map((label, index) => <li className={step === index + 1 ? "active" : step > index + 1 ? "done" : ""} key={label}><span>{step > index + 1 ? <Check size={14} /> : index + 1}</span>{label}</li>)}
      </ol>
      {message && <p className="checkout-message" role="alert">{message}</p>}

      {step === 1 && (
        <form className="checkout-card" onSubmit={continueFromAddress}>
          <div className="checkout-card-heading"><MapPin size={19} /><div><h2>Datos personales y envío</h2><p>El correo se obtiene de tu cuenta y no puede modificarse aquí.</p></div></div>
          <div className="checkout-fields">
            <label>Correo de tu cuenta
              <input value={profile.email} type="email" readOnly aria-readonly="true" />
            </label>
            <label>Nombre y apellidos
              <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} autoComplete="name" minLength={2} maxLength={120} required />
            </label>
            <label>Teléfono
              <input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} type="tel" autoComplete="tel" minLength={6} maxLength={40} required />
            </label>
          </div>
          {addresses.length > 0 && <label className="checkout-address-select">Usar una dirección guardada
            <select value={addressId} onChange={(event) => selectAddress(event.target.value)}>
              <option value="">Introducir otra dirección</option>
              {addresses.map((saved) => <option value={saved.id} key={saved.id}>{saved.recipient_name} · {saved.address_line1}, {saved.city}{saved.is_default ? " · Predeterminada" : ""}</option>)}
            </select>
          </label>}
          <div className="checkout-fields">
            <label className="checkout-field-wide">Calle y número
              <input value={address.address_line1} onChange={(event) => updateAddress("address_line1", event.target.value)} autoComplete="address-line1" minLength={5} maxLength={250} required />
            </label>
            <label className="checkout-field-wide">Piso y puerta <span className="field-optional">(opcional)</span>
              <input value={address.address_line2} onChange={(event) => updateAddress("address_line2", event.target.value)} autoComplete="address-line2" maxLength={120} />
            </label>
            <label>Código postal
              <input value={address.postal_code} onChange={(event) => updateAddress("postal_code", event.target.value)} autoComplete="postal-code" minLength={2} maxLength={20} required />
            </label>
            <label>Localidad
              <input value={address.city} onChange={(event) => updateAddress("city", event.target.value)} autoComplete="address-level2" minLength={2} maxLength={100} required />
            </label>
            <label>Provincia <span className="field-optional">(opcional)</span>
              <input value={address.province} onChange={(event) => updateAddress("province", event.target.value)} autoComplete="address-level1" maxLength={100} />
            </label>
            <label>País
              <input value={address.country} onChange={(event) => updateAddress("country", event.target.value)} autoComplete="country-name" list="shipping-countries" minLength={2} maxLength={100} required />
              <datalist id="shipping-countries">{configuredCountries.map((country) => <option key={country} value={country} />)}</datalist>
            </label>
            <label className="checkout-field-wide">Indicaciones de entrega <span className="field-optional">(opcional)</span>
              <textarea value={address.delivery_instructions} onChange={(event) => updateAddress("delivery_instructions", event.target.value)} rows={2} maxLength={1000} placeholder="Detalles útiles para la entrega" />
            </label>
          </div>
          {zones.length > 0
            ? <p className="checkout-shipping-hint">Zonas configuradas: {zones.map((zone) => zone.name).join(" · ")}. La disponibilidad se confirma al revisar dirección y código postal.</p>
            : <p className="checkout-notice">ARIA aún no ha configurado destinos de envío. Puedes registrar la dirección y el destino quedará pendiente de confirmación; no se presupone que esté disponible.</p>}
          <p className="checkout-shipping-hint">Gastos de envío: {selectedCountryQuote.confirmed ? euro(selectedCountryQuote.cost) : "pendientes de confirmación"}.</p>
          <label className="checkout-save-address"><input type="checkbox" checked={saveAddress} onChange={(event) => setSaveAddress(event.target.checked)} /> Guardar esta dirección en mi perfil para próximos pedidos</label>
          <label className="checkout-notes">Observaciones adicionales <span className="field-optional">(opcional)</span>
            <textarea value={customerNotes} onChange={(event) => setCustomerNotes(event.target.value)} rows={3} maxLength={2000} />
          </label>
          <div className="checkout-actions"><Link href="/carrito" className="button button-outline"><ArrowLeft size={15} /> Volver al carrito</Link><button className="button" type="submit">Continuar <ArrowRight size={15} /></button></div>
        </form>
      )}

      {step === 2 && (
        <form className="checkout-card" onSubmit={continueFromMethod}>
          <div className="checkout-card-heading"><Mail size={19} /><div><h2>¿Cómo quieres tramitarlo?</h2><p>El pedido siempre quedará registrado en ARIA antes de continuar.</p></div></div>
          <div className="checkout-methods">
            <label className={method === "email" ? "selected" : ""}><input type="radio" name="checkoutMethod" value="email" checked={method === "email"} onChange={() => setMethod("email")} /><Mail size={23} /><span><strong>Correo electrónico</strong><small>La web envía la solicitud a ARIA y una confirmación al correo de tu cuenta.</small></span></label>
            <label className={method === "instagram" ? "selected" : ""}><input type="radio" name="checkoutMethod" value="instagram" checked={method === "instagram"} onChange={() => setMethod("instagram")} /><Instagram size={23} /><span><strong>Instagram</strong><small>Prepararemos un mensaje para que lo copies y lo envíes desde Instagram.</small></span></label>
          </div>
          {method === "instagram" && <label className="checkout-notes">Tu usuario de Instagram <span className="field-optional">(opcional)</span>
            <input value={instagramUsername} onChange={(event) => setInstagramUsername(event.target.value)} maxLength={30} placeholder="@tuusuario" autoComplete="username" />
          </label>}
          <div className="checkout-actions"><button className="button button-outline" type="button" onClick={() => setStep(1)}><ArrowLeft size={15} /> Volver</button><button className="button" type="submit">Revisar pedido <ArrowRight size={15} /></button></div>
        </form>
      )}

      {step === 3 && (
        <section className="checkout-card">
          <div className="checkout-card-heading"><Check size={19} /><div><h2>Revisa antes de confirmar</h2><p>No se realizará ningún cobro; el precio definitivo se acuerda con ARIA.</p></div></div>
          <div className="checkout-review">
            {lines.map((line: CartLine) => {
              const product = productMap.get(line.productId);
              if (!product) return <p key={line.id}>Uno de los productos ya no está disponible.</p>;
              const selectedFabric = fabrics.find((fabric) => fabric.id === line.fabricId);
              const fabricName = selectedFabric?.name;
              const needsFabricChange = product.fabricMode !== "none" && (
                !selectedFabric || selectedFabric.availabilityState === "out_of_stock"
                || (product.fabricMode === "selected" && !product.compatibleFabricIds.includes(line.fabricId))
              );
              const customizations = formatCustomizations(product, line.personalization);
              return <article className="checkout-review-item" key={line.id}>
                <Image src={product.image} alt={product.name} width={66} height={66} unoptimized />
                <div><strong>{line.quantity} × {product.name}</strong><span>{[fabricName, line.color, customizations, line.notes].filter(Boolean).join(" · ") || "Sin personalización"}</span>
                  {needsFabricChange && <small className="checkout-item-warning">La tela ya no está disponible. Cámbiala en <Link href="/carrito">tu carrito</Link> antes de confirmar.</small>}
                  {!product.available && <small className="checkout-item-warning">El producto ya no está disponible.</small>}
                </div>
                <b>{euro((product.price + getCustomizationSurcharge(product, line.personalization)) * line.quantity)}</b>
              </article>;
            })}
          </div>
          {unavailableLineIds.length > 0 && <p className="checkout-notice" role="alert">Revisa las opciones de personalización y disponibilidad en <Link href="/carrito">tu carrito</Link> antes de confirmar.</p>}
          <section className="checkout-review-address">
            <h3>Entrega a domicilio</h3>
            <p>{customerName} · {customerPhone}<br />{address.address_line1}{address.address_line2 ? `, ${address.address_line2}` : ""}<br />{[address.postal_code, address.city, address.province, address.country].filter(Boolean).join(", ")}<br />{address.delivery_instructions}</p>
            <p>Correo de la cuenta: <strong>{profile.email}</strong></p>
            {customerNotes && <p>Observaciones: {customerNotes}</p>}
          </section>
          <section className="checkout-review-price">
            <p><span>Subtotal de productos</span><strong>{euro(subtotal)}</strong></p>
            <p><span>Gastos de envío</span><strong>{quote.confirmed ? euro(quote.cost) : "Pendientes de confirmar"}</strong></p>
            <p className="checkout-total"><span>Total orientativo</span><strong>{euro(estimatedTotal)}</strong></p>
          </section>
          <p className="checkout-method-selected">Tramitación: <strong>{method === "email" ? "Correo electrónico" : `Instagram${instagramUsername ? ` · @${instagramUsername.replace(/^@/, "")}` : ""}`}</strong></p>
          <label className="checkout-privacy"><input type="checkbox" checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} /> He leído y acepto la <Link href="/privacidad" target="_blank">política de privacidad</Link>.</label>
          <div className="checkout-actions"><button className="button button-outline" type="button" onClick={() => setStep(2)}><ArrowLeft size={15} /> Volver</button><button className="button" type="button" onClick={() => void confirmOrder()} disabled={submitting || unavailableLineIds.length > 0}>{submitting ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{submitting ? "Registrando…" : "Confirmar solicitud de pedido"}</button></div>
        </section>
      )}
    </main>
  );
}
