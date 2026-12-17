// Devoluciones, cambios, reembolsos y garantías
import { useState } from 'react';
import { sb, check } from '../lib/supabase.js';
import { money, num, fmtDate, round2 } from '../lib/format.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { profilesMap } from '../lib/data.js';
import { refreshBadges } from '../lib/auth.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { PageActions } from '../Layout.jsx';
import { Table, Tag, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';
import { Modal } from '../components/Modal.jsx';

const TYPES = { devolucion: 'Devolución', cambio: 'Cambio', reembolso: 'Reembolso', garantia: 'Garantía' };

export default function Returns() {
  const [term, setTerm] = useState('');
  const q = useDebounced(term);
  const { data, reload } = useLoad(async () => {
    const [users, rows] = await Promise.all([
      profilesMap(),
      sb.from('returns').select('*, sales(number), return_items(*)').order('created_at', { ascending: false }).limit(2000).then(check)
    ]);
    return { users, rows };
  }, []);
  const users = data?.users || {};
  const columns = [
    { key: 'id', label: 'No.', render: (r) => `#${r.id}`, export: (r) => r.id },
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'type', label: 'Tipo', render: (r) => <Tag>{TYPES[r.type]}</Tag>, export: (r) => TYPES[r.type] },
    { key: 'sale', label: 'Venta', render: (r) => (r.sales ? `#${r.sales.number}` : ''), export: (r) => r.sales?.number || '' },
    { key: 'items', label: 'Productos', render: (r) => r.return_items.map((i) => `${num(i.quantity)} × ${i.product_name}`).join(', '), export: (r) => r.return_items.map((i) => `${i.quantity} x ${i.product_name}`).join(', ') },
    { key: 'reason', label: 'Motivo' },
    { key: 'restock', label: 'Regresó al inventario', render: (r) => (r.restock ? 'Sí' : 'No'), export: (r) => (r.restock ? 'Sí' : 'No') },
    { key: 'user', label: 'Registró', render: (r) => users[r.user_id] || '', export: (r) => users[r.user_id] || '' },
    { key: 'refund_amount', label: 'Reembolso', num: true, render: (r) => money(r.refund_amount), export: (r) => Number(r.refund_amount) }
  ];
  const t = q.trim().toLowerCase();
  const rows = (data?.rows || []).filter((r) => !t || String(r.sales?.number || '').includes(t) || r.reason.toLowerCase().includes(t));

  async function newReturn() {
    const id = await openModal((close) => <NewReturn close={close} />);
    if (id) { toast(`Registro #${id} guardado.`); await reload(); refreshBadges(); }
  }

  return (
    <>
      <PageActions><button className="btn btn-primary" data-new onClick={newReturn}>Registrar devolución</button></PageActions>
      <p className="muted small">Una <strong>devolución</strong> o <strong>reembolso</strong> regresa dinero al cliente. Un <strong>cambio</strong> o una <strong>garantía</strong> no devuelve dinero; registra el producto que entró y, si das otro producto, haz una venta normal por él.</p>
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar por venta o motivo" data-q value={term} onChange={(e) => setTerm(e.target.value)} />
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: 'Devoluciones', columns, rows })} />
      </div>
      <div data-list>{data ? <Table columns={columns} rows={rows} empty="No hay devoluciones registradas." /> : <Loading />}</div>
    </>
  );
}

