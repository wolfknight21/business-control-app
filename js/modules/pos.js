// Punto de venta: agregar productos, descuentos, totales, cobro y comprobante
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { state, is } from '../state.js?v=mxrzm7hl';
import { esc, money, num, round2, toast, showError, debounce, modal } from '../ui.js?v=mxrzm7hl';
import { fetchAll, activePromotions } from '../data.js?v=mxrzm7hl';
import { showReceipt } from './receipt.js?v=mxrzm7hl';
import { refreshBadges } from '../app.js?v=mxrzm7hl';

// Calcula el mejor descuento de promoción para una línea
export function promoFor(product, qty, promos) {
  let best = { discount: 0, promo: null };
  for (const p of promos) {
    const applies = p.applies_to_all || (p.promotion_products || []).some((x) => x.product_id === product.id);
    if (!applies) continue;
    const price = Number(product.price);
    const minQ = Number(p.min_quantity || 1);
    const val = Number(p.value);
    let d = 0;
    if (p.type === 'porcentaje' && qty >= minQ) d = qty * price * val / 100;
    else if (p.type === 'monto' && qty >= minQ) d = Math.min(val, price) * qty;
    else if (p.type === 'precio_especial' && qty >= minQ && val < price) d = (price - val) * qty;
    else if (p.type === 'cantidad' && minQ > 0 && val < minQ) d = Math.floor(qty / minQ) * (minQ - val) * price; // lleva N, paga M
    d = round2(d);
    if (d > best.discount) best = { discount: d, promo: p };
  }
  return best;
}

export function computeTotals(lines, extraDiscount, settings) {
  const subtotal = round2(lines.reduce((s, l) => s + l.qty * l.price, 0));
  const promoDiscount = round2(lines.reduce((s, l) => s + l.discount, 0));
  const discount = round2(Math.min(subtotal, promoDiscount + extraDiscount));
  const base = round2(subtotal - discount);
  const rate = Number(settings.tax_rate || 0) / 100;
  let tax, total;
  if (settings.prices_include_tax) { total = base; tax = round2(base - base / (1 + rate)); }
  else { tax = round2(base * rate); total = round2(base + tax); }
  return { subtotal, promoDiscount, discount, tax, total };
}

