// Devoluciones, cambios, reembolsos y garantías
import { sb, check } from '../supabase.js?v=mxrzijro';
import { esc, money, num, fmtDate, tag, tableHtml, modal, toast, showError, debounce, round2 } from '../ui.js?v=mxrzijro';
import { exportButtons, bindExport } from '../export.js?v=mxrzijro';
import { profilesMap } from '../data.js?v=mxrzijro';
import { refreshBadges } from '../app.js?v=mxrzijro';

const TYPES = { devolucion: 'Devolución', cambio: 'Cambio', reembolso: 'Reembolso', garantia: 'Garantía' };

export async function render(root, { actions }) {
  const users = await profilesMap();
  actions.innerHTML = '<button class="btn btn-primary" data-new>Registrar devolución</button>';
  actions.querySelector('[data-new]').addEventListener('click', () => newReturn(load));

  root.innerHTML = `
    <p class="muted small">Una <strong>devolución</strong> o <strong>reembolso</strong> regresa dinero al cliente. Un <strong>cambio</strong> o una <strong>garantía</strong> no devuelve dinero; registra el producto que entró y, si das otro producto, haz una venta normal por él.</p>
    <div class="toolbar"><input type="search" class="grow" placeholder="Buscar por venta o motivo" data-q><span class="spacer"></span>${exportButtons()}</div>
    <div data-list><div class="loading">Cargando…</div></div>`;
  let rows = [];
  const columns = [
    { key: 'id', label: 'No.', render: (r) => `#${r.id}`, export: (r) => r.id },
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'type', label: 'Tipo', render: (r) => tag(TYPES[r.type]), export: (r) => TYPES[r.type] },
    { key: 'sale', label: 'Venta', render: (r) => (r.sales ? `#${r.sales.number}` : ''), export: (r) => r.sales?.number || '' },
    { key: 'items', label: 'Productos', render: (r) => esc(r.return_items.map((i) => `${num(i.quantity)} × ${i.product_name}`).join(', ')), export: (r) => r.return_items.map((i) => `${i.quantity} x ${i.product_name}`).join(', ') },
    { key: 'reason', label: 'Motivo' },
    { key: 'restock', label: 'Regresó al inventario', render: (r) => (r.restock ? 'Sí' : 'No'), export: (r) => (r.restock ? 'Sí' : 'No') },
    { key: 'user', label: 'Registró', render: (r) => esc(users[r.user_id] || ''), export: (r) => users[r.user_id] || '' },
    { key: 'refund_amount', label: 'Reembolso', num: true, render: (r) => money(r.refund_amount), export: (r) => Number(r.refund_amount) }
  ];
  const filtered = () => {
    const t = root.querySelector('[data-q]').value.trim().toLowerCase();
    return rows.filter((r) => !t || String(r.sales?.number || '').includes(t) || r.reason.toLowerCase().includes(t));
  };
  const draw = () => { root.querySelector('[data-list]').innerHTML = tableHtml(columns, filtered(), { empty: 'No hay devoluciones registradas.' }); };
  async function load() {
    if (!root.isConnected) return;
    rows = check(await sb.from('returns').select('*, sales(number), return_items(*)').order('created_at', { ascending: false }).limit(2000));
    draw();
  }
  root.querySelector('[data-q]').addEventListener('input', debounce(draw, 150));
  bindExport(root, () => ({ title: 'Devoluciones', columns, rows: filtered() }));
  await load();
}

