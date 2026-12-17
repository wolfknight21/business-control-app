// Facturas: emisión, consulta, PDF e impresión, anulación
// Todavía sin conexión con el SAT: cada factura queda con FEL "pendiente".
import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sb, check } from '../lib/supabase.js';
import { money, fmtDate, today, round2 } from '../lib/format.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { sensitiveAction } from '../lib/data.js';
import { state, is, useAppState } from '../lib/state.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { invoicePdf } from '../lib/invoice-pdf.js';
import { PageActions } from '../Layout.jsx';
import { Table, Tag, Stat, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';
import { Modal } from '../components/Modal.jsx';

const invNo = (r) => `${r.series}-${String(r.number).padStart(6, '0')}`;
const canIssue = () => is('admin', 'supervisor', 'cajero');

export default function Invoices() {
  const { settings } = useAppState();
  const [params, setParams] = useSearchParams();
  const [term, setTerm] = useState('');
  const q = useDebounced(term);
  const [from, setFrom] = useState(today().slice(0, 8) + '01');
  const [to, setTo] = useState(today());
  const [status, setStatus] = useState('');
  const handled = useRef(null); // navegación ya atendida

  // Si la migración no se ha corrido, la tabla no existe
  const { data: ready } = useLoad(async () => !(await sb.from('invoices').select('id').limit(1)).error, []);
  const { data, reload } = useLoad(async () => {
    if (!ready) return null;
    let query = sb.from('invoices').select('*').order('id', { ascending: false }).limit(3000);
    if (from) query = query.gte('issue_date', from);
    if (to) query = query.lte('issue_date', to);
    if (status) query = query.eq('status', status);
    const rows = check(await query);
    const ids = [...new Set(rows.map((r) => r.sale_id).filter(Boolean))];
    const saleNumbers = {};
    if (ids.length) check(await sb.from('sales').select('id, number').in('id', ids)).forEach((s) => { saleNumbers[s.id] = s.number; });
    return { rows, saleNumbers };
  }, [ready, from, to, status]);

  async function openNew(saleNumber = '') {
    try {
      const [customers, products] = await Promise.all([
        sb.from('customers').select('id, name, nit, address').order('name').then(check),
        sb.from('products').select('id, name, price').eq('active', true).order('name').then(check)
      ]);
      const res = await openModal((close) => <NewInvoice customers={customers} products={products} saleNumber={saleNumber} close={close} />);
      if (res) {
        toast(`Factura ${invNo(res)} emitida.`);
        await reload();
        await invoicePdf(res.id);
      }
    } catch (e) { showError(e); }
  }

  // Facturar una venta desde la pantalla de Ventas (#/facturas?venta=123)
  useEffect(() => {
    const venta = params.get('venta');
    if (!venta) { handled.current = null; return; }
    if (ready && canIssue() && handled.current !== venta) {
      handled.current = venta;
      setParams({}, { replace: true });
      openNew(venta);
    }
  });

  if (ready === null) return <Loading />;
  if (!ready) {
    return (
      <div className="card alert" style={{ maxWidth: 720 }}>Las facturas todavía no están listas en la base de datos.{' '}
        {is('admin') ? <>Ejecuta <span className="mono">supabase/migracion-02-facturas.sql</span> en el SQL Editor de Supabase y recarga esta página.</> : 'Avisa al administrador para que termine la configuración.'}
      </div>
    );
  }

  const sn = data?.saleNumbers || {};
  const columns = [
    { key: 'number', label: 'Factura', render: (r) => <span className="mono">{invNo(r)}</span>, export: invNo },
    { key: 'issue_date', label: 'Fecha', render: (r) => fmtDate(r.issue_date), export: (r) => fmtDate(r.issue_date) },
    { key: 'customer_name', label: 'Cliente', render: (r) => <>{r.customer_name} <span className="muted small">{r.customer_nit}</span></>, export: (r) => r.customer_name },
    { key: 'customer_nit', label: 'NIT', hidden: true },
    { key: 'sale', label: 'Venta', render: (r) => (r.sale_id ? <span className="mono">#{sn[r.sale_id] ?? ''}</span> : <span className="muted small">Manual</span>), export: (r) => (r.sale_id ? sn[r.sale_id] : '') },
    { key: 'status', label: 'Estado', render: (r) => <Tag kind={r.status === 'anulada' ? 'danger' : 'success'}>{r.status}</Tag>, export: (r) => r.status },
    { key: 'fel_status', label: 'SAT', render: (r) => <Tag kind={r.fel_status === 'certificada' ? 'success' : ''}>{r.fel_status === 'certificada' ? 'certificada' : 'sin certificar'}</Tag>, export: (r) => r.fel_status },
    { key: 'tax', label: settings?.tax_name || 'IVA', num: true, render: (r) => money(r.tax), export: (r) => Number(r.tax) },
    { key: 'total', label: 'Total', num: true, render: (r) => <strong>{money(r.total)}</strong>, export: (r) => Number(r.total) }
  ];
  const t = q.trim().toLowerCase();
  const rows = (data?.rows || []).filter((r) => !t || invNo(r).toLowerCase().includes(t) || String(r.number).includes(t)
    || r.customer_name.toLowerCase().includes(t) || String(r.customer_nit).toLowerCase().includes(t));
  const ok = rows.filter((r) => r.status === 'emitida');

  async function voidInvoice(r) {
    const done = await sensitiveAction({
      action: 'anular_factura', entity: 'invoices', entityId: r.id,
      summary: `Anular la factura ${invNo(r)} de ${r.customer_name} por ${money(r.total)}`,
      run: async () => { check(await sb.rpc('void_invoice', { p_id: r.id, p_reason: 'Anulada por administrador' })); }
    });
    if (done) { toast('Factura anulada.'); await reload(); }
  }

  return (
    <>
      {canIssue() && <PageActions><button className="btn btn-primary" data-new onClick={() => openNew()}>Nueva factura</button></PageActions>}
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar por número, cliente o NIT" data-q value={term} onChange={(e) => setTerm(e.target.value)} />
        <input type="date" data-from value={from} title="Desde" onChange={(e) => setFrom(e.target.value)} />
        <input type="date" data-to value={to} title="Hasta" onChange={(e) => setTo(e.target.value)} />
        <select data-status value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas</option><option value="emitida">Emitidas</option><option value="anulada">Anuladas</option>
        </select>
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: 'Facturas', columns, rows })} />
      </div>
      <div className="grid grid-3" data-sum>
        <Stat label="Facturas emitidas" value={ok.length} />
        <Stat label="Total facturado" value={money(ok.reduce((s, r) => s + Number(r.total), 0))} />
        <Stat label={`${settings?.tax_name || 'IVA'} facturado`} value={money(ok.reduce((s, r) => s + Number(r.tax), 0))} />
      </div>
      <div data-list>
        {!data ? <Loading /> : (
          <Table columns={columns} rows={rows} empty="No hay facturas en este periodo."
            actions={(r) => (
              <>
                <button className="btn btn-sm" data-act="pdf" onClick={() => invoicePdf(r.id).catch(showError)}>PDF</button>{' '}
                <button className="btn btn-sm" data-act="print" onClick={() => invoicePdf(r.id, { mode: 'print' }).catch(showError)}>Imprimir</button>{' '}
                {r.status === 'emitida' && canIssue() && <button className="btn btn-sm btn-danger" data-act="anular" onClick={() => voidInvoice(r).catch(showError)}>Anular</button>}
              </>
            )} />
        )}
      </div>
    </>
  );
}

