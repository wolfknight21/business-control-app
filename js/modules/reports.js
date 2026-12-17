// Reportes y estadísticas: ventas por periodo, más vendidos, ganancias,
// compras, gastos, existencias y rentabilidad
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { esc, money, num, tableHtml, showError, today, toISODate, round2 } from '../ui.js?v=mxrzm7hl';
import { exportButtons, exportXLSX, exportPDF, exportCSV, toMatrix } from '../export.js?v=mxrzm7hl';
import { fetchAll, lookup, fetchPaged } from '../data.js?v=mxrzm7hl';
import { EXPENSE_CATEGORIES } from './expenses.js?v=mxrzm7hl';
import { state } from '../state.js?v=mxrzm7hl';

const catLabel = Object.fromEntries(EXPENSE_CATEGORIES);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Agrupa una fecha según el periodo elegido
function bucketKey(date, group) {
  const d = new Date(date);
  if (group === 'dia') return toISODate(d);
  if (group === 'semana') {
    const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day);
    return toISODate(x);
  }
  if (group === 'mes') return toISODate(d).slice(0, 7);
  return String(d.getFullYear());
}
function bucketLabel(key, group) {
  if (group === 'dia') return new Date(key + 'T00:00:00').toLocaleDateString('es-GT', { day: '2-digit', month: 'short' });
  if (group === 'semana') return 'Sem. ' + new Date(key + 'T00:00:00').toLocaleDateString('es-GT', { day: '2-digit', month: 'short' });
  if (group === 'mes') return new Date(key + '-01T00:00:00').toLocaleDateString('es-GT', { month: 'short', year: '2-digit' });
  return key;
}

