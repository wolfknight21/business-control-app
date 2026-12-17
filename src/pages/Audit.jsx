// Historial y auditoría: quién cambió qué y cuándo
import { useState } from 'react';
import { sb, check } from '../lib/supabase.js';
import { fmtDate, today, toISODate } from '../lib/format.js';
import { openModal } from '../lib/feedback.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { Table, Tag, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';
import { Modal } from '../components/Modal.jsx';

export const ENTITY_LABEL = {
  products: 'Productos', categories: 'Categorías', brands: 'Marcas', customers: 'Clientes', suppliers: 'Proveedores',
  purchases: 'Compras', cash_sessions: 'Caja', promotions: 'Promociones', sales: 'Ventas', invoices: 'Facturas', expenses: 'Gastos',
  returns: 'Devoluciones', business_settings: 'Configuración', profiles: 'Usuarios', approval_requests: 'Autorizaciones', respaldo: 'Copias de seguridad'
};
const KIND = { crear: 'success', modificar: '', eliminar: 'danger', restaurar: 'warning' };

function changes(r) {
  if (r.action !== 'modificar' || !r.old_data || !r.new_data) return '';
  return Object.keys(r.new_data).filter((k) => k !== 'updated_at' && JSON.stringify(r.old_data[k]) !== JSON.stringify(r.new_data[k])).join(', ');
}
function label(r) {
  const d = r.new_data || r.old_data || {};
  return d.name || d.full_name || d.description || (d.number ? `#${d.number}` : '') || d.invoice_number || '';
}
const fmt = (v) => (v === undefined ? '' : v === null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

function showDetail(r) {
  const keys = [...new Set([...Object.keys(r.old_data || {}), ...Object.keys(r.new_data || {})])];
  const rows = keys.map((k) => {
    const changed = JSON.stringify(r.old_data?.[k]) !== JSON.stringify(r.new_data?.[k]);
    return { k: changed && r.action === 'modificar' ? `● ${k}` : k, o: fmt(r.old_data?.[k]), n: fmt(r.new_data?.[k]) };
  });
  openModal((close) => (
    <Modal title={`${r.action} · ${ENTITY_LABEL[r.entity] || r.entity}`} wide onClose={close}>
      <p className="small muted">{fmtDate(r.created_at, true)} · {r.user_email || 'Sistema'}</p>
      <Table rows={rows} rowKey={(x) => x.k} columns={[{ key: 'k', label: 'Campo' }, { key: 'o', label: 'Antes' }, { key: 'n', label: 'Después' }]} />
    </Modal>
  ));
}

export default function Audit() {
  const start = new Date(); start.setDate(start.getDate() - 7);
  const [term, setTerm] = useState('');
  const q = useDebounced(term);
  const [ent, setEnt] = useState('');
  const [act, setAct] = useState('');
  const [from, setFrom] = useState(toISODate(start));
  const [to, setTo] = useState(today());
  const { data } = useLoad(async () => {
    let query = sb.from('audit_log').select('*').order('created_at', { ascending: false }).limit(3000);
    if (ent) query = query.eq('entity', ent);
    if (act) query = query.eq('action', act);
    if (from) query = query.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) query = query.lte('created_at', new Date(to + 'T23:59:59').toISOString());
    return check(await query);
  }, [ent, act, from, to]);

  const columns = [
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'user_email', label: 'Usuario', render: (r) => r.user_email || 'Sistema', export: (r) => r.user_email || 'Sistema' },
    { key: 'action', label: 'Acción', render: (r) => <Tag kind={KIND[r.action]}>{r.action}</Tag>, export: (r) => r.action },
    { key: 'entity', label: 'Sección', render: (r) => ENTITY_LABEL[r.entity] || r.entity, export: (r) => ENTITY_LABEL[r.entity] || r.entity },
    { key: 'record', label: 'Registro', render: (r) => label(r) || `#${r.entity_id || ''}`, export: (r) => label(r) || r.entity_id },
    { key: 'fields', label: 'Campos cambiados', render: (r) => <span className="small muted">{changes(r)}</span>, export: changes }
  ];
  const t = q.trim().toLowerCase();
  const rows = (data || []).filter((r) => !t || [r.user_email, label(r), changes(r)].some((v) => String(v || '').toLowerCase().includes(t)));

  return (
    <>
      <p className="muted small">Cada alta, cambio, anulación o eliminación queda registrada automáticamente en la base de datos. No se puede editar ni borrar desde la aplicación.</p>
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar usuario, registro o campo" data-q value={term} onChange={(e) => setTerm(e.target.value)} />
        <select data-ent value={ent} onChange={(e) => setEnt(e.target.value)}>
          <option value="">Todas las secciones</option>
          {Object.entries(ENTITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select data-act value={act} onChange={(e) => setAct(e.target.value)}>
          <option value="">Todas las acciones</option><option value="crear">Crear</option><option value="modificar">Modificar</option><option value="eliminar">Eliminar</option><option value="restaurar">Restaurar</option>
        </select>
        <input type="date" data-from value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" data-to value={to} onChange={(e) => setTo(e.target.value)} />
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: 'Auditoría', columns, rows })} />
      </div>
      <div data-list>
        {!data ? <Loading /> : <Table columns={columns} rows={rows} empty="Sin registros con estos filtros." actions={(r) => <button className="btn btn-sm" data-see onClick={() => showDetail(r)}>Ver</button>} />}
      </div>
    </>
  );
}
