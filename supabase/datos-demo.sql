-- =====================================================================
-- Datos de ejemplo para probar el sistema por tu cuenta.
-- Crea una tiendita con 16 productos, 6 clientes, 3 proveedores, 3 compras,
-- unas 40 ventas repartidas en las últimas 2 semanas (con su caja de cada día),
-- 4 gastos, 1 venta anulada, 1 devolución, 3 facturas y 1 promoción.
-- Todo junto pesa menos de 1 MB, muy lejos del límite del plan gratuito.
--
-- Cómo usarlo:
--   1. Corre primero limpiar-pruebas.sql (este archivo solo funciona con el sistema vacío).
--   2. Pega este archivo en Supabase > SQL Editor > New query y presiona Run.
-- Todo queda a nombre de tu cuenta de administrador. Tu configuración no se toca.
-- Si después quieres empezar de cero, vuelve a correr limpiar-pruebas.sql.
-- =====================================================================
do $$
declare
  v_admin uuid;
  v_day date;
  v_today date := (now() at time zone 'America/Guatemala')::date; -- fecha de Guatemala
  v_d int;
  v_session bigint;
  v_n int;
  v_i int;
  v_sale jsonb;
  v_items jsonb;
  v_sub numeric;
  v_total numeric;
  v_paid numeric;
  v_method text;
  v_cust customers%rowtype;
  v_prod products%rowtype;
  v_qty int;
  v_ts timestamptz;
  v_res jsonb;
  v_pid bigint;
  v_rid bigint;
  v_expected numeric;
  v_sale_row sales%rowtype;
  v_inv jsonb;
  c_cat bigint; c_bra bigint;
