const express = require('express');

const config = require('../config');
const DeletionRequest = require('../models/DeletionRequest');
const { requireUser } = require('../middleware/auth');
const { verifyLimiter } = require('../middleware/limiters');
const { asyncHandler } = require('../middleware/errors');
const { sendMail } = require('../utils/mailer');
const { clean } = require('../utils/validate');

const router = express.Router();

const serialize = (r) => ({
  id: String(r._id),
  status: r.status,
  reason: r.reason,
  decisionNote: r.decisionNote || '',
  createdAt: r.createdAt,
  decidedAt: r.decidedAt || null,
});

// Ma dernière demande de suppression de compte
router.get('/deletion', requireUser, asyncHandler(async (req, res) => {
  const requests = await DeletionRequest.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ request: requests[0] ? serialize(requests[0]) : null });
}));

// Le client ne supprime jamais son compte lui-même : il explique pourquoi et attend l'accord de l'administrateur
router.post('/deletion', requireUser, verifyLimiter, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role === 'admin') return res.status(403).json({ message: 'Un compte administrateur ne peut pas demander sa suppression ici.' });

  const reason = clean(req.body && req.body.reason, 500);
  if (reason.length < 10) return res.status(400).json({ message: 'Expliquez pourquoi vous souhaitez supprimer votre compte (10 caractères minimum).' });

  const existing = await DeletionRequest.find({ user: user._id, status: 'pending' });
  if (existing.length) return res.status(409).json({ message: 'Vous avez déjà une demande en attente de réponse.' });

  const request = await DeletionRequest.create({
    user: user._id,
    snapshot: { name: user.name, username: user.username, email: user.email },
    reason,
  });

  if (config.orderNotifyEmail) {
    sendMail({
      to: config.orderNotifyEmail,
      subject: `Demande de suppression de compte : ${user.username}`,
      text: `${user.name} (@${user.username}, ${user.email}) demande la suppression de son compte.\n\nRaison :\n${reason}\n\nAccepter ou refuser : espace admin, page Utilisateurs.`,
    }).catch((err) => console.error("Notification de demande de suppression impossible :", err.message));
  }

  res.status(201).json({ request: serialize(request) });
}));

// Le client peut changer d'avis tant que l'administrateur n'a pas répondu
router.delete('/deletion', requireUser, asyncHandler(async (req, res) => {
  const pending = (await DeletionRequest.find({ user: req.user._id, status: 'pending' }))[0];
  if (!pending) return res.status(404).json({ message: 'Aucune demande en attente.' });

  pending.status = 'cancelled';
  pending.decidedAt = new Date();
  await pending.save();
  res.json({ request: serialize(pending) });
}));

module.exports = router;
