// Pantalla genérica de listado con búsqueda, alta, edición, eliminación y exportación
import { sb, check } from './supabase.js?v=mxrzm7hl';
import { esc, modal, formFields, readFields, validate, tableHtml, toast, showError, debounce } from './ui.js?v=mxrzm7hl';
import { exportButtons, bindExport } from './export.js?v=mxrzm7hl';
import { sensitiveAction, uploadImage } from './data.js?v=mxrzm7hl';

/**
 * cfg: {
 *   table, title, select, order, ascending, columns, fields, searchKeys,
 *   canCreate, canEdit, canDelete, newLabel, beforeSave(values, row), afterSave(), extraActions(row), onAction(name,row),
 *   filters: html, applyFilters(query, root), note
 * }
 */
export async function crudPage(root, actionsBar, cfg) {
  let rows = [];
  root.innerHTML = `
    ${cfg.note ? `<div class="alert">${cfg.note}</div>` : ''}
    <div class="toolbar">
      <input type="search" class="grow" placeholder="Buscar…" data-search>
      ${cfg.filters || ''}
      <span class="spacer"></span>
      ${exportButtons()}
    </div>
    <div data-list><div class="loading">Cargando…</div></div>`;

  if (cfg.canCreate?.() !== false && cfg.fields) {
    actionsBar.innerHTML = `<button class="btn btn-primary" data-new>${esc(cfg.newLabel || 'Agregar')}</button>`;
    actionsBar.querySelector('[data-new]').addEventListener('click', () => openForm());
  }

  const list = root.querySelector('[data-list]');
  const search = root.querySelector('[data-search]');

  async function load() {
    // Si el usuario ya cambió de pantalla, no se vuelve a dibujar esta
    if (!list.isConnected) return;
    let q = sb.from(cfg.table).select(cfg.select || '*').order(cfg.order || 'id', { ascending: cfg.ascending ?? false });
    if (cfg.applyFilters) q = cfg.applyFilters(q, root);
    q = q.limit(cfg.limit || 2000);
    rows = check(await q);
    if (list.isConnected) draw();
  }

  function filtered() {
    const term = search.value.trim().toLowerCase();
    const base = cfg.clientFilter ? rows.filter((r) => cfg.clientFilter(r, root)) : rows;
    if (!term) return base;
    const keys = cfg.searchKeys || cfg.columns.map((c) => c.key);
    return base.filter((r) => keys.some((k) => String(typeof k === 'function' ? k(r) : r[k] ?? '').toLowerCase().includes(term)));
  }

  function draw() {
    const data = filtered();
    list.innerHTML = tableHtml(cfg.columns, data, {
      actions: (r) => [
        ...(cfg.extraActions ? [cfg.extraActions(r)] : []),
        cfg.fields && cfg.canEdit?.(r) !== false ? '<button class="btn btn-sm" data-act="edit">Editar</button>' : '',
        cfg.canDelete?.(r) !== false ? '<button class="btn btn-sm btn-danger" data-act="delete">Eliminar</button>' : ''
      ].join(' ')
    });
    list.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const row = data[Number(b.closest('tr').dataset.i)];
      try {
        if (b.dataset.act === 'edit') openForm(row);
        else if (b.dataset.act === 'delete') await remove(row);
        else await cfg.onAction?.(b.dataset.act, row, load);
      } catch (e) { showError(e); }
    }));
  }

  async function remove(row) {
    const label = row[cfg.labelKey || 'name'] || `#${row.id}`;
    const done = await sensitiveAction({
      action: 'eliminar', entity: cfg.table, entityId: row.id,
      summary: `Eliminar ${cfg.singular || 'registro'} "${label}"`,
      run: async () => { check(await sb.from(cfg.table).delete().eq('id', row.id)); }
    });
    if (done) { toast('Eliminado.'); await load(); cfg.afterSave?.(); }
  }

  async function openForm(row = null) {
    const fields = typeof cfg.fields === 'function' ? await cfg.fields(row) : cfg.fields;
    const { dialog, close } = modal({
      title: row ? `Editar ${cfg.singular || ''}` : (cfg.newLabel || 'Agregar'),
      body: formFields(fields, row || {}),
      footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-save>Guardar</button>',
      wide: fields.length > 8
    });
    dialog.querySelector('[data-save]').addEventListener('click', async (e) => {
      if (!validate(dialog)) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const values = readFields(dialog, fields);
        // Imágenes: sube el archivo si se eligió uno
        for (const f of fields.filter((x) => x.type === 'image')) {
          const file = dialog.querySelector(`[name="${f.name}__file"]`)?.files?.[0];
          if (file) values[f.name] = await uploadImage(file, cfg.table);
        }
        const payload = cfg.beforeSave ? await cfg.beforeSave(values, row) : values;
        const saved = row
          ? check(await sb.from(cfg.table).update(payload).eq('id', row.id).select().single())
          : check(await sb.from(cfg.table).insert(payload).select().single());
        toast(row ? 'Cambios guardados.' : 'Registro creado.');
        close();
        await cfg.afterSave?.(saved, !row);
        await load();
      } catch (err) { showError(err); btn.disabled = false; }
    });
  }

  search.addEventListener('input', debounce(draw, 150));
  root.querySelectorAll('[data-filter]').forEach((el) => el.addEventListener('change', () => load().catch(showError)));
  root.querySelectorAll('[data-local-filter]').forEach((el) => el.addEventListener('change', draw));
  bindExport(root, () => ({ title: cfg.title, columns: cfg.columns, rows: filtered() }));
  await load();
  return { reload: load, openForm };
}
