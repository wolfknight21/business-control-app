// Compras a proveedores: facturas, costos, cantidades recibidas y gastos asociados
import { sb, check } from '../supabase.js?v=mxrzijro';
import { esc, money, num, fmtDate, tableHtml, modal, toast, showError, debounce, round2, today } from '../ui.js?v=mxrzijro';
import { exportButtons, bindExport } from '../export.js?v=mxrzijro';
import { fetchAll, lookup } from '../data.js?v=mxrzijro';
import { refreshBadges } from '../app.js?v=mxrzijro';

export async function render(root, { actions }) {
  const [suppliers, products] = await Promise.all([fetchAll('suppliers'), fetchAll('products', 'id, name, sku, barcode, cost, stock, unit')]);
  const supName = lookup(suppliers);
  const yearStart = today().slice(0, 4) + '-01-01';

  actions.innerHTML = '<button class="btn btn-primary" data-new>Registrar compra</button>';
  actions.querySelector('[data-new]').addEventListener('click', () => newPurchase(suppliers, products, load));

  root.innerHTML = `
    <div class="toolbar">
      <input type="search" class="grow" placeholder="Buscar por proveedor o factura" data-q>
      <input type="date" data-from value="${yearStart}">
      <input type="date" data-to value="${today()}">
      <span class="spacer"></span>
      ${exportButtons()}
    </div>
    <div data-list><div class="loading">Cargando…</div></div>`;

  let rows = [];
  const columns = [
    { key: 'id', label: 'Compra', render: (r) => `<span class="mono">#${r.id}</span>`, export: (r) => r.id },
    { key: 'purchase_date', label: 'Fecha', render: (r) => fmtDate(r.purchase_date), export: (r) => r.purchase_date },
    { key: 'supplier', label: 'Proveedor', render: (r) => esc(supName[r.supplier_id] || 'Sin proveedor'), export: (r) => supName[r.supplier_id] || '' },
    { key: 'invoice_number', label: 'Factura' },
    { key: 'subtotal', label: 'Mercadería', num: true, render: (r) => money(r.subtotal), export: (r) => Number(r.subtotal) },
    { key: 'extra_costs', label: 'Gastos asociados', num: true, render: (r) => money(r.extra_costs), export: (r) => Number(r.extra_costs) },
    { key: 'total', label: 'Total', num: true, render: (r) => `<strong>${money(r.total)}</strong>`, export: (r) => Number(r.total) }
  ];
  const filtered = () => {
    const t = root.querySelector('[data-q]').value.trim().toLowerCase();
    return rows.filter((r) => !t || String(supName[r.supplier_id] || '').toLowerCase().includes(t) || String(r.invoice_number).toLowerCase().includes(t));
  };
  function draw() {
    const data = filtered();
    const list = root.querySelector('[data-list]');
    list.innerHTML = tableHtml(columns, data, { empty: 'No hay compras en este periodo.', actions: () => '<button class="btn btn-sm" data-view>Detalle</button>' });
    list.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => detail(data[Number(b.closest('tr').dataset.i)], supName).catch(showError)));
  }
  async function load() {
    if (!root.isConnected) return;
    let q = sb.from('purchases').select('*').order('purchase_date', { ascending: false }).order('id', { ascending: false }).limit(3000);
    const from = root.querySelector('[data-from]').value, to = root.querySelector('[data-to]').value;
    if (from) q = q.gte('purchase_date', from);
    if (to) q = q.lte('purchase_date', to);
    rows = check(await q);
    draw();
  }
  root.querySelector('[data-q]').addEventListener('input', debounce(draw, 150));
  ['[data-from]', '[data-to]'].forEach((s) => root.querySelector(s).addEventListener('change', () => load().catch(showError)));
  bindExport(root, () => ({ title: 'Compras', columns, rows: filtered() }));
  await load();
}

async function detail(p, supName) {
  const items = check(await sb.from('purchase_items').select('*').eq('purchase_id', p.id));
  modal({
    title: `Compra #${p.id}`,
    wide: true,
    body: `
      <div class="grid grid-3">
        <div><span class="label-caps">Proveedor</span><div>${esc(supName[p.supplier_id] || 'Sin proveedor')}</div></div>
        <div><span class="label-caps">Factura</span><div>${esc(p.invoice_number || '—')}</div></div>
        <div><span class="label-caps">Fecha</span><div>${fmtDate(p.purchase_date)}</div></div>
      </div>
      ${tableHtml([
        { key: 'product_name', label: 'Producto' },
        { key: 'quantity', label: 'Cantidad', num: true, render: (r) => num(r.quantity) },
        { key: 'unit_cost', label: 'Costo unitario', num: true, render: (r) => money(r.unit_cost) },
        { key: 'total', label: 'Total', num: true, render: (r) => money(r.total) }
      ], items)}
      <div class="totals" style="max-width:320px;margin-left:auto">
        <div><span>Mercadería</span><span>${money(p.subtotal)}</span></div>
        <div><span>Gastos asociados</span><span>${money(p.extra_costs)}</span></div>
        <div class="grand"><span>Total</span><span>${money(p.total)}</span></div>
      </div>
      ${p.notes ? `<p class="small muted">${esc(p.notes)}</p>` : ''}`
  });
}

