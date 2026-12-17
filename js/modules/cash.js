// Caja: apertura, ingresos, retiros, gastos, recuento y cierre
import { sb, check } from '../supabase.js?v=mxrzijro';
import { esc, money, num, fmtDate, tag, tableHtml, modal, formFields, readFields, validate, toast, showError, round2 } from '../ui.js?v=mxrzijro';
import { exportButtons, bindExport } from '../export.js?v=mxrzijro';
import { profilesMap } from '../data.js?v=mxrzijro';
import { printHtml } from './receipt.js?v=mxrzijro';
import { state } from '../state.js?v=mxrzijro';

const DENOMS = [200, 100, 50, 20, 10, 5, 1, 0.5, 0.25, 0.1, 0.05];
const TYPE_LABEL = { venta: 'Venta', ingreso: 'Ingreso', retiro: 'Retiro', gasto: 'Gasto', reembolso: 'Reembolso' };
const IN = ['venta', 'ingreso'];

export async function render(root, { actions }) {
  const users = await profilesMap();
  const draw = async () => {
    const { data: open } = await sb.from('cash_sessions').select('*').eq('status', 'abierta').order('opened_at', { ascending: false }).limit(1).maybeSingle();
    const history = check(await sb.from('cash_sessions').select('*').order('opened_at', { ascending: false }).limit(200));
    if (!root.isConnected) return; // el usuario ya cambió de pantalla
    actions.innerHTML = open
      ? '<button class="btn" data-mov="ingreso">Ingreso</button><button class="btn" data-mov="retiro">Retiro</button><button class="btn" data-mov="gasto">Gasto</button><button class="btn btn-primary" data-close-cash>Recuento y cierre</button>'
      : '<button class="btn btn-primary" data-open>Abrir caja</button>';

    let movs = [];
    let summary = null;
    if (open) {
      movs = check(await sb.from('cash_movements').select('*').eq('session_id', open.id).order('created_at', { ascending: false }));
      summary = summarize(open, movs);
    }

    const histCols = [
      { key: 'id', label: 'Caja', render: (r) => `#${r.id}` , export: (r) => r.id },
      { key: 'opened_at', label: 'Apertura', render: (r) => fmtDate(r.opened_at, true), export: (r) => fmtDate(r.opened_at, true) },
      { key: 'opened_by', label: 'Abrió', render: (r) => esc(users[r.opened_by] || ''), export: (r) => users[r.opened_by] || '' },
      { key: 'closed_at', label: 'Cierre', render: (r) => fmtDate(r.closed_at, true), export: (r) => fmtDate(r.closed_at, true) },
      { key: 'opening_amount', label: 'Fondo inicial', num: true, render: (r) => money(r.opening_amount), export: (r) => Number(r.opening_amount) },
      { key: 'expected_amount', label: 'Esperado', num: true, render: (r) => (r.expected_amount == null ? '' : money(r.expected_amount)), export: (r) => Number(r.expected_amount || 0) },
      { key: 'counted_amount', label: 'Contado', num: true, render: (r) => (r.counted_amount == null ? '' : money(r.counted_amount)), export: (r) => Number(r.counted_amount || 0) },
      { key: 'difference', label: 'Diferencia', num: true, render: (r) => (r.difference == null ? '' : `<span style="color:${Number(r.difference) < 0 ? 'var(--danger)' : Number(r.difference) > 0 ? 'var(--warning)' : 'inherit'}">${money(r.difference)}</span>`), export: (r) => Number(r.difference || 0) },
      { key: 'status', label: 'Estado', render: (r) => tag(r.status, r.status === 'abierta' ? 'success' : '') }
    ];

    root.innerHTML = `
      ${open ? `
        <div class="grid grid-4">
          <div class="card stat"><span class="label-caps">Fondo inicial</span><span class="stat-value">${money(open.opening_amount)}</span><span class="stat-note">Abierta ${fmtDate(open.opened_at, true)} por ${esc(users[open.opened_by] || '')}</span></div>
          <div class="card stat"><span class="label-caps">Entradas</span><span class="stat-value" style="color:var(--success)">${money(summary.in)}</span><span class="stat-note">Ventas en efectivo ${money(summary.sales)}</span></div>
          <div class="card stat"><span class="label-caps">Salidas</span><span class="stat-value" style="color:var(--danger)">${money(summary.out)}</span><span class="stat-note">Retiros, gastos y reembolsos</span></div>
          <div class="card stat"><span class="label-caps">Debe haber en caja</span><span class="stat-value">${money(summary.expected)}</span></div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Movimientos de la caja abierta</h3></div>
          ${tableHtml([
            { key: 'created_at', label: 'Hora', render: (r) => fmtDate(r.created_at, true) },
            { key: 'type', label: 'Tipo', render: (r) => tag(TYPE_LABEL[r.type], IN.includes(r.type) ? 'success' : 'warning') },
            { key: 'description', label: 'Descripción' },
            { key: 'user', label: 'Usuario', render: (r) => esc(users[r.user_id] || '') },
            { key: 'amount', label: 'Monto', num: true, render: (r) => `${IN.includes(r.type) ? '+' : '−'}${money(r.amount)}` }
          ], movs, { empty: 'Todavía no hay movimientos.' })}
        </div>`
      : '<div class="alert">La caja está cerrada. Ábrela con el fondo inicial para empezar a registrar efectivo.</div>'}
      <div class="card">
        <div class="card-head"><h3>Historial de cajas</h3>${exportButtons()}</div>
        ${tableHtml(histCols, history, { empty: 'No hay cajas registradas.', actions: (r) => r.status === 'cerrada' ? '<button class="btn btn-sm" data-report>Reporte</button>' : '' })}
      </div>`;

    bindExport(root, () => ({ title: 'Historial de cajas', columns: histCols, rows: history }));
    root.querySelectorAll('[data-report]').forEach((b) => b.addEventListener('click', () => closingReport(history[Number(b.closest('tr').dataset.i)], users).catch(showError)));

    actions.querySelector('[data-open]')?.addEventListener('click', () => openCash(draw));
    actions.querySelectorAll('[data-mov]').forEach((b) => b.addEventListener('click', () => addMovement(open, b.dataset.mov, draw)));
    actions.querySelector('[data-close-cash]')?.addEventListener('click', () => closeCash(open, summary, draw));
  };
  await draw();
}

