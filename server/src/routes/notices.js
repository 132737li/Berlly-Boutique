const express = require('express');

const Notice = require('../models/Notice');
const { requireUser } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errors');
const { serializeNotice } = require('../utils/serialize');

const router = express.Router();
const ID_RE = /^[a-f0-9]{24}$/;

// Mes messages de l'administrateur (les plus récents d'abord, 20 maximum)
router.get('/', requireUser, asyncHandler(async (req, res) => {
  const notices = await Notice.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ notices: notices.slice(0, 20).map(serializeNotice) });
}));

// « J'ai compris » : marque mon message comme lu
router.post('/:id/read', requireUser, asyncHandler(async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Message invalide.' });

  const notice = await Notice.findById(req.params.id);
  // Un message d'un autre client est traité comme inexistant
  if (!notice || String(notice.user) !== req.userId) return res.status(404).json({ message: 'Message introuvable.' });

  if (!notice.readAt) {
    notice.readAt = new Date();
    await notice.save();
  }
  res.json({ notice: serializeNotice(notice) });
}));

module.exports = router;
