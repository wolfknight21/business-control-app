// Clientes con historial de compras
import { sb, check } from '../supabase.js?v=mxrzcp1l';
import { crudPage } from '../crud.js?v=mxrzcp1l';
import { esc, money, fmtDate, modal, tableHtml, tag } from '../ui.js?v=mxrzcp1l';

export async function render(root, { actions }) {
  await crudPage(root, actions, {
    table: 'customers', title: 'Clientes', singular: 'cliente', newLabel: 'Nuevo cliente',
    order: 'name', ascending: true,
    columns: [
      { key: 'name', label: 'Cliente', render: (r) => `<strong>${esc(r.name)}</strong>`, export: (r) => r.name },
      { key: 'nit', label: 'NIT' },
      { key: 'phone', label: 'Teléfono' },
      { key: 'email', label: 'Correo' },
      { key: 'address', label: 'Dirección' }
    ],
    fields: [
      { name: 'name', label: 'Nombre', required: true, full: true },
      { name: 'nit', label: 'NIT', default: 'CF' },
      { name: 'phone', label: 'Teléfono' },
      { name: 'email', label: 'Correo', type: 'email' },
      { name: 'address', label: 'Dirección' },
      { name: 'notes', label: 'Notas', type: 'textarea', full: true }
    ],
    extraActions: () => '<button class="btn btn-sm" data-act="history">Historial</button>',
    onAction: async (act, row) => { if (act === 'history') await showHistory(row); }
  });
}

async function showHistory(c) {
  const sales = check(await sb.from('sales').select('id, number, created_at, total, status, payment_method').eq('customer_id', c.id).order('created_at', { ascending: false }));
  const valid = sales.filter((s) => s.status === 'completada');
  const total = valid.reduce((s, x) => s + Number(x.total), 0);
  modal({
    title: `Historial de ${c.name}`,
    wide: true,
    body: `
      <div class="grid grid-3">
        <div class="card stat"><span class="label-caps">Compras</span><span class="stat-value">${valid.length}</span></div>
        <div class="card stat"><span class="label-caps">Total comprado</span><span class="stat-value">${money(total)}</span></div>
        <div class="card stat"><span class="label-caps">Última compra</span><span class="stat-value small">${valid[0] ? fmtDate(valid[0].created_at) : '—'}</span></div>
      </div>
      ${tableHtml([
        { key: 'number', label: 'Venta', render: (r) => `#${r.number}` },
        { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true) },
        { key: 'payment_method', label: 'Pago' },
        { key: 'status', label: 'Estado', render: (r) => tag(r.status, r.status === 'anulada' ? 'danger' : 'success') },
        { key: 'total', label: 'Total', num: true, render: (r) => money(r.total) }
      ], sales, { empty: 'Este cliente todavía no tiene compras.' })}`
  });
}
