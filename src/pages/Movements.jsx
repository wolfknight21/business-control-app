// Entradas y salidas de inventario
import { useState } from 'react';
import { sb, check } from '../lib/supabase.js';
import { num, fmtDate, today, toISODate } from '../lib/format.js';
import { profilesMap } from '../lib/data.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { Table, Tag, Loading } from '../components/Table.jsx';
import { ExportButtons } from '../components/ExportButtons.jsx';

const KIND = { entrada: 'success', salida: 'warning', ajuste: '' };

export default function Movements() {
  const start = new Date(); start.setDate(start.getDate() - 30);
  const [term, setTerm] = useState('');
  const q = useDebounced(term);
  const [type, setType] = useState('');
  const [from, setFrom] = useState(toISODate(start));
  const [to, setTo] = useState(today());
  const { data: users } = useLoad(profilesMap, []);
  const { data: rows } = useLoad(async () => {
    let query = sb.from('stock_movements').select('*, products(name)').order('created_at', { ascending: false }).limit(3000);
    if (type) query = query.eq('type', type);
    if (from) query = query.gte('created_at', new Date(from + 'T00:00:00').toISOString());
    if (to) query = query.lte('created_at', new Date(to + 'T23:59:59').toISOString());
    return check(await query);
  }, [type, from, to]);

  const u = users || {};
  const columns = [
    { key: 'created_at', label: 'Fecha', render: (r) => fmtDate(r.created_at, true), export: (r) => fmtDate(r.created_at, true) },
    { key: 'product', label: 'Producto', render: (r) => r.products?.name || '', export: (r) => r.products?.name || '' },
    { key: 'type', label: 'Tipo', render: (r) => <Tag kind={KIND[r.type]}>{r.type}</Tag>, export: (r) => r.type },
    { key: 'quantity', label: 'Cantidad', num: true, render: (r) => num(r.quantity), export: (r) => Number(r.quantity) },
    { key: 'stock_after', label: 'Existencia después', num: true, render: (r) => num(r.stock_after), export: (r) => Number(r.stock_after) },
    { key: 'reason', label: 'Motivo' },
    { key: 'reference', label: 'Referencia' },
    { key: 'user', label: 'Usuario', render: (r) => u[r.user_id] || '', export: (r) => u[r.user_id] || '' }
  ];
  const t = q.trim().toLowerCase();
  const filtered = (rows || []).filter((r) => !t || [r.products?.name, r.reason, r.reference].some((v) => String(v || '').toLowerCase().includes(t)));

  return (
    <>
      <p className="muted small">Cada venta, compra, devolución o ajuste mueve el inventario automáticamente y queda registrado aquí.</p>
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar producto, motivo o referencia" data-q value={term} onChange={(e) => setTerm(e.target.value)} />
        <select data-type value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Todos</option><option value="entrada">Entradas</option><option value="salida">Salidas</option><option value="ajuste">Ajustes</option>
        </select>
        <input type="date" data-from value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" data-to value={to} onChange={(e) => setTo(e.target.value)} />
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: 'Movimientos de inventario', columns, rows: filtered })} />
      </div>
      <div data-list>{rows ? <Table columns={columns} rows={filtered} empty="No hay movimientos en este periodo." /> : <Loading />}</div>
    </>
  );
}
