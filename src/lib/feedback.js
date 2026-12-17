// Avisos y ventanas que se pueden abrir desde cualquier parte del código,
// también fuera de React (por ejemplo, desde data.js).
let seq = 0;
let toasts = [];
let modals = [];
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function subscribeFeedback(l) { listeners.add(l); return () => listeners.delete(l); }
export const getToasts = () => toasts;
export const getModals = () => modals;

export function toast(msg, type = 'ok') {
  const id = ++seq;
  toasts = [...toasts, { id, msg, type }];
  emit();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit(); }, type === 'error' ? 6000 : 3500);
}

export function showError(err) {
  console.error(err);
  toast(err?.message || String(err), 'error');
}

// Abre una ventana. render(close) devuelve el contenido (normalmente un <Modal>).
// La promesa se resuelve con el valor que se pase a close(valor).
export function openModal(render) {
  return new Promise((resolve) => {
    const id = ++seq;
    const close = (value) => {
      if (!modals.some((m) => m.id === id)) return;
      modals = modals.filter((m) => m.id !== id);
      emit();
      resolve(value);
    };
    modals = [...modals, { id, render: () => render(close) }];
    emit();
  });
}

export function closeAllModals() {
  modals = [];
  emit();
}
