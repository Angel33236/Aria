export type OrderEmailResult =
  | { ok: true; messageId: string }
  | { ok: false; error: string };

export type OrderEmailItem = {
  name: string;
  image_url: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  fabric_name: string;
  color: string;
  personalization: string;
  notes: string;
};

export type OrderEmailContent = {
  name: string;
  email: string;
  phone: string;
  reference: string;
  items: OrderEmailItem[];
  total: number;
  isAdmin: boolean;
  siteUrl: string;
  deliveryMethod: string;
  checkoutMethod: "email" | "instagram";
  instagramUsername: string;
  shippingAddress: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  province: string;
  country: string;
  deliveryInstructions: string;
  notes: string;
  notificationType: string;
  createdAt: string;
  finalTotal?: number | null;
  shippingCost?: number;
  shippingCostConfirmed?: boolean;
  shippingCarrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
};

export async function sendOrderEmail(input: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<OrderEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ORDER_FROM_EMAIL;
  if (!apiKey || !from) {
    return {
      ok: false,
      error: "Falta configurar RESEND_API_KEY y ORDER_FROM_EMAIL para enviar correos.",
    };
  }

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "No se pudo conectar con Resend.",
    };
  }

  const responseBody = await response.json().catch(() => null) as { id?: string; message?: string } | null;
  if (!response.ok || !responseBody?.id) {
    return {
      ok: false,
      error: responseBody?.message ?? `Resend respondió con HTTP ${response.status}.`,
    };
  }
  return { ok: true, messageId: responseBody.id };
}

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

