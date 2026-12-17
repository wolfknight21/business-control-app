// Autorizaciones de acciones sensibles
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { state } from '../state.js?v=mxrzm7hl';
import { esc, fmtDate, tag, tableHtml, confirmDialog, toast, showError } from '../ui.js?v=mxrzm7hl';
import { profilesMap } from '../data.js?v=mxrzm7hl';
import { refreshBadges } from '../app.js?v=mxrzm7hl';

const ACTION_LABEL = { eliminar: 'Eliminar', anular_venta: 'Anular venta', desactivar: 'Desactivar usuario', anular_factura: 'Anular factura' };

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

export async function render(root) {
  const users = await profilesMap();
  async function draw() {
    const rows = check(await sb.from('approval_requests').select('*').order('created_at', { ascending: false }).limit(500));
    const pending = rows.filter((r) => r.status === 'pendiente');
    const done = rows.filter((r) => r.status !== 'pendiente');
    const cols = [
      { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true) },
      { key: 'requested_by', label: 'Solicitó', render: (r) => esc(users[r.requested_by] || '') },
      { key: 'action', label: 'Acción', render: (r) => esc(ACTION_LABEL[r.action] || r.action) },
      { key: 'summary', label: 'Detalle' },
      { key: 'reason', label: 'Motivo', render: (r) => esc(r.payload?.reason || '') }
    ];
    root.innerHTML = `
      <p class="muted small">Cuando alguien que no es administrador intenta eliminar, anular o modificar algo importante, la solicitud llega aquí. Al aprobarla, la acción se ejecuta.</p>
      <div class="card"><div class="card-head"><h3>Pendientes</h3></div>
        ${tableHtml(cols, pending, { empty: 'No hay solicitudes pendientes.', actions: () => '<button class="btn btn-sm btn-primary" data-ok>Aprobar</button> <button class="btn btn-sm btn-danger" data-no>Rechazar</button>' })}
      </div>
      <div class="card"><div class="card-head"><h3>Resueltas</h3></div>
        ${tableHtml([...cols,
          { key: 'status', label: 'Resultado', render: (r) => tag(r.status, r.status === 'aprobada' ? 'success' : 'danger') },
          { key: 'resolved_by', label: 'Resolvió', render: (r) => `${esc(users[r.resolved_by] || '')} <span class="muted small">${fmtDate(r.resolved_at, true)}</span>` }
        ], done, { empty: 'Todavía no hay solicitudes resueltas.' })}
      </div>`;
    root.querySelectorAll('[data-ok], [data-no]').forEach((b) => b.addEventListener('click', async () => {
      const req = pending[Number(b.closest('tr').dataset.i)];
      const approve = b.hasAttribute('data-ok');
      try {
        if (!(await confirmDialog(`${approve ? 'Aprobar' : 'Rechazar'}: ${req.summary}`, { okText: approve ? 'Aprobar' : 'Rechazar', danger: !approve }))) return;
        if (approve) await execute(req);
        check(await sb.from('approval_requests').update({ status: approve ? 'aprobada' : 'rechazada', resolved_by: state.profile.id, resolved_at: new Date().toISOString() }).eq('id', req.id));
        toast(approve ? 'Solicitud aprobada y acción ejecutada.' : 'Solicitud rechazada.');
        refreshBadges();
        await draw();
      } catch (e) { showError(e); }
    }));
  }
  await draw();
}
