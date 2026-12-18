// Catalogue : les produits vivent dans la base (gérés depuis l'espace admin).
// Le navigateur n'envoie que identifiant + quantité ; nom et prix sont toujours relus ici.
const Product = require('./models/Product');
const { SEED_PRODUCTS } = require('./seed-products');

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,59}$/;

// Promotion : pourcentage de réduction fixé par l'admin (0 = aucune)
function discountOf(p) {
  const d = Number(p.discountPercent) || 0;
  return d > 0 && d <= 90 ? Math.round(d) : 0;
}

// Prix réellement payé (arrondi au FBu) : c'est CE prix que le serveur facture
function salePrice(p) {
  const d = discountOf(p);
  return d ? Math.max(1, Math.round((p.price * (100 - d)) / 100)) : p.price;
}

// Retourne le produit en vente correspondant à l'identifiant, ou null
async function getProduct(id) {
  if (typeof id !== 'string' || !SLUG_RE.test(id)) return null;
  const product = await Product.findOne({ slug: id, active: true });
  return product || null;
}

function imageOf(p) {
  if (p.hasImage) return `/api/products/${p.slug}/image`;
  return p.image || '';
}

// Ce qui sort de l'API (jamais d'_id Mongo)
function serializeProduct(p, { admin = false } = {}) {
  const version = new Date(p.updatedAt || p.createdAt || 0).getTime();
  const count = p.ratingCount || 0;
  const out = {
    id: p.slug,
    name: p.name,
    price: p.price,
    category: p.category,
    featured: !!p.featured,
    rating: { average: count ? Math.round(((p.ratingSum || 0) / count) * 10) / 10 : 0, count },
    image: p.hasImage ? `${imageOf(p)}?v=${version}` : imageOf(p),
  };
  const discount = discountOf(p);
  out.discount = discount;
  if (admin) {
    out.active = p.active !== false;
    out.salePrice = salePrice(p); // en admin, « price » reste le prix normal (celui qu'on modifie)
  } else if (discount) {
    out.oldPrice = p.price;
    out.price = salePrice(p);
  }
  return out;
}

// Au tout premier démarrage (base vide) : on y met les produits de départ
async function seedIfEmpty() {
  if ((await Product.countDocuments()) > 0) return 0;
  const base = Date.now();
  for (let i = 0; i < SEED_PRODUCTS.length; i++) {
    await Product.create({ ...SEED_PRODUCTS[i], position: base + i });
  }
  return SEED_PRODUCTS.length;
}

function slugify(text) {
  const base = String(text)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 50).replace(/-+$/g, '');
  return base.length >= 2 ? base : 'produit';
}

module.exports = { getProduct, imageOf, serializeProduct, seedIfEmpty, slugify, SLUG_RE, discountOf, salePrice };