function newPurchase(suppliers, products, reload) {
  const lines = []; // { product, quantity, unit_cost }
  const { dialog, close } = modal({
    title: 'Registrar compra',
    wide: true,
    body: `
      <div class="form-grid">
        <label class="field"><span>Proveedor</span><select data-sup><option value="">Sin proveedor</option>${suppliers.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
        <label class="field"><span>No. de factura</span><input data-inv></label>
        <label class="field"><span>Fecha</span><input type="date" data-date value="${today()}"></label>
        <label class="field"><span>Gastos asociados (flete, descarga, etc.)</span><input type="number" min="0" step="0.01" value="0" data-extra></label>
      </div>
      <label class="field"><span>Agregar producto</span><input type="search" placeholder="Buscar por nombre, SKU o código" data-ps list="purchase-products"></label>
      <datalist id="purchase-products">${products.map((p) => `<option value="${esc(p.name)}${p.sku ? ' · ' + esc(p.sku) : ''}"></option>`).join('')}</datalist>
      <div data-lines></div>
      <label class="check"><input type="checkbox" data-upd checked> Actualizar el costo de los productos con el costo de esta compra</label>
      <label class="field"><span>Notas</span><textarea data-notes></textarea></label>
      <div class="totals" style="max-width:320px;margin-left:auto" data-tot></div>`,
    footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Guardar compra</button>'
  });

  const ps = dialog.querySelector('[data-ps]');
  const pick = () => {
    const v = ps.value.trim().toLowerCase();
    if (!v) return;
    const p = products.find((x) => `${x.name}${x.sku ? ' · ' + x.sku : ''}`.toLowerCase() === v || x.barcode === ps.value.trim() || (x.sku || '').toLowerCase() === v);
    if (!p) return;
    const ex = lines.find((l) => l.product.id === p.id);
    if (ex) ex.quantity += 1; else lines.push({ product: p, quantity: 1, unit_cost: Number(p.cost) });
    ps.value = '';
    drawLines();
  };
  ps.addEventListener('change', pick);
  ps.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
  dialog.querySelector('[data-extra]').addEventListener('input', drawTotals);

  function drawLines() {
    const el = dialog.querySelector('[data-lines]');
    el.innerHTML = lines.length ? `<div class="table-wrap"><table><thead><tr><th>Producto</th><th class="num">Cantidad recibida</th><th class="num">Costo unitario</th><th class="num">Total</th><th></th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr data-i="${i}"><td>${esc(l.product.name)}<div class="small muted">Existencia actual ${num(l.product.stock)}</div></td>
        <td class="num"><input type="number" min="0.01" step="0.01" value="${l.quantity}" data-f="quantity" style="width:100px;text-align:right"></td>
        <td class="num"><input type="number" min="0" step="0.01" value="${l.unit_cost}" data-f="unit_cost" style="width:110px;text-align:right"></td>
        <td class="num mono" data-lt>${money(l.quantity * l.unit_cost)}</td>
        <td class="actions"><button class="btn btn-sm btn-ghost" data-rm>Quitar</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">Busca y agrega los productos que llegaron.</div>';
    el.querySelectorAll('tr[data-i]').forEach((tr) => {
      const l = lines[Number(tr.dataset.i)];
      tr.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener('input', () => {
        l[inp.dataset.f] = Number(inp.value || 0);
        tr.querySelector('[data-lt]').textContent = money(l.quantity * l.unit_cost);
        drawTotals();
      }));
      tr.querySelector('[data-rm]').addEventListener('click', () => { lines.splice(lines.indexOf(l), 1); drawLines(); });
    });
    drawTotals();
  }
  function drawTotals() {
    const sub = round2(lines.reduce((s, l) => s + l.quantity * l.unit_cost, 0));
    const extra = Number(dialog.querySelector('[data-extra]').value || 0);
    dialog.querySelector('[data-tot]').innerHTML = `<div><span>Mercadería</span><span>${money(sub)}</span></div><div><span>Gastos asociados</span><span>${money(extra)}</span></div><div class="grand"><span>Total</span><span>${money(sub + extra)}</span></div>`;
  }
  drawLines();

  dialog.querySelector('[data-ok]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!lines.length) { toast('Agrega al menos un producto.', 'error'); return; }
    if (lines.some((l) => !(l.quantity > 0))) { toast('Todas las cantidades deben ser mayores a cero.', 'error'); return; }
    btn.disabled = true;
    try {
      const id = check(await sb.rpc('create_purchase', { p_purchase: {
        supplier_id: dialog.querySelector('[data-sup]').value,
        invoice_number: dialog.querySelector('[data-inv]').value,
        purchase_date: dialog.querySelector('[data-date]').value,
        extra_costs: Number(dialog.querySelector('[data-extra]').value || 0),
        notes: dialog.querySelector('[data-notes]').value,
        update_costs: dialog.querySelector('[data-upd]').checked,
        items: lines.map((l) => ({ product_id: l.product.id, quantity: l.quantity, unit_cost: l.unit_cost }))
      } }));
      toast(`Compra #${id} registrada. Las existencias ya se actualizaron.`);
      close();
      await reload();
      refreshBadges();
    } catch (err) { showError(err); btn.disabled = false; }
  });
}
