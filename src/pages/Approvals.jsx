// Autorizaciones de acciones sensibles
import { sb, check } from '../lib/supabase.js';
import { state } from '../lib/state.js';
import { fmtDate } from '../lib/format.js';
import { toast, showError } from '../lib/feedback.js';
import { profilesMap } from '../lib/data.js';
import { refreshBadges } from '../lib/auth.js';
import { useLoad } from '../lib/hooks.js';
import { confirmDialog } from '../components/FeedbackHost.jsx';
import { Table, Tag, Loading } from '../components/Table.jsx';

const ACTION_LABEL = { eliminar: 'Eliminar', anular_venta: 'Anular venta', anular_factura: 'Anular factura', desactivar: 'Desactivar usuario' };

// Ejecuta la acción aprobada
async function execute(req) {
  if (req.action === 'anular_venta') {
    check(await sb.rpc('void_sale', { p_sale_id: Number(req.entity_id), p_reason: req.payload?.reason || 'Autorizada' }));
  } else if (req.action === 'anular_factura') {
    check(await sb.rpc('void_invoice', { p_id: Number(req.entity_id), p_reason: req.payload?.reason || 'Autorizada' }));
  } else if (req.action === 'eliminar') {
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
    return { users, rows };
  }, []);
  if (!data) return <Loading />;
  const { users, rows } = data;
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
      if (!(await confirmDialog(`${approve ? 'Aprobar' : 'Rechazar'}: ${req.summary}`, { okText: approve ? 'Aprobar' : 'Rechazar', danger: !approve }))) return;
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
        <Table columns={cols} rows={pending} empty="No hay solicitudes pendientes."
          actions={(r) => <><button className="btn btn-sm btn-primary" data-ok onClick={() => resolve(r, true)}>Aprobar</button> <button className="btn btn-sm btn-danger" data-no onClick={() => resolve(r, false)}>Rechazar</button></>} />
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
