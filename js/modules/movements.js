// Entradas y salidas de inventario
import { sb, check } from '../supabase.js?v=mxrzcp1l';
import { esc, num, fmtDate, tag, tableHtml, debounce, showError, today } from '../ui.js?v=mxrzcp1l';
import { exportButtons, bindExport } from '../export.js?v=mxrzcp1l';
import { profilesMap } from '../data.js?v=mxrzcp1l';

export async function render(root) {
  const users = await profilesMap();
  const start = new Date(); start.setDate(start.getDate() - 30);
  root.innerHTML = `
    <p class="muted small">Cada venta, compra, devolución o ajuste mueve el inventario automáticamente y queda registrado aquí.</p>
    <div class="toolbar">
      <input type="search" class="grow" placeholder="Buscar producto, motivo o referencia" data-q>
      <select data-type><option value="">Todos</option><option value="entrada">Entradas</option><option value="salida">Salidas</option><option value="ajuste">Ajustes</option></select>
      <input type="date" data-from value="${start.toISOString().slice(0, 10)}">
      <input type="date" data-to value="${today()}">
      <span class="spacer"></span>
      ${exportButtons()}
    </div>
    <div data-list><div class="loading">Cargando…</div></div>`;
  let rows = [];
  const kind = { entrada: 'success', salida: 'warning', ajuste: '' };
  const columns = [
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'product', label: 'Producto', render: (r) => esc(r.products?.name || ''), export: (r) => r.products?.name || '' },
    { key: 'type', label: 'Tipo', render: (r) => tag(r.type, kind[r.type]) },
    { key: 'quantity', label: 'Cantidad', num: true, render: (r) => num(r.quantity), export: (r) => Number(r.quantity) },
    { key: 'stock_after', label: 'Existencia después', num: true, render: (r) => num(r.stock_after), export: (r) => Number(r.stock_after) },
    { key: 'reason', label: 'Motivo' },
    { key: 'reference', label: 'Referencia' },
    { key: 'user', label: 'Usuario', render: (r) => esc(users[r.user_id] || ''), export: (r) => users[r.user_id] || '' }
  ];
  const filtered = () => {
    const t = root.querySelector('[data-q]').value.trim().toLowerCase();
    return rows.filter((r) => !t || [r.products?.name, r.reason, r.reference].some((v) => String(v || '').toLowerCase().includes(t)));
  };
  const draw = () => { root.querySelector('[data-list]').innerHTML = tableHtml(columns, filtered(), { empty: 'No hay movimientos en este periodo.' }); };
  async function load() {
    if (!root.isConnected) return;
    let q = sb.from('stock_movements').select('*, products(name)').order('created_at', { ascending: false }).limit(3000);
    const ty = root.querySelector('[data-type]').value;
    const from = root.querySelector('[data-from]').value, to = root.querySelector('[data-to]').value;
    if (ty) q = q.eq('type', ty);
    if (from) q = q.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) q = q.lte('created_at', new Date(to + 'T23:59:59').toISOString());
    rows = check(await q);
    draw();
  }
  root.querySelector('[data-q]').addEventListener('input', debounce(draw, 150));
  ['[data-type]', '[data-from]', '[data-to]'].forEach((s) => root.querySelector(s).addEventListener('change', () => load().catch(showError)));
  bindExport(root, () => ({ title: 'Movimientos de inventario', columns, rows: filtered() }));
  await load();
}
