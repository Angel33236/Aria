import test from "node:test";
import assert from "node:assert/strict";
import { authErrorMessage } from "../src/lib/auth-errors.ts";

test("registro restringido por el correo predeterminado", () => {
  const result = authErrorMessage({ code: "email_address_not_authorized" }, "Error");
  assert.match(result, /servicio de correo/);
  assert.doesNotMatch(result, /contraseña/);
});
test("el límite de correos se distingue de una contraseña incorrecta", () => {
  const result = authErrorMessage({ code: "over_email_send_rate_limit", status: 429 }, "Error");
  assert.match(result, /límite de correos/);
});
test("un fallo del proveedor no expone detalles de SMTP", () => {
  const result = authErrorMessage({ message: "Error sending confirmation email SMTP example.invalid" }, "Error");
  assert.match(result, /enviar el enlace/);
  assert.doesNotMatch(result, /example.invalid/);
});
test("el registro traduce el bloqueo incluso si el cliente no recibe un código", () => {
  assert.match(authErrorMessage({ message: "Email address not authorized" }, "Error"), /servicio de correo/);
});
