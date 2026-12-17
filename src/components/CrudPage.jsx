// Pantalla genérica de listado con búsqueda, alta, edición, eliminación y exportación
import { useState, useRef } from 'react';
import { sb, check } from '../lib/supabase.js';
import { toast, showError, openModal } from '../lib/feedback.js';
import { sensitiveAction, uploadImage } from '../lib/data.js';
import { useLoad, useDebounced } from '../lib/hooks.js';
import { PageActions } from '../Layout.jsx';
import { Table, Loading } from './Table.jsx';
import { ExportButtons } from './ExportButtons.jsx';
import { Modal } from './Modal.jsx';
import { FormFields, readFields, validate } from './Form.jsx';

/**
 * cfg: table, title, singular, newLabel, select, order, ascending, limit, columns, fields (lista o async (row) => lista),
 * searchKeys, canCreate(), canEdit(row), canDelete(row), labelKey, beforeSave(values, row), afterSave(saved, isNew),
 * extraActions(row, reload), formExtra(row), initialFilters, filters(f, setF), applyFilters(query, f), clientFilter(row, f), note
 */
export function CrudPage(cfg) {
  const [term, setTerm] = useState('');
  const q = useDebounced(term);
  const [f, setF] = useState(cfg.initialFilters || {});
  const { data: rows, reload } = useLoad(async () => {
    let query = sb.from(cfg.table).select(cfg.select || '*').order(cfg.order || 'id', { ascending: cfg.ascending ?? false });
    if (cfg.applyFilters) query = cfg.applyFilters(query, f);
    return check(await query.limit(cfg.limit || 2000));
  }, [cfg.table, JSON.stringify(f)]);

  const filtered = () => {
    const t = q.trim().toLowerCase();
    const base = (rows || []).filter((r) => !cfg.clientFilter || cfg.clientFilter(r, f));
    if (!t) return base;
    const keys = cfg.searchKeys || cfg.columns.map((c) => c.key);
    return base.filter((r) => keys.some((k) => String(typeof k === 'function' ? k(r) : r[k] ?? '').toLowerCase().includes(t)));
  };

  async function remove(row) {
    const label = row[cfg.labelKey || 'name'] || `#${row.id}`;
    const done = await sensitiveAction({
      action: 'eliminar', entity: cfg.table, entityId: row.id,
      summary: `Eliminar ${cfg.singular || 'registro'} "${label}"`,
      run: async () => { check(await sb.from(cfg.table).delete().eq('id', row.id)); }
    });
    if (done) { toast('Eliminado.'); await reload(); cfg.afterSave?.(); }
  }

  async function openForm(row = null) {
    try {
      const fields = typeof cfg.fields === 'function' ? await cfg.fields(row) : cfg.fields;
      const saved = await openModal((close) => <CrudForm cfg={cfg} fields={fields} row={row} close={close} />);
      if (saved) { await cfg.afterSave?.(saved, !row); await reload(); }
    } catch (e) { showError(e); }
  }

  const data = rows ? filtered() : [];
  return (
    <>
      {cfg.canCreate?.() !== false && cfg.fields && (
        <PageActions><button className="btn btn-primary" data-new onClick={() => openForm()}>{cfg.newLabel || 'Agregar'}</button></PageActions>
      )}
      {cfg.note && <div className="alert">{cfg.note}</div>}
      <div className="toolbar">
        <input type="search" className="grow" placeholder="Buscar…" data-search value={term} onChange={(e) => setTerm(e.target.value)} />
        {cfg.filters?.(f, (patch) => setF((old) => ({ ...old, ...patch })))}
        <span className="spacer" />
        <ExportButtons getData={() => ({ title: cfg.title, columns: cfg.columns, rows: filtered() })} />
      </div>
      <div data-list>
        {!rows ? <Loading /> : (
          <Table columns={cfg.columns} rows={data} empty={cfg.empty}
            actions={(r) => (
              <>
                {cfg.extraActions?.(r, reload)}{' '}
                {cfg.fields && cfg.canEdit?.(r) !== false && <button className="btn btn-sm" data-act="edit" onClick={() => openForm(r)}>Editar</button>}{' '}
                {cfg.canDelete?.(r) !== false && <button className="btn btn-sm btn-danger" data-act="delete" onClick={() => remove(r).catch(showError)}>Eliminar</button>}
              </>
            )} />
        )}
      </div>
    </>
  );
}

function CrudForm({ cfg, fields, row, close }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    const form = ref.current;
    if (!validate(form)) return;
    setBusy(true);
    try {
      const values = readFields(form, fields);
      // Imágenes: sube el archivo si se eligió uno
      for (const fd of fields.filter((x) => x.type === 'image')) {
        const file = form.querySelector(`[name="${fd.name}__file"]`)?.files?.[0];
        if (file) values[fd.name] = await uploadImage(file, cfg.table);
      }
      const payload = cfg.beforeSave ? await cfg.beforeSave(values, row) : values;
      const saved = row
        ? check(await sb.from(cfg.table).update(payload).eq('id', row.id).select().single())
        : check(await sb.from(cfg.table).insert(payload).select().single());
      toast(row ? 'Cambios guardados.' : 'Registro creado.');
      close(saved);
    } catch (err) { showError(err); setBusy(false); }
  }
  return (
    <Modal title={row ? `Editar ${cfg.singular || ''}` : (cfg.newLabel || 'Agregar')} wide={fields.length > 8} onClose={() => close(null)}
      footer={<><button className="btn" onClick={() => close(null)}>Cancelar</button><button className="btn btn-primary" data-save disabled={busy} onClick={save}>Guardar</button></>}>
      <form ref={ref} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormFields fields={fields} values={row || {}} />
        {cfg.formExtra?.(row)}
      </form>
    </Modal>
  );
}
