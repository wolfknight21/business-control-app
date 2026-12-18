// Configuración del negocio y de la factura
import { useRef, useState } from 'react';
import { sb, check } from '../lib/supabase.js';
import { toast, showError } from '../lib/feedback.js';
import { uploadImage } from '../lib/data.js';
import { loadSettings } from '../lib/auth.js';
import { useLoad } from '../lib/hooks.js';
import { samplePdf } from '../lib/invoice-pdf.js';
import { FormFields, readFields, validate } from '../components/Form.jsx';
import { PhotoBlock } from '../components/Profile.jsx';
import { Loading } from '../components/Table.jsx';
import { confirmDialog } from '../components/FeedbackHost.jsx';
import { ThemePicker } from '../components/ThemePicker.jsx';
import { loadExpenseCategories } from '../lib/expense-categories.js';

// Categorías de gastos: agregar, renombrar y eliminar
function ExpenseCategories() {
  const { data, reload } = useLoad(loadExpenseCategories, []);
  const [name, setName] = useState('');
  const [edit, setEdit] = useState({});
  if (!data) return <Loading />;
  if (!data.ready) {
    return <div className="card alert" style={{ maxWidth: 820 }}>Para poder editar las categorías de gastos, ejecuta <span className="mono">supabase/migracion-05-categorias-gastos.sql</span> en el SQL Editor de Supabase y recarga esta página.</div>;
  }
  const exists = (n, id) => data.rows.some((c) => c.id !== id && c.name.toLowerCase() === n.toLowerCase());

  async function add(e) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    if (exists(n)) { showError(new Error(`Ya existe la categoría "${n}".`)); return; }
    try {
      check(await sb.from('expense_categories').insert({ name: n }));
      setName(''); toast(`Categoría "${n}" agregada.`); await reload();
    } catch (err) { showError(err); }
  }

  async function rename(c) {
    const n = (edit[c.id] ?? c.name).trim();
    if (!n || n === c.name) return;
    if (exists(n, c.id)) { showError(new Error(`Ya existe la categoría "${n}".`)); return; }
    try {
      check(await sb.from('expense_categories').update({ name: n }).eq('id', c.id));
      // Los gastos que ya la usaban pasan al nombre nuevo
      check(await sb.from('expenses').update({ category: n }).eq('category', c.name));
      setEdit((x) => ({ ...x, [c.id]: undefined })); toast(`"${c.name}" ahora se llama "${n}".`); await reload();
    } catch (err) { showError(err); }
  }

  async function remove(c) {
    const { count } = await sb.from('expenses').select('id', { count: 'exact', head: true }).eq('category', c.name);
    const note = count ? ` Los ${count} gastos que ya la usan la conservan en su registro.` : '';
    if (!(await confirmDialog(`Eliminar la categoría "${c.name}".${note}`, { okText: 'Eliminar', danger: true }))) return;
    try {
      check(await sb.from('expense_categories').delete().eq('id', c.id));
      toast('Categoría eliminada.'); await reload();
    } catch (err) { showError(err); }
  }

  return (
    <div className="card grid" style={{ maxWidth: 820 }} data-expense-cats>
      <p className="small muted">Son las opciones que salen al registrar un gasto y la forma en que se agrupan en Reportes. Si cambias el nombre de una, los gastos que ya la usan se actualizan también.</p>
      {data.rows.map((c) => (
        <div className="toolbar" key={c.id} data-cat={c.name}>
          <input className="grow" value={edit[c.id] ?? c.name} aria-label="Nombre de la categoría"
            onChange={(e) => setEdit((x) => ({ ...x, [c.id]: e.target.value }))}
            onKeyDown={(e) => { if (e.key === 'Enter') rename(c); }} />
          <button className="btn btn-sm" type="button" data-rename disabled={(edit[c.id] ?? c.name).trim() === c.name} onClick={() => rename(c)}>Guardar</button>
          <button className="btn btn-sm btn-danger" type="button" data-remove onClick={() => remove(c)}>Eliminar</button>
        </div>
      ))}
      <form className="toolbar" onSubmit={add}>
        <input className="grow" data-new-cat placeholder="Nueva categoría, por ejemplo Publicidad" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" type="submit" data-add disabled={!name.trim()}>Agregar</button>
      </form>
    </div>
  );
}

const INVOICE_FIELDS = [
  { name: 'invoice_title', label: 'Título del documento', required: true, help: 'Ej. Factura, Factura Pequeño Contribuyente' },
  { name: 'invoice_legal_name', label: 'Razón social', help: 'Si queda vacío se usa el nombre comercial' },
  { name: 'invoice_establishment', label: 'Establecimiento', help: 'Nombre o número de establecimiento' },
  { name: 'invoice_regime', label: 'Régimen', help: 'Ej. Sujeto a pagos trimestrales, Pequeño contribuyente' },
  { name: 'invoice_series', label: 'Serie', required: true },
  { name: 'invoice_next_number', label: 'Siguiente número', type: 'number', min: 1, required: true },
  { name: 'invoice_email', label: 'Correo que aparece en la factura' },
  { name: 'invoice_notes', label: 'Nota que va en cada factura', type: 'textarea', full: true },
  { name: 'invoice_footer', label: 'Pie de la factura', full: true }
];

