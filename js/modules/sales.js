// Historial de ventas: consulta, comprobante y anulación
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { esc, money, fmtDate, tag, tableHtml, debounce, showError, toast, today } from '../ui.js?v=mxrzm7hl';
import { exportButtons, bindExport } from '../export.js?v=mxrzm7hl';
import { profilesMap, sensitiveAction } from '../data.js?v=mxrzm7hl';
import { showReceipt } from './receipt.js?v=mxrzm7hl';
import { is } from '../state.js?v=mxrzm7hl';

export async function render(root) {
  const users = await profilesMap();
  const monthStart = today().slice(0, 8) + '01';
  root.innerHTML = `
    <div class="toolbar">
      <input type="search" class="grow" placeholder="Buscar por número, cliente o NIT" data-q>
      <input type="date" data-from value="${monthStart}" title="Desde">
      <input type="date" data-to value="${today()}" title="Hasta">
      <select data-status><option value="">Todas</option><option value="completada">Completadas</option><option value="anulada">Anuladas</option></select>
      <span class="spacer"></span>
      ${exportButtons()}
    </div>
    <div class="grid grid-3" data-sum></div>
    <div data-list><div class="loading">Cargando…</div></div>`;

  let rows = [];
  let invoiced = {}; // sale_id -> invoice id
  const columns = [
    { key: 'number', label: 'No.', render: (r) => `<span class="mono">#${r.number}</span>`, export: (r) => r.number },
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'customer_name', label: 'Cliente', render: (r) => `${esc(r.customer_name)} <span class="muted small">${esc(r.customer_nit)}</span>`, export: (r) => r.customer_name },
    { key: 'customer_nit', label: 'NIT', hidden: true },
    { key: 'user', label: 'Atendió', render: (r) => esc(users[r.user_id] || ''), export: (r) => users[r.user_id] || '' },
    { key: 'payment_method', label: 'Pago' },
    { key: 'status', label: 'Estado', render: (r) => tag(r.status, r.status === 'anulada' ? 'danger' : 'success') },
    { key: 'discount', label: 'Descuento', num: true, render: (r) => money(r.discount), export: (r) => Number(r.discount) },
    { key: 'total', label: 'Total', num: true, render: (r) => `<strong>${money(r.total)}</strong>`, export: (r) => Number(r.total) },
    { key: 'cost_total', label: 'Costo', hidden: true, export: (r) => Number(r.cost_total) }
  ];

  const filtered = () => {
    const t = root.querySelector('[data-q]').value.trim().toLowerCase();
    return rows.filter((r) => !t || String(r.number).includes(t) || r.customer_name.toLowerCase().includes(t) || String(r.customer_nit).toLowerCase().includes(t));
  };

  async function load() {
    if (!root.isConnected) return;
    const from = root.querySelector('[data-from]').value;
    const to = root.querySelector('[data-to]').value;
    const st = root.querySelector('[data-status]').value;
    let q = sb.from('sales').select('*').order('created_at', { ascending: false }).limit(3000);
    if (from) q = q.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) q = q.lte('created_at', new Date(to + 'T23:59:59').toISOString());
    if (st) q = q.eq('status', st);
    rows = check(await q);
    invoiced = {};
    if (is('admin', 'supervisor', 'cajero') && rows.length) {
      const { data } = await sb.from('invoices').select('id, sale_id').eq('status', 'emitida').not('sale_id', 'is', null).in('sale_id', rows.slice(0, 300).map((r) => r.id));
      (data || []).forEach((i) => { invoiced[i.sale_id] = i.id; });
    }
    draw();
  }

  function draw() {
    const data = filtered();
    const ok = data.filter((r) => r.status === 'completada');
    const total = ok.reduce((s, r) => s + Number(r.total), 0);
    root.querySelector('[data-sum]').innerHTML = `
      <div class="card stat"><span class="label-caps">Ventas</span><span class="stat-value">${ok.length}</span></div>
      <div class="card stat"><span class="label-caps">Total vendido</span><span class="stat-value">${money(total)}</span></div>
      <div class="card stat"><span class="label-caps">Ticket promedio</span><span class="stat-value">${money(ok.length ? total / ok.length : 0)}</span></div>`;
    const list = root.querySelector('[data-list]');
    list.innerHTML = tableHtml(columns, data, {
      empty: 'No hay ventas en este periodo.',
      actions: (r) => `<button class="btn btn-sm" data-act="ver">Comprobante</button>
        ${r.status === 'completada' && is('admin', 'supervisor', 'cajero') ? `<button class="btn btn-sm" data-act="facturar">${invoiced[r.id] ? 'Ver factura' : 'Facturar'}</button>` : ''}
        ${r.status === 'completada' && is('admin', 'supervisor', 'cajero', 'vendedor') ? '<button class="btn btn-sm btn-danger" data-act="anular">Anular</button>' : ''}`
    });
    list.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const r = data[Number(b.closest('tr').dataset.i)];
      try {
        if (b.dataset.act === 'ver') await showReceipt(r.id);
        else if (b.dataset.act === 'facturar') {
          if (invoiced[r.id]) { const { invoicePdf } = await import('../invoice-pdf.js?v=mxrzm7hl'); await invoicePdf(invoiced[r.id], { mode: 'print' }); }
          else location.hash = `#/facturas?venta=${r.number}`;
        }
        else {
          const done = await sensitiveAction({
            action: 'anular_venta', entity: 'sales', entityId: r.id,
            summary: `Anular la venta #${r.number} por ${money(r.total)}`,
            run: async () => { check(await sb.rpc('void_sale', { p_sale_id: r.id, p_reason: 'Anulada por administrador' })); }
          });
          if (done) { toast('Venta anulada. Las existencias regresaron al inventario.'); await load(); }
        }
      } catch (e) { showError(e); }
    }));
  }

  root.querySelector('[data-q]').addEventListener('input', debounce(draw, 150));
  ['[data-from]', '[data-to]', '[data-status]'].forEach((s) => root.querySelector(s).addEventListener('change', () => load().catch(showError)));
  bindExport(root, () => ({ title: 'Ventas', columns, rows: filtered() }));
  await load();
}
