"use client";

import { CustomizationFields } from "@/components/CustomizationFields";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { Check, Instagram, ShoppingBag, X, ZoomIn } from "lucide-react";
import type { Product, ProductCustomizationOption } from "@/lib/types";
import type { CartFabric } from "@/components/CartProvider";
import { useCart } from "@/components/CartProvider";
import type { SelectedCustomizations } from "@/lib/customizations";

function isOptionComplete(option: ProductCustomizationOption, value: string | string[] | number | undefined) {
  if (option.type === "number" && value !== undefined
    && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) return false;
  if (!option.enabled || !option.required) return true;
  if (value === undefined || value === "") return false;
  return !Array.isArray(value) || value.length > 0;
}

export function ProductDetailActions({
  product,
  fabrics,
  instagramUrl,
}: {
  product: Product;
  fabrics: CartFabric[];
  instagramUrl: string;
}) {
  const [fabricId, setFabricId] = useState("");
  const [selectedOptions, setSelectedOptions] = useState<SelectedCustomizations>({});
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [enlargedFabricId, setEnlargedFabricId] = useState("");
  const { addItem, ready } = useCart();

  const compatible = useMemo(() => fabrics.filter((fabric) =>
    product.fabricMode === "all" || product.compatibleFabricIds.includes(fabric.id),
  ), [fabrics, product.compatibleFabricIds, product.fabricMode]);
  const availableFabrics = compatible.filter((fabric) => fabric.availabilityState !== "out_of_stock");
  const chosenFabric = fabrics.find((fabric) => fabric.id === fabricId);
  const customizationsComplete = product.customizationOptions.every((option) =>
    isOptionComplete(option, selectedOptions[option.id]),
  );
  const fabricComplete = product.fabricMode === "none" || (
    Boolean(chosenFabric)
    && chosenFabric?.availabilityState !== "out_of_stock"
    && (product.fabricMode !== "selected" || product.compatibleFabricIds.includes(chosenFabric?.id ?? ""))
  );
  const noFabricAvailable = product.fabricMode !== "none" && availableFabrics.length === 0;
  const canAdd = ready && product.available && fabricComplete && customizationsComplete && !noFabricAvailable;

  useEffect(() => {
    if (!catalogOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (enlargedFabricId) setEnlargedFabricId("");
      else setCatalogOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [catalogOpen, enlargedFabricId]);

  const updateOption = (optionId: string, value: string | string[] | number) => {
    setSelectedOptions((current) => ({ ...current, [optionId]: value }));
  };

  return (
    <div className="detail-actions">
      {product.fabricMode !== "none" && (
        <div className={`detail-fabric-select${!fabricComplete ? " needs-selection" : ""}`}>
          <label htmlFor="product-fabric">Tela preferida <span aria-hidden="true">*</span></label>
          <div className="detail-fabric-controls">
            <select id="product-fabric" required value={fabricId} onChange={(event) => setFabricId(event.target.value)}>
              <option value="">Selecciona una tela</option>
              {availableFabrics.map((fabric) => <option value={fabric.id} key={fabric.id}>{fabric.name}</option>)}
            </select>
            <button type="button" className="fabric-catalog-trigger" onClick={() => setCatalogOpen(true)}>Explorar catálogo de telas</button>
          </div>
          {!fabricId && !noFabricAvailable && <small className="fabric-selection-hint">Selecciona una tela para continuar</small>}
          {noFabricAvailable && <p className="product-availability-warning">Actualmente no hay telas disponibles para este producto.</p>}
        </div>
      )}
      {product.customizationOptions.length > 0 && (
        <div className="product-customization-options" aria-label="Opciones de personalización">
          <CustomizationFields options={product.customizationOptions} selectedOptions={selectedOptions} updateOption={updateOption} />
        </div>
      )}
      <a className="button" href={instagramUrl} target="_blank" rel="noreferrer"><Instagram size={17} /> Consultar por Instagram</a>
      <button
        className="button button-outline add-to-cart"
        type="button"
        disabled={!canAdd}
        onClick={() => addItem(product.id, {
          fabricId,
          personalization: product.customizationOptions.length ? JSON.stringify(selectedOptions) : "",
        })}
      >
        <ShoppingBag size={16} /> {product.available ? "Añadir al carrito" : "No disponible"}
      </button>
      {catalogOpen && (
        <div className="fabric-explorer-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCatalogOpen(false);
        }}>
          <section className="fabric-explorer" role="dialog" aria-modal="true" aria-labelledby="fabric-explorer-title">
            <header>
              <div><span className="eyebrow">Personaliza tu pieza</span><h2 id="fabric-explorer-title">Catálogo de telas</h2><p>Estas son las telas compatibles con {product.name}. Las agotadas se muestran, pero no se pueden seleccionar.</p></div>
              <button type="button" className="icon-button" onClick={() => setCatalogOpen(false)} aria-label="Cerrar catálogo"><X size={18} /></button>
            </header>
            <div className="fabric-explorer-grid">
              {compatible.map((fabric) => {
                const available = fabric.availabilityState !== "out_of_stock";
                const isSelected = fabric.id === fabricId;
                return (
                  <article className={`fabric-explorer-card${isSelected ? " selected" : ""}`} key={fabric.id}>
                    <div className="fabric-explorer-image">
                      {fabric.image && <Image src={fabric.image} alt={fabric.name} fill sizes="(max-width: 560px) 42vw, 220px" />}
                      <button type="button" aria-label={`Ampliar ${fabric.name}`} onClick={() => setEnlargedFabricId(fabric.id)}><ZoomIn size={17} /></button>
                    </div>
                    <div className="fabric-explorer-copy">
                      <h3>{fabric.name}{isSelected && <Check size={15} />}</h3>
                      <p>{fabric.detail || fabric.color || "Tela artesanal"}</p>
                      <span className={`fabric-status${available ? " available" : " unavailable"}`}>{available ? "Disponible" : "Agotada temporalmente"}</span>
                      <button type="button" disabled={!available} onClick={() => { setFabricId(fabric.id); setCatalogOpen(false); }}>
                        {isSelected ? "Tela seleccionada" : "Elegir esta tela"}
                      </button>
                    </div>
                  </article>
                );
              })}
              {compatible.length === 0 && <p className="empty-state">No hay telas compatibles publicadas para este producto.</p>}
            </div>
          </section>
          {enlargedFabricId && (
            <div className="fabric-image-zoom" role="dialog" aria-modal="true" aria-label="Imagen ampliada de la tela">
              <button type="button" onClick={() => setEnlargedFabricId("")} aria-label="Cerrar imagen ampliada"><X size={20} /></button>
              {fabrics.find((fabric) => fabric.id === enlargedFabricId)?.image && (
                <Image src={fabrics.find((fabric) => fabric.id === enlargedFabricId)!.image!} alt={fabrics.find((fabric) => fabric.id === enlargedFabricId)?.name ?? ""} fill sizes="90vw" />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
