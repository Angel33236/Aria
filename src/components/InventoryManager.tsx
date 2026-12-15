"use client";

import { availableStock, needsRestock } from "@/lib/inventory";
import Image from "next/image";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Archive, FileDown, FileUp, LoaderCircle, PackagePlus, Pencil, RefreshCw, RotateCcw, Save, Search, Trash2 } from "lucide-react";
import { authErrorMessage } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

type InventoryItem = {
  id: string;
  product_id: string | null;
  sku: string | null;
  name: string;
  category: string;
  unit: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  low_stock_threshold: number;
  unit_cost: number;
  supplier: string;
  storage_location: string;
  notes: string;
  image_path: string;
  image_url?: string;
  active: boolean;
  updated_at: string;
};

type InventoryMovement = {
  id: string;
  inventory_item_id: string;
  order_id: string | null;
  movement_type: string;
  quantity: number;
  quantity_delta: number;
  note: string;
  created_at: string;
};

type InventoryReservation = {
  id: string;
  order_id: string;
  inventory_item_id: string;
  quantity: number;
  status: "reserved" | "released" | "consumed";
  note: string;
  created_at: string;
};

type OrderOption = { id: string; reference: string; status: string };
type ProductOption = { id: string; name: string };
type InventoryForm = Omit<InventoryItem, "id" | "quantity_on_hand" | "quantity_reserved" | "updated_at" | "image_url"> & {
  id: string;
  initial_quantity: number;
};

const emptyForm = (): InventoryForm => ({
  id: "",
  product_id: "",
  sku: "",
  name: "",
  category: "",
  unit: "unidad",
  initial_quantity: 0,
  low_stock_threshold: 0,
  unit_cost: 0,
  supplier: "",
  storage_location: "",
  notes: "",
  image_path: "",
  active: true,
});

