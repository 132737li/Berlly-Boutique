const express = require('express');
const Product = require('../models/Product');
const ProductImage = require('../models/ProductImage');
const { serializeProduct, SLUG_RE } = require('../catalog');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

const IMAGE_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/;

// Liste publique : ?category=visage  et/ou  ?featured=1
router.get('/', asyncHandler(async (req, res) => {
  const { category, featured } = req.query;
  const filter = { active: true };

  if (category !== undefined && category !== 'all') {
    if (typeof category !== 'string' || !Product.CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Catégorie invalide.' });
    }
    filter.category = category;
  }
  if (featured === '1') filter.featured = true;

  const products = await Product.find(filter).sort({ position: 1 });
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ products: products.map((p) => serializeProduct(p)) });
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

module.exports = router;
