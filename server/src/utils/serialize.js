// Ce qui sort de l'API : jamais de hash de mot de passe, jamais d'_id Mongo brut.
// Les noms de champs (id, date, cart...) sont ceux que ton site utilise déjà.

const config = require('../config');
const twoFactor = require('./twoFactor');
const { isOwner } = require('./owner');

// Utilisateur « côté client » : ce que le site garde dans le navigateur.
// L'adresse de l'espace admin n'est donnée qu'à l'administrateur (elle n'apparaît dans aucun fichier public).
function serializeUser(u) {
  const out = {
    id: String(u._id),
    username: u.username || '',
    name: u.name || '',
    email: u.email,
    phone: u.phone || '',
    photo: u.photo || '',
    role: u.role === 'admin' ? 'admin' : 'user',
    emailVerified: u.emailVerified !== false,
    twoFactorEnabled: twoFactor.isEnabled(u),
    createdAt: u.createdAt,
  };
  if (out.role === 'admin') {
    out.adminPath = config.adminAreaPath;
    out.owner = isOwner(u);
  }
  return out;
}

// Utilisateur vu par l'administrateur (sans photo : trop lourde pour une liste)
function serializeAdminUser(u, ordersCount = 0) {
  return {
    id: String(u._id),
    username: u.username || '',
    name: u.name || '',
    email: u.email,
    phone: u.phone || '',
    role: u.role === 'admin' ? 'admin' : 'user',
    status: u.status === 'suspended' ? 'suspended' : 'active',
    emailVerified: u.emailVerified !== false,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt || null,
    warningsCount: u.warningsCount || 0,
    twoFactorEnabled: twoFactor.isEnabled(u),
    owner: isOwner(u),
    ordersCount,
  };
}

function serializeOrder(o) {
  return {
    id: o.orderNumber,
    userId: o.user ? String(o.user) : null,
    email: o.email,
    name: o.name,
    phone: o.phone,
    address: o.address,
    cart: (o.cart || []).map((i) => ({ name: i.name, price: i.price, quantity: i.quantity, image: i.image || '' })),
    total: o.total,
    payment: o.payment || '',
    transactionRef: o.transactionRef || '',
    status: o.status,
    date: o.createdAt,
  };
}

function serializeNotice(n) {
  return {
    id: String(n._id),
    kind: n.kind === 'warning' || n.kind === 'review' ? n.kind : 'info',
    message: n.message,
    orderId: n.orderNumber || '',
    createdAt: n.createdAt,
    read: !!n.readAt,
  };
}

module.exports = { serializeUser, serializeAdminUser, serializeOrder, serializeNotice };
