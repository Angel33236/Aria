import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { renderOrderEmail, sendOrderEmail, type OrderEmailItem } from "@/lib/orders/email";

type OrderSnapshot = {
  id: string;
  reference: string;
  created: boolean;
  email: string;
  customer_name: string;
  customer_phone: string;
  checkout_method: "email" | "instagram";
  instagram_username: string;
  address_line1: string;
  address_line2: string;
  postal_code: string;
  city: string;
  province: string;
  country: string;
  delivery_instructions: string;
  customer_notes: string;
  subtotal: number;
  estimated_total: number;
  shipping_cost: number;
  shipping_cost_confirmed: boolean;
  items: OrderEmailItem[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function isOrderItem(value: unknown): value is OrderEmailItem {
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

function isOrderSnapshot(value: unknown): value is OrderSnapshot {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.reference === "string"
    && typeof value.created === "boolean"
    && typeof value.email === "string"
    && typeof value.customer_name === "string"
    && typeof value.customer_phone === "string"
    && (value.checkout_method === "email" || value.checkout_method === "instagram")
    && typeof value.instagram_username === "string"
    && typeof value.address_line1 === "string"
    && typeof value.address_line2 === "string"
    && typeof value.postal_code === "string"
    && typeof value.city === "string"
    && typeof value.province === "string"
    && typeof value.country === "string"
    && typeof value.delivery_instructions === "string"
    && typeof value.customer_notes === "string"
    && typeof value.subtotal === "number"
    && typeof value.estimated_total === "number"
    && typeof value.shipping_cost === "number"
    && typeof value.shipping_cost_confirmed === "boolean"
    && Array.isArray(value.items)
    && value.items.every(isOrderItem);
}

async function saveEmailResult(
  supabase: Awaited<ReturnType<typeof createClient>>,
  attemptId: string,
  emailToken: string,
  status: "sent" | "failed",
  error: string,
  providerMessageId: string,
) {
  const { error: saveError } = await supabase.rpc("finish_order_email", {
    p_attempt_id: attemptId,
    p_email_token: emailToken,
    p_status: status,
    p_error: error,
    p_provider_message_id: providerMessageId,
  });
  if (saveError) console.error("No se pudo guardar el resultado del correo del pedido.", saveError.message);
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 64_000) {
    return NextResponse.json({ error: "El carrito supera el tamaño permitido." }, { status: 413 });
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "No se pudo validar el origen de la solicitud." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "La petición no contiene datos válidos." }, { status: 400 });
  }
  if (!isRecord(body) || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
    return NextResponse.json({ error: "El carrito debe contener entre 1 y 50 variantes." }, { status: 400 });
  }
  const idempotencyKey = readText(body.idempotencyKey, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return NextResponse.json({ error: "No se pudo validar la solicitud. Vuelve a intentarlo." }, { status: 400 });
  }

  const items = [];
  for (const candidate of body.items) {
    if (!isRecord(candidate)) {
      return NextResponse.json({ error: "Uno de los productos no es válido." }, { status: 400 });
    }
    const productId = readText(candidate.productId, 120);
    const quantity = Number(candidate.quantity);
    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return NextResponse.json({ error: "Revisa las cantidades y los productos del carrito." }, { status: 400 });
    }
    items.push({
      product_id: productId,
      quantity,
      fabric_id: readText(candidate.fabricId, 120),
      color: readText(candidate.color, 100),
      personalization: readText(candidate.personalization, 500),
      notes: readText(candidate.notes, 1000),
    });
  }

  if (!isRecord(body.address)) {
    return NextResponse.json({ error: "Completa una dirección de envío." }, { status: 400 });
  }
  const address = {
    line1: readText(body.address.line1, 250),
    line2: readText(body.address.line2, 120),
    postalCode: readText(body.address.postalCode, 20),
    city: readText(body.address.city, 100),
    province: readText(body.address.province, 100),
    country: readText(body.address.country, 100),
    deliveryInstructions: readText(body.address.deliveryInstructions, 1000),
  };
  const customerName = readText(body.customerName, 120);
  const customerPhone = readText(body.customerPhone, 40);
  const customerNotes = readText(body.customerNotes, 2000);
  const checkoutMethod = readText(body.checkoutMethod, 20);
  const instagramUsername = readText(body.instagramUsername, 30);
  if (customerName.length < 2 || customerPhone.length < 6
    || address.line1.length < 5 || address.postalCode.length < 2
    || address.city.length < 2 || address.country.length < 2
    || customerNotes.length > 2000) {
    return NextResponse.json({ error: "Revisa tus datos de contacto y la dirección de envío." }, { status: 400 });
  }
  if (checkoutMethod !== "email" && checkoutMethod !== "instagram") {
    return NextResponse.json({ error: "Selecciona un método de tramitación." }, { status: 400 });
  }
  if (instagramUsername && !/^@?[A-Za-z0-9._]{1,30}$/.test(instagramUsername)) {
    return NextResponse.json({ error: "El usuario de Instagram no es válido." }, { status: 400 });
  }
  if (body.privacyAccepted !== true) {
    return NextResponse.json({ error: "Debes aceptar la política de privacidad." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) {
    if (userError.name === "AuthSessionMissingError") {
      return NextResponse.json({ error: "Inicia sesión para tramitar tu pedido." }, { status: 401 });
    }
    console.error("No se pudo validar la sesión para tramitar el pedido.", userError.message);
    return NextResponse.json({ error: "No se pudo validar la sesión. Inténtalo de nuevo." }, { status: 503 });
  }
  if (!user?.email) {
    return NextResponse.json({ error: "Tu cuenta necesita un correo electrónico confirmado." }, { status: 401 });
  }

  const emailToken = randomBytes(32).toString("hex");
  const { data, error } = await supabase.rpc("create_authenticated_order", {
    p_idempotency_key: idempotencyKey,
    p_email_token: emailToken,
    p_customer_name: customerName,
    p_customer_phone: customerPhone,
    p_address_line1: address.line1,
    p_address_line2: address.line2,
    p_postal_code: address.postalCode,
    p_city: address.city,
    p_province: address.province,
    p_country: address.country,
    p_delivery_instructions: address.deliveryInstructions,
    p_customer_notes: customerNotes,
    p_checkout_method: checkoutMethod,
    p_instagram_username: instagramUsername,
    p_items: items,
    p_privacy_accepted: true,
  });
  if (error) {
    const status = error.code === "42501" ? 401 : error.code === "P0001" ? 429 : error.code === "22023" ? 400 : 500;
    if (status === 500) console.error("No se pudo guardar el pedido en Supabase.", error.message);
    return NextResponse.json({ error: error.message || "No se pudo guardar el pedido." }, { status });
  }
  if (!isOrderSnapshot(data) || data.email.toLowerCase() !== user.email.toLowerCase()) {
    console.error("Supabase devolvió una respuesta inesperada al guardar el pedido.");
    return NextResponse.json({ error: "No se pudo confirmar el pedido. Contacta con ARIA antes de volver a enviarlo." }, { status: 500 });
  }
  const subtotal = data.items.reduce((total, item) => total + item.line_total, 0);

  const emailStatuses: Record<string, "sent" | "failed" | "not_sent"> = {};
  if (data.created) {
    const { data: settings, error: settingsError } = await supabase
      .from("business_settings")
      .select("contact_email,instagram_url")
      .eq("id", "main")
      .maybeSingle();
    const adminEmail = settings?.contact_email.trim() ?? "";
    if (settingsError) {
      console.error("No se pudo leer el correo de ARIA para notificar el pedido.", settingsError);
    } else if (!adminEmail) {
      console.error("No se pudo leer el correo de ARIA para notificar el pedido.", new Error("La configuración del negocio no tiene correo de contacto."));
    }
    if (!adminEmail) emailStatuses.admin_new_order = "not_sent";
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin).replace(/\/+$/, "");
    const notifications = [
      ...(adminEmail ? [{ type: "admin_new_order", to: adminEmail, replyTo: data.email }] : []),
      { type: "customer_received", to: data.email, replyTo: adminEmail || undefined },
    ];

    for (const notification of notifications) {
      const { data: attemptId, error: claimError } = await supabase.rpc("claim_order_email", {
        p_order_id: data.id,
        p_email_token: emailToken,
        p_notification_type: notification.type,
      });
      if (claimError) {
        console.error(`No se pudo iniciar el correo ${notification.type} del pedido ${data.reference}.`, claimError.message);
        emailStatuses[notification.type] = "failed";
        continue;
      }
      if (typeof attemptId !== "string") {
        emailStatuses[notification.type] = "not_sent";
        continue;
      }
      const result = await sendOrderEmail({
        to: notification.to,
        subject: notification.type === "admin_new_order"
          ? `Nueva solicitud ${data.reference} · ARIA`
          : `Hemos recibido tu solicitud ${data.reference} · ARIA`,
        html: renderOrderEmail({
          name: data.customer_name,
          email: data.email,
          phone: data.customer_phone,
          reference: data.reference,
          items: data.items,
          total: subtotal,
          isAdmin: notification.type === "admin_new_order",
          siteUrl,
          deliveryMethod: "shipping",
          checkoutMethod: data.checkout_method,
          instagramUsername: data.instagram_username,
          shippingAddress: data.address_line1,
          addressLine2: data.address_line2,
          postalCode: data.postal_code,
          city: data.city,
          province: data.province,
          country: data.country,
          deliveryInstructions: data.delivery_instructions,
          notes: data.customer_notes,
          notificationType: notification.type,
          createdAt: new Date().toISOString(),
          contactEmail: adminEmail,
          instagramUrl: settings?.instagram_url ?? "",
          finalTotal: null,
          shippingCost: data.shipping_cost,
          shippingCostConfirmed: data.shipping_cost_confirmed,
        }),
        replyTo: notification.replyTo || undefined,
      });
      await saveEmailResult(
        supabase,
        attemptId,
        emailToken,
        result.ok ? "sent" : "failed",
        result.ok ? "" : result.error,
        result.ok ? result.messageId : "",
      );
      emailStatuses[notification.type] = result.ok ? "sent" : "failed";
    }
  }

  return NextResponse.json({
    order: {
      id: data.id,
      reference: data.reference,
      created: data.created,
      email: data.email,
      customerName: data.customer_name,
      customerPhone: data.customer_phone,
      checkoutMethod: data.checkout_method,
      instagramUsername: data.instagram_username,
      address: {
        line1: data.address_line1,
        line2: data.address_line2,
        postalCode: data.postal_code,
        city: data.city,
        province: data.province,
        country: data.country,
        deliveryInstructions: data.delivery_instructions,
      },
      customerNotes: data.customer_notes,
      subtotal,
      estimatedTotal: data.estimated_total,
      shippingCost: data.shipping_cost,
      shippingCostConfirmed: data.shipping_cost_confirmed,
      items: data.items,
    },
    emailStatuses,
    emailConfigurationMissing: !process.env.BREVO_API_KEY || !process.env.BREVO_SENDER_EMAIL || !process.env.BREVO_SENDER_NAME,
  });
}