function summarize(session, movs) {
  const sum = (types) => round2(movs.filter((m) => types.includes(m.type)).reduce((s, m) => s + Number(m.amount), 0));
  const inn = sum(IN), out = sum(['retiro', 'gasto', 'reembolso']);
  return { in: inn, out, sales: sum(['venta']), expected: round2(Number(session.opening_amount) + inn - out) };
}

function openCash(redraw) {
  const fields = [{ name: 'opening_amount', label: 'Fondo inicial (efectivo con el que abre)', type: 'number', step: '0.01', min: 0, required: true, full: true }];
  const { dialog, close } = modal({ title: 'Abrir caja', body: formFields(fields), footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Abrir caja</button>' });
  dialog.querySelector('[data-ok]').addEventListener('click', async () => {
    if (!validate(dialog)) return;
    try {
      check(await sb.from('cash_sessions').insert(readFields(dialog, fields)));
      toast('Caja abierta.'); close(); await redraw();
    } catch (e) { showError(e); }
  });
}

function addMovement(session, type, redraw) {
  const fields = [
    { name: 'amount', label: 'Monto', type: 'number', step: '0.01', min: 0, required: true },
    { name: 'description', label: 'Descripción', required: true, placeholder: type === 'retiro' ? 'Ej. depósito al banco' : type === 'gasto' ? 'Ej. compra de bolsas' : 'Ej. cambio para la caja' }
  ];
  const { dialog, close } = modal({ title: `Registrar ${TYPE_LABEL[type].toLowerCase()}`, body: formFields(fields), footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Guardar</button>' });
  dialog.querySelector('[data-ok]').addEventListener('click', async () => {
    if (!validate(dialog)) return;
    try {
      const v = readFields(dialog, fields);
      check(await sb.from('cash_movements').insert({ ...v, session_id: session.id, type }));
      // Los gastos pagados de caja también quedan en Gastos del negocio
      if (type === 'gasto') check(await sb.from('expenses').insert({ category: 'otros', amount: v.amount, description: v.description, paid_from_cash: true }));
      toast('Movimiento registrado.'); close(); await redraw();
    } catch (e) { showError(e); }
  });
}

function closeCash(session, summary, redraw) {
  const { dialog, close } = modal({
    title: 'Recuento y cierre de caja',
    wide: true,
    body: `
      <p class="muted small">Cuenta el efectivo por denominación, o escribe el total directamente.</p>
      <div class="grid grid-2">
        <div class="table-wrap"><table><thead><tr><th>Denominación</th><th class="num">Cantidad</th><th class="num">Subtotal</th></tr></thead><tbody>
          ${DENOMS.map((d) => `<tr><td class="mono">${money(d)}</td><td class="num"><input type="number" min="0" step="1" data-d="${d}" style="width:90px;text-align:right"></td><td class="num mono" data-sub="${d}">${money(0)}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="grid" style="align-content:start">
          <div class="card stat"><span class="label-caps">Debe haber</span><span class="stat-value">${money(summary.expected)}</span></div>
          <label class="field"><span>Efectivo contado</span><input type="number" step="0.01" min="0" data-counted required></label>
          <div class="card stat"><span class="label-caps">Diferencia</span><span class="stat-value" data-diff>${money(-summary.expected)}</span></div>
          <label class="field"><span>Notas</span><textarea data-notes placeholder="Explica cualquier diferencia"></textarea></label>
        </div>
      </div>`,
    footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Cerrar caja</button>'
  });
  const counted = dialog.querySelector('[data-counted]');
  const updDiff = () => {
    const d = round2(Number(counted.value || 0) - summary.expected);
    const el = dialog.querySelector('[data-diff]');
    el.textContent = money(d);
    el.style.color = d < 0 ? 'var(--danger)' : d > 0 ? 'var(--warning)' : 'var(--success)';
  };
  dialog.querySelectorAll('[data-d]').forEach((i) => i.addEventListener('input', () => {
    let total = 0;
    dialog.querySelectorAll('[data-d]').forEach((x) => {
      const sub = Number(x.dataset.d) * Number(x.value || 0);
      dialog.querySelector(`[data-sub="${x.dataset.d}"]`).textContent = money(sub);
      total += sub;
    });
    counted.value = round2(total);
    updDiff();
  }));
  counted.addEventListener('input', updDiff);
  dialog.querySelector('[data-ok]').addEventListener('click', async () => {
    if (counted.value === '') { counted.reportValidity(); return; }
    try {
      const res = check(await sb.rpc('close_cash_session', { p_session_id: session.id, p_counted: Number(counted.value), p_notes: dialog.querySelector('[data-notes]').value }));
      toast(`Caja cerrada. Diferencia: ${money(res.difference)}`);
      close(); await redraw();
    } catch (e) { showError(e); }
  });
}

async function closingReport(session, users) {
  const movs = check(await sb.from('cash_movements').select('*').eq('session_id', session.id).order('created_at'));
  const s = summarize(session, movs);
  const html = `<div class="receipt">
    <h3>${esc(state.settings.business_name)}</h3>
    <div class="c">Cierre de caja #${session.id}</div><hr>
    <div>Apertura: ${fmtDate(session.opened_at, true)} (${esc(users[session.opened_by] || '')})</div>
    <div>Cierre: ${fmtDate(session.closed_at, true)} (${esc(users[session.closed_by] || '')})</div><hr>
    <table>
      <tr><td>Fondo inicial</td><td style="text-align:right">${money(session.opening_amount)}</td></tr>
      ${Object.keys(TYPE_LABEL).map((t) => { const v = movs.filter((m) => m.type === t).reduce((a, m) => a + Number(m.amount), 0); return v ? `<tr><td>${TYPE_LABEL[t]}s (${movs.filter((m) => m.type === t).length})</td><td style="text-align:right">${IN.includes(t) ? '+' : '-'}${money(v)}</td></tr>` : ''; }).join('')}
      <tr><td><strong>Esperado</strong></td><td style="text-align:right"><strong>${money(session.expected_amount ?? s.expected)}</strong></td></tr>
      <tr><td>Contado</td><td style="text-align:right">${money(session.counted_amount)}</td></tr>
      <tr><td>Diferencia</td><td style="text-align:right">${money(session.difference)}</td></tr>
    </table>
    ${session.notes ? `<hr><div>Notas: ${esc(session.notes)}</div>` : ''}
    <hr><div class="c">Movimientos: ${num(movs.length, 0)}</div>
  </div>`;
  const { dialog } = modal({ title: `Cierre de caja #${session.id}`, body: html, footer: '<button class="btn" data-close>Cerrar</button><button class="btn btn-primary" data-print>Imprimir</button>' });
  dialog.querySelector('[data-print]').addEventListener('click', () => printHtml(html));
}
