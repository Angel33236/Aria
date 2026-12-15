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
  contactEmail: string;
  instagramUrl: string;
  finalTotal?: number | null;
  shippingCost?: number;
  shippingCostConfirmed?: boolean;
  shippingCarrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
};

async function sendBrevoEmail(input: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<OrderEmailResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  const senderName = process.env.BREVO_SENDER_NAME?.trim();
  if (!apiKey || !senderEmail || !senderName) {
    return {
      ok: false,
      error: "Falta configurar BREVO_API_KEY, BREVO_SENDER_EMAIL y BREVO_SENDER_NAME.",
    };
  }

  let response: Response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { email: senderEmail, name: senderName },
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
        ...(input.replyTo ? { replyTo: { email: input.replyTo } } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? `No se pudo conectar con Brevo: ${error.message}` : "No se pudo conectar con Brevo.",
    };
  }

  let responseBody: { messageId?: string; message?: string; code?: string } | null = null;
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      const body = parsed as Record<string, unknown>;
      responseBody = {
        ...(typeof body.messageId === "string" ? { messageId: body.messageId } : {}),
        ...(typeof body.message === "string" ? { message: body.message } : {}),
        ...(typeof body.code === "string" ? { code: body.code } : {}),
      };
    }
  } catch {
    responseBody = null;
  }
  if (!response.ok && /unrecogni[sz]ed IP|unauthori[sz]ed IP|authorised_ips/i.test(responseBody?.message ?? "")) {
    return { ok: false, error: "Brevo ha bloqueado la IP de envío. Revisa las IP autorizadas en Seguridad de Brevo y reintenta este aviso." };
  }
  if (!response.ok || !responseBody?.messageId) {
    return {
      ok: false,
      error: responseBody?.message ?? responseBody?.code ?? `Brevo respondió con HTTP ${response.status}.`,
    };
  }
  return { ok: true, messageId: responseBody.messageId };
}

