// Campos de formulario a partir de una definición.
// fields: [{ name, label, type, options, required, full, step, min, placeholder, help, empty, numeric, nullable }]
// Los campos no son controlados: se leen al guardar con readFields(form, fields).
import { useState } from 'react';
import { toLocalInput } from '../lib/format.js';

export function FormFields({ fields, values = {} }) {
  return <div className="form-grid">{fields.map((f) => <Field key={f.name} f={f} value={values[f.name]} />)}</div>;
}

function Field({ f, value }) {
  const val = value ?? f.default ?? '';
  if (f.type === 'checkbox') {
    return <label className={`check ${f.full ? 'full' : ''}`}><input type="checkbox" name={f.name} defaultChecked={!!val} /> {f.label}</label>;
  }
  let input;
  if (f.type === 'select') {
    input = (
      <select name={f.name} required={f.required} defaultValue={val ?? ''}>
        {f.empty !== false && <option value="">{f.empty || 'Seleccionar'}</option>}
        {(f.options || []).map((o) => {
          const [ov, ol] = Array.isArray(o) ? o : [o, o];
          return <option key={ov} value={ov}>{ol}</option>;
        })}
      </select>
    );
  } else if (f.type === 'textarea') {
    input = <textarea name={f.name} required={f.required} placeholder={f.placeholder || ''} defaultValue={val} />;
  } else if (f.type === 'image') {
    input = <ImageInput name={f.name} value={val} />;
  } else {
    input = (
      <input name={f.name} type={f.type || 'text'} required={f.required} autoComplete="off"
        defaultValue={f.type === 'datetime-local' ? toLocalInput(val) : val}
        step={f.step} min={f.min} placeholder={f.placeholder || ''} />
    );
  }
  return (
    <label className={f.full ? 'field full' : 'field'}>
      <span>{f.label}{f.required ? ' *' : ''}</span>
      {input}
      {f.help && <small className="muted">{f.help}</small>}
    </label>
  );
}

function ImageInput({ name, value }) {
  const [preview, setPreview] = useState(value);
  return (
    <div className="toolbar">
      {preview ? <img src={preview} className="thumb" alt="" /> : <div className="thumb-empty" />}
      <input type="file" name={`${name}__file`} accept="image/*" className="grow"
        onChange={(e) => { const f = e.target.files[0]; if (f) setPreview(URL.createObjectURL(f)); }} />
      <input type="hidden" name={name} defaultValue={value} />
    </div>
  );
}

// Lee los valores de un formulario según la definición de campos
export function readFields(root, fields) {
  const out = {};
  for (const f of fields) {
    const el = root.querySelector(`[name="${f.name}"]`);
    if (!el) continue;
    if (f.type === 'checkbox') out[f.name] = el.checked;
    else if (f.type === 'number') out[f.name] = el.value === '' ? (f.nullable ? null : 0) : Number(el.value);
    else if (f.type === 'datetime-local') out[f.name] = el.value ? new Date(el.value).toISOString() : null;
    else if (f.type === 'date') out[f.name] = el.value || null;
    else if (f.type === 'select' && f.numeric) out[f.name] = el.value ? Number(el.value) : null;
    else out[f.name] = el.value.trim();
  }
  return out;
}

// Revisa los campos obligatorios y marca el primero que falta
export function validate(root) {
  const bad = [...root.querySelectorAll('input, select, textarea')].find((el) => !el.checkValidity());
  if (bad) { bad.reportValidity(); return false; }
  return true;
}
