// Copias de seguridad y restauración
import { useState } from 'react';
import { sb, check } from '../lib/supabase.js';
import { fmtDate, num } from '../lib/format.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { download, exportXLSX } from '../lib/export.js';
import { fetchPaged } from '../lib/data.js';
import { reauth } from '../lib/auth.js';
import { promptDialog } from '../components/FeedbackHost.jsx';
import { Modal } from '../components/Modal.jsx';

const TABLES = [
  ['business_settings', 'Configuración'], ['profiles', 'Usuarios'], ['categories', 'Categorías'], ['brands', 'Marcas'],
  ['products', 'Productos'], ['customers', 'Clientes'], ['suppliers', 'Proveedores'], ['purchases', 'Compras'],
  ['purchase_items', 'Detalle de compras'], ['cash_sessions', 'Cajas'], ['cash_movements', 'Movimientos de caja'],
  ['promotions', 'Promociones'], ['promotion_products', 'Productos en promoción'], ['sales', 'Ventas'],
  ['sale_items', 'Detalle de ventas'], ['expense_categories', 'Categorías de gastos'], ['expenses', 'Gastos'], ['returns', 'Devoluciones'], ['return_items', 'Detalle de devoluciones'],
  ['stock_movements', 'Movimientos de inventario'], ['invoices', 'Facturas'], ['invoice_items', 'Detalle de facturas'], ['approval_requests', 'Autorizaciones'], ['audit_log', 'Auditoría'], ['error_log', 'Errores']
];
const LAST_KEY = 'cn-last-backup';

async function collect(progress) {
  const tables = {};
  for (const [t, label] of TABLES) {
    progress?.(label);
    const order = t === 'promotion_products' ? 'promotion_id' : t === 'business_settings' ? 'id' : t === 'profiles' ? 'created_at' : 'id';
    try { tables[t] = await fetchPaged(() => sb.from(t).select('*').order(order)); }
    catch (e) { if (t.startsWith('invoice') || t === 'expense_categories') continue; throw e; } // tablas de las migraciones 02 y 05: solo si ya se corrieron
  }
  return tables;
}

export default function Backups() {
  const [last, setLast] = useState(localStorage.getItem(LAST_KEY));
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const onProgress = (t) => setProgress(t ? `Leyendo ${t}…` : '');

  async function downloadJson() {
    setBusy(true);
    try {
      const tables = await collect(onProgress);
      const data = { app: 'control-negocio', version: 1, created_at: new Date().toISOString(), tables };
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `respaldo-${stamp}.json`);
      localStorage.setItem(LAST_KEY, data.created_at);
      setLast(data.created_at);
      const total = Object.values(tables).reduce((s, r) => s + r.length, 0);
      toast(`Copia descargada con ${num(total, 0)} registros.`);
    } catch (err) { showError(err); }
    setBusy(false); onProgress('');
  }

  async function downloadXlsx() {
    setBusy(true);
    try {
      const tables = await collect(onProgress);
      exportXLSX('Datos completos', TABLES.filter(([t]) => tables[t]).map(([t, label]) => {
        const rows = tables[t];
        const headers = rows.length ? Object.keys(rows[0]) : ['(sin datos)'];
        return { name: label, headers, rows: rows.map((r) => headers.map((h) => (r[h] !== null && typeof r[h] === 'object' ? JSON.stringify(r[h]) : r[h]))) };
      }));
    } catch (err) { showError(err); }
    setBusy(false); onProgress('');
  }

  async function restore() {
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'control-negocio' || !data.tables) throw new Error('Este archivo no es una copia de seguridad de este sistema.');
      const counts = TABLES.filter(([t]) => data.tables[t]?.length);
      const ok = await openModal((close) => (
        <Modal title="Confirmar restauración" onClose={() => close(false)}
          footer={<><button className="btn" onClick={() => close(false)}>Cancelar</button><button className="btn btn-danger" data-go onClick={() => close(true)}>Sí, restaurar</button></>}>
          <div className="alert alert-danger">Se borrarán los datos actuales y se reemplazarán por la copia del {fmtDate(data.created_at, true)}.</div>
          <ul className="small">{counts.map(([t, l]) => <li key={t}>{l}: {num(data.tables[t].length, 0)}</li>)}</ul>
        </Modal>
      ));
      if (!ok) return;
      const pass = await promptDialog('Confirma con tu contraseña', { label: 'Contraseña', type: 'password', okText: 'Restaurar' });
      if (pass === null) return;
      await reauth(pass);
      setBusy(true);
      const res = check(await sb.rpc('restore_backup', { p_data: data }));
      toast(`Restauración completa: ${Object.values(res).reduce((a, b) => a + b, 0)} registros.`);
      setTimeout(() => location.reload(), 1500);
    } catch (err) { showError(err); setBusy(false); }
  }

  return (
    <>
      <div className="grid grid-2">
        <div className="card grid">
          <h3>Descargar copia de seguridad</h3>
          <p className="small muted">Guarda todos los datos del negocio en un archivo. Hazlo al menos una vez por semana y guarda el archivo fuera de esta computadora (por ejemplo en Google Drive o una memoria USB).</p>
          <p className="small">Última copia descargada en este equipo: <strong>{last ? fmtDate(last, true) : 'nunca'}</strong></p>
          <div className="toolbar">
            <button className="btn btn-primary" data-json disabled={busy} onClick={downloadJson}>Descargar copia completa (.json)</button>
            <button className="btn" data-xlsx disabled={busy} onClick={downloadXlsx}>Descargar todo en Excel</button>
          </div>
          <p className="small muted" data-progress>{progress}</p>
        </div>
        <div className="card grid">
          <h3>Restaurar desde una copia</h3>
          <p className="small muted">Reemplaza <strong>todos</strong> los datos actuales por los del archivo: productos, ventas, compras, caja, clientes y demás. Las cuentas de usuario se conservan. Descarga una copia actual antes de restaurar.</p>
          <input type="file" accept=".json,application/json" data-file onChange={(e) => setFile(e.target.files[0] || null)} />
          <div><button className="btn btn-danger" data-restore disabled={!file || busy} onClick={restore}>Restaurar</button></div>
        </div>
      </div>
      <div className="card">
        <h3>Protección de la información</h3>
        <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>
          <li>Supabase guarda la base de datos cifrada (AES-256) y todas las conexiones viajan cifradas por HTTPS.</li>
          <li>Cada tabla tiene reglas de acceso por rol: aunque alguien obtenga la dirección del sistema, sin una cuenta activa no puede leer nada.</li>
          <li>En el plan gratuito de Supabase no hay copias automáticas que puedas descargar. Por eso conviene la copia manual de esta pantalla.</li>
        </ul>
      </div>
    </>
  );
}
