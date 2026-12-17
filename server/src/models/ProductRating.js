const mongoose = require('mongoose');

// Note (1 à 5 étoiles) donnée à un produit par un visiteur, connecté ou non.
// Un visiteur = un compte client (« u:<id> ») ou un identifiant d'appareil anonyme (« d:<uuid> ») : un seul vote par produit, modifiable.
const productRatingSchema = new mongoose.Schema(
  {
    product: { type: String, required: true, index: true }, // identifiant public du produit (slug)
    voter: { type: String, required: true, maxlength: 80 },
    // Empreinte (HMAC) de l'adresse IP : sert uniquement à limiter les votes en masse, l'adresse elle-même n'est jamais gardée
    ipHash: { type: String, default: '', index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
  },
  { timestamps: true }
);

productRatingSchema.index({ product: 1, voter: 1 }, { unique: true });

module.exports = mongoose.models.ProductRating || mongoose.model('ProductRating', productRatingSchema);
