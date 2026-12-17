// Inicio: resumen del día, alertas y accesos rápidos
import { Link } from 'react-router-dom';
import { sb, check } from '../lib/supabase.js';
import { useAppState, is } from '../lib/state.js';
import { money, num, fmtDate, toISODate } from '../lib/format.js';
import { useLoad } from '../lib/hooks.js';
import { BarChart } from '../components/BarChart.jsx';
import { Table, Loading } from '../components/Table.jsx';
import { expiryDays } from './Products.jsx';

async function loadDashboard() {
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekAgo = new Date(dayStart); weekAgo.setDate(weekAgo.getDate() - 13);
  const [sales, products, cash, recent] = await Promise.all([
    sb.from('sales').select('total, tax, cost_total, created_at').eq('status', 'completada').gte('created_at', weekAgo.toISOString()).then(check),
    sb.from('products').select('id, name, stock, min_stock, unit, expires_at, active').eq('active', true).then(check),
    sb.from('cash_sessions').select('id, opened_at, opening_amount').eq('status', 'abierta').limit(1).maybeSingle().then((r) => r.data),
    sb.from('sales').select('number, created_at, customer_name, total, status').order('created_at', { ascending: false }).limit(8).then(check)
  ]);
  let pending = 0;
  if (is('admin')) {
    const { count } = await sb.from('approval_requests').select('id', { count: 'exact', head: true }).eq('status', 'pendiente');
    pending = count || 0;
  }
  const todaySales = sales.filter((s) => new Date(s.created_at) >= dayStart);
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(dayStart); d.setDate(d.getDate() - i);
    const key = toISODate(d);
    days.push({ label: d.toLocaleDateString('es-GT', { day: '2-digit', month: 'short' }), value: sales.filter((s) => toISODate(new Date(s.created_at)) === key).reduce((a, s) => a + Number(s.total), 0) });
  }
  const low = products.filter((p) => Number(p.stock) <= Number(p.min_stock)).sort((a, b) => a.stock - b.stock);
  return {
    todayCount: todaySales.length,
    todayTotal: todaySales.reduce((a, s) => a + Number(s.total), 0),
    todayProfit: todaySales.reduce((a, s) => a + Number(s.total) - Number(s.tax) - Number(s.cost_total), 0),
    low, out: low.filter((p) => Number(p.stock) <= 0), expiring: products.filter((p) => expiryDays(p) !== null),
    cash, recent, days, pending
  };
}

const s_ = (n, one = '', many = 's') => (n === 1 ? one : many);

export default function Dashboard() {
  const { profile } = useAppState();
  const { data: d } = useLoad(loadDashboard, []);
  if (!d) return <Loading />;
  const now = new Date();
  const hello = now.getHours() < 12 ? 'Buenos días' : now.getHours() < 19 ? 'Buenas tardes' : 'Buenas noches';
  const staff = is('admin', 'supervisor', 'cajero');
  return (
    <>
      <div className="toolbar">
        <div className="grow"><h3>{hello}, {(profile.full_name || '').split(' ')[0]}</h3>
          <p className="muted small">{now.toLocaleDateString('es-GT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        <Link className="btn btn-primary btn-lg" to="/vender">Nueva venta</Link>
      </div>
      {d.pending > 0 && <div className="alert alert-warning">Tienes {d.pending} solicitud{s_(d.pending, '', 'es')} de autorización pendiente{s_(d.pending)}. <Link to="/autorizaciones">Revisar</Link></div>}
      {d.out.length > 0 && <div className="alert alert-danger">{d.out.length} producto{d.out.length === 1 ? ' está agotado' : 's están agotados'}. <Link to="/productos?filtro=bajo">Ver productos</Link></div>}
      {!d.cash && staff && <div className="alert">La caja está cerrada. <Link to="/caja">Abrir caja</Link></div>}
      <div className="grid grid-4">
        <div className="card stat"><span className="label-caps">Vendido hoy</span><span className="stat-value">{money(d.todayTotal)}</span><span className="stat-note">{d.todayCount} venta{s_(d.todayCount)}</span></div>
        <div className="card stat"><span className="label-caps">Ganancia estimada hoy</span><span className="stat-value">{money(d.todayProfit)}</span><span className="stat-note">Sin impuestos ni gastos</span></div>
        <div className="card stat"><span className="label-caps">Stock bajo</span><span className="stat-value" style={{ color: d.low.length ? 'var(--warning)' : 'inherit' }}>{d.low.length}</span><span className="stat-note">{d.out.length} agotado{s_(d.out.length)}</span></div>
        <div className="card stat"><span className="label-caps">Caja</span><span className="stat-value">{d.cash ? 'Abierta' : 'Cerrada'}</span><span className="stat-note">{d.cash ? 'Desde ' + fmtDate(d.cash.opened_at, true) : '—'}</span></div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Ventas de los últimos 14 días</h3>{staff && <Link className="btn btn-sm" to="/reportes">Ver reportes</Link>}</div>
        <BarChart points={d.days} />
      </div>
      <div className="grid grid-2">
        <div className="card">
          <div className="card-head"><h3>Alertas de inventario</h3><Link className="btn btn-sm" to="/productos?filtro=bajo">Ver todo</Link></div>
          <Table rows={d.low.slice(0, 8)} empty="Todo el inventario está por encima del mínimo." columns={[
            { key: 'name', label: 'Producto' },
            { key: 'stock', label: 'Existencia', num: true, render: (p) => <><span style={{ color: Number(p.stock) <= 0 ? 'var(--danger)' : 'var(--warning)' }}>{num(p.stock)}</span> / {num(p.min_stock)}</> }
          ]} />
          {d.expiring.length > 0 && <p className="small" style={{ marginTop: 8 }}>{d.expiring.length} producto{s_(d.expiring.length)} vencido{s_(d.expiring.length)} o por vencer en 30 días.</p>}
        </div>
        <div className="card">
          <div className="card-head"><h3>Últimas ventas</h3><Link className="btn btn-sm" to="/ventas">Ver todas</Link></div>
          <Table rows={d.recent} rowKey={(r) => r.number} empty="Todavía no hay ventas." columns={[
            { key: 'number', label: 'No.', render: (r) => `#${r.number}` },
            { key: 'created_at', label: 'Hora', render: (r) => fmtDate(r.created_at, true) },
            { key: 'customer_name', label: 'Cliente' },
            { key: 'total', label: 'Total', num: true, render: (r) => (r.status === 'anulada' ? <s>{money(r.total)}</s> : money(r.total)) }
          ]} />
        </div>
      </div>
    </>
  );
}
