// Usuarios, empleados, roles y permisos
import { sb, signupClient, check } from '../supabase.js';
import { state, ROLE_LABEL } from '../state.js';
import { esc, fmtDate, tag, tableHtml, modal, formFields, readFields, validate, toast, showError } from '../ui.js';
import { exportButtons, bindExport } from '../export.js';
import { sensitiveAction, uploadImage } from '../data.js';
import { avatarHtml } from '../profile.js';
import { renderUserBox } from '../app.js';

const ROLES = [['admin', 'Administrador'], ['cajero', 'Cajero'], ['vendedor', 'Vendedor']];

const PERMS = [
  ['Punto de venta, ventas y clientes', true, true, true],
  ['Registrar devoluciones', true, true, true],
  ['Caja: abrir, movimientos y cierre', true, true, false],
  ['Compras, proveedores y gastos', true, true, false],
  ['Entradas y salidas de inventario', true, true, false],
  ['Reportes y estadísticas', true, true, false],
  ['Crear y editar productos, precios y promociones', true, false, false],
  ['Anular ventas y eliminar registros', true, 'Con autorización', 'Con autorización'],
  ['Usuarios, configuración, auditoría y respaldos', true, false, false]
];

export async function render(root, { actions }) {
  actions.innerHTML = '<button class="btn btn-primary" data-new>Nuevo usuario</button>';
  actions.querySelector('[data-new]').addEventListener('click', () => createUser(load));

  root.innerHTML = `
    <div data-pending></div>
    <div class="toolbar"><span class="spacer"></span>${exportButtons()}</div>
    <div data-list><div class="loading">Cargando…</div></div>
    <div class="card">
      <div class="card-head"><h3>Qué puede hacer cada rol</h3></div>
      <div class="table-wrap"><table><thead><tr><th>Permiso</th><th>Administrador</th><th>Cajero</th><th>Vendedor</th></tr></thead><tbody>
        ${PERMS.map(([p, ...r]) => `<tr><td>${esc(p)}</td>${r.map((v) => `<td>${v === true ? tag('Sí', 'success') : v === false ? tag('No') : tag(v, 'warning')}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
    </div>`;

  let rows = [];
  const columns = [
    { key: 'avatar_url', label: '', exportable: false, render: (r) => avatarHtml(r, 36) },
    { key: 'full_name', label: 'Nombre', render: (r) => `<strong>${esc(r.full_name)}</strong>${r.id === state.profile.id ? ' <span class="muted small">(tú)</span>' : ''}`, export: (r) => r.full_name },
    { key: 'email', label: 'Correo' },
    { key: 'role', label: 'Rol', render: (r) => esc(ROLE_LABEL[r.role]), export: (r) => ROLE_LABEL[r.role] },
    { key: 'active', label: 'Estado', render: (r) => (r.active ? tag('Activo', 'success') : tag('Inactivo', 'warning')), export: (r) => (r.active ? 'Activo' : 'Inactivo') },
    { key: 'created_at', label: 'Creado', render: (r) => fmtDate(r.created_at), export: (r) => fmtDate(r.created_at) }
  ];

  async function load() {
    rows = check(await sb.from('profiles').select('*').order('created_at'));
    const pend = rows.filter((r) => !r.active);
    root.querySelector('[data-pending]').innerHTML = pend.length ? `<div class="alert alert-warning">${pend.length} cuenta${pend.length === 1 ? '' : 's'} esperando activación. Edítala para asignarle un rol y activarla.</div>` : '';
    const list = root.querySelector('[data-list]');
    list.innerHTML = tableHtml(columns, rows, {
      actions: (r) => `<button class="btn btn-sm" data-act="edit">Editar</button>
        <button class="btn btn-sm" data-act="reset">Restablecer contraseña</button>
        ${r.id !== state.profile.id ? `<button class="btn btn-sm ${r.active ? 'btn-danger' : ''}" data-act="toggle">${r.active ? 'Desactivar' : 'Activar'}</button>` : ''}`
    });
    list.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const r = rows[Number(b.closest('tr').dataset.i)];
      try {
        if (b.dataset.act === 'edit') editUser(r, load);
        else if (b.dataset.act === 'reset') {
          check(await sb.auth.resetPasswordForEmail(r.email, { redirectTo: location.origin + location.pathname }));
          toast(`Se envió un enlace a ${r.email} para cambiar la contraseña.`);
        } else if (b.dataset.act === 'toggle') {
          const run = async () => { check(await sb.from('profiles').update({ active: !r.active }).eq('id', r.id)); };
          if (r.active) {
            const done = await sensitiveAction({ action: 'desactivar', entity: 'profiles', entityId: r.id, summary: `Desactivar a ${r.full_name}`, run });
            if (!done) return;
          } else await run();
          toast(r.active ? 'Usuario desactivado. Ya no podrá entrar.' : 'Usuario activado.');
          await load();
        }
      } catch (e) { showError(e); }
    }));
  }
  bindExport(root, () => ({ title: 'Usuarios', columns, rows }));
  await load();
}

function editUser(u, reload) {
  const self = u.id === state.profile.id;
  const fields = [
    { name: 'full_name', label: 'Nombre completo', required: true, full: true },
    { name: 'role', label: 'Rol', type: 'select', options: ROLES, required: true, empty: false },
    { name: 'active', label: 'Cuenta activa', type: 'checkbox' },
    { name: 'avatar_url', label: 'Foto de perfil', type: 'image', full: true }
  ];
  const { dialog, close } = modal({
    title: `Editar ${u.full_name || u.email}`,
    body: `${self ? '<div class="alert alert-warning">Estás editando tu propia cuenta. No puedes quitarte el rol de administrador ni desactivarte.</div>' : ''}${formFields(fields, u)}`,
    footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Guardar</button>'
  });
  if (self) { dialog.querySelector('[name=role]').disabled = true; dialog.querySelector('[name=active]').disabled = true; }
  dialog.querySelector('[data-ok]').addEventListener('click', async () => {
    if (!validate(dialog)) return;
    const v = readFields(dialog, fields);
    if (self) { v.role = 'admin'; v.active = true; }
    try {
      const file = dialog.querySelector('[name="avatar_url__file"]')?.files?.[0];
      if (file) v.avatar_url = await uploadImage(file, 'avatars');
      check(await sb.from('profiles').update(v).eq('id', u.id));
      if (self) { Object.assign(state.profile, v); renderUserBox(); }
      toast('Usuario actualizado.'); close(); await reload();
    } catch (e) { showError(e); }
  });
}

function createUser(reload) {
  const fields = [
    { name: 'full_name', label: 'Nombre completo', required: true, full: true },
    { name: 'email', label: 'Correo', type: 'email', required: true },
    { name: 'password', label: 'Contraseña inicial', type: 'password', required: true, help: 'Mínimo 6 caracteres. La persona puede cambiarla después.' },
    { name: 'role', label: 'Rol', type: 'select', options: ROLES, required: true, empty: false, default: 'vendedor' }
  ];
  const { dialog, close } = modal({
    title: 'Nuevo usuario',
    body: `${formFields(fields)}<p class="small muted">Si en Supabase está activada la confirmación por correo, la persona debe confirmar su correo antes de entrar.</p>`,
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
      check(await sb.from('profiles').update({ full_name: v.full_name, role: v.role, active: true }).eq('id', res.user.id));
      toast('Usuario creado y activado.');
      close();
      await reload();
    } catch (err) { showError(err); btn.disabled = false; }
  });
}
