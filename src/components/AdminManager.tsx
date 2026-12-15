"use client";

import Image from "next/image";
import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";
import { Archive, ArrowDown, ArrowUp, Copy, ImagePlus, LoaderCircle, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { authErrorMessage } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";
import { AdminDeleteButton } from "@/components/AdminDeleteButton";
import { InventoryManager } from "@/components/InventoryManager";
import { EmailManager } from "@/components/EmailManager";
import { ShippingSettingsManager } from "@/components/ShippingSettingsManager";
import type { ProductCustomizationOption } from "@/lib/types";

type ProductRow = {
  id: string;
  name: string;
  category: string;
  price: number;
  promotional_price: number | null;
  image_url: string;
  gallery_urls: string[];
  tone: string;
  description: string;
  short_description: string;
  long_description: string;
  preparation_time: string;
  keywords: string[];
  featured: boolean;
  available: boolean;
  published: boolean;
  archived_at: string | null;
  sort_order: number;
  fabric_mode: "all" | "selected" | "none";
  customization_options: ProductCustomizationOption[];
};

type FabricRow = {
  id: string;
  name: string;
  detail: string;
  image_url: string;
  color: string;
  published: boolean;
  sort_order: number;
  availability_state: "available" | "out_of_stock" | "discontinued" | "hidden";
};

type CreationRow = {
  id: string;
  title: string;
  description: string;
  photo_url: string;
  published: boolean;
  sort_order: number;
  show_about: boolean;
  show_home: boolean;
  featured: boolean;
  placement: "none" | "banner" | "card" | "announcement";
  starts_at: string | null;
  ends_at: string | null;
  button_text: string;
  button_url: string;
};

type AdminSection = "productos" | "telas" | "creaciones" | "configuracion" | "envios" | "usuarios" | "correos" | "inventario";

type GalleryImage = { id: string; src: string; file?: File };

const slugify = (value: string) => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

const toDatetimeLocal = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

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
    creaciones: "Novedades y promociones",
    configuracion: "Configuración del negocio",
    envios: "Envíos",
    usuarios: "Usuarios registrados",
    correos: "Correos electrónicos",
    inventario: "Inventario",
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
      {section === "correos" && <EmailManager />}
      {section === "inventario" && <InventoryManager />}
    </section>
  );
}

