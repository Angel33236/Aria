import assert from "node:assert/strict";
import { test } from "node:test";
import { unwrapSupabaseResult } from "../src/lib/supabase/query-result.ts";
import { renderOrderEmail, sendOrderEmail } from "../src/lib/orders/email.ts";

test("an empty Supabase result remains an empty catalog", () => {
  assert.deepEqual(unwrapSupabaseResult("products", { data: [], error: null }), []);
});

test("a Supabase error is logged and rethrown instead of becoming an empty catalog", () => {
  const error = {
    code: "PGRST205",
    message: "Could not find the table in the schema cache",
    details: null,
    hint: "Check the exposed schema",
  };
  const originalError = console.error;
  let loggedArguments;
  console.error = (...args) => {
    loggedArguments = args;
  };

  let thrownError;
  try {
    unwrapSupabaseResult("products", { data: null, error });
  } catch (caughtError) {
    thrownError = caughtError;
  } finally {
    console.error = originalError;
  }

  assert.equal(thrownError, error);
  assert.deepEqual(loggedArguments, ["products", error]);
});

test("Brevo receives the configured sender and a successful provider message id", async () => {
  const keys = ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "BREVO_SENDER_NAME"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  let requestUrl;
  let requestOptions;
  try {
    process.env.BREVO_API_KEY = "test-api-key";
    process.env.BREVO_SENDER_EMAIL = "sender@example.invalid";
    process.env.BREVO_SENDER_NAME = "ARIA test";
    globalThis.fetch = async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return new Response(JSON.stringify({ messageId: "provider-message-id" }), { status: 201 });
    };

    const result = await sendOrderEmail({
      to: "customer@example.invalid",
      subject: "Test",
      html: "<p>Test</p>",
    });

    assert.deepEqual(result, { ok: true, messageId: "provider-message-id" });
    assert.equal(requestUrl, "https://api.brevo.com/v3/smtp/email");
    assert.equal(requestOptions.headers["api-key"], "test-api-key");
    assert.deepEqual(JSON.parse(requestOptions.body).to, [{ email: "customer@example.invalid" }]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("Brevo provider errors are returned explicitly", async () => {
  const keys = ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "BREVO_SENDER_NAME"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  try {
    process.env.BREVO_API_KEY = "test-api-key";
    process.env.BREVO_SENDER_EMAIL = "sender@example.invalid";
    process.env.BREVO_SENDER_NAME = "ARIA test";
    globalThis.fetch = async () => new Response(JSON.stringify({ message: "Invalid sender", code: "invalid_parameter" }), { status: 400 });

    const result = await sendOrderEmail({ to: "customer@example.invalid", subject: "Test", html: "<p>Test</p>" });
    assert.deepEqual(result, { ok: false, error: "Invalid sender" });
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("order email content keeps the requested welcome and rejects unsafe media URLs", () => {
  const html = renderOrderEmail({
    name: "Clienta",
    email: "customer@example.invalid",
    phone: "",
    reference: "ARIA-2026-0001",
    items: [{
      name: "Producto",
      image_url: "javascript:alert(1)",
      unit_price: 10,
      quantity: 1,
      line_total: 10,
      fabric_name: "",
      color: "",
      personalization: "",
      notes: "",
    }],
    total: 10,
    isAdmin: false,
    siteUrl: "https://aria.example",
    deliveryMethod: "shipping",
    checkoutMethod: "email",
    instagramUsername: "",
    shippingAddress: "",
    addressLine2: "",
    postalCode: "",
    city: "",
    province: "",
    country: "",
    deliveryInstructions: "",
    notes: "",
    notificationType: "customer_received",
    createdAt: "2026-12-15T12:00:00.000Z",
    contactEmail: "contact@example.invalid",
    instagramUrl: "https://instagram.com/aria",
    trackingUrl: "javascript:alert(1)",
  });

  assert.match(html, /¡Muchísimas gracias por realizar tu pedido y confiar en Aria!/);
  assert.doesNotMatch(html, /javascript:/i);
});

test("Brevo identifica el bloqueo de IP sin mostrar la dirección", async (t) => {
  const keys = ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "BREVO_SENDER_NAME"];
  const previous = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, index) => {
    if (previous[index] === undefined) delete process.env[key];
    else process.env[key] = previous[index];
  }));
  keys.forEach(key => { process.env[key] = "test"; });
  t.mock.method(globalThis, "fetch", async () => Response.json({
    message: "We have detected you are using an unrecognised IP address 192.0.2.1",
  }, { status: 401 }));
  const result = await sendOrderEmail({ to: "test@example.invalid", subject: "QA", html: "QA" });
  assert.equal(result.ok, false);
  assert.match(result.error, /IP de envío/);
  assert.doesNotMatch(result.error, /192\.0\.2\.1/);
});
