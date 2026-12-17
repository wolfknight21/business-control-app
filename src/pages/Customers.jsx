// Clientes con historial de compras
import { sb, check } from '../lib/supabase.js';
import { money, fmtDate } from '../lib/format.js';
import { openModal, showError } from '../lib/feedback.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Modal } from '../components/Modal.jsx';
import { Table, Tag, Stat } from '../components/Table.jsx';

export default function Customers() {
  return (
    <CrudPage table="customers" title="Clientes" singular="cliente" newLabel="Nuevo cliente" order="name" ascending
      columns={[
        { key: 'name', label: 'Cliente', render: (r) => <strong>{r.name}</strong>, export: (r) => r.name },
        { key: 'nit', label: 'NIT' },
        { key: 'phone', label: 'Teléfono' },
        { key: 'email', label: 'Correo' },
        { key: 'address', label: 'Dirección' }
      ]}
      fields={[
        { name: 'name', label: 'Nombre', required: true, full: true },
        { name: 'nit', label: 'NIT', default: 'CF' },
        { name: 'phone', label: 'Teléfono' },
        { name: 'email', label: 'Correo', type: 'email' },
        { name: 'address', label: 'Dirección' },
        { name: 'notes', label: 'Notas', type: 'textarea', full: true }
      ]}
      extraActions={(r) => <button className="btn btn-sm" data-act="history" onClick={() => showHistory(r).catch(showError)}>Historial</button>} />
  );
}

async function showHistory(c) {
  const sales = check(await sb.from('sales').select('id, number, created_at, total, status, payment_method').eq('customer_id', c.id).order('created_at', { ascending: false }));
  const valid = sales.filter((s) => s.status === 'completada');
  const total = valid.reduce((s, x) => s + Number(x.total), 0);
  openModal((close) => (
    <Modal title={`Historial de ${c.name}`} wide onClose={close}>
      <div className="grid grid-3">
        <Stat label="Compras" value={valid.length} />
        <Stat label="Total comprado" value={money(total)} />
        <div className="card stat"><span className="label-caps">Última compra</span><span className="stat-value small">{valid[0] ? fmtDate(valid[0].created_at) : '—'}</span></div>
      </div>
      <Table rows={sales} empty="Este cliente todavía no tiene compras." columns={[
        { key: 'number', label: 'Venta', render: (r) => `#${r.number}` },
        { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true) },
        { key: 'payment_method', label: 'Pago' },
        { key: 'status', label: 'Estado', render: (r) => <Tag kind={r.status === 'anulada' ? 'danger' : 'success'}>{r.status}</Tag> },
        { key: 'total', label: 'Total', num: true, render: (r) => money(r.total) }
      ]} />
    </Modal>
  ));
}
