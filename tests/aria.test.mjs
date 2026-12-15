import test from "node:test";
import assert from "node:assert/strict";
import { availableStock, needsRestock } from "../src/lib/inventory.ts";
import { getCustomizationSurcharge, parseCustomizations } from "../src/lib/customizations.ts";
import { requireOrderAdmin } from "../src/lib/orders/admin-auth.ts";
import { renderOrderEmail, escapeEmailHtml } from "../src/lib/orders/email.ts";

const item = { quantity_on_hand: 1.1, quantity_reserved: 0.9, active: true, low_stock_threshold: 0.2 };
test("Las reservas descuentan metros sin errores de redondeo", () => assert.equal(availableStock(item), 0.2));
test("Al liberar la reserva desaparece el aviso de stock", () => {
  assert.ok(needsRestock(item));
  assert.equal(needsRestock({ ...item, quantity_reserved: 0 }), false);
});
test("El filtro excluye los artículos inactivos", () => assert.equal(needsRestock({ ...item, active: false }), false));
test("Personalizaciones mal formadas no se cobran", () => {
  for (const raw of ["null", "[]", "{", '{"a":false}']) assert.deepEqual(parseCustomizations(raw), {});
});
const product = { customizationOptions: [
  { id: "n", enabled: true, type: "number", pricePerUnit: 2 },
  { id: "color", enabled: true, type: "select", values: [{ id: "rosa", enabled: true, price: 3 }, { id: "gris", enabled: false, price: 9 }] }
] };
test("Se suman las unidades y el suplemento de color", () =>
  assert.equal(getCustomizationSurcharge(product, '{"n":3,"color":"rosa"}'), 9));
test("No se descuentan importes negativos ni se cobran colores desactivados", () =>
  assert.equal(getCustomizationSurcharge(product, '{"n":-3,"color":"gris"}'), 0));
for (const [user, role, status] of [[null, false, 401], [{}, false, 403], [{}, true, 200]]) {
  test("Permisos de gestión de pedidos " + status, async () => {
    const result = await requireOrderAdmin({
      auth: { getUser: async () => ({ data: { user } }) },
      rpc: async name => { assert.equal(name, "is_admin"); return { data: role }; }
    });
    assert.equal(result.authorized ? 200 : result.status, status);
  });
}
test("Los textos de cliente se escapan en el correo", () => assert.equal(escapeEmailHtml("<b>&"), "&lt;b&gt;&amp;"));
test("El aviso de pedido incluye cantidades, importes y personalización", () => {
  const html = renderOrderEmail({
    name: "Prueba", email: "qa@example.invalid", reference: "QA-123", total: 14, phone: "",
    notes: "", siteUrl: "https://example.invalid", notificationType: "order_confirmed",
    deliveryMethod: "pickup", checkoutMethod: "email", createdAt: "2026-01-01",
    contactEmail: "qa@example.invalid", instagramUrl: "", instagramUsername: "",
    items: [{ name: "Bolsa", image_url: "", quantity: 2, unit_price: 7, line_total: 14, personalization: "A&B" }]
  });
  for (const value of ["QA-123", "A&amp;B", "14.00", "7.00"]) assert.ok(html.includes(value));
});

test("Sin cookie de sesión se pide iniciar sesión", async () => {
  const result = await requireOrderAdmin({
    auth: { getUser: async () => ({ data: { user: null }, error: { name: "AuthSessionMissingError" } }) }
  });
  assert.equal(result.status, 401);
});
