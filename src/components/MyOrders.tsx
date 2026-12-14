import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { euro } from "@/lib/catalog";

const statusLabels: Record<string, string> = {
  pending_review: "Pendiente de revisión",
  contacting_customer: "Contactando contigo",
  confirmed: "Confirmado",
  preparing: "En preparación",
  ready_to_ship: "Preparado para enviar",
  shipped: "Enviado",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("es-ES", { dateStyle: "long" });
}

export async function MyOrders() {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) throw new Error(`No se pudo validar la sesión para consultar tus pedidos: ${userError.message}`);
  if (!user) return null;

  const { data: orders, error } = await supabase
    .from("orders")
    .select("id,reference,status,created_at,delivery_method,shipping_address,shipping_address_line2,postal_code,city,province,country,estimated_total,final_total,shipping_cost,shipping_cost_confirmed,shipping_carrier,tracking_number,tracking_url,checkout_method,instagram_contact_confirmed_at,order_items(id,product_name,product_image_url,unit_price,quantity,line_total,fabric_name,color,personalization),order_status_history(id,status,created_at,public_visible)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`No se pudieron cargar tus pedidos: ${error.message}`);

  return (
    <section className="my-orders" id="mis-pedidos" aria-labelledby="my-orders-title">
      <span className="eyebrow">Seguimiento</span>
      <h2 id="my-orders-title">Mis pedidos</h2>
      {!orders?.length
        ? <p className="my-orders-empty">Cuando envíes una solicitud con esta cuenta, podrás seguir su estado aquí.</p>
        : <div className="my-orders-list">{orders.map((order) => {
          const history = (order.order_status_history ?? [])
            .filter((entry) => entry.public_visible)
            .sort((a, b) => a.created_at.localeCompare(b.created_at));
          const total = order.final_total == null ? Number(order.estimated_total) : Number(order.final_total);
          return (
            <article className="my-order-card" key={order.id}>
              <header className="my-order-header">
                <div><span className="eyebrow">{order.reference}</span><time>{formatDate(order.created_at)}</time></div>
                <span className={`order-status status-${order.status}`}>{statusLabels[order.status] ?? order.status}</span>
              </header>
              <div className="my-order-products">{(order.order_items ?? []).map((item) => (
                <div className="my-order-product" key={item.id}>
                  <Image src={item.product_image_url || "/img/logo.jpeg"} alt={item.product_name} width={66} height={66} unoptimized />
                  <div><strong>{item.quantity} × {item.product_name}</strong><span>{[item.fabric_name, item.color, item.personalization].filter(Boolean).join(" · ") || "Sin personalización"}</span></div>
                  <b>{euro(Number(item.line_total))}</b>
                </div>
              ))}</div>
              <div className="my-order-delivery">
                <strong>Entrega</strong>
                <span>Envío · {[order.shipping_address, order.shipping_address_line2, order.postal_code, order.city, order.province, order.country].filter(Boolean).join(", ")}</span>
              </div>
              <div className="my-order-total">
                <span>{order.final_total == null ? "Precio orientativo" : "Precio definitivo"}: <strong>{euro(total)}</strong></span>
                <span>Envío: <strong>{order.shipping_cost_confirmed ? euro(Number(order.shipping_cost)) : "Pendiente de confirmar"}</strong></span>
              </div>
              {order.checkout_method === "instagram" && <p className="my-order-contact-status">{order.instagram_contact_confirmed_at ? "Has confirmado el envío del mensaje por Instagram." : "Recuerda enviar tu mensaje por Instagram para continuar con la solicitud."}</p>}
              {(order.tracking_number || order.tracking_url) && <p className="my-order-tracking">Seguimiento: {order.shipping_carrier} {order.tracking_number} {order.tracking_url && <a href={order.tracking_url} target="_blank" rel="noreferrer">Consultar envío</a>}</p>}
              {history.length > 0 && <ol className="orders-timeline">{history.map((entry) => (
                <li key={entry.id}><span className="orders-timeline-dot" /><div><strong>{statusLabels[entry.status] ?? entry.status}</strong><time>{formatDate(entry.created_at)}</time></div></li>
              ))}</ol>}
            </article>
          );
        })}</div>}
      <p className="my-orders-contact">¿Tienes alguna duda? <a href="mailto:aria.costuraa@gmail.com">Contacta con ARIA</a>.</p>
    </section>
  );
}