function ProductManager() {
  const blank = (): ProductRow => ({
    id: "",
    name: "",
    category: "",
    price: 0,
    promotional_price: null,
    image_url: "",
    gallery_urls: [],
    tone: "",
    description: "",
    short_description: "",
    long_description: "",
    preparation_time: "",
    keywords: [],
    featured: false,
    available: true,
    published: true,
    archived_at: null,
    sort_order: 0,
    fabric_mode: "all",
    customization_options: [],
  });
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [fabrics, setFabrics] = useState<FabricRow[]>([]);
  const [compatibleFabricIds, setCompatibleFabricIds] = useState<string[]>([]);
  const [fabricSearch, setFabricSearch] = useState("");
  const [loadingCompatibility, setLoadingCompatibility] = useState(false);
  const [form, setForm] = useState(blank);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [draggedImageId, setDraggedImageId] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [{ data, error }, fabricsResult] = await Promise.all([
        supabase.from("products").select("*").order("sort_order", { ascending: true }),
        supabase.from("fabrics").select("*").order("sort_order", { ascending: true }),
      ]);
      if (error) throw error;
      if (fabricsResult.error) throw fabricsResult.error;
      setRows((data ?? []) as ProductRow[]);
      setFabrics((fabricsResult.data ?? []) as FabricRow[]);
      setMessage("");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cargar el catálogo. Aplica las migraciones de Supabase."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const reset = () => {
    for (const image of galleryImages) {
      if (image.file) URL.revokeObjectURL(image.src);
    }
    setForm(blank());
    setGalleryImages([]);
    setDraggedImageId("");
    setCompatibleFabricIds([]);
    setFabricSearch("");
  };

  const addGalleryFiles = (selected: FileList | File[]) => {
    const files = Array.from(selected);
    if (!files.length) return;
    if (files.some((selectedFile) => !["image/png", "image/jpeg", "image/webp"].includes(selectedFile.type) || selectedFile.size > 5 * 1024 * 1024)) {
      setMessage("Cada fotografía debe ser una imagen válida y pesar menos de 5 MB.");
      return;
    }
    if (galleryImages.length + files.length > 10) {
      setMessage("Cada producto puede tener como máximo 10 fotografías.");
      return;
    }
    setGalleryImages((current) => [...current, ...files.map((selectedFile) => ({
      id: crypto.randomUUID(),
      file: selectedFile,
      src: URL.createObjectURL(selectedFile),
    }))]);
    setMessage("");
  };

  const moveGalleryImage = (imageId: string, direction: -1 | 1) => {
    setGalleryImages((current) => {
      const index = current.findIndex((image) => image.id === imageId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex]!, next[index]!];
      return next;
    });
  };

  const reorderGalleryImage = (sourceId: string, targetId: string) => {
    setGalleryImages((current) => {
      const sourceIndex = current.findIndex((image) => image.id === sourceId);
      const targetIndex = current.findIndex((image) => image.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return current;
      const next = [...current];
      const [moved] = next.splice(sourceIndex, 1);
      if (moved) next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const removeGalleryImage = (imageId: string) => {
    const image = galleryImages.find((entry) => entry.id === imageId);
    if (image?.file) URL.revokeObjectURL(image.src);
    setGalleryImages((current) => current.filter((entry) => entry.id !== imageId));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!form.name.trim() || !form.category.trim() || !Number.isFinite(form.price) || form.price < 0) {
      setMessage("Completa el nombre, la categoría y un precio válido.");
      return;
    }
    if (form.promotional_price !== null
      && (!Number.isFinite(form.promotional_price) || form.promotional_price < 0 || form.promotional_price > form.price)) {
      setMessage("El precio promocional debe ser válido y no superar el precio base.");
      return;
    }
    if (form.short_description.length > 500 || form.long_description.length > 5000 || galleryImages.length > 10) {
      setMessage("Revisa las descripciones y el máximo de 10 fotografías.");
      return;
    }
    if (form.published && galleryImages.length === 0) {
      setMessage("Añade al menos una fotografía antes de publicar el producto.");
      return;
    }
    if (form.customization_options.some((option) => !option.name.trim()
      || (["select", "radio", "checkbox"].includes(option.type)
        && option.enabled && !option.values.some((value) => value.enabled && value.label.trim())))) {
      setMessage("Completa el nombre de cada opción y añade al menos un valor activo a sus selectores.");
      return;
    }
    setSaving(true);
    setMessage("");
    const uploadedGallery: string[] = [];
    let productSaved = false;
    let userId = "";
    let cleanupWarning = "";
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      userId = user.id;
      const id = form.id || slugify(form.name);
      if (!id) throw new Error("Escribe un nombre válido para generar el identificador del producto.");
      if (!form.id) {
        const { data: collision, error: collisionError } = await supabase.from("products").select("id").eq("id", id).maybeSingle();
        if (collisionError) throw collisionError;
        if (collision) throw new Error("Ya existe un producto con ese identificador. Cambia el nombre para crear uno distinto.");
      }
      const oldProduct = rows.find((row) => row.id === form.id);
      const resolvedGallery: string[] = [];
      for (const image of galleryImages) {
        if (image.file) {
          const url = await uploadMedia(image.file, user.id, "catalog-media", "product");
          uploadedGallery.push(url);
          resolvedGallery.push(url);
        } else {
          resolvedGallery.push(image.src);
        }
      }
      const { error } = await supabase.from("products").upsert({
        ...form,
        id,
        name: form.name.trim(),
        category: form.category.trim(),
        price: Number(form.price),
        promotional_price: form.promotional_price == null ? null : Number(form.promotional_price),
        image_url: resolvedGallery[0] ?? "",
        gallery_urls: resolvedGallery.slice(1),
        tone: form.tone.trim(),
        description: form.short_description.trim(),
        short_description: form.short_description.trim(),
        long_description: form.long_description.trim(),
        preparation_time: form.preparation_time.trim(),
        keywords: form.keywords,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      productSaved = true;
      const { error: compatibilityError } = await supabase.rpc("admin_set_product_fabrics", {
        p_product_id: id,
        p_fabric_ids: form.fabric_mode === "selected" ? compatibleFabricIds : [],
      });
      if (compatibilityError) {
        throw new Error(`El producto se guardó, pero no se pudieron guardar sus telas compatibles: ${compatibilityError.message}`);
      }

      const retainedImages = new Set(resolvedGallery);
      const oldImages = oldProduct ? [oldProduct.image_url, ...(oldProduct.gallery_urls ?? [])].filter(Boolean) : [];
      for (const oldImage of oldImages.filter((image) => !retainedImages.has(image))) {
        try {
          await removeOwnedMedia(oldImage, "catalog-media", user.id);
        } catch (error) {
          cleanupWarning = ` El producto se guardó, pero no se pudo retirar una fotografía anterior: ${authErrorMessage(error, "revisa el almacenamiento.")}`;
        }
      }
      reset();
      await load();
      setMessage(cleanupWarning || "Producto guardado correctamente.");
    } catch (error) {
      if (!productSaved && userId) {
        for (const url of uploadedGallery) {
          try {
            await removeOwnedMedia(url, "catalog-media", userId);
          } catch (cleanupError) {
            cleanupWarning = ` No se pudo limpiar una fotografía subida: ${authErrorMessage(cleanupError, "revisa el almacenamiento.")}`;
          }
        }
      }
      setMessage(`${authErrorMessage(error, "No se pudo guardar el producto.")}${cleanupWarning}`);
    } finally {
      setSaving(false);
    }
  };

  const edit = async (row: ProductRow) => {
    setForm({
      ...row,
      price: Number(row.price),
      promotional_price: row.promotional_price == null ? null : Number(row.promotional_price),
      keywords: row.keywords ?? [],
      gallery_urls: row.gallery_urls ?? [],
      short_description: row.short_description || row.description,
      long_description: row.long_description || row.description,
      preparation_time: row.preparation_time ?? "",
      fabric_mode: row.fabric_mode ?? "all",
      customization_options: row.customization_options ?? [],
    });
    for (const image of galleryImages) {
      if (image.file) URL.revokeObjectURL(image.src);
    }
    setGalleryImages([row.image_url, ...(row.gallery_urls ?? [])].filter(Boolean).map((src) => ({ id: crypto.randomUUID(), src })));
    setFabricSearch("");
    setMessage("");
    if (row.fabric_mode === "selected") {
      setLoadingCompatibility(true);
      const { data, error } = await createClient().from("product_fabrics").select("fabric_id").eq("product_id", row.id);
      if (error) {
        setMessage(authErrorMessage(error, "No se pudieron cargar las telas compatibles."));
        setCompatibleFabricIds([]);
      } else {
        setCompatibleFabricIds((data ?? []).map((entry) => entry.fabric_id));
      }
      setLoadingCompatibility(false);
    } else {
      setCompatibleFabricIds([]);
      setLoadingCompatibility(false);
    }
  };

  const duplicate = async (row: ProductRow) => {
    await edit(row);
    setForm((current) => ({
      ...current,
      id: "",
      name: `${row.name} (copia)`,
      available: false,
      published: false,
      archived_at: null,
    }));
    setMessage("Copia en borrador. Cambia el nombre y guarda para crear un producto independiente.");
  };

  const archive = async (row: ProductRow, archived: boolean) => {
    if (archived && !window.confirm(`¿Archivar «${row.name}»? Se ocultará de la tienda y se conservará su historial.`)) return;
    try {
      const { error } = await createClient().from("products").update({
        archived_at: archived ? new Date().toISOString() : null,
        published: archived ? false : row.published,
        available: archived ? false : row.available,
        updated_at: new Date().toISOString(),
      }).eq("id", row.id);
      if (error) throw error;
      await load();
      setMessage(archived ? "Producto archivado; sus pedidos anteriores se conservan." : "Producto restaurado como borrador.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cambiar el archivo del producto."));
    }
  };

  const updateCustomization = (optionId: string, changes: Partial<ProductCustomizationOption>) => {
    setForm((current) => ({
      ...current,
      customization_options: current.customization_options.map((option) => option.id === optionId ? { ...option, ...changes } : option),
    }));
  };
  const addCustomization = () => setForm((current) => ({
    ...current,
    customization_options: [...current.customization_options, {
      id: crypto.randomUUID(), name: "", type: "select", required: false, enabled: true, values: [], pricePerUnit: 0,
    }],
  }));
  const addCustomizationValue = (optionId: string) => {
    const option = form.customization_options.find((entry) => entry.id === optionId);
    if (!option) return;
    updateCustomization(optionId, {
      values: [...option.values, { id: crypto.randomUUID(), label: "", price: 0, enabled: true }],
    });
  };
  const moveCustomization = (optionId: string, direction: -1 | 1) => {
    setForm((current) => {
      const index = current.customization_options.findIndex((option) => option.id === optionId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.customization_options.length) return current;
      const options = [...current.customization_options];
      [options[index], options[nextIndex]] = [options[nextIndex]!, options[index]!];
      return { ...current, customization_options: options };
    });
  };
  const setFabricCompatibility = (fabricId: string, checked: boolean) => {
    setCompatibleFabricIds((current) => checked
      ? current.includes(fabricId) ? current : [...current, fabricId]
      : current.filter((id) => id !== fabricId));
  };

  const remove = async (row: ProductRow) => {
    if (!window.confirm(`¿Eliminar «${row.name}» definitivamente? Solo se permitirá si no tiene pedidos ni unidades de inventario asociados. Si tiene historial, archívalo.`)) return;
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_delete_product_if_unused", { p_product_id: row.id });
      if (error) throw error;
      await load();
      setMessage("Producto eliminado; no tenía referencias a pedidos ni inventario.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo eliminar el producto."));
    }
  };

  const categories = [...new Set(rows.map((row) => row.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const visibleRows = rows.filter((row) => {
    if (categoryFilter !== "all" && row.category !== categoryFilter) return false;
    if (availabilityFilter === "available" && !row.available) return false;
    if (availabilityFilter === "unavailable" && row.available) return false;
    if (availabilityFilter === "archived" && !row.archived_at) return false;
    if (availabilityFilter !== "archived" && row.archived_at) return false;
    const query = search.trim().toLocaleLowerCase("es");
    return !query || [row.id, row.name, row.category].some((value) => value.toLocaleLowerCase("es").includes(query));
  });

  return (
    <>
      <p className="admin-manager-intro">Edita lo que aparece en el catálogo público. Los cambios se guardan en Supabase.</p>
      <form className="manager-form" onSubmit={save}>
        <div className="manager-form-heading"><h2>{form.id ? "Editar producto" : "Nuevo producto"}</h2><div className="manager-form-actions">{form.id && <button className="icon-button" type="button" onClick={reset} aria-label="Cancelar edición"><X size={17} /></button>}<button className="button button-outline button-small" type="button" onClick={reset}><Plus size={15} /> Añadir producto</button></div></div>
        <div className="manager-form-grid">
          <label>Nombre<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} maxLength={100} /></label>
          <label>Categoría<input required value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} maxLength={80} /></label>
          <label>Precio base (€)<input type="number" min="0" step="0.01" required value={form.price} onChange={(event) => setForm({ ...form, price: Number(event.target.value) })} /></label>
          <label>Precio promocional (€)<input type="number" min="0" max={form.price} step="0.01" value={form.promotional_price ?? ""} onChange={(event) => setForm({ ...form, promotional_price: event.target.value === "" ? null : Number(event.target.value) })} placeholder="Sin promoción" /></label>
          <label>Color o variante<input value={form.tone} onChange={(event) => setForm({ ...form, tone: event.target.value })} maxLength={100} /></label>
          <label>Tiempo estimado de preparación<input value={form.preparation_time} onChange={(event) => setForm({ ...form, preparation_time: event.target.value })} maxLength={120} placeholder="Por ejemplo, 5-7 días laborables" /></label>
          <label>Orden de aparición<input type="number" step="1" value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: Number(event.target.value) })} /></label>
          <label>Configuración de telas
            <select value={form.fabric_mode} onChange={(event) => setForm({ ...form, fabric_mode: event.target.value as ProductRow["fabric_mode"] })}>
              <option value="all">Todas las telas disponibles</option>
              <option value="selected">Únicamente telas seleccionadas</option>
              <option value="none">Este producto no requiere tela</option>
            </select>
          </label>
          <label className="manager-wide">Descripción corta<textarea rows={2} value={form.short_description} onChange={(event) => setForm({ ...form, short_description: event.target.value })} maxLength={500} /></label>
          <label className="manager-wide">Descripción completa<textarea rows={5} value={form.long_description} onChange={(event) => setForm({ ...form, long_description: event.target.value })} maxLength={5000} /></label>
          <label className="manager-wide">Palabras clave (separadas por comas)<input value={form.keywords.join(", ")} onChange={(event) => setForm({ ...form, keywords: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} /></label>
          <fieldset className="manager-wide manager-section">
            <legend>Fotografías del producto</legend>
            <p>La primera fotografía será la portada. Arrastra para reordenar o usa las flechas; puedes añadir hasta 10 imágenes.</p>
            <label className="manager-gallery-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addGalleryFiles(event.dataTransfer.files); }}>
              <ImagePlus size={20} /><span>Arrastra fotografías aquí o selecciónalas</span><small>PNG, JPG o WebP · máximo 5 MB por imagen</small>
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => { if (event.target.files) addGalleryFiles(event.target.files); event.target.value = ""; }} />
            </label>
            <div className="manager-gallery-grid">
              {galleryImages.map((image, index) => (
                <article className="manager-gallery-item" key={image.id} draggable onDragStart={() => setDraggedImageId(image.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (draggedImageId) reorderGalleryImage(draggedImageId, image.id); setDraggedImageId(""); }}>
                  <Image src={image.src} alt={`Fotografía ${index + 1}`} width={160} height={120} unoptimized />
                  <b>{index === 0 ? "Portada" : `Fotografía ${index + 1}`}</b>
                  <div><button type="button" className="icon-button" disabled={index === 0} onClick={() => moveGalleryImage(image.id, -1)} aria-label="Mover fotografía a la izquierda"><ArrowUp size={14} /></button><button type="button" className="icon-button" disabled={index === galleryImages.length - 1} onClick={() => moveGalleryImage(image.id, 1)} aria-label="Mover fotografía a la derecha"><ArrowDown size={14} /></button><button type="button" className="icon-button danger" onClick={() => removeGalleryImage(image.id)} aria-label={`Quitar fotografía ${index + 1}`}><Trash2 size={14} /></button></div>
                </article>
              ))}
            </div>
          </fieldset>
          {form.fabric_mode === "selected" && (
            <fieldset className="manager-wide manager-section">
              <legend>Telas compatibles</legend>
              <p>Selecciona las telas que se pueden utilizar en este producto. Las agotadas no se ofrecerán al cliente.</p>
              <input aria-label="Buscar telas" placeholder="Buscar telas…" value={fabricSearch} onChange={(event) => setFabricSearch(event.target.value)} />
              <div className="manager-section-actions">
                <button type="button" className="button button-outline button-small" onClick={() => setCompatibleFabricIds(fabrics.map((fabric) => fabric.id))}>Seleccionar todas</button>
                <button type="button" className="button button-outline button-small" onClick={() => setCompatibleFabricIds([])}>Deseleccionar todas</button>
              </div>
              <div className="manager-fabric-choices">
                {fabrics.filter((fabric) => fabric.name.toLocaleLowerCase("es").includes(fabricSearch.trim().toLocaleLowerCase("es"))).map((fabric) => (
                  <label key={fabric.id}>
                    {fabric.image_url ? <Image src={fabric.image_url} alt="" width={48} height={48} unoptimized /> : <span className="manager-image-empty"><ImagePlus size={16} /></span>}
                    <input type="checkbox" checked={compatibleFabricIds.includes(fabric.id)} onChange={(event) => setFabricCompatibility(fabric.id, event.target.checked)} />
                    <span><b>{fabric.name}</b><small>{fabric.availability_state === "available" ? "Disponible" : fabric.availability_state === "out_of_stock" ? "Agotada temporalmente" : fabric.availability_state === "hidden" ? "Oculta" : "Descatalogada"}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <section className="manager-wide manager-section">
            <div className="manager-options-heading"><div><h3>Opciones de personalización</h3><p>Configura tallas, medidas, acabados u otros campos para este producto.</p></div><button type="button" className="button button-outline button-small" onClick={addCustomization}><Plus size={14} /> Añadir opción</button></div>
            {form.customization_options.map((option, index) => (
              <fieldset className="manager-custom-option" key={option.id}>
                <legend>Opción {index + 1}</legend>
                <div className="manager-custom-option-fields">
                  <label>Nombre<input value={option.name} onChange={(event) => updateCustomization(option.id, { name: event.target.value })} placeholder="Por ejemplo, Longitud" /></label>
                  <label>Tipo de campo<select value={option.type} onChange={(event) => updateCustomization(option.id, { type: event.target.value as ProductCustomizationOption["type"] })}>
                    <option value="select">Selector desplegable</option><option value="radio">Botones de selección</option><option value="text">Campo de texto</option><option value="number">Campo numérico</option><option value="checkbox">Casillas de selección</option>
                  </select></label>
                  <label className="manager-inline-check"><input type="checkbox" checked={option.required} onChange={(event) => updateCustomization(option.id, { required: event.target.checked })} /> Obligatoria</label>
                  <label className="manager-inline-check"><input type="checkbox" checked={option.enabled} onChange={(event) => updateCustomization(option.id, { enabled: event.target.checked })} /> Activa</label>
                  <div className="manager-option-order">
                    <button type="button" className="icon-button" disabled={index === 0} onClick={() => moveCustomization(option.id, -1)} aria-label="Mover opción arriba"><ArrowUp size={15} /></button>
                    <button type="button" className="icon-button" disabled={index === form.customization_options.length - 1} onClick={() => moveCustomization(option.id, 1)} aria-label="Mover opción abajo"><ArrowDown size={15} /></button>
                    <button type="button" className="icon-button danger" onClick={() => setForm({ ...form, customization_options: form.customization_options.filter((entry) => entry.id !== option.id) })} aria-label={`Eliminar opción ${option.name || index + 1}`}><Trash2 size={15} /></button>
                  </div>
                </div>
                {["select", "radio", "checkbox"].includes(option.type) && (
                  <div className="manager-option-values">
                    <strong>Valores seleccionables</strong>
                    {option.values.map((value) => (
                      <div className="manager-option-value" key={value.id}>
                        <input aria-label="Nombre del valor" value={value.label} placeholder="Por ejemplo, Normal" onChange={(event) => updateCustomization(option.id, { values: option.values.map((entry) => entry.id === value.id ? { ...entry, label: event.target.value } : entry) })} />
                        <label>Suplemento (€)<input type="number" min="0" step="0.01" value={value.price} onChange={(event) => updateCustomization(option.id, { values: option.values.map((entry) => entry.id === value.id ? { ...entry, price: Number(event.target.value) } : entry) })} /></label>
                        <label className="manager-inline-check"><input type="checkbox" checked={value.enabled} onChange={(event) => updateCustomization(option.id, { values: option.values.map((entry) => entry.id === value.id ? { ...entry, enabled: event.target.checked } : entry) })} /> Activo</label>
                        <button type="button" className="icon-button danger" onClick={() => updateCustomization(option.id, { values: option.values.filter((entry) => entry.id !== value.id) })} aria-label="Eliminar valor"><Trash2 size={14} /></button>
                      </div>
                    ))}
                    <button type="button" className="manager-add-value" onClick={() => addCustomizationValue(option.id)}><Plus size={14} /> Añadir valor</button>
                  </div>
                )}
                {option.type === "number" && <label className="manager-number-rate">Suplemento por unidad de medida (€)<input type="number" min="0" step="0.01" value={option.pricePerUnit} onChange={(event) => updateCustomization(option.id, { pricePerUnit: Number(event.target.value) })} /></label>}
              </fieldset>
            ))}
            <div className="manager-custom-preview"><b>Vista previa del cliente</b>{form.customization_options.filter((option) => option.enabled).map((option) => <span key={option.id}>{option.name || "Nombre de la opción"} · {option.type === "select" ? "selector" : option.type === "radio" ? "botones" : option.type === "checkbox" ? "casillas" : option.type === "number" ? "número" : "texto"}{option.required ? " · obligatoria" : ""}</span>)}</div>
          </section>
          <div className="manager-checkboxes">
            <label><input type="checkbox" checked={form.available} onChange={(event) => setForm({ ...form, available: event.target.checked })} /> Disponible por encargo</label>
            <label><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /> Publicado en la web</label>
            <label><input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} /> Producto destacado</label>
          </div>
          <section className="manager-wide manager-product-preview" aria-label="Vista previa del producto">
            <span className="eyebrow">Vista previa</span>
            {galleryImages[0] && <Image src={galleryImages[0].src} alt="" width={180} height={140} unoptimized />}
            <strong>{form.name || "Nombre del producto"}</strong>
            <span>{form.category || "Categoría"}</span>
            {form.promotional_price != null && <s>{Number(form.price).toFixed(2)} €</s>}
            <b>{Number(form.promotional_price ?? form.price).toFixed(2)} €</b>
            <p>{form.short_description || "La descripción breve aparecerá en la ficha de producto."}</p>
            <small>{form.customization_options.filter((option) => option.enabled).length} opciones dinámicas · {form.fabric_mode === "none" ? "sin selección de tela" : form.fabric_mode === "selected" ? `${compatibleFabricIds.length} telas compatibles` : "telas disponibles"}</small>
          </section>
        </div>
        <button className="button" type="submit" disabled={saving || loadingCompatibility}>{saving || loadingCompatibility ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{loadingCompatibility ? "Cargando compatibilidades…" : saving ? "Guardando…" : "Guardar producto"}</button>
      </form>
      {message && <p className="manager-message" role="status" aria-live="polite">{message}</p>}
      <div className="manager-list">
        <div className="manager-list-heading"><h2>Productos ({visibleRows.length} de {rows.length})</h2><label className="manager-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre o categoría" /></label><label>Categoría<select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">Todas</option>{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select></label><label>Disponibilidad<select value={availabilityFilter} onChange={(event) => setAvailabilityFilter(event.target.value)}><option value="all">Todos los activos</option><option value="available">Disponible</option><option value="unavailable">No disponible</option><option value="archived">Archivado</option></select></label></div>
        {loading ? <p><LoaderCircle className="spin" size={16} /> Cargando…</p> : visibleRows.length ? visibleRows.map((row) => (
          <article className="manager-list-row" key={row.id}>
            {row.image_url ? <Image src={row.image_url} alt="" width={76} height={64} unoptimized /> : <div className="manager-image-empty"><ImagePlus size={18} /></div>}
            <div className="manager-row-copy"><b>{row.name}</b><span>{row.category} · {Number(row.price).toFixed(2)} €{row.promotional_price != null ? ` · Promo ${Number(row.promotional_price).toFixed(2)} €` : ""} · {row.archived_at ? "Archivado" : row.published ? "Publicado" : "Oculto"} · {row.available ? "Disponible" : "No disponible"} · {row.gallery_urls.length + (row.image_url ? 1 : 0)} fotos · {row.customization_options.filter((option) => option.enabled).length} opciones</span></div>
            <button type="button" className="icon-button" onClick={() => void edit(row)} aria-label={`Editar ${row.name}`}><Pencil size={16} /></button>
            <button type="button" className="icon-button" onClick={() => void duplicate(row)} aria-label={`Duplicar ${row.name}`}><Copy size={16} /></button>
            <button type="button" className="icon-button" onClick={() => void archive(row, !row.archived_at)} aria-label={`${row.archived_at ? "Restaurar" : "Archivar"} ${row.name}`} title={row.archived_at ? "Restaurar como borrador" : "Archivar y conservar el historial"}><Archive size={16} /></button>
            <button type="button" className="icon-button danger" onClick={() => void remove(row)} aria-label={`Eliminar ${row.name}`}><Trash2 size={16} /></button>
          </article>
        )) : <p>{rows.length ? "No hay productos que coincidan con el filtro." : "Aún no hay productos. Añade el primero con el formulario."}</p>}
      </div>
    </>
  );
}

function FabricManager() {
  const empty = (): FabricRow => ({ id: "", name: "", detail: "", image_url: "", color: "", published: true, sort_order: 0, availability_state: "available" });
  const [rows, setRows] = useState<FabricRow[]>([]);
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterState, setFilterState] = useState("all");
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
    if (!window.confirm(`¿Descatalogar «${row.name}»? Se conservarán sus datos para los pedidos anteriores.`)) return;
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const { error } = await supabase.from("fabrics").update({ availability_state: "discontinued", updated_at: new Date().toISOString() }).eq("id", row.id);
      if (error) throw error;
      await load();
      setMessage("Tela descatalogada. Su información se conserva para el historial de pedidos.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo descatalogar la tela."));
    }
  };
  const changeAvailability = async (row: FabricRow, availabilityState: FabricRow["availability_state"]) => {
    try {
      const { error } = await createClient().from("fabrics").update({ availability_state: availabilityState, updated_at: new Date().toISOString() }).eq("id", row.id);
      if (error) throw error;
      await load();
      setMessage(`Disponibilidad de «${row.name}» actualizada.`);
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cambiar la disponibilidad de la tela."));
    }
  };
  const visibleRows = filterState === "all" ? rows : rows.filter((row) => row.availability_state === filterState);
  const availabilityLabel = (state: FabricRow["availability_state"]) => ({
    available: "Disponible",
    out_of_stock: "Agotada temporalmente",
    discontinued: "Descatalogada",
    hidden: "Oculta",
  })[state];
  return (
    <>
      <p className="admin-manager-intro">Añade telas y decide cuáles aparecen como opciones públicas.</p>
      <form className="manager-form" onSubmit={save}>
        <div className="manager-form-heading"><h2>{form.id ? "Editar tela" : "Añadir tela"}</h2>{form.id && <button type="button" className="icon-button" onClick={() => { setForm(empty()); setFile(null); setPreview(""); }} aria-label="Cancelar edición"><X size={17} /></button>}</div>
        <div className="manager-form-grid">
          <label>Nombre<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Color<input value={form.color} onChange={(event) => setForm({ ...form, color: event.target.value })} /></label>
          <label>Disponibilidad<select value={form.availability_state} onChange={(event) => setForm({ ...form, availability_state: event.target.value as FabricRow["availability_state"] })}>
            <option value="available">Disponible</option><option value="out_of_stock">Agotada temporalmente</option><option value="discontinued">Descatalogada</option><option value="hidden">Oculta</option>
          </select></label>
          <label className="manager-wide">Detalle<input value={form.detail} onChange={(event) => setForm({ ...form, detail: event.target.value })} /></label>
          <ImagePicker preview={preview} onChange={selectFile} />
          <label className="manager-inline-check"><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /> Publicada</label>
        </div>
        <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar tela"}</button>
      </form>
      {message && <p className="manager-message" role="status">{message}</p>}
      <div className="manager-list">
        <div className="manager-list-heading"><h2>Telas ({visibleRows.length})</h2><label>Filtrar por estado<select value={filterState} onChange={(event) => setFilterState(event.target.value)}><option value="all">Todos los estados</option><option value="available">Disponible</option><option value="out_of_stock">Agotada temporalmente</option><option value="discontinued">Descatalogada</option><option value="hidden">Oculta</option></select></label></div>
        {loading ? <p>Cargando…</p> : visibleRows.map((row) => <article className="manager-list-row" key={row.id}>{row.image_url && <Image src={row.image_url} alt="" width={76} height={64} unoptimized />}<div className="manager-row-copy"><b>{row.name}</b><span>{row.detail} · {availabilityLabel(row.availability_state)}{row.published ? "" : " · No publicada"}</span></div><label className="manager-quick-state">Cambiar estado<select aria-label={`Cambiar disponibilidad de ${row.name}`} value={row.availability_state} onChange={(event) => void changeAvailability(row, event.target.value as FabricRow["availability_state"])}><option value="available">Disponible</option><option value="out_of_stock">Agotada</option><option value="discontinued">Descatalogada</option><option value="hidden">Oculta</option></select></label><button type="button" className="icon-button" onClick={() => { setForm(row); setPreview(row.image_url); setFile(null); }} aria-label={`Editar ${row.name}`}><Pencil size={16} /></button><button type="button" className="icon-button danger" onClick={() => void remove(row)} aria-label={`Descatalogar ${row.name}`} title="Descatalogar conservando su historial"><Trash2 size={16} /></button></article>)}
      </div>
    </>
  );
}

