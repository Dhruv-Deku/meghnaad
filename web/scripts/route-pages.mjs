// After `vite build`: every route gets its own copy of index.html (dist/how/index.html, ...), so any static host
// opens /how directly, with no rewrite rule. Express serves the same files and falls back to index.html as well.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
for (const route of ['how', 'evidence', 'proof', 'console']) {
  mkdirSync(join(dist, route), { recursive: true });
  copyFileSync(join(dist, 'index.html'), join(dist, route, 'index.html'));
}
console.log('route pages: /how /evidence /proof /console');
