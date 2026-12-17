const rateLimit = require('express-rate-limit');
const config = require('../config');

const tooMany = { message: 'Trop de tentatives. Réessayez dans quelques minutes.' };

// Inscription, connexion, mot de passe oublié
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.rateLimitMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany,
});

// Connexion administrateur : plus strict
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Math.max(5, Math.floor(config.rateLimitMax / 2)),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany,
});

// Création de commandes : évite le spam de fausses commandes
const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.orderRateLimitMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany,
});

// Saisie et renvoi du code de vérification d'e-mail (assez large pour un humain qui se trompe, trop étroit pour deviner un code)
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Math.max(config.rateLimitMax, 15),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany,
});

// Demandes de questions anti-robot : assez large pour un humain qui se trompe, pas pour un robot
const humanLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Math.max(config.rateLimitMax * 3, 60),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany,
});

// Votes de produits : large pour quelqu'un qui note plusieurs produits, étroit pour un script
const ratingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Math.max(config.rateLimitMax * 2, 40),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: tooMany,
});

module.exports = { authLimiter, adminLimiter, orderLimiter, verifyLimiter, humanLimiter, ratingLimiter };
