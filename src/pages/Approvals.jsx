// Autorizaciones de acciones sensibles
import { sb, check } from '../lib/supabase.js';
import { state } from '../lib/state.js';
import { fmtDate, money } from '../lib/format.js';
import { toast, showError } from '../lib/feedback.js';
import { profilesMap } from '../lib/data.js';
import { refreshBadges } from '../lib/auth.js';
import { useLoad } from '../lib/hooks.js';
import { confirmDialog } from '../components/FeedbackHost.jsx';
import { Table, Tag, Loading } from '../components/Table.jsx';

const ACTION_LABEL = { eliminar: 'Eliminar', anular_venta: 'Anular venta', anular_factura: 'Anular factura', desactivar: 'Desactivar usuario' };

// Tablas que se pueden eliminar con una solicitud, y cómo se llama cada registro
const DELETABLE = {
  customers: ['Cliente', 'name'], suppliers: ['Proveedor', 'name'], expenses: ['Gasto', 'description'], products: ['Producto', 'name'],
  promotions: ['Promoción', 'name'], categories: ['Categoría', 'name'], brands: ['Marca', 'name']
};

// El detalle lo escribe quien pide. Para no aprobar a ciegas, se muestra el registro real al que apunta la solicitud.
async function loadTargets(rows) {
  const out = {};
  const byEntity = {};
  for (const r of rows) (byEntity[r.entity] ||= []).push(r.entity_id);
  await Promise.all(Object.entries(byEntity).map(async ([entity, ids]) => {
    let fields = null;
    if (entity === 'sales') fields = 'id, number, total, status';
    else if (entity === 'invoices') fields = 'id, series, number, customer_name, total, status';
    else if (entity === 'profiles') fields = 'id, full_name, email, role, active';
    else if (DELETABLE[entity]) fields = `id, ${DELETABLE[entity][1]}`;
    if (!fields) return;
    const { data } = await sb.from(entity).select(fields).in('id', ids);
    for (const x of data || []) out[`${entity}:${x.id}`] = x;
  }));
  return out;
}

function describeTarget(req, x) {
  if (!x) return null;
  if (req.entity === 'sales') return `Venta #${x.number} por ${money(x.total)}${x.status === 'anulada' ? ' (ya anulada)' : ''}`;
  if (req.entity === 'invoices') return `Factura ${x.series}-${String(x.number).padStart(6, '0')} de ${x.customer_name} por ${money(x.total)}${x.status === 'anulada' ? ' (ya anulada)' : ''}`;
  if (req.entity === 'profiles') return `Usuario ${x.full_name} (${x.email})${x.active ? '' : ' (ya inactivo)'}`;
  const [label, key] = DELETABLE[req.entity];
  return `${label}: ${x[key] || '#' + x.id}`;
}

// Ejecuta la acción aprobada
async function execute(req) {
  if (req.action === 'anular_venta') {
    check(await sb.rpc('void_sale', { p_sale_id: Number(req.entity_id), p_reason: req.payload?.reason || 'Autorizada' }));
  } else if (req.action === 'anular_factura') {
    check(await sb.rpc('void_invoice', { p_id: Number(req.entity_id), p_reason: req.payload?.reason || 'Autorizada' }));
  } else if (req.action === 'eliminar' && DELETABLE[req.entity]) {
    check(await sb.from(req.entity).delete().eq('id', req.entity_id));
  } else if (req.action === 'desactivar') {
    check(await sb.from('profiles').update({ active: false }).eq('id', req.entity_id));
  } else throw new Error('Acción desconocida');
}

export default function Approvals() {
  const { data, reload } = useLoad(async () => {
    const [users, rows] = await Promise.all([
      profilesMap(),
      sb.from('approval_requests').select('*').order('created_at', { ascending: false }).limit(500).then(check)
    ]);
    const targets = await loadTargets(rows.filter((r) => r.status === 'pendiente'));
    return { users, rows, targets };
  }, []);
  if (!data) return <Loading />;
  const { users, rows, targets } = data;
  const target = (r) => targets[`${r.entity}:${r.entity_id}`];
  const pending = rows.filter((r) => r.status === 'pendiente');
  const done = rows.filter((r) => r.status !== 'pendiente');
  const cols = [
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true) },
    { key: 'requested_by', label: 'Solicitó', render: (r) => users[r.requested_by] || '' },
    { key: 'action', label: 'Acción', render: (r) => ACTION_LABEL[r.action] || r.action },
    { key: 'summary', label: 'Detalle' },
    { key: 'reason', label: 'Motivo', render: (r) => r.payload?.reason || '' }
  ];

  async function resolve(req, approve) {
    try {
      if (!(await confirmDialog(`${approve ? 'Aprobar' : 'Rechazar'}: ${ACTION_LABEL[req.action] || req.action}. ${describeTarget(req, target(req)) || req.summary}`, { okText: approve ? 'Aprobar' : 'Rechazar', danger: !approve }))) return;
      if (approve) await execute(req);
      check(await sb.from('approval_requests').update({ status: approve ? 'aprobada' : 'rechazada', resolved_by: state.profile.id, resolved_at: new Date().toISOString() }).eq('id', req.id));
      toast(approve ? 'Solicitud aprobada y acción ejecutada.' : 'Solicitud rechazada.');
      refreshBadges();
      await reload();
    } catch (e) { showError(e); }
  }

  return (
    <>
      <p className="muted small">Cuando alguien que no es administrador intenta eliminar, anular o modificar algo importante, la solicitud llega aquí. Al aprobarla, la acción se ejecuta.</p>
      <div className="card"><div className="card-head"><h3>Pendientes</h3></div>
        <Table rows={pending} empty="No hay solicitudes pendientes."
          columns={[...cols, { key: 'target', label: 'Se aplicará a', render: (r) => describeTarget(r, target(r)) || <Tag kind="danger">El registro ya no existe</Tag> }]}
          actions={(r) => <><button className="btn btn-sm btn-primary" data-ok disabled={!target(r)} onClick={() => resolve(r, true)}>Aprobar</button> <button className="btn btn-sm btn-danger" data-no onClick={() => resolve(r, false)}>Rechazar</button></>} />
      </div>
      <div className="card"><div className="card-head"><h3>Resueltas</h3></div>
        <Table rows={done} empty="Todavía no hay solicitudes resueltas." columns={[...cols,
          { key: 'status', label: 'Resultado', render: (r) => <Tag kind={r.status === 'aprobada' ? 'success' : 'danger'}>{r.status}</Tag> },
          { key: 'resolved_by', label: 'Resolvió', render: (r) => <>{users[r.resolved_by] || ''} <span className="muted small">{fmtDate(r.resolved_at, true)}</span></> }
        ]} />
      </div>
    </>
  );
}
