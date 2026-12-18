# Control de Negocio

Sistema web para controlar ventas, inventario, compras, caja, gastos y reportes de un negocio, con usuarios por rol (Administrador, Supervisor, Cajero y Vendedor).

Está hecho con React y Vite. Los datos se guardan en Supabase y la página se publica gratis en GitHub Pages; GitHub Actions la compila sola en cada cambio a `main`.

## Qué incluye

**Fase 1: funciones principales**
- Punto de venta: búsqueda o lector de códigos de barras, descuentos, promociones automáticas, IVA, cobro, cambio y comprobante para imprimir.
- Productos: SKU, código de barras, precio, costo, margen, categoría, marca, fotografía, existencia mínima, vencimiento y garantía.
- Entradas y salidas automáticas de inventario con historial de cada movimiento.
- Compras a proveedores: factura, cantidades recibidas, costos y gastos asociados.
- Caja: apertura, ingresos, retiros, gastos, recuento por denominación y cierre con diferencia.
- Reportes por día, semana, mes y año: más vendidos, ganancias estimadas, compras, gastos, existencias y rentabilidad.
- Descarga en Excel, CSV y PDF en todas las listas y reportes.

**Fase 2: funciones administrativas**
- Clientes con NIT, contacto e historial de compras.
- Usuarios y roles con permisos distintos.
- Gastos del negocio por categoría (alquiler, electricidad, transporte, etc.).
- Devoluciones, cambios, reembolsos y garantías.
- Promociones por porcentaje, monto, precio especial o "lleva N paga M", con fechas de inicio y fin.
- Historial y auditoría automática de cada cambio.
- Configuración del negocio: nombre, dirección, NIT, logotipo, moneda e impuestos.

**Fase 3: seguridad**
- Inicio de sesión obligatorio y cuentas nuevas inactivas hasta que un administrador las active.
- Reglas de acceso por rol en la base de datos (RLS). La base de datos de Supabase está cifrada.
- Copias de seguridad descargables y restauración.
- Cierre de sesión por inactividad y bloqueo tras varios intentos fallidos.
- Autorización para acciones sensibles: el administrador confirma con su contraseña y los demás roles envían una solicitud.
- Registro de errores técnicos guardado en la tabla `error_log` de Supabase (no aparece en la app; se consulta desde Supabase si hace falta).

Además: alertas de stock bajo, agotados y productos por vencer.