export function renderOrderEmail(input: OrderEmailContent): string {
  const itemRows = input.items.map((item) => {
    const options = [item.fabric_name, item.color, item.personalization].filter(Boolean).join(" · ");
    const imageUrl = item.image_url.startsWith("/") ? `${input.siteUrl}${item.image_url}` : item.image_url;
    return `<tr><td style="padding:12px 0;border-bottom:1px solid #eadde0">${imageUrl ? `<img src="${escapeEmailHtml(imageUrl)}" alt="" width="56" height="56" style="object-fit:cover;vertical-align:middle;margin-right:10px">` : ""}<strong>${escapeEmailHtml(item.name)}</strong>${options ? `<br><span style="color:#806a71">${escapeEmailHtml(options)}</span>` : ""}${item.notes ? `<br><span style="color:#806a71">Nota: ${escapeEmailHtml(item.notes)}</span>` : ""}</td><td style="padding:12px 0;border-bottom:1px solid #eadde0;text-align:right">${item.quantity} × ${item.unit_price.toFixed(2)} €</td></tr>`;
  }).join("");
  const statusMessages: Record<string, string> = {
    order_confirmed: "ARIA ha confirmado la disponibilidad de tu pedido.",
    price_changed: "ARIA ha actualizado el precio definitivo de tu solicitud.",
    ready_for_pickup: "Tu pedido está listo para recoger. Contacta con ARIA para acordar la recogida.",
    order_shipped: "Tu pedido ha sido enviado.",
    order_cancelled: "Tu solicitud ha sido cancelada. Si tienes dudas, contacta con ARIA.",
    order_delivered: "El pedido figura como entregado. Gracias por confiar en ARIA.",
  };
  const methodLabel = input.checkoutMethod === "instagram" ? "Instagram" : "correo electrónico";
  const introduction = input.isAdmin
    ? `Se ha recibido una nueva solicitud de pedido. El cliente ha elegido tramitarla por ${methodLabel}.`
    : input.notificationType === "customer_received"
      ? `Hola ${escapeEmailHtml(input.name)}, hemos recibido tu solicitud.`
      : statusMessages[input.notificationType] ?? `Hola ${escapeEmailHtml(input.name)}, hay una actualización de tu solicitud.`;
  const action = input.isAdmin
    ? `<p><a href="${input.siteUrl}/admin/pedidos?order=${encodeURIComponent(input.reference)}" style="display:inline-block;background:#49363d;color:#fff;padding:12px 18px;text-decoration:none">Abrir solicitud en el panel</a></p>`
    : input.notificationType === "customer_received"
      ? "<p>Esta solicitud no implica ningún pago ni confirma definitivamente el pedido. ARIA confirmará la disponibilidad, el precio final y las condiciones de entrega.</p>"
      : "";
  const delivery = input.deliveryMethod === "shipping"
    ? `Envío · ${[input.shippingAddress, input.addressLine2, input.postalCode, input.city, input.province, input.country].filter(Boolean).map(escapeEmailHtml).join(", ")}`
    : "Método de entrega no disponible";
  const customerDetails = input.isAdmin
    ? `<h2 style="font-family:Georgia,serif">Datos de contacto</h2><p>${escapeEmailHtml(input.name)}<br><a href="mailto:${escapeEmailHtml(input.email)}">${escapeEmailHtml(input.email)}</a><br>${escapeEmailHtml(input.phone)}</p><p><strong>Tramitación:</strong> ${methodLabel}${input.instagramUsername ? ` · @${escapeEmailHtml(input.instagramUsername.replace(/^@/, ""))}` : ""}</p><p><strong>Entrega:</strong> ${delivery}</p>${input.deliveryInstructions ? `<p><strong>Indicaciones:</strong> ${escapeEmailHtml(input.deliveryInstructions)}</p>` : ""}${input.notes ? `<p><strong>Observaciones:</strong> ${escapeEmailHtml(input.notes)}</p>` : ""}`
    : "";
  const definitivePrice = input.finalTotal == null
    ? ""
    : `<p><strong>Precio definitivo de los productos: ${input.finalTotal.toFixed(2)} €${input.shippingCostConfirmed ? ` + ${input.shippingCost?.toFixed(2) ?? "0.00"} € de envío` : " · envío pendiente de confirmar"}</strong></p>`;
  const shippingPrice = input.shippingCostConfirmed
    ? `<p>Gastos de envío: ${input.shippingCost?.toFixed(2) ?? "0.00"} €</p>`
    : "<p>Gastos de envío: pendientes de confirmar.</p>";
  const tracking = input.trackingNumber || input.trackingUrl
    ? `<p><strong>Seguimiento:</strong> ${escapeEmailHtml(input.shippingCarrier ?? "")} ${escapeEmailHtml(input.trackingNumber ?? "")}${input.trackingUrl ? ` · <a href="${escapeEmailHtml(input.trackingUrl)}">Consultar envío</a>` : ""}</p>`
    : "";

  const createdAt = new Date(input.createdAt).toLocaleString("es-ES", { timeZone: "Europe/Madrid" });
  return `<div style="max-width:620px;margin:0 auto;padding:32px 24px;color:#49363d;font-family:Arial,sans-serif;background:#fffaf8"><p style="margin:0 0 8px"><img src="${input.siteUrl}/img/logo.jpeg" alt="ARIA" width="72" height="72" style="object-fit:contain"></p><p style="font-family:Georgia,serif;font-size:28px;font-style:italic;margin:0 0 6px">Aria</p><p style="color:#a7838d;font-size:11px;letter-spacing:2px;margin:0 0 28px">COSTURA ARTESANAL</p><h1 style="font-family:Georgia,serif;font-weight:500">${input.isAdmin ? "Nueva solicitud" : input.notificationType === "customer_received" ? "Gracias por escribirnos" : "Actualización de tu solicitud"}</h1><p>${introduction}</p><p><strong>Referencia: ${escapeEmailHtml(input.reference)}</strong><br><span style="color:#806a71">Fecha: ${escapeEmailHtml(createdAt)}</span></p>${customerDetails}<table style="width:100%;border-collapse:collapse">${itemRows}</table><p style="text-align:right"><strong>Subtotal orientativo: ${input.total.toFixed(2)} €</strong></p>${shippingPrice}<p style="text-align:right"><strong>Total orientativo: ${(input.total + (input.shippingCostConfirmed ? input.shippingCost ?? 0 : 0)).toFixed(2)} €</strong></p>${definitivePrice}${tracking}${action}<p style="color:#806a71;font-size:12px">ARIA Costura Artesanal · <a href="${input.siteUrl}" style="color:#806a71">Visitar la web</a></p></div>`;
}