export async function render(root) {
  const [products, cats, promos, customers, session] = await Promise.all([
    check(await sb.from('products').select('*').eq('active', true).order('name')),
    fetchAll('categories'),
    activePromotions(),
    check(await sb.from('customers').select('id, name, nit').order('name')),
    sb.from('cash_sessions').select('id').eq('status', 'abierta').limit(1).maybeSingle().then((r) => r.data)
  ]);

  const cart = []; // { product, qty, price, discount, promo }
  let extra = { type: 'monto', value: 0 };
  let customer = { id: null, name: 'Consumidor final', nit: 'CF' };
  let category = '';

  root.innerHTML = `
    ${session ? '' : '<div class="alert alert-warning">No hay una caja abierta. Puedes vender, pero el efectivo no se sumará a ninguna caja. ' + (is('vendedor') ? 'Pide a un cajero que la abra.' : 'Ábrela en <a href="#/caja">Caja</a>.') + '</div>'}
    <div class="pos">
      <div class="grid" style="gap:12px">
        <div class="toolbar">
          <input type="search" class="grow" data-q placeholder="Buscar por nombre, SKU o escanear código de barras" autofocus>
        </div>
        <div class="toolbar" data-cats>
          <button class="btn btn-sm btn-primary" data-cat="">Todo</button>
          ${cats.map((c) => `<button class="btn btn-sm" data-cat="${c.id}">${esc(c.name)}</button>`).join('')}
        </div>
        <div class="product-grid" data-grid></div>
      </div>
      <aside class="card ticket">
        <div class="card-head" style="margin:0"><h3>Venta</h3><button class="btn btn-sm btn-ghost" data-clear>Vaciar</button></div>
        <div class="toolbar">
          <div class="grow small"><span class="label-caps">Cliente</span><div data-cust-name><strong>${esc(customer.name)}</strong> · NIT ${esc(customer.nit)}</div></div>
          <button class="btn btn-sm" data-cust>Cambiar</button>
        </div>
        <div class="ticket-lines" data-lines></div>
        <div class="toolbar">
          <span class="label-caps">Descuento extra</span>
          <select data-extype style="width:auto"><option value="monto">${esc(state.settings.currency_symbol)}</option><option value="porcentaje">%</option></select>
          <input type="number" min="0" step="0.01" value="0" data-exval style="width:90px">
        </div>
        <div class="totals" data-totals></div>
        <div class="form-grid">
          <label class="field"><span>Forma de pago</span>
            <select data-pay><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option><option value="mixto">Mixto</option></select>
          </label>
          <label class="field"><span>Recibido</span><input type="number" min="0" step="0.01" data-paid></label>
        </div>
        <div class="totals"><div><span>Cambio</span><strong data-change>${money(0)}</strong></div></div>
        <button class="btn btn-primary btn-lg btn-block" data-charge>Cobrar</button>
      </aside>
    </div>`;

  const q = root.querySelector('[data-q]');
  const grid = root.querySelector('[data-grid]');
  const linesEl = root.querySelector('[data-lines]');
  const totalsEl = root.querySelector('[data-totals]');
  const paidEl = root.querySelector('[data-paid]');

  function drawGrid() {
    const term = q.value.trim().toLowerCase();
    const list = products.filter((p) => (!category || String(p.category_id) === category)
      && (!term || [p.name, p.sku, p.barcode].some((v) => String(v || '').toLowerCase().includes(term)))).slice(0, 120);
    grid.innerHTML = list.length ? list.map((p) => `
      <button class="product-tile" data-id="${p.id}" ${Number(p.stock) <= 0 ? 'disabled' : ''}>
        ${p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy">` : `<div class="ph">${esc((p.sku || p.name).slice(0, 8))}</div>`}
        <span class="name">${esc(p.name)}</span>
        <span class="price">${money(p.price)}</span>
        <span class="small muted">${Number(p.stock) <= 0 ? 'Agotado' : `Quedan ${num(p.stock)}`}</span>
      </button>`).join('') : '<div class="empty">No se encontraron productos.</div>';
  }

  function recalcLine(l) {
    const { discount, promo } = promoFor(l.product, l.qty, promos);
    l.discount = discount;
    l.promo = promo;
  }

  function add(p, qty = 1) {
    const line = cart.find((l) => l.product.id === p.id);
    const current = line ? line.qty : 0;
    if (current + qty > Number(p.stock)) { toast(`Solo hay ${num(p.stock)} de ${p.name}.`, 'error'); return; }
    if (line) line.qty += qty;
    else cart.push({ product: p, qty, price: Number(p.price), discount: 0, promo: null });
    recalcLine(line || cart[cart.length - 1]);
    drawCart();
  }

  function extraAmount(subtotalAfterPromo) {
    const v = Number(extra.value || 0);
    return round2(extra.type === 'porcentaje' ? subtotalAfterPromo * v / 100 : v);
  }

  function totals() {
    const sub = cart.reduce((s, l) => s + l.qty * l.price - l.discount, 0);
    return computeTotals(cart, extraAmount(sub), state.settings);
  }

  function drawCart() {
    linesEl.innerHTML = cart.length ? cart.map((l, i) => `
      <div class="ticket-line" data-i="${i}">
        <div><strong class="small">${esc(l.product.name)}</strong>
          <div class="small muted">${money(l.price)} c/u${l.promo ? ` · ${esc(l.promo.name)} (-${money(l.discount)})` : ''}</div></div>
        <div class="right mono small">${money(l.qty * l.price - l.discount)}</div>
        <div class="qty">
          <button class="btn btn-sm" data-dec>−</button>
          <input type="number" min="0" step="1" value="${l.qty}" data-qty>
          <button class="btn btn-sm" data-inc>+</button>
        </div>
        <div class="right"><button class="btn btn-sm btn-ghost" data-del>Quitar</button></div>
      </div>`).join('') : '<div class="empty">Agrega productos tocándolos o escaneando su código.</div>';

    linesEl.querySelectorAll('.ticket-line').forEach((row) => {
      const l = cart[Number(row.dataset.i)];
      const setQty = (n) => {
        if (n <= 0) { cart.splice(cart.indexOf(l), 1); drawCart(); return; }
        if (n > Number(l.product.stock)) { toast(`Solo hay ${num(l.product.stock)} de ${l.product.name}.`, 'error'); n = Number(l.product.stock); }
        l.qty = n; recalcLine(l); drawCart();
      };
      row.querySelector('[data-dec]').addEventListener('click', () => setQty(l.qty - 1));
      row.querySelector('[data-inc]').addEventListener('click', () => setQty(l.qty + 1));
      row.querySelector('[data-qty]').addEventListener('change', (e) => setQty(Number(e.target.value)));
      row.querySelector('[data-del]').addEventListener('click', () => setQty(0));
    });

    const t = totals();
    totalsEl.innerHTML = `
      <div><span>Subtotal</span><span class="mono">${money(t.subtotal)}</span></div>
      ${t.discount ? `<div><span>Descuentos</span><span class="mono">-${money(t.discount)}</span></div>` : ''}
      <div><span>${esc(state.settings.tax_name)} ${state.settings.prices_include_tax ? 'incluido' : ''} (${num(state.settings.tax_rate)}%)</span><span class="mono">${money(t.tax)}</span></div>
      <div class="grand"><span>Total</span><span>${money(t.total)}</span></div>`;
    updateChange();
  }

  function updateChange() {
    const t = totals();
    const paid = Number(paidEl.value || 0);
    root.querySelector('[data-change]').textContent = money(Math.max(0, paid - t.total));
  }

  // Búsqueda y lector de códigos de barras (el lector escribe el código y presiona Enter)
  q.addEventListener('input', debounce(drawGrid, 120));
  q.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = q.value.trim();
    if (!code) return;
    const exact = products.find((p) => p.barcode === code || (p.sku && p.sku.toLowerCase() === code.toLowerCase()));
    const matches = products.filter((p) => p.name.toLowerCase().includes(code.toLowerCase()));
    const pick = exact || (matches.length === 1 ? matches[0] : null);
    if (pick) { add(pick); q.value = ''; drawGrid(); }
    else toast('No se encontró un producto con ese código.', 'error');
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) add(products.find((p) => p.id === Number(b.dataset.id)));
  });
  root.querySelector('[data-cats]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    category = b.dataset.cat;
    root.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('btn-primary', x === b));
    drawGrid();
  });
  root.querySelector('[data-clear]').addEventListener('click', () => { cart.length = 0; drawCart(); });
  root.querySelector('[data-extype]').addEventListener('change', (e) => { extra.type = e.target.value; drawCart(); });
  root.querySelector('[data-exval]').addEventListener('input', (e) => { extra.value = Number(e.target.value || 0); drawCart(); });
  paidEl.addEventListener('input', updateChange);

  // Cliente
  root.querySelector('[data-cust]').addEventListener('click', () => {
    const { dialog, close } = modal({
      title: 'Cliente de la venta',
      body: `
        <input type="search" placeholder="Buscar por nombre o NIT" data-cs>
        <div data-cl style="display:grid;gap:4px;max-height:300px;overflow:auto"></div>
        <hr style="border:0;border-top:1px solid var(--line);width:100%">
        <div class="label-caps">O escribe los datos sin guardar</div>
        <div class="form-grid">
          <label class="field"><span>Nombre</span><input data-nn value="Consumidor final"></label>
          <label class="field"><span>NIT</span><input data-nt value="CF"></label>
        </div>`,
      footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-use>Usar estos datos</button>'
    });
    const cl = dialog.querySelector('[data-cl]');
    const drawC = () => {
      const t = dialog.querySelector('[data-cs]').value.toLowerCase();
      cl.innerHTML = customers.filter((c) => !t || c.name.toLowerCase().includes(t) || String(c.nit).toLowerCase().includes(t)).slice(0, 50)
        .map((c) => `<button class="btn" style="justify-content:space-between" data-c="${c.id}"><span>${esc(c.name)}</span><span class="mono small">${esc(c.nit)}</span></button>`).join('') || '<div class="muted small">Sin resultados</div>';
    };
    drawC();
    dialog.querySelector('[data-cs]').addEventListener('input', drawC);
    cl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      const c = customers.find((x) => x.id === Number(b.dataset.c));
      setCustomer({ id: c.id, name: c.name, nit: c.nit || 'CF' });
      close();
    });
    dialog.querySelector('[data-use]').addEventListener('click', () => {
      setCustomer({ id: null, name: dialog.querySelector('[data-nn]').value || 'Consumidor final', nit: dialog.querySelector('[data-nt]').value || 'CF' });
      close();
    });
  });
  function setCustomer(c) {
    customer = c;
    root.querySelector('[data-cust-name]').innerHTML = `<strong>${esc(c.name)}</strong> · NIT ${esc(c.nit)}`;
  }

  // Cobrar
  root.querySelector('[data-charge]').addEventListener('click', async (e) => {
    if (!cart.length) { toast('Agrega al menos un producto.', 'error'); return; }
    const t = totals();
    const method = root.querySelector('[data-pay]').value;
    const paid = paidEl.value === '' ? t.total : Number(paidEl.value);
    if (method === 'efectivo' && paid < t.total) { toast('El monto recibido es menor al total.', 'error'); paidEl.focus(); return; }
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      // El descuento extra se reparte entre las líneas en proporción a su importe
      const sub = cart.reduce((s, l) => s + l.qty * l.price - l.discount, 0);
      const extraAmt = t.discount - t.promoDiscount;
      let assigned = 0;
      const items = cart.map((l, i) => {
        const lineNet = l.qty * l.price - l.discount;
        let share = sub > 0 ? round2(extraAmt * lineNet / sub) : 0;
        if (i === cart.length - 1) share = round2(extraAmt - assigned);
        assigned += share;
        return { product_id: l.product.id, quantity: l.qty, unit_price: l.price, discount: round2(l.discount + share), promotion_id: l.promo?.id ?? null };
      });
      const res = check(await sb.rpc('create_sale', { p_sale: {
        customer_id: customer.id, customer_name: customer.name, customer_nit: customer.nit,
        payment_method: method, amount_paid: paid,
        subtotal: t.subtotal, discount: t.discount, tax: t.tax, total: t.total, items
      } }));
      toast(`Venta #${res.number} registrada.`);
      // Actualiza existencias locales
      for (const l of cart) l.product.stock = Number(l.product.stock) - l.qty;
      cart.length = 0;
      paidEl.value = '';
      extra.value = 0;
      root.querySelector('[data-exval]').value = 0;
      setCustomer({ id: null, name: 'Consumidor final', nit: 'CF' });
      drawCart();
      drawGrid();
      refreshBadges();
      await showReceipt(res.id);
    } catch (err) { showError(err); }
    finally { btn.disabled = false; }
  });

  drawGrid();
  drawCart();
  q.focus();
}
