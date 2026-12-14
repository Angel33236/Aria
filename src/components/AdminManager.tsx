"use client";

import Image from "next/image";
import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";
import { ImagePlus, LoaderCircle, Pencil, Save, Trash2, X } from "lucide-react";
import { authErrorMessage } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";
import { ShippingSettingsManager } from "@/components/ShippingSettingsManager";

type ProductRow = {
  id: string;
  name: string;
  category: string;
  price: number;
  image_url: string;
  tone: string;
  description: string;
  keywords: string[];
  available: boolean;
  published: boolean;
  sort_order: number;
};

type FabricRow = {
  id: string;
  name: string;
  detail: string;
  image_url: string;
  color: string;
  published: boolean;
  sort_order: number;
};

type CreationRow = {
  id: string;
  title: string;
  description: string;
  photo_url: string;
  published: boolean;
  sort_order: number;
};

type AdminSection = "productos" | "telas" | "creaciones" | "configuracion" | "envios" | "usuarios";

const slugify = (value: string) => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

async function uploadMedia(file: File, userId: string, bucket: "catalog-media", kind: string) {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
  const path = `${userId}/${kind}-${Date.now()}-${safeName}`;
  const supabase = createClient();
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

async function removeOwnedMedia(url: string, bucket: "catalog-media", userId: string) {
  const marker = `/${bucket}/`;
  const markerIndex = url.indexOf(marker);
  if (markerIndex < 0) return;
  const path = decodeURIComponent(url.slice(markerIndex + marker.length));
  if (!path.startsWith(`${userId}/`)) {
    throw new Error("No se eliminó la imagen porque no pertenece a tu carpeta.");
  }
  const { error } = await createClient().storage.from(bucket).remove([path]);
  if (error) throw error;
}

function ImagePicker({ preview, onChange }: { preview: string; onChange: (file: File | null) => void }) {
  const select = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      onChange(null);
      event.target.value = "";
      return;
    }
    onChange(file);
  };

  return (
    <label className="manager-image-picker">
      {preview
        ? <Image src={preview} alt="Vista previa" width={180} height={135} unoptimized />
        : <><ImagePlus size={20} /><span>Elegir fotografía (máx. 5 MB)</span></>}
      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={select} />
    </label>
  );
}

export function AdminManager({ section }: { section: AdminSection }) {
  const labels: Record<AdminSection, string> = {
    productos: "Productos",
    telas: "Telas",
    creaciones: "Nuestro taller",
    configuracion: "Información pública",
    envios: "Envíos",
    usuarios: "Usuarios registrados",
  };

  return (
    <section className="admin-manager">
      <span className="eyebrow">Gestión ARIA</span>
      <h1>{labels[section]}</h1>
      {section === "productos" && <ProductManager />}
      {section === "telas" && <FabricManager />}
      {section === "creaciones" && <CreationManager />}
      {section === "configuracion" && <BusinessSettingsManager />}
      {section === "envios" && <ShippingSettingsManager />}
      {section === "usuarios" && <UsersManager />}
    </section>
  );
}

