import { runExport } from '../lib/export.js';
import { showError } from '../lib/feedback.js';

// getData() devuelve { title, columns, rows } (o headers/matrix)
export function ExportButtons({ getData }) {
  const go = async (kind) => { try { runExport(kind, await getData()); } catch (e) { showError(e); } };
  return (
    <div className="toolbar">
      <button className="btn btn-sm" data-export="xlsx" onClick={() => go('xlsx')}>Excel</button>
      <button className="btn btn-sm" data-export="csv" onClick={() => go('csv')}>CSV</button>
      <button className="btn btn-sm" data-export="pdf" onClick={() => go('pdf')}>PDF</button>
    </div>
  );
}
