// Categorías y marcas
import { useState } from 'react';
import { CrudPage } from '../components/CrudPage.jsx';

export default function Catalogs() {
  const [table, setTable] = useState('categories');
  const isCat = table === 'categories';
  return (
    <>
      <div className="tabs">
        <button className={isCat ? 'active' : ''} data-tab="categories" onClick={() => setTable('categories')}>Categorías</button>
        <button className={!isCat ? 'active' : ''} data-tab="brands" onClick={() => setTable('brands')}>Marcas</button>
      </div>
      <div>
        <CrudPage key={table} table={table}
          title={isCat ? 'Categorías' : 'Marcas'} singular={isCat ? 'categoría' : 'marca'} newLabel={isCat ? 'Nueva categoría' : 'Nueva marca'}
          order="name" ascending
          columns={[{ key: 'name', label: 'Nombre' }]}
          fields={[{ name: 'name', label: 'Nombre', required: true, full: true }]} />
      </div>
    </>
  );
}
