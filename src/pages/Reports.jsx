// Reportes y estadísticas: ventas por periodo, más vendidos, ganancias,
// compras, gastos, existencias y rentabilidad
import { useState } from 'react';
import { sb } from '../lib/supabase.js';
import { money, num, today, toISODate, round2 } from '../lib/format.js';
import { exportXLSX, exportPDFSections, toMatrix } from '../lib/export.js';
import { fetchAll, lookup, fetchPaged } from '../lib/data.js';
import { state } from '../lib/state.js';
import { useLoad } from '../lib/hooks.js';
import { EXPENSE_CATEGORIES } from './Expenses.jsx';
import { Table, Loading } from '../components/Table.jsx';
import { BarChart } from '../components/BarChart.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';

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

async function buildReport(from, to, group) {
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

  const sections = {
    resumen: { title: 'Resumen', columns: [{ key: 'k', label: 'Concepto' }, { key: 'v', label: 'Monto', num: true, render: (r) => money(r.v), export: (r) => r.v }],
      rows: [
        { k: 'Ventas (con impuestos)', v: revenue }, { k: 'Impuestos incluidos', v: tax }, { k: 'Devoluciones y reembolsos', v: refunds },
        { k: 'Ventas netas', v: netSales }, { k: 'Costo de lo vendido', v: cost }, { k: 'Ganancia bruta estimada', v: grossProfit },
        { k: 'Gastos del negocio', v: expTotal }, { k: 'Ganancia neta estimada', v: netProfit }, { k: 'Compras a proveedores', v: purchTotal },
        { k: 'Inventario a costo', v: invCost }, { k: 'Inventario a precio de venta', v: invPrice }
      ] },
    periodos: { title: 'Ventas por periodo', columns: [
      { key: 'label', label: 'Periodo' }, { key: 'count', label: 'Ventas', num: true },
      { key: 'total', label: 'Total', num: true, render: (r) => money(r.total), export: (r) => round2(r.total) },
      { key: 'profit', label: 'Ganancia estimada', num: true, render: (r) => money(r.profit), export: (r) => r.profit }], rows: periods },
    top: { title: 'Productos más vendidos', columns: [
      { key: 'name', label: 'Producto' }, { key: 'qty', label: 'Unidades', num: true, render: (r) => num(r.qty), export: (r) => r.qty },
      { key: 'total', label: 'Vendido', num: true, render: (r) => money(r.total), export: (r) => r.total },
      { key: 'cost', label: 'Costo', num: true, render: (r) => money(r.cost), export: (r) => r.cost },
      { key: 'profit', label: 'Ganancia', num: true, render: (r) => money(r.profit), export: (r) => r.profit }], rows: top },
    gastos: { title: 'Gastos por categoría', columns: [
      { key: 'category', label: 'Categoría' }, { key: 'amount', label: 'Monto', num: true, render: (r) => money(r.amount), export: (r) => r.amount }], rows: expRows },
    compras: { title: 'Compras', columns: [
      { key: 'id', label: 'Compra' }, { key: 'purchase_date', label: 'Fecha' },
      { key: 'extra_costs', label: 'Gastos asociados', num: true, render: (r) => money(r.extra_costs), export: (r) => Number(r.extra_costs) },
      { key: 'total', label: 'Total', num: true, render: (r) => money(r.total), export: (r) => Number(r.total) }], rows: purchases },
    existencias: { title: 'Existencias y rentabilidad', columns: [
      { key: 'name', label: 'Producto' }, { key: 'sku', label: 'SKU' }, { key: 'category', label: 'Categoría' },
      { key: 'stock', label: 'Existencia', num: true, render: (r) => num(r.stock), export: (r) => Number(r.stock) },
      { key: 'cost', label: 'Costo', num: true, render: (r) => money(r.cost), export: (r) => Number(r.cost) },
      { key: 'price', label: 'Precio', num: true, render: (r) => money(r.price), export: (r) => Number(r.price) },
      { key: 'margin', label: 'Margen %', num: true, render: (r) => `${num(r.margin, 1)}%`, export: (r) => r.margin },
      { key: 'stockCost', label: 'Valor a costo', num: true, render: (r) => money(r.stockCost), export: (r) => r.stockCost }], rows: stockRows }
  };
  return { from, to, sections, counts: { sales: sales.length, expenses: expenses.length, purchases: purchases.length, returns: returns.length },
    totals: { revenue, grossProfit, expTotal, netProfit, purchTotal, refunds, invCost, invPrice } };
}

function Kpi({ label, value, note, color }) {
  return <div className="card stat"><span className="label-caps">{label}</span><span className="stat-value" style={color ? { color } : undefined}>{value}</span>{note && <span className="stat-note">{note}</span>}</div>;
}

