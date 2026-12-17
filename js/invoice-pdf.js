// Factura en PDF con los datos que define el administrador en Configuración
import { sb, check } from './supabase.js?v=mxrzm7hl';
import { state } from './state.js?v=mxrzm7hl';
import { money } from './ui.js?v=mxrzm7hl';

const UNI = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIUNO', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const DEC = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CEN = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function below1000(n) {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100), r = n % 100;
  let out = CEN[c];
  if (r) {
    const t = r < 30 ? UNI[r] : DEC[Math.floor(r / 10)] + (r % 10 ? ' Y ' + UNI[r % 10] : '');
    out = (out ? out + ' ' : '') + t;
  }
  return out;
}

// 1234.5 -> "MIL DOSCIENTOS TREINTA Y CUATRO QUETZALES CON 50/100"
export function amountInWords(amount, currency = 'QUETZALES') {
  const n = Math.floor(Math.abs(amount));
  const cents = Math.round((Math.abs(amount) - n) * 100);
  let words;
  if (n === 0) words = 'CERO';
  else {
    const millions = Math.floor(n / 1e6), thousands = Math.floor((n % 1e6) / 1000), rest = n % 1000;
    const parts = [];
    if (millions) parts.push(millions === 1 ? 'UN MILLÓN' : below1000(millions).replace(/UNO$/, 'UN') + ' MILLONES');
    if (thousands) parts.push(thousands === 1 ? 'MIL' : below1000(thousands).replace(/UNO$/, 'UN') + ' MIL');
    if (rest) parts.push(below1000(rest));
    words = parts.join(' ');
  }
  if (n === 1 && currency === 'QUETZALES') currency = 'QUETZAL';
  return `${words} ${currency} CON ${String(cents).padStart(2, '0')}/100`;
}

const CURRENCY_WORDS = { GTQ: 'QUETZALES', USD: 'DÓLARES', MXN: 'PESOS', HNL: 'LEMPIRAS', EUR: 'EUROS' };

async function imageData(url) {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  } catch { return null; }
}

// mode: 'download' guarda el archivo, 'print' lo abre listo para imprimir
export async function invoicePdf(invoiceId, { mode = 'download' } = {}) {
  const inv = check(await sb.from('invoices').select('*, invoice_items(*)').eq('id', invoiceId).single());
  inv.invoice_items.sort((a, b) => a.id - b.id);
  return output(await build(inv, state.settings), inv, mode);
}

// Ejemplo con los datos que el administrador está editando en Configuración
export async function samplePdf(s) {
  const items = [
    { description: 'Producto de ejemplo', quantity: 2, unit_price: 25, discount: 0, total: 50 },
    { description: 'Otro producto de ejemplo', quantity: 1, unit_price: 80, discount: 5, total: 75 }
  ];
  const total = 125, rate = Number(s.tax_rate || 0) / 100;
  const tax = s.prices_include_tax ? Math.round((total - total / (1 + rate)) * 100) / 100 : Math.round(total * rate * 100) / 100;
  const inv = {
    series: s.invoice_series || 'A', number: s.invoice_next_number || 1, issue_date: new Date().toISOString().slice(0, 10),
    customer_nit: 'CF', customer_name: 'Consumidor final', customer_address: 'Ciudad', notes: '',
    subtotal: 130, discount: 5, tax, total: s.prices_include_tax ? total : total + tax,
    status: 'emitida', fel_status: 'pendiente', invoice_items: items
  };
  return output(await build(inv, s), inv, 'print');
}

function output(doc, inv, mode) {
  const name = `factura-${inv.series}-${String(inv.number).padStart(6, '0')}.pdf`;
  if (mode === 'print') {
    doc.autoPrint();
    const url = URL.createObjectURL(doc.output('blob'));
    const w = window.open(url, '_blank');
    if (!w) doc.save(name);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } else doc.save(name);
  return doc;
}

