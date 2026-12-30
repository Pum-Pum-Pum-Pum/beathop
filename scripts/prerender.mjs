import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const ssrDir = path.join(rootDir, 'dist-ssr');

const templatePath = path.join(distDir, 'index.html');
const template = fs.readFileSync(templatePath, 'utf-8');

if (!template.includes('<!-- BEATHOP_HEAD -->') || !template.includes('<!-- BEATHOP_APP -->')) {
  throw new Error('Built dist/index.html is missing BEATHOP_HEAD or BEATHOP_APP markers.');
}

const serverEntryPath = path.join(ssrDir, 'entry-server.js');
const { PRERENDER_ROUTES, renderRoute } = await import(pathToFileURL(serverEntryPath).href);

for (const route of PRERENDER_ROUTES) {
  const { head, html } = renderRoute(route);
  const pageHtml = template
    .replace('<!-- BEATHOP_HEAD -->', head)
    .replace('<!-- BEATHOP_APP -->', html);

  const outputPath =
    route === '/'
      ? path.join(distDir, 'index.html')
      : path.join(distDir, `${route.replace(/^\/+/, '')}.html`);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, pageHtml, 'utf-8');
  console.log(`[prerender] ${route} -> ${path.relative(rootDir, outputPath)}`);
}

fs.rmSync(ssrDir, { recursive: true, force: true });
console.log(`[prerender] Done (${PRERENDER_ROUTES.length} static routes generated).`);
