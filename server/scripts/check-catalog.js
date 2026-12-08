// Vérifie que les prix écrits dans les pages HTML correspondent au catalogue du serveur.
// Usage : npm run check-catalog   (depuis le dossier server)
const fs = require('fs');
const path = require('path');
const { PRODUCTS, getProduct } = require('../src/catalog');

const siteDir = path.join(__dirname, '..', '..');
const RE = /(?:addToCart|addProductToCart)\('([^']*)',\s*'([^']*)',\s*(\d+),\s*'([^']*)'/g;

let problems = 0;
const seen = new Set();

for (const file of fs.readdirSync(siteDir).filter((f) => f.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(siteDir, file), 'utf8');
  for (const [, id, name, price] of html.matchAll(RE)) {
    seen.add(id);
    const product = getProduct(id);
    if (!product) { console.error(`✗ ${file} : produit "${id}" absent du catalogue`); problems++; continue; }
    if (product.price !== Number(price)) { console.error(`✗ ${file} : "${id}" affiché à ${price} FBu, catalogue = ${product.price} FBu`); problems++; }
    if (product.name !== name) { console.error(`✗ ${file} : "${id}" nommé "${name}", catalogue = "${product.name}"`); problems++; }
  }
}

for (const p of PRODUCTS) {
  if (!seen.has(p.id)) console.warn(`⚠ "${p.id}" est dans le catalogue mais dans aucune page`);
  if (!fs.existsSync(path.join(siteDir, p.image))) { console.error(`✗ image introuvable : ${p.image}`); problems++; }
}

if (problems) { console.error(`\n${problems} problème(s).`); process.exit(1); }
console.log(`✓ Catalogue cohérent (${PRODUCTS.length} produits).`);
