const crypto = require('crypto');
const config = require('../config');
const { sendMail } = require('../utils/mailer');
const express = require('express');

const Order = require('../models/Order');
const { getProduct, imageOf, salePrice } = require('../catalog');
const { requireUser } = require('../middleware/auth');
const { orderLimiter } = require('../middleware/limiters');
const { asyncHandler } = require('../middleware/errors');
const { serializeOrder } = require('../utils/serialize');
const { PHONE_RE, isString, clean } = require('../utils/validate');

const router = express.Router();

// Modes de paiement acceptés (true = paiement mobile : code de transaction obligatoire)
const PAYMENTS = {
  'Lumicash': true,
  'Ecocash': true,
  'PayPal': false,
  'Paiement à la livraison': false,
};
const REF_RE = /^[A-Za-z0-9-]{4,40}$/;

// Le panier reçu ne contient QUE des identifiants et des quantités.
// Nom, prix et image sont relus dans le catalogue du serveur : un faux prix envoyé est ignoré.
async function normalizeCart(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) return { error: 'Panier invalide ou vide.' };

  const lines = new Map();
  const products = new Map();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return { error: 'Panier invalide.' };

    const product = await getProduct(entry.id);
    if (!product) return { error: 'Un produit de votre panier n\'est plus en vente. Actualisez la page.' };
    products.set(product.slug, product);

    const { quantity } = entry;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return { error: 'Quantité invalide.' };

    const total = (lines.get(product.slug) || 0) + quantity;
    if (total > 99) return { error: 'Quantité invalide (99 maximum par produit).' };
    lines.set(product.slug, total);
  }

  const items = [...lines].map(([id, quantity]) => {
    const p = products.get(id);
    return { productId: p.slug, name: p.name, price: salePrice(p), quantity, image: imageOf(p) };
  });
  return { items };
}

const newOrderNumber = () => `CMD-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;


const fbu = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FBu`;

// Prévient la boutique à chaque nouvelle commande (en arrière-plan : n'empêche jamais le client de commander)
function notifyNewOrder(order, user) {
  if (!config.orderNotifyEmail) return;

  const lines = order.cart.map((i) => `- ${i.name} x${i.quantity} = ${fbu(i.price * i.quantity)}`).join('\n');
  const adminPage = config.clientUrl ? `${config.clientUrl}/${config.adminAreaPath.replace(/[^/]*$/, '')}commandes.html` : '';

  sendMail({
    to: config.orderNotifyEmail,
    subject: `Nouvelle commande ${order.orderNumber} - ${fbu(order.total)}`,
    text:
      `Une nouvelle commande vient d'être enregistrée sur Berlly Boutique.\n\n` +
      `Commande : ${order.orderNumber}\n` +
      `Client : ${order.name} (@${user.username})\n` +
      `Téléphone : ${order.phone}\n` +
      `E-mail : ${order.email}\n` +
      `Adresse : ${order.address}\n\n` +
      `Produits :\n${lines}\n\n` +
      `Total : ${fbu(order.total)}\n` +
      `Paiement : ${order.payment}${order.transactionRef ? ` (code ${order.transactionRef})` : ''}\n` +
      (adminPage ? `\nVoir et traiter la commande : ${adminPage}\n` : '') +
      `\nPensez à vérifier le paiement avant de confirmer.`,
  }).catch((err) => console.error("Notification de nouvelle commande impossible :", err.message));
}

/* ---------- Passer une commande ---------- */
router.post('/', requireUser, orderLimiter, asyncHandler(async (req, res) => {
  const body = req.body || {};

  const user = req.user;
  if (user.emailVerified === false) {
    return res.status(403).json({
      message: 'Vérifiez votre adresse e-mail avant de commander (un code vous a été envoyé).',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  const name = clean(body.name, 80);
  const phone = clean(body.phone, 30);
  const address = clean(body.address, 300);

  if (!name || !phone || !address) {
    return res.status(400).json({ message: 'Veuillez remplir tous les champs obligatoires.' });
  }
  if (!PHONE_RE.test(phone)) return res.status(400).json({ message: 'Numéro de téléphone invalide.' });

  const { items, error } = await normalizeCart(body.cart);
  if (error) return res.status(400).json({ message: error });

  const payment = isString(body.payment) ? body.payment.trim() : '';
  if (!Object.prototype.hasOwnProperty.call(PAYMENTS, payment)) {
    return res.status(400).json({ message: 'Mode de paiement invalide.' });
  }

  let transactionRef = '';
  if (PAYMENTS[payment]) {
    transactionRef = isString(body.transactionRef) ? body.transactionRef.trim().toUpperCase() : '';
    if (!REF_RE.test(transactionRef)) {
      return res.status(400).json({ message: 'Code de transaction invalide (4 à 40 lettres, chiffres ou tirets).' });
    }
    // Un même code de paiement ne peut pas servir pour deux commandes
    if (await Order.findOne({ transactionRef })) {
      return res.status(409).json({ message: 'Ce code de transaction a déjà été utilisé.' });
    }
  }

  // Le total est calculé ici, à partir des prix du catalogue
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const data = { user: user._id, email: user.email, name, phone, address, cart: items, total, payment, transactionRef };

  let order;
  for (let attempt = 0; attempt < 3 && !order; attempt++) {
    try {
      order = await Order.create({ ...data, orderNumber: newOrderNumber() });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err; // numéro déjà pris : on réessaie
    }
  }
  if (!order) throw new Error('Impossible de générer un numéro de commande');

  notifyNewOrder(order, user);

  res.status(201).json({ order: serializeOrder(order) });
}));

/* ---------- Mes commandes ---------- */
router.get('/mine', requireUser, asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.userId }).sort({ createdAt: -1 });
  res.json({ orders: orders.map(serializeOrder) });
}));

module.exports = router;
