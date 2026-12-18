const crypto = require('crypto');
const express = require('express');

const config = require('../config');
const Product = require('../models/Product');
const ProductImage = require('../models/ProductImage');
const ProductRating = require('../models/ProductRating');
const { serializeProduct, SLUG_RE, discountOf } = require('../catalog');
const { asyncHandler } = require('../middleware/errors');
const { optionalUser } = require('../middleware/auth');
const { ratingLimiter } = require('../middleware/limiters');

const router = express.Router();

const IMAGE_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/;

// Liste publique : ?category=visage  et/ou  ?featured=1
router.get('/', asyncHandler(async (req, res) => {
  const { category, featured, promo } = req.query;
  const filter = { active: true };

  if (category !== undefined && category !== 'all') {
    if (typeof category !== 'string' || !Product.CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Catégorie invalide.' });
    }
    filter.category = category;
  }
  if (featured === '1') filter.featured = true;

  const products = await Product.find(filter).sort({ position: 1 });
  res.set('Cache-Control', 'public, max-age=0, must-revalidate'); // les étoiles changent à chaque vote : toujours revérifier (réponse 304 légère si rien n'a changé)
  const list = promo === '1' ? products.filter((p) => discountOf(p) > 0) : products; // ?promo=1 : seulement les produits en promotion
  res.json({ products: list.map((p) => serializeProduct(p)) });
}));

// Image d'un produit ajouté depuis l'admin
router.get('/:id/image', asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(404).json({ message: 'Image introuvable.' });

  const record = await ProductImage.findOne({ slug: req.params.id });
  const match = record && IMAGE_RE.exec(record.data);
  if (!match) return res.status(404).json({ message: 'Image introuvable.' });

  res.set({
    'Content-Type': match[1],
    'Cache-Control': 'public, max-age=3600',
    // Le site (autre domaine) doit pouvoir afficher cette image
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  res.send(Buffer.from(match[2], 'base64'));
}));

const DEVICE_RE = /^[a-zA-Z0-9-]{16,64}$/;
const IP_DAILY_CAP = 10; // votes nouveaux par adresse IP et par produit, sur 24 h (assez large pour un réseau mobile partagé)
const ipDigest = (ip) => crypto.createHmac('sha256', config.jwtSecret).update(`ip:${ip}`).digest('hex').slice(0, 32);

// Fiche d'un produit (page de détail)
router.get('/:id', asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(404).json({ message: 'Produit introuvable.' });
  const product = await Product.findOne({ slug: req.params.id, active: true });
  if (!product) return res.status(404).json({ message: 'Produit introuvable.' });

  res.set('Cache-Control', 'public, max-age=0, must-revalidate'); // les étoiles changent à chaque vote : toujours revérifier (réponse 304 légère si rien n'a changé)
  res.json({ product: serializeProduct(product) });
}));

// Voter pour un produit : ouvert à TOUS (connecté ou non). Un seul vote par produit et par visiteur, modifiable.
router.post('/:id/rate', ratingLimiter, optionalUser, asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(404).json({ message: 'Produit introuvable.' });

  const rating = req.body && req.body.rating;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: 'Choisissez une note de 1 à 5 étoiles.' });

  const product = await Product.findOne({ slug: req.params.id, active: true });
  if (!product) return res.status(404).json({ message: 'Produit introuvable.' });

  // Compte connecté : le vote est lié au compte ; sinon à l'identifiant anonyme de l'appareil
  let voter;
  if (req.user) {
    voter = `u:${req.userId}`;
  } else {
    const device = req.get('X-Device-Id') || '';
    if (!DEVICE_RE.test(device)) return res.status(400).json({ message: 'Impossible d\'enregistrer le vote. Rechargez la page et réessayez.' });
    voter = `d:${device}`;
  }

  const hash = ipDigest(req.ip);
  const existing = await ProductRating.findOne({ product: product.slug, voter });

  if (!existing) {
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const recent = (await ProductRating.find({ product: product.slug, ipHash: hash })).filter((r) => new Date(r.createdAt).getTime() > since);
    if (recent.length >= IP_DAILY_CAP) {
      return res.status(429).json({ message: 'Trop de votes depuis votre connexion pour ce produit aujourd\'hui. Réessayez demain.' });
    }
  }

  if (existing) {
    product.ratingSum = (product.ratingSum || 0) + rating - existing.rating;
    existing.rating = rating;
    existing.ipHash = hash;
    await existing.save();
  } else {
    await ProductRating.create({ product: product.slug, voter, ipHash: hash, rating });
    product.ratingSum = (product.ratingSum || 0) + rating;
    product.ratingCount = (product.ratingCount || 0) + 1;
  }
  await product.save({ timestamps: false }); // un vote ne doit pas changer la version de l'image du produit

  res.json({ rating: serializeProduct(product).rating, myRating: rating });
}));

module.exports = router;