function csvCell(value: string | number | boolean | null) {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function parseCsv(value: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]!;
    if (character === '"') {
      if (quoted && value[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && value[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((entry) => entry.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("El CSV contiene una comilla sin cerrar.");
  row.push(cell);
  if (row.some((entry) => entry.trim())) rows.push(row);
  return rows;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
}

export function InventoryManager() {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [reservations, setReservations] = useState<InventoryReservation[]>([]);
  const [orders, setOrders] = useState<OrderOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [form, setForm] = useState<InventoryForm>(emptyForm);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [adjustmentId, setAdjustmentId] = useState("");
  const [adjustmentDelta, setAdjustmentDelta] = useState("");
  const [direction, setDirection] = useState("in");
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [orderId, setOrderId] = useState("");
  const [reservationItemId, setReservationItemId] = useState("");
  const [reservationQuantity, setReservationQuantity] = useState(1);
  const [reservationNote, setReservationNote] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsResult, movementResult, reservationResult, orderResult, productResult] = await Promise.all([
        supabase.from("inventory_items").select("*").order("name", { ascending: true }),
        supabase.from("inventory_movements").select("*").order("created_at", { ascending: false }).limit(50),
        supabase.from("inventory_reservations").select("*").order("created_at", { ascending: false }).limit(100),
        supabase.from("orders").select("id,reference,status").order("created_at", { ascending: false }).limit(100),
        supabase.from("products").select("id,name").order("name", { ascending: true }),
      ]);
      if (itemsResult.error) throw itemsResult.error;
      if (movementResult.error) throw movementResult.error;
      if (reservationResult.error) throw reservationResult.error;
      if (orderResult.error) throw orderResult.error;
      if (productResult.error) throw productResult.error;
      const rows = (itemsResult.data ?? []) as InventoryItem[];
      const signed = await Promise.all(rows.map(async (item) => {
        if (!item.image_path) return item;
        const { data, error } = await supabase.storage.from("inventory-private").createSignedUrl(item.image_path, 3600);
        if (error) throw error;
        return { ...item, image_url: data.signedUrl };
      }));
      setItems(signed);
      setMovements((movementResult.data ?? []) as InventoryMovement[]);
      setReservations((reservationResult.data ?? []) as InventoryReservation[]);
      setOrders((orderResult.data ?? []) as OrderOption[]);
      setProducts((productResult.data ?? []) as ProductOption[]);
      setMessage("");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo cargar el inventario privado. Comprueba las migraciones y tus permisos de administración."));
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  const uploadImage = async (file: File, userId: string) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      throw new Error("La imagen debe ser PNG, JPG o WebP y pesar menos de 5 MB.");
    }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${userId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from("inventory-private").upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (error) throw error;
    return path;
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!form.name.trim() || !form.unit.trim()) {
      setMessage("El nombre del artículo y su unidad son obligatorios.");
      return;
    }
    setSaving(true);
    setMessage("");
    let uploadedPath = "";
    let cleanupWarning = "";
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Tu sesión ha caducado.");
      const oldImagePath = form.image_path;
      const imagePath = imageFile ? await uploadImage(imageFile, user.id) : oldImagePath;
      if (imageFile) uploadedPath = imagePath;
      const { error } = await supabase.rpc("admin_save_inventory_item", {
        p_item_id: form.id || null,
        p_product_id: form.product_id || null,
        p_sku: (form.sku ?? "").trim() || null,
        p_name: form.name.trim(),
        p_category: form.category.trim(),
        p_unit: form.unit.trim(),
        p_initial_quantity: form.id ? 0 : Number(form.initial_quantity),
        p_low_stock_threshold: Number(form.low_stock_threshold),
        p_unit_cost: Number(form.unit_cost),
        p_supplier: form.supplier.trim(),
        p_storage_location: form.storage_location.trim(),
        p_notes: form.notes.trim(),
        p_image_path: imagePath,
        p_active: form.active,
      });
      if (error) throw error;
      if (imageFile && oldImagePath) {
        const { error: removeError } = await supabase.storage.from("inventory-private").remove([oldImagePath]);
        if (removeError) cleanupWarning = `No se pudo retirar la imagen anterior: ${removeError.message}`;
      }
      setForm(emptyForm());
      setImageFile(null);
      await load();
      setMessage(cleanupWarning || (form.id ? "Artículo actualizado." : "Artículo creado."));
    } catch (error) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from("inventory-private").remove([uploadedPath]);
        if (cleanupError) setMessage(`${authErrorMessage(error, "No se pudo guardar el artículo.")} No se pudo retirar la imagen nueva: ${cleanupError.message}`);
        else setMessage(authErrorMessage(error, "No se pudo guardar el artículo."));
      } else {
        setMessage(authErrorMessage(error, "No se pudo guardar el artículo."));
      }
    } finally {
      setSaving(false);
    }
  };

  const edit = (item: InventoryItem) => {
    document.querySelector<HTMLInputElement>("#inventory-editor input")?.focus();
    setForm({
      id: item.id,
      product_id: item.product_id ?? "",
      sku: item.sku ?? "",
      name: item.name,
      category: item.category,
      unit: item.unit,
      initial_quantity: 0,
      low_stock_threshold: Number(item.low_stock_threshold),
      unit_cost: Number(item.unit_cost),
      supplier: item.supplier,
      storage_location: item.storage_location,
      notes: item.notes,
      image_path: item.image_path,
      active: item.active,
    });
    setImageFile(null);
  };

  const adjustStock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const { error } = await supabase.rpc("admin_adjust_inventory_stock", {
        p_item_id: adjustmentId,
        p_quantity_delta: Number(adjustmentDelta) * (direction === "out" ? -1 : 1),
        p_note: adjustmentNote.trim(),
      });
      if (error) throw error;
      setAdjustmentId("");
      setAdjustmentDelta(""); setDirection("in");
      setAdjustmentNote("");
      await load();
      setMessage("Ajuste registrado en el historial de inventario.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo ajustar el inventario."));
    }
  };

  const reserveForOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const { error } = await supabase.rpc("admin_reserve_inventory_for_order", {
        p_order_id: orderId,
        p_item_id: reservationItemId,
        p_quantity: Number(reservationQuantity),
        p_note: reservationNote.trim(),
      });
      if (error) throw error;
      setReservationQuantity(1);
      setReservationNote("");
      await load();
      setMessage("Unidades reservadas para el pedido.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo reservar inventario para el pedido."));
    }
  };

  const releaseReservation = async (reservation: InventoryReservation) => {
    if (!window.confirm("¿Liberar esta reserva? Las unidades volverán al stock disponible del artículo.")) return;
    try {
      const { error } = await supabase.rpc("admin_release_inventory_reservation", { p_reservation_id: reservation.id });
      if (error) throw error;
      await load();
      setMessage("Reserva liberada y registrada.");
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo liberar la reserva."));
    }
  };

  const exportCsv = () => {
    const header = ["sku", "name", "category", "unit", "quantity_on_hand", "low_stock_threshold", "unit_cost", "supplier", "storage_location", "notes", "active", "product_id"];
    const body = items.map((item) => [
      item.sku, item.name, item.category, item.unit, item.quantity_on_hand, item.low_stock_threshold,
      item.unit_cost, item.supplier, item.storage_location, item.notes, item.active, item.product_id,
    ].map(csvCell).join(","));
    const csv = `\uFEFF${[header.join(","), ...body].join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `aria-inventario-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importCsv = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error("El CSV no puede superar 1 MB.");
      const csvRows = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
      if (csvRows.length < 2 || csvRows.length > 501) throw new Error("El archivo debe tener encabezados y entre 1 y 500 artículos.");
      const headers = csvRows[0]!.map((header) => header.trim().toLowerCase());
      const required = ["name", "quantity_on_hand"];
      if (required.some((header) => !headers.includes(header))) {
        throw new Error("El CSV debe incluir al menos las columnas «name» y «quantity_on_hand».");
      }
      const rows = csvRows.slice(1).map((values, index) => {
        const row = Object.fromEntries(headers.map((header, column) => [header, values[column] ?? ""]));
        const quantity = Number(row.quantity_on_hand);
        if (!Number.isFinite(quantity) || quantity < 0) throw new Error(`Stock inválido en la fila ${index + 2}.`);
        if (typeof row.name !== "string" || !row.name.trim()) throw new Error(`Falta el nombre en la fila ${index + 2}.`);
        return {
          sku: row.sku || "",
          name: row.name.trim(),
          category: row.category || "",
          unit: row.unit || "unidad",
          quantity_on_hand: quantity,
          low_stock_threshold: Number(row.low_stock_threshold || 0),
          unit_cost: Number(row.unit_cost || 0),
          supplier: row.supplier || "",
          storage_location: row.storage_location || "",
          notes: row.notes || "",
          active: row.active ? row.active.toLowerCase() !== "false" : true,
          product_id: row.product_id || null,
          image_path: "",
        };
      });
      if (!window.confirm("Se procesarán " + rows.length + " artículos. Revisa el archivo antes de continuar. ¿Importar ahora?")) return;
      const { data, error } = await supabase.rpc("admin_import_inventory_items", { p_rows: rows });
      if (error) throw error;
      await load();
      setMessage(`Importación completada: ${Number(data)} artículo(s) procesado(s).`);
    } catch (error) {
      setMessage(authErrorMessage(error, "No se pudo importar el CSV."));
    }
  };

  const filteredItems = items.filter((item) => {
    if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
    if (lowStockOnly && !needsRestock(item)) return false;
    const query = search.trim().toLocaleLowerCase("es");
    return !query || [item.name, item.sku ?? "", item.category, item.supplier].some((value) => value.toLocaleLowerCase("es").includes(query));
  });
  const categories = [...new Set(items.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const itemNames = new Map(items.map((item) => [item.id, item.name]));
  const orderReferences = new Map(orders.map((order) => [order.id, order.reference]));
  const productNames = new Map(products.map((product) => [product.id, product.name]));
  const lowStockCount = items.filter(needsRestock).length;

  return (
    <div className="inventory-manager">
      <p className="admin-manager-intro">Inventario privado: costes, proveedores, ubicaciones y notas solo son visibles para administradores. Cada cambio de stock queda registrado.</p>
      {message && <p className="manager-message" role="status" aria-live="polite">{message}</p>}
      {!loading && <div className="inventory-summary">
        <div>Artículos activos<strong>{items.filter(item => item.active).length}</strong></div>
        <div>Por reponer<strong>{lowStockCount}</strong></div>
        <div>Artículos con reservas<strong>{items.filter(item => item.quantity_reserved > 0).length}</strong></div>
        <div>Coste del stock activo<strong>{items.reduce((sum, item) => sum + (item.active ? item.quantity_on_hand * item.unit_cost : 0), 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" })}</strong></div>
      </div>}
      <div className="inventory-toolbar">
        <button className="button button-outline button-small" type="button" onClick={exportCsv} disabled={!items.length}><FileDown size={15} /> Exportar CSV</button>
        <label className="button button-outline button-small inventory-import"><FileUp size={15} /> Importar CSV<input type="file" accept=".csv,text/csv" onChange={(event) => void importCsv(event)} /></label>
        <button className="button button-outline button-small" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Actualizar</button>
        <span className={lowStockCount ? "inventory-low-count" : "inventory-low-count inventory-low-count-ok"}>{lowStockCount} artículo(s) en umbral bajo</span>
      </div>

      <form id="inventory-editor" className="manager-form" onSubmit={save}>
        <div className="manager-form-heading"><h2>{form.id ? "Editar artículo" : "Nuevo artículo"}</h2><button className="button button-outline button-small" type="button" onClick={() => { setForm(emptyForm()); setImageFile(null); }}><PackagePlus size={15} /> Nuevo artículo</button></div>
        <div className="manager-form-grid">
          <label>Nombre<input required maxLength={150} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Referencia (SKU)<input maxLength={100} value={form.sku ?? ""} onChange={(event) => setForm({ ...form, sku: event.target.value })} /></label>
          <label>Categoría<input maxLength={100} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></label>
          <label>Unidad<input required maxLength={40} value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="unidad, metro, bobina…" /></label>
          <label>Producto relacionado<select value={form.product_id ?? ""} onChange={(event) => setForm({ ...form, product_id: event.target.value })}><option value="">Sin producto asociado</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name}</option>)}</select></label>
          <label>Avisar cuando queden<input type="number" min="0" step="0.01" value={form.low_stock_threshold} onChange={(event) => setForm({ ...form, low_stock_threshold: Number(event.target.value) })} /></label>
          <label>Coste unitario (€)<input type="number" min="0" step="0.01" value={form.unit_cost} onChange={(event) => setForm({ ...form, unit_cost: Number(event.target.value) })} /></label>
          {!form.id && <label>Stock inicial<input type="number" min="0" step="0.01" value={form.initial_quantity} onChange={(event) => setForm({ ...form, initial_quantity: Number(event.target.value) })} /></label>}
          <label>Proveedor<input maxLength={200} value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} /></label>
          <label>Ubicación<input maxLength={200} value={form.storage_location} onChange={(event) => setForm({ ...form, storage_location: event.target.value })} /></label>
          <label className="manager-wide">Notas privadas<textarea rows={3} maxLength={4000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
          <label className="manager-wide">Imagen privada<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} /><small>PNG, JPG o WebP · máximo 5 MB. No se publica en la tienda.</small></label>
          <label className="manager-inline-check"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /> Artículo activo</label>
        </div>
        <button className="button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar artículo"}</button>
      </form>

      <section className="manager-list">
        <div className="manager-list-heading">
          <h2>Artículos ({filteredItems.length} de {items.length})</h2>
          <label className="manager-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Buscar artículos" placeholder="Nombre, SKU o proveedor" /></label>
          <label>Categoría<select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">Todas</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
          <label className="manager-inline-check"><input type="checkbox" checked={lowStockOnly} onChange={(event) => setLowStockOnly(event.target.checked)} /> Solo stock bajo</label>
        </div>
        {loading ? <p><LoaderCircle className="spin" size={16} /> Cargando inventario…</p> : filteredItems.length ? filteredItems.map((item) => (
          <article className="manager-list-row inventory-item-row" key={item.id}>
            {item.image_url ? <Image src={item.image_url} alt="" width={64} height={64} unoptimized /> : <div className="manager-image-empty"><Archive size={17} /></div>}
            <div className="manager-row-copy"><b>{item.name}{item.sku ? ` · ${item.sku}` : ""}</b><span>{item.category || "Sin categoría"} · {availableStock(item)} {item.unit} libres · {item.quantity_on_hand} en total · {item.quantity_reserved} reservadas · coste {Number(item.unit_cost).toFixed(2)} €/{item.unit}{item.product_id ? ` · ${productNames.get(item.product_id) ?? "Producto asociado"}` : ""}</span><small>{item.supplier || "Sin proveedor"}{item.storage_location ? ` · ${item.storage_location}` : ""}{item.notes ? ` · ${item.notes}` : ""}</small>{needsRestock(item) && <strong className="inventory-alert">Stock disponible en el umbral mínimo o por debajo</strong>}{!item.active && <strong className="inventory-inactive">Inactivo</strong>}</div>
            <button type="button" className="button button-outline button-small" onClick={() => edit(item)} aria-label={`Editar ${item.name}`}><Pencil size={15} /> Editar</button>
            <button type="button" className="button button-outline button-small" onClick={() => { setAdjustmentId(item.id); setAdjustmentDelta(""); setDirection("in"); setAdjustmentNote(""); }} aria-label={`Ajustar stock de ${item.name}`}><RotateCcw size={15} /> Ajustar</button>
          </article>
        )) : <p>{items.length ? "No hay artículos con estos filtros." : "Todavía no hay artículos de inventario."}</p>}
      </section>

      {adjustmentId && (
        <form key={adjustmentId} className="manager-form inventory-action-form" onSubmit={adjustStock}>
          <h2>Ajuste de stock · {itemNames.get(adjustmentId)}</h2>
          <label>Movimiento<select value={direction} onChange={(event) => setDirection(event.target.value)}><option value="in">Entrada</option><option value="out">Salida</option></select></label>
          <label>Cantidad<input autoFocus required type="number" min="0.01" step="0.01" value={adjustmentDelta} onChange={(event) => setAdjustmentDelta(event.target.value)} /></label>
          <label>Motivo<input required maxLength={1000} value={adjustmentNote} onChange={(event) => setAdjustmentNote(event.target.value)} /></label>
          <button className="button" type="submit">Registrar ajuste</button>
          <button className="button button-outline" type="button" onClick={() => setAdjustmentId("")}>Cancelar</button>
        </form>
      )}

      <form className="manager-form inventory-action-form" onSubmit={reserveForOrder}>
        <h2>Asignar materiales a un pedido</h2>
        <div className="manager-form-grid">
          <label>Pedido<select required value={orderId} onChange={(event) => setOrderId(event.target.value)}><option value="">Selecciona un pedido</option>{orders.filter((order) => !["cancelled", "delivered"].includes(order.status)).map((order) => <option value={order.id} key={order.id}>{order.reference} · {order.status}</option>)}</select></label>
          <label>Artículo<select required value={reservationItemId} onChange={(event) => setReservationItemId(event.target.value)}><option value="">Selecciona un artículo</option>{items.filter((item) => item.active).map((item) => <option value={item.id} key={item.id}>{item.name} · disponible {availableStock(item)} {item.unit}</option>)}</select></label>
          <label>Cantidad<input required type="number" min="0.01" step="0.01" value={reservationQuantity} onChange={(event) => setReservationQuantity(Number(event.target.value))} /></label>
          <label>Nota<input maxLength={1000} value={reservationNote} onChange={(event) => setReservationNote(event.target.value)} /></label>
        </div>
        <button className="button" type="submit">Reservar para el pedido</button>
      </form>

      <section className="manager-list">
        <h2>Reservas de pedidos</h2>
        {reservations.length ? reservations.map((reservation) => (
          <article className="manager-list-row" key={reservation.id}>
            <div className="manager-row-copy"><b>{itemNames.get(reservation.inventory_item_id) ?? "Artículo"} · {orderReferences.get(reservation.order_id) ?? "Pedido"}</b><span>{reservation.quantity} unidades · {reservation.status} · {formatDate(reservation.created_at)}{reservation.note ? ` · ${reservation.note}` : ""}</span></div>
            {reservation.status === "reserved" && <button className="button button-outline button-small" type="button" onClick={() => void releaseReservation(reservation)}><Trash2 size={14} /> Liberar</button>}
          </article>
        )) : <p>No hay reservas registradas.</p>}
      </section>

      <section className="manager-list">
        <h2>Movimientos recientes</h2>
        {movements.length ? movements.map((movement) => (
          <article className="manager-list-row" key={movement.id}>
            <div className="manager-row-copy"><b>{itemNames.get(movement.inventory_item_id) ?? "Artículo"} · {movement.movement_type}</b><span>{movement.quantity} unidades · variación {movement.quantity_delta} · {formatDate(movement.created_at)}{movement.order_id ? ` · ${orderReferences.get(movement.order_id) ?? "Pedido"}` : ""}{movement.note ? ` · ${movement.note}` : ""}</span></div>
          </article>
        )) : <p>No hay movimientos registrados.</p>}
      </section>
    </div>
  );
}
