const express = require('express');

const config = require('../config');
const Order = require('../models/Order');
const Review = require('../models/Review');
const Notice = require('../models/Notice');
const { requireUser } = require('../middleware/auth');
const { verifyLimiter } = require('../middleware/limiters');
const { asyncHandler } = require('../middleware/errors');
const { sendMail } = require('../utils/mailer');
const { ORDER_ID_RE, clean } = require('../utils/validate');

const router = express.Router();

// Nom public : prénom + initiale du nom (« Marie K. ») pour protéger la vie privée
function publicName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Client';
  return parts.length > 1 ? `${parts[0]} ${parts[1][0].toUpperCase()}.` : parts[0];
}

const serializePublic = (r) => ({ id: String(r._id), name: r.displayName, rating: r.rating, comment: r.comment || '', date: r.createdAt });

// Avis publiés (page d'accueil) : les 12 plus récents + note moyenne
router.get('/', asyncHandler(async (req, res) => {
  const published = await Review.find({ status: 'published' }).sort({ createdAt: -1 });
  const average = published.length ? published.reduce((sum, r) => sum + r.rating, 0) / published.length : 0;

  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    average: Math.round(average * 10) / 10,
    count: published.length,
    reviews: published.slice(0, 12).map(serializePublic),
  });
}));

// Ma commande + savoir si j'ai déjà donné mon avis (page avis.html)
router.get('/order/:id', requireUser, asyncHandler(async (req, res) => {
  if (!ORDER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Numéro de commande invalide.' });

  const order = await Order.findOne({ orderNumber: req.params.id });
  if (!order || String(order.user) !== req.userId) return res.status(404).json({ message: 'Commande introuvable.' });

  const review = await Review.findOne({ orderNumber: order.orderNumber });
  res.json({
    order: { id: order.orderNumber, status: order.status, date: order.createdAt, items: order.cart.map((i) => i.name) },
    canReview: order.status === 'Livrée' && !review,
    review: review ? { rating: review.rating, comment: review.comment || '' } : null,
  });
}));

router.post('/', requireUser, verifyLimiter, asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (typeof body.orderId !== 'string' || !ORDER_ID_RE.test(body.orderId)) return res.status(400).json({ message: 'Numéro de commande invalide.' });
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) return res.status(400).json({ message: 'Choisissez une note de 1 à 5 étoiles.' });
  if (body.comment !== undefined && body.comment !== null && typeof body.comment !== 'string') return res.status(400).json({ message: 'Commentaire invalide.' });
  const comment = clean(body.comment || '', 1000);

  const order = await Order.findOne({ orderNumber: body.orderId });
  if (!order || String(order.user) !== req.userId) return res.status(404).json({ message: 'Commande introuvable.' });
  if (order.status !== 'Livrée') return res.status(400).json({ message: 'Vous pourrez donner votre avis une fois la commande livrée.' });
  if (await Review.findOne({ orderNumber: order.orderNumber })) return res.status(409).json({ message: 'Vous avez déjà donné votre avis sur cette commande. Merci !' });

  const review = await Review.create({
    user: req.user._id, orderNumber: order.orderNumber, rating: body.rating, comment, displayName: publicName(req.user.name),
  });

  // La demande d'avis disparaît des messages du client
  for (const notice of await Notice.find({ user: req.user._id, orderNumber: order.orderNumber, kind: 'review' })) {
    notice.readAt = new Date();
    await notice.save();
  }

  if (config.orderNotifyEmail) {
    sendMail({
      to: config.orderNotifyEmail,
      subject: `Nouvel avis ${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)} : commande ${order.orderNumber}`,
      text: `${review.displayName} a noté la commande ${order.orderNumber} : ${review.rating}/5.\n\n${comment || '(sans commentaire)'}\n\nModération : espace admin, page Avis.`,
    }).catch((err) => console.error("Notification d'avis impossible :", err.message));
  }

  res.status(201).json({ review: serializePublic(review) });
}));

module.exports = router;