async function build(inv, s) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const ink = [20, 20, 19], muted = [107, 106, 100];
  let y = 48;

  // Encabezado del emisor
  let x = 40;
  if (s.logo_url) {
    const img = await imageData(s.logo_url);
    if (img) { try { doc.addImage(img, 40, y - 8, 56, 56); x = 108; } catch { /* formato de imagen no soportado */ } }
  }
  doc.setTextColor(...ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text(s.business_name || '', x, y + 4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...muted);
  const emitter = [
    s.invoice_legal_name && s.invoice_legal_name !== s.business_name ? s.invoice_legal_name : '',
    s.nit ? `NIT: ${s.nit}` : '',
    s.invoice_establishment ? `Establecimiento: ${s.invoice_establishment}` : '',
    s.address || '',
    [s.phone ? `Tel. ${s.phone}` : '', s.invoice_email || ''].filter(Boolean).join(' · ')
  ].filter(Boolean);
  emitter.forEach((l, i) => doc.text(l, x, y + 18 + i * 12));

  // Recuadro de factura
  doc.setDrawColor(...ink); doc.setLineWidth(1);
  doc.roundedRect(W - 210, y - 14, 170, 70, 4, 4);
  doc.setTextColor(...ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text((s.invoice_title || 'Factura').toUpperCase(), W - 125, y + 4, { align: 'center' });
  doc.setFontSize(10); doc.setFont('helvetica', 'normal');
  doc.text(`Serie ${inv.series}  No. ${String(inv.number).padStart(6, '0')}`, W - 125, y + 22, { align: 'center' });
  doc.text(`Fecha: ${new Date(inv.issue_date + 'T00:00:00').toLocaleDateString('es-GT')}`, W - 125, y + 38, { align: 'center' });

  y = Math.max(y + 18 + emitter.length * 12, y + 66) + 16;

  // Receptor
  doc.setFillColor(250, 249, 246); doc.setDrawColor(230, 227, 218);
  doc.rect(40, y, W - 80, 48, 'FD');
  doc.setFontSize(8); doc.setTextColor(...muted);
  doc.text('NIT', 52, y + 14); doc.text('NOMBRE', 160, y + 14); doc.text('DIRECCIÓN', 52, y + 34);
  doc.setFontSize(10); doc.setTextColor(...ink);
  doc.text(String(inv.customer_nit), 74, y + 14); doc.text(String(inv.customer_name), 200, y + 14, { maxWidth: W - 250 }); doc.text(String(inv.customer_address), 104, y + 34, { maxWidth: W - 160 });
  y += 64;

  doc.autoTable({
    startY: y,
    head: [['Cant.', 'Descripción', 'Precio unitario', 'Descuento', 'Total'].map((t, i) => ({ content: t, styles: { halign: i === 1 ? 'left' : 'right' } }))],
    body: inv.invoice_items.map((i) => [Number(i.quantity).toLocaleString('es-GT'), i.description, money(i.unit_price), Number(i.discount) ? money(i.discount) : '', money(i.total)]),
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 5, textColor: [17, 24, 39], lineColor: [230, 227, 218], lineWidth: 0.5 },
    headStyles: { fillColor: ink, textColor: [250, 249, 246] },
    columnStyles: { 0: { halign: 'right', cellWidth: 44 }, 2: { halign: 'right', cellWidth: 90 }, 3: { halign: 'right', cellWidth: 74 }, 4: { halign: 'right', cellWidth: 84 } },
    margin: { left: 40, right: 40 }
  });
  y = doc.lastAutoTable.finalY + 16;

  // Totales
  const rows = [
    ['Subtotal', money(inv.subtotal)],
    ...(Number(inv.discount) ? [['Descuentos', '-' + money(inv.discount)]] : []),
    [`${s.tax_name} ${s.prices_include_tax ? 'incluido' : ''} (${Number(s.tax_rate)}%)`, money(inv.tax)]
  ];
  doc.setFontSize(10);
  rows.forEach(([k, v], i) => { doc.setTextColor(...muted); doc.text(k, W - 220, y + i * 14); doc.setTextColor(...ink); doc.text(v, W - 40, y + i * 14, { align: 'right' }); });
  y += rows.length * 14 + 6;
  doc.setDrawColor(...ink); doc.line(W - 220, y - 8, W - 40, y - 8);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
  doc.text('TOTAL', W - 220, y + 6); doc.text(money(inv.total), W - 40, y + 6, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...muted);
  doc.text(`Total en letras: ${amountInWords(Number(inv.total), CURRENCY_WORDS[s.currency_code] || s.currency_code)}`, 40, y + 6, { maxWidth: W - 300 });
  y += 36;

  // Notas y frases
  doc.setTextColor(...ink); doc.setFontSize(9);
  const lines = [s.invoice_regime, inv.notes, s.invoice_notes].filter(Boolean);
  lines.forEach((l) => { const t = doc.splitTextToSize(l, W - 80); doc.text(t, 40, y); y += t.length * 12 + 2; });

  // Pie
  const H = doc.internal.pageSize.getHeight();
  doc.setDrawColor(230, 227, 218); doc.line(40, H - 74, W - 40, H - 74);
  doc.setFontSize(9); doc.setTextColor(...muted);
  if (s.invoice_footer) doc.text(s.invoice_footer, W / 2, H - 58, { align: 'center' });
  doc.setFontSize(8);
  doc.text(inv.fel_status === 'certificada'
    ? `Autorización FEL: ${inv.fel_uuid} · Serie ${inv.fel_series} No. ${inv.fel_number}`
    : 'Documento sin validez fiscal · Pendiente de certificación FEL', W / 2, H - 44, { align: 'center' });

  if (inv.status === 'anulada') {
    doc.setTextColor(220, 38, 38); doc.setFontSize(60); doc.setFont('helvetica', 'bold');
    doc.text('ANULADA', W / 2, H / 2, { align: 'center', angle: 30 });
  }

  return doc;
}
