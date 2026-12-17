-- =====================================================================
-- Migración 03: las copias de seguridad también restauran las facturas
-- Corrígelo una sola vez: pega este archivo en Supabase > SQL Editor y presiona Run.
-- Antes, al restaurar una copia se borraban las facturas y no se volvían a cargar.
-- =====================================================================
create or replace function restore_backup(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t text;
  n int;
  counts jsonb := '{}'::jsonb;
  tables text[] := array['categories','brands','products','customers','suppliers','purchases','purchase_items',
    'cash_sessions','cash_movements','promotions','promotion_products','sales','sale_items','expenses',
    'returns','return_items','stock_movements','approval_requests','error_log'];
begin
  if not is_admin() then raise exception 'Solo un administrador puede restaurar copias'; end if;
  -- Las facturas se agregaron después: se restauran si la copia las trae
  if to_regclass('public.invoices') is not null then tables := tables || array['invoices', 'invoice_items']; end if;
  if p_data->>'app' is distinct from 'control-negocio' then raise exception 'El archivo no es una copia de seguridad de este sistema'; end if;

  execute 'truncate table ' || array_to_string(tables, ', ') || ' restart identity cascade';

  foreach t in array tables loop
    if p_data->'tables' ? t then
      execute format('insert into %1$I select * from jsonb_populate_recordset(null::%1$I, $1)', t) using p_data->'tables'->t;
      get diagnostics n = row_count;
      counts := counts || jsonb_build_object(t, n);
    end if;
    if t <> 'promotion_products' then
      execute format('select setval(pg_get_serial_sequence(%L, ''id''), coalesce((select max(id) from %I), 0) + 1, false)', t, t);
    end if;
  end loop;
  perform setval('sale_number_seq', coalesce((select max(number) from sales), 0) + 1, false);
  -- La numeración de facturas sigue después de la última factura de la copia
  if to_regclass('public.invoices') is not null then
    update business_settings set invoice_next_number =
      greatest(1, coalesce((select max(number) from invoices where series = business_settings.invoice_series), 0) + 1)
    where id = 1;
  end if;

  if p_data->'tables' ? 'business_settings' and jsonb_array_length(p_data->'tables'->'business_settings') > 0 then
    update business_settings b set
      business_name = s.business_name, address = s.address, nit = s.nit, phone = s.phone, logo_url = s.logo_url,
      currency_symbol = s.currency_symbol, currency_code = s.currency_code, tax_name = s.tax_name, tax_rate = s.tax_rate,
      prices_include_tax = s.prices_include_tax, receipt_footer = s.receipt_footer,
      session_timeout_min = s.session_timeout_min, max_login_attempts = s.max_login_attempts
    from jsonb_populate_record(null::business_settings, p_data->'tables'->'business_settings'->0) s
    where b.id = 1;
  end if;

  if p_data->'tables' ? 'profiles' then
    update profiles p set full_name = s.full_name, role = s.role, active = s.active
    from jsonb_populate_recordset(null::profiles, p_data->'tables'->'profiles') s
    where p.id = s.id and p.id <> auth.uid();
  end if;

  -- El historial de auditoría se reemplaza por el de la copia y se anota la restauración
  truncate table audit_log restart identity;
  if p_data->'tables' ? 'audit_log' then
    insert into audit_log select * from jsonb_populate_recordset(null::audit_log, p_data->'tables'->'audit_log');
  end if;
  perform setval(pg_get_serial_sequence('audit_log', 'id'), coalesce((select max(id) from audit_log), 0) + 1, false);
  insert into audit_log (user_id, user_email, action, entity, entity_id, new_data)
  values (auth.uid(), (select email from profiles where id = auth.uid()), 'restaurar', 'respaldo', null,
          jsonb_build_object('fecha_copia', p_data->>'created_at', 'registros', counts));
  return counts;
end $$;

revoke execute on function restore_backup(jsonb) from public, anon;
grant execute on function restore_backup(jsonb) to authenticated;