export default function Reports() {
  const start = new Date(); start.setDate(1);
  const [from, setFrom] = useState(toISODate(start));
  const [to, setTo] = useState(today());
  const [group, setGroup] = useState('dia');
  const { data: report } = useLoad(() => buildReport(from, to, group), [from, to, group]);

  function range(kind) {
    const now = new Date(); let f = new Date(now);
    if (kind === 'semana') f.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    if (kind === 'mes') f.setDate(1);
    if (kind === 'anio') f = new Date(now.getFullYear(), 0, 1);
    setFrom(toISODate(f)); setTo(toISODate(now));
    setGroup({ hoy: 'dia', semana: 'dia', mes: 'dia', anio: 'mes' }[kind]);
  }

  const Section = ({ id, title, children }) => {
    const s = report.sections[id];
    return (
      <div className="card" data-section={id}>
        <div className="card-head"><h3>{title}</h3>
          <ExportButtons getData={() => ({ title: `${s.title} ${report.from} a ${report.to}`, columns: s.columns, rows: s.rows, subtitle: `Del ${report.from} al ${report.to}` })} />
        </div>
        {children}
      </div>
    );
  };

  let out = <div className="loading">Calculando…</div>;
  if (report) {
    const { totals: t, counts: c, sections: sec } = report;
    const top = sec.top.rows;
    const maxTop = Math.max(...top.slice(0, 10).map((x) => x.qty), 1);
    out = (
      <>
        <div className="grid grid-4">
          <Kpi label="Ventas" value={money(t.revenue)} note={plural(c.sales, 'venta', 'ventas')} />
          <Kpi label="Ganancia bruta estimada" value={money(t.grossProfit)} note="Ventas netas menos costo" color={t.grossProfit < 0 ? 'var(--danger)' : ''} />
          <Kpi label="Gastos" value={money(t.expTotal)} note={plural(c.expenses, 'registro', 'registros')} />
          <Kpi label="Ganancia neta estimada" value={money(t.netProfit)} note="Después de gastos" color={t.netProfit < 0 ? 'var(--danger)' : 'var(--success)'} />
          <Kpi label="Compras" value={money(t.purchTotal)} note={plural(c.purchases, 'compra', 'compras')} />
          <Kpi label="Devoluciones" value={money(t.refunds)} note={plural(c.returns, 'registro', 'registros')} />
          <Kpi label="Inventario a costo" value={money(t.invCost)} />
          <Kpi label="Inventario a precio" value={money(t.invPrice)} />
        </div>
        <Section id="periodos" title="Ventas por periodo">
          <BarChart points={sec.periodos.rows.map((p) => ({ label: p.label, value: round2(p.total) }))} />
          <Table columns={sec.periodos.columns} rows={sec.periodos.rows} empty="Sin ventas en este periodo." rowKey={(r) => r.key} />
        </Section>
        <div className="grid grid-2">
          <Section id="top" title="Productos más vendidos">
            {top.length ? (
              <div className="bar-list">
                {top.slice(0, 10).map((x, i) => (
                  <div className="bar-row" key={i}><span className="name" title={x.name}>{x.name}</span><span className="bar"><i style={{ width: `${(x.qty / maxTop) * 100}%` }} /></span><span className="mono small">{num(x.qty)} u · {money(x.total)}</span></div>
                ))}
              </div>
            ) : <div className="empty">Sin ventas.</div>}
          </Section>
          <Section id="gastos" title="Gastos por categoría"><Table columns={sec.gastos.columns} rows={sec.gastos.rows} empty="Sin gastos en este periodo." rowKey={(r) => r.category} /></Section>
        </div>
        <Section id="resumen" title="Resumen de resultados"><Table columns={sec.resumen.columns} rows={sec.resumen.rows} rowKey={(r) => r.k} /></Section>
        <Section id="existencias" title="Existencias y rentabilidad por producto"><Table columns={sec.existencias.columns} rows={sec.existencias.rows} empty="No hay productos." /></Section>
      </>
    );
  }

  return (
    <>
      <div className="toolbar">
        <label className="field"><span>Desde</span><input type="date" data-from value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field"><span>Hasta</span><input type="date" data-to value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="field"><span>Agrupar por</span>
          <select data-group value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="dia">Día</option><option value="semana">Semana</option><option value="mes">Mes</option><option value="anio">Año</option>
          </select>
        </label>
        <div className="toolbar" style={{ alignSelf: 'end' }}>
          <button className="btn btn-sm" data-range="hoy" onClick={() => range('hoy')}>Hoy</button>
          <button className="btn btn-sm" data-range="semana" onClick={() => range('semana')}>Esta semana</button>
          <button className="btn btn-sm" data-range="mes" onClick={() => range('mes')}>Este mes</button>
          <button className="btn btn-sm" data-range="anio" onClick={() => range('anio')}>Este año</button>
        </div>
        <span className="spacer" />
        <div className="toolbar" style={{ alignSelf: 'end', flexWrap: 'nowrap' }}>
        <button className="btn" data-all-pdf disabled={!report}
          onClick={() => exportPDFSections(`Reporte ${report.from} a ${report.to}`, Object.values(report.sections), { subtitle: `Del ${report.from} al ${report.to}` })}>
          Descargar todo en PDF
        </button>
        <button className="btn btn-primary" data-all disabled={!report}
          onClick={() => exportXLSX(`Reporte ${report.from} a ${report.to}`, Object.values(report.sections).map((s) => ({ name: s.title, ...toMatrix(s.columns, s.rows) })))}>
          Descargar todo en Excel
        </button>
        </div>
      </div>
      <div data-out>{report ? out : <Loading />}</div>
    </>
  );
}
