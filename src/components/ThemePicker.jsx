// Muestras de color para elegir el tema
import { useState } from 'react';
import { THEMES, currentTheme, setTheme } from '../lib/theme.js';

export function ThemePicker() {
  const [sel, setSel] = useState(currentTheme());
  return (
    <div className="theme-picker" data-theme-picker role="radiogroup" aria-label="Color de botones y menú">
      {THEMES.map(([id, label, hex]) => (
        <button key={id} type="button" role="radio" aria-checked={sel === id} data-theme={id} title={label}
          className={sel === id ? 'swatch active' : 'swatch'} onClick={() => { setTheme(id); setSel(id); }}>
          <span className="swatch-color" style={{ background: hex }}>{sel === id ? '✓' : ''}</span>
          <span className="swatch-label">{label}</span>
        </button>
      ))}
    </div>
  );
}