function ProductManager() {
  const blank = (): Omit<ProductRow, "id"> & { id: string } => ({
    id: "",
    name: "",
    category: "",
    price: 0,
    image_url: "",
    tone: "",
    description: "",
    keywords: [],
    available: true,
    published: true,
    sort_order: 0,
  });
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await createClient().from("products").select("*").order("sort_order", { ascending: true });
      if (error) throw error;
      setRows((data ?? []) as ProductRow[]);
      setMessage("");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cargar el catálogo. Aplica las migraciones de Supabase."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const reset = () => {
    setForm(blank());
    setFile(null);
    setPreview("");
  };

  const pickFile = (selected: File | null) => {
    if (!selected) {
      setMessage("La imagen debe ser válida y pesar menos de 5 MB.");
      return;
    }
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
    setMessage("");
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!form.name.trim() || !form.category.trim() || form.price < 0) {
      setMessage("Completa el nombre, la categoría y un precio válido.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const id = form.id || slugify(form.name);
      if (!id) throw new Error("Escribe un nombre válido para generar el identificador del producto.");

      const oldImage = rows.find((row) => row.id === form.id)?.image_url ?? "";
      const imageUrl = file ? await uploadMedia(file, user.id, "catalog-media", "product") : form.image_url;
      const { error } = await supabase.from("products").upsert({
        ...form,
        id,
        name: form.name.trim(),
        category: form.category.trim(),
        price: Number(form.price),
        image_url: imageUrl,
        tone: form.tone.trim(),
        description: form.description.trim(),
        keywords: form.keywords,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;

      let cleanupWarning = "";
      if (file && oldImage) {
        try {
          await removeOwnedMedia(oldImage, "catalog-media", user.id);
        } catch (error) {
          cleanupWarning = ` El producto se guardó, pero no se pudo retirar la imagen anterior: ${authErrorMessage(error, "revisa el almacenamiento.")}`;
        }
      }
      reset();
      await load();
      setMessage(cleanupWarning || "Producto guardado correctamente.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo guardar el producto."));
    } finally {
      setSaving(false);
    }
  };

  const edit = (row: ProductRow) => {
    setForm({ ...row, price: Number(row.price), keywords: row.keywords ?? [] });
    setFile(null);
    setPreview(row.image_url);
    setMessage("");
  };

  const remove = async (row: ProductRow) => {
    if (!window.confirm(`¿Eliminar «${row.name}» del catálogo?`)) return;
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const { error } = await supabase.from("products").delete().eq("id", row.id);
      if (error) throw error;
      let cleanupWarning = "";
      try {
        await removeOwnedMedia(row.image_url, "catalog-media", user.id);
      } catch (error) {
        cleanupWarning = ` Producto eliminado, pero no se pudo retirar su imagen: ${authErrorMessage(error, "revisa el almacenamiento.")}`;
      }
      await load();
      setMessage(cleanupWarning || "Producto eliminado.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo eliminar el producto."));
    }
  };

  return (
    <>
      <p className="admin-manager-intro">Edita lo que aparece en el catálogo público. Los cambios se guardan en Supabase.</p>
      <form className="manager-form" onSubmit={save}>
        <div className="manager-form-heading"><h2>{form.id ? "Editar producto" : "Añadir producto"}</h2>{form.id && <button className="icon-button" type="button" onClick={reset} aria-label="Cancelar edición"><X size={17} /></button>}</div>
        <div className="manager-form-grid">
          <label>Nombre<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={100} /></label>
          <label>Categoría<input required value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} maxLength={80} /></label>
          <label>Precio (€)<input type="number" min="0" step="0.01" required value={form.price} onChange={(event) => setForm({ ...form, price: Number(event.target.value) })} /></label>
          <label>Color o variante<input value={form.tone} onChange={(event) => setForm({ ...form, tone: event.target.value })} maxLength={100} /></label>
          <label className="manager-wide">Descripción<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={1000} /></label>
          <label className="manager-wide">Palabras clave (separadas por comas)<input value={form.keywords.join(", ")} onChange={(event) => setForm({ ...form, keywords: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} /></label>
          <ImagePicker preview={preview} onChange={pickFile} />
          <div className="manager-checkboxes">
            <label><input type="checkbox" checked={form.available} onChange={(event) => setForm({ ...form, available: event.target.checked })} /> Disponible por encargo</label>
            <label><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /> Publicado en la web</label>
          </div>
        </div>
        <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar producto"}</button>
      </form>
      {message && <p className="manager-message" role="status" aria-live="polite">{message}</p>}
      <div className="manager-list">
        <h2>Productos ({rows.length})</h2>
        {loading ? <p><LoaderCircle className="spin" size={16} /> Cargando…</p> : rows.length ? rows.map((row) => (
          <article className="manager-list-row" key={row.id}>
            {row.image_url ? <Image src={row.image_url} alt="" width={76} height={64} unoptimized /> : <div className="manager-image-empty"><ImagePlus size={18} /></div>}
            <div className="manager-row-copy"><b>{row.name}</b><span>{row.category} · {Number(row.price).toFixed(2)} € · {row.published ? "Publicado" : "Oculto"}</span></div>
            <button type="button" className="icon-button" onClick={() => edit(row)} aria-label={`Editar ${row.name}`}><Pencil size={16} /></button>
            <button type="button" className="icon-button danger" onClick={() => void remove(row)} aria-label={`Eliminar ${row.name}`}><Trash2 size={16} /></button>
          </article>
        )) : <p>Aún no hay productos. Añade el primero con el formulario.</p>}
      </div>
    </>
  );
}

