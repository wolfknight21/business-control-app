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
    </>
  );
}
