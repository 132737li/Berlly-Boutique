const express = require('express');
const { PRODUCTS } = require('../catalog');

const router = express.Router();

// Catalogue public (lecture seule) : le site s'en sert pour afficher les vrais prix dans le panier
router.get('/', (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ products: PRODUCTS });
});

module.exports = router;
