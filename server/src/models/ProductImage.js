const mongoose = require('mongoose');

// Image envoyée depuis l'admin, gardée à part pour ne pas alourdir la liste des produits
const productImageSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    data: { type: String, required: true, maxlength: 400000 }, // data:image/webp;base64,...
  },
  { timestamps: true }
);

module.exports = mongoose.models.ProductImage || mongoose.model('ProductImage', productImageSchema);
