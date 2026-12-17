// Registro de errores técnicos
import { sb, check } from '../supabase.js';
import { esc, fmtDate, tableHtml, modal, confirmDialog, toast, showError } from '../ui.js';
import { exportButtons, bindExport } from '../export.js';
import { profilesMap } from '../data.js';

export async function render(root, { actions }) {
  const users = await profilesMap();
  actions.innerHTML = '<button class="btn btn-danger" data-clear>Limpiar registro</button>';
  let rows = [];
  const columns = [
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'user', label: 'Usuario', render: (r) => esc(users[r.user_id] || '—'), export: (r) => users[r.user_id] || '' },
    { key: 'message', label: 'Mensaje', render: (r) => `<span class="mono small">${esc(r.message.slice(0, 140))}</span>`, export: (r) => r.message },
    { key: 'url', label: 'Pantalla', render: (r) => `<span class="small muted">${esc((r.url || '').split('#')[1] || '')}</span>`, export: (r) => r.url },
    { key: 'stack', label: 'Detalle técnico', hidden: true },
    { key: 'user_agent', label: 'Navegador', hidden: true }
  ];
  async function draw() {
    rows = check(await sb.from('error_log').select('*').order('created_at', { ascending: false }).limit(1000));
    root.innerHTML = `
      <p class="muted small">Aquí se guardan los fallos técnicos y los intentos de acceso fallidos para poder investigarlos.</p>
      <div class="toolbar"><span class="spacer"></span>${exportButtons()}</div>
      ${tableHtml(columns, rows, { empty: 'No hay errores registrados.', actions: () => '<button class="btn btn-sm" data-see>Ver</button>' })}`;
    bindExport(root, () => ({ title: 'Registro de errores', columns, rows }));
    root.querySelectorAll('[data-see]').forEach((b) => b.addEventListener('click', () => {
      const r = rows[Number(b.closest('tr').dataset.i)];
      modal({ title: 'Detalle del error', wide: true, body: `
        <p class="mono small">${esc(r.message)}</p>
        <pre class="mono small" style="white-space:pre-wrap;background:var(--secondary);padding:12px;border-radius:8px">${esc(r.stack || 'Sin detalle')}</pre>
        <p class="small muted">Contexto: ${esc(JSON.stringify(r.context))}</p>
        <p class="small muted">${esc(r.url)}<br>${esc(r.user_agent)}</p>` });
    }));
  }
  actions.querySelector('[data-clear]').addEventListener('click', async () => {
    if (!(await confirmDialog('¿Borrar todos los errores registrados? Descárgalos antes si los necesitas.', { danger: true, okText: 'Borrar' }))) return;
    try { check(await sb.from('error_log').delete().gt('id', 0)); toast('Registro limpio.'); await draw(); } catch (e) { showError(e); }
  });
  await draw();
}
