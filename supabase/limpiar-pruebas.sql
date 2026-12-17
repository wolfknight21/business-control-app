-- =====================================================================
-- Borra TODOS los datos de prueba y deja el sistema vacío.
-- Conserva: tu cuenta de administrador, tu foto y la configuración del negocio.
-- Borra: productos, ventas, compras, caja, clientes, proveedores, gastos,
-- promociones, devoluciones, facturas, autorizaciones, auditoría, errores
-- y las 3 cuentas de prueba (prueba.*@negocio-prueba.com).
-- Úsalo solo si todavía no cargaste datos reales.
-- =====================================================================
truncate table return_items, returns, sale_items, sales, cash_movements, cash_sessions,
  purchase_items, purchases, promotion_products, promotions, stock_movements, expenses,
  products, categories, brands, customers, suppliers, approval_requests, error_log
  restart identity cascade;
select setval('sale_number_seq', 1, false);
-- Facturas de prueba (si ya corriste migracion-02-facturas.sql): se borran y la numeración vuelve a 1
do $$ begin
  if to_regclass('public.invoices') is not null then
    truncate table invoice_items, invoices restart identity;
    update business_settings set invoice_next_number = 1 where id = 1;
  end if;
end $$;

delete from auth.users where email like 'prueba.%@negocio-prueba.com';

truncate table audit_log restart identity;

select email, full_name, role, active from public.profiles;
