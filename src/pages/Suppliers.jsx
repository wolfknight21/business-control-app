// Proveedores
import { CrudPage } from '../components/CrudPage.jsx';
import { isAdmin } from '../lib/state.js';

export default function Suppliers() {
  return (
    <CrudPage table="suppliers" title="Proveedores" singular="proveedor" newLabel="Nuevo proveedor" order="name" ascending
      canDelete={() => isAdmin()}
      columns={[
        { key: 'name', label: 'Proveedor', render: (r) => <strong>{r.name}</strong>, export: (r) => r.name },
        { key: 'nit', label: 'NIT' },
        { key: 'contact_name', label: 'Contacto' },
        { key: 'phone', label: 'Teléfono' },
        { key: 'email', label: 'Correo' }
      ]}
      fields={[
        { name: 'name', label: 'Nombre o razón social', required: true, full: true },
        { name: 'nit', label: 'NIT' },
        { name: 'contact_name', label: 'Persona de contacto' },
        { name: 'phone', label: 'Teléfono' },
        { name: 'email', label: 'Correo', type: 'email' },
        { name: 'address', label: 'Dirección', full: true },
        { name: 'notes', label: 'Notas', type: 'textarea', full: true }
      ]} />
  );
}
