import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App.jsx';
import { installErrorHandlers } from './lib/logger.js';

installErrorHandlers();
createRoot(document.getElementById('app')).render(<App />);