// Gráfica de barras en SVG
export function barChart(points, { height = 240, fmt = money } = {}) {
  if (!points.length) return '<div class="empty">Sin datos en este periodo.</div>';
  const W = 800, H = height, pad = { l: 64, r: 8, t: 12, b: 28 };
  const max = Math.max(...points.map((p) => p.value), 1);
  const bw = (W - pad.l - pad.r) / points.length;
  const ticks = 4;
  const step = Math.max(1, Math.ceil(points.length / 14));
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Gráfica">
    ${Array.from({ length: ticks + 1 }, (_, i) => {
      const y = pad.t + (H - pad.t - pad.b) * (1 - i / ticks);
      return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="#E6E3DA" stroke-width="1"/>
        <text x="${pad.l - 6}" y="${y + 3}" text-anchor="end">${esc(fmt(max * i / ticks).replace(/\.00$/, ''))}</text>`;
    }).join('')}
    ${points.map((p, i) => {
      const h = (H - pad.t - pad.b) * (p.value / max);
      const w = Math.min(bw * 0.7, 56);
      const cx = pad.l + i * bw + bw / 2;
      return `<rect x="${cx - w / 2}" y="${H - pad.b - h}" width="${w}" height="${h}" fill="#141413" rx="2"><title>${esc(p.label)}: ${esc(fmt(p.value))}</title></rect>
        ${i % step === 0 ? `<text x="${cx}" y="${H - 10}" text-anchor="middle">${esc(p.label)}</text>` : ''}`;
    }).join('')}
  </svg>`;
}

export async function render(root) {
  const start = new Date(); start.setDate(1);
  root.innerHTML = `
    <div class="toolbar">
      <label class="field"><span>Desde</span><input type="date" data-from value="${toISODate(start)}"></label>
      <label class="field"><span>Hasta</span><input type="date" data-to value="${today()}"></label>
      <label class="field"><span>Agrupar por</span>
        <select data-group><option value="dia">Día</option><option value="semana">Semana</option><option value="mes">Mes</option><option value="anio">Año</option></select></label>
      <div class="toolbar" style="align-self:end">
        <button class="btn btn-sm" data-range="hoy">Hoy</button>
        <button class="btn btn-sm" data-range="semana">Esta semana</button>
        <button class="btn btn-sm" data-range="mes">Este mes</button>
        <button class="btn btn-sm" data-range="anio">Este año</button>
      </div>
      <span class="spacer"></span>
      <button class="btn btn-primary" data-all style="align-self:end">Descargar todo en Excel</button>
    </div>
    <div data-out><div class="loading">Calculando…</div></div>`;

  const $ = (s) => root.querySelector(s);
  let report = null;

  root.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    const now = new Date(); let from = new Date(now);
    if (b.dataset.range === 'semana') from.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    if (b.dataset.range === 'mes') from.setDate(1);
    if (b.dataset.range === 'anio') from = new Date(now.getFullYear(), 0, 1);
    $('[data-from]').value = toISODate(from);
    $('[data-to]').value = toISODate(now);
    $('[data-group]').value = { hoy: 'dia', semana: 'dia', mes: 'dia', anio: 'mes' }[b.dataset.range];
    load().catch(showError);
  }));
  ['[data-from]', '[data-to]', '[data-group]'].forEach((s) => $(s).addEventListener('change', () => load().catch(showError)));
  $('[data-all]').addEventListener('click', () => {
    if (!report) return;
    exportXLSX(`Reporte ${report.from} a ${report.to}`, report.sections.map((s) => ({ name: s.title, ...toMatrix(s.columns, s.rows) })));
  });

  async function load() {
    if (!root.isConnected) return;
    const from = $('[data-from]').value, to = $('[data-to]').value, group = $('[data-group]').value;
    const fromTs = new Date(from + 'T00:00:00').toISOString(), toTs = new Date(to + 'T23:59:59').toISOString();
    const [sales, purchases, expenses, returns, products, cats] = await Promise.all([
      fetchPaged(() => sb.from('sales').select('id, created_at, total, tax, cost_total, discount, status, sale_items(product_id, product_name, quantity, total, unit_cost, returned_quantity)').gte('created_at', fromTs).lte('created_at', toTs).eq('status', 'completada').order('id')),
      fetchPaged(() => sb.from('purchases').select('id, purchase_date, total, extra_costs').gte('purchase_date', from).lte('purchase_date', to).order('id')),
      fetchPaged(() => sb.from('expenses').select('category, amount, expense_date').gte('expense_date', from).lte('expense_date', to).order('id')),
      fetchPaged(() => sb.from('returns').select('refund_amount, created_at, type').gte('created_at', fromTs).lte('created_at', toTs).order('id')),
      fetchPaged(() => sb.from('products').select('id, name, sku, category_id, price, cost, stock, min_stock, active').order('name')),
      fetchAll('categories')
    ]);
    const catName = lookup(cats);

    // Totales
    const revenue = round2(sales.reduce((s, x) => s + Number(x.total), 0));
    const tax = round2(sales.reduce((s, x) => s + Number(x.tax), 0));
    const cost = round2(sales.reduce((s, x) => s + Number(x.cost_total), 0));
    const refunds = round2(returns.reduce((s, x) => s + Number(x.refund_amount), 0));
    const netSales = round2(revenue - tax - refunds);
    const grossProfit = round2(netSales - cost);
    const purchTotal = round2(purchases.reduce((s, x) => s + Number(x.total), 0));
    const expTotal = round2(expenses.reduce((s, x) => s + Number(x.amount), 0));
    const netProfit = round2(grossProfit - expTotal);

    // Ventas por periodo
    const buckets = {};
    for (const s of sales) {
      const k = bucketKey(s.created_at, group);
      buckets[k] ??= { key: k, count: 0, total: 0, cost: 0, tax: 0 };
      buckets[k].count += 1; buckets[k].total += Number(s.total); buckets[k].cost += Number(s.cost_total); buckets[k].tax += Number(s.tax);
    }
    const periods = Object.values(buckets).sort((a, b) => a.key.localeCompare(b.key))
      .map((b) => ({ ...b, label: bucketLabel(b.key, group), profit: round2(b.total - b.tax - b.cost) }));

    // Productos más vendidos
    const byProduct = {};
    for (const s of sales) for (const i of s.sale_items) {
      const k = i.product_id || i.product_name;
      byProduct[k] ??= { name: i.product_name, qty: 0, total: 0, cost: 0 };
      const q = Number(i.quantity) - Number(i.returned_quantity || 0);
      byProduct[k].qty += q;
      byProduct[k].total += Number(i.total) * (q / Number(i.quantity));
      byProduct[k].cost += q * Number(i.unit_cost);
    }
    // La ganancia por producto se calcula sobre la venta sin impuestos
    const rate = state.settings.prices_include_tax ? 1 / (1 + Number(state.settings.tax_rate || 0) / 100) : 1;
    const top = Object.values(byProduct).map((p) => ({ ...p, total: round2(p.total), cost: round2(p.cost), profit: round2(p.total * rate - p.cost) })).sort((a, b) => b.qty - a.qty);

    // Gastos por categoría
    const expByCat = {};
    for (const e of expenses) expByCat[e.category] = (expByCat[e.category] || 0) + Number(e.amount);
    const expRows = Object.entries(expByCat).map(([k, v]) => ({ category: catLabel[k] || k, amount: round2(v) })).sort((a, b) => b.amount - a.amount);

    // Existencias y rentabilidad
    const stockRows = products.filter((p) => p.active).map((p) => ({
      ...p, category: catName[p.category_id] || '',
      stockCost: round2(Number(p.stock) * Number(p.cost)), stockPrice: round2(Number(p.stock) * Number(p.price)),
      margin: Number(p.price) > 0 ? round2((1 - Number(p.cost) / Number(p.price)) * 100) : 0
    }));
    const invCost = round2(stockRows.reduce((s, p) => s + p.stockCost, 0));
    const invPrice = round2(stockRows.reduce((s, p) => s + p.stockPrice, 0));

    const sections = [
      { id: 'resumen', title: 'Resumen', columns: [{ key: 'k', label: 'Concepto' }, { key: 'v', label: 'Monto', num: true, render: (r) => money(r.v), export: (r) => r.v }],
        rows: [
          { k: 'Ventas (con impuestos)', v: revenue }, { k: 'Impuestos incluidos', v: tax }, { k: 'Devoluciones y reembolsos', v: refunds },
          { k: 'Ventas netas', v: netSales }, { k: 'Costo de lo vendido', v: cost }, { k: 'Ganancia bruta estimada', v: grossProfit },
          { k: 'Gastos del negocio', v: expTotal }, { k: 'Ganancia neta estimada', v: netProfit }, { k: 'Compras a proveedores', v: purchTotal },
          { k: 'Inventario a costo', v: invCost }, { k: 'Inventario a precio de venta', v: invPrice }
        ] },
      { id: 'periodos', title: 'Ventas por periodo', columns: [
        { key: 'label', label: 'Periodo' }, { key: 'count', label: 'Ventas', num: true },
        { key: 'total', label: 'Total', num: true, render: (r) => money(r.total), export: (r) => round2(r.total) },
        { key: 'profit', label: 'Ganancia estimada', num: true, render: (r) => money(r.profit), export: (r) => r.profit }], rows: periods },
      { id: 'top', title: 'Productos más vendidos', columns: [
        { key: 'name', label: 'Producto' }, { key: 'qty', label: 'Unidades', num: true, render: (r) => num(r.qty), export: (r) => r.qty },
        { key: 'total', label: 'Vendido', num: true, render: (r) => money(r.total), export: (r) => r.total },
        { key: 'cost', label: 'Costo', num: true, render: (r) => money(r.cost), export: (r) => r.cost },
        { key: 'profit', label: 'Ganancia', num: true, render: (r) => money(r.profit), export: (r) => r.profit }], rows: top },
      { id: 'gastos', title: 'Gastos por categoría', columns: [
        { key: 'category', label: 'Categoría' }, { key: 'amount', label: 'Monto', num: true, render: (r) => money(r.amount), export: (r) => r.amount }], rows: expRows },
      { id: 'compras', title: 'Compras', columns: [
        { key: 'id', label: 'Compra' }, { key: 'purchase_date', label: 'Fecha' },
        { key: 'extra_costs', label: 'Gastos asociados', num: true, render: (r) => money(r.extra_costs), export: (r) => Number(r.extra_costs) },
        { key: 'total', label: 'Total', num: true, render: (r) => money(r.total), export: (r) => Number(r.total) }], rows: purchases },
      { id: 'existencias', title: 'Existencias y rentabilidad', columns: [
        { key: 'name', label: 'Producto' }, { key: 'sku', label: 'SKU' }, { key: 'category', label: 'Categoría' },
        { key: 'stock', label: 'Existencia', num: true, render: (r) => num(r.stock), export: (r) => Number(r.stock) },
        { key: 'cost', label: 'Costo', num: true, render: (r) => money(r.cost), export: (r) => Number(r.cost) },
        { key: 'price', label: 'Precio', num: true, render: (r) => money(r.price), export: (r) => Number(r.price) },
        { key: 'margin', label: 'Margen %', num: true, render: (r) => `${num(r.margin, 1)}%`, export: (r) => r.margin },
        { key: 'stockCost', label: 'Valor a costo', num: true, render: (r) => money(r.stockCost), export: (r) => r.stockCost }], rows: stockRows }
    ];
    report = { from, to, sections };

    const maxTop = Math.max(...top.slice(0, 10).map((t) => t.qty), 1);
    const kpi = (label, value, note = '', color = '') => `<div class="card stat"><span class="label-caps">${label}</span><span class="stat-value" ${color ? `style="color:${color}"` : ''}>${value}</span>${note ? `<span class="stat-note">${note}</span>` : ''}</div>`;
    const section = (id, title, inner) => `<div class="card" data-section="${id}"><div class="card-head"><h3>${title}</h3>${exportButtons()}</div>${inner}</div>`;
    const sec = Object.fromEntries(sections.map((s) => [s.id, s]));

    $('[data-out]').innerHTML = `
      <div class="grid grid-4">
        ${kpi('Ventas', money(revenue), plural(sales.length, 'venta', 'ventas'))}
        ${kpi('Ganancia bruta estimada', money(grossProfit), 'Ventas netas menos costo', grossProfit < 0 ? 'var(--danger)' : '')}
        ${kpi('Gastos', money(expTotal), plural(expenses.length, 'registro', 'registros'))}
        ${kpi('Ganancia neta estimada', money(netProfit), 'Después de gastos', netProfit < 0 ? 'var(--danger)' : 'var(--success)')}
        ${kpi('Compras', money(purchTotal), plural(purchases.length, 'compra', 'compras'))}
        ${kpi('Devoluciones', money(refunds), plural(returns.length, 'registro', 'registros'))}
        ${kpi('Inventario a costo', money(invCost))}
        ${kpi('Inventario a precio', money(invPrice))}
      </div>
      ${section('periodos', 'Ventas por periodo', barChart(periods.map((p) => ({ label: p.label, value: round2(p.total) }))) + tableHtml(sec.periodos.columns, periods, { empty: 'Sin ventas en este periodo.' }))}
      <div class="grid grid-2">
        ${section('top', 'Productos más vendidos', top.length ? `<div class="bar-list">${top.slice(0, 10).map((t) => `
          <div class="bar-row"><span class="name" title="${esc(t.name)}">${esc(t.name)}</span><span class="bar"><i style="width:${(t.qty / maxTop) * 100}%"></i></span><span class="mono small">${num(t.qty)} u · ${money(t.total)}</span></div>`).join('')}</div>` : '<div class="empty">Sin ventas.</div>')}
        ${section('gastos', 'Gastos por categoría', tableHtml(sec.gastos.columns, expRows, { empty: 'Sin gastos en este periodo.' }))}
      </div>
      ${section('resumen', 'Resumen de resultados', tableHtml(sec.resumen.columns, sec.resumen.rows))}
      ${section('existencias', 'Existencias y rentabilidad por producto', tableHtml(sec.existencias.columns, stockRows, { empty: 'No hay productos.' }))}`;

    root.querySelectorAll('[data-section]').forEach((card) => {
      const s = sec[card.dataset.section];
      card.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => {
        const { headers, rows } = toMatrix(s.columns, s.rows);
        const title = `${s.title} ${from} a ${to}`;
        if (b.dataset.export === 'csv') exportCSV(title, headers, rows);
        else if (b.dataset.export === 'xlsx') exportXLSX(title, [{ name: s.title, headers, rows }]);
        else exportPDF(s.title, headers, rows, { subtitle: `Del ${from} al ${to}` });
      }));
    });
  }
  await load();
}