function FabricManager() {
  const empty = () => ({ id: "", name: "", detail: "", image_url: "", color: "", published: true, sort_order: 0 });
  const [rows, setRows] = useState<FabricRow[]>([]);
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await createClient().from("fabrics").select("*").order("sort_order", { ascending: true });
      if (error) throw error;
      setRows((data ?? []) as FabricRow[]);
      setMessage("");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudieron cargar las telas. Aplica las migraciones de Supabase."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const selectFile = (selected: File | null) => {
    if (!selected) { setMessage("La imagen debe ser válida y pesar menos de 5 MB."); return; }
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const id = form.id || slugify(form.name);
      if (!id || !form.name.trim()) throw new Error("Escribe un nombre válido para la tela.");
      const oldImage = rows.find((row) => row.id === form.id)?.image_url ?? "";
      const imageUrl = file ? await uploadMedia(file, user.id, "catalog-media", "fabric") : form.image_url;
      const { error } = await supabase.from("fabrics").upsert({ ...form, id, name: form.name.trim(), image_url: imageUrl, updated_at: new Date().toISOString() });
      if (error) throw error;
      let cleanupWarning = "";
      if (file && oldImage) {
        try {
          await removeOwnedMedia(oldImage, "catalog-media", user.id);
        } catch (error) {
          cleanupWarning = ` Tela guardada, pero no se pudo retirar la imagen anterior: ${authErrorMessage(error, "revisa el almacenamiento.")}`;
        }
      }
      setForm(empty()); setFile(null); setPreview("");
      await load();
      setMessage(cleanupWarning || "Tela guardada correctamente.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo guardar la tela."));
    } finally {
      setSaving(false);
    }
  };
  const remove = async (row: FabricRow) => {
    if (!window.confirm(`¿Eliminar «${row.name}»?`)) return;
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const { error } = await supabase.from("fabrics").delete().eq("id", row.id);
      if (error) throw error;
      let cleanupWarning = "";
      try {
        await removeOwnedMedia(row.image_url, "catalog-media", user.id);
      } catch (error) {
        cleanupWarning = ` Tela eliminada, pero no se pudo retirar su imagen: ${authErrorMessage(error, "revisa el almacenamiento.")}`;
      }
      await load();
      setMessage(cleanupWarning || "Tela eliminada.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo eliminar la tela."));
    }
  };
  return (
    <>
      <p className="admin-manager-intro">Añade telas y decide cuáles aparecen como opciones públicas.</p>
      <form className="manager-form" onSubmit={save}>
        <div className="manager-form-heading"><h2>{form.id ? "Editar tela" : "Añadir tela"}</h2>{form.id && <button type="button" className="icon-button" onClick={() => { setForm(empty()); setFile(null); setPreview(""); }} aria-label="Cancelar edición"><X size={17} /></button>}</div>
        <div className="manager-form-grid">
          <label>Nombre<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Color<input value={form.color} onChange={(event) => setForm({ ...form, color: event.target.value })} /></label>
          <label className="manager-wide">Detalle<input value={form.detail} onChange={(event) => setForm({ ...form, detail: event.target.value })} /></label>
          <ImagePicker preview={preview} onChange={selectFile} />
          <label className="manager-inline-check"><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /> Publicada</label>
        </div>
        <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar tela"}</button>
      </form>
      {message && <p className="manager-message" role="status">{message}</p>}
      <div className="manager-list"><h2>Telas ({rows.length})</h2>{loading ? <p>Cargando…</p> : rows.map((row) => <article className="manager-list-row" key={row.id}>{row.image_url && <Image src={row.image_url} alt="" width={76} height={64} unoptimized />}<div className="manager-row-copy"><b>{row.name}</b><span>{row.detail} · {row.published ? "Publicada" : "Oculta"}</span></div><button type="button" className="icon-button" onClick={() => { setForm(row); setPreview(row.image_url); setFile(null); }} aria-label={`Editar ${row.name}`}><Pencil size={16} /></button><button type="button" className="icon-button danger" onClick={() => void remove(row)} aria-label={`Eliminar ${row.name}`}><Trash2 size={16} /></button></article>)}</div>
    </>
  );
}