function NewReturn({ close }) {
  const [n, setN] = useState('');
  const [sale, setSale] = useState(null);
  const [qty, setQty] = useState({});
  const [type, setType] = useState('devolucion');
  const [refund, setRefund] = useState(null); // null = calculado
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const [busy, setBusy] = useState(false);

  async function find() {
    if (!Number(n)) return;
    try {
      const { data } = await sb.from('sales').select('*, sale_items(*, products(warranty_days))').eq('number', Number(n)).maybeSingle();
      if (!data) { toast('No existe una venta con ese número.', 'error'); return; }
      if (data.status === 'anulada') { toast('Esa venta está anulada.', 'error'); return; }
      data.sale_items.sort((a, b) => a.id - b.id);
      setSale(data); setQty({}); setRefund(null);
    } catch (e) { showError(e); }
  }

  const refundable = ['devolucion', 'reembolso'].includes(type);
  const amount = sale ? round2(sale.sale_items.reduce((s, i) => s + Number(qty[i.id] || 0) * (i.total / i.quantity), 0)) : 0;
  const refundValue = refundable ? (refund ?? amount) : 0;
  const days = sale ? Math.floor((Date.now() - new Date(sale.created_at)) / 86400000) : 0;

  async function save() {
    if (!reason.trim()) { toast('Escribe el motivo.', 'error'); return; }
    const items = sale.sale_items.map((i) => ({ sale_item_id: i.id, quantity: Number(qty[i.id] || 0) })).filter((x) => x.quantity > 0);
    setBusy(true);
    try {
      const id = check(await sb.rpc('create_return', { p_return: {
        sale_id: sale.id, type, reason: reason.trim(), restock, refund_amount: Number(refundValue || 0), items
      } }));
      close(id);
    } catch (err) { showError(err); setBusy(false); }
  }

  return (
    <Modal title="Registrar devolución, cambio o garantía" wide onClose={() => close(null)}
      footer={<><button className="btn" onClick={() => close(null)}>Cancelar</button><button className="btn btn-primary" data-ok disabled={!sale || amount <= 0 || busy} onClick={save}>Registrar</button></>}>
      <div className="toolbar">
        <label className="field grow"><span>Número de venta</span>
          <input type="number" min="1" data-num placeholder="Ej. 125" value={n} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
        </label>
        <button className="btn" data-find style={{ alignSelf: 'end' }} onClick={find}>Buscar venta</button>
      </div>
      {sale && (
        <div data-sale className="grid">
          <div className="alert">Venta #{sale.number} del {fmtDate(sale.created_at, true)} · {sale.customer_name} · Total {money(sale.total)} · hace {days} día{days === 1 ? '' : 's'}</div>
          <div className="table-wrap"><table>
            <thead><tr><th>Producto</th><th className="num">Vendido</th><th className="num">Ya devuelto</th><th>Garantía</th><th className="num">Cantidad a devolver</th></tr></thead>
            <tbody>
              {sale.sale_items.map((i) => {
                const left = Number(i.quantity) - Number(i.returned_quantity);
                const wd = Number(i.products?.warranty_days || 0);
                return (
                  <tr key={i.id}>
                    <td>{i.product_name}<div className="small muted">{money(i.total / i.quantity)} c/u</div></td>
                    <td className="num">{num(i.quantity)}</td>
                    <td className="num">{num(i.returned_quantity)}</td>
                    <td>{wd ? (days <= wd ? <Tag kind="success">{`Vigente (${wd - days} d)`}</Tag> : <Tag kind="danger">Vencida</Tag>) : <span className="muted small">Sin garantía</span>}</td>
                    <td className="num"><input type="number" min="0" max={left} step="1" data-q={i.id} style={{ width: 90, textAlign: 'right' }} disabled={left <= 0}
                      value={qty[i.id] ?? 0} onChange={(e) => { setQty({ ...qty, [i.id]: Math.min(left, Math.max(0, Number(e.target.value || 0))) }); setRefund(null); }} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          <div className="form-grid">
            <label className="field"><span>Tipo</span>
              <select data-type value={type} onChange={(e) => { setType(e.target.value); setRefund(null); }}>
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="field"><span>Monto a reembolsar</span><input type="number" min="0" step="0.01" data-refund disabled={!refundable} value={refundValue} onChange={(e) => setRefund(e.target.value)} /></label>
            <label className="field full"><span>Motivo</span><input data-reason required placeholder="Ej. producto defectuoso, talla equivocada" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
            <label className="check full"><input type="checkbox" data-restock checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Regresar los productos al inventario (desmárcalo si vienen dañados)</label>
          </div>
        </div>
      )}
    </Modal>
  );
}
