// Facturas: emisión, consulta, PDF e impresión, anulación
// Todavía sin conexión con el SAT: cada factura queda con FEL "pendiente".
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { esc, money, fmtDate, tag, tableHtml, debounce, showError, toast, today, modal, round2 } from '../ui.js?v=mxrzm7hl';
import { exportButtons, bindExport } from '../export.js?v=mxrzm7hl';
import { sensitiveAction } from '../data.js?v=mxrzm7hl';
import { state, is } from '../state.js?v=mxrzm7hl';
import { invoicePdf } from '../invoice-pdf.js?v=mxrzm7hl';

const invNo = (r) => `${r.series}-${String(r.number).padStart(6, '0')}`;
const canIssue = () => is('admin', 'supervisor', 'cajero');

export async function render(root, { actions, params }) {
  // Si la migración no se ha corrido, la tabla no existe
  const probe = await sb.from('invoices').select('id').limit(1);
  if (probe.error) {
    root.innerHTML = `<div class="card alert" style="max-width:720px">Las facturas todavía no están listas en la base de datos.
      ${is('admin') ? 'Ejecuta <span class="mono">supabase/migracion-02-facturas.sql</span> en el SQL Editor de Supabase y recarga esta página.' : 'Avisa al administrador para que termine la configuración.'}</div>`;
    return;
  }

  const monthStart = today().slice(0, 8) + '01';
  if (canIssue()) {
    actions.innerHTML = '<button class="btn btn-primary" data-new>Nueva factura</button>';
    actions.querySelector('[data-new]').addEventListener('click', () => openNew().catch(showError));
  }
  root.innerHTML = `
    <div class="toolbar">
      <input type="search" class="grow" placeholder="Buscar por número, cliente o NIT" data-q>
      <input type="date" data-from value="${monthStart}" title="Desde">
      <input type="date" data-to value="${today()}" title="Hasta">
      <select data-status><option value="">Todas</option><option value="emitida">Emitidas</option><option value="anulada">Anuladas</option></select>
      <span class="spacer"></span>
      ${exportButtons()}
    </div>
    <div class="grid grid-3" data-sum></div>
    <div data-list><div class="loading">Cargando…</div></div>`;

  let rows = [];
  const saleNumbers = {};
  const columns = [
    { key: 'number', label: 'Factura', render: (r) => `<span class="mono">${invNo(r)}</span>`, export: invNo },
    { key: 'issue_date', label: 'Fecha', render: (r) => fmtDate(r.issue_date), export: (r) => fmtDate(r.issue_date) },
    { key: 'customer_name', label: 'Cliente', render: (r) => `${esc(r.customer_name)} <span class="muted small">${esc(r.customer_nit)}</span>`, export: (r) => r.customer_name },
    { key: 'customer_nit', label: 'NIT', hidden: true },
    { key: 'sale', label: 'Venta', render: (r) => (r.sale_id ? `<span class="mono">#${saleNumbers[r.sale_id] ?? ''}</span>` : '<span class="muted small">Manual</span>'), export: (r) => (r.sale_id ? saleNumbers[r.sale_id] : '') },
    { key: 'status', label: 'Estado', render: (r) => tag(r.status, r.status === 'anulada' ? 'danger' : 'success') },
    { key: 'fel_status', label: 'SAT', render: (r) => tag(r.fel_status === 'certificada' ? 'certificada' : 'sin certificar', r.fel_status === 'certificada' ? 'success' : ''), export: (r) => r.fel_status },
    { key: 'tax', label: state.settings?.tax_name || 'IVA', num: true, render: (r) => money(r.tax), export: (r) => Number(r.tax) },
    { key: 'total', label: 'Total', num: true, render: (r) => `<strong>${money(r.total)}</strong>`, export: (r) => Number(r.total) }
  ];

  const filtered = () => {
    const t = root.querySelector('[data-q]').value.trim().toLowerCase();
    return rows.filter((r) => !t || invNo(r).toLowerCase().includes(t) || String(r.number).includes(t)
      || r.customer_name.toLowerCase().includes(t) || String(r.customer_nit).toLowerCase().includes(t));
  };

  async function load() {
    if (!root.isConnected) return;
    const from = root.querySelector('[data-from]').value;
    const to = root.querySelector('[data-to]').value;
    const st = root.querySelector('[data-status]').value;
    let q = sb.from('invoices').select('*').order('id', { ascending: false }).limit(3000);
    if (from) q = q.gte('issue_date', from);
    if (to) q = q.lte('issue_date', to);
    if (st) q = q.eq('status', st);
    rows = check(await q);
    const ids = [...new Set(rows.map((r) => r.sale_id).filter(Boolean))].filter((id) => !(id in saleNumbers));
    if (ids.length) check(await sb.from('sales').select('id, number').in('id', ids)).forEach((s) => { saleNumbers[s.id] = s.number; });
    draw();
  }

  function draw() {
    if (!root.isConnected) return;
    const data = filtered();
    const ok = data.filter((r) => r.status === 'emitida');
    const total = ok.reduce((s, r) => s + Number(r.total), 0);
    const tax = ok.reduce((s, r) => s + Number(r.tax), 0);
    root.querySelector('[data-sum]').innerHTML = `
      <div class="card stat"><span class="label-caps">Facturas emitidas</span><span class="stat-value">${ok.length}</span></div>
      <div class="card stat"><span class="label-caps">Total facturado</span><span class="stat-value">${money(total)}</span></div>
      <div class="card stat"><span class="label-caps">${esc(state.settings?.tax_name || 'IVA')} facturado</span><span class="stat-value">${money(tax)}</span></div>`;
    const list = root.querySelector('[data-list]');
    list.innerHTML = tableHtml(columns, data, {
      empty: 'No hay facturas en este periodo.',
      actions: (r) => `<button class="btn btn-sm" data-act="pdf">PDF</button>
        <button class="btn btn-sm" data-act="print">Imprimir</button>
        ${r.status === 'emitida' && canIssue() ? '<button class="btn btn-sm btn-danger" data-act="anular">Anular</button>' : ''}`
    });
    list.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const r = data[Number(b.closest('tr').dataset.i)];
      try {
        if (b.dataset.act === 'pdf') await invoicePdf(r.id);
        else if (b.dataset.act === 'print') await invoicePdf(r.id, { mode: 'print' });
        else {
          const done = await sensitiveAction({
            action: 'anular_factura', entity: 'invoices', entityId: r.id,
            summary: `Anular la factura ${invNo(r)} de ${r.customer_name} por ${money(r.total)}`,
            run: async () => { check(await sb.rpc('void_invoice', { p_id: r.id, p_reason: 'Anulada por administrador' })); }
          });
          if (done) { toast('Factura anulada.'); await load(); }
        }
      } catch (e) { showError(e); }
    }));
  }

  // ---------- Nueva factura ----------
  async function openNew(saleNumber = '') {
    const [customers, products] = await Promise.all([
      sb.from('customers').select('id, name, nit, address').order('name').then(check),
      sb.from('products').select('id, name, price').eq('active', true).order('name').then(check)
    ]);
    let saleId = null;
    let lines = [{ product_id: null, description: '', quantity: 1, unit_price: 0, discount: 0 }];
    const s = state.settings;

    const { dialog, close } = modal({
      title: 'Nueva factura',
      wide: true,
      body: `
        <div class="toolbar">
          <label class="field" style="max-width:220px"><span>Facturar una venta (No.)</span><input type="number" min="1" data-sale value="${esc(saleNumber)}" placeholder="Ej. 125"></label>
          <button class="btn" type="button" data-load-sale style="align-self:end">Cargar venta</button>
          <span class="small muted" style="align-self:end" data-sale-info>O llena los productos a mano.</span>
        </div>
        <div class="form-grid">
          <label class="field full"><span>Cliente registrado</span><select data-customer><option value="">Consumidor final o escribir a mano</option>
            ${customers.map((c) => `<option value="${c.id}">${esc(c.name)} · ${esc(c.nit || 'CF')}</option>`).join('')}</select></label>
          <label class="field"><span>NIT *</span><input name="customer_nit" value="CF" required autocomplete="off"></label>
          <label class="field"><span>Nombre *</span><input name="customer_name" value="Consumidor final" required autocomplete="off"></label>
          <label class="field"><span>Dirección</span><input name="customer_address" value="Ciudad" autocomplete="off"></label>
          <label class="field"><span>Fecha</span><input name="issue_date" type="date" value="${today()}" required></label>
        </div>
        <datalist id="inv-products">${products.map((p) => `<option value="${esc(p.name)}"></option>`).join('')}</datalist>
        <div class="table-wrap" style="margin-top:12px"><table class="table">
          <thead><tr><th>Descripción</th><th class="num" style="width:90px">Cant.</th><th class="num" style="width:120px">Precio</th><th class="num" style="width:110px">Descuento</th><th class="num" style="width:110px">Total</th><th></th></tr></thead>
          <tbody data-lines></tbody>
        </table></div>
        <div class="toolbar"><button class="btn btn-sm" type="button" data-add-line>Agregar línea</button><span class="spacer"></span><div data-totals class="right"></div></div>
        <label class="field"><span>Observaciones de esta factura</span><input name="notes" autocomplete="off"></label>`,
      footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-emit>Emitir factura</button>'
    });
    const $d = (sel) => dialog.querySelector(sel);

    function totals() {
      const sub = lines.reduce((a, l) => a + Number(l.quantity || 0) * Number(l.unit_price || 0), 0);
      const disc = lines.reduce((a, l) => a + Number(l.discount || 0), 0);
      const rate = Number(s.tax_rate || 0) / 100;
      const base = round2(sub - disc);
      const tax = s.prices_include_tax ? round2(base - base / (1 + rate)) : round2(base * rate);
      return { sub, disc, tax, total: s.prices_include_tax ? base : round2(base + tax) };
    }
    function drawTotals() {
      const t = totals();
      $d('[data-totals]').innerHTML = `<div class="small muted">${esc(s.tax_name)} ${s.prices_include_tax ? 'incluido' : ''}: <span class="mono">${money(t.tax)}</span></div>
        <div><strong>Total: <span class="mono">${money(t.total)}</span></strong></div>`;
    }
    function drawLines() {
      const locked = !!saleId;
      $d('[data-lines]').innerHTML = lines.map((l, i) => `
        <tr data-i="${i}">
          <td><input data-f="description" list="inv-products" value="${esc(l.description)}" ${locked ? 'readonly' : ''} required autocomplete="off" style="width:100%"></td>
          <td class="num"><input data-f="quantity" type="number" min="0.01" step="0.01" value="${l.quantity}" ${locked ? 'readonly' : ''} style="width:80px"></td>
          <td class="num"><input data-f="unit_price" type="number" min="0" step="0.01" value="${l.unit_price}" ${locked ? 'readonly' : ''} style="width:110px"></td>
          <td class="num"><input data-f="discount" type="number" min="0" step="0.01" value="${l.discount}" ${locked ? 'readonly' : ''} style="width:100px"></td>
          <td class="num mono" data-line-total>${money(Number(l.quantity) * Number(l.unit_price) - Number(l.discount))}</td>
          <td>${locked || lines.length === 1 ? '' : '<button class="btn btn-sm btn-ghost" type="button" data-del>Quitar</button>'}</td>
        </tr>`).join('');
      $d('[data-add-line]').hidden = locked;
      drawTotals();
    }
    $d('[data-lines]').addEventListener('input', (e) => {
      const tr = e.target.closest('tr'); const f = e.target.dataset.f;
      if (!tr || !f) return;
      const l = lines[Number(tr.dataset.i)];
      l[f] = f === 'description' ? e.target.value : Number(e.target.value || 0);
      if (f === 'description') {
        const p = products.find((x) => x.name === e.target.value);
        l.product_id = p ? p.id : null;
        if (p) { l.unit_price = Number(p.price); tr.querySelector('[data-f="unit_price"]').value = p.price; }
      }
      tr.querySelector('[data-line-total]').textContent = money(Number(l.quantity) * Number(l.unit_price) - Number(l.discount));
      drawTotals();
    });
    $d('[data-lines]').addEventListener('click', (e) => {
      if (!e.target.matches('[data-del]')) return;
      lines.splice(Number(e.target.closest('tr').dataset.i), 1);
      drawLines();
    });
    $d('[data-add-line]').addEventListener('click', () => { lines.push({ product_id: null, description: '', quantity: 1, unit_price: 0, discount: 0 }); drawLines(); });
    $d('[data-customer]').addEventListener('change', (e) => {
      const c = customers.find((x) => x.id === Number(e.target.value));
      $d('[name=customer_nit]').value = c ? (c.nit || 'CF') : 'CF';
      $d('[name=customer_name]').value = c ? c.name : 'Consumidor final';
      $d('[name=customer_address]').value = c ? (c.address || 'Ciudad') : 'Ciudad';
    });

    async function loadSale() {
      const n = Number($d('[data-sale]').value);
      const info = $d('[data-sale-info]');
      if (!n) { saleId = null; info.textContent = 'O llena los productos a mano.'; drawLines(); return; }
      const sale = check(await sb.from('sales').select('*, sale_items(*)').eq('number', n).maybeSingle());
      if (!sale) { info.textContent = `No existe la venta #${n}.`; return; }
      if (sale.status === 'anulada') { info.textContent = `La venta #${n} está anulada y no se puede facturar.`; return; }
      const prev = check(await sb.from('invoices').select('series, number').eq('sale_id', sale.id).eq('status', 'emitida').maybeSingle());
      if (prev) { info.textContent = `La venta #${n} ya tiene la factura ${invNo(prev)}.`; return; }
      saleId = sale.id;
      lines = sale.sale_items.sort((a, b) => a.id - b.id).map((i) => ({
        product_id: i.product_id, description: i.product_name, quantity: Number(i.quantity),
        unit_price: Number(i.unit_price), discount: Number(i.discount)
      }));
      const c = customers.find((x) => x.id === sale.customer_id);
      $d('[data-customer]').value = c ? c.id : '';
      $d('[name=customer_nit]').value = sale.customer_nit || 'CF';
      $d('[name=customer_name]').value = sale.customer_name || 'Consumidor final';
      $d('[name=customer_address]').value = c?.address || 'Ciudad';
      info.textContent = `Venta #${n} del ${fmtDate(sale.created_at, true)} por ${money(sale.total)}.`;
      drawLines();
    }
    $d('[data-load-sale]').addEventListener('click', () => loadSale().catch(showError));
    $d('[data-sale]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); loadSale().catch(showError); } });

    $d('[data-emit]').addEventListener('click', async () => {
      const bad = [...dialog.querySelectorAll('.modal-body input')].find((el) => !el.checkValidity());
      if (bad) { bad.reportValidity(); return; }
      const valid = lines.filter((l) => l.description.trim() && Number(l.quantity) > 0);
      if (!valid.length) { toast('Agrega al menos un producto con cantidad.', 'error'); return; }
      if (valid.some((l) => Number(l.discount) > Number(l.quantity) * Number(l.unit_price))) { toast('Un descuento es mayor que el total de su línea.', 'error'); return; }
      const btn = $d('[data-emit]'); btn.disabled = true;
      try {
        const c = $d('[data-customer]').value;
        const res = check(await sb.rpc('create_invoice', { p: {
          sale_id: saleId, customer_id: c ? Number(c) : null,
          customer_nit: $d('[name=customer_nit]').value.trim().toUpperCase(),
          customer_name: $d('[name=customer_name]').value.trim(),
          customer_address: $d('[name=customer_address]').value.trim(),
          issue_date: $d('[name=issue_date]').value,
          notes: $d('[name=notes]').value.trim(),
          items: valid.map((l) => ({ product_id: l.product_id, description: l.description.trim(), quantity: Number(l.quantity), unit_price: Number(l.unit_price), discount: Number(l.discount || 0) }))
        } }));
        close();
        toast(`Factura ${invNo(res)} emitida.`);
        await load();
        await invoicePdf(res.id);
      } catch (e) { showError(e); btn.disabled = false; }
    });

    drawLines();
    if (saleNumber) await loadSale();
  }

  root.querySelector('[data-q]').addEventListener('input', debounce(draw, 150));
  ['[data-from]', '[data-to]', '[data-status]'].forEach((sel) => root.querySelector(sel).addEventListener('change', () => load().catch(showError)));
  bindExport(root, () => ({ title: 'Facturas', columns, rows: filtered() }));
  await load();
  const fromSale = params?.get('venta');
  if (fromSale && canIssue()) {
    history.replaceState(null, '', '#/facturas');
    await openNew(fromSale);
  }
}
