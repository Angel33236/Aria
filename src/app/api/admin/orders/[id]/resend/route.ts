import { NextRequest, NextResponse } from "next/server";
import { requireOrderAdmin } from "@/lib/orders/admin-auth";
import { sendAdminOrderNotification } from "@/lib/orders/admin-email";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "La petición no contiene datos válidos." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || !("notificationId" in body) || typeof body.notificationId !== "string") {
    return NextResponse.json({ error: "Selecciona una notificación válida." }, { status: 400 });
  }

  const supabase = await createClient();
  const authorization = await requireOrderAdmin(supabase);
  if (!authorization.authorized) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status });
  }
  const { data: notification, error: lookupError } = await supabase
    .from("order_notifications")
    .select("id")
    .eq("id", body.notificationId)
    .eq("order_id", id)
    .maybeSingle();
  if (lookupError) {
    console.error("No se pudo comprobar la notificación seleccionada.", lookupError.message);
    return NextResponse.json({ error: "No se pudo comprobar la notificación." }, { status: 500 });
  }
  if (!notification) return NextResponse.json({ error: "No se encontró esa notificación para este pedido." }, { status: 404 });

  const result = await sendAdminOrderNotification(supabase, notification.id);
  return NextResponse.json({ result });
}
