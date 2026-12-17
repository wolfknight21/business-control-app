import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App.jsx';
import { installErrorHandlers } from './lib/logger.js';

installErrorHandlers();
createRoot(document.getElementById('app')).render(<App />);

// Solo en la compilación de pruebas de punta a punta (vite build --mode e2e)
if (import.meta.env.MODE === 'e2e') import('./lib/supabase.js').then(({ sb }) => { window.__sb = sb; });