begin
  select id into v_admin from profiles where role = 'admin' and active order by created_at limit 1;
  if v_admin is null then raise exception 'No encontré una cuenta de administrador activa'; end if;
  if exists (select 1 from products) or exists (select 1 from sales) then
    raise exception 'Ya hay datos en el sistema. Corre primero limpiar-pruebas.sql y luego este archivo.';
  end if;

  -- Las funciones del sistema piden un usuario con sesión: usamos tu cuenta de administrador
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform setseed(0.21);

  -- ---------------- Catálogo ----------------
  insert into categories (name) values ('Bebidas'), ('Abarrotes'), ('Lácteos'), ('Snacks'), ('Limpieza');
  insert into brands (name) values ('La Huerta'), ('Don Pepe'), ('Fresco Valle'), ('Crujis'), ('Brillo');

  insert into products (sku, barcode, name, category_id, brand_id, price, cost, stock, min_stock, unit, expires_at)
  select p.sku, p.barcode, p.name, c.id, b.id, p.price, p.cost, 0, p.min_stock, p.unit,
         case when p.exp is null then null else v_today + p.exp end
  from (values
    ('BEB-001', '7400000000011', 'Agua pura 600 ml',        'Bebidas',   'La Huerta',     5.00,  2.50, 24, 'unidad', null::int),
    ('BEB-002', '7400000000028', 'Gaseosa 2 L',             'Bebidas',   'Don Pepe',     16.00, 11.00, 12, 'unidad', null),
    ('BEB-003', '7400000000035', 'Jugo de naranja 1 L',     'Bebidas',   'Fresco Valle', 14.00,  9.50,  6, 'unidad', 8),
    ('BEB-004', '7400000000042', 'Café molido 400 g',       'Bebidas',   'Don Pepe',     38.00, 27.00,  5, 'unidad', null),
    ('ABA-001', '7400000000059', 'Arroz 1 lb',              'Abarrotes', 'La Huerta',     6.50,  4.20, 20, 'unidad', null),
    ('ABA-002', '7400000000066', 'Frijol negro 1 lb',       'Abarrotes', 'La Huerta',     9.00,  6.00, 20, 'unidad', null),
    ('ABA-003', '7400000000073', 'Azúcar 1 lb',             'Abarrotes', 'Don Pepe',      5.50,  3.80, 20, 'unidad', null),
    ('ABA-004', '7400000000080', 'Aceite 900 ml',           'Abarrotes', 'Don Pepe',     24.00, 17.50,  8, 'unidad', null),
    ('ABA-005', '7400000000097', 'Pasta espagueti 200 g',   'Abarrotes', 'La Huerta',     4.50,  2.80, 15, 'unidad', null),
    ('LAC-001', '7400000000103', 'Leche entera 1 L',        'Lácteos',   'Fresco Valle', 12.00,  8.50, 12, 'unidad', 5),
    ('LAC-002', '7400000000110', 'Queso fresco 1 lb',       'Lácteos',   'Fresco Valle', 28.00, 19.00,  4, 'lb',     6),
    ('LAC-003', '7400000000127', 'Huevos cartón de 30',     'Lácteos',   'Fresco Valle', 42.00, 33.00,  4, 'unidad', 20),
    ('SNA-001', '7400000000134', 'Galletas surtidas',       'Snacks',    'Crujis',        8.00,  5.00, 10, 'unidad', null),
    ('SNA-002', '7400000000141', 'Papas fritas 150 g',      'Snacks',    'Crujis',       12.00,  7.50, 10, 'unidad', null),
    ('LIM-001', '7400000000158', 'Jabón en barra',          'Limpieza',  'Brillo',        7.00,  4.50, 10, 'unidad', null),
    ('LIM-002', '7400000000165', 'Detergente 1 kg',         'Limpieza',  'Brillo',       22.00, 15.50,  6, 'unidad', null)
  ) as p(sku, barcode, name, cat, brand, price, cost, min_stock, unit, exp)
  join categories c on c.name = p.cat join brands b on b.name = p.brand;

  -- ---------------- Clientes y proveedores ----------------
  insert into customers (name, nit, phone, email, address) values
    ('María López',            '1234567-8', '5512-3344', 'maria.lopez@correo-demo.com', 'Zona 1, Ciudad'),
    ('José Ramírez',           '2345678-9', '4455-6677', '',                            'Mixco'),
    ('Ana Gómez',              'CF',        '3322-1100', '',                            'Villa Nueva'),
    ('Restaurante El Fogón',   '8765432-1', '2233-4455', 'compras@fogon-demo.com',      '6a avenida 3-20, Zona 4'),
    ('Luis Pérez',             'CF',        '5566-7788', '',                            'Ciudad'),
    ('Tienda Doña Rosa',       '3456789-0', '4111-2233', '',                            'San Lucas Sacatepéquez');

  insert into suppliers (name, nit, contact_name, phone, email, address) values
    ('Distribuidora Central',  '9988776-5', 'Pedro Castillo', '2244-6688', 'ventas@central-demo.com', 'Calzada Roosevelt, Zona 11'),
    ('Lácteos del Valle',      '5544332-1', 'Carmen Ruiz',    '7766-5544', '',                        'Chimaltenango'),
    ('Comercial San Miguel',   '6677889-0', 'Jorge Méndez',   '2299-1122', 'jorge@sanmiguel-demo.com','Zona 12');

  -- ---------------- Compras (dan la existencia inicial) ----------------
  v_pid := create_purchase(jsonb_build_object(
    'supplier_id', (select id from suppliers where name = 'Distribuidora Central'),
    'invoice_number', 'DC-4581', 'purchase_date', v_today - 20, 'extra_costs', 75, 'notes', 'Flete incluido en gastos asociados',
    'items', (select jsonb_agg(jsonb_build_object('product_id', id, 'quantity', q.qty, 'unit_cost', cost))
              from products join (values ('BEB-001', 72), ('BEB-002', 30), ('BEB-003', 24), ('BEB-004', 18), ('ABA-001', 60),
                                         ('ABA-002', 50), ('ABA-003', 50), ('ABA-004', 20), ('ABA-005', 40)) q(sku, qty) using (sku))));
  update purchases set created_at = (((v_today - 20) + time '10:30') at time zone 'America/Guatemala') where id = v_pid;
  update stock_movements set created_at = (((v_today - 20) + time '10:30') at time zone 'America/Guatemala') where reference = 'Compra #' || v_pid;

  v_pid := create_purchase(jsonb_build_object(
    'supplier_id', (select id from suppliers where name = 'Lácteos del Valle'),
    'invoice_number', 'LV-0193', 'purchase_date', v_today - 15, 'extra_costs', 0,
    'items', (select jsonb_agg(jsonb_build_object('product_id', id, 'quantity', q.qty, 'unit_cost', cost))
              from products join (values ('LAC-001', 36), ('LAC-002', 20), ('LAC-003', 11)) q(sku, qty) using (sku))));
  update purchases set created_at = (((v_today - 15) + time '09:15') at time zone 'America/Guatemala') where id = v_pid;
  update stock_movements set created_at = (((v_today - 15) + time '09:15') at time zone 'America/Guatemala') where reference = 'Compra #' || v_pid;

  -- ---------------- Gastos ----------------
  insert into expenses (category, description, amount, expense_date, paid_from_cash, user_id, created_at) values
    ('Alquiler',     'Alquiler del local, diciembre', 2500.00, v_today - 13, false, v_admin, (((v_today - 13) + time '11:00') at time zone 'America/Guatemala')),
    ('Electricidad', 'Recibo de luz',                   385.50, v_today - 10, false, v_admin, (((v_today - 10) + time '12:00') at time zone 'America/Guatemala')),
    ('Internet y teléfono', 'Internet y teléfono',             250.00, v_today - 8,  false, v_admin, (((v_today - 8) + time '12:30') at time zone 'America/Guatemala'));

  -- ---------------- Dos semanas de ventas, con caja diaria ----------------
  for v_d in reverse 13..0 loop
    v_day := v_today - v_d;

    -- Pedido de Comercial San Miguel a media semana pasada
    if v_d = 6 then
      v_pid := create_purchase(jsonb_build_object(
        'supplier_id', (select id from suppliers where name = 'Comercial San Miguel'),
        'invoice_number', 'CSM-7702', 'purchase_date', v_day, 'extra_costs', 25,
        'items', (select jsonb_agg(jsonb_build_object('product_id', id, 'quantity', q.qty, 'unit_cost', cost))
                  from products join (values ('SNA-001', 30), ('SNA-002', 24), ('LIM-001', 30), ('LIM-002', 7), ('BEB-001', 48)) q(sku, qty) using (sku))));
      update purchases set created_at = ((v_day + time '08:00') at time zone 'America/Guatemala') where id = v_pid;
      update stock_movements set created_at = ((v_day + time '08:00') at time zone 'America/Guatemala') where reference = 'Compra #' || v_pid;
    end if;

    insert into cash_sessions (opened_by, opened_at, opening_amount) values (v_admin, least(((v_day + time '08:00') at time zone 'America/Guatemala'), now() - interval '2 hours'), 200)
      returning id into v_session;

    v_n := case when v_d = 0 then 2 else 2 + floor(random() * 3)::int end;
    for v_i in 1..v_n loop
      -- 1 a 3 productos distintos con existencia (antes del día 6 no hay snacks ni limpieza)
      v_items := '[]'::jsonb; v_sub := 0;
      for v_prod in select * from products where stock >= 3 order by random() limit 1 + floor(random() * 3)::int loop
        v_qty := 1 + floor(random() * 3)::int;
        v_items := v_items || jsonb_build_object('product_id', v_prod.id, 'quantity', v_qty, 'unit_price', v_prod.price, 'discount', 0);
        v_sub := v_sub + v_qty * v_prod.price;
      end loop;
      v_total := round(v_sub, 2);

      v_cust := null;
      if random() < 0.35 then select * into v_cust from customers order by random() limit 1; end if;
      v_method := case when random() < 0.75 then 'efectivo' when random() < 0.8 then 'tarjeta' else 'transferencia' end;
      v_paid := case when v_method = 'efectivo' and random() < 0.6 then ceil(v_total / 10) * 10 else v_total end;

      v_sale := jsonb_build_object(
        'customer_id', v_cust.id, 'customer_name', coalesce(v_cust.name, 'Consumidor final'), 'customer_nit', coalesce(v_cust.nit, 'CF'),
        'subtotal', v_total, 'discount', 0, 'tax', round(v_total - v_total / 1.12, 2), 'total', v_total,
        'payment_method', v_method, 'amount_paid', v_paid, 'items', v_items);
      v_res := create_sale(v_sale);

      -- Una venta anulada en la primera semana
      if v_d = 9 and v_i = 1 then
        perform void_sale((v_res->>'id')::bigint, 'El cliente pagó con tarjeta rechazada y se fue');
      end if;

      v_ts := case when v_d = 0 then now() - make_interval(mins => 30 * (v_n - v_i + 1))
                   else ((v_day + time '09:00') at time zone 'America/Guatemala') + make_interval(mins => (v_i - 1) * 150 + floor(random() * 120)::int) end;
      update sales set created_at = v_ts where id = (v_res->>'id')::bigint;
      update stock_movements set created_at = v_ts where reference = 'Venta #' || (v_res->>'number');
      update cash_movements set created_at = v_ts where session_id = v_session and reference = v_res->>'id';
    end loop;

    -- Una devolución por producto en mal estado
    if v_d = 4 then
      select s.* into v_sale_row from sales s where s.cash_session_id = v_session and s.status = 'completada' order by s.created_at limit 1;
      v_rid := create_return(jsonb_build_object('sale_id', v_sale_row.id, 'type', 'devolucion', 'reason', 'Producto en mal estado',
        'restock', false, 'items', jsonb_build_array(jsonb_build_object(
          'sale_item_id', (select id from sale_items where sale_id = v_sale_row.id order by id limit 1), 'quantity', 1))));
      update returns set created_at = ((v_day + time '17:30') at time zone 'America/Guatemala') where id = v_rid;
      update cash_movements set created_at = ((v_day + time '17:30') at time zone 'America/Guatemala') where description = 'Devolución #' || v_rid;
    end if;

    -- Pagos pequeños con dinero de la caja
    if v_d = 6 then
      insert into expenses (category, description, amount, expense_date, paid_from_cash, user_id, created_at)
        values ('Transporte', 'Flete de mercadería', 60, v_day, true, v_admin, ((v_day + time '15:00') at time zone 'America/Guatemala'));
      insert into cash_movements (session_id, type, amount, description, user_id, created_at)
        values (v_session, 'gasto', 60, 'Transporte: Flete de mercadería', v_admin, ((v_day + time '15:00') at time zone 'America/Guatemala'));
    end if;
    if v_d = 3 then
      insert into cash_movements (session_id, type, amount, description, user_id, created_at)
        values (v_session, 'retiro', 300, 'Depósito al banco', v_admin, ((v_day + time '18:00') at time zone 'America/Guatemala'));
    end if;

    -- Cierre de caja (hoy queda abierta para que sigas vendiendo)
    if v_d > 0 then
      select 200 + coalesce(sum(amount) filter (where type in ('venta', 'ingreso')), 0)
                 - coalesce(sum(amount) filter (where type in ('retiro', 'gasto', 'reembolso')), 0)
        into v_expected from cash_movements where session_id = v_session;
      perform close_cash_session(v_session, case when v_d = 5 then v_expected - 5 else v_expected end,
                                 case when v_d = 5 then 'Faltaron Q5.00 al contar' else '' end);
      update cash_sessions set closed_at = ((v_day + time '20:00') at time zone 'America/Guatemala') where id = v_session;
    end if;
  end loop;

  -- ---------------- Facturas de 3 ventas con cliente registrado ----------------
  for v_sale_row in select s.* from sales s join customers c on c.id = s.customer_id
                    where s.status = 'completada' and c.nit <> 'CF' order by s.created_at desc limit 3 loop
    v_inv := create_invoice(jsonb_build_object(
      'sale_id', v_sale_row.id, 'customer_id', v_sale_row.customer_id, 'customer_name', v_sale_row.customer_name,
      'customer_nit', v_sale_row.customer_nit, 'customer_address', (select address from customers where id = v_sale_row.customer_id),
      'issue_date', v_sale_row.created_at::date,
      'items', (select jsonb_agg(jsonb_build_object('product_id', product_id, 'description', product_name,
                  'quantity', quantity, 'unit_price', unit_price, 'discount', discount) order by id)
                from sale_items where sale_id = v_sale_row.id)));
    update invoices set created_at = v_sale_row.created_at + interval '5 minutes' where id = (v_inv->>'id')::bigint;
  end loop;

  -- ---------------- Promoción activa desde hoy ----------------
  insert into promotions (name, type, value, starts_at, ends_at, active) values
    ('Semana del café', 'porcentaje', 10, now(), v_today + 14, true);
  insert into promotion_products (promotion_id, product_id)
    select currval(pg_get_serial_sequence('promotions', 'id')), id from products where sku = 'BEB-004';

  -- El historial de auditoría de esta carga no aporta nada: se limpia
  delete from audit_log;
end $$;

-- Resumen de lo que se creó
select 'Productos' as dato, count(*)::text as cantidad from products
union all select 'Productos bajo el mínimo', count(*)::text from products where stock <= min_stock
union all select 'Clientes', count(*)::text from customers
union all select 'Proveedores', count(*)::text from suppliers
union all select 'Compras', count(*)::text from purchases
union all select 'Ventas', count(*)::text from sales
union all select 'Ventas anuladas', count(*)::text from sales where status = 'anulada'
union all select 'Total vendido', 'Q' || sum(total)::text from sales where status = 'completada'
union all select 'Cajas cerradas', count(*)::text from cash_sessions where status = 'cerrada'
union all select 'Facturas', count(*)::text from invoices
union all select 'Gastos', count(*)::text from expenses;
