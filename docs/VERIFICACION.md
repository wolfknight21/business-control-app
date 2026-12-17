# Lista de verificación del borrador

Marca cada punto cuando lo pruebes. Si algo no funciona o quieres cambiarlo, anótalo al lado.

## Antes de empezar
- [ ] Ejecuté `supabase/schema.sql` en Supabase sin errores.
- [ ] El repositorio es público y GitHub Pages está activo.
- [ ] Creé mi cuenta y entré como Administrador.

## Configuración (Administración → Configuración)
- [ ] Cambié el nombre del negocio, dirección, NIT y teléfono.
- [ ] Subí el logotipo y aparece en el menú.
- [ ] Revisé moneda (Q) e IVA (12 %, incluido en el precio).
- [ ] Ajusté minutos de inactividad e intentos de acceso.

## Productos e inventario
- [ ] Creé categorías y marcas.
- [ ] Creé un producto con foto, SKU, código de barras, precio, costo y existencia inicial.
- [ ] Edité un producto y el cambio aparece en Historial y auditoría.
- [ ] Hice una entrada, una salida y un ajuste de existencia.
- [ ] En Entradas y salidas aparecen esos movimientos.
- [ ] Un producto bajo su mínimo muestra "Stock bajo" y el número aparece en el menú.
- [ ] Un producto con fecha de vencimiento cercana muestra el aviso.

## Caja
- [ ] Abrí la caja con un fondo inicial.
- [ ] Registré un ingreso, un retiro y un gasto.
- [ ] Hice el recuento por denominación y cerré la caja. La diferencia es correcta.
- [ ] Imprimí el reporte de cierre.

## Punto de venta
- [ ] Agregué productos tocándolos y buscándolos por nombre.
- [ ] Agregué un producto escaneando o escribiendo su código y presionando Enter.
- [ ] Cambié la cantidad y quité un producto.
- [ ] Apliqué un descuento extra en Q y en %.
- [ ] Elegí un cliente guardado y también escribí uno nuevo.
- [ ] Cobré en efectivo y el cambio es correcto.
- [ ] Se abrió el comprobante y lo pude imprimir.
- [ ] La existencia del producto bajó y la venta aparece en la caja.

## Promociones
- [ ] Creé una promoción por porcentaje para un producto y se aplicó sola en el punto de venta.
- [ ] Creé una promoción "lleva 3 paga 2" y funcionó.
- [ ] Una promoción con fecha de fin pasada ya no se aplica.

## Ventas y devoluciones
- [ ] En Ventas veo la venta, filtro por fecha y abro el comprobante.
- [ ] Anulé una venta (con mi contraseña) y la existencia regresó.
- [ ] Registré una devolución parcial y el reembolso salió de la caja.
- [ ] Registré una garantía y veo si está vigente.

## Compras y gastos
- [ ] Registré un proveedor.
- [ ] Registré una compra con factura, varios productos y gastos de flete. Las existencias subieron y el costo se actualizó.
- [ ] Registré gastos de alquiler y electricidad.

## Clientes
- [ ] Creé un cliente con NIT y veo su historial de compras.

## Reportes
- [ ] Cambié entre día, semana, mes y año.
- [ ] Revisé productos más vendidos, ganancias, gastos y existencias.
- [ ] Descargué un reporte en Excel, CSV y PDF y los abrí sin problema.
- [ ] Descargué "todo en Excel" y tiene una hoja por sección.

## Usuarios y seguridad
- [ ] Creé un Cajero y un Vendedor desde Usuarios y roles.
- [ ] Entré como Vendedor y solo veo lo que le corresponde.
- [ ] Como Vendedor intenté anular una venta y se envió una solicitud.
- [ ] Como Administrador aprobé la solicitud en Autorizaciones.
- [ ] Me equivoqué de contraseña varias veces y el acceso se bloqueó.
- [ ] Dejé la sesión sin usar y se cerró sola.
- [ ] Recuperé una contraseña con "Olvidé mi contraseña".

## Respaldos
- [ ] Descargué una copia de seguridad (.json).
- [ ] Hice un cambio, restauré la copia y el cambio desapareció.
- [ ] Revisé el Registro de errores.

## En el celular
- [ ] Abrí la página en el celular, el menú se despliega y puedo vender.
