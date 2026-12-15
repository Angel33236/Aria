import { createClient } from "@/lib/supabase/server";
import { unwrapSupabaseResult } from "@/lib/supabase/query-result";
import type { Product, ProductCustomizationOption } from "@/lib/types";

type ProductRow = {
  id: string;
  name: string;
  category: string;
  price: number;
  promotional_price: number | null;
  image_url: string;
  tone: string;
  description: string;
  short_description: string;
  long_description: string;
  gallery_urls: string[];
  preparation_time: string;
  featured: boolean;
  keywords: string[];
  available: boolean;
  published: boolean;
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
  availability_state: "available" | "out_of_stock" | "discontinued" | "hidden";
};

export type BusinessSettings = {
  brand_name: string;
  description: string;
  contact_email: string;
  instagram_url: string;
};

export type PublicCreation = {
  id: string;
  title: string;
  description: string;
  photo_url: string;
};

export type PublicPromotion = PublicCreation & {
  show_home: boolean;
  featured: boolean;
  placement: "none" | "banner" | "card" | "announcement";
  starts_at: string | null;
  ends_at: string | null;
  button_text: string;
  button_url: string;
  sort_order: number;
};

export type PublicFabric = {
  id: string;
  name: string;
  detail: string;
  image: string;
  color: string;
  availabilityState: "available" | "out_of_stock";
};

export async function getPublicProducts(): Promise<Product[]> {
  const supabase = await createClient();
  const [productResult, compatibilityResult] = await Promise.all([
    supabase
      .from("products")
      .select("id,name,category,price,promotional_price,image_url,tone,description,short_description,long_description,gallery_urls,preparation_time,featured,keywords,available,published,fabric_mode,customization_options,archived_at")
      .eq("published", true)
      .is("archived_at", null)
      .order("sort_order", { ascending: true }),
    supabase.from("product_fabrics").select("product_id,fabric_id"),
  ]);

  const data = unwrapSupabaseResult("No se pudo cargar el catálogo de productos de Supabase.", productResult);
  const compatibilityData = unwrapSupabaseResult("No se pudo cargar la compatibilidad de telas de Supabase.", compatibilityResult);
  const compatibleFabrics = new Map<string, string[]>();
  for (const link of compatibilityData ?? []) {
    const current = compatibleFabrics.get(link.product_id) ?? [];
    current.push(link.fabric_id);
    compatibleFabrics.set(link.product_id, current);
  }
  return ((data ?? []) as ProductRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    price: Number(row.promotional_price ?? row.price),
    originalPrice: row.promotional_price === null ? null : Number(row.price),
    image: row.image_url,
    tone: row.tone,
    description: row.long_description || row.description,
    shortDescription: row.short_description || row.description,
    galleryImages: [row.image_url, ...(row.gallery_urls ?? [])].filter(Boolean),
    preparationTime: row.preparation_time,
    featured: row.featured,
    keywords: row.keywords ?? [],
    available: row.available,
    fabricMode: row.fabric_mode ?? "all",
    compatibleFabricIds: compatibleFabrics.get(row.id) ?? [],
    customizationOptions: row.customization_options ?? [],
  }));
}

export async function getPublicFabrics(): Promise<PublicFabric[]> {
  const supabase = await createClient();
  const result = await supabase
    .from("fabrics")
    .select("id,name,detail,image_url,color,published,availability_state")
    .eq("published", true)
    .in("availability_state", ["available", "out_of_stock"])
    .order("sort_order", { ascending: true });

  const data = unwrapSupabaseResult("No se pudo cargar el catálogo de telas de Supabase.", result);
  return ((data ?? []) as FabricRow[])
    .filter((row): row is FabricRow & { availability_state: PublicFabric["availabilityState"] } =>
      row.availability_state === "available" || row.availability_state === "out_of_stock",
    )
    .map((row) => ({
      id: row.id,
      name: row.name,
      detail: row.detail,
      image: row.image_url,
      color: row.color,
      availabilityState: row.availability_state,
    }));
}

export async function getPublicBusinessSettings(): Promise<BusinessSettings> {
  const supabase = await createClient();
  const result = await supabase
    .from("business_settings")
    .select("brand_name,description,contact_email,instagram_url")
    .eq("id", "main")
    .maybeSingle();
  const data = unwrapSupabaseResult("No se pudo cargar la información pública de Supabase.", result);
  if (!data) {
    throw new Error("No existe la configuración principal del negocio en Supabase.");
  }
  return data;
}

export async function getPublicCreations(): Promise<PublicCreation[]> {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const result = await supabase
    .from("creations")
    .select("id,title,description,photo_url,show_about,starts_at,ends_at")
    .eq("published", true)
    .eq("show_about", true)
    .order("sort_order", { ascending: true });
  const data = unwrapSupabaseResult("No se pudieron cargar las creaciones públicas de Supabase.", result);
  return ((data ?? []) as Array<PublicCreation & { show_about: boolean; starts_at: string | null; ends_at: string | null }>)
    .filter((creation) => (!creation.starts_at || creation.starts_at <= now) && (!creation.ends_at || creation.ends_at >= now))
    .map(({ id, title, description, photo_url }) => ({ id, title, description, photo_url }));
}

export async function getPublicPromotions(): Promise<PublicPromotion[]> {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const result = await supabase
    .from("creations")
    .select("id,title,description,photo_url,show_home,featured,placement,starts_at,ends_at,button_text,button_url,sort_order")
    .eq("published", true)
    .eq("show_home", true)
    .neq("placement", "none")
    .order("sort_order", { ascending: true });
  const data = unwrapSupabaseResult("No se pudieron cargar las novedades de inicio.", result);
  return ((data ?? []) as PublicPromotion[])
    .filter((item) => (!item.starts_at || item.starts_at <= now) && (!item.ends_at || item.ends_at >= now));
}