function CreationManager() {
  const empty = (): CreationRow => ({
    id: "", title: "", description: "", photo_url: "", published: false, sort_order: 0,
    show_about: true, show_home: false, featured: false, placement: "card",
    starts_at: null, ends_at: null, button_text: "", button_url: "",
  });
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
    if (form.starts_at && form.ends_at && new Date(form.starts_at) > new Date(form.ends_at)) {
      setMessage("La fecha de inicio debe ser anterior a la fecha de finalización.");
      return;
    }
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
      <p className="admin-manager-intro">Crea novedades y promociones una sola vez. Decide si aparecen en Inicio, en Sobre nosotras o en ambos espacios, y programa su publicación.</p>
      <form className="manager-form" onSubmit={save}>
        <div className="manager-form-heading"><h2>{form.id ? "Editar creación" : "Añadir creación"}</h2>{form.id && <button type="button" className="icon-button" onClick={() => { setForm(empty()); setFile(null); setPreview(""); }} aria-label="Cancelar edición"><X size={17} /></button>}</div>
        <div className="manager-form-grid">
          <label className="manager-wide">Título<input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={160} /></label>
          <label className="manager-wide">Descripción<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={2000} /></label>
          <label>Ubicación en la web<select value={form.placement} onChange={(event) => setForm({ ...form, placement: event.target.value as CreationRow["placement"] })}><option value="none">No mostrar como promoción</option><option value="banner">Banner principal</option><option value="card">Tarjeta de novedades</option><option value="announcement">Aviso superior</option></select></label>
          <label>Orden de aparición<input type="number" step="1" value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: Number(event.target.value) })} /></label>
          <label>Fecha de inicio<input type="datetime-local" value={toDatetimeLocal(form.starts_at)} onChange={(event) => setForm({ ...form, starts_at: event.target.value ? new Date(event.target.value).toISOString() : null })} /></label>
          <label>Fecha de finalización<input type="datetime-local" value={toDatetimeLocal(form.ends_at)} onChange={(event) => setForm({ ...form, ends_at: event.target.value ? new Date(event.target.value).toISOString() : null })} /></label>
          <label>Texto del botón<input value={form.button_text} onChange={(event) => setForm({ ...form, button_text: event.target.value })} maxLength={60} /></label>
          <label>Enlace del botón<input value={form.button_url} onChange={(event) => setForm({ ...form, button_url: event.target.value })} maxLength={1000} placeholder="/productos o https://…" /></label>
          <ImagePicker preview={preview} onChange={(selected) => { if (!selected) { setMessage("La imagen debe ser válida y pesar menos de 5 MB."); return; } setFile(selected); setPreview(URL.createObjectURL(selected)); }} />
          <div className="manager-checkboxes">
            <label><input type="checkbox" checked={form.published} onChange={(event) => setForm({ ...form, published: event.target.checked })} /> Publicada</label>
            <label><input type="checkbox" checked={form.show_about} onChange={(event) => setForm({ ...form, show_about: event.target.checked })} /> Mostrar en Sobre nosotras</label>
            <label><input type="checkbox" checked={form.show_home} onChange={(event) => setForm({ ...form, show_home: event.target.checked })} /> Mostrar en la página de inicio</label>
            <label><input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} /> Destacar publicación</label>
          </div>
          <div className="manager-custom-preview manager-promotion-preview"><b>Vista previa</b>{preview && <Image src={preview} alt="" width={180} height={110} unoptimized />}<strong>{form.title || "Título de la publicación"}</strong><span>{form.description || "Aquí verás la descripción."}</span><small>{form.placement === "none" ? "Sin ubicación pública" : form.placement}</small></div>
        </div>
        <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar creación"}</button>
      </form>
      {message && <p className="manager-message" role="status">{message}</p>}
      <div className="manager-list"><h2>Novedades ({rows.length})</h2>{loading ? <p>Cargando…</p> : rows.map((row) => <article className="manager-list-row" key={row.id}>{row.photo_url && <Image src={row.photo_url} alt="" width={76} height={64} unoptimized />}<div className="manager-row-copy"><b>{row.title}</b><span>{row.published ? "Publicada" : "Oculta"} · {row.show_about ? "Sobre nosotras" : ""}{row.show_about && row.show_home ? " + " : ""}{row.show_home ? "Inicio" : ""} · {row.placement}</span></div><button type="button" className="icon-button" onClick={() => { setForm(row); setPreview(row.photo_url); setFile(null); }} aria-label={`Editar ${row.title}`}><Pencil size={16} /></button><button type="button" className="icon-button danger" onClick={() => void remove(row)} aria-label={`Eliminar ${row.title}`}><Trash2 size={16} /></button></article>)}</div>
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
  const [users, setUsers] = useState<Array<{ user_id: string; email: string | null; created_at: string; last_sign_in_at: string | null; is_staff: boolean; confirmed: boolean }>>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error } = await createClient().rpc("admin_account_list");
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
      <p className="admin-manager-intro">Las cuentas administradoras están protegidas. Si eliminas un cliente, sus pedidos se conservan.</p>
      {message && <p className="manager-message" role="status">{message}</p>}
      <div className="manager-list">
        <h2>Cuentas registradas ({users.length})</h2>
        {loading ? <p><LoaderCircle className="spin" size={16} /> Cargando…</p> : users.length ? users.map((user) => (
          <article className="manager-list-row" key={user.user_id}>
            <div className="manager-row-copy"><b>{user.email ?? "Correo no disponible"}</b><span>{user.is_staff ? "Administrador" : "Cliente"} · {user.confirmed ? "Correo confirmado" : "Pendiente de confirmación"}</span><span>Alta: {new Date(user.created_at).toLocaleDateString("es-ES")} · Último acceso: {user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleDateString("es-ES") : "Sin acceso registrado"}</span></div>
            {!user.is_staff && user.email && <AdminDeleteButton kind="customer" id={user.user_id} confirmation={user.email} onDeleted={() => {
              setUsers(current => current.filter(entry => entry.user_id !== user.user_id));
              setMessage("Cuenta eliminada. Los pedidos anteriores se han conservado.");
            }} />}
          </article>
        )) : <p>No hay cuentas registradas.</p>}
      </div>
    </>
  );
}
