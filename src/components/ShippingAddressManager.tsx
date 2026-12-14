"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, LoaderCircle, MapPin, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth-errors";

type Address = {
  id: string;
  recipient_name: string;
  address_line1: string;
  address_line2: string;
  postal_code: string;
  city: string;
  province: string;
  country: string;
  delivery_instructions: string;
  is_default: boolean;
};

type AddressForm = Omit<Address, "id" | "is_default">;

const blankAddress: AddressForm = {
  recipient_name: "",
  address_line1: "",
  address_line2: "",
  postal_code: "",
  city: "",
  province: "",
  country: "",
  delivery_instructions: "",
};

const addressFields: Array<{ key: keyof AddressForm; label: string; required?: boolean; wide?: boolean; maxLength: number }> = [
  { key: "recipient_name", label: "Nombre de quien recibe", required: true, maxLength: 120 },
  { key: "address_line1", label: "Calle y número", required: true, wide: true, maxLength: 250 },
  { key: "address_line2", label: "Piso y puerta", wide: true, maxLength: 120 },
  { key: "postal_code", label: "Código postal", required: true, maxLength: 20 },
  { key: "city", label: "Localidad", required: true, maxLength: 100 },
  { key: "province", label: "Provincia", maxLength: 100 },
  { key: "country", label: "País", required: true, maxLength: 100 },
  { key: "delivery_instructions", label: "Indicaciones de entrega", wide: true, maxLength: 1000 },
];

export function ShippingAddressManager() {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [form, setForm] = useState<AddressForm>(blankAddress);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user }, error: userError } = await createClient().auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado. Inicia sesión de nuevo.");
      const { data, error } = await createClient()
        .from("shipping_addresses")
        .select("id,recipient_name,address_line1,address_line2,postal_code,city,province,country,delivery_instructions,is_default")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false })
        .order("updated_at", { ascending: false });
      if (error) throw error;
      setAddresses(data ?? []);
      setMessage("");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudieron cargar tus direcciones."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const reset = () => {
    setEditingId("");
    setForm(blankAddress);
  };

  const edit = (address: Address) => {
    const { id: _id, is_default: _isDefault, ...values } = address;
    setEditingId(address.id);
    setForm(values);
    setMessage("");
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado. Inicia sesión de nuevo.");
      const values = Object.fromEntries(
        Object.entries(form).map(([key, value]) => [key, value.trim()]),
      ) as AddressForm;
      if (editingId) {
        const { error } = await supabase.from("shipping_addresses")
          .update({ ...values, updated_at: new Date().toISOString() })
          .eq("id", editingId)
          .eq("user_id", user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("shipping_addresses").insert({
          ...values,
          user_id: user.id,
          is_default: addresses.length === 0,
        });
        if (error) throw error;
      }
      reset();
      await load();
      setMessage("Dirección guardada correctamente.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo guardar la dirección."));
    } finally {
      setSaving(false);
    }
  };

  const makeDefault = async (id: string) => {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const { error } = await createClient().rpc("set_default_shipping_address", { p_address_id: id });
      if (error) throw error;
      await load();
      setMessage("Dirección predeterminada actualizada.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cambiar la dirección predeterminada."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (address: Address) => {
    if (saving || !window.confirm(`¿Eliminar la dirección de ${address.recipient_name}?`)) return;
    setSaving(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado. Inicia sesión de nuevo.");
      const { error } = await supabase.from("shipping_addresses")
        .delete()
        .eq("id", address.id)
        .eq("user_id", user.id);
      if (error) throw error;
      if (editingId === address.id) reset();
      await load();
      setMessage("Dirección eliminada.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo eliminar la dirección."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="shipping-address-manager profile-form" id="direcciones">
      <header className="profile-form-head">
        <div><span className="eyebrow">Próximos pedidos</span><h2>Mis direcciones</h2></div>
        {!editingId && <button className="button button-outline" type="button" onClick={() => { setForm(blankAddress); setEditingId("new"); setMessage(""); }}><Plus size={15} /> Añadir dirección</button>}
      </header>
      {message && <p className={message.includes("correctamente") || message.includes("actualizada") || message.includes("eliminada") ? "auth-message" : "profile-error"} role="status">{message}</p>}
      {loading
        ? <p className="profile-loading"><LoaderCircle className="spin" size={18} /> Cargando direcciones…</p>
        : <div className="saved-addresses">
          {addresses.length === 0 && !editingId && <p className="my-orders-empty">Aún no has guardado ninguna dirección de envío.</p>}
          {addresses.map((address) => (
            <article className="saved-address-card" key={address.id}>
              <div><MapPin size={16} /><div><strong>{address.recipient_name}{address.is_default && <span className="address-default-badge">Predeterminada</span>}</strong><span>{[address.address_line1, address.address_line2, address.postal_code, address.city, address.province, address.country].filter(Boolean).join(", ")}</span>{address.delivery_instructions && <small>{address.delivery_instructions}</small>}</div></div>
              <nav aria-label={`Acciones para la dirección de ${address.recipient_name}`}>
                {!address.is_default && <button type="button" onClick={() => void makeDefault(address.id)} disabled={saving}><Check size={14} /> Predeterminada</button>}
                <button type="button" onClick={() => edit(address)} disabled={saving}><Pencil size={14} /> Editar</button>
                <button type="button" onClick={() => void remove(address)} disabled={saving}><Trash2 size={14} /> Eliminar</button>
              </nav>
            </article>
          ))}
        </div>}
      {editingId && <form className="address-edit-form checkout-fields" onSubmit={save}>
        <h3 className="checkout-field-wide">{editingId === "new" ? "Nueva dirección" : "Editar dirección"}</h3>
        {addressFields.map(({ key, label, required, wide, maxLength }) => (
          <label className={wide ? "checkout-field-wide" : ""} key={key}>{label}
            {key === "delivery_instructions"
              ? <textarea rows={2} maxLength={maxLength} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} />
              : <input value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} maxLength={maxLength} required={required} />}
          </label>
        ))}
        <div className="checkout-field-wide address-edit-actions">
          <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />} Guardar</button>
          <button className="button button-outline" type="button" onClick={reset} disabled={saving}><X size={15} /> Cancelar</button>
        </div>
      </form>}
    </section>
  );
}
