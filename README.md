# ARIA · Costura artesanal

Catálogo web de ARIA, en español y con precios en euros. La web pública no procesa compras: los encargos se canalizan por Instagram o correo.

## Ejecutar en local

```bash
npm install
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000). El servidor de desarrollo utiliza ese puerto de forma fija y falla si está ocupado.

## Rutas disponibles

- `/` — portada y presentación de ARIA.
- `/productos` — catálogo público y fichas individuales.
- `/solicitar-pedido` redirige a `/carrito`. El pedido se tramita en `/checkout` con sesión iniciada y sin pago en línea.
- `/telas` — catálogo visual de telas con filtro por color.
- `/sobre-nosotras` — historia, perfiles y creaciones públicas.
- `/iniciar-sesion`, `/registrarse`, `/recuperar-contrasena` y `/restablecer-contrasena` — acceso y recuperación.
- `/mi-cuenta` — perfil, direcciones y pedidos.
- `/admin` — panel privado, accesible solo a cuentas autorizadas como administradoras.
- `/admin/productos`, `/admin/telas`, `/admin/creaciones`, `/admin/configuracion`, `/admin/envios`, `/admin/usuarios`, `/admin/correos` e `/admin/inventario` — gestión persistente del escaparate, avisos e inventario privado.

## Configuración de Supabase

1. Configura `.env.local` con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` del proyecto autorizado. No coloques una clave `service_role` en variables `NEXT_PUBLIC_*` ni subas `.env.local` a GitHub.
2. Vincula Supabase CLI al proyecto existente y ejecuta primero el dry run:

   ```bash
   npx supabase link --project-ref ubezlonquptxzwwjlmnk
   npx supabase migration list --remote
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   ```

   El CLI puede solicitar la contraseña de la base de datos para las operaciones PostgreSQL. No la guardes en el repositorio ni en variables `NEXT_PUBLIC_*`.
3. Las migraciones están versionadas y deben aplicarse en orden:
   - [`20261214184605_0001_profiles.sql`](./supabase/migrations/20261214184605_0001_profiles.sql)
   - [`20261214184634_0002_auth_and_storage.sql`](./supabase/migrations/20261214184634_0002_auth_and_storage.sql)
   - [`20261214184708_0003_profiles_catalog_admin.sql`](./supabase/migrations/20261214184708_0003_profiles_catalog_admin.sql)
   - [`20261214184859_0004_api_role_grants.sql`](./supabase/migrations/20261214184859_0004_api_role_grants.sql)
   - [`20261214190418_0005_orders.sql`](./supabase/migrations/20261214190418_0005_orders.sql)
   - [`20261214195704_0006_authenticated_storefront.sql`](./supabase/migrations/20261214195704_0006_authenticated_storefront.sql)
   - [`20261215105319_product_options_promotions.sql`](./supabase/migrations/20261215105319_product_options_promotions.sql)
   - [`20261215123000_aria_inventory_product_admin.sql`](./supabase/migrations/20261215123000_aria_inventory_product_admin.sql)
4. En Authentication, habilita el proveedor Email. Para registrar e iniciar sesión sin enlaces de confirmación, desactiva `Confirm email` en el Dashboard de Supabase. El correo de bienvenida se envía por la API de Brevo después de que Supabase devuelva una sesión.
5. Añade a las URL de redirección permitidas de Supabase `http://localhost:3000/auth/callback` y `http://localhost:3000/restablecer-contrasena`. En producción, añade las mismas rutas con el dominio HTTPS real y configura ese dominio como `Site URL`.
6. Para habilitar el panel, registra primero la cuenta en Auth, copia su UUID y asígnala explícitamente desde SQL Editor:

   ```sql
   insert into public.admin_users (user_id)
   values ('UUID_DE_AUTH_USERS');
   ```
7. Para correos de bienvenida y notificaciones, configura en el entorno del servidor `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` y `NEXT_PUBLIC_SITE_URL`. La dirección de ARIA que recibe los avisos se toma de `business_settings.contact_email`. No añadas la clave de Brevo a variables `NEXT_PUBLIC_*`.

El correo de bienvenida y los avisos de pedido se envían mediante Brevo; no dependen del SMTP de Supabase Auth. La recuperación de contraseña continúa utilizando el correo de Supabase Auth.

