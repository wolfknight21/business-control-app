// Descarga de datos en Excel, CSV y PDF
import { buildXlsx } from './xlsx.js';
import { state } from './state.js';
import { today } from './format.js';
import { jsPDF } from './pdf.js';

function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();

// Convierte columnas + filas a una tabla plana
export function toMatrix(columns, rows) {
  const cols = columns.filter((c) => c.exportable !== false);
  return {
    headers: cols.map((c) => c.label),
    rows: rows.map((r) => cols.map((c) => plainValue(c, r)))
  };
}

export function exportCSV(title, headers, rows) {
  const cell = (v) => {
    let s = String(v ?? '');
    // Evita que Excel ejecute fórmulas escondidas en los datos
    if (/^[=+\-@]/.test(s) && typeof v !== 'number') s = "'" + s;
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  download(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), `${slug(title)}-${today()}.csv`);
}

export function exportXLSX(title, sheets) {
  download(buildXlsx(sheets), `${slug(title)}-${today()}.xlsx`);
}

export function exportPDF(title, headers, rows, { subtitle = '', landscape } = {}) {
  const wide = landscape ?? headers.length > 6;
  const doc = new jsPDF({ orientation: wide ? 'landscape' : 'portrait', unit: 'pt', format: 'letter' });
  const biz = state.settings?.business_name || 'Mi Negocio';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20, 20, 19);
  doc.text(title, 40, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(107, 106, 100);
  doc.text(`${biz} · Generado el ${new Date().toLocaleString('es-GT')}${subtitle ? ' · ' + subtitle : ''}`, 40, 60);
  doc.autoTable({
    head: [headers],
    body: rows.map((r) => r.map((v) => (typeof v === 'number' ? v.toLocaleString('es-GT', { maximumFractionDigits: 2 }) : String(v ?? '')))),
    startY: 74,
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 4, textColor: [17, 24, 39], lineColor: [230, 227, 218], lineWidth: 0.5 },
    headStyles: { fillColor: [20, 20, 19], textColor: [250, 249, 246], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 246] },
    margin: { left: 40, right: 40 },
    didDrawPage: (data) => {
      doc.setFontSize(8);
      doc.setTextColor(107, 106, 100);
      doc.text(`Página ${data.pageNumber}`, doc.internal.pageSize.getWidth() - 80, doc.internal.pageSize.getHeight() - 20);
    }
  });
  doc.save(`${slug(title)}-${today()}.pdf`);
}

// Varias tablas en un solo PDF, una después de otra (reporte completo)
// sections: [{ title, columns, rows }]
export function exportPDFSections(title, sections, { subtitle = '' } = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const biz = state.settings?.business_name || 'Mi Negocio';
  const pageH = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20, 20, 19);
  doc.text(title, 40, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(107, 106, 100);
  doc.text(`${biz} · Generado el ${new Date().toLocaleString('es-GT')}${subtitle ? ' · ' + subtitle : ''}`, 40, 60);
  let y = 84;
  for (const sec of sections) {
    const cols = sec.columns.filter((c) => c.exportable !== false);
    // Un título solo al pie de la hoja se ve mal: pasa a la siguiente
    if (y > pageH - 110) { doc.addPage(); y = 44; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 20, 19);
    doc.text(sec.title, 40, y);
    doc.autoTable({
      head: [cols.map((c) => c.label)],
      body: sec.rows.length ? sec.rows.map((r) => cols.map((c) => pdfValue(c, r))) : [[{ content: 'Sin datos en este periodo.', colSpan: cols.length }]],
      startY: y + 8,
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 4, textColor: [17, 24, 39], lineColor: [230, 227, 218], lineWidth: 0.5 },
      headStyles: { fillColor: [20, 20, 19], textColor: [250, 249, 246], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 249, 246] },
      columnStyles: Object.fromEntries(cols.map((c, i) => [i, c.num ? { halign: 'right' } : {}])),
      margin: { left: 40, right: 40 }
    });
    y = doc.lastAutoTable.finalY + 30;
  }
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 106, 100);
    doc.text(`Página ${i} de ${pages}`, doc.internal.pageSize.getWidth() - 100, pageH - 20);
  }
  doc.save(`${slug(title)}-${today()}.pdf`);
}

// En el PDF se usa el texto tal como se ve en pantalla (Q1,234.50 en lugar de 1234.5)
function pdfValue(c, r) {
  if (c.render) {
    const v = c.render(r);
    if (typeof v === 'string' || typeof v === 'number') return String(v);
  }
  const v = plainValue(c, r);
  return typeof v === 'number' ? v.toLocaleString('es-GT', { maximumFractionDigits: 2 }) : String(v ?? '');
}

// Valor plano de una columna para exportar
export function plainValue(c, r) {
  if (c.export) return c.export(r);
  const v = r[c.key];
  return v ?? '';
}

// Descarga según el tipo elegido. data: { title, columns, rows } o { title, headers, rows } o { title, matrix }
export function runExport(kind, { title, columns, rows, headers: h, matrix, subtitle }) {
  const { headers, rows: data } = matrix || (h ? { headers: h, rows } : toMatrix(columns, rows));
  if (kind === 'csv') exportCSV(title, headers, data);
  else if (kind === 'xlsx') exportXLSX(title, [{ name: title, headers, rows: data }]);
  else exportPDF(title, headers, data, { subtitle });
}

export { download };
