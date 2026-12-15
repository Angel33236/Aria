"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { LoaderCircle, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth-errors";

type Zone = {
  id: string;
  name: string;
  country: string;
  province: string;
  postal_prefixes: string[];
  fee: number | null;
  is_active: boolean;
};
type ZoneForm = Omit<Zone, "id" | "postal_prefixes" | "fee"> & { postal_prefixes: string; fee: string };
const emptyZone: ZoneForm = { name: "", country: "", province: "", postal_prefixes: "", fee: "", is_active: true };

function nullableAmount(value: string) {
  if (!value.trim()) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Introduce un importe válido o deja el campo vacío.");
  return Math.round(amount * 100) / 100;
}

export function ShippingSettingsManager() {
  const [defaultFee, setDefaultFee] = useState("");
  const [freeThreshold, setFreeThreshold] = useState("");
  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneForm, setZoneForm] = useState<ZoneForm>(emptyZone);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [settingsResult, zonesResult] = await Promise.all([
        supabase.from("shipping_settings").select("default_fee,free_shipping_threshold").eq("id", 1).single(),
        supabase.from("shipping_zones").select("id,name,country,province,postal_prefixes,fee,is_active").order("name"),
      ]);
      if (settingsResult.error) throw settingsResult.error;
      if (zonesResult.error) throw zonesResult.error;
      const nextSettings = {
        default_fee: settingsResult.data.default_fee === null ? null : Number(settingsResult.data.default_fee),
        free_shipping_threshold: settingsResult.data.free_shipping_threshold === null ? null : Number(settingsResult.data.free_shipping_threshold),
      };
      setDefaultFee(nextSettings.default_fee === null ? "" : String(nextSettings.default_fee));
      setFreeThreshold(nextSettings.free_shipping_threshold === null ? "" : String(nextSettings.free_shipping_threshold));
      setZones((zonesResult.data ?? []).map((zone) => ({ ...zone, fee: zone.fee === null ? null : Number(zone.fee) })) as Zone[]);
      setMessage("");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cargar la configuración de envíos."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const next = {
        default_fee: nullableAmount(defaultFee),
        free_shipping_threshold: nullableAmount(freeThreshold),
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      };
      const { error } = await supabase.from("shipping_settings").update(next).eq("id", 1);
      if (error) throw error;
      setMessage("Configuración general de envíos guardada.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo guardar la configuración."));
    } finally {
      setSaving(false);
    }
  };

  const saveZone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const postalPrefixes = zoneForm.postal_prefixes.split(",").map((prefix) => prefix.trim()).filter(Boolean);
      if (postalPrefixes.length > 100) throw new Error("Una zona puede tener hasta 100 prefijos postales.");
      const payload = {
        name: zoneForm.name.trim(),
        country: zoneForm.country.trim(),
        province: zoneForm.province.trim(),
        postal_prefixes: postalPrefixes,
        fee: nullableAmount(zoneForm.fee),
        is_active: zoneForm.is_active,
        updated_at: new Date().toISOString(),
      };
      const supabase = createClient();
      const { error } = editingId
        ? await supabase.from("shipping_zones").update(payload).eq("id", editingId)
        : await supabase.from("shipping_zones").insert(payload);
      if (error) throw error;
      setZoneForm(emptyZone);
      setEditingId("");
      await load();
      setMessage("Zona de envío guardada.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo guardar la zona de envío."));
    } finally {
      setSaving(false);
    }
  };

  const editZone = (zone: Zone) => {
    setEditingId(zone.id);
    setZoneForm({
      name: zone.name,
      country: zone.country,
      province: zone.province,
      postal_prefixes: zone.postal_prefixes.join(", "),
      fee: zone.fee === null ? "" : String(zone.fee),
      is_active: zone.is_active,
    });
    setMessage("");
  };

  const deleteZone = async (zone: Zone) => {
    if (saving || !window.confirm(`¿Eliminar la zona «${zone.name}»? Los pedidos ya registrados conservarán sus datos.`)) return;
    setSaving(true);
    setMessage("");
    try {
      const { error } = await createClient().from("shipping_zones").delete().eq("id", zone.id);
      if (error) throw error;
      await load();
      setMessage("Zona eliminada.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo eliminar la zona."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="shipping-settings-manager">
      <p className="admin-manager-intro">No se inventan importes ni destinos. Deja los precios vacíos si el envío debe confirmarse manualmente con cada cliente.</p>
      {message && <p className="manager-message" role="status">{message}</p>}
      {loading ? <p><LoaderCircle className="spin" size={16} /> Cargando configuración…</p> : <>
        <form className="manager-form" onSubmit={saveSettings}>
          <h2>Tarifa general opcional</h2>
          <p>Se usa cuando no hay una zona más específica. Si queda vacía, los gastos se marcan como pendientes.</p>
          <label>Gastos de envío (€)<input type="number" min="0" step="0.01" value={defaultFee} onChange={(event) => setDefaultFee(event.target.value)} placeholder="Pendiente de confirmar" /></label>
          <label>Envío gratuito desde (€)<input type="number" min="0" step="0.01" value={freeThreshold} onChange={(event) => setFreeThreshold(event.target.value)} placeholder="No configurado" /></label>
          <button className="button" type="submit" disabled={saving}><Save size={15} /> Guardar tarifa general</button>
        </form>

        <div className="manager-list">
          <h2>Zonas de envío ({zones.length})</h2>
          {zones.length === 0 && <p>No hay destinos configurados. Hasta entonces, el coste queda pendiente de confirmar.</p>}
          {zones.map((zone) => <article className="manager-list-row" key={zone.id}>
            <div className="manager-row-copy"><b>{zone.name}</b><span>{[zone.country, zone.province, zone.postal_prefixes.join(", ")].filter(Boolean).join(" · ") || "Sin filtros adicionales"}</span><small>{zone.is_active ? "Activa" : "Inactiva"} · {zone.fee === null ? "Coste pendiente" : `${zone.fee.toFixed(2)} €`}</small></div>
            <button type="button" className="icon-button" onClick={() => editZone(zone)} aria-label={`Editar ${zone.name}`}><Pencil size={16} /></button>
            <button type="button" className="icon-button danger" onClick={() => void deleteZone(zone)} aria-label={`Eliminar ${zone.name}`}><Trash2 size={16} /></button>
          </article>)}
        </div>

        <form className="manager-form" onSubmit={saveZone}>
          <h2>{editingId ? "Editar zona" : "Añadir zona"}</h2>
          <label>Nombre para identificarla<input required minLength={2} maxLength={100} value={zoneForm.name} onChange={(event) => setZoneForm({ ...zoneForm, name: event.target.value })} /></label>
          <label>País<input required minLength={2} maxLength={100} value={zoneForm.country} onChange={(event) => setZoneForm({ ...zoneForm, country: event.target.value })} /></label>
          <label>Provincia (opcional)<input maxLength={100} value={zoneForm.province} onChange={(event) => setZoneForm({ ...zoneForm, province: event.target.value })} /></label>
          <label>Prefijos postales separados por comas<input value={zoneForm.postal_prefixes} onChange={(event) => setZoneForm({ ...zoneForm, postal_prefixes: event.target.value })} placeholder="Déjalo vacío para todos los códigos de la zona" /></label>
          <label>Gastos (€)<input type="number" min="0" step="0.01" value={zoneForm.fee} onChange={(event) => setZoneForm({ ...zoneForm, fee: event.target.value })} placeholder="Pendiente de confirmar" /></label>
          <label className="visibility-toggle"><input type="checkbox" checked={zoneForm.is_active} onChange={(event) => setZoneForm({ ...zoneForm, is_active: event.target.checked })} /><span><b>Destino disponible</b><small>Si está desactivado, no se ofrecerá en los cálculos del checkout.</small></span></label>
          <div className="manager-form-actions">
            <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />} {editingId ? "Guardar zona" : "Añadir zona"}</button>
            {editingId && <button className="button button-outline" type="button" onClick={() => { setEditingId(""); setZoneForm(emptyZone); }}><X size={15} /> Cancelar</button>}
          </div>
        </form>
      </>}
    </div>
  );
}