const FIELDS = [
  { name: 'business_name', label: 'Nombre comercial', required: true, full: true },
  { name: 'address', label: 'Dirección', full: true },
  { name: 'nit', label: 'NIT' },
  { name: 'phone', label: 'Teléfono' },
  { name: 'logo_url', label: 'Logotipo del negocio (sale en el menú y en los comprobantes)', type: 'image', full: true },
  { name: 'currency_symbol', label: 'Símbolo de moneda', required: true },
  { name: 'currency_code', label: 'Código de moneda', required: true, help: 'Ej. GTQ, USD, MXN' },
  { name: 'tax_name', label: 'Nombre del impuesto', required: true },
  { name: 'tax_rate', label: 'Porcentaje de impuesto', type: 'number', step: '0.01', min: 0, required: true },
  { name: 'prices_include_tax', label: 'Los precios de venta ya incluyen el impuesto', type: 'checkbox', full: true },
  { name: 'receipt_footer', label: 'Mensaje al pie del comprobante', full: true },
  { name: 'session_timeout_min', label: 'Cerrar sesión tras minutos sin uso', type: 'number', min: 1, required: true, help: 'Recomendado: 15. Cuenta también con el navegador cerrado o la computadora suspendida.' },
  { name: 'max_login_attempts', label: 'Intentos de acceso antes de bloquear', type: 'number', min: 1, required: true }
];

export default function Settings() {
  const { data: s, reload } = useLoad(loadSettings, []);
  const bizRef = useRef(null);
  const invRef = useRef(null);
  const [busy, setBusy] = useState('');
  if (!s) return <Loading />;

  async function saveBusiness(e) {
    e.preventDefault();
    const form = bizRef.current;
    if (!validate(form)) return;
    setBusy('biz');
    try {
      const v = readFields(form, FIELDS);
      const file = form.querySelector('[name="logo_url__file"]').files[0];
      if (file) v.logo_url = await uploadImage(file, 'logo');
      check(await sb.from('business_settings').update({ ...v, updated_at: new Date().toISOString() }).eq('id', 1));
      await reload();
      toast('Configuración guardada.');
    } catch (err) { showError(err); }
    setBusy('');
  }

  async function saveInvoice(e) {
    e.preventDefault();
    const form = invRef.current;
    if (!validate(form)) return;
    setBusy('inv');
    try {
      const v = readFields(form, INVOICE_FIELDS);
      check(await sb.from('business_settings').update({ ...v, updated_at: new Date().toISOString() }).eq('id', 1));
      await reload();
      toast('Datos de facturación guardados.');
    } catch (err) { showError(err); }
    setBusy('');
  }

  return (
    <>
      <div className="card grid" style={{ maxWidth: 820 }} data-photo>
        <h3>Mi foto de perfil</h3>
        <p className="small muted">Aparece arriba a la derecha junto a tu nombre y rol. Cada usuario puede cambiar la suya tocando su nombre.</p>
        <PhotoBlock />
      </div>
      <h3>Datos del negocio</h3>
      <form className="card grid" data-form style={{ maxWidth: 820 }} ref={bizRef} onSubmit={saveBusiness}>
        <FormFields fields={FIELDS} values={s} />
        <div className="alert small">La facturación electrónica FEL queda pendiente hasta que el negocio esté registrado en el SAT. Por ahora el comprobante sale como "Documento sin validez fiscal".</div>
        <div className="toolbar"><span className="spacer" /><button className="btn btn-primary" type="submit" disabled={busy === 'biz'}>Guardar cambios</button></div>
      </form>
      <h3>Categorías de gastos</h3>
      <ExpenseCategories />
      <h3>Facturación</h3>
      {'invoice_series' in s ? (
        <form className="card grid" data-invoice style={{ maxWidth: 820 }} ref={invRef} onSubmit={saveInvoice}>
          <p className="small muted">Estos datos salen en cada factura que se imprime o se descarga en PDF. El NIT, la dirección, el teléfono y el logotipo se toman de los datos del negocio.</p>
          <FormFields fields={INVOICE_FIELDS} values={s} />
          <div className="toolbar">
            <button className="btn" type="button" data-preview onClick={() => samplePdf({ ...s, ...readFields(invRef.current, INVOICE_FIELDS) }).catch(showError)}>Ver ejemplo en PDF</button>
            <span className="spacer" />
            <button className="btn btn-primary" type="submit" disabled={busy === 'inv'}>Guardar facturación</button>
          </div>
        </form>
      ) : (
        <div className="card alert" style={{ maxWidth: 820 }}>Falta preparar la base de datos para las facturas. Ejecuta <span className="mono">supabase/migracion-02-facturas.sql</span> en el SQL Editor de Supabase y recarga esta página.</div>
      )}
      <h3>Color del tema</h3>
      <div className="card grid" style={{ maxWidth: 820 }} data-theme-section>
        <p className="small muted">Cambia el color de los botones, del menú y de las gráficas. Solo hay colores oscuros para que las letras siempre se lean bien. Cada usuario elige el suyo desde su perfil (tocando su nombre arriba a la derecha) y se guarda en este navegador.</p>
        <ThemePicker />
      </div>
    </>
  );
}
