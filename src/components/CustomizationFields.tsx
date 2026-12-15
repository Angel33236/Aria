import type { ProductCustomizationOption } from "@/lib/types";
import type { SelectedCustomizations } from "@/lib/customizations";

export function CustomizationFields({ options, selectedOptions, updateOption, prefix = "custom" }: {
  options: ProductCustomizationOption[];
  selectedOptions: SelectedCustomizations;
  updateOption: (id: string, value: string | string[] | number) => void;
  prefix?: string;
}) {
  const renderCustomization = (option: ProductCustomizationOption) => {
    if (!option.enabled) return null;
    const value = selectedOptions[option.id];
    const enabledValues = option.values.filter((entry) => entry.enabled);
    return (
      <fieldset className="product-customization-field" key={option.id}>
        <legend>{option.name}{option.required && <span aria-hidden="true"> *</span>}{!option.required && <small> · opcional</small>}</legend>
        {option.type === "select" && (
          <select
            required={option.required}
            value={typeof value === "string" ? value : ""}
            onChange={(event) => updateOption(option.id, event.target.value)}
          >
            <option value="">Selecciona una opción</option>
            {enabledValues.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}{entry.price ? ` (+${entry.price.toFixed(2)} €)` : ""}</option>)}
          </select>
        )}
        {option.type === "radio" && (
          <div className="product-customization-choices">
            {enabledValues.map((entry) => (
              <label key={entry.id}>
                <input type="radio" name={`${prefix}-${option.id}`} required={option.required} checked={value === entry.id} onChange={() => updateOption(option.id, entry.id)} />
                <span>{entry.label}{entry.price ? ` (+${entry.price.toFixed(2)} €)` : ""}</span>
              </label>
            ))}
          </div>
        )}
        {option.type === "checkbox" && (
          <div className="product-customization-choices">
            {enabledValues.map((entry) => {
              const checkedValues = Array.isArray(value) ? value : [];
              return (
                <label key={entry.id}>
                  <input
                    type="checkbox"
                    checked={checkedValues.includes(entry.id)}
                    onChange={(event) => updateOption(option.id, event.target.checked
                      ? [...checkedValues, entry.id]
                      : checkedValues.filter((id) => id !== entry.id))}
                  />
                  <span>{entry.label}{entry.price ? ` (+${entry.price.toFixed(2)} €)` : ""}</span>
                </label>
              );
            })}
          </div>
        )}
        {option.type === "text" && (
          <input
            type="text"
            required={option.required}
            maxLength={300}
            value={typeof value === "string" ? value : ""}
            onChange={(event) => updateOption(option.id, event.target.value)}
          />
        )}
        {option.type === "number" && (
          <input
            type="number"
            required={option.required}
            min="0"
            step="any"
            value={typeof value === "number" ? value : ""}
            onChange={(event) => updateOption(option.id, event.target.value === "" ? "" : Number(event.target.value))}
          />
        )}
        {option.type === "number" && option.pricePerUnit > 0 && <small>Suplemento configurado: {option.pricePerUnit.toFixed(2)} € por unidad de medida.</small>}
      </fieldset>
    );
  };

  return <>{options.map(renderCustomization)}</>;
}