export function sendOrderEmail(input: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<OrderEmailResult> {
  return sendBrevoEmail(input);
}

export function sendWelcomeEmail(toEmail: string, userName: string): Promise<OrderEmailResult> {
  const name = escapeEmailHtml(userName.trim() || "amiga de ARIA");
  const siteUrl = safeHttpsUrl(process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
  const siteLink = siteUrl
    ? `<p><a href="${escapeEmailHtml(siteUrl)}" style="display:inline-block;background:#49363d;color:#fff;padding:12px 18px;text-decoration:none">Visitar ARIA</a></p>`
    : "";

  return sendBrevoEmail({
    to: toEmail,
    subject: "¡Te damos la bienvenida a ARIA!",
    html: `<div style="max-width:620px;margin:0 auto;padding:32px 24px;color:#49363d;font-family:Arial,sans-serif;background:#fffaf8"><div style="background:#f8dce5;padding:20px;margin:-32px -24px 28px"><p style="font-family:Georgia,serif;font-size:28px;font-style:italic;margin:12px 0 6px">Aria</p><p style="color:#806a71;font-size:11px;letter-spacing:2px;margin:0">COSTURA ARTESANAL</p></div><h1 style="font-family:Georgia,serif;font-weight:500">¡Bienvenida a ARIA!</h1><p>Hola, ${name}:</p><p>Gracias por crear tu cuenta y formar parte de ARIA. Nos hace mucha ilusión tenerte aquí y esperamos que encuentres una pieza especial para ti.</p>${siteLink}<p style="color:#806a71;font-size:12px;line-height:1.7">Con cariño,<br>El equipo de ARIA</p></div>`,
  });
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

function safeHttpsUrl(value: string, allowLocalHttp = false): string {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return url.toString();
    if (allowLocalHttp && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) {
      return url.toString();
    }
  } catch {
    return "";
  }
  return "";
}

export function renderOrderEmail(input: OrderEmailContent): string {
  const itemRows = input.items.map((item) => {
    const options = [item.fabric_name, item.color, item.personalization].filter(Boolean).join(" · ");
    const candidateImageUrl = item.image_url.startsWith("/") ? `${input.siteUrl}${item.image_url}` : item.image_url;
    const imageUrl = safeHttpsUrl(candidateImageUrl, true);
    return `<tr><td style="padding:12px 0;border-bottom:1px solid #eadde0">${imageUrl ? `<img src="${escapeEmailHtml(imageUrl)}" alt="${escapeEmailHtml(item.name)}" width="56" height="56" style="display:inline-block;object-fit:cover;vertical-align:middle;margin-right:10px">` : ""}<strong>${escapeEmailHtml(item.name)}</strong>${options ? `<br><span style="color:#806a71">${escapeEmailHtml(options)}</span>` : ""}${item.notes ? `<br><span style="color:#806a71">Nota: ${escapeEmailHtml(item.notes)}</span>` : ""}<br><span style="color:#806a71">Precio unitario: ${item.unit_price.toFixed(2)} €</span></td><td style="padding:12px 0;border-bottom:1px solid #eadde0;text-align:right">${item.quantity} × ${item.unit_price.toFixed(2)} €<br><strong>${item.line_total.toFixed(2)} €</strong></td></tr>`;
  }).join("");
  const statusMessages: Record<string, string> = {
    order_confirmed: "ARIA ha confirmado la disponibilidad de tu pedido.",
    order_preparing: "Tu pedido está en preparación.",
    price_changed: "ARIA ha actualizado el precio definitivo de tu solicitud.",
    ready_to_ship: "Tu pedido está preparado para el envío.",
    order_shipped: "Tu pedido ha sido enviado.",
    order_cancelled: "Tu solicitud ha sido cancelada. Si tienes dudas, contacta con ARIA.",
    order_delivered: "El pedido figura como entregado. Gracias por confiar en ARIA.",
  };
  const methodLabel = input.checkoutMethod === "instagram" ? "Instagram" : "correo electrónico";
  const introduction = input.isAdmin
    ? `Se ha recibido una nueva solicitud de pedido. El cliente ha elegido tramitarla por ${methodLabel}.`
    : input.notificationType === "customer_received"
      ? `<p>Hola, ${escapeEmailHtml(input.name)}:</p><p>¡Muchísimas gracias por realizar tu pedido y confiar en Aria!</p><p>Estamos encantadas de que hayas elegido nuestro pequeño proyecto. Nos hace muchísima ilusión empezar a dar forma a tu pedido y preparar cada detalle con el cariño que merece.</p><p>En un plazo máximo de 24 horas nos pondremos en contacto contigo para confirmar los detalles y gestionar el pago.</p><p>¡Muy pronto tendrás noticias nuestras!</p>`
      : statusMessages[input.notificationType] ?? `Hola ${escapeEmailHtml(input.name)}, hay una actualización de tu solicitud.`;
  const siteUrl = safeHttpsUrl(input.siteUrl, true).replace(/\/+$/, "");
  const action = input.isAdmin
    ? siteUrl ? `<p><a href="${escapeEmailHtml(`${siteUrl}/admin/pedidos?order=${encodeURIComponent(input.reference)}`)}" style="display:inline-block;background:#49363d;color:#fff;padding:12px 18px;text-decoration:none">Abrir solicitud en el panel</a></p>` : ""
    : siteUrl ? `<p><a href="${escapeEmailHtml(`${siteUrl}/mi-cuenta`)}" style="display:inline-block;background:#49363d;color:#fff;padding:12px 18px;text-decoration:none">Consultar mi pedido</a></p>` : "";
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
  const trackingUrl = safeHttpsUrl(input.trackingUrl ?? "");
  const tracking = input.trackingNumber || trackingUrl
    ? `<p><strong>Seguimiento:</strong> ${escapeEmailHtml(input.shippingCarrier ?? "")} ${escapeEmailHtml(input.trackingNumber ?? "")}${trackingUrl ? ` · <a href="${escapeEmailHtml(trackingUrl)}">Consultar envío</a>` : ""}</p>`
    : "";

  const createdAt = new Date(input.createdAt).toLocaleString("es-ES", { timeZone: "Europe/Madrid" });
  const logo = siteUrl ? `<img src="${escapeEmailHtml(`${siteUrl}/img/logo.jpeg`)}" alt="ARIA" width="72" height="72" style="display:block;object-fit:contain">` : "";
  const instagramUrl = safeHttpsUrl(input.instagramUrl);
  const customerIntro = input.notificationType === "customer_received" && !input.isAdmin;
  return `<div style="max-width:620px;margin:0 auto;padding:32px 24px;color:#49363d;font-family:Arial,sans-serif;background:#fffaf8"><div style="background:#f8dce5;padding:20px;margin:-32px -24px 28px">${logo}<p style="font-family:Georgia,serif;font-size:28px;font-style:italic;margin:12px 0 6px">Aria</p><p style="color:#806a71;font-size:11px;letter-spacing:2px;margin:0">COSTURA ARTESANAL</p></div><h1 style="font-family:Georgia,serif;font-weight:500">${input.isAdmin ? "Nueva solicitud" : customerIntro ? "¡Hemos recibido tu pedido!" : "Actualización de tu solicitud"}</h1>${customerIntro ? introduction : `<p>${introduction}</p>`}<p><strong>Número de pedido: ${escapeEmailHtml(input.reference)}</strong><br><span style="color:#806a71">Fecha: ${escapeEmailHtml(createdAt)}</span></p>${customerDetails}<table role="presentation" style="width:100%;border-collapse:collapse">${itemRows}</table><p style="text-align:right"><strong>Subtotal orientativo: ${input.total.toFixed(2)} €</strong></p>${shippingPrice}<p style="text-align:right"><strong>Total orientativo: ${(input.total + (input.shippingCostConfirmed ? input.shippingCost ?? 0 : 0)).toFixed(2)} €</strong></p>${definitivePrice}${tracking}${action}<p style="color:#806a71;font-size:12px;line-height:1.7">Este pedido no está pagado. No se realizan pagos online; ARIA contactará contigo para acordar los detalles y el pago.</p><p style="color:#806a71;font-size:12px;line-height:1.7">¿Tienes dudas? <a href="mailto:${escapeEmailHtml(input.contactEmail)}" style="color:#806a71">${escapeEmailHtml(input.contactEmail)}</a>${instagramUrl ? ` · <a href="${escapeEmailHtml(instagramUrl)}" style="color:#806a71">Instagram de ARIA</a>` : ""}</p>${siteUrl ? `<p style="color:#806a71;font-size:12px"><a href="${escapeEmailHtml(siteUrl)}" style="color:#806a71">Visitar la web</a></p>` : ""}</div>`;
}