function CreationManager() {
  const empty = () => ({ id: "", title: "", description: "", photo_url: "", published: false, sort_order: 0 });
  const [rows, setRows] = useState<CreationRow[]>([]);
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await createClient().from("creations").select("*").order("sort_order", { ascending: true });
      if (error) throw error;
      setRows((data ?? []) as CreationRow[]);
      setMessage("");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudieron cargar las creaciones. Aplica las migraciones de Supabase."));
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const id = form.id || slugify(form.title);
      if (!id || !form.title.trim()) throw new Error("Escribe un título válido.");
      const oldImage = rows.find((row) => row.id === form.id)?.photo_url ?? "";
      const photoUrl = file ? await uploadMedia(file, user.id, "catalog-media", "creation") : form.photo_url;
      const { error } = await supabase.from("creations").upsert({ ...form, id, title: form.title.trim(), photo_url: photoUrl, updated_at: new Date().toISOString() });
      if (error) throw error;
      let cleanupWarning = "";
      if (file && oldImage) {
        try {
          await removeOwnedMedia(oldImage, "catalog-media", user.id);
        } catch (error) {
          cleanupWarning = ` Creación guardada, pero no se pudo retirar la imagen anterior: ${authErrorMessage(error, "revisa el almacenamiento.")}`;
        }
      }
      setForm(empty()); setFile(null); setPreview("");
      await load();
      setMessage(cleanupWarning || "Creación guardada correctamente.");
    } catch (error) { setMessage(authErrorMessage(error, "No se pudo guardar la creación.")); }
    finally { setSaving(false); }
  };
  const remove = async (row: CreationRow) => {
    if (!window.confirm(`¿Eliminar «${row.title}»?`)) return;
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const { error } = await supabase.from("creations").delete().eq("id", row.id);
      if (error) throw error;
      let cleanupWarning = "";
      try {
        await removeOwnedMedia(row.photo_url, "catalog-media", user.id);
      } catch (error) {
        cleanupWarning = ` Creación eliminada, pero no se pudo retirar su imagen: ${authErrorMessage(error, "revisa el almacenamiento.")}`;
      }
      await load();
      setMessage(cleanupWarning || "Creación eliminada.");
    } catch (error) { setMessage(authErrorMessage(error, "No se pudo eliminar la creación.")); }
  };
  return (
    <>
      <p className="admin-manager-intro">Guarda las piezas realizadas y publícalas cuando quieras mostrarlas en la web.</p>
      <form className="manager-form" onSubmit={save}>
        <div className="manager-form-heading"><h2>{form.id ? "Editar creación" : "Añadir creación"}</h2>{form.id && <button type="button" className="icon-button" onClick={() => { setForm(empty()); setFile(null); setPreview(""); }} aria-label="Cancelar edición"><X size={17} /></button>}</div>
        <div className="manager-form-grid">
          <label className="manager-wide">Título<input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
          <label className="manager-wide">Descripción<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <ImagePicker preview={preview} onChange={(selected) => { if (!selected) { setMessage("La imagen debe ser válida y pesar menos de 5 MB."); return; } setFile(selected); setPreview(URL.createObjectURL(selected)); }} />
          <label className="manager-inline-check"><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /> Publicada</label>
        </div>
        <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar creación"}</button>
      </form>
      {message && <p className="manager-message" role="status">{message}</p>}
      <div className="manager-list"><h2>Creaciones ({rows.length})</h2>{loading ? <p>Cargando…</p> : rows.map((row) => <article className="manager-list-row" key={row.id}>{row.photo_url && <Image src={row.photo_url} alt="" width={76} height={64} unoptimized />}<div className="manager-row-copy"><b>{row.title}</b><span>{row.published ? "Publicada" : "Oculta"}</span></div><button type="button" className="icon-button" onClick={() => { setForm(row); setPreview(row.photo_url); setFile(null); }} aria-label={`Editar ${row.title}`}><Pencil size={16} /></button><button type="button" className="icon-button danger" onClick={() => void remove(row)} aria-label={`Eliminar ${row.title}`}><Trash2 size={16} /></button></article>)}</div>
    </>
  );
}

