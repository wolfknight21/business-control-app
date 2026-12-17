// Descarga de datos en Excel, CSV y PDF
import { buildXlsx } from './xlsx.js?v=mxrzm7hl';
import { state } from './state.js?v=mxrzm7hl';
import { today, plainValue } from './ui.js?v=mxrzm7hl';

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
  const { jsPDF } = window.jspdf;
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

// Botones de exportación listos para usar
export function exportButtons() {
  return `<div class="toolbar">
    <button class="btn btn-sm" data-export="xlsx">Excel</button>
    <button class="btn btn-sm" data-export="csv">CSV</button>
    <button class="btn btn-sm" data-export="pdf">PDF</button>
  </div>`;
}

// Conecta los botones con una función que devuelve { title, columns, rows }
export function bindExport(root, getData) {
  root.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', async () => {
    const { title, columns, rows, headers: h, matrix, subtitle } = await getData();
    const { headers, rows: data } = matrix || (h ? { headers: h, rows } : toMatrix(columns, rows));
    const kind = b.dataset.export;
    if (kind === 'csv') exportCSV(title, headers, data);
    else if (kind === 'xlsx') exportXLSX(title, [{ name: title, headers, rows: data }]);
    else exportPDF(title, headers, data, { subtitle });
  }));
}

export { download };
