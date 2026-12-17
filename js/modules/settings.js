// Configuración del negocio
import { sb, check } from '../supabase.js?v=mxrzm7hl';
import { formFields, readFields, validate, toast, showError } from '../ui.js?v=mxrzm7hl';
import { uploadImage } from '../data.js?v=mxrzm7hl';
import { loadSettings } from '../app.js?v=mxrzm7hl';
import { photoBlock, bindPhotoBlock } from '../profile.js?v=mxrzm7hl';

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

export async function render(root) {
  const s = await loadSettings();
  root.innerHTML = `
    <div class="card grid" style="max-width:820px" data-photo>
      <h3>Mi foto de perfil</h3>
      <p class="small muted">Aparece arriba a la derecha junto a tu nombre y rol. Cada usuario puede cambiar la suya tocando su nombre.</p>
      ${photoBlock()}
    </div>
    <h3>Datos del negocio</h3>
    <form class="card grid" data-form style="max-width:820px">
      ${formFields(FIELDS, s)}
      <div class="alert small">La facturación electrónica FEL queda pendiente hasta que el negocio esté registrado en el SAT. Por ahora el comprobante sale como "Documento sin validez fiscal".</div>
      <div class="toolbar"><span class="spacer"></span><button class="btn btn-primary" type="submit">Guardar cambios</button></div>
    </form>
    <h3>Facturación</h3>
    ${'invoice_series' in s ? `
    <form class="card grid" data-invoice style="max-width:820px">
      <p class="small muted">Estos datos salen en cada factura que se imprime o se descarga en PDF. El NIT, la dirección, el teléfono y el logotipo se toman de los datos del negocio.</p>
      ${formFields(INVOICE_FIELDS, s)}
      <div class="toolbar"><button class="btn" type="button" data-preview>Ver ejemplo en PDF</button><span class="spacer"></span><button class="btn btn-primary" type="submit">Guardar facturación</button></div>
    </form>` : `<div class="card alert" style="max-width:820px">Falta preparar la base de datos para las facturas. Ejecuta <span class="mono">supabase/migracion-02-facturas.sql</span> en el SQL Editor de Supabase y recarga esta página.</div>`}`;
  bindPhotoBlock(root.querySelector('[data-photo]'), () => render(root));
  const inv = root.querySelector('[data-invoice]');
  if (inv) {
    inv.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!validate(inv)) return;
      const btn = inv.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        const v = readFields(inv, INVOICE_FIELDS);
        check(await sb.from('business_settings').update({ ...v, updated_at: new Date().toISOString() }).eq('id', 1));
        Object.assign(s, v);
        toast('Datos de facturación guardados.');
      } catch (err) { showError(err); }
      btn.disabled = false;
    });
    inv.querySelector('[data-preview]').addEventListener('click', async () => {
      try {
        const { samplePdf } = await import('../invoice-pdf.js?v=mxrzm7hl');
        await samplePdf({ ...s, ...readFields(inv, INVOICE_FIELDS) });
      } catch (err) { showError(err); }
    });
  }
  const form = root.querySelector('[data-form]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validate(form)) return;
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const v = readFields(form, FIELDS);
      const file = form.querySelector('[name="logo_url__file"]').files[0];
      if (file) v.logo_url = await uploadImage(file, 'logo');
      check(await sb.from('business_settings').update({ ...v, updated_at: new Date().toISOString() }).eq('id', 1));
      toast('Configuración guardada.');
      setTimeout(() => location.reload(), 800);
    } catch (err) { showError(err); btn.disabled = false; }
  });
}