Si falta la configuración de correo o Brevo rechaza un mensaje, la solicitud permanece guardada y el error queda en el historial del pedido para que una administradora pueda reintentar el aviso. Los reintentos están limitados a cinco por aviso.

Las migraciones crean perfiles automáticamente, separan la información privada, protegen filas y archivos con RLS, cargan los productos y telas actuales sin sobrescribir datos existentes y almacenan solicitudes con referencias, copias históricas de productos y limitación básica por correo. `profile-media` e `inventory-private` son privados; las imágenes públicas del catálogo usan `catalog-media`. Los movimientos de inventario se auditan; las reservas se liberan al cancelar pedidos y se consumen al marcarlos como entregados.

En Usuarios se puede eliminar una cuenta de cliente escribiendo su correo. Las cuentas administradoras están protegidas. Se borran perfil, fotos, direcciones y carrito. Los pedidos conservan el contacto y quedan desvinculados de la cuenta. Los pedidos se guardan en Supabase; no se realiza ningún pago en línea.

## Contacto actual

- Instagram: `@aria.costura`
- Correo: `aria.costuraa@gmail.com`

## Comandos

- `npm run dev` — inicia únicamente en el puerto 3000 y falla si está ocupado.
- `npm run typecheck` — comprueba TypeScript.
- `npm run lint` — ejecuta ESLint.
- `npm run build` — genera la compilación de producción.

- `npm test` ejecuta las pruebas locales sin enviar correos.

En Inventario, registra productos confeccionados y materiales con su unidad de medida. Ajustar registra entradas positivas y salidas negativas. Las existencias libres descuentan reservas. El resumen calcula el coste de todas las existencias activas, incluidas las reservadas. El CSV contiene datos privados.

## Alta manual y correo

En Administración → Pedidos → Nuevo pedido se pueden registrar solicitudes externas con productos del catálogo. La función de la migración 20261215220000 comprueba el rol y usa las validaciones de productos, telas y precios del servidor. Se instaló directamente mediante la CLI en ARIA sin tocar el historial. El SQL es reaplicable. La prueba tests/manual-order.rollback.sql revierte los registros y puede consumir una referencia. La copia inicial por correo es opcional. Al actualizar estados pueden generarse avisos al cliente.

Antes de publicar, completar ARIA_LEGAL_NAME y ARIA_LEGAL_ADDRESS del titular y revisar los destinatarios, las transferencias y los plazos aplicables. El compromiso de respuesta es inferior a 24 horas.

- En Vercel, configurar las variables del ejemplo en el entorno correspondiente. NEXT_PUBLIC_SITE_URL debe ser el origen HTTPS real. No subir .env.local ni credenciales de PostgreSQL.
- En Supabase Auth configurar Site URL y las redirecciones permitidas para /restablecer-contrasena. Conservar los destinos locales solo para desarrollo. La recuperación de contraseña continúa dependiendo del proveedor de correo configurado en Supabase Auth; el registro y las notificaciones de pedido usan Brevo.
- Los pedidos se envían mediante la API de Brevo. Comprobar el remitente, el correo en Configuración del negocio y la IP saliente del servidor. Autorizar solo IP reconocidas. Si se usa lista de IP fijas, configurar una salida estable en el alojamiento.
- Comprobar la entrega de bienvenida, recuperación y pedido con direcciones de prueba. En Correos, revisar los avisos pendientes o fallidos antes de reintentar. La aceptación del proveedor no confirma la recepción en el buzón.

## Eliminar un pedido

En Pedidos selecciona el pedido, pulsa Eliminar pedido y escribe la referencia. Para conservarlo usa Archivar. La eliminación borra líneas, notas, historial y avisos. Requiere liberar antes las reservas activas y esperar a que terminen los envíos en curso. Los movimientos de inventario se conservan.

La migración 20261215230000 añade funciones para administradores con confirmación exacta. La eliminación de fotos usa la API de Storage con autorización de dos minutos limitada al perfil elegido y al administrador que hizo la solicitud. Si falla la red, actualiza la lista y revisa el resultado antes de repetir. La prueba tests/admin-deletion.rollback.sql crea datos temporales y revierte los cambios. La numeración de pedidos puede avanzar.
