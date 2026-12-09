const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const config = require('../config');
const Order = require('../models/Order');
const Product = require('../models/Product');
const ProductImage = require('../models/ProductImage');
const { serializeProduct, slugify, SLUG_RE } = require('../catalog');
const { signToken, requireAdmin } = require('../middleware/auth');
const { adminLimiter } = require('../middleware/limiters');
const { asyncHandler } = require('../middleware/errors');
const { serializeOrder } = require('../utils/serialize');
const { ORDER_ID_RE, isString, clean, validPhoto } = require('../utils/validate');

const router = express.Router();

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

/* ---------- Connexion administrateur ---------- */
router.post('/login', adminLimiter, asyncHandler(async (req, res) => {
  const { username, password } = req.body || {};

  if (!isString(username) || !isString(password)) {
    return res.status(400).json({ message: "Veuillez saisir le nom d'utilisateur et le mot de passe." });
  }
  if (!config.adminUsername || !config.adminPasswordHash) {
    return res.status(503).json({ message: "L'administration n'est pas configurée sur le serveur." });
  }

  let passwordOk = false;
  try {
    passwordOk = await bcrypt.compare(password, config.adminPasswordHash);
  } catch (e) {
    passwordOk = false;
  }

  if (!(safeEqual(username, config.adminUsername) && passwordOk)) {
    return res.status(401).json({ message: "Nom d'utilisateur ou mot de passe incorrect." });
  }

  res.json({ token: signToken({ sub: 'admin', role: 'admin' }, '8h') });
}));

/* ---------- Commandes ---------- */
router.get('/orders', requireAdmin, asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status && req.query.status !== 'all') {
    if (!isString(req.query.status) || !Order.STATUSES.includes(req.query.status)) {
      return res.status(400).json({ message: 'Statut invalide.' });
    }
    filter.status = req.query.status;
  }

  const orders = await Order.find(filter).sort({ createdAt: -1 });
  res.json({ orders: orders.map(serializeOrder) });
}));

router.patch('/orders/:id/status', requireAdmin, asyncHandler(async (req, res) => {
  const { status } = req.body || {};

  if (!ORDER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Numéro de commande invalide.' });
  if (!isString(status) || !Order.STATUSES.includes(status)) {
    return res.status(400).json({ message: 'Statut invalide.' });
  }

  const order = await Order.findOne({ orderNumber: req.params.id });
  if (!order) return res.status(404).json({ message: 'Commande introuvable.' });

  order.status = status;
  await order.save();
  res.json({ order: serializeOrder(order) });
}));

router.delete('/orders/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!ORDER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Numéro de commande invalide.' });

  const result = await Order.deleteOne({ orderNumber: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Commande introuvable.' });

  res.json({ message: 'Commande supprimée.' });
}));

/* ---------- Produits ---------- */
const sortedProducts = () => Product.find({}).sort({ position: 1 });

// Lit et vérifie les champs reçus. Retourne { values } ou { error }.
function readProductFields(body, { partial }) {
  const values = {};

  if (!partial || body.name !== undefined) {
    const name = clean(body.name, 120);
    if (name.length < 2) return { error: 'Le nom du produit est obligatoire (2 caractères minimum).' };
    values.name = name;
  }
  if (!partial || body.price !== undefined) {
    if (!Number.isInteger(body.price) || body.price < 1 || body.price > 100000000) {
      return { error: 'Prix invalide (nombre entier de FBu, supérieur à 0).' };
    }
    values.price = body.price;
  }
  if (!partial || body.category !== undefined) {
    if (!isString(body.category) || !Product.CATEGORIES.includes(body.category)) {
      return { error: 'Catégorie invalide.' };
    }
    values.category = body.category;
  }
  for (const flag of ['featured', 'active']) {
    if (body[flag] !== undefined) {
      if (typeof body[flag] !== 'boolean') return { error: 'Valeur invalide.' };
      values[flag] = body[flag];
    }
  }
  if (body.image !== undefined && body.image !== null && body.image !== '') {
    if (!validPhoto(body.image)) return { error: 'Image invalide (JPEG, PNG ou WebP, 300 Ko maximum).' };
    values.imageData = body.image;
  }
  if (body.removeImage === true) values.removeImage = true;

  return { values };
}

async function saveImage(slug, data) {
  const existing = await ProductImage.findOne({ slug });
  if (existing) {
    existing.data = data;
    await existing.save();
  } else {
    await ProductImage.create({ slug, data });
  }
}

router.get('/products', requireAdmin, asyncHandler(async (req, res) => {
  const products = await sortedProducts();
  res.json({ products: products.map((p) => serializeProduct(p, { admin: true })) });
}));

router.post('/products', requireAdmin, asyncHandler(async (req, res) => {
  const { values, error } = readProductFields(req.body || {}, { partial: false });
  if (error) return res.status(400).json({ message: error });

  const { imageData, removeImage, ...fields } = values;
  const base = slugify(fields.name);

  let product;
  for (let attempt = 0; attempt < 6 && !product; attempt++) {
    const slug = attempt === 0 ? base : `${base.slice(0, 50)}-${attempt + 1}`;
    if (await Product.findOne({ slug })) continue;
    try {
      product = await Product.create({
        ...fields, slug, hasImage: !!imageData, position: Date.now(),
      });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err; // slug pris entre-temps : on réessaie
    }
  }
  if (!product) return res.status(409).json({ message: 'Un produit du même nom existe déjà. Changez légèrement le nom.' });

  if (imageData) await saveImage(product.slug, imageData);
  res.status(201).json({ product: serializeProduct(product, { admin: true }) });
}));

router.patch('/products/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(400).json({ message: 'Produit invalide.' });

  const product = await Product.findOne({ slug: req.params.id });
  if (!product) return res.status(404).json({ message: 'Produit introuvable.' });

  const { values, error } = readProductFields(req.body || {}, { partial: true });
  if (error) return res.status(400).json({ message: error });

  const { imageData, removeImage, ...fields } = values;
  Object.assign(product, fields);

  if (imageData) {
    await saveImage(product.slug, imageData);
    product.hasImage = true;
  } else if (removeImage) {
    await ProductImage.deleteOne({ slug: product.slug });
    product.hasImage = false;
    product.image = '';
  }

  await product.save();
  res.json({ product: serializeProduct(product, { admin: true }) });
}));

router.delete('/products/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(400).json({ message: 'Produit invalide.' });

  const result = await Product.deleteOne({ slug: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Produit introuvable.' });

  await ProductImage.deleteOne({ slug: req.params.id });
  res.json({ message: 'Produit supprimé.' });
}));

module.exports = router;
