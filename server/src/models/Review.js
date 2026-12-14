const mongoose = require('mongoose');

// Avis d'un client sur une commande livrée : note de 1 à 5 étoiles + commentaire
const reviewSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderNumber: { type: String, required: true, unique: true }, // un seul avis par commande
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', trim: true, maxlength: 1000 },
    // Nom affiché publiquement : prénom + initiale (ex : « Marie K. »)
    displayName: { type: String, default: 'Client', maxlength: 60 },
    // Modération : l'administrateur peut masquer un avis
    status: { type: String, enum: ['published', 'hidden'], default: 'published', index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.models.Review || mongoose.model('Review', reviewSchema);
