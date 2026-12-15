"use client";

import Image from "next/image";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import type { Product } from "@/lib/types";
import { euro } from "@/lib/catalog";
import { formatCustomizations, getCustomizationSurcharge, parseCustomizations } from "@/lib/customizations";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth-context";

export type CartLine = {
  id: string;
  productId: string;
  quantity: number;
  fabricId: string;
  color: string;
  personalization: string;
  notes: string;
};

export type CartFabric = {
  id: string;
  name: string;
  detail?: string;
  image?: string;
  color?: string;
  availabilityState?: "available" | "out_of_stock";
};

type GuestCart = { id: string; items: CartLine[] };
type CartContextValue = {
  lines: CartLine[];
  products: Product[];
  fabrics: CartFabric[];
  ready: boolean;
  authenticated: boolean;
  drawerOpen: boolean;
  authDialogOpen: boolean;
  message: string;
  totalItems: number;
  subtotal: number;
  addItem: (productId: string, changes?: Partial<Pick<CartLine, "fabricId" | "color" | "personalization" | "notes">>) => void;
  updateItem: (id: string, changes: Partial<Pick<CartLine, "quantity" | "fabricId" | "color" | "personalization" | "notes">>) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  closeAuthDialog: () => void;
  beginCheckout: () => void;
};

const guestCartKey = "aria-cart-guest-v1";
const context = createContext<CartContextValue | null>(null);

function randomId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function readGuestCart(): GuestCart {
  try {
    const stored = localStorage.getItem(guestCartKey);
    if (stored) {
      const value: unknown = JSON.parse(stored);
      if (typeof value === "object" && value !== null && "id" in value && "items" in value
        && typeof value.id === "string" && Array.isArray(value.items)) {
        return { id: value.id, items: parseLines(value.items) };
      }
    }
  } catch {
    return { id: randomId(), items: [] };
  }
  return { id: randomId(), items: [] };
}

function parseLines(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): CartLine[] => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return [];
    const line = entry as Record<string, unknown>;
    if (typeof line.productId !== "string" || !line.productId
      || typeof line.quantity !== "number" || !Number.isInteger(line.quantity)
      || line.quantity < 1 || line.quantity > 99) return [];
    return [{
      id: typeof line.id === "string" ? line.id : randomId(),
      productId: line.productId,
      quantity: line.quantity,
      fabricId: typeof line.fabricId === "string" ? line.fabricId.slice(0, 120) : "",
      color: typeof line.color === "string" ? line.color.slice(0, 100) : "",
      personalization: typeof line.personalization === "string" ? line.personalization.slice(0, 500) : "",
      notes: typeof line.notes === "string" ? line.notes.slice(0, 1000) : "",
    }];
  }).slice(0, 50);
}

function variantKey(line: CartLine) {
  return JSON.stringify([
    line.productId,
    line.fabricId,
    line.color.trim().toLocaleLowerCase("es"),
    line.personalization.trim().toLocaleLowerCase("es"),
    line.notes.trim().toLocaleLowerCase("es"),
  ]);
}

function mergeCartLines(left: CartLine[], right: CartLine[], addQuantities: boolean): CartLine[] {
  const result = new Map<string, CartLine>();
  for (const line of [...left, ...right]) {
    const key = variantKey(line);
    const existing = result.get(key);
    result.set(key, existing
      ? { ...existing, quantity: Math.min(99, addQuantities ? existing.quantity + line.quantity : Math.max(existing.quantity, line.quantity)) }
      : { ...line });
  }
  return [...result.values()].slice(0, 50);
}

export function useCart() {
  const value = useContext(context);
  if (!value) throw new Error("useCart debe utilizarse dentro de CartProvider.");
  return value;
}

