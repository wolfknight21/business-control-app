// Usuarios, empleados, roles y permisos.
// El administrador gestiona a todos. El supervisor solo crea y edita cajeros y vendedores.
import { useState } from 'react';
import { passwordProblem } from '../lib/password.js';
import { sb, signupClient, check } from '../lib/supabase.js';
import { state, setState, ROLE_LABEL, isAdmin } from '../lib/state.js';
import { fmtDate } from '../lib/format.js';
import { toast, showError } from '../lib/feedback.js';
import { sensitiveAction, uploadImage } from '../lib/data.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { PageActions } from '../Layout.jsx';
import { Tag, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { openFormModal } from '../components/FormModal.jsx';

const ALL_ROLES = [['admin', 'Administrador'], ['supervisor', 'Supervisor'], ['cajero', 'Cajero'], ['vendedor', 'Vendedor']];
const LOWER = ['cajero', 'vendedor'];

// Roles que el usuario activo puede asignar
const assignable = () => (isAdmin() ? ALL_ROLES : ALL_ROLES.filter(([r]) => LOWER.includes(r)));
// ¿Puede el usuario activo editar esta cuenta?
const canManage = (u) => u.id !== state.profile.id && (isAdmin() || LOWER.includes(u.role));

const PERMS = [
  ['Punto de venta, ventas y clientes', true, true, true, true],
  ['Registrar devoluciones', true, true, true, true],
  ['Caja: abrir, movimientos y cierre', true, true, true, false],
  ['Emitir facturas e imprimirlas en PDF', true, true, true, false],
  ['Compras, proveedores y gastos', true, true, true, false],
  ['Entradas y salidas de inventario', true, true, true, false],
  ['Reportes y estadísticas', true, true, true, false],
  ['Crear y editar productos, categorías y promociones', true, true, false, false],
  ['Crear y editar usuarios', true, 'Solo cajeros y vendedores', false, false],
  ['Anular ventas y facturas, eliminar registros', true, 'Con autorización', 'Con autorización', 'Con autorización'],
  ['Configuración, autorizaciones, auditoría y respaldos', true, false, false, false]
];

const exportCols = [
  { key: 'full_name', label: 'Nombre' },
  { key: 'email', label: 'Correo' },
  { key: 'role', label: 'Rol', export: (r) => ROLE_LABEL[r.role] },
  { key: 'active', label: 'Estado', export: (r) => (r.active ? 'Activo' : 'Inactivo') },
  { key: 'created_at', label: 'Creado', export: (r) => fmtDate(r.created_at) }
];

const ActiveTag = ({ on }) => (on ? <Tag kind="success">Activo</Tag> : <Tag kind="warning">Inactivo</Tag>);

export default function Users() {
  const [term, setTerm] = useState('');
  const q = useDebounced(term, 120);
  const [role, setRole] = useState('');
  const [st, setSt] = useState('');
  const { data: rows, reload } = useLoad(async () => check(await sb.from('profiles').select('*').order('created_at')), []);

  const t = q.trim().toLowerCase();
  const filtered = (rows || []).filter((r) => (!t || `${r.full_name} ${r.email}`.toLowerCase().includes(t))
    && (!role || r.role === role) && (st === '' || String(Number(r.active)) === st));
  const pend = (rows || []).filter((r) => !r.active && canManage(r));

  async function changeRole(u, value) {
    try {
      check(await sb.from('profiles').update({ role: value }).eq('id', u.id).select().single());
      toast(`${u.full_name} ahora es ${ROLE_LABEL[value]}.`);
    } catch (err) { showError(err); }
    await reload();
  }

  async function changeActive(u, turnOn) {
    try {
      const run = async () => { check(await sb.from('profiles').update({ active: turnOn }).eq('id', u.id).select().single()); };
      if (turnOn) await run();
      else {
        const done = await sensitiveAction({ action: 'desactivar', entity: 'profiles', entityId: u.id, summary: `Desactivar a ${u.full_name}`, run });
        if (!done) return;
      }
      toast(turnOn ? 'Usuario activado.' : 'Usuario desactivado. Ya no podrá entrar.');
    } catch (err) { showError(err); }
    await reload();
  }

  async function resetPassword(u) {
    try {
      check(await sb.auth.resetPasswordForEmail(u.email, { redirectTo: location.origin + location.pathname }));
      toast(`Se envió un enlace a ${u.email} para cambiar la contraseña.`);
    } catch (e) { showError(e); }
  }

  async function editUser(u) {
    const self = u.id === state.profile.id;
    const fields = [
      { name: 'full_name', label: 'Nombre completo', required: true, full: true },
      ...(self ? [] : [
        { name: 'role', label: 'Rol', type: 'select', options: assignable(), required: true, empty: false },
        { name: 'active', label: 'Cuenta activa', type: 'checkbox' }
      ]),
      { name: 'avatar_url', label: 'Foto de perfil', type: 'image', full: true }
    ];
    const ok = await openFormModal({
      title: `Editar ${u.full_name || u.email}`, fields, values: u,
      onSave: async (v) => {
        const file = document.querySelector('dialog[open] [name="avatar_url__file"]')?.files?.[0];
        if (file) v.avatar_url = await uploadImage(file, 'avatars');
        check(await sb.from('profiles').update(v).eq('id', u.id).select().single());
        if (self) setState({ profile: { ...state.profile, ...v } });
      }
    });
    if (ok) { toast('Usuario actualizado.'); await reload(); }
  }

  async function createUser() {
    let session = null;
    const ok = await openFormModal({
      title: 'Nuevo usuario', okText: 'Crear usuario',
      fields: [
        { name: 'full_name', label: 'Nombre completo', required: true, full: true },
        { name: 'email', label: 'Correo', type: 'email', required: true },
        { name: 'password', label: 'Contraseña inicial', type: 'password', required: true, help: 'Al menos 10 caracteres, con mayúscula, minúscula, número y símbolo. La persona puede cambiarla después en Mi perfil.' },
        { name: 'role', label: 'Rol', type: 'select', options: assignable(), required: true, empty: false, default: 'vendedor' }
      ],
      onSave: async (v) => {
        const problem = passwordProblem(v.password, { email: v.email });
        if (problem) throw new Error(problem);
        const res = check(await signupClient().auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.full_name } } }));
        if (!res.user || (res.user.identities && res.user.identities.length === 0)) throw new Error('Ese correo ya tiene una cuenta.');
        check(await sb.from('profiles').update({ full_name: v.full_name, role: v.role, active: true }).eq('id', res.user.id).select().single());
        session = res.session;
      }
    });
    if (ok) { toast(session ? 'Usuario creado y activado.' : 'Usuario creado. Debe confirmar su correo antes de entrar.'); await reload(); }
  }

  return (
    <>
      <PageActions><button className="btn btn-primary" data-new onClick={createUser}>Nuevo usuario</button></PageActions>
      {!isAdmin() && <div className="alert">Como supervisor puedes crear y editar cajeros y vendedores. Las demás cuentas solo se pueden ver.</div>}
      {pend.length > 0 && <div className="alert alert-warning">{pend.length} cuenta{pend.length === 1 ? '' : 's'} esperando activación. Elige su rol y actívala en la lista.</div>}
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar por nombre o correo" data-q value={term} onChange={(e) => setTerm(e.target.value)} />
        <select data-role value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Todos los roles</option>
          {ALL_ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select data-state value={st} onChange={(e) => setSt(e.target.value)}>
          <option value="">Activos e inactivos</option><option value="1">Solo activos</option><option value="0">Solo inactivos</option>
        </select>
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: 'Usuarios', columns: exportCols, rows: filtered })} />
      </div>
      <p className="small muted">Cambia el rol o el estado directamente en la lista; se guarda al momento. Usa <strong>Editar</strong> para el nombre y la foto.</p>
      <div data-list>
        {!rows ? <Loading /> : !filtered.length ? <div className="table-wrap"><div className="empty">No hay usuarios con esos filtros.</div></div> : (
          <div className="table-wrap"><table>
            <thead><tr><th /><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Creado</th><th /></tr></thead>
            <tbody>
              {filtered.map((u) => {
                const can = canManage(u);
                const self = u.id === state.profile.id;
                return (
                  <tr key={u.id} data-user={u.email}>
                    <td><Avatar profile={u} size={36} /></td>
                    <td><strong>{u.full_name}</strong>{self && <span className="muted small"> (tú)</span>}</td>
                    <td>{u.email}</td>
                    <td>{can ? (
                      <select data-inline="role" style={{ width: 'auto' }} value={u.role} onChange={(e) => changeRole(u, e.target.value)}>
                        {assignable().map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    ) : ROLE_LABEL[u.role]}</td>
                    <td>{can ? (
                      <label className="check"><input type="checkbox" data-inline="active" checked={u.active} onChange={(e) => changeActive(u, e.target.checked)} /> <ActiveTag on={u.active} /></label>
                    ) : <ActiveTag on={u.active} />}</td>
                    <td>{fmtDate(u.created_at)}</td>
                    <td className="actions">
                      {(can || (self && isAdmin())) && <button className="btn btn-sm" data-act="edit" onClick={() => editUser(u).catch(showError)}>Editar</button>}{' '}
                      {can && <button className="btn btn-sm" data-act="reset" onClick={() => resetPassword(u)}>Restablecer contraseña</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </div>
      <div className="card">
        <div className="card-head"><h3>Qué puede hacer cada rol</h3></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Permiso</th><th>Administrador</th><th>Supervisor</th><th>Cajero</th><th>Vendedor</th></tr></thead>
          <tbody>
            {PERMS.map(([p, ...r]) => (
              <tr key={p}><td>{p}</td>{r.map((v, i) => <td key={i}>{v === true ? <Tag kind="success">Sí</Tag> : v === false ? <Tag>No</Tag> : <Tag kind="warning">{v}</Tag>}</td>)}</tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </>
  );
}
