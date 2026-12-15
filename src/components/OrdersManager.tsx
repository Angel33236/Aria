"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, LoaderCircle, Mail, MessageCircle, RefreshCw, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AdminDeleteButton } from "@/components/AdminDeleteButton";
import { ManualOrderForm } from "@/components/ManualOrderForm";
import { euro } from "@/lib/catalog";

const statusLabels: Record<string, string> = {
  pending_review: "Pendiente de revisión",
  contacting_customer: "Contactando con el cliente",
  confirmed: "Confirmado",
  preparing: "En preparación",
  ready_to_ship: "Preparado para enviar",
  shipped: "Enviado",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

type OrderItem = {
  id: string;
  product_name: string;
  product_image_url: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  fabric_name: string;
  color: string;
  personalization: string;
  item_notes: string;
};

type EmailAttempt = { id: string; status: string; error_message: string | null; created_at: string };
type Notification = {
  id: string;
  notification_type: string;
  status: string;
  attempt_count: number;
  last_error: string | null;
  recipient_email: string;
  created_at: string;
  order_email_attempts: EmailAttempt[];
};
type OrderHistory = { id: string; status: string; created_at: string; public_visible: boolean };
type AdminNote = { id: string; note: string; created_at: string };
type OrderRow = {
  id: string;
  reference: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  delivery_method: "shipping";
  checkout_method: "email" | "instagram";
  instagram_username: string;
  instagram_contact_confirmed_at: string | null;
  shipping_address: string;
  shipping_address_line2: string;
  postal_code: string;
  city: string;
  province: string;
  country: string;
  delivery_instructions: string;
  customer_notes: string;
  estimated_total: number;
  final_total: number | null;
  shipping_cost: number;
  shipping_cost_confirmed: boolean;
  shipping_carrier: string;
  tracking_number: string;
  tracking_url: string;
  status: string;
  archived_at: string | null;
  created_at: string;
  order_items: OrderItem[];
  order_status_history: OrderHistory[];
  order_admin_notes: AdminNote[];
  order_notifications: Notification[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
}

export function OrdersManager({ initialOrderReference = "" }: { initialOrderReference?: string }) {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState(initialOrderReference);
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [status, setStatus] = useState("pending_review");
  const [finalTotal, setFinalTotal] = useState("");
  const [shippingCost, setShippingCost] = useState("0");
  const [shippingCostConfirmed, setShippingCostConfirmed] = useState(false);
  const [shippingCarrier, setShippingCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [note, setNote] = useState("");
  const [busyNotification, setBusyNotification] = useState("");
  const supabase = useMemo(() => createClient(), []);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("orders")
      .select("id,reference,customer_name,customer_email,customer_phone,delivery_method,checkout_method,instagram_username,instagram_contact_confirmed_at,shipping_address,shipping_address_line2,postal_code,city,province,country,delivery_instructions,customer_notes,estimated_total,final_total,shipping_cost,shipping_cost_confirmed,shipping_carrier,tracking_number,tracking_url,status,archived_at,created_at,order_items(id,product_name,product_image_url,unit_price,quantity,line_total,fabric_name,color,personalization,item_notes),order_status_history(id,status,created_at,public_visible),order_admin_notes(id,note,created_at),order_notifications(id,notification_type,status,attempt_count,last_error,recipient_email,created_at,order_email_attempts(id,status,error_message,created_at))")
      .order("created_at", { ascending: false });
    if (error) {
      setMessage(`No se pudieron cargar los pedidos: ${error.message}`);
      setLoading(false);
      return;
    }
    const nextOrders = (data ?? []) as OrderRow[];
    setOrders(nextOrders);
    setLoading(false);
    if (initialOrderReference && !selectedId) {
      const match = nextOrders.find((order) => order.reference === initialOrderReference);
      if (match) setSelectedId(match.id);
    }
  }, [initialOrderReference, selectedId, supabase]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel("aria-admin-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, supabase]);

  const selectedOrder = orders.find((order) => order.id === selectedId) ?? null;
  useEffect(() => {
    if (!selectedOrder) return;
    setStatus(selectedOrder.status);
    setFinalTotal(selectedOrder.final_total == null ? "" : String(selectedOrder.final_total));
    setShippingCost(String(selectedOrder.shipping_cost));
    setShippingCostConfirmed(selectedOrder.shipping_cost_confirmed);
    setShippingCarrier(selectedOrder.shipping_carrier);
    setTrackingNumber(selectedOrder.tracking_number);
    setTrackingUrl(selectedOrder.tracking_url);
    setNote("");
  }, [selectedOrder]);

  const visibleOrders = orders.filter((order) => {
    if (!showArchived && order.archived_at) return false;
    if (showArchived && !order.archived_at) return false;
    if (statusFilter !== "all" && order.status !== statusFilter) return false;
    if (dateFilter && order.created_at.slice(0, 10) !== dateFilter) return false;
    const needle = query.trim().toLocaleLowerCase("es");
    return !needle || [order.reference, order.customer_name, order.customer_email, order.instagram_username].some((value) => value.toLocaleLowerCase("es").includes(needle));
  });
  const activeOrders = orders.filter((order) => !order.archived_at);
  const pendingOrders = activeOrders.filter((order) => order.status === "pending_review").length;
  const instagramOrders = activeOrders.filter((order) => order.checkout_method === "instagram").length;
  const shippingUnconfirmed = activeOrders.filter((order) => !order.shipping_cost_confirmed).length;

  const save = async () => {
    if (!selectedOrder || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${selectedOrder.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          finalTotal: finalTotal === "" ? null : Number(finalTotal),
          shippingCost: Number(shippingCost),
          shippingCostConfirmed,
          shippingCarrier,
          trackingNumber,
          trackingUrl,
          note,
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(result) && typeof result.error === "string" ? result.error : "No se pudo guardar el pedido.");
      }
      if (isRecord(result) && Array.isArray(result.notificationResults) && result.notificationResults.some((entry) => isRecord(entry) && entry.status === "failed")) {
        setMessage("El pedido se guardó, pero no se pudo enviar uno o más correos. Revisa el historial de notificaciones.");
      } else {
        setMessage("Pedido actualizado correctamente.");
      }
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el pedido.");
    } finally {
      setSaving(false);
    }
  };

  const archive = async (archived: boolean) => {
    if (!selectedOrder) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${selectedOrder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived }),
      });
      const result: unknown = await response.json();
      if (!response.ok) throw new Error(isRecord(result) && typeof result.error === "string" ? result.error : "No se pudo archivar el pedido.");
      setMessage(archived ? "Pedido archivado." : "Pedido restaurado.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo archivar el pedido.");
    } finally {
      setSaving(false);
    }
  };

  const resend = async (order: OrderRow, notification: Notification) => {
    if (busyNotification) return;
    setBusyNotification(notification.id);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${order.id}/resend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: notification.id }),
      });
      const result: unknown = await response.json();
      if (!response.ok) throw new Error(isRecord(result) && typeof result.error === "string" ? result.error : "No se pudo reenviar el correo.");
      const sendResult = isRecord(result) && isRecord(result.result) ? result.result : null;
      setMessage(sendResult?.status === "sent" ? "Brevo ha aceptado el envío." : typeof sendResult?.error === "string" ? sendResult.error : "No se pudo confirmar el envío. Revisa Correos.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo reenviar el correo.");
    } finally {
      setBusyNotification("");
    }
  };

  return (
    <div className="orders-manager">
      {!creating && <div className="order-create-bar">
        <p>Registra un encargo recibido por correo o Instagram.</p>
        <button className="button" type="button" onClick={() => { setMessage(""); setCreating(true); }}>+ Nuevo pedido</button>
      </div>}
      <div className="orders-summary" aria-label="Resumen de pedidos">
        <div><strong>{activeOrders.length}</strong><span>Solicitudes activas</span></div>
        <div><strong>{pendingOrders}</strong><span>Pendientes de revisión</span></div>
        <div><strong>{instagramOrders}</strong><span>Por Instagram</span></div>
        <div><strong>{shippingUnconfirmed}</strong><span>Envío por confirmar</span></div>
      </div>
      {creating && <ManualOrderForm close={() => setCreating(false)} saved={(id, text) => {
        setCreating(false);
        setQuery("");
        setStatusFilter("all");
        setDateFilter("");
        setShowArchived(false);
        setSelectedId(id);
        setMessage(text);
        void load();
      }} />}
      <div className="orders-toolbar">
        <label className="orders-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar referencia, nombre, correo o Instagram" /></label>
        <label>Estado<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Todos</option>{Object.entries(statusLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label>Fecha<input type="date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} /></label>
        <button className={`orders-archive-toggle${showArchived ? " active" : ""}`} type="button" onClick={() => setShowArchived((value) => !value)}>{showArchived ? "Ver activos" : "Ver archivados"}</button>
        <button className="orders-refresh" type="button" onClick={() => void load()} aria-label="Actualizar pedidos"><RefreshCw size={16} /></button>
      </div>
      {message && <p className="orders-message" role="status">{message}</p>}
      {loading && orders.length === 0
        ? <p className="orders-loading"><LoaderCircle className="spin" size={18} /> Cargando solicitudes…</p>
        : <div className="orders-layout">
          <div className="orders-list">
            {visibleOrders.length === 0
              ? <div className="orders-empty"><span>✦</span><p>{showArchived ? "No hay pedidos archivados." : "Todavía no hay solicitudes que coincidan."}</p></div>
              : visibleOrders.map((order) => (
                <button className={`orders-list-card${selectedId === order.id ? " selected" : ""}`} type="button" key={order.id} onClick={() => setSelectedId(order.id)}>
                  <span className="orders-card-top"><strong>{order.reference}</strong><time>{formatDate(order.created_at)}</time></span>
                  <span className="orders-card-customer">{order.customer_name}</span>
                  <span className="orders-card-products">{order.order_items.map((item) => `${item.quantity} × ${item.product_name}`).join(", ")}</span>
                  <span className="orders-card-bottom"><span className={`order-status status-${order.status}`}>{statusLabels[order.status] ?? order.status}</span><strong>{euro(Number(order.estimated_total))}</strong></span>
                  <span className="orders-card-mail">{order.order_notifications.length === 0 ? "Sin avisos" : order.order_notifications.every((notification) => notification.status === "sent") ? <><Check size={13} /> Avisos enviados</> : <><Mail size={13} /> Revisar avisos</>}</span>
                </button>
              ))}
          </div>

          {selectedOrder && <section className="orders-detail">
            <header className="orders-detail-header">
              <div><span className="eyebrow">Detalle de solicitud</span><h2>{selectedOrder.reference}</h2><p>{formatDate(selectedOrder.created_at)}</p></div>
              <button type="button" className="orders-close" onClick={() => setSelectedId("")} aria-label="Cerrar detalle"><X size={17} /></button>
            </header>
            <section className="orders-detail-section">
              <h3>Cliente</h3>
              <p><strong>{selectedOrder.customer_name}</strong><br /><a href={`mailto:${selectedOrder.customer_email}`}>{selectedOrder.customer_email}</a><br />{selectedOrder.customer_phone}</p>
              <p>Tramitación: {selectedOrder.checkout_method === "instagram" ? "Instagram" : "Correo electrónico"}{selectedOrder.instagram_username && <> · <a href={`https://www.instagram.com/${selectedOrder.instagram_username.replace(/^@/, "")}/`} target="_blank" rel="noreferrer">@{selectedOrder.instagram_username.replace(/^@/, "")}</a></>}{selectedOrder.checkout_method === "instagram" && <><br />{selectedOrder.instagram_contact_confirmed_at ? "La clienta confirmó que envió el mensaje." : "Pendiente de confirmación del mensaje."}</>}</p>
              <div className="orders-contact-actions">
                <a href={`mailto:${selectedOrder.customer_email}?subject=${encodeURIComponent(`Solicitud ${selectedOrder.reference} · ARIA`)}`}><Mail size={14} /> Escribir correo</a>
                {selectedOrder.customer_phone && <a href={`https://wa.me/${selectedOrder.customer_phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>}
              </div>
            </section>
            <section className="orders-detail-section">
              <h3>Productos</h3>
              {selectedOrder.order_items.map((item) => (
                <article className="orders-product-row" key={item.id}>
                  <div><strong>{item.quantity} × {item.product_name}</strong><span>{[item.fabric_name, item.color, item.personalization].filter(Boolean).join(" · ") || "Sin personalización"}</span>{item.item_notes && <small>{item.item_notes}</small>}</div>
                  <strong>{euro(Number(item.line_total))}</strong>
                </article>
              ))}
              <p className="orders-price-line">Orientativo <strong>{euro(Number(selectedOrder.estimated_total))}</strong></p>
            </section>
            <section className="orders-detail-section">
              <h3>Entrega y observaciones</h3>
              <p>Envío · {[selectedOrder.shipping_address, selectedOrder.shipping_address_line2, selectedOrder.postal_code, selectedOrder.city, selectedOrder.province, selectedOrder.country].filter(Boolean).join(", ")}</p>
              {selectedOrder.delivery_instructions && <p>Indicaciones: {selectedOrder.delivery_instructions}</p>}
              {selectedOrder.customer_notes && <p>{selectedOrder.customer_notes}</p>}
            </section>
            <section className="orders-detail-section">
              <h3>Gestionar solicitud</h3>
              <label>Estado<select value={status} onChange={(event) => setStatus(event.target.value)}>{Object.entries(statusLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
              <div className="orders-fields-two">
                <label>Precio definitivo (€)<input type="number" min="0" step="0.01" value={finalTotal} onChange={(event) => setFinalTotal(event.target.value)} placeholder="Aún sin confirmar" /></label>
                <label>Gastos de envío (€)<input type="number" min="0" step="0.01" value={shippingCost} onChange={(event) => setShippingCost(event.target.value)} /></label>
              </div>
              <label className="visibility-toggle"><input type="checkbox" checked={shippingCostConfirmed} onChange={(event) => setShippingCostConfirmed(event.target.checked)} /><span><b>Gastos de envío confirmados</b><small>Si no está marcado, el coste sigue pendiente de acordar con el cliente.</small></span></label>
              <div className="orders-fields-two">
                <label>Transportista<input maxLength={120} value={shippingCarrier} onChange={(event) => setShippingCarrier(event.target.value)} /></label>
                <label>Número de seguimiento<input maxLength={120} value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} /></label>
              </div>
              <label>Enlace de seguimiento<input type="url" maxLength={1000} value={trackingUrl} onChange={(event) => setTrackingUrl(event.target.value)} placeholder="https://" /></label>
              <label>Nota interna<textarea rows={3} maxLength={4000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Solo visible para administradoras." /></label>
              <button className="button orders-save" type="button" onClick={() => void save()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Guardar cambios</button>
              <button className="orders-archive-action" type="button" onClick={() => void archive(!selectedOrder.archived_at)} disabled={saving}>{selectedOrder.archived_at ? "Restaurar pedido" : "Archivar pedido"}</button>
              <AdminDeleteButton key={selectedOrder.id} kind="order" id={selectedOrder.id} confirmation={selectedOrder.reference} disabled={saving || !!busyNotification} onDeleted={() => {
                setOrders(current => current.filter(order => order.id !== selectedOrder.id));
                setSelectedId("");
                setMessage("Pedido " + selectedOrder.reference + " eliminado.");
              }} />
            </section>
            <section className="orders-detail-section">
              <h3>Historial de estados</h3>
              <ol className="orders-timeline">{[...selectedOrder.order_status_history].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((entry) => <li key={entry.id}><span className="orders-timeline-dot" /><div><strong>{statusLabels[entry.status] ?? entry.status}</strong><time>{formatDate(entry.created_at)}</time></div></li>)}</ol>
              {selectedOrder.order_admin_notes.length > 0 && <><h3>Notas internas</h3><ul className="orders-notes">{selectedOrder.order_admin_notes.map((entry) => <li key={entry.id}><p>{entry.note}</p><time>{formatDate(entry.created_at)}</time></li>)}</ul></>}
            </section>
            <section className="orders-detail-section">
              <h3>Correos y avisos</h3>
              {selectedOrder.order_notifications.length === 0
                ? <p>No hay notificaciones registradas.</p>
                : selectedOrder.order_notifications.map((notification) => (
                  <div className="orders-notification" key={notification.id}>
                    <div><strong>{notification.notification_type.replace(/_/g, " ")}</strong><span>{notification.recipient_email} · {notification.status} · {notification.attempt_count} intentos</span>{notification.last_error && <small>{notification.last_error}</small>}{notification.order_email_attempts.map((attempt) => <small key={attempt.id}>Intento {attempt.status} · {formatDate(attempt.created_at)}{attempt.error_message ? ` · ${attempt.error_message}` : ""}</small>)}</div>
                    {(notification.status === "failed" || notification.status === "pending") && notification.attempt_count < 5
                      ? <button type="button" onClick={() => void resend(selectedOrder, notification)} disabled={busyNotification === notification.id || busyNotification !== ""}>{busyNotification === notification.id ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Reintentar</button>
                      : notification.attempt_count >= 5
                        ? <small>Límite de intentos alcanzado</small>
                        : null}
                  </div>
                ))}
            </section>
          </section>}
        </div>}
    </div>
  );
}
