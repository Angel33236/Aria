# ARIA · Auditoría local del 15 de diciembre de 2026

Se usó únicamente el proyecto ubezlonquptxzwwjlmnk. No se publicó la aplicación ni se aplicaron migraciones. Se conserva la cuenta de cliente solicitada. No se crearon pedidos ni se modificaron existencias.

| Funcionalidad | Resultado | Hallazgo y corrección | Pendiente |
|---|---|---|---|
| Registro | Chrome y Supabase 200 | Una identidad creada como cliente y envío de confirmación registrado | Verificar recepción y abrir el enlace |
| Confirmación, inicio, cierre y persistencia | Pendiente | Sin sesión tras registrarse | Confirmar la cuenta y establecer una contraseña propia |
| Recuperación | Parcial | Página accesible | Verificar correo y cambio de contraseña |
| Perfil, foto y direcciones | Pendiente | Cuenta privada redirige al acceso | Crear y editar con sesión de prueba |
| Catálogo y búsqueda | Correcto en Chrome | Tres fichas, búsqueda sin coincidencias, filtro de categoría y selección de orden | Revisar orden con más referencias |
| Telas | Correcto en la muestra | Selección en fichas y cuatro nombres debajo de las fotos en Cinta para llaves | Otras combinaciones |
| Personalizaciones y precios | Parcial | Pruebas de suplementos, opciones desactivadas y datos inválidos | Producto configurable y recálculo en pedido real |
| Carrito | Correcto en la muestra | Añadir las tres piezas, aumentar cantidades y abrir carrito | Probar con sesión |
| Checkout por correo e Instagram | Pendiente | Redirección al acceso y rechazo de cantidad cero con HTTP 400 | Crear y consultar pedido de prueba sin avisar a clientes reales |
| Productos, fotos, precios, promociones, medidas, tallas y telas compatibles | Pendiente | Estilos del buscador común revisados | Alta, edición, publicación, ocultación, archivo y reflejo público con sesión administradora |
| Telas, disponibilidad, novedades y envíos | Pendiente | Sin cambios de datos | Editar y verificar en tienda |
| Pedidos, estados, precio definitivo y seguimiento | Parcial | Pruebas de permisos simulados y del contenido del correo | Flujo completo con pedido de prueba |
| Inventario de materiales y productos | Parcial | Menú visible, resumen de activos, coste, reservas y reposición, edición y ajustes identificados | Altas y edición reales |
| Entradas y salidas | Parcial | Selector de movimiento y cantidad positiva | Verificar historial y límites en base de datos |
| Reservar y liberar | Parcial | Pruebas locales de disponibilidad decimal y umbral tras liberar | Probar operaciones reales y concurrencia |
| Estadísticas y CSV | Parcial | Añadido resumen y confirmación de importación | Comparar exportación con registros de prueba |
| Correos fallidos y reintentos | Parcial | Filtros adaptables, estados en español y reenvío anónimo rechazado con 401 | Reintentar un aviso de prueba con permisos |
| Brevo | Bloqueado | Variables presentes. Consulta del remitente 403 y envío rechazado por IP no reconocida | Autorizar origen legítimo en Brevo, verificar remitente y entrega |
| API y RLS | Parcial | Lecturas anónimas de pedidos, direcciones, avisos e inventario rechazadas con 401. Perfiles sin filas. Revisadas políticas de inventario | Aislamiento entre dos clientes y permisos de administración |
| Storage | Parcial | Listados anónimos vacíos en profile-media e inventory-private | Acceso a archivos concretos entre cuentas |
| Diseño y favicon | Parcial | Logo servido en icon.png. Sin desbordamiento de página en las rutas públicas medidas. Correos e Inventario aislados sin datos | Panel completo y cuenta con datos y sesión |
| Limpieza | Correcto en alcance revisado | README actualizado. Redirección de solicitar-pedido a carrito verificada. Eliminado OrderRequestForm sin referencias en el código | Mantener archivos históricos |
| Validación local | Correcto | npm run lint, npm run typecheck, npm test (17 de 17), npm run build | Pruebas integradas autenticadas |
| Migraciones | Bloqueado | migration list --remote y db push --remote --dry-run devolvieron 28P01 | Verificar contraseña PostgreSQL y repetir ambos comandos |

Chrome se midió a 320, 375, 390, 768, 1024, 1440 y 1920 px en portada, catálogo, tres fichas, telas, carrito, registro, inicio de sesión, recuperación, restablecimiento, sobre nosotras y privacidad. Se midió el ancho del documento. Esto no descarta recortes internos ni sustituye una revisión visual con datos reales.
