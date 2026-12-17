// Historial y auditoría: quién cambió qué y cuándo
import { sb, check } from '../supabase.js?v=mxrzijro';
import { esc, fmtDate, tag, tableHtml, modal, debounce, showError, today } from '../ui.js?v=mxrzijro';
import { exportButtons, bindExport } from '../export.js?v=mxrzijro';

export const ENTITY_LABEL = {
  products: 'Productos', categories: 'Categorías', brands: 'Marcas', customers: 'Clientes', suppliers: 'Proveedores',
  purchases: 'Compras', cash_sessions: 'Caja', promotions: 'Promociones', sales: 'Ventas', expenses: 'Gastos',
  returns: 'Devoluciones', business_settings: 'Configuración', profiles: 'Usuarios', approval_requests: 'Autorizaciones', respaldo: 'Copias de seguridad'
};
const KIND = { crear: 'success', modificar: '', eliminar: 'danger', restaurar: 'warning' };

function changes(r) {
  if (r.action !== 'modificar' || !r.old_data || !r.new_data) return '';
  return Object.keys(r.new_data).filter((k) => !['updated_at'].includes(k) && JSON.stringify(r.old_data[k]) !== JSON.stringify(r.new_data[k])).join(', ');
}
function label(r) {
  const d = r.new_data || r.old_data || {};
  return d.name || d.full_name || d.description || (d.number ? `#${d.number}` : '') || d.invoice_number || '';
}

export async function render(root) {
  const start = new Date(); start.setDate(start.getDate() - 7);
  root.innerHTML = `
    <p class="muted small">Cada alta, cambio, anulación o eliminación queda registrada automáticamente en la base de datos. No se puede editar ni borrar desde la aplicación.</p>
    <div class="toolbar">
      <input type="search" class="grow" placeholder="Buscar usuario, registro o campo" data-q>
      <select data-ent><option value="">Todas las secciones</option>${Object.entries(ENTITY_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select data-act><option value="">Todas las acciones</option><option value="crear">Crear</option><option value="modificar">Modificar</option><option value="eliminar">Eliminar</option><option value="restaurar">Restaurar</option></select>
      <input type="date" data-from value="${start.toISOString().slice(0, 10)}"><input type="date" data-to value="${today()}">
      <span class="spacer"></span>${exportButtons()}
    </div>
    <div data-list><div class="loading">Cargando…</div></div>`;
  let rows = [];
  const columns = [
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'user_email', label: 'Usuario', render: (r) => esc(r.user_email || 'Sistema'), export: (r) => r.user_email || 'Sistema' },
    { key: 'action', label: 'Acción', render: (r) => tag(r.action, KIND[r.action]) },
    { key: 'entity', label: 'Sección', render: (r) => esc(ENTITY_LABEL[r.entity] || r.entity), export: (r) => ENTITY_LABEL[r.entity] || r.entity },
    { key: 'record', label: 'Registro', render: (r) => esc(label(r) || `#${r.entity_id || ''}`), export: (r) => label(r) || r.entity_id },
    { key: 'fields', label: 'Campos cambiados', render: (r) => `<span class="small muted">${esc(changes(r))}</span>`, export: changes }
  ];
  const filtered = () => {
    const t = root.querySelector('[data-q]').value.trim().toLowerCase();
    return rows.filter((r) => !t || [r.user_email, label(r), changes(r)].some((v) => String(v || '').toLowerCase().includes(t)));
  };
  function draw() {
    const data = filtered();
    const list = root.querySelector('[data-list]');
    list.innerHTML = tableHtml(columns, data, { empty: 'Sin registros con estos filtros.', actions: () => '<button class="btn btn-sm" data-see>Ver</button>' });
    list.querySelectorAll('[data-see]').forEach((b) => b.addEventListener('click', () => {
      const r = data[Number(b.closest('tr').dataset.i)];
      const keys = [...new Set([...Object.keys(r.old_data || {}), ...Object.keys(r.new_data || {})])];
      modal({
        title: `${r.action} · ${ENTITY_LABEL[r.entity] || r.entity}`, wide: true,
        body: `<p class="small muted">${fmtDate(r.created_at, true)} · ${esc(r.user_email || 'Sistema')}</p>
          ${tableHtml([{ key: 'k', label: 'Campo' }, { key: 'o', label: 'Antes' }, { key: 'n', label: 'Después' }],
            keys.map((k) => ({ k, o: fmt(r.old_data?.[k]), n: fmt(r.new_data?.[k]), changed: JSON.stringify(r.old_data?.[k]) !== JSON.stringify(r.new_data?.[k]) }))
              .map((x) => ({ ...x, k: x.changed && r.action === 'modificar' ? `● ${x.k}` : x.k })))}`
      });
    }));
  }
  const fmt = (v) => (v === undefined ? '' : v === null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  async function load() {
    if (!root.isConnected) return;
    let q = sb.from('audit_log').select('*').order('created_at', { ascending: false }).limit(3000);
    const ent = root.querySelector('[data-ent]').value, act = root.querySelector('[data-act]').value;
    const from = root.querySelector('[data-from]').value, to = root.querySelector('[data-to]').value;
    if (ent) q = q.eq('entity', ent);
    if (act) q = q.eq('action', act);
    if (from) q = q.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) q = q.lte('created_at', new Date(to + 'T23:59:59').toISOString());
    rows = check(await q);
    draw();
  }
  root.querySelector('[data-q]').addEventListener('input', debounce(draw, 150));
  ['[data-ent]', '[data-act]', '[data-from]', '[data-to]'].forEach((s) => root.querySelector(s).addEventListener('change', () => load().catch(showError)));
  bindExport(root, () => ({ title: 'Auditoría', columns, rows: filtered() }));
  await load();
}
