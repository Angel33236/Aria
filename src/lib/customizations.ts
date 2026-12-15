import type { Product, ProductCustomizationOption } from "@/lib/types";

export type SelectedCustomizations = Record<string, string | string[] | number>;

export function parseCustomizations(value: string): SelectedCustomizations {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, selected]) =>
        typeof selected === "string"
        || typeof selected === "number"
        || (Array.isArray(selected) && selected.every((entry) => typeof entry === "string")),
      ),
    ) as SelectedCustomizations;
  } catch {
    return {};
  }
}

function optionValueLabel(option: ProductCustomizationOption, id: string) {
  return option.values.find((value) => value.id === id && value.enabled)?.label ?? id;
}

export function formatCustomizations(product: Product, serialized: string) {
  const selected = parseCustomizations(serialized);
  const formatted = product.customizationOptions.flatMap((option) => {
    if (!option.enabled) return [];
    const value = selected[option.id];
    if (value === undefined || value === "") return [];
    const label = Array.isArray(value)
      ? value.map((id) => optionValueLabel(option, id)).join(", ")
      : typeof value === "string" && ["select", "radio"].includes(option.type)
        ? optionValueLabel(option, value)
        : String(value);
    return label ? [`${option.name}: ${label}`] : [];
  });
  return formatted.length ? formatted.join(" · ") : serialized && !serialized.startsWith("{") ? serialized : "";
}

export function getCustomizationSurcharge(product: Product, serialized: string) {
  const selected = parseCustomizations(serialized);
  return product.customizationOptions.reduce((sum, option) => {
    if (!option.enabled) return sum;
    const value = selected[option.id];
    if (value === undefined || value === "") return sum;
    if (option.type === "number") {
      return sum + (typeof value === "number" ? Math.max(0, value) : 0) * option.pricePerUnit;
    }
    const ids = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
    return sum + ids.reduce((valueSum, id) => {
      const optionValue = option.values.find((entry) => entry.id === id && entry.enabled);
      return valueSum + (optionValue?.price ?? 0);
    }, 0);
  }, 0);
}