**Facturas:** emisión desde una venta o a mano, PDF e impresión, anulación con autorización y datos de la factura configurables. Lo que falta está en la sección [Pendiente](#pendiente).

## Puesta en marcha

### 1. Crear la base de datos en Supabase
1. Entra a tu proyecto en [supabase.com](https://supabase.com/dashboard).
2. Abre **SQL Editor**, crea una consulta nueva y pega todo el contenido de [`supabase/schema.sql`](supabase/schema.sql).
3. Presiona **Run**. Debe terminar sin errores. Si algún día cambia el archivo, se puede volver a ejecutar sin perder datos.

### 2. Ajustar el inicio de sesión en Supabase
En **Authentication**:
- **Sign In / Providers → Email**: si quieres que los usuarios entren sin confirmar su correo, desactiva **Confirm email**. Si lo dejas activo, cada persona debe abrir el enlace que le llega por correo antes de entrar.
- **URL Configuration → Site URL**: pon `https://wolfknight21.github.io/business-control-app/`.
- **URL Configuration → Redirect URLs**: agrega `https://wolfknight21.github.io/business-control-app/**`.

Sin estos dos ajustes, los correos para confirmar la cuenta o recuperar la contraseña llevan a `localhost` y no abren nada.

### 3. Publicar en GitHub Pages
1. En el repositorio, ve a **Settings → General → Danger Zone → Change visibility** y hazlo **público** (GitHub Pages gratis lo necesita).
2. Ve a **Settings → Pages**. En **Source** elige **GitHub Actions**. El flujo `.github/workflows/deploy.yml` compila y publica la app cada vez que se sube un cambio a `main`.
3. En uno o dos minutos la página queda en `https://wolfknight21.github.io/business-control-app/`.

### 4. Crear el administrador
Abre la página, toca **Crear cuenta** y regístrate. **La primera cuenta queda como administrador.** Después crea a los demás usuarios desde **Usuarios y roles**.

## Sobre la llave de Supabase
`src/lib/config.js` tiene la URL y la llave **publishable** de Supabase. Esa llave está hecha para ir en el navegador y es normal que se vea en un repositorio público. Lo que protege los datos son las reglas RLS de `schema.sql`. **Nunca** pongas aquí la llave `service_role` o `secret`.

## Estructura
```
index.html                 Página de entrada (Vite)
src/main.jsx               Arranque de React
src/App.jsx                Sesión, pantallas de acceso e inactividad
src/Layout.jsx             Menú lateral, barra superior y rutas
src/routes.js              Pantallas y qué roles pueden verlas
src/pages/*.jsx            Una pantalla por archivo
src/components/            Tablas, formularios, ventanas, perfil, comprobante
src/lib/                   Supabase, formatos, exportación, PDF de factura, Excel
src/styles.css             Estilos (basados en ClaudeDESIGN.md)
supabase/schema.sql        Tablas, reglas de seguridad y funciones
tests/mock-supabase.js     Datos simulados para pruebas automáticas
docs/VERIFICACION.md       Lista para probar cada función
```

## Trabajar en la app en tu computadora
Necesitas Node.js 20 o más reciente.
```
npm install
npm run dev       # abre la app en http://localhost:5173 con tu Supabase real
npm run build     # deja la versión final en dist/
```

## Permisos por rol

| Función | Administrador | Supervisor | Cajero | Vendedor |
|---|---|---|---|---|
| Punto de venta, ventas, clientes y devoluciones | Sí | Sí | Sí | Sí |
| Caja, compras, proveedores, gastos y movimientos | Sí | Sí | Sí | No |
| Emitir facturas e imprimirlas en PDF | Sí | Sí | Sí | No |
| Anular facturas | Sí | Con autorización | Con autorización | No |
| Reportes | Sí | Sí | Sí | No |
| Productos, categorías y promociones (editar) | Sí | Sí | No | No |
| Crear y editar usuarios | Sí | Solo cajeros y vendedores | No | No |
| Anular ventas o eliminar registros | Sí | Con autorización | Con autorización | Con autorización |
| Configuración, autorizaciones, auditoría y respaldos | Sí | No | No | No |

## Versión anterior
La primera versión, hecha solo con HTML, CSS y JavaScript sin framework, quedó guardada en la rama [`version-1-html`](https://github.com/wolfknight21/business-control-app/tree/version-1-html). Funciona igual que la actual y usa la misma base de datos. Si alguna vez hace falta volver a ella, en **Settings → Pages** se elige **Deploy from a branch**, rama `version-1-html`, carpeta **/ (root)**.

## Historial de cambios

**Diciembre 2026: revisión completa y datos de ejemplo**
- Tres corridas de pruebas con los cuatro roles contra la base de datos real.
- Corregido: al facturar otra venta estando ya en Facturas, la ventana no se abría.
- Corregido: restaurar una copia de seguridad borraba las facturas (`migracion-03-respaldos.sql`).
- Autorizaciones: el administrador ve el registro real al que apunta cada solicitud, y nadie puede crear una solicitud que ya venga aprobada (`migracion-04-autorizaciones.sql`).
- Reportes: botón para descargar todo en PDF.
- Menú adaptable: en ventanas angostas, teléfonos y tablets el menú se esconde y se abre con "☰ Menú". Se cierra al tocar afuera, con "Cerrar", con Esc, al elegir una pantalla o al cambiar el tamaño de la ventana. Las tablas anchas se deslizan dentro de su recuadro y ninguna pantalla se sale de lo ancho.
- Contraseñas más seguras: al crear una cuenta, cambiarla o restablecerla se piden al menos 10 caracteres con mayúscula, minúscula, número y símbolo, sin el correo ni palabras fáciles. Una lista va marcando lo que falta mientras se escribe.
- Color del tema: cada usuario elige el color de botones, menú y gráficas entre 13 tonos oscuros que siempre dejan leer la letra (Configuración o su perfil).
- Gastos: el administrador agrega, renombra y elimina categorías desde Configuración (`migracion-05-categorias-gastos.sql`).
- `supabase/datos-demo.sql` carga una tiendita de ejemplo y `supabase/limpiar-pruebas.sql` deja el sistema vacío.

**Diciembre 2026: migración a Vite + React (versión 2)**
- Las 20 pantallas pasaron a React 19, con Vite para compilar y React Router para la navegación.
- GitHub Actions compila y publica la página sola en cada cambio a `main`.
- Supabase, jsPDF y jsPDF-AutoTable ahora se instalan con npm en lugar de copiarse en `vendor/`.
- Se probó contra la base de datos real con las cuatro cuentas (administrador, supervisor, cajero y vendedor) antes de publicar.

**Facturas**
- Pantalla de Facturas: emitir desde una venta o a mano, PDF, imprimir y anular con autorización.
- Configuración → Facturación: título, razón social, establecimiento, régimen, serie, número inicial, correo, notas y pie de la factura, con vista previa en PDF.
- Botón Facturar o Ver factura en cada venta.
- Las facturas salen como "Documento sin validez fiscal" hasta conectar con el SAT.

**Sesión y seguridad**
- La sesión se cierra tras los minutos sin uso definidos en Configuración (15 por defecto), aunque el navegador se haya cerrado o la computadora se haya suspendido. Un minuto antes aparece un aviso.
- Bloqueo de 15 minutos después de varios intentos fallidos de entrar.
- Enlaces de recuperar contraseña y confirmar cuenta funcionando con GitHub Pages.
- Permisos de tablas para la API de Supabase y reglas de seguridad por rol en la base de datos.

**Usuarios y roles**
- Rol Supervisor: puede crear y editar cajeros y vendedores, pero no administradores.
- Búsqueda de usuarios y cambio de rol o estado directo en la lista.
- Cada rol ve solo sus módulos, y la base de datos bloquea lo que no le corresponde aunque se escriba la dirección a mano.
- Usuario activo, rol y foto de perfil arriba a la derecha.
- Se quitó la pantalla Registro de errores; los errores se siguen guardando en Supabase.

**Fases 2 y 3**
- Devoluciones, cambios, reembolsos y garantías.
- Promociones automáticas: porcentaje, monto fijo, precio especial y "lleva N, paga M".
- Autorizaciones para anular ventas y eliminar registros cuando no es el administrador quien lo hace.
- Historial y auditoría de cada cambio.
- Copias de seguridad en archivo y en Excel, con restauración.

**Base y Fase 1**
- Inicio con resumen del día y alertas de stock bajo o productos por vencer.
- Punto de venta con lector de código de barras, descuentos, IVA, cobro, cambio y comprobante.
- Productos, categorías, marcas, entradas y salidas de inventario.
- Compras a proveedores con gastos asociados, caja con apertura, movimientos y cierre por denominación, gastos y clientes.
- Reportes por periodo con descargas en Excel, CSV y PDF.

## Pendiente
- **Activar la misma regla de contraseña en Supabase** (Authentication > Providers > Email: largo mínimo 10 y "Lowercase, uppercase letters, digits and symbols"). Así también se exige aunque alguien intente crear la cuenta sin pasar por la página.
- **Configurar un servicio de correo propio (SMTP) en Supabase** antes de usar el sistema con empleados. El correo que trae Supabase de fábrica solo envía a las direcciones del equipo del proyecto y unos pocos mensajes por hora, así que "Restablecer contraseña" y los avisos de registro no les llegarían a los demás. Se configura en Supabase > Authentication > Emails > SMTP Settings con un servicio como Resend o Brevo.
- **Ejecutar `supabase/migracion-05-categorias-gastos.sql`** en el SQL Editor de Supabase. Sin eso, las categorías de gastos siguen siendo la lista fija de siempre.
- **Conectar las facturas con el SAT (FEL)** cuando el negocio tenga certificador. Las facturas ya guardan los campos que se van a necesitar (UUID, serie y número FEL).
- **Fases 4 y 6 del documento** quedaron fuera de este borrador, salvo las alertas de stock bajo.
- **Borrar los datos de prueba** antes de cargar datos reales: productos, ventas y cuentas `prueba.*@negocio-prueba.com`. Primero `supabase/limpiar-pruebas.sql` deja el sistema vacío. Después puedes cargar los datos de ejemplo con `supabase/datos-demo.sql`, o empezar directamente con los reales.
