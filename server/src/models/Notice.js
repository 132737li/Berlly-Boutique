const mongoose = require('mongoose');

// Message de l'administrateur à un client (avertissement ou information), lié à une commande
const noticeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderNumber: { type: String, default: '', maxlength: 60 },
    kind: { type: String, enum: ['warning', 'info', 'review'], default: 'info' },
    message: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    readAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.models.Notice || mongoose.model('Notice', noticeSchema);
