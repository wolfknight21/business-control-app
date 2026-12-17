-- =====================================================================
-- Control de Negocio · Esquema de base de datos para Supabase
-- Pega todo este archivo en Supabase > SQL Editor y presiona "Run".
-- Se puede volver a ejecutar sin perder datos.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
do $$ begin
  create type app_role as enum ('admin', 'vendedor', 'cajero');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Perfiles de usuario (uno por cada cuenta de Supabase Auth)
-- ---------------------------------------------------------------------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  role app_role not null default 'vendedor',
  active boolean not null default false,
  created_at timestamptz not null default now()
);

-- El primer usuario que se registra queda como administrador activo.
-- Los siguientes quedan inactivos hasta que un administrador los active.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  is_first boolean;
begin
  select not exists(select 1 from profiles) into is_first;
  insert into profiles (id, email, full_name, role, active)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when is_first then 'admin'::app_role else 'vendedor'::app_role end,
    is_first
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Funciones de ayuda para las políticas de seguridad
create or replace function my_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from profiles where id = auth.uid()), false)
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_role() = 'admin', false)
$$;

-- ---------------------------------------------------------------------
-- Configuración del negocio (una sola fila)
-- ---------------------------------------------------------------------
create table if not exists business_settings (
  id int primary key default 1 check (id = 1),
  business_name text not null default 'Mi Negocio',
  address text default '',
  nit text default '',
  phone text default '',
  logo_url text default '',
  currency_symbol text not null default 'Q',
  currency_code text not null default 'GTQ',
  tax_name text not null default 'IVA',
  tax_rate numeric(5,2) not null default 12,
  prices_include_tax boolean not null default true,
  receipt_footer text default 'Gracias por su compra',
  session_timeout_min int not null default 15,
  max_login_attempts int not null default 5,
  updated_at timestamptz not null default now()
);
insert into business_settings (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------
create table if not exists categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists brands (
  id bigint generated always as identity primary key,
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id bigint generated always as identity primary key,
  sku text unique,
  barcode text unique,
  name text not null,
  description text default '',
  category_id bigint references categories(id) on delete set null,
  brand_id bigint references brands(id) on delete set null,
  price numeric(12,2) not null default 0 check (price >= 0),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  stock numeric(12,2) not null default 0,
  min_stock numeric(12,2) not null default 0,
  unit text not null default 'unidad',
  image_url text default '',
  expires_at date,
  warranty_days int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Entradas y salidas de inventario (control automático de existencias)
create table if not exists stock_movements (
  id bigint generated always as identity primary key,
  product_id bigint not null references products(id) on delete cascade,
  type text not null check (type in ('entrada', 'salida', 'ajuste')),
  quantity numeric(12,2) not null,
  stock_after numeric(12,2),
  reason text not null default '',
  reference text default '',
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Clientes y proveedores
-- ---------------------------------------------------------------------
create table if not exists customers (
  id bigint generated always as identity primary key,
  name text not null,
  nit text default 'CF',
  phone text default '',
  email text default '',
  address text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists suppliers (
  id bigint generated always as identity primary key,
  name text not null,
  nit text default '',
  contact_name text default '',
  phone text default '',
  email text default '',
  address text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Compras
-- ---------------------------------------------------------------------
create table if not exists purchases (
  id bigint generated always as identity primary key,
  supplier_id bigint references suppliers(id) on delete set null,
  invoice_number text default '',
  purchase_date date not null default current_date,
  subtotal numeric(12,2) not null default 0,
  extra_costs numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  notes text default '',
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists purchase_items (
  id bigint generated always as identity primary key,
  purchase_id bigint not null references purchases(id) on delete cascade,
  product_id bigint references products(id) on delete set null,
  product_name text not null,
  quantity numeric(12,2) not null check (quantity > 0),
  unit_cost numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0
);

-- ---------------------------------------------------------------------
-- Caja
-- ---------------------------------------------------------------------
create table if not exists cash_sessions (
  id bigint generated always as identity primary key,
  opened_by uuid references auth.users(id) default auth.uid(),
  opened_at timestamptz not null default now(),
  opening_amount numeric(12,2) not null default 0,
  closed_by uuid references auth.users(id),
  closed_at timestamptz,
  expected_amount numeric(12,2),
  counted_amount numeric(12,2),
  difference numeric(12,2),
  notes text default '',
  status text not null default 'abierta' check (status in ('abierta', 'cerrada'))
);

create table if not exists cash_movements (
  id bigint generated always as identity primary key,
  session_id bigint not null references cash_sessions(id) on delete cascade,
  type text not null check (type in ('venta', 'ingreso', 'retiro', 'gasto', 'reembolso')),
  amount numeric(12,2) not null check (amount >= 0),
  description text default '',
  reference text default '',
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Promociones
-- ---------------------------------------------------------------------
create table if not exists promotions (
  id bigint generated always as identity primary key,
  name text not null,
  type text not null check (type in ('porcentaje', 'monto', 'precio_especial', 'cantidad')),
  value numeric(12,2) not null default 0,
  min_quantity numeric(12,2) not null default 1,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  applies_to_all boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists promotion_products (
  promotion_id bigint not null references promotions(id) on delete cascade,
  product_id bigint not null references products(id) on delete cascade,
  primary key (promotion_id, product_id)
);

-- ---------------------------------------------------------------------
-- Ventas
-- ---------------------------------------------------------------------
create sequence if not exists sale_number_seq start 1;

create table if not exists sales (
  id bigint generated always as identity primary key,
  number bigint not null default nextval('sale_number_seq') unique,
  customer_id bigint references customers(id) on delete set null,
  customer_name text default 'Consumidor final',
  customer_nit text default 'CF',
  user_id uuid references auth.users(id) default auth.uid(),
  cash_session_id bigint references cash_sessions(id) on delete set null,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  cost_total numeric(12,2) not null default 0,
  payment_method text not null default 'efectivo' check (payment_method in ('efectivo', 'tarjeta', 'transferencia', 'mixto')),
  amount_paid numeric(12,2) not null default 0,
  change_given numeric(12,2) not null default 0,
  status text not null default 'completada' check (status in ('completada', 'anulada')),
  void_reason text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists sale_items (
  id bigint generated always as identity primary key,
  sale_id bigint not null references sales(id) on delete cascade,
  product_id bigint references products(id) on delete set null,
  product_name text not null,
  quantity numeric(12,2) not null check (quantity > 0),
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  promotion_id bigint references promotions(id) on delete set null,
  returned_quantity numeric(12,2) not null default 0
);

-- ---------------------------------------------------------------------
-- Gastos del negocio
-- ---------------------------------------------------------------------
create table if not exists expenses (
  id bigint generated always as identity primary key,
  category text not null check (category in ('alquiler', 'electricidad', 'agua', 'internet', 'transporte', 'servicios', 'mantenimiento', 'salarios', 'otros')),
  description text default '',
  amount numeric(12,2) not null check (amount >= 0),
  expense_date date not null default current_date,
  paid_from_cash boolean not null default false,
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Devoluciones, cambios, reembolsos y garantías
-- ---------------------------------------------------------------------
create table if not exists returns (
  id bigint generated always as identity primary key,
  sale_id bigint references sales(id) on delete set null,
  type text not null check (type in ('devolucion', 'cambio', 'reembolso', 'garantia')),
  reason text not null default '',
  refund_amount numeric(12,2) not null default 0,
  restock boolean not null default true,
  status text not null default 'completada' check (status in ('pendiente', 'completada', 'rechazada')),
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists return_items (
  id bigint generated always as identity primary key,
  return_id bigint not null references returns(id) on delete cascade,
  sale_item_id bigint references sale_items(id) on delete set null,
  product_id bigint references products(id) on delete set null,
  product_name text not null,
  quantity numeric(12,2) not null check (quantity > 0),
  amount numeric(12,2) not null default 0
);

-- ---------------------------------------------------------------------
-- Autorizaciones de acciones sensibles
-- ---------------------------------------------------------------------
create table if not exists approval_requests (
  id bigint generated always as identity primary key,
  action text not null,
  entity text not null,
  entity_id text not null,
  summary text not null default '',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobada', 'rechazada')),
  requested_by uuid references auth.users(id) default auth.uid(),
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Auditoría y registro de errores
-- ---------------------------------------------------------------------
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  user_email text,
  action text not null,
  entity text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create table if not exists error_log (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  message text not null,
  stack text default '',
  context jsonb default '{}'::jsonb,
  url text default '',
  user_agent text default '',
  created_at timestamptz not null default now()
);

-- Índices útiles para reportes
create index if not exists sales_created_idx on sales(created_at);
create index if not exists sale_items_sale_idx on sale_items(sale_id);
create index if not exists sale_items_product_idx on sale_items(product_id);
create index if not exists stock_mov_product_idx on stock_movements(product_id, created_at);
create index if not exists audit_created_idx on audit_log(created_at);
create index if not exists expenses_date_idx on expenses(expense_date);
create index if not exists purchases_date_idx on purchases(purchase_date);

-- ---------------------------------------------------------------------
-- Auditoría automática: cada cambio en tablas importantes queda registrado
-- ---------------------------------------------------------------------
create or replace function audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec_id text;
begin
  if tg_op = 'DELETE' then rec_id := (to_jsonb(old)->>'id'); else rec_id := (to_jsonb(new)->>'id'); end if;
  insert into audit_log (user_id, user_email, action, entity, entity_id, old_data, new_data)
  values (
    auth.uid(),
    (select email from profiles where id = auth.uid()),
    case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'modificar' else 'eliminar' end,
    tg_table_name,
    rec_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['products','categories','brands','customers','suppliers','purchases',
    'cash_sessions','promotions','sales','expenses','returns','business_settings','profiles','approval_requests']
  loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_trigger()', t);
  end loop;
end $$;

-- updated_at automático en productos
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists products_touch on products;
create trigger products_touch before update on products for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- Operaciones completas (todo o nada) como funciones RPC
-- ---------------------------------------------------------------------

-- Ajuste manual de inventario
create or replace function adjust_stock(p_product_id bigint, p_type text, p_quantity numeric, p_reason text)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  new_stock numeric;
begin
  if not is_active_user() then raise exception 'Usuario sin acceso'; end if;
  if my_role() = 'vendedor' then raise exception 'No tienes permiso para mover existencias'; end if;
  if p_quantity < 0 then raise exception 'La cantidad no puede ser negativa'; end if;
  if my_role() <> 'admin' and p_type = 'ajuste' then raise exception 'Solo un administrador puede ajustar existencias'; end if;
  if p_type = 'entrada' then
    update products set stock = stock + p_quantity where id = p_product_id returning stock into new_stock;
  elsif p_type = 'salida' then
    update products set stock = stock - p_quantity where id = p_product_id returning stock into new_stock;
  else
    update products set stock = p_quantity where id = p_product_id returning stock into new_stock;
  end if;
  insert into stock_movements (product_id, type, quantity, stock_after, reason)
  values (p_product_id, p_type, p_quantity, new_stock, coalesce(p_reason, ''));
  return new_stock;
end $$;

-- Registrar una venta: guarda la venta, descuenta existencias y suma a la caja
-- p_sale: { customer_id, customer_name, customer_nit, payment_method, amount_paid, notes,
--           subtotal, discount, tax, total, items: [{product_id, quantity, unit_price, discount, promotion_id}] }
create or replace function create_sale(p_sale jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_session_id bigint;
  v_sale sales%rowtype;
  v_item jsonb;
  v_product products%rowtype;
  v_qty numeric;
  v_line numeric;
  v_cost_total numeric := 0;
  v_new_stock numeric;
begin
  if not is_active_user() then raise exception 'Usuario sin acceso'; end if;
  if jsonb_array_length(coalesce(p_sale->'items', '[]'::jsonb)) = 0 then raise exception 'La venta no tiene productos'; end if;

  select id into v_session_id from cash_sessions where status = 'abierta' order by opened_at desc limit 1;

  insert into sales (customer_id, customer_name, customer_nit, cash_session_id, subtotal, discount, tax, total,
                     payment_method, amount_paid, change_given, notes)
  values (
    nullif(p_sale->>'customer_id', '')::bigint,
    coalesce(nullif(p_sale->>'customer_name', ''), 'Consumidor final'),
    coalesce(nullif(p_sale->>'customer_nit', ''), 'CF'),
    v_session_id,
    (p_sale->>'subtotal')::numeric,
    coalesce((p_sale->>'discount')::numeric, 0),
    coalesce((p_sale->>'tax')::numeric, 0),
    (p_sale->>'total')::numeric,
    coalesce(p_sale->>'payment_method', 'efectivo'),
    coalesce((p_sale->>'amount_paid')::numeric, (p_sale->>'total')::numeric),
    greatest(coalesce((p_sale->>'amount_paid')::numeric, 0) - (p_sale->>'total')::numeric, 0),
    coalesce(p_sale->>'notes', '')
  ) returning * into v_sale;

  for v_item in select * from jsonb_array_elements(p_sale->'items') loop
    select * into v_product from products where id = (v_item->>'product_id')::bigint for update;
    if not found then raise exception 'Producto no encontrado'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if v_product.stock < v_qty then
      raise exception 'No hay suficiente existencia de "%" (quedan %)', v_product.name, v_product.stock;
    end if;
    v_line := round(v_qty * (v_item->>'unit_price')::numeric - coalesce((v_item->>'discount')::numeric, 0), 2);
    insert into sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost, discount, total, promotion_id)
    values (v_sale.id, v_product.id, v_product.name, v_qty, (v_item->>'unit_price')::numeric, v_product.cost,
            coalesce((v_item->>'discount')::numeric, 0), v_line, nullif(v_item->>'promotion_id', '')::bigint);
    update products set stock = stock - v_qty where id = v_product.id returning stock into v_new_stock;
    insert into stock_movements (product_id, type, quantity, stock_after, reason, reference)
    values (v_product.id, 'salida', v_qty, v_new_stock, 'Venta', 'Venta #' || v_sale.number);
    v_cost_total := v_cost_total + v_qty * v_product.cost;
  end loop;

  update sales set cost_total = v_cost_total where id = v_sale.id;

  if v_session_id is not null and v_sale.payment_method in ('efectivo', 'mixto') then
    insert into cash_movements (session_id, type, amount, description, reference)
    values (v_session_id, 'venta', v_sale.total, 'Venta #' || v_sale.number, v_sale.id::text);
  end if;

  return jsonb_build_object('id', v_sale.id, 'number', v_sale.number);
end $$;

-- Anular una venta: devuelve existencias y registra el retiro en caja
create or replace function void_sale(p_sale_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_sale sales%rowtype;
  v_item sale_items%rowtype;
  v_new_stock numeric;
  v_session_id bigint;
  v_refunded numeric;
begin
  if not is_admin() then raise exception 'Solo un administrador puede anular ventas'; end if;
  select * into v_sale from sales where id = p_sale_id for update;
  if not found then raise exception 'Venta no encontrada'; end if;
  if v_sale.status = 'anulada' then raise exception 'La venta ya está anulada'; end if;

  for v_item in select * from sale_items where sale_id = p_sale_id loop
    if v_item.product_id is not null and v_item.quantity - v_item.returned_quantity > 0 then
      update products set stock = stock + (v_item.quantity - v_item.returned_quantity)
        where id = v_item.product_id returning stock into v_new_stock;
      insert into stock_movements (product_id, type, quantity, stock_after, reason, reference)
      values (v_item.product_id, 'entrada', v_item.quantity - v_item.returned_quantity, v_new_stock,
              'Anulación de venta', 'Venta #' || v_sale.number);
    end if;
  end loop;

  update sales set status = 'anulada', void_reason = coalesce(p_reason, '') where id = p_sale_id;

  select id into v_session_id from cash_sessions where status = 'abierta' order by opened_at desc limit 1;
  select coalesce(sum(refund_amount), 0) into v_refunded from returns where sale_id = p_sale_id;
  if v_session_id is not null and v_sale.payment_method in ('efectivo', 'mixto') and v_sale.total - v_refunded > 0 then
    insert into cash_movements (session_id, type, amount, description, reference)
    values (v_session_id, 'reembolso', v_sale.total - v_refunded, 'Anulación venta #' || v_sale.number, v_sale.id::text);
  end if;
end $$;

-- Registrar una compra: guarda la compra, suma existencias y actualiza costos
-- p_purchase: { supplier_id, invoice_number, purchase_date, extra_costs, notes, update_costs,
--               items: [{product_id, quantity, unit_cost}] }
create or replace function create_purchase(p_purchase jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_item jsonb;
  v_product products%rowtype;
  v_qty numeric;
  v_cost numeric;
  v_subtotal numeric := 0;
  v_new_stock numeric;
  v_extra numeric := coalesce((p_purchase->>'extra_costs')::numeric, 0);
begin
  if not is_active_user() then raise exception 'Usuario sin acceso'; end if;
  if my_role() not in ('admin', 'cajero') then raise exception 'No tienes permiso para registrar compras'; end if;

  insert into purchases (supplier_id, invoice_number, purchase_date, extra_costs, notes)
  values (
    nullif(p_purchase->>'supplier_id', '')::bigint,
    coalesce(p_purchase->>'invoice_number', ''),
    coalesce(nullif(p_purchase->>'purchase_date', '')::date, current_date),
    v_extra,
    coalesce(p_purchase->>'notes', '')
  ) returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_purchase->'items') loop
    select * into v_product from products where id = (v_item->>'product_id')::bigint for update;
    if not found then raise exception 'Producto no encontrado'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    insert into purchase_items (purchase_id, product_id, product_name, quantity, unit_cost, total)
    values (v_id, v_product.id, v_product.name, v_qty, v_cost, round(v_qty * v_cost, 2));
    update products
      set stock = stock + v_qty,
          cost = case when coalesce((p_purchase->>'update_costs')::boolean, true) then v_cost else cost end
      where id = v_product.id returning stock into v_new_stock;
    insert into stock_movements (product_id, type, quantity, stock_after, reason, reference)
    values (v_product.id, 'entrada', v_qty, v_new_stock, 'Compra', 'Compra #' || v_id);
    v_subtotal := v_subtotal + v_qty * v_cost;
  end loop;

  update purchases set subtotal = round(v_subtotal, 2), total = round(v_subtotal + v_extra, 2) where id = v_id;
  return v_id;
end $$;

-- Registrar devolución, cambio, reembolso o garantía
-- p_return: { sale_id, type, reason, restock, refund_amount, items: [{sale_item_id, quantity}] }
create or replace function create_return(p_return jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_item jsonb;
  v_si sale_items%rowtype;
  v_qty numeric;
  v_amount numeric;
  v_total numeric := 0;
  v_new_stock numeric;
  v_restock boolean := coalesce((p_return->>'restock')::boolean, true);
  v_session_id bigint;
  v_refund numeric;
begin
  if not is_active_user() then raise exception 'Usuario sin acceso'; end if;

  insert into returns (sale_id, type, reason, restock)
  values (nullif(p_return->>'sale_id', '')::bigint, p_return->>'type', coalesce(p_return->>'reason', ''), v_restock)
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_return->'items', '[]'::jsonb)) loop
    select * into v_si from sale_items where id = (v_item->>'sale_item_id')::bigint for update;
    if not found then raise exception 'Producto de la venta no encontrado'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then continue; end if;
    if v_qty > v_si.quantity - v_si.returned_quantity then
      raise exception 'Solo quedan % de "%" por devolver', v_si.quantity - v_si.returned_quantity, v_si.product_name;
    end if;
    v_amount := round(v_si.total / v_si.quantity * v_qty, 2);
    insert into return_items (return_id, sale_item_id, product_id, product_name, quantity, amount)
    values (v_id, v_si.id, v_si.product_id, v_si.product_name, v_qty, v_amount);
    update sale_items set returned_quantity = returned_quantity + v_qty where id = v_si.id;
    if v_restock and v_si.product_id is not null then
      update products set stock = stock + v_qty where id = v_si.product_id returning stock into v_new_stock;
      insert into stock_movements (product_id, type, quantity, stock_after, reason, reference)
      values (v_si.product_id, 'entrada', v_qty, v_new_stock, 'Devolución', 'Devolución #' || v_id);
    end if;
    v_total := v_total + v_amount;
  end loop;

  v_refund := case when p_return->>'type' in ('devolucion', 'reembolso')
                   then coalesce(nullif(p_return->>'refund_amount', '')::numeric, v_total) else 0 end;
  update returns set refund_amount = v_refund where id = v_id;

  if v_refund > 0 then
    select id into v_session_id from cash_sessions where status = 'abierta' order by opened_at desc limit 1;
    if v_session_id is not null then
      insert into cash_movements (session_id, type, amount, description, reference)
      values (v_session_id, 'reembolso', v_refund, 'Devolución #' || v_id, v_id::text);
    end if;
  end if;
  return v_id;
end $$;

-- Cerrar caja: calcula lo esperado y la diferencia contra lo contado
create or replace function close_cash_session(p_session_id bigint, p_counted numeric, p_notes text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_s cash_sessions%rowtype;
  v_in numeric;
  v_out numeric;
  v_expected numeric;
begin
  if not is_active_user() then raise exception 'Usuario sin acceso'; end if;
  if my_role() = 'vendedor' then raise exception 'No tienes permiso para cerrar caja'; end if;
  select * into v_s from cash_sessions where id = p_session_id for update;
  if v_s.status <> 'abierta' then raise exception 'La caja ya está cerrada'; end if;
  select coalesce(sum(amount) filter (where type in ('venta', 'ingreso')), 0),
         coalesce(sum(amount) filter (where type in ('retiro', 'gasto', 'reembolso')), 0)
    into v_in, v_out from cash_movements where session_id = p_session_id;
  v_expected := v_s.opening_amount + v_in - v_out;
  update cash_sessions set status = 'cerrada', closed_at = now(), closed_by = auth.uid(),
    expected_amount = v_expected, counted_amount = p_counted, difference = p_counted - v_expected,
    notes = coalesce(p_notes, '')
  where id = p_session_id;
  return jsonb_build_object('expected', v_expected, 'counted', p_counted, 'difference', p_counted - v_expected);
end $$;

-- ---------------------------------------------------------------------
-- Seguridad a nivel de fila (RLS)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','business_settings','categories','brands','products','stock_movements',
    'customers','suppliers','purchases','purchase_items','cash_sessions','cash_movements','promotions',
    'promotion_products','sales','sale_items','expenses','returns','return_items','approval_requests',
    'audit_log','error_log']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Borra políticas anteriores para poder volver a ejecutar el archivo
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on %I', r.policyname, r.tablename);
  end loop;
end $$;

-- Perfiles: cada quien ve el suyo; el administrador ve y edita todos
create policy profiles_select on profiles for select to authenticated using (id = auth.uid() or is_active_user());
create policy profiles_admin_update on profiles for update to authenticated using (is_admin()) with check (is_admin());
create policy profiles_admin_delete on profiles for delete to authenticated using (is_admin() and id <> auth.uid());

-- Configuración: la leen todos los usuarios activos, solo el administrador la cambia
create policy settings_select on business_settings for select to anon, authenticated using (true);
create policy settings_update on business_settings for update to authenticated using (is_admin()) with check (is_admin());

-- Catálogo: lectura para todos los activos; escritura para administradores
do $$
declare t text;
begin
  foreach t in array array['categories','brands','products','promotions','promotion_products'] loop
    execute format('create policy %1$s_select on %1$s for select to authenticated using (is_active_user())', t);
    execute format('create policy %1$s_insert on %1$s for insert to authenticated with check (is_admin())', t);
    execute format('create policy %1$s_update on %1$s for update to authenticated using (is_admin()) with check (is_admin())', t);
    execute format('create policy %1$s_delete on %1$s for delete to authenticated using (is_admin())', t);
  end loop;
end $$;

-- Clientes: todos los activos pueden registrar y editar; solo administrador elimina
create policy customers_select on customers for select to authenticated using (is_active_user());
create policy customers_insert on customers for insert to authenticated with check (is_active_user());
create policy customers_update on customers for update to authenticated using (is_active_user()) with check (is_active_user());
create policy customers_delete on customers for delete to authenticated using (is_admin());

-- Proveedores, compras y gastos: administrador y cajero
do $$
declare t text;
begin
  foreach t in array array['suppliers','purchases','purchase_items','expenses'] loop
    execute format('create policy %1$s_select on %1$s for select to authenticated using (is_active_user())', t);
    execute format('create policy %1$s_insert on %1$s for insert to authenticated with check (my_role() in (''admin'',''cajero''))', t);
    execute format('create policy %1$s_update on %1$s for update to authenticated using (my_role() in (''admin'',''cajero'')) with check (my_role() in (''admin'',''cajero''))', t);
    execute format('create policy %1$s_delete on %1$s for delete to authenticated using (is_admin())', t);
  end loop;
end $$;

-- Caja: administrador y cajero abren y registran movimientos; todos los activos consultan
create policy cash_sessions_select on cash_sessions for select to authenticated using (is_active_user());
create policy cash_sessions_insert on cash_sessions for insert to authenticated with check (my_role() in ('admin','cajero'));
create policy cash_sessions_update on cash_sessions for update to authenticated using (is_admin()) with check (is_admin());
create policy cash_movements_select on cash_movements for select to authenticated using (is_active_user());
create policy cash_movements_insert on cash_movements for insert to authenticated with check (my_role() in ('admin','cajero'));
create policy cash_movements_delete on cash_movements for delete to authenticated using (is_admin());

-- Ventas, inventario y devoluciones: se escriben solo por las funciones RPC
do $$
declare t text;
begin
  foreach t in array array['sales','sale_items','stock_movements','returns','return_items'] loop
    execute format('create policy %1$s_select on %1$s for select to authenticated using (is_active_user())', t);
  end loop;
end $$;
create policy sales_update on sales for update to authenticated using (is_admin()) with check (is_admin());
create policy returns_update on returns for update to authenticated using (is_admin()) with check (is_admin());

-- Autorizaciones: cualquiera solicita; el administrador resuelve
create policy approvals_select on approval_requests for select to authenticated using (is_admin() or requested_by = auth.uid());
create policy approvals_insert on approval_requests for insert to authenticated with check (is_active_user() and requested_by = auth.uid());
create policy approvals_update on approval_requests for update to authenticated using (is_admin()) with check (is_admin());

-- Auditoría: solo lectura para administradores (se llena con triggers)
create policy audit_select on audit_log for select to authenticated using (is_admin());

-- Errores: cualquiera puede reportar; solo el administrador los lee y limpia
create policy errors_insert on error_log for insert to anon, authenticated with check (true);
create policy errors_select on error_log for select to authenticated using (is_admin());
create policy errors_delete on error_log for delete to authenticated using (is_admin());

-- ---------------------------------------------------------------------
-- Permisos de ejecución de funciones
-- ---------------------------------------------------------------------
revoke execute on function create_sale(jsonb), void_sale(bigint, text), create_purchase(jsonb),
  create_return(jsonb), close_cash_session(bigint, numeric, text), adjust_stock(bigint, text, numeric, text)
  from public, anon;
grant execute on function create_sale(jsonb), void_sale(bigint, text), create_purchase(jsonb),
  create_return(jsonb), close_cash_session(bigint, numeric, text), adjust_stock(bigint, text, numeric, text)
  to authenticated;

-- ---------------------------------------------------------------------
-- Almacenamiento de imágenes (productos y logotipo)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('images', 'images', true)
on conflict (id) do update set public = true;

drop policy if exists "images_read" on storage.objects;
drop policy if exists "images_write" on storage.objects;
drop policy if exists "images_update" on storage.objects;
drop policy if exists "images_delete" on storage.objects;
create policy "images_read" on storage.objects for select using (bucket_id = 'images');
create policy "images_write" on storage.objects for insert to authenticated with check (bucket_id = 'images' and public.is_admin());
create policy "images_update" on storage.objects for update to authenticated using (bucket_id = 'images' and public.is_admin());
create policy "images_delete" on storage.objects for delete to authenticated using (bucket_id = 'images' and public.is_admin());
