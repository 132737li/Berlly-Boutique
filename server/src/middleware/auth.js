const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');

function signToken(payload, expiresIn) {
  return jwt.sign(payload, config.jwtSecret, { algorithm: 'HS256', expiresIn });
}

function readToken(req) {
  const [type, token] = (req.headers.authorization || '').split(' ');
  if (type !== 'Bearer' || !token) return null;
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch (e) {
    return null;
  }
}

// Le jeton ne prouve que « qui » : le rôle et le statut sont relus dans la base à CHAQUE requête.
// Suspendre ou supprimer un compte, ou retirer le rôle admin, agit donc immédiatement.
async function requireUser(req, res, next) {
  try {
    const payload = readToken(req);
    if (!payload || typeof payload.sub !== 'string' || !payload.sub) {
      return res.status(401).json({ message: 'Session expirée. Veuillez vous reconnecter.' });
    }

    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ message: 'Compte introuvable. Veuillez vous reconnecter.' });

    if (user.status === 'suspended') {
      return res.status(403).json({ message: 'Ce compte est suspendu. Contactez Berlly Boutique.', code: 'ACCOUNT_SUSPENDED' });
    }

    req.user = user;
    req.userId = String(user._id);
    next();
  } catch (err) {
    next(err);
  }
}

function requireAdmin(req, res, next) {
  requireUser(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== 'admin') return res.status(403).json({ message: 'Accès réservé à l\'administrateur.' });
    next();
  });
}

module.exports = { signToken, requireUser, requireAdmin };
