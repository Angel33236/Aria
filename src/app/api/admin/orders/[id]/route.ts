import { NextRequest, NextResponse } from "next/server";
import { requireOrderAdmin } from "@/lib/orders/admin-auth";
import { sendAdminOrderNotification } from "@/lib/orders/admin-email";
import { createClient } from "@/lib/supabase/server";

const orderStatuses = [
  "pending_review",
  "contacting_customer",
  "confirmed",
  "preparing",
  "ready_to_ship",
  "shipped",
  "delivered",
  "cancelled",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAmount(value: unknown, nullable: boolean): number | null | undefined {
  if (nullable && (value === null || value === "")) return null;
  const amount = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return undefined;
  return Math.round(amount * 100) / 100;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Identificador de pedido no válido." }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "La petición no contiene datos válidos." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.status !== "string" || !orderStatuses.includes(body.status as typeof orderStatuses[number])) {
    return NextResponse.json({ error: "Selecciona un estado válido." }, { status: 400 });
  }
  const finalTotal = parseAmount(body.finalTotal, true);
  const shippingCost = parseAmount(body.shippingCost, false);
  const shippingCostConfirmed = body.shippingCostConfirmed;
  const shippingCarrier = typeof body.shippingCarrier === "string" ? body.shippingCarrier.trim() : "";
  const trackingNumber = typeof body.trackingNumber === "string" ? body.trackingNumber.trim() : "";
  const trackingUrl = typeof body.trackingUrl === "string" ? body.trackingUrl.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";
  let validTrackingUrl = true;
  if (trackingUrl) {
    try {
      validTrackingUrl = new URL(trackingUrl).protocol === "https:";
    } catch {
      validTrackingUrl = false;
    }
  }
  if (finalTotal === undefined || shippingCost === undefined || typeof shippingCostConfirmed !== "boolean"
    || shippingCarrier.length > 120 || trackingNumber.length > 120 || trackingUrl.length > 1000
    || !validTrackingUrl || note.length > 4000) {
    return NextResponse.json({ error: "Revisa los importes, el seguimiento HTTPS y la nota interna." }, { status: 400 });
  }

  const supabase = await createClient();
  const authorization = await requireOrderAdmin(supabase);
  if (!authorization.authorized) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }
  const { data, error } = await supabase.rpc("admin_update_order_checkout", {
    p_order_id: id,
    p_status: body.status,
    p_final_total: finalTotal,
    p_shipping_cost: shippingCost,
    p_shipping_cost_confirmed: shippingCostConfirmed,
    p_shipping_carrier: shippingCarrier,
    p_tracking_number: trackingNumber,
    p_tracking_url: trackingUrl,
    p_note: note,
  });
  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "22023" ? 400 : error.code === "42501" ? 403 : 500;
    if (status === 500) console.error("No se pudo actualizar el pedido.", error.message);
    return NextResponse.json({ error: error.message }, { status });
  }
  if (!isRecord(data) || !Array.isArray(data.notification_ids)) {
    console.error("Respuesta inesperada al actualizar el pedido.");
    return NextResponse.json({ error: "El pedido se guardó, pero no se pudo comprobar el estado de las notificaciones." }, { status: 500 });
  }

  const notificationIds = data.notification_ids.filter((notificationId): notificationId is string => typeof notificationId === "string");
  if (body.status === "preparing") {
    const { data: preparingNotification, error: notificationError } = await supabase
      .from("order_notifications")
      .select("id")
      .eq("order_id", id)
      .eq("notification_type", "order_preparing")
      .eq("event_key", "status:preparing")
      .eq("status", "pending")
      .maybeSingle();
    if (notificationError) {
      console.error("No se pudo consultar el aviso de preparación del pedido.", notificationError.message);
      return NextResponse.json({ error: "El pedido se guardó, pero no se pudo comprobar el aviso de preparación." }, { status: 500 });
    }
    if (preparingNotification && !notificationIds.includes(preparingNotification.id)) {
      notificationIds.push(preparingNotification.id);
    }
  }
  const notificationResults = await Promise.all(notificationIds.map((notificationId) => sendAdminOrderNotification(supabase, notificationId)));
  return NextResponse.json({ success: true, notificationResults });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Identificador de pedido no válido." }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "La petición no contiene datos válidos." }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.archived !== "boolean") {
    return NextResponse.json({ error: "Indica si quieres archivar o restaurar el pedido." }, { status: 400 });
  }
  const supabase = await createClient();
  const authorization = await requireOrderAdmin(supabase);
  if (!authorization.authorized) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }
  const { error } = await supabase.rpc("admin_archive_order", {
    p_order_id: id,
    p_archived: body.archived,
  });
  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 500;
    if (status === 500) console.error("No se pudo archivar el pedido.", error.message);
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json({ success: true });
}
