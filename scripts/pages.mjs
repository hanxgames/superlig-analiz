// GitHub Pages çıktısı: site/ içeriğini tam bir HTML belgesine sarıp dist/ klasörüne yazar.
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SITE = path.join(ROOT, 'site'), DIST = path.join(ROOT, 'dist');
fs.rmSync(DIST, { recursive: true, force: true }); fs.mkdirSync(DIST, { recursive: true });
const body = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
const title = (/<title>(.*?)<\/title>/.exec(body) || [])[1] || 'Süper Lig Maç Analizi';
const icon = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#14201C"/><path d="M13 6h9l-4 20H9z" fill="#C8102E"/></svg>');
const v = Date.now().toString(36);
const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="description" content="Süper Lig maçları için formül tabanlı tahmin ve analiz. Eğlence amaçlıdır.">
<link rel="icon" href="${icon}">
<style>html{color-scheme:light}:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
</head>
<body>
${body.replace('<script src="app.js"></script>', `<script src="app.js?v=${v}"></script>`).replace(/<title>.*?<\/title>\n?/, `<title>${title}</title>\n`)}
</body>
</html>
`;
fs.writeFileSync(path.join(DIST, 'index.html'), html);
fs.writeFileSync(path.join(DIST, 'app.js'), fs.readFileSync(path.join(SITE, 'app.js'), 'utf8').replace("fetch('data.json')", `fetch('data.json?v=${v}')`));
fs.copyFileSync(path.join(SITE, 'data.json'), path.join(DIST, 'data.json'));
if (fs.existsSync(path.join(SITE, 'logos'))) fs.cpSync(path.join(SITE, 'logos'), path.join(DIST, 'logos'), { recursive: true });
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
console.log('dist hazır:', fs.readdirSync(DIST).join(', '));
