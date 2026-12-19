/* Vérifie qu'aucun lien du site n'est cassé (pages, images, CSS, JS, sitemap, manifest, service worker).
   Usage : à la racine du projet  ->  node verifier-liens.js
   La casse est vérifiée (GitHub Pages distingue Image.webp de image.webp, pas Windows). */
const fs = require('fs');
const path = require('path');
const root = process.cwd();
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', 'server']);
const SKIP_FILES = new Set(['verifier-liens.js', 'relier-produits.js']); // scripts d'outillage, pas des pages du site
const problems = [];
const seenOk = new Set();

// existence avec casse exacte, dossier par dossier
function existsExact(rel) {
  const parts = rel.split('/').filter(Boolean);
  let dir = root;
  for (const part of parts) {
    let names;
    try { names = fs.readdirSync(dir); } catch (e) { return false; }
    if (!names.includes(part)) return false;
    dir = path.join(dir, part);
  }
  return true;
}
function isDir(rel) { try { return fs.statSync(path.join(root, rel)).isDirectory(); } catch (e) { return false; } }

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out); else out.push(full);
  }
  return out;
}
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const files = walk(root, []).filter((f) => !SKIP_FILES.has(rel(f)));

function isExternal(u) { return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(u) && !/^https:\/\/132737li\.github\.io\/Berlly-Boutique\//i.test(u); }

function resolve(fromFile, url) {
  url = url.replace(/^https:\/\/132737li\.github\.io\/Berlly-Boutique\//i, '');
  let clean = url.split('#')[0].split('?')[0];
  try { clean = decodeURI(clean); } catch (e) { /* garde tel quel */ }
  if (clean === '') return null;
  const base = url.startsWith('/') || /^https:\/\//i.test(url) ? '' : path.posix.dirname(rel(fromFile));
  return path.posix.normalize(path.posix.join(base === '.' ? '' : base, clean)).replace(/^\/+/, '');
}

function check(fromFile, url, kind, label) {
  if (!url || isExternal(url) || url.startsWith('#') || /^(mailto|tel|data|javascript):/i.test(url)) return;
  if (url.includes('${') || url.includes('{{')) return;
  const target = resolve(fromFile, url);
  if (target === null) return;
  const key = rel(fromFile) + ' -> ' + target;
  if (existsExact(target) || (isDir(target) && existsExact(target + '/index.html'))) { seenOk.add(key); return; }
  problems.push((label || rel(fromFile)) + ' : ' + kind + ' cassé -> ' + url);
}

for (const file of files) {
  const r = rel(file);
  if (/\.(html)$/.test(r)) {
    const t = fs.readFileSync(file, 'utf8');
    for (const m of t.matchAll(/\b(?:href|src|action|poster)\s*=\s*"([^"]*)"/g)) check(file, m[1], 'lien');
    for (const m of t.matchAll(/\bsrcset\s*=\s*"([^"]*)"/g)) for (const part of m[1].split(',')) check(file, part.trim().split(/\s+/)[0], 'image');
    // ancres internes (#id)
    for (const m of t.matchAll(/\bhref\s*=\s*"#([^"]+)"/g)) {
      if (!new RegExp('\\bid\\s*=\\s*"' + m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"').test(t)) problems.push(r + ' : ancre introuvable -> #' + m[1]);
    }
    // onclick="location.href='page.html'"
    for (const m of t.matchAll(/location(?:\.href)?\s*=\s*'([^']+)'/g)) check(file, m[1], 'redirection');
  } else if (/\.css$/.test(r)) {
    const t = fs.readFileSync(file, 'utf8');
    for (const m of t.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) check(file, m[1], 'url() CSS');
  } else if (/\.js$/.test(r) && !r.startsWith('gestion-')) {
    const t = fs.readFileSync(file, 'utf8');
    // pages citées dans le JS : 'connexion.html', "avis.html?order=" ...
    for (const m of t.matchAll(/['"`]((?:\.\.\/)?[A-Za-z0-9_-]+\.html)(?:[?#][^'"`]*)?['"`]/g)) check(path.join(root, '_page.html'), m[1].replace(/^\.\.\//, ''), 'page citée dans le JS', r); // les pages sont à la racine du site
  }
}

// sitemap.xml
if (existsExact('sitemap.xml')) {
  const t = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  for (const m of t.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const u = m[1].trim().replace(/^https:\/\/132737li\.github\.io\/Berlly-Boutique\/?/i, '');
    if (u && !existsExact(u)) problems.push('sitemap.xml : page inexistante -> ' + m[1]);
  }
}
// manifest.webmanifest
if (existsExact('manifest.webmanifest')) {
  try {
    const mf = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
    for (const icon of mf.icons || []) if (!existsExact(icon.src.replace(/^\.?\//, ''))) problems.push('manifest.webmanifest : icône introuvable -> ' + icon.src);
  } catch (e) { problems.push('manifest.webmanifest : JSON invalide'); }
}
// service worker : liste des fichiers mis en cache
if (existsExact('sw.js')) {
  const t = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const shell = /const SHELL = \[([\s\S]*?)\];/.exec(t);
  if (shell) for (const m of shell[1].matchAll(/'([^']+)'/g)) if (!existsExact(m[1])) problems.push('sw.js : fichier de la liste hors-ligne introuvable -> ' + m[1]);
}
// images des produits de départ (seed) : la casse compte
const seed = path.join(root, 'server/src/seed-products.js');
if (fs.existsSync(seed)) {
  for (const m of fs.readFileSync(seed, 'utf8').matchAll(/image:\s*"([^"]+)"/g)) if (!existsExact(m[1])) problems.push('server/src/seed-products.js : image introuvable -> ' + m[1]);
}

console.log(seenOk.size + ' liens vérifiés.');
if (problems.length === 0) console.log('Aucun lien cassé.');
else { console.log(problems.length + ' problème(s) :'); [...new Set(problems)].forEach((p) => console.log(' - ' + p)); process.exitCode = 1; }