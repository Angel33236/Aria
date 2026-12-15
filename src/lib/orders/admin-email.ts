import type { createClient } from "@/lib/supabase/server";
import { renderOrderEmail, sendOrderEmail } from "@/lib/orders/email";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
export type AdminEmailStatus = "sent" | "failed" | "not_sent";

async function finishAdminAttempt(
  supabase: SupabaseServerClient,
  attemptId: string,
  status: "sent" | "failed",
  error: string,
  providerMessageId: string,
) {
  const { error: saveError } = await supabase.rpc("admin_finish_order_email", {
    p_attempt_id: attemptId,
    p_status: status,
    p_error: error,
    p_provider_message_id: providerMessageId,
  });
  if (saveError) {
    console.error("No se pudo guardar el resultado del aviso del pedido.", saveError.message);
  }
}

export async function sendAdminOrderNotification(
  supabase: SupabaseServerClient,
  notificationId: string,
): Promise<{ status: AdminEmailStatus; error?: string }> {
  const { data: attemptId, error: claimError } = await supabase.rpc("admin_claim_order_email", {
    p_notification_id: notificationId,
  });
  if (claimError) return { status: "failed", error: claimError.message };
  if (typeof attemptId !== "string") return { status: "not_sent" };

  const { data: notification, error: notificationError } = await supabase
    .from("order_notifications")
    .select("id,order_id,notification_type,recipient_email")
    .eq("id", notificationId)
    .single();
  if (notificationError) {
    await finishAdminAttempt(supabase, attemptId, "failed", notificationError.message, "");
    return { status: "failed", error: notificationError.message };
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id,reference,customer_name,customer_email,customer_phone,delivery_method,checkout_method,instagram_username,shipping_address,shipping_address_line2,postal_code,city,province,country,delivery_instructions,customer_notes,estimated_total,final_total,shipping_cost,shipping_cost_confirmed,shipping_carrier,tracking_number,tracking_url,created_at,order_items(product_name,product_image_url,unit_price,quantity,line_total,fabric_name,color,personalization,item_notes)")
    .eq("id", notification.order_id)
    .single();
  if (orderError) {
    await finishAdminAttempt(supabase, attemptId, "failed", orderError.message, "");
    return { status: "failed", error: orderError.message };
  }

  const { data: settings, error: settingsError } = await supabase
    .from("business_settings")
    .select("contact_email,instagram_url")
    .eq("id", "main")
    .single();
  if (settingsError) {
    await finishAdminAttempt(supabase, attemptId, "failed", settingsError.message, "");
    return { status: "failed", error: settingsError.message };
  }
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const orderItems = Array.isArray(order.order_items) ? order.order_items : [];
  const content = renderOrderEmail({
    name: order.customer_name,
    email: order.customer_email,
    phone: order.customer_phone,
    reference: order.reference,
    items: orderItems.map((item) => ({
      name: item.product_name,
      image_url: item.product_image_url,
      unit_price: Number(item.unit_price),
      quantity: item.quantity,
      line_total: Number(item.line_total),
      fabric_name: item.fabric_name,
      color: item.color,
      personalization: item.personalization,
      notes: item.item_notes,
    })),
    total: Number(order.estimated_total),
    isAdmin: notification.notification_type === "admin_new_order",
    siteUrl,
    deliveryMethod: order.delivery_method,
    checkoutMethod: order.checkout_method,
    instagramUsername: order.instagram_username,
    shippingAddress: order.shipping_address,
    addressLine2: order.shipping_address_line2,
    postalCode: order.postal_code,
    city: order.city,
    province: order.province,
    country: order.country,
    deliveryInstructions: order.delivery_instructions,
    notes: order.customer_notes,
    notificationType: notification.notification_type,
    createdAt: order.created_at,
    contactEmail: settings.contact_email,
    instagramUrl: settings.instagram_url,
    finalTotal: order.final_total == null ? null : Number(order.final_total),
    shippingCost: Number(order.shipping_cost),
    shippingCostConfirmed: order.shipping_cost_confirmed,
    shippingCarrier: order.shipping_carrier,
    trackingNumber: order.tracking_number,
    trackingUrl: order.tracking_url,
  });
  const subject = notification.notification_type === "admin_new_order"
    ? `Nueva solicitud ${order.reference} · ARIA`
    : `${notification.notification_type.replaceAll("_", " ")} · ${order.reference} · ARIA`;
  const result = await sendOrderEmail({
    to: notification.recipient_email,
    subject,
    html: content,
    replyTo: notification.notification_type === "admin_new_order"
      ? order.customer_email
      : settings.contact_email || undefined,
  });
  await finishAdminAttempt(
    supabase,
    attemptId,
    result.ok ? "sent" : "failed",
    result.ok ? "" : result.error,
    result.ok ? result.messageId : "",
  );
  return result.ok ? { status: "sent" } : { status: "failed", error: result.error };
}
