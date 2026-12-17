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

**Pendiente:** facturación electrónica FEL (cuando el negocio esté registrado en el SAT) y las fases 4 y 6.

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