const emptyLine = () => ({ product_id: null, description: '', quantity: 1, unit_price: 0, discount: 0 });

function NewInvoice({ customers, products, saleNumber, close }) {
  const s = state.settings;
  const [saleNo, setSaleNo] = useState(saleNumber);
  const [saleId, setSaleId] = useState(null);
  const [info, setInfo] = useState('O llena los productos a mano.');
  const [lines, setLines] = useState([emptyLine()]);
  const [cust, setCust] = useState({ id: '', nit: 'CF', name: 'Consumidor final', address: 'Ciudad' });
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const locked = !!saleId;

  const sub = lines.reduce((a, l) => a + Number(l.quantity || 0) * Number(l.unit_price || 0), 0);
  const disc = lines.reduce((a, l) => a + Number(l.discount || 0), 0);
  const rate = Number(s.tax_rate || 0) / 100;
  const base = round2(sub - disc);
  const tax = s.prices_include_tax ? round2(base - base / (1 + rate)) : round2(base * rate);
  const total = s.prices_include_tax ? base : round2(base + tax);

  const setLine = (i, patch) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  function onDescription(i, value) {
    const p = products.find((x) => x.name === value);
    setLine(i, p ? { description: value, product_id: p.id, unit_price: Number(p.price) } : { description: value, product_id: null });
  }
  function pickCustomer(id) {
    const c = customers.find((x) => x.id === Number(id));
    setCust({ id, nit: c ? (c.nit || 'CF') : 'CF', name: c ? c.name : 'Consumidor final', address: c ? (c.address || 'Ciudad') : 'Ciudad' });
  }

  async function loadSale(n = saleNo) {
    const num = Number(n);
    if (!num) { setSaleId(null); setInfo('O llena los productos a mano.'); return; }
    const sale = check(await sb.from('sales').select('*, sale_items(*)').eq('number', num).maybeSingle());
    if (!sale) { setInfo(`No existe la venta #${num}.`); return; }
    if (sale.status === 'anulada') { setInfo(`La venta #${num} está anulada y no se puede facturar.`); return; }
    const prev = check(await sb.from('invoices').select('series, number').eq('sale_id', sale.id).eq('status', 'emitida').maybeSingle());
    if (prev) { setInfo(`La venta #${num} ya tiene la factura ${invNo(prev)}.`); return; }
    setSaleId(sale.id);
    setLines([...sale.sale_items].sort((a, b) => a.id - b.id).map((i) => ({
      product_id: i.product_id, description: i.product_name, quantity: Number(i.quantity), unit_price: Number(i.unit_price), discount: Number(i.discount)
    })));
    const c = customers.find((x) => x.id === sale.customer_id);
    setCust({ id: c ? String(c.id) : '', nit: sale.customer_nit || 'CF', name: sale.customer_name || 'Consumidor final', address: c?.address || 'Ciudad' });
    setInfo(`Venta #${num} del ${fmtDate(sale.created_at, true)} por ${money(sale.total)}.`);
  }
  useEffect(() => { if (saleNumber) loadSale(saleNumber).catch(showError); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function emit() {
    const bad = [...formRef.current.querySelectorAll('input')].find((el) => !el.checkValidity());
    if (bad) { bad.reportValidity(); return; }
    const valid = lines.filter((l) => l.description.trim() && Number(l.quantity) > 0);
    if (!valid.length) { toast('Agrega al menos un producto con cantidad.', 'error'); return; }
    if (valid.some((l) => Number(l.discount) > Number(l.quantity) * Number(l.unit_price))) { toast('Un descuento es mayor que el total de su línea.', 'error'); return; }
    setBusy(true);
    try {
      const res = check(await sb.rpc('create_invoice', { p: {
        sale_id: saleId, customer_id: cust.id ? Number(cust.id) : null,
        customer_nit: cust.nit.trim().toUpperCase(), customer_name: cust.name.trim(), customer_address: cust.address.trim(),
        issue_date: date, notes: notes.trim(),
        items: valid.map((l) => ({ product_id: l.product_id, description: l.description.trim(), quantity: Number(l.quantity), unit_price: Number(l.unit_price), discount: Number(l.discount || 0) }))
      } }));
      close(res);
    } catch (e) { showError(e); setBusy(false); }
  }

  return (
    <Modal title="Nueva factura" wide onClose={() => close(null)}
      footer={<><button className="btn" onClick={() => close(null)}>Cancelar</button><button className="btn btn-primary" data-emit disabled={busy} onClick={emit}>Emitir factura</button></>}>
      <div ref={formRef} className="grid">
        <div className="toolbar">
          <label className="field" style={{ maxWidth: 220 }}><span>Facturar una venta (No.)</span>
            <input type="number" min="1" data-sale value={saleNo} placeholder="Ej. 125" onChange={(e) => setSaleNo(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); loadSale().catch(showError); } }} />
          </label>
          <button className="btn" type="button" data-load-sale style={{ alignSelf: 'end' }} onClick={() => loadSale().catch(showError)}>Cargar venta</button>
          <span className="small muted" style={{ alignSelf: 'end' }} data-sale-info>{info}</span>
        </div>
        <div className="form-grid">
          <label className="field full"><span>Cliente registrado</span>
            <select data-customer value={cust.id} onChange={(e) => pickCustomer(e.target.value)}>
              <option value="">Consumidor final o escribir a mano</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.nit || 'CF'}</option>)}
            </select>
          </label>
          <label className="field"><span>NIT *</span><input name="customer_nit" value={cust.nit} required autoComplete="off" onChange={(e) => setCust({ ...cust, nit: e.target.value })} /></label>
          <label className="field"><span>Nombre *</span><input name="customer_name" value={cust.name} required autoComplete="off" onChange={(e) => setCust({ ...cust, name: e.target.value })} /></label>
          <label className="field"><span>Dirección</span><input name="customer_address" value={cust.address} autoComplete="off" onChange={(e) => setCust({ ...cust, address: e.target.value })} /></label>
          <label className="field"><span>Fecha</span><input name="issue_date" type="date" value={date} required onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <datalist id="inv-products">{products.map((p) => <option key={p.id} value={p.name} />)}</datalist>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Descripción</th><th className="num" style={{ width: 90 }}>Cant.</th><th className="num" style={{ width: 120 }}>Precio</th><th className="num" style={{ width: 110 }}>Descuento</th><th className="num" style={{ width: 110 }}>Total</th><th /></tr></thead>
            <tbody data-lines>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td><input data-f="description" list="inv-products" value={l.description} readOnly={locked} required autoComplete="off" style={{ width: '100%' }} onChange={(e) => onDescription(i, e.target.value)} /></td>
                  <td className="num"><input data-f="quantity" type="number" min="0.01" step="0.01" value={l.quantity} readOnly={locked} style={{ width: 80 }} onChange={(e) => setLine(i, { quantity: e.target.value })} /></td>
                  <td className="num"><input data-f="unit_price" type="number" min="0" step="0.01" value={l.unit_price} readOnly={locked} style={{ width: 110 }} onChange={(e) => setLine(i, { unit_price: e.target.value })} /></td>
                  <td className="num"><input data-f="discount" type="number" min="0" step="0.01" value={l.discount} readOnly={locked} style={{ width: 100 }} onChange={(e) => setLine(i, { discount: e.target.value })} /></td>
                  <td className="num mono">{money(Number(l.quantity) * Number(l.unit_price) - Number(l.discount))}</td>
                  <td>{!locked && lines.length > 1 && <button className="btn btn-sm btn-ghost" type="button" data-del onClick={() => setLines(lines.filter((_, j) => j !== i))}>Quitar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="toolbar">
          {!locked && <button className="btn btn-sm" type="button" data-add-line onClick={() => setLines([...lines, emptyLine()])}>Agregar línea</button>}
          <span className="spacer" />
          <div data-totals className="right">
            <div className="small muted">{s.tax_name} {s.prices_include_tax ? 'incluido' : ''}: <span className="mono">{money(tax)}</span></div>
            <div><strong>Total: <span className="mono">{money(total)}</span></strong></div>
          </div>
        </div>
        <label className="field"><span>Observaciones de esta factura</span><input name="notes" autoComplete="off" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      </div>
    </Modal>
  );
}
