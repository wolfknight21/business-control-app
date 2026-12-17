// jsPDF con la extensión de tablas
import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';

applyPlugin(jsPDF);
export { jsPDF };
