// Reglas para contraseñas nuevas
const COMMON = ['contrasena', 'contraseña', 'password', 'qwerty', 'admin', '123456', 'abc123', 'guatemala', 'negocio'];

export const PASSWORD_RULES = [
  ['len', 'Al menos 10 caracteres', (p) => p.length >= 10],
  ['upper', 'Una letra mayúscula', (p) => /\p{Lu}/u.test(p)],
  ['lower', 'Una letra minúscula', (p) => /\p{Ll}/u.test(p)],
  ['digit', 'Un número', (p) => /\d/.test(p)],
  ['symbol', 'Un símbolo, como ! @ # $ % o -', (p) => /[^\p{L}\d\s]/u.test(p)]
];

// Devuelve el primer problema en palabras, o '' si la contraseña está bien
export function passwordProblem(p, { email = '' } = {}) {
  const missing = PASSWORD_RULES.filter(([, , ok]) => !ok(p)).map(([, label]) => label.toLowerCase());
  if (missing.length) return `A la contraseña le falta: ${missing.join(', ')}.`;
  const low = p.toLowerCase();
  const user = email.split('@')[0].toLowerCase();
  if (user.length >= 4 && low.includes(user)) return 'La contraseña no puede llevar tu correo.';
  if (COMMON.some((w) => low.includes(w))) return 'La contraseña lleva una palabra muy fácil de adivinar. Usa otra.';
  if (/(.)\1\1/.test(p)) return 'La contraseña no puede repetir el mismo carácter tres veces seguidas.';
  return '';
}
