const mongoose = require('mongoose');

// Catégories : chacune correspond à une page du site (visage.html, corps.html...).
// « autres » n'apparaît que dans la page « Tous les produits ».
const CATEGORIES = ['visage', 'cheveux', 'corps', 'parfums', 'maquillage', 'autres'];

const productSchema = new mongoose.Schema(
  {
    // Identifiant public (utilisé dans le panier et les commandes) : jamais modifié après création
    slug: { type: String, required: true, unique: true, immutable: true, match: /^[a-z0-9][a-z0-9-]{1,59}$/ },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    price: { type: Number, required: true, min: 1, max: 100000000 },
    category: { type: String, required: true, enum: CATEGORIES, index: true },
    featured: { type: Boolean, default: false },
    discountPercent: { type: Number, default: 0, min: 0, max: 90 }, // promotion en % (0 = aucune)
    active: { type: Boolean, default: true, index: true },
    image: { type: String, default: '', maxlength: 300 }, // chemin d'une image du site (produits de départ)
    hasImage: { type: Boolean, default: false },           // true = image envoyée depuis l'admin (voir ProductImage)
    // Cumul des notes (calculé à chaque vote : pas besoin de tout relire pour afficher la moyenne)
    ratingSum: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    position: { type: Number, default: () => Date.now(), index: true },
  },
  { timestamps: true }
);

const Product = mongoose.models.Product || mongoose.model('Product', productSchema);
Product.CATEGORIES = CATEGORIES;

module.exports = Product;
