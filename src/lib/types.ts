export type CustomizationValue = {
  id: string;
  label: string;
  price: number;
  enabled: boolean;
};

export type ProductCustomizationOption = {
  id: string;
  name: string;
  type: "select" | "radio" | "text" | "number" | "checkbox";
  required: boolean;
  enabled: boolean;
  values: CustomizationValue[];
  pricePerUnit: number;
};

export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  originalPrice?: number | null;
  image: string;
  tone: string;
  description: string;
  shortDescription?: string;
  galleryImages?: string[];
  preparationTime?: string;
  featured?: boolean;
  keywords: string[];
  available: boolean;
  fabricMode: "all" | "selected" | "none";
  compatibleFabricIds: string[];
  customizationOptions: ProductCustomizationOption[];
};
