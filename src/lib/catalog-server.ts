import { createClient } from "@/lib/supabase/server";
import { fabrics as localFabrics, products as localProducts } from "@/lib/catalog";
import type { Product } from "@/lib/types";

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
};

type FabricRow = {
  id: string;
  name: string;
  detail: string;
  image_url: string;
  color: string;
  published: boolean;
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

export async function getPublicProducts(): Promise<Product[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("products")
      .select("id,name,category,price,image_url,tone,description,keywords,available,published")
      .eq("published", true)
      .order("sort_order", { ascending: true });

    if (error) throw error;
    return ((data ?? []) as ProductRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      price: Number(row.price),
      image: row.image_url,
      tone: row.tone,
      description: row.description,
      keywords: row.keywords ?? [],
      available: row.available,
    }));
  } catch (error) {
    console.error("No se pudo cargar el catálogo de Supabase; se muestran los productos locales existentes.", error);
    return localProducts;
  }
}

export async function getPublicFabrics() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("fabrics")
      .select("id,name,detail,image_url,color,published")
      .eq("published", true)
      .order("sort_order", { ascending: true });

    if (error) throw error;
    return ((data ?? []) as FabricRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      detail: row.detail,
      image: row.image_url,
      color: row.color,
    }));
  } catch (error) {
    console.error("No se pudo cargar el catálogo de telas de Supabase; se muestran las telas locales existentes.", error);
    return localFabrics;
  }
}

export async function getPublicBusinessSettings(): Promise<BusinessSettings> {
  const fallback = {
    brand_name: "ARIA Costura Artesanal",
    description: "Creaciones textiles hechas con cariño.",
    contact_email: "aria.costuraa@gmail.com",
    instagram_url: "https://www.instagram.com/aria.costura",
  };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("business_settings")
      .select("brand_name,description,contact_email,instagram_url")
      .eq("id", "main")
      .single();
    if (error) throw error;
    return data ?? fallback;
  } catch (error) {
    console.error("No se pudo cargar la información pública de Supabase; se conservan los datos actuales.", error);
    return fallback;
  }
}

export async function getPublicCreations(): Promise<PublicCreation[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("creations")
      .select("id,title,description,photo_url")
      .eq("published", true)
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return (data ?? []) as PublicCreation[];
  } catch (error) {
    console.error("No se pudieron cargar las creaciones públicas de Supabase.", error);
    return [];
  }
}