function newReturn(reload) {
  let sale = null;
  const { dialog, close } = modal({
    title: 'Registrar devolución, cambio o garantía',
    wide: true,
    body: `
      <div class="toolbar">
        <label class="field grow"><span>Número de venta</span><input type="number" min="1" data-num placeholder="Ej. 125"></label>
        <button class="btn" data-find style="align-self:end">Buscar venta</button>
      </div>
      <div data-sale></div>`,
    footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok disabled>Registrar</button>'
  });
  const find = async () => {
    const n = Number(dialog.querySelector('[data-num]').value);
    if (!n) return;
    try {
      const { data } = await sb.from('sales').select('*, sale_items(*, products(warranty_days))').eq('number', n).maybeSingle();
      if (!data) { toast('No existe una venta con ese número.', 'error'); return; }
      if (data.status === 'anulada') { toast('Esa venta está anulada.', 'error'); return; }
      sale = data;
      drawSale();
    } catch (e) { showError(e); }
  };
  dialog.querySelector('[data-find]').addEventListener('click', find);
  dialog.querySelector('[data-num]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } });

  function drawSale() {
    const el = dialog.querySelector('[data-sale]');
    const days = Math.floor((Date.now() - new Date(sale.created_at)) / 86400000);
    el.innerHTML = `
      <div class="alert">Venta #${sale.number} del ${fmtDate(sale.created_at, true)} · ${esc(sale.customer_name)} · Total ${money(sale.total)} · hace ${days} día${days === 1 ? '' : 's'}</div>
      <div class="table-wrap"><table><thead><tr><th>Producto</th><th class="num">Vendido</th><th class="num">Ya devuelto</th><th>Garantía</th><th class="num">Cantidad a devolver</th></tr></thead><tbody>
        ${sale.sale_items.map((i, idx) => {
          const left = Number(i.quantity) - Number(i.returned_quantity);
          const wd = Number(i.products?.warranty_days || 0);
          const w = wd ? (days <= wd ? tag(`Vigente (${wd - days} d)`, 'success') : tag('Vencida', 'danger')) : '<span class="muted small">Sin garantía</span>';
          return `<tr><td>${esc(i.product_name)}<div class="small muted">${money(i.total / i.quantity)} c/u</div></td><td class="num">${num(i.quantity)}</td><td class="num">${num(i.returned_quantity)}</td><td>${w}</td>
            <td class="num"><input type="number" min="0" max="${left}" step="1" value="0" data-q="${idx}" style="width:90px;text-align:right" ${left <= 0 ? 'disabled' : ''}></td></tr>`;
        }).join('')}
      </tbody></table></div>
      <div class="form-grid">
        <label class="field"><span>Tipo</span><select data-type>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="field"><span>Monto a reembolsar</span><input type="number" min="0" step="0.01" data-refund></label>
        <label class="field full"><span>Motivo</span><input data-reason required placeholder="Ej. producto defectuoso, talla equivocada"></label>
        <label class="check full"><input type="checkbox" data-restock checked> Regresar los productos al inventario (desmárcalo si vienen dañados)</label>
      </div>`;
    const recalc = () => {
      const type = dialog.querySelector('[data-type]').value;
      const refundable = ['devolucion', 'reembolso'].includes(type);
      const amt = round2(sale.sale_items.reduce((s, i, idx) => s + Number(dialog.querySelector(`[data-q="${idx}"]`).value || 0) * (i.total / i.quantity), 0));
      const r = dialog.querySelector('[data-refund]');
      r.disabled = !refundable;
      r.value = refundable ? amt : 0;
      dialog.querySelector('[data-ok]').disabled = amt <= 0;
    };
    el.querySelectorAll('[data-q], [data-type]').forEach((x) => x.addEventListener('input', recalc));
    recalc();
  }

  dialog.querySelector('[data-ok]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const reason = dialog.querySelector('[data-reason]');
    if (!reason.value.trim()) { reason.reportValidity(); return; }
    const items = sale.sale_items.map((i, idx) => ({ sale_item_id: i.id, quantity: Number(dialog.querySelector(`[data-q="${idx}"]`).value || 0) })).filter((x) => x.quantity > 0);
    btn.disabled = true;
    try {
      const id = check(await sb.rpc('create_return', { p_return: {
        sale_id: sale.id,
        type: dialog.querySelector('[data-type]').value,
        reason: reason.value.trim(),
        restock: dialog.querySelector('[data-restock]').checked,
        refund_amount: Number(dialog.querySelector('[data-refund]').value || 0),
        items
      } }));
      toast(`Registro #${id} guardado.`);
      close();
      await reload();
      refreshBadges();
    } catch (err) { showError(err); btn.disabled = false; }
  });
}
