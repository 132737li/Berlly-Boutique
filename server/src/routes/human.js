const express = require('express');
const { createChallenge, verifyHuman } = require('../utils/human');
const { humanLimiter } = require('../middleware/limiters');

const router = express.Router();

router.get('/challenge', humanLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(createChallenge());
});

// Vérification seule (formulaire de contact, qui n'envoie rien au serveur)
router.post('/verify', humanLimiter, (req, res) => {
  const body = req.body || {};
  if (!verifyHuman(body.humanToken, body.humanAnswer)) {
    return res.status(400).json({ message: 'Réponse incorrecte ou expirée. Répondez à la nouvelle question.', code: 'HUMAN_FAILED' });
  }
  res.json({ ok: true });
});

module.exports = router;
