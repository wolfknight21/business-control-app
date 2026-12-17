// Ventana con un formulario simple. onSave(values) guarda; si lanza error se muestra y la ventana sigue abierta.
import { useRef, useState } from 'react';
import { openModal, showError } from '../lib/feedback.js';
import { Modal } from './Modal.jsx';
import { FormFields, readFields, validate } from './Form.jsx';

export function openFormModal({ title, fields, values = {}, okText = 'Guardar', intro = null, wide = false, onSave }) {
  return openModal((close) => <FormModal {...{ title, fields, values, okText, intro, wide, onSave, close }} />).then((v) => v === true);
}

function FormModal({ title, fields, values, okText, intro, wide, onSave, close }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!validate(ref.current)) return;
    setBusy(true);
    try { await onSave(readFields(ref.current, fields)); close(true); } catch (e) { showError(e); setBusy(false); }
  }
  return (
    <Modal title={title} wide={wide} onClose={() => close(false)}
      footer={<><button className="btn" onClick={() => close(false)}>Cancelar</button><button className="btn btn-primary" data-ok disabled={busy} onClick={save}>{okText}</button></>}>
      <form ref={ref} onSubmit={(e) => { e.preventDefault(); save(); }}>
        {intro}
        <FormFields fields={fields} values={values} />
      </form>
    </Modal>
  );
}