function BusinessSettingsManager() {
  const [form, setForm] = useState({ brand_name: "", description: "", contact_email: "", instagram_url: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error } = await createClient().from("business_settings").select("brand_name,description,contact_email,instagram_url").eq("id", "main").single();
        if (error) throw error;
        if (active && data) setForm(data);
      } catch (error) {
        if (active) setMessage(authErrorMessage(error, "No se pudo cargar la información del negocio."));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const { error } = await supabase.from("business_settings").update({ ...form, updated_at: new Date().toISOString(), updated_by: user.id }).eq("id", "main");
      if (error) throw error;
      setMessage("Información pública guardada.");
    } catch (error) { setMessage(authErrorMessage(error, "No se pudo guardar la información.")); }
    finally { setSaving(false); }
  };
  return (
    <>
      <p className="admin-manager-intro">Esta información se muestra en las páginas públicas. No se gestionan pagos ni pedidos desde aquí.</p>
      {loading ? <p><LoaderCircle className="spin" size={16} /> Cargando…</p> : (
        <form className="manager-form" onSubmit={save}>
          <label>Nombre de marca<input required value={form.brand_name} onChange={(event) => setForm({ ...form, brand_name: event.target.value })} /></label>
          <label>Correo de contacto<input type="email" value={form.contact_email} onChange={(event) => setForm({ ...form, contact_email: event.target.value })} /></label>
          <label>Instagram<input type="url" value={form.instagram_url} onChange={(event) => setForm({ ...form, instagram_url: event.target.value })} placeholder="https://www.instagram.com/…" /></label>
          <label>Descripción<textarea rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar cambios"}</button>
        </form>
      )}
      {message && <p className="manager-message" role="status">{message}</p>}
    </>
  );
}

function UsersManager() {
  const [users, setUsers] = useState<Array<{ user_id: string; email: string | null; created_at: string; last_sign_in_at: string | null }>>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error } = await createClient().rpc("list_registered_users");
        if (error) throw error;
        if (active) setUsers((data ?? []) as typeof users);
      } catch (error) {
        if (active) setMessage(authErrorMessage(error, "No se pudo cargar la lista de usuarios."));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);
  return (
    <>
      <p className="admin-manager-intro">Solo se muestran los datos básicos de las cuentas. Los permisos de administrador se asignan explícitamente en Supabase, nunca desde un perfil de usuario.</p>
      {message && <p className="manager-message" role="status">{message}</p>}
      <div className="manager-list">
        <h2>Cuentas registradas ({users.length})</h2>
        {loading ? <p><LoaderCircle className="spin" size={16} /> Cargando…</p> : users.length ? users.map((user) => (
          <article className="manager-list-row" key={user.user_id}>
            <div className="manager-row-copy"><b>{user.email ?? "Correo no disponible"}</b><span>Alta: {new Date(user.created_at).toLocaleDateString("es-ES")} · Último acceso: {user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleDateString("es-ES") : "Sin acceso registrado"}</span></div>
          </article>
        )) : <p>No hay cuentas registradas.</p>}
      </div>
    </>
  );
}
