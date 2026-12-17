// Caja: apertura, ingresos, retiros, gastos, recuento y cierre
import { useState } from 'react';
import { sb, check } from '../lib/supabase.js';
import { state } from '../lib/state.js';
import { money, num, fmtDate, round2 } from '../lib/format.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { profilesMap } from '../lib/data.js';
import { useLoad } from '../lib/hooks.js';
import { PageActions } from '../Layout.jsx';
import { Table, Tag, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';
import { Modal } from '../components/Modal.jsx';
import { openFormModal } from '../components/FormModal.jsx';
import { printElement } from '../components/Receipt.jsx';

const DENOMS = [200, 100, 50, 20, 10, 5, 1, 0.5, 0.25, 0.1, 0.05];
const TYPE_LABEL = { venta: 'Venta', ingreso: 'Ingreso', retiro: 'Retiro', gasto: 'Gasto', reembolso: 'Reembolso' };
const IN = ['venta', 'ingreso'];

function summarize(session, movs) {
  const sum = (types) => round2(movs.filter((m) => types.includes(m.type)).reduce((s, m) => s + Number(m.amount), 0));
  const inn = sum(IN), out = sum(['retiro', 'gasto', 'reembolso']);
  return { in: inn, out, sales: sum(['venta']), expected: round2(Number(session.opening_amount) + inn - out) };
}

async function loadCash() {
  const [users, open, history] = await Promise.all([
    profilesMap(),
    sb.from('cash_sessions').select('*').eq('status', 'abierta').order('opened_at', { ascending: false }).limit(1).maybeSingle().then((r) => r.data),
    sb.from('cash_sessions').select('*').order('opened_at', { ascending: false }).limit(200).then(check)
  ]);
  let movs = [], summary = null;
  if (open) {
    movs = check(await sb.from('cash_movements').select('*').eq('session_id', open.id).order('created_at', { ascending: false }));
    summary = summarize(open, movs);
  }
  return { users, open, history, movs, summary };
}

export default function Cash() {
  const { data, reload } = useLoad(loadCash, []);
  if (!data) return <Loading />;
  const { users, open, history, movs, summary } = data;

  const openCash = async () => {
    const ok = await openFormModal({
      title: 'Abrir caja', okText: 'Abrir caja',
      fields: [{ name: 'opening_amount', label: 'Fondo inicial (efectivo con el que abre)', type: 'number', step: '0.01', min: 0, required: true, full: true }],
      onSave: async (v) => { check(await sb.from('cash_sessions').insert(v)); }
    });
    if (ok) { toast('Caja abierta.'); reload(); }
  };

  const addMovement = async (type) => {
    const ok = await openFormModal({
      title: `Registrar ${TYPE_LABEL[type].toLowerCase()}`,
      fields: [
        { name: 'amount', label: 'Monto', type: 'number', step: '0.01', min: 0, required: true },
        { name: 'description', label: 'Descripción', required: true, placeholder: type === 'retiro' ? 'Ej. depósito al banco' : type === 'gasto' ? 'Ej. compra de bolsas' : 'Ej. cambio para la caja' }
      ],
      onSave: async (v) => {
        check(await sb.from('cash_movements').insert({ ...v, session_id: open.id, type }));
        // Los gastos pagados de caja también quedan en Gastos del negocio
        if (type === 'gasto') check(await sb.from('expenses').insert({ category: 'otros', amount: v.amount, description: v.description, paid_from_cash: true }));
      }
    });
    if (ok) { toast('Movimiento registrado.'); reload(); }
  };

  const closeCash = async () => {
    const res = await openModal((close) => <CloseCash session={open} summary={summary} close={close} />);
    if (res) { toast(`Caja cerrada. Diferencia: ${money(res.difference)}`); reload(); }
  };

  const diffColor = (d) => (Number(d) < 0 ? 'var(--danger)' : Number(d) > 0 ? 'var(--warning)' : 'inherit');
  const histCols = [
    { key: 'id', label: 'Caja', render: (r) => `#${r.id}`, export: (r) => r.id },
    { key: 'opened_at', label: 'Apertura', render: (r) => fmtDate(r.opened_at, true), export: (r) => fmtDate(r.opened_at, true) },
    { key: 'opened_by', label: 'Abrió', render: (r) => users[r.opened_by] || '', export: (r) => users[r.opened_by] || '' },
    { key: 'closed_at', label: 'Cierre', render: (r) => fmtDate(r.closed_at, true), export: (r) => fmtDate(r.closed_at, true) },
    { key: 'opening_amount', label: 'Fondo inicial', num: true, render: (r) => money(r.opening_amount), export: (r) => Number(r.opening_amount) },
    { key: 'expected_amount', label: 'Esperado', num: true, render: (r) => (r.expected_amount == null ? '' : money(r.expected_amount)), export: (r) => Number(r.expected_amount || 0) },
    { key: 'counted_amount', label: 'Contado', num: true, render: (r) => (r.counted_amount == null ? '' : money(r.counted_amount)), export: (r) => Number(r.counted_amount || 0) },
    { key: 'difference', label: 'Diferencia', num: true, render: (r) => (r.difference == null ? '' : <span style={{ color: diffColor(r.difference) }}>{money(r.difference)}</span>), export: (r) => Number(r.difference || 0) },
    { key: 'status', label: 'Estado', render: (r) => <Tag kind={r.status === 'abierta' ? 'success' : ''}>{r.status}</Tag>, export: (r) => r.status }
  ];

  return (
    <>
      <PageActions>
        {open ? (
          <>
            <button className="btn" data-mov="ingreso" onClick={() => addMovement('ingreso')}>Ingreso</button>
            <button className="btn" data-mov="retiro" onClick={() => addMovement('retiro')}>Retiro</button>
            <button className="btn" data-mov="gasto" onClick={() => addMovement('gasto')}>Gasto</button>
            <button className="btn btn-primary" data-close-cash onClick={closeCash}>Recuento y cierre</button>
          </>
        ) : <button className="btn btn-primary" data-open onClick={openCash}>Abrir caja</button>}
      </PageActions>
      {open ? (
        <>
          <div className="grid grid-4">
            <div className="card stat"><span className="label-caps">Fondo inicial</span><span className="stat-value">{money(open.opening_amount)}</span><span className="stat-note">Abierta {fmtDate(open.opened_at, true)} por {users[open.opened_by] || ''}</span></div>
            <div className="card stat"><span className="label-caps">Entradas</span><span className="stat-value" style={{ color: 'var(--success)' }}>{money(summary.in)}</span><span className="stat-note">Ventas en efectivo {money(summary.sales)}</span></div>
            <div className="card stat"><span className="label-caps">Salidas</span><span className="stat-value" style={{ color: 'var(--danger)' }}>{money(summary.out)}</span><span className="stat-note">Retiros, gastos y reembolsos</span></div>
            <div className="card stat"><span className="label-caps">Debe haber en caja</span><span className="stat-value">{money(summary.expected)}</span></div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Movimientos de la caja abierta</h3></div>
            <Table rows={movs} empty="Todavía no hay movimientos." columns={[
              { key: 'created_at', label: 'Hora', render: (r) => fmtDate(r.created_at, true) },
              { key: 'type', label: 'Tipo', render: (r) => <Tag kind={IN.includes(r.type) ? 'success' : 'warning'}>{TYPE_LABEL[r.type]}</Tag> },
              { key: 'description', label: 'Descripción' },
              { key: 'user', label: 'Usuario', render: (r) => users[r.user_id] || '' },
              { key: 'amount', label: 'Monto', num: true, render: (r) => `${IN.includes(r.type) ? '+' : '−'}${money(r.amount)}` }
            ]} />
          </div>
        </>
      ) : <div className="alert">La caja está cerrada. Ábrela con el fondo inicial para empezar a registrar efectivo.</div>}
      <div className="card">
        <div className="card-head"><h3>Historial de cajas</h3><ExportButtons getData={() => ({ title: 'Historial de cajas', columns: histCols, rows: history })} /></div>
        <Table columns={histCols} rows={history} empty="No hay cajas registradas."
          actions={(r) => (r.status === 'cerrada' ? <button className="btn btn-sm" data-report onClick={() => closingReport(r, users).catch(showError)}>Reporte</button> : null)} />
      </div>
    </>
  );
}

function CloseCash({ session, summary, close }) {
  const [counts, setCounts] = useState({});
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const diff = round2(Number(counted || 0) - summary.expected);

  function setCount(d, v) {
    const next = { ...counts, [d]: v };
    setCounts(next);
    setCounted(String(round2(DENOMS.reduce((s, x) => s + x * Number(next[x] || 0), 0))));
  }
  async function confirm() {
    if (counted === '') { toast('Escribe el efectivo contado.', 'error'); return; }
    setBusy(true);
    try {
      const res = check(await sb.rpc('close_cash_session', { p_session_id: session.id, p_counted: Number(counted), p_notes: notes }));
      close(res);
    } catch (e) { showError(e); setBusy(false); }
  }
  return (
    <Modal title="Recuento y cierre de caja" wide onClose={() => close(null)}
      footer={<><button className="btn" onClick={() => close(null)}>Cancelar</button><button className="btn btn-primary" data-ok disabled={busy} onClick={confirm}>Cerrar caja</button></>}>
      <p className="muted small">Cuenta el efectivo por denominación, o escribe el total directamente.</p>
      <div className="grid grid-2">
        <div className="table-wrap"><table>
          <thead><tr><th>Denominación</th><th className="num">Cantidad</th><th className="num">Subtotal</th></tr></thead>
          <tbody>
            {DENOMS.map((d) => (
              <tr key={d}>
                <td className="mono">{money(d)}</td>
                <td className="num"><input type="number" min="0" step="1" data-d={d} style={{ width: 90, textAlign: 'right' }} value={counts[d] || ''} onChange={(e) => setCount(d, e.target.value)} /></td>
                <td className="num mono">{money(d * Number(counts[d] || 0))}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card stat"><span className="label-caps">Debe haber</span><span className="stat-value">{money(summary.expected)}</span></div>
          <label className="field"><span>Efectivo contado</span><input type="number" step="0.01" min="0" data-counted required value={counted} onChange={(e) => setCounted(e.target.value)} /></label>
          <div className="card stat"><span className="label-caps">Diferencia</span>
            <span className="stat-value" data-diff style={{ color: counted === '' ? undefined : diff < 0 ? 'var(--danger)' : diff > 0 ? 'var(--warning)' : 'var(--success)' }}>{money(diff)}</span></div>
          <label className="field"><span>Notas</span><textarea data-notes placeholder="Explica cualquier diferencia" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </div>
      </div>
    </Modal>
  );
}

function ClosingReport({ session, movs, users }) {
  const s = summarize(session, movs);
  const right = { textAlign: 'right' };
  return (
    <div className="receipt">
      <h3>{state.settings.business_name}</h3>
      <div className="c">Cierre de caja #{session.id}</div><hr />
      <div>Apertura: {fmtDate(session.opened_at, true)} ({users[session.opened_by] || ''})</div>
      <div>Cierre: {fmtDate(session.closed_at, true)} ({users[session.closed_by] || ''})</div><hr />
      <table><tbody>
        <tr><td>Fondo inicial</td><td style={right}>{money(session.opening_amount)}</td></tr>
        {Object.keys(TYPE_LABEL).map((t) => {
          const list = movs.filter((m) => m.type === t);
          const v = list.reduce((a, m) => a + Number(m.amount), 0);
          return v ? <tr key={t}><td>{TYPE_LABEL[t]}s ({list.length})</td><td style={right}>{IN.includes(t) ? '+' : '-'}{money(v)}</td></tr> : null;
        })}
        <tr><td><strong>Esperado</strong></td><td style={right}><strong>{money(session.expected_amount ?? s.expected)}</strong></td></tr>
        <tr><td>Contado</td><td style={right}>{money(session.counted_amount)}</td></tr>
        <tr><td>Diferencia</td><td style={right}>{money(session.difference)}</td></tr>
      </tbody></table>
      {session.notes && <><hr /><div>Notas: {session.notes}</div></>}
      <hr /><div className="c">Movimientos: {num(movs.length, 0)}</div>
    </div>
  );
}

async function closingReport(session, users) {
  const movs = check(await sb.from('cash_movements').select('*').eq('session_id', session.id).order('created_at'));
  const report = <ClosingReport session={session} movs={movs} users={users} />;
  openModal((close) => (
    <Modal title={`Cierre de caja #${session.id}`} onClose={close}
      footer={<><button className="btn" onClick={close}>Cerrar</button><button className="btn btn-primary" data-print onClick={() => { close(); printElement(report); }}>Imprimir</button></>}>
      {report}
    </Modal>
  ));
}
