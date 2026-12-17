// Usuarios, empleados, roles y permisos.
// El administrador gestiona a todos. El supervisor solo crea y edita cajeros y vendedores.
import { sb, signupClient, check } from '../supabase.js?v=mxrzcp1l';
import { state, ROLE_LABEL, isAdmin } from '../state.js?v=mxrzcp1l';
import { esc, fmtDate, tag, modal, formFields, readFields, validate, toast, showError, debounce } from '../ui.js?v=mxrzcp1l';
import { exportButtons, bindExport } from '../export.js?v=mxrzcp1l';
import { sensitiveAction, uploadImage } from '../data.js?v=mxrzcp1l';
import { avatarHtml } from '../profile.js?v=mxrzcp1l';
import { renderUserBox } from '../app.js?v=mxrzcp1l';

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
  ['Compras, proveedores y gastos', true, true, true, false],
  ['Entradas y salidas de inventario', true, true, true, false],
  ['Reportes y estadísticas', true, true, true, false],
  ['Crear y editar productos, categorías y promociones', true, true, false, false],
  ['Crear y editar usuarios', true, 'Solo cajeros y vendedores', false, false],
  ['Anular ventas y eliminar registros', true, 'Con autorización', 'Con autorización', 'Con autorización'],
  ['Configuración, autorizaciones, auditoría y respaldos', true, false, false, false]
];

export async function render(root, { actions }) {
  actions.innerHTML = '<button class="btn btn-primary" data-new>Nuevo usuario</button>';
  actions.querySelector('[data-new]').addEventListener('click', () => createUser(load));

  root.innerHTML = `
    ${isAdmin() ? '' : '<div class="alert">Como supervisor puedes crear y editar cajeros y vendedores. Las demás cuentas solo se pueden ver.</div>'}
    <div data-pending></div>
    <div class="toolbar">
      <input type="search" class="grow" placeholder="Buscar por nombre o correo" data-q>
      <select data-role><option value="">Todos los roles</option>${ALL_ROLES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <select data-state><option value="">Activos e inactivos</option><option value="1">Solo activos</option><option value="0">Solo inactivos</option></select>
      <span class="spacer"></span>
      ${exportButtons()}
    </div>
    <p class="small muted">Cambia el rol o el estado directamente en la lista; se guarda al momento. Usa <strong>Editar</strong> para el nombre y la foto.</p>
    <div data-list><div class="loading">Cargando…</div></div>
    <div class="card">
      <div class="card-head"><h3>Qué puede hacer cada rol</h3></div>
      <div class="table-wrap"><table><thead><tr><th>Permiso</th><th>Administrador</th><th>Supervisor</th><th>Cajero</th><th>Vendedor</th></tr></thead><tbody>
        ${PERMS.map(([p, ...r]) => `<tr><td>${esc(p)}</td>${r.map((v) => `<td>${v === true ? tag('Sí', 'success') : v === false ? tag('No') : tag(v, 'warning')}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
    </div>`;

  let rows = [];
  const exportCols = [
    { key: 'full_name', label: 'Nombre' },
    { key: 'email', label: 'Correo' },
    { key: 'role', label: 'Rol', export: (r) => ROLE_LABEL[r.role] },
    { key: 'active', label: 'Estado', export: (r) => (r.active ? 'Activo' : 'Inactivo') },
    { key: 'created_at', label: 'Creado', export: (r) => fmtDate(r.created_at) }
  ];

  const filtered = () => {
    const t = root.querySelector('[data-q]').value.trim().toLowerCase();
    const role = root.querySelector('[data-role]').value;
    const st = root.querySelector('[data-state]').value;
    return rows.filter((r) => (!t || `${r.full_name} ${r.email}`.toLowerCase().includes(t))
      && (!role || r.role === role) && (st === '' || String(Number(r.active)) === st));
  };

  async function load() {
    if (!root.isConnected) return;
    rows = check(await sb.from('profiles').select('*').order('created_at'));
    const pend = rows.filter((r) => !r.active && canManage(r));
    root.querySelector('[data-pending]').innerHTML = pend.length ? `<div class="alert alert-warning">${pend.length} cuenta${pend.length === 1 ? '' : 's'} esperando activación. Elige su rol y actívala en la lista.</div>` : '';
    draw();
  }

  function draw() {
    const data = filtered();
    const list = root.querySelector('[data-list]');
    if (!data.length) { list.innerHTML = '<div class="table-wrap"><div class="empty">No hay usuarios con esos filtros.</div></div>'; return; }
    list.innerHTML = `<div class="table-wrap"><table>
      <thead><tr><th></th><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Creado</th><th></th></tr></thead>
      <tbody>${data.map((u, i) => {
        const can = canManage(u);
        const self = u.id === state.profile.id;
        return `<tr data-i="${i}">
          <td>${avatarHtml(u, 36)}</td>
          <td><strong>${esc(u.full_name)}</strong>${self ? ' <span class="muted small">(tú)</span>' : ''}</td>
          <td>${esc(u.email)}</td>
          <td>${can
            ? `<select data-inline="role" style="width:auto">${assignable().map(([v, l]) => `<option value="${v}" ${v === u.role ? 'selected' : ''}>${l}</option>`).join('')}</select>`
            : esc(ROLE_LABEL[u.role])}</td>
          <td>${can
            ? `<label class="check"><input type="checkbox" data-inline="active" ${u.active ? 'checked' : ''}> ${u.active ? tag('Activo', 'success') : tag('Inactivo', 'warning')}</label>`
            : (u.active ? tag('Activo', 'success') : tag('Inactivo', 'warning'))}</td>
          <td>${fmtDate(u.created_at)}</td>
          <td class="actions">
            ${can || (self && isAdmin()) ? '<button class="btn btn-sm" data-act="edit">Editar</button>' : ''}
            ${can ? '<button class="btn btn-sm" data-act="reset">Restablecer contraseña</button>' : ''}
          </td></tr>`;
      }).join('')}</tbody></table></div>`;

    list.querySelectorAll('tr[data-i]').forEach((tr) => {
      const u = data[Number(tr.dataset.i)];
      tr.querySelector('[data-inline="role"]')?.addEventListener('change', async (e) => {
        try {
          check(await sb.from('profiles').update({ role: e.target.value }).eq('id', u.id).select().single());
          toast(`${u.full_name} ahora es ${ROLE_LABEL[e.target.value]}.`);
          await load();
        } catch (err) { showError(err); e.target.value = u.role; }
      });
      tr.querySelector('[data-inline="active"]')?.addEventListener('change', async (e) => {
        const turnOn = e.target.checked;
        try {
          const run = async () => { check(await sb.from('profiles').update({ active: turnOn }).eq('id', u.id).select().single()); };
          if (turnOn) await run();
          else {
            const done = await sensitiveAction({ action: 'desactivar', entity: 'profiles', entityId: u.id, summary: `Desactivar a ${u.full_name}`, run });
            if (!done) { e.target.checked = true; return; }
          }
          toast(turnOn ? 'Usuario activado.' : 'Usuario desactivado. Ya no podrá entrar.');
          await load();
        } catch (err) { showError(err); e.target.checked = !turnOn; }
      });
      tr.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
        try {
          if (b.dataset.act === 'edit') editUser(u, load);
          else {
            check(await sb.auth.resetPasswordForEmail(u.email, { redirectTo: location.origin + location.pathname }));
            toast(`Se envió un enlace a ${u.email} para cambiar la contraseña.`);
          }
        } catch (e) { showError(e); }
      }));
    });
  }

  root.querySelector('[data-q]').addEventListener('input', debounce(draw, 120));
  root.querySelectorAll('[data-role], [data-state]').forEach((el) => el.addEventListener('change', draw));
  bindExport(root, () => ({ title: 'Usuarios', columns: exportCols, rows: filtered() }));
  await load();
}