export function CartProvider({
  products,
  fabrics,
  children,
}: {
  products: Product[];
  fabrics: CartFabric[];
  children: ReactNode;
}) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState("");
  const [accountCartReady, setAccountCartReady] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [message, setMessage] = useState("");
  const linesRef = useRef(lines);
  const lastSavedRef = useRef("");
  const guestRef = useRef<GuestCart>({ id: "", items: [] });
  const authLoadId = useRef(0);
  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const commitLines = useCallback((next: CartLine[]) => {
    const normalized = next.slice(0, 50);
    linesRef.current = normalized;
    setLines(normalized);
  }, []);

  const saveGuestCart = useCallback((next: CartLine[]) => {
    const cart = { ...guestRef.current, items: next };
    guestRef.current = cart;
    try {
      localStorage.setItem(guestCartKey, JSON.stringify(cart));
    } catch {
      setMessage("No se pudo guardar el carrito en este navegador. Mantén esta pestaña abierta.");
    }
  }, []);

  const loadAccountCart = useCallback(async (accountId: string) => {
    const requestId = ++authLoadId.current;
    setAccountCartReady(false);
    setUserId(accountId);
    const guest = readGuestCart();
    const { data, error } = await supabase.rpc("merge_own_cart", {
      p_guest_cart_id: guest.id,
      p_guest_items: guest.items,
    });
    if (requestId !== authLoadId.current) return;
    if (error) {
      setMessage(`No se pudo sincronizar el carrito con tu cuenta: ${error.message}`);
      return;
    }
    const merged = parseLines(data);
    const clearedGuest = { id: randomId(), items: [] };
    try {
      localStorage.setItem(guestCartKey, JSON.stringify(clearedGuest));
    } catch {
      setMessage("El carrito se sincronizó, pero no se pudo limpiar la copia local.");
    }
    guestRef.current = clearedGuest;
    lastSavedRef.current = JSON.stringify(merged);
    setUserId(accountId);
    setAccountCartReady(true);
    commitLines(merged);
    setMessage("");
  }, [commitLines, supabase]);

  useEffect(() => {
    const guest = readGuestCart();
    guestRef.current = guest;
    commitLines(guest.items);
    setReady(true);
  }, [commitLines]);

  useEffect(() => {
    if (authLoading) return;
    if (user) {
      void loadAccountCart(user.id);
      return;
    }

    authLoadId.current += 1;
    lastSavedRef.current = "";
    setUserId("");
    setAccountCartReady(false);
    const currentGuest = readGuestCart();
    guestRef.current = currentGuest;
    commitLines(currentGuest.items);
  }, [authLoading, commitLines, loadAccountCart, user]);

  useEffect(() => {
    if (!ready) return;
    if (!userId) {
      saveGuestCart(lines);
      return;
    }
    if (!accountCartReady) return;
    const serialized = JSON.stringify(lines);
    if (serialized === lastSavedRef.current) return;
    const timeout = window.setTimeout(async () => {
      const { error } = await supabase.from("user_carts").upsert({
        user_id: userId,
        items: lines,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      if (error) {
        setMessage(`No se pudo sincronizar el carrito: ${error.message}`);
        return;
      }
      lastSavedRef.current = serialized;
      setMessage("");
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [accountCartReady, lines, ready, saveGuestCart, supabase, userId]);

  useEffect(() => {
    if (!userId || !accountCartReady) return;
    const channel = supabase
      .channel(`aria-cart-${userId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "user_carts",
        filter: `user_id=eq.${userId}`,
      }, (payload) => {
        if (payload.eventType === "DELETE") return;
        const row = payload.new as { items?: unknown };
        const remote = parseLines(row.items);
        const merged = mergeCartLines(linesRef.current, remote, false);
        if (JSON.stringify(merged) !== JSON.stringify(linesRef.current)) {
          lastSavedRef.current = JSON.stringify(merged);
          commitLines(merged);
        }
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setMessage("No se pudo activar la sincronización en tiempo real del carrito.");
        }
      });
    return () => { void supabase.removeChannel(channel); };
  }, [accountCartReady, commitLines, supabase, userId]);

  const addItem = useCallback((
    productId: string,
    changes: Partial<Pick<CartLine, "fabricId" | "color" | "personalization" | "notes">> = {},
  ) => {
    const product = productMap.get(productId);
    if (!product || !product.available) {
      setMessage("Este producto no está disponible para añadir al carrito.");
      return;
    }
    if (product.fabricMode !== "none") {
      const selectedFabric = fabrics.find((fabric) => fabric.id === changes.fabricId);
      if (!selectedFabric || selectedFabric.availabilityState === "out_of_stock"
        || (product.fabricMode === "selected" && !product.compatibleFabricIds.includes(selectedFabric.id))) {
        setMessage("Selecciona una tela disponible y compatible para continuar.");
        return;
      }
    }
    const selectedCustomizations = parseCustomizations(changes.personalization ?? "");
    const missingOption = product.customizationOptions.find((option) => {
      if (!option.enabled || !option.required) return false;
      const selected = selectedCustomizations[option.id];
      return selected === undefined || selected === "" || (Array.isArray(selected) && selected.length === 0);
    });
    if (missingOption) {
      setMessage(`Completa la opción «${missingOption.name}» para continuar.`);
      return;
    }
    const newLine: CartLine = {
      id: randomId(),
      productId,
      quantity: 1,
      fabricId: changes.fabricId ?? "",
      color: changes.color ?? "",
      personalization: changes.personalization ?? "",
      notes: changes.notes ?? "",
    };
    const existing = linesRef.current.find((line) => variantKey(line) === variantKey(newLine));
    if (!existing && linesRef.current.length >= 50) {
      setMessage("El carrito puede contener como máximo 50 variantes.");
      return;
    }
    commitLines(existing
      ? linesRef.current.map((line) => line.id === existing.id ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line)
      : [...linesRef.current, newLine]);
    setMessage(`${product.name} añadido al carrito.`);
    setDrawerOpen(true);
    window.setTimeout(() => setMessage(""), 3200);
  }, [commitLines, fabrics, productMap]);

  const updateItem = useCallback((id: string, changes: Partial<Pick<CartLine, "quantity" | "fabricId" | "color" | "personalization" | "notes">>) => {
    const updated = linesRef.current.map((line) => line.id === id
      ? { ...line, ...changes, quantity: Math.max(1, Math.min(99, Math.trunc(changes.quantity ?? line.quantity))) }
      : line);
    commitLines(mergeCartLines([], updated, true));
  }, [commitLines]);

  const removeItem = useCallback((id: string) => {
    commitLines(linesRef.current.filter((line) => line.id !== id));
  }, [commitLines]);

  const clearCart = useCallback(() => {
    commitLines([]);
    setMessage("");
  }, [commitLines]);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const beginCheckout = useCallback(() => {
    setDrawerOpen(false);
    const invalidLine = linesRef.current.find((line) => {
      const product = productMap.get(line.productId);
      if (!product || !product.available) return true;
      if (product.fabricMode === "none" && line.fabricId) return true;
      if (product.fabricMode !== "none") {
        const fabric = fabrics.find((entry) => entry.id === line.fabricId);
        if (!fabric || fabric.availabilityState === "out_of_stock"
          || (product.fabricMode === "selected" && !product.compatibleFabricIds.includes(fabric.id))) return true;
      }
      const selected = parseCustomizations(line.personalization);
      return product.customizationOptions.some((option) => {
        const value = selected[option.id];
        return option.enabled && option.required
          && (value === undefined || value === "" || (Array.isArray(value) && value.length === 0));
      });
    });
    if (invalidLine) {
      setMessage("Revisa la disponibilidad y personalización de los productos en el carrito antes de tramitar el pedido.");
      router.push("/carrito");
      return;
    }
    if (userId) {
      router.push("/checkout");
    } else {
      setAuthDialogOpen(true);
    }
  }, [fabrics, productMap, router, userId]);
  const closeAuthDialog = useCallback(() => setAuthDialogOpen(false), []);

  const productById = productMap;
  const totalItems = lines.reduce((total, line) => total + line.quantity, 0);
  const subtotal = lines.reduce((total, line) => {
    const product = productById.get(line.productId);
    return total + ((product?.price ?? 0) + (product ? getCustomizationSurcharge(product, line.personalization) : 0)) * line.quantity;
  }, 0);
  const value: CartContextValue = {
    lines,
    products,
    fabrics,
    ready,
    authenticated: Boolean(userId),
    drawerOpen,
    authDialogOpen,
    message,
    totalItems,
    subtotal,
    addItem,
    updateItem,
    removeItem,
    clearCart,
    openDrawer,
    closeDrawer,
    closeAuthDialog,
    beginCheckout,
  };

  return (
    <context.Provider value={value}>
      {children}
      <CartDrawer />
      {authDialogOpen && <CheckoutAuthDialog onClose={() => setAuthDialogOpen(false)} />}
      {message && <div className="cart-toast" role="status" aria-live="polite">{message}</div>}
    </context.Provider>
  );
}

function CheckoutAuthDialog({ onClose }: { onClose: () => void }) {
  const returnPath = encodeURIComponent("/checkout");
  return (
    <div className="cart-auth-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="cart-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="cart-auth-title">
        <button type="button" onClick={onClose} aria-label="Cerrar ventana" className="cart-auth-close"><X size={18} /></button>
        <span className="eyebrow">Un momento</span>
        <h2 id="cart-auth-title">Inicia sesión para tramitar tu pedido</h2>
        <p>Conservaremos los productos de tu carrito mientras accedes o creas tu cuenta.</p>
        <Link className="button" href={`/iniciar-sesion?next=${returnPath}`} onClick={onClose}>Iniciar sesión</Link>
        <Link className="button button-outline" href={`/registrarse?next=${returnPath}`} onClick={onClose}>Crear una cuenta</Link>
      </section>
    </div>
  );
}

export function CartHeaderButton() {
  const { totalItems, ready, drawerOpen, openDrawer } = useCart();
  return (
    <button className="cart-header-button" type="button" onClick={openDrawer} aria-label={`Abrir carrito${totalItems ? `, ${totalItems} productos` : ""}`} aria-expanded={drawerOpen}>
      <ShoppingBag size={19} />
      {totalItems > 0 && <span className="cart-count" aria-label={`${totalItems} productos`}>{totalItems > 99 ? "99+" : totalItems}</span>}
      {!ready && <span className="sr-only">Cargando carrito</span>}
    </button>
  );
}

export function AddToCartButton({ product, fabricId = "" }: { product: Product; fabricId?: string }) {
  const { addItem, ready } = useCart();
  const customizationRequired = product.customizationOptions.some((option) => option.enabled && option.required);
  if ((product.fabricMode !== "none" || customizationRequired) && product.available) {
    return <Link className="button button-outline add-to-cart" href={`/productos/${product.id}`}>Personalizar antes de añadir</Link>;
  }
  return (
    <button
      type="button"
      className="button button-outline add-to-cart"
      onClick={() => addItem(product.id, { fabricId })}
      disabled={!ready || !product.available}
    >
      <ShoppingBag size={16} /> {product.available ? "Añadir al carrito" : "No disponible"}
    </button>
  );
}

function CartDrawer() {
  const {
    lines, products, fabrics, totalItems, subtotal, drawerOpen,
    closeDrawer, removeItem, updateItem, beginCheckout,
  } = useCart();
  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const fabricMap = useMemo(() => new Map(fabrics.map((fabric) => [fabric.id, fabric.name])), [fabrics]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") closeDrawer(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [closeDrawer, drawerOpen]);

  return (
    <div className={`cart-drawer-backdrop${drawerOpen ? " open" : ""}`} aria-hidden={!drawerOpen}>
      {drawerOpen && <button className="cart-drawer-scrim" type="button" onClick={closeDrawer} aria-label="Cerrar carrito" />}
      <aside className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-drawer-title" aria-hidden={!drawerOpen}>
        <header><div><span className="eyebrow">Tu selección</span><h2 id="cart-drawer-title">Carrito ({totalItems})</h2></div><button type="button" onClick={closeDrawer} aria-label="Cerrar carrito"><X size={20} /></button></header>
        {lines.length === 0
          ? <div className="cart-empty"><ShoppingBag size={28} /><p>Aún no has añadido productos.</p><Link className="button button-outline" href="/productos" onClick={closeDrawer}>Seguir comprando</Link></div>
          : <>
            <div className="cart-drawer-lines">{lines.map((line) => {
              const product = productMap.get(line.productId);
              if (!product) return null;
              const customization = formatCustomizations(product, line.personalization);
              return (
                <article className="cart-drawer-line" key={line.id}>
                  <Image src={product.image} alt={product.name} width={66} height={66} unoptimized />
                  <div className="cart-line-copy"><strong>{product.name}</strong><span>{[product.fabricMode === "none" ? "" : fabricMap.get(line.fabricId) ?? "Selecciona una tela", line.color, customization].filter(Boolean).join(" · ") || "Sin personalización"}</span><b>{euro((product.price + getCustomizationSurcharge(product, line.personalization)) * line.quantity)}</b>
                    <div className="cart-quantity"><button type="button" aria-label={`Reducir ${product.name}`} onClick={() => line.quantity === 1 ? removeItem(line.id) : updateItem(line.id, { quantity: line.quantity - 1 })}><Minus size={13} /></button><span>{line.quantity}</span><button type="button" aria-label={`Aumentar ${product.name}`} onClick={() => updateItem(line.id, { quantity: line.quantity + 1 })} disabled={line.quantity >= 99}><Plus size={13} /></button><button type="button" className="cart-remove" onClick={() => removeItem(line.id)} aria-label={`Eliminar ${product.name}`}><Trash2 size={14} /></button></div>
                  </div>
                </article>
              );
            })}</div>
            <footer><p><span>Subtotal orientativo</span><strong>{euro(subtotal)}</strong></p><small>Los gastos de envío se confirman según la dirección. No hay pagos online.</small><button className="button" type="button" onClick={beginCheckout}>Tramitar pedido <ShoppingBag size={16} /></button><Link href="/carrito" onClick={closeDrawer}>Ver carrito completo</Link></footer>
          </>}
      </aside>
    </div>
  );
}

export function CartLoading() {
  return <p className="cart-loading"><LoaderCircle className="spin" size={18} /> Cargando carrito…</p>;
}
