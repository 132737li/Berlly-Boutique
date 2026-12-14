const mongoose = require('mongoose');

// Demande de suppression de compte : le client explique pourquoi, l'administrateur accepte ou refuse
const deletionRequestSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Copie des informations du client : utile à l'historique une fois le compte supprimé
    snapshot: {
      name: { type: String, default: '' },
      username: { type: String, default: '' },
      email: { type: String, default: '' },
    },
    reason: { type: String, required: true, trim: true, minlength: 10, maxlength: 500 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending', index: true },
    decisionNote: { type: String, default: '', maxlength: 500 },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.models.DeletionRequest || mongoose.model('DeletionRequest', deletionRequestSchema);
