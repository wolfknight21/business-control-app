// Lista de requisitos que se va marcando mientras se escribe la contraseña
import { PASSWORD_RULES } from '../lib/password.js';

export function PasswordHint({ value = '' }) {
  return (
    <ul className="pw-hint small" data-pw-hint aria-live="polite">
      {PASSWORD_RULES.map(([id, label, ok]) => {
        const pass = ok(value);
        return <li key={id} className={pass ? 'ok' : ''}>{pass ? '✓' : '○'} {label}</li>;
      })}
    </ul>
  );
}
