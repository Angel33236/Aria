"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, Mail, RefreshCw, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type EmailAttempt = {
  id: string;
  status: string;
  error_message: string | null;
  created_at: string;
};

type EmailRecord = {
  id: string;
  order_id: string;
  notification_type: string;
  recipient_email: string;
  status: "pending" | "sending" | "sent" | "failed";
  attempt_count: number;
  last_error: string | null;
  created_at: string;
  orders: { reference: string } | null;
  order_email_attempts: EmailAttempt[];
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
}

const emailStates = new Map([["pending", "Pendiente"], ["sending", "Enviando"], ["sent", "Enviado"], ["failed", "Fallido"]]);

export function EmailManager() {
  const supabase = useMemo(() => createClient(), []);
  const [records, setRecords] = useState<EmailRecord[]>([]);
  const recordsRef = useRef<EmailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(async (append = false) => {
    const offset = append ? recordsRef.current.length : 0;
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const { data, error } = await supabase
        .from("order_notifications")
        .select("id,order_id,notification_type,recipient_email,status,attempt_count,last_error,created_at,orders(reference),order_email_attempts(id,status,error_message,created_at)")
        .order("created_at", { ascending: false })
        .range(offset, offset + 49);
      if (error) throw error;
      const next = (data ?? []) as unknown as EmailRecord[];
      const combined = append ? [...recordsRef.current, ...next] : next;
      recordsRef.current = combined;
      setRecords(combined);
      setHasMore(next.length === 50);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron cargar los correos.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  const resend = async (record: EmailRecord) => {
    if (busyId || (record.status !== "failed" && record.status !== "pending") || record.attempt_count >= 5) return;
    setBusyId(record.id);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${record.order_id}/resend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: record.id }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const reason = typeof result === "object" && result !== null && "error" in result && typeof result.error === "string"
          ? result.error
          : "No se pudo reenviar el correo.";
        throw new Error(reason);
      }
      await load();
      const attempt = result && typeof result === "object" && "result" in result ? result.result : null;
      if (attempt && typeof attempt === "object" && "status" in attempt && attempt.status === "sent") {
        setMessage("Brevo ha aceptado el envío. La entrega en la bandeja de entrada aún no está confirmada.");
      } else {
        setMessage(attempt && typeof attempt === "object" && "error" in attempt && typeof attempt.error === "string"
          ? attempt.error : "No se ha confirmado el envío. Revisa el historial antes de reintentar.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo reenviar el correo.");
    } finally {
      setBusyId("");
    }
  };

  const visibleRecords = records.filter((record) => {
    if (statusFilter !== "all" && record.status !== statusFilter) return false;
    const query = search.trim().toLocaleLowerCase("es");
    return !query || [
      record.recipient_email,
      record.notification_type,
      record.orders?.reference ?? "",
    ].some((value) => value.toLocaleLowerCase("es").includes(query));
  });

  return (
    <div className="email-manager">
      <p className="admin-manager-intro">Consulta los avisos de pedidos y reintenta los envíos pendientes o fallidos. Los reintentos están limitados a cinco por correo.</p>
      {records.some(record => record.status === "failed" && /IP address|IP de envío/i.test(record.last_error ?? "")) && (
        <p className="manager-message">Brevo bloqueó una IP de envío. <a href="https://app.brevo.com/security/authorised_ips" target="_blank" rel="noreferrer">Revisar IP autorizadas</a>. Autoriza solo los intentos reconocidos de ARIA.</p>
      )}
      <div className="manager-toolbar">
        <label className="manager-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Buscar pedido, destinatario o tipo" placeholder="Pedido, destinatario o tipo" /></label>
        <label>Estado<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Todos</option><option value="pending">Pendiente</option><option value="sending">Enviando</option><option value="sent">Enviado</option><option value="failed">Fallido</option></select></label>
        <button className="button button-outline button-small" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Actualizar</button>
      </div>
      {message && <p className="manager-message" role="status">{message}</p>}
      {loading ? <p className="manager-loading"><LoaderCircle className="spin" size={17} /> Cargando correos…</p> : visibleRecords.length ? (
        <div className="manager-list">
          {visibleRecords.map((record) => (
            <article className="email-record" key={record.id}>
              <Mail size={18} />
              <div className="manager-row-copy">
                <b>{record.orders?.reference ?? "Pedido no disponible"} · {record.notification_type.replace(/_/g, " ")}</b>
                <span>{record.recipient_email} · {formatDate(record.created_at)}</span>
                <span>Estado: {emailStates.get(record.status) ?? record.status} · {record.attempt_count}/5 intentos</span>
                {record.last_error && <small className="email-error">{record.last_error}</small>}
                {record.order_email_attempts.map((attempt) => (
                  <small key={attempt.id}>Intento {emailStates.get(attempt.status) ?? attempt.status} · {formatDate(attempt.created_at)}{attempt.error_message ? ` · ${attempt.error_message}` : ""}</small>
                ))}
              </div>
              {(record.status === "failed" || record.status === "pending") && record.attempt_count < 5 && (
                <button className="button button-outline button-small" type="button" onClick={() => void resend(record)} disabled={busyId !== ""}>
                  {busyId === record.id ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Reintentar
                </button>
              )}
              {record.attempt_count >= 5 && <span className="email-retry-limit">Límite alcanzado</span>}
            </article>
          ))}
        </div>
      ) : <div className="empty-state"><span>✦</span><p>{records.length ? "No hay correos que coincidan con el filtro." : "Aún no hay correos registrados."}</p></div>}
      {!loading && hasMore && <button className="button button-outline" type="button" onClick={() => void load(true)} disabled={loadingMore}>{loadingMore ? <LoaderCircle className="spin" size={15} /> : null} Cargar más correos</button>}
    </div>
  );
}
