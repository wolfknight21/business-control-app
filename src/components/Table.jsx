// Tabla de datos. columns: [{ key, label, num, hidden, render(row) }]
export function Table({ columns, rows, actions, empty = 'No hay registros todavía.', rowKey = (r, i) => r.id ?? i }) {
  const cols = columns.filter((c) => !c.hidden);
  if (!rows.length) return <div className="table-wrap"><div className="empty">{empty}</div></div>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{cols.map((c) => <th key={c.key} className={c.num ? 'num' : ''}>{c.label}</th>)}{actions && <th />}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rowKey(r, i)} data-i={i}>
              {cols.map((c) => <td key={c.key} className={c.num ? 'num' : ''}>{c.render ? c.render(r) : String(r[c.key] ?? '')}</td>)}
              {actions && <td className="actions">{actions(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Tag({ children, kind = '' }) {
  return <span className={`tag ${kind ? 'tag-' + kind : ''}`}>{children}</span>;
}

export function Stat({ label, value }) {
  return <div className="card stat"><span className="label-caps">{label}</span><span className="stat-value">{value}</span></div>;
}

export function Loading() {
  return <div className="loading">Cargando…</div>;
}
