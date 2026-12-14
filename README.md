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
- `/solicitar-pedido` — formulario integrado para enviar solicitudes sin pago online ni registro obligatorio.
- `/telas` — catálogo visual de telas con filtro por color.
- `/sobre-nosotras` — historia, perfiles y creaciones públicas.
- `/iniciar-sesion`, `/registrarse`, `/recuperar-contrasena` y `/restablecer-contrasena` — acceso y recuperación.
- `/mi-cuenta` — perfil personal y seguridad de la cuenta.
- `/admin` — panel privado, accesible solo a cuentas autorizadas como administradoras.
- `/admin/productos`, `/admin/telas`, `/admin/creaciones`, `/admin/configuracion` y `/admin/usuarios` — gestión persistente del escaparate.

## Configuración de Supabase

1. Copia `.env.example` como `.env.local` y completa `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` con los datos del proyecto Supabase. No coloques una clave `service_role` en variables `NEXT_PUBLIC_*`.
2. Ejecuta las migraciones, en orden, desde el SQL Editor de Supabase:
   - [`0001_profiles.sql`](./supabase/migrations/0001_profiles.sql)
   - [`0002_auth_and_storage.sql`](./supabase/migrations/0002_auth_and_storage.sql)
   - [`0003_profiles_catalog_admin.sql`](./supabase/migrations/0003_profiles_catalog_admin.sql)
   - [`0004_api_role_grants.sql`](./supabase/migrations/0004_api_role_grants.sql)
   - [`0005_orders.sql`](./supabase/migrations/0005_orders.sql)
3. En Authentication, habilita el proveedor Email. La configuración actual exige confirmar el correo; por ello, el registro avisa que revises el email y no inicia sesión automáticamente antes de la confirmación.
4. Añade a las URL de redirección permitidas de Supabase `http://localhost:3000/auth/callback` y `http://localhost:3000/restablecer-contrasena`. En producción, añade las mismas rutas con el dominio HTTPS real y configura ese dominio como `Site URL`.
5. Para habilitar el panel, registra primero la cuenta en Auth, copia su UUID y asígnala explícitamente desde SQL Editor:

   ```sql
   insert into public.admin_users (user_id)
   values ('UUID_DE_AUTH_USERS');
   ```
6. Para notificaciones, crea una cuenta de Resend, verifica un dominio remitente y configura en el entorno del servidor `RESEND_API_KEY`, `ORDER_FROM_EMAIL` y `NEXT_PUBLIC_SITE_URL`. La dirección de ARIA que recibe los avisos se toma de `business_settings.contact_email`. No añadas la clave de Resend a variables `NEXT_PUBLIC_*`.

Si falta la configuración de correo o Resend rechaza un mensaje, la solicitud permanece guardada y el error queda en el historial del pedido para que una administradora pueda reintentar el aviso.

Las migraciones crean perfiles automáticamente, separan la información privada, protegen filas y archivos con RLS, cargan los productos y telas actuales sin sobrescribir datos existentes y añaden solicitudes de pedido con referencias, copias históricas de productos y limitación básica por correo. `profile-media` es privado; las imágenes del catálogo usan `catalog-media`.

El panel permite consultar usuarios, pero no suspender ni borrar cuentas de Auth: esas operaciones necesitan un endpoint de servidor protegido con una clave `service_role`, que no se incluye en el frontend. Los pedidos no se registran porque ARIA funciona como escaparate.

## Contacto actual

- Instagram: `@aria.costura`
- Correo: `aria.costuraa@gmail.com`

## Comandos

- `npm run dev` — inicia únicamente en el puerto 3000 y falla si está ocupado.
- `npm run typecheck` — comprueba TypeScript.
- `npm run lint` — ejecuta ESLint.
- `npm run build` — genera la compilación de producción.
