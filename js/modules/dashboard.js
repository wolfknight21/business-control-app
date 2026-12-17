// Inicio: resumen del día, alertas y accesos rápidos
import { sb, check } from '../supabase.js?v=mxrzcp1l';
import { state, is } from '../state.js?v=mxrzcp1l';
import { esc, money, num, fmtDate, tableHtml, toISODate } from '../ui.js?v=mxrzcp1l';
import { barChart } from './reports.js?v=mxrzcp1l';
import { expiryTag } from './products.js?v=mxrzcp1l';

export async function render(root) {
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekAgo = new Date(dayStart); weekAgo.setDate(weekAgo.getDate() - 13);

  const [sales, products, cash, recent] = await Promise.all([
    check(await sb.from('sales').select('total, tax, cost_total, created_at').eq('status', 'completada').gte('created_at', weekAgo.toISOString())),
    check(await sb.from('products').select('id, name, stock, min_stock, unit, expires_at, active').eq('active', true)),
    sb.from('cash_sessions').select('id, opened_at, opening_amount').eq('status', 'abierta').limit(1).maybeSingle().then((r) => r.data),
    check(await sb.from('sales').select('number, created_at, customer_name, total, status').order('created_at', { ascending: false }).limit(8))
  ]);

  const todaySales = sales.filter((s) => new Date(s.created_at) >= dayStart);
  const todayTotal = todaySales.reduce((a, s) => a + Number(s.total), 0);
  const todayProfit = todaySales.reduce((a, s) => a + Number(s.total) - Number(s.tax) - Number(s.cost_total), 0);
  const low = products.filter((p) => Number(p.stock) <= Number(p.min_stock)).sort((a, b) => a.stock - b.stock);
  const out = low.filter((p) => Number(p.stock) <= 0);
  const expiring = products.filter((p) => expiryTag(p));

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(dayStart); d.setDate(d.getDate() - i);
    const key = toISODate(d);
    days.push({ label: d.toLocaleDateString('es-GT', { day: '2-digit', month: 'short' }), value: sales.filter((s) => toISODate(new Date(s.created_at)) === key).reduce((a, s) => a + Number(s.total), 0) });
  }

  let pending = 0;
  if (is('admin')) {
    const { count } = await sb.from('approval_requests').select('id', { count: 'exact', head: true }).eq('status', 'pendiente');
    pending = count || 0;
  }

  const hello = now.getHours() < 12 ? 'Buenos días' : now.getHours() < 19 ? 'Buenas tardes' : 'Buenas noches';
  root.innerHTML = `
    <div class="toolbar">
      <div class="grow"><h3>${hello}, ${esc((state.profile.full_name || '').split(' ')[0])}</h3>
        <p class="muted small">${now.toLocaleDateString('es-GT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      <a class="btn btn-primary btn-lg" href="#/vender">Nueva venta</a>
    </div>
    ${pending ? `<div class="alert alert-warning">Tienes ${pending} solicitud${pending === 1 ? '' : 'es'} de autorización pendiente${pending === 1 ? '' : 's'}. <a href="#/autorizaciones">Revisar</a></div>` : ''}
    ${out.length ? `<div class="alert alert-danger">${out.length} producto${out.length === 1 ? ' está agotado' : 's están agotados'}. <a href="#/productos?filtro=bajo">Ver productos</a></div>` : ''}
    ${!cash && is('admin', 'supervisor', 'cajero') ? '<div class="alert">La caja está cerrada. <a href="#/caja">Abrir caja</a></div>' : ''}
    <div class="grid grid-4">
      <div class="card stat"><span class="label-caps">Vendido hoy</span><span class="stat-value">${money(todayTotal)}</span><span class="stat-note">${todaySales.length} venta${todaySales.length === 1 ? '' : 's'}</span></div>
      <div class="card stat"><span class="label-caps">Ganancia estimada hoy</span><span class="stat-value">${money(todayProfit)}</span><span class="stat-note">Sin impuestos ni gastos</span></div>
      <div class="card stat"><span class="label-caps">Stock bajo</span><span class="stat-value" style="color:${low.length ? 'var(--warning)' : 'inherit'}">${low.length}</span><span class="stat-note">${out.length} agotado${out.length === 1 ? '' : 's'}</span></div>
      <div class="card stat"><span class="label-caps">Caja</span><span class="stat-value">${cash ? 'Abierta' : 'Cerrada'}</span><span class="stat-note">${cash ? 'Desde ' + fmtDate(cash.opened_at, true) : '—'}</span></div>
    </div>
    <div class="card"><div class="card-head"><h3>Ventas de los últimos 14 días</h3>${is('admin', 'supervisor', 'cajero') ? '<a class="btn btn-sm" href="#/reportes">Ver reportes</a>' : ''}</div>${barChart(days)}</div>
    <div class="grid grid-2">
      <div class="card"><div class="card-head"><h3>Alertas de inventario</h3><a class="btn btn-sm" href="#/productos?filtro=bajo">Ver todo</a></div>
        ${tableHtml([
          { key: 'name', label: 'Producto' },
          { key: 'stock', label: 'Existencia', num: true, render: (p) => `<span style="color:${Number(p.stock) <= 0 ? 'var(--danger)' : 'var(--warning)'}">${num(p.stock)}</span> / ${num(p.min_stock)}` }
        ], low.slice(0, 8), { empty: 'Todo el inventario está por encima del mínimo.' })}
        ${expiring.length ? `<p class="small" style="margin-top:8px">${expiring.length} producto${expiring.length === 1 ? '' : 's'} vencido${expiring.length === 1 ? '' : 's'} o por vencer en 30 días.</p>` : ''}
      </div>
      <div class="card"><div class="card-head"><h3>Últimas ventas</h3><a class="btn btn-sm" href="#/ventas">Ver todas</a></div>
        ${tableHtml([
          { key: 'number', label: 'No.', render: (r) => `#${r.number}` },
          { key: 'created_at', label: 'Hora', render: (r) => fmtDate(r.created_at, true) },
          { key: 'customer_name', label: 'Cliente' },
          { key: 'total', label: 'Total', num: true, render: (r) => (r.status === 'anulada' ? `<s>${money(r.total)}</s>` : money(r.total)) }
        ], recent, { empty: 'Todavía no hay ventas.' })}
      </div>
    </div>`;
}
