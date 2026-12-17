// Categorías y marcas
import { crudPage } from '../crud.js?v=mxrzijro';

export async function render(root, { actions }) {
  root.innerHTML = `
    <div class="tabs"><button class="active" data-tab="categories">Categorías</button><button data-tab="brands">Marcas</button></div>
    <div data-body></div>`;
  const body = root.querySelector('[data-body]');
  const show = (table) => {
    root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === table));
    const isCat = table === 'categories';
    return crudPage(body, actions, {
      table,
      title: isCat ? 'Categorías' : 'Marcas',
      singular: isCat ? 'categoría' : 'marca',
      newLabel: isCat ? 'Nueva categoría' : 'Nueva marca',
      order: 'name', ascending: true,
      columns: [{ key: 'name', label: 'Nombre' }],
      fields: [{ name: 'name', label: 'Nombre', required: true, full: true }]
    });
  };
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
  await show('categories');
}
