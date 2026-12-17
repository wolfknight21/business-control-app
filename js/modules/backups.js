// Copias de seguridad y restauración
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { esc, fmtDate, modal, toast, showError, promptDialog, num } from '../ui.js?v=mxrzm7hl';
import { download, exportXLSX } from '../export.js?v=mxrzm7hl';
import { fetchPaged } from '../data.js?v=mxrzm7hl';
import { reauth } from '../app.js?v=mxrzm7hl';

const TABLES = [
  ['business_settings', 'Configuración'], ['profiles', 'Usuarios'], ['categories', 'Categorías'], ['brands', 'Marcas'],
  ['products', 'Productos'], ['customers', 'Clientes'], ['suppliers', 'Proveedores'], ['purchases', 'Compras'],
  ['purchase_items', 'Detalle de compras'], ['cash_sessions', 'Cajas'], ['cash_movements', 'Movimientos de caja'],
  ['promotions', 'Promociones'], ['promotion_products', 'Productos en promoción'], ['sales', 'Ventas'],
  ['sale_items', 'Detalle de ventas'], ['expenses', 'Gastos'], ['returns', 'Devoluciones'], ['return_items', 'Detalle de devoluciones'],
  ['stock_movements', 'Movimientos de inventario'], ['invoices', 'Facturas'], ['invoice_items', 'Detalle de facturas'], ['approval_requests', 'Autorizaciones'], ['audit_log', 'Auditoría'], ['error_log', 'Errores']
];
const LAST_KEY = 'cn-last-backup';

async function collect(progress) {
  const tables = {};
  for (const [t, label] of TABLES) {
    progress?.(label);
    const order = t === 'promotion_products' ? 'promotion_id' : t === 'business_settings' ? 'id' : t === 'profiles' ? 'created_at' : 'id';
    try { tables[t] = await fetchPaged(() => sb.from(t).select('*').order(order)); }
    catch (e) { if (t.startsWith('invoice')) continue; throw e; } // facturas: solo si ya se corrió la migración 02
  }
  return tables;
}

export async function render(root) {
  const last = localStorage.getItem(LAST_KEY);
  root.innerHTML = `
    <div class="grid grid-2">
      <div class="card grid">
        <h3>Descargar copia de seguridad</h3>
        <p class="small muted">Guarda todos los datos del negocio en un archivo. Hazlo al menos una vez por semana y guarda el archivo fuera de esta computadora (por ejemplo en Google Drive o una memoria USB).</p>
        <p class="small">Última copia descargada en este equipo: <strong>${last ? fmtDate(last, true) : 'nunca'}</strong></p>
        <div class="toolbar">
          <button class="btn btn-primary" data-json>Descargar copia completa (.json)</button>
          <button class="btn" data-xlsx>Descargar todo en Excel</button>
        </div>
        <p class="small muted" data-progress></p>
      </div>
      <div class="card grid">
        <h3>Restaurar desde una copia</h3>
        <p class="small muted">Reemplaza <strong>todos</strong> los datos actuales por los del archivo: productos, ventas, compras, caja, clientes y demás. Las cuentas de usuario se conservan. Descarga una copia actual antes de restaurar.</p>
        <input type="file" accept=".json,application/json" data-file>
        <div><button class="btn btn-danger" data-restore disabled>Restaurar</button></div>
      </div>
    </div>
    <div class="card">
      <h3>Protección de la información</h3>
      <ul class="small" style="margin:8px 0 0;padding-left:18px;display:grid;gap:4px">
        <li>Supabase guarda la base de datos cifrada (AES-256) y todas las conexiones viajan cifradas por HTTPS.</li>
        <li>Cada tabla tiene reglas de acceso por rol: aunque alguien obtenga la dirección del sistema, sin una cuenta activa no puede leer nada.</li>
        <li>En el plan gratuito de Supabase no hay copias automáticas que puedas descargar. Por eso conviene la copia manual de esta pantalla.</li>
      </ul>
    </div>`;

  const progress = (t) => { root.querySelector('[data-progress]').textContent = t ? `Leyendo ${t}…` : ''; };

  root.querySelector('[data-json]').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const tables = await collect(progress);
      const data = { app: 'control-negocio', version: 1, created_at: new Date().toISOString(), tables };
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `respaldo-${stamp}.json`);
      localStorage.setItem(LAST_KEY, data.created_at);
      const total = Object.values(tables).reduce((s, r) => s + r.length, 0);
      toast(`Copia descargada con ${num(total, 0)} registros.`);
    } catch (err) { showError(err); } finally { btn.disabled = false; progress(''); }
  });

  root.querySelector('[data-xlsx]').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const tables = await collect(progress);
      exportXLSX('Datos completos', TABLES.map(([t, label]) => {
        const rows = tables[t];
        const headers = rows.length ? Object.keys(rows[0]) : ['(sin datos)'];
        return { name: label, headers, rows: rows.map((r) => headers.map((h) => (r[h] !== null && typeof r[h] === 'object' ? JSON.stringify(r[h]) : r[h]))) };
      }));
    } catch (err) { showError(err); } finally { btn.disabled = false; progress(''); }
  });

  const file = root.querySelector('[data-file]');
  const restoreBtn = root.querySelector('[data-restore]');
  file.addEventListener('change', () => { restoreBtn.disabled = !file.files.length; });
  restoreBtn.addEventListener('click', async () => {
    try {
      const data = JSON.parse(await file.files[0].text());
      if (data.app !== 'control-negocio' || !data.tables) throw new Error('Este archivo no es una copia de seguridad de este sistema.');
      const counts = TABLES.filter(([t]) => data.tables[t]?.length).map(([t, l]) => `<li>${esc(l)}: ${num(data.tables[t].length, 0)}</li>`).join('');
      const ok = await new Promise((resolve) => {
        let done = false;
        const { dialog, close } = modal({
          title: 'Confirmar restauración',
          body: `<div class="alert alert-danger">Se borrarán los datos actuales y se reemplazarán por la copia del ${fmtDate(data.created_at, true)}.</div><ul class="small">${counts}</ul>`,
          footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-danger" data-go>Sí, restaurar</button>',
          onClose: () => { if (!done) resolve(false); }
        });
        dialog.querySelector('[data-go]').addEventListener('click', () => { done = true; resolve(true); close(); });
      });
      if (!ok) return;
      const pass = await promptDialog('Confirma con tu contraseña', { label: 'Contraseña', type: 'password', okText: 'Restaurar' });
      if (pass === null) return;
      await reauth(pass);
      restoreBtn.disabled = true;
      const res = check(await sb.rpc('restore_backup', { p_data: data }));
      toast(`Restauración completa: ${Object.values(res).reduce((a, b) => a + b, 0)} registros.`);
      setTimeout(() => location.reload(), 1500);
    } catch (err) { showError(err); restoreBtn.disabled = false; }
  });
}
