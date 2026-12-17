-- =====================================================================
-- Migración 04: solicitudes de autorización más seguras
-- Pega este archivo en Supabase > SQL Editor y presiona Run (una sola vez).
-- Antes, alguien sin permisos podía crear una solicitud que ya dijera "aprobada"
-- o que apuntara a cualquier tabla. Ahora toda solicitud nace pendiente y solo
-- para las acciones que el sistema conoce.
-- =====================================================================
drop policy if exists approvals_insert on approval_requests;
-- Una solicitud nueva siempre entra pendiente, a nombre de quien la pide y solo para acciones conocidas
create policy approvals_insert on approval_requests for insert to authenticated with check (
  is_active_user() and requested_by = auth.uid()
  and status = 'pendiente' and resolved_by is null and resolved_at is null
  and (
    (action = 'eliminar' and entity in ('customers', 'suppliers', 'expenses', 'products', 'promotions', 'categories', 'brands'))
    or (action = 'anular_venta' and entity = 'sales')
    or (action = 'anular_factura' and entity = 'invoices')
    or (action = 'desactivar' and entity = 'profiles')
  ));
