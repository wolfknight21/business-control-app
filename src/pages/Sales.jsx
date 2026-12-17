// Historial de ventas: consulta, comprobante, factura y anulación
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sb, check } from '../lib/supabase.js';
import { money, fmtDate, today } from '../lib/format.js';
import { toast, showError } from '../lib/feedback.js';
import { profilesMap, sensitiveAction } from '../lib/data.js';
import { is } from '../lib/state.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { invoicePdf } from '../lib/invoice-pdf.js';
import { Table, Tag, Stat, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';
import { showReceipt } from '../components/Receipt.jsx';

export default function Sales() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const q = useDebounced(term);
  const [from, setFrom] = useState(today().slice(0, 8) + '01');
  const [to, setTo] = useState(today());
  const [status, setStatus] = useState('');
  const canInvoice = is('admin', 'supervisor', 'cajero');
  const { data: users } = useLoad(profilesMap, []);
  const { data, reload } = useLoad(async () => {
    let query = sb.from('sales').select('*').order('created_at', { ascending: false }).limit(3000);
    if (from) query = query.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) query = query.lte('created_at', new Date(to + 'T23:59:59').toISOString());
    if (status) query = query.eq('status', status);
    const rows = check(await query);
    // Ventas que ya tienen factura (si el módulo de facturas está instalado)
    const invoiced = {};
    if (canInvoice && rows.length) {
      const { data: inv } = await sb.from('invoices').select('id, sale_id').eq('status', 'emitida').not('sale_id', 'is', null).in('sale_id', rows.slice(0, 300).map((r) => r.id));
      (inv || []).forEach((i) => { invoiced[i.sale_id] = i.id; });
    }
    return { rows, invoiced };
  }, [from, to, status]);

  const u = users || {};
  const columns = [
    { key: 'number', label: 'No.', render: (r) => <span className="mono">#{r.number}</span>, export: (r) => r.number },
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'customer_name', label: 'Cliente', render: (r) => <>{r.customer_name} <span className="muted small">{r.customer_nit}</span></>, export: (r) => r.customer_name },
    { key: 'customer_nit', label: 'NIT', hidden: true },
    { key: 'user', label: 'Atendió', render: (r) => u[r.user_id] || '', export: (r) => u[r.user_id] || '' },
    { key: 'payment_method', label: 'Pago' },
    { key: 'status', label: 'Estado', render: (r) => <Tag kind={r.status === 'anulada' ? 'danger' : 'success'}>{r.status}</Tag>, export: (r) => r.status },
    { key: 'discount', label: 'Descuento', num: true, render: (r) => money(r.discount), export: (r) => Number(r.discount) },
    { key: 'total', label: 'Total', num: true, render: (r) => <strong>{money(r.total)}</strong>, export: (r) => Number(r.total) },
    { key: 'cost_total', label: 'Costo', hidden: true, export: (r) => Number(r.cost_total) }
  ];
  const t = q.trim().toLowerCase();
  const rows = (data?.rows || []).filter((r) => !t || String(r.number).includes(t) || r.customer_name.toLowerCase().includes(t) || String(r.customer_nit).toLowerCase().includes(t));
  const ok = rows.filter((r) => r.status === 'completada');
  const total = ok.reduce((s, r) => s + Number(r.total), 0);

  async function voidSale(r) {
    const done = await sensitiveAction({
      action: 'anular_venta', entity: 'sales', entityId: r.id,
      summary: `Anular la venta #${r.number} por ${money(r.total)}`,
      run: async () => { check(await sb.rpc('void_sale', { p_sale_id: r.id, p_reason: 'Anulada por administrador' })); }
    });
    if (done) { toast('Venta anulada. Las existencias regresaron al inventario.'); await reload(); }
  }

  return (
    <>
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar por número, cliente o NIT" data-q value={term} onChange={(e) => setTerm(e.target.value)} />
        <input type="date" data-from value={from} title="Desde" onChange={(e) => setFrom(e.target.value)} />
        <input type="date" data-to value={to} title="Hasta" onChange={(e) => setTo(e.target.value)} />
        <select data-status value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas</option><option value="completada">Completadas</option><option value="anulada">Anuladas</option>
        </select>
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: 'Ventas', columns, rows })} />
      </div>
      <div className="grid grid-3" data-sum>
        <Stat label="Ventas" value={ok.length} />
        <Stat label="Total vendido" value={money(total)} />
        <Stat label="Ticket promedio" value={money(ok.length ? total / ok.length : 0)} />
      </div>
      <div data-list>
        {!data ? <Loading /> : (
          <Table columns={columns} rows={rows} empty="No hay ventas en este periodo."
            actions={(r) => (
              <>
                <button className="btn btn-sm" data-act="ver" onClick={() => showReceipt(r.id).catch(showError)}>Comprobante</button>{' '}
                {r.status === 'completada' && canInvoice && (
                  <button className="btn btn-sm" data-act="facturar" onClick={() => (data.invoiced[r.id]
                    ? invoicePdf(data.invoiced[r.id], { mode: 'print' }).catch(showError)
                    : navigate(`/facturas?venta=${r.number}`))}>
                    {data.invoiced[r.id] ? 'Ver factura' : 'Facturar'}
                  </button>
                )}{' '}
                {r.status === 'completada' && <button className="btn btn-sm btn-danger" data-act="anular" onClick={() => voidSale(r).catch(showError)}>Anular</button>}
              </>
            )} />
        )}
      </div>
    </>
  );
}