function editUser(u, reload) {
  const self = u.id === state.profile.id;
  const fields = [
    { name: 'full_name', label: 'Nombre completo', required: true, full: true },
    ...(self ? [] : [
      { name: 'role', label: 'Rol', type: 'select', options: assignable(), required: true, empty: false },
      { name: 'active', label: 'Cuenta activa', type: 'checkbox' }
    ]),
    { name: 'avatar_url', label: 'Foto de perfil', type: 'image', full: true }
  ];
  const { dialog, close } = modal({
    title: `Editar ${u.full_name || u.email}`,
    body: formFields(fields, u),
    footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Guardar</button>'
  });
  dialog.querySelector('[data-ok]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!validate(dialog)) return;
    const v = readFields(dialog, fields);
    btn.disabled = true;
    try {
      const file = dialog.querySelector('[name="avatar_url__file"]')?.files?.[0];
      if (file) v.avatar_url = await uploadImage(file, 'avatars');
      check(await sb.from('profiles').update(v).eq('id', u.id).select().single());
      if (self) { Object.assign(state.profile, v); renderUserBox(); }
      toast('Usuario actualizado.'); close(); await reload();
    } catch (err) { showError(err); btn.disabled = false; }
  });
}

function createUser(reload) {
  const fields = [
    { name: 'full_name', label: 'Nombre completo', required: true, full: true },
    { name: 'email', label: 'Correo', type: 'email', required: true },
    { name: 'password', label: 'Contraseña inicial', type: 'password', required: true, help: 'Mínimo 6 caracteres. La persona puede cambiarla después en Mi perfil.' },
    { name: 'role', label: 'Rol', type: 'select', options: assignable(), required: true, empty: false, default: 'vendedor' }
  ];
  const { dialog, close } = modal({
    title: 'Nuevo usuario',
    body: formFields(fields),
    footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Crear usuario</button>'
  });
  dialog.querySelector('[data-ok]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!validate(dialog)) return;
    const v = readFields(dialog, fields);
    if (v.password.length < 6) { toast('La contraseña debe tener al menos 6 caracteres.', 'error'); return; }
    btn.disabled = true;
    try {
      const res = check(await signupClient().auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.full_name } } }));
      if (!res.user || (res.user.identities && res.user.identities.length === 0)) throw new Error('Ese correo ya tiene una cuenta.');
      check(await sb.from('profiles').update({ full_name: v.full_name, role: v.role, active: true }).eq('id', res.user.id).select().single());
      toast(res.session ? 'Usuario creado y activado.' : 'Usuario creado. Debe confirmar su correo antes de entrar.');
      close();
      await reload();
    } catch (err) { showError(err); btn.disabled = false; }
  });
}
