const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');
const twoFactor = require('../utils/twoFactor');

function signToken(payload, expiresIn) {
  return jwt.sign(payload, config.jwtSecret, { algorithm: 'HS256', expiresIn });
}

// Jetons à usage limité (jamais acceptés comme session) :
//   '2fa-login' : mot de passe validé, il reste à saisir le code de l'application (5 minutes)
//   '2fa-setup' : administrateur sans double authentification, autorisé UNIQUEMENT à l'activer (15 minutes)
function signSpecialToken(typ, user, expiresIn) {
  return signToken({ sub: String(user._id), typ, tv: user.tokenVersion || 0 }, expiresIn);
}

function readToken(req) {
  const [type, token] = (req.headers.authorization || '').split(' ');
  return type === 'Bearer' && token ? verify(token) : null;
}

function verify(token) {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch (e) {
    return null;
  }
}

const expired = (res) => res.status(401).json({ message: 'Session expirée. Veuillez vous reconnecter.' });

// Charge le compte d'après un jeton et refuse : compte absent, suspendu, ou jeton antérieur à un changement de sécurité
async function loadUser(payload, res) {
  if (!payload || typeof payload.sub !== 'string' || !payload.sub) { expired(res); return null; }

  const user = await User.findById(payload.sub);
  if (!user) { res.status(401).json({ message: 'Compte introuvable. Veuillez vous reconnecter.' }); return null; }
  if ((payload.tv || 0) !== (user.tokenVersion || 0)) { expired(res); return null; }
  if (user.status === 'suspended') {
    res.status(403).json({ message: 'Ce compte est suspendu. Contactez Berlly Boutique.', code: 'ACCOUNT_SUSPENDED' });
    return null;
  }
  return user;
}

// Le jeton ne prouve que « qui » : le rôle et le statut sont relus dans la base à CHAQUE requête.
async function requireUser(req, res, next) {
  try {
    const payload = readToken(req);
    if (payload && payload.typ) return expired(res); // un jeton limité n'est jamais une session
    const user = await loadUser(payload, res);
    if (!user) return;

    req.user = user;
    req.userId = String(user._id);
    next();
  } catch (err) {
    next(err);
  }
}

// Identifie le visiteur s'il est connecté, SANS jamais refuser les autres (vote de produit ouvert à tous)
async function optionalUser(req, res, next) {
  try {
    const payload = readToken(req);
    if (payload && !payload.typ && typeof payload.sub === 'string') {
      const user = await User.findById(payload.sub);
      if (user && (payload.tv || 0) === (user.tokenVersion || 0) && user.status !== 'suspended') {
        req.user = user;
        req.userId = String(user._id);
      }
    }
  } catch (err) { /* jeton invalide : le visiteur est simplement anonyme */ }
  next();
}

// Session normale OU jeton d'activation de la double authentification (administrateur qui doit la configurer)
async function requireUserOrSetup(req, res, next) {
  try {
    const payload = readToken(req);
    if (!payload || payload.typ !== '2fa-setup') return requireUser(req, res, next);

    const user = await loadUser(payload, res);
    if (!user) return;
    req.user = user;
    req.userId = String(user._id);
    req.viaSetup = true;
    next();
  } catch (err) {
    next(err);
  }
}

function readSpecial(token, typ) {
  const payload = verify(token);
  return payload && payload.typ === typ ? payload : null;
}

function requireAdmin(req, res, next) {
  requireUser(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== 'admin') return res.status(403).json({ message: 'Accès réservé à l\'administrateur.' });
    // Double authentification OBLIGATOIRE pour les administrateurs, même avec une session déjà ouverte
    if (!twoFactor.isEnabled(req.user)) {
      return res.status(403).json({ message: 'La double authentification est obligatoire pour l\'administrateur. Reconnectez-vous pour l\'activer.', code: 'TWOFA_REQUIRED' });
    }
    next();
  });
}

const { isOwner } = require('../utils/owner');

module.exports = { signToken, signSpecialToken, readSpecial, optionalUser, requireUser, requireUserOrSetup, requireAdmin, isOwner };
