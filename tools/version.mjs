// Pone un número de versión en todas las rutas .js y .css para que el navegador
// descargue la versión nueva después de cada publicación.
// Uso: node tools/version.mjs
import fs from 'fs';
import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ver = Date.now().toString(36);
const files = ['index.html', ...fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f),
  ...fs.readdirSync(path.join(root, 'js/modules')).filter((f) => f.endsWith('.js')).map((f) => 'js/modules/' + f)];
for (const f of files) {
  const p = path.join(root, f);
  const src = fs.readFileSync(p, 'utf8');
  const out = src
    // import ... from './x.js' / import('./x.js') / `./modules/${m}.js`
    .replace(/(\.\/[\w/.${}-]*?\.js)(\?v=\w+)?(['"`])/g, `$1?v=${ver}$3`)
    // index.html: js/app.js y css/styles.css
    .replace(/((?:js\/app\.js|css\/styles\.css))(\?v=\w+)?(")/g, `$1?v=${ver}$3`);
  if (out !== src) fs.writeFileSync(p, out);
}
console.log('versión', ver);
