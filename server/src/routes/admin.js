const express = require('express');

const Order = require('../models/Order');
const User = require('../models/User');
const Product = require('../models/Product');
const ProductImage = require('../models/ProductImage');
const Notice = require('../models/Notice');
const ProductRating = require('../models/ProductRating');
const DeletionRequest = require('../models/DeletionRequest');
const Review = require('../models/Review');
const twoFactor = require('../utils/twoFactor');
const { isOwner } = require('../utils/owner');
const { requestReview } = require('../utils/reviewRequest');
const { sendMail } = require('../utils/mailer');
const { serializeProduct, slugify, SLUG_RE } = require('../catalog');
const { requireAdmin } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errors');
const { serializeOrder, serializeAdminUser, serializeNotice } = require('../utils/serialize');
const { ORDER_ID_RE, isString, clean, validPhoto } = require('../utils/validate');

const router = express.Router();

// L'administrateur se connecte comme tout le monde (POST /api/auth/login) avec son compte :
// le rôle « admin » est relu en base à chaque requête (middleware requireAdmin).

router.get('/orders', requireAdmin, asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status && req.query.status !== 'all') {
    if (!isString(req.query.status) || !Order.STATUSES.includes(req.query.status)) {
      return res.status(400).json({ message: 'Statut invalide.' });
    }
    filter.status = req.query.status;
  }

  const orders = await Order.find(filter).sort({ createdAt: -1 });
  res.json({ orders: orders.map(serializeOrder) });
}));

router.patch('/orders/:id/status', requireAdmin, asyncHandler(async (req, res) => {
  const { status } = req.body || {};

  if (!ORDER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Numéro de commande invalide.' });
  if (!isString(status) || !Order.STATUSES.includes(status)) {
    return res.status(400).json({ message: 'Statut invalide.' });
  }

  const order = await Order.findOne({ orderNumber: req.params.id });
  if (!order) return res.status(404).json({ message: 'Commande introuvable.' });

  const previous = order.status;
  order.status = status;
  await order.save();

  // Commande livrée : on demande son avis au client (une seule fois par commande)
  if (status === 'Livrée' && previous !== 'Livrée') {
    requestReview(order).catch((err) => console.error("Demande d'avis impossible :", err.message));
  }

  res.json({ order: serializeOrder(order) });
}));

router.delete('/orders/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!ORDER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Numéro de commande invalide.' });

  const result = await Order.deleteOne({ orderNumber: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Commande introuvable.' });

  res.json({ message: 'Commande supprimée.' });
}));

/* ---------- Message au client à partir d'une commande ---------- */
router.post('/orders/:id/notice', requireAdmin, asyncHandler(async (req, res) => {
  if (!ORDER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Numéro de commande invalide.' });

  const body = req.body || {};
  const kind = body.kind === 'warning' ? 'warning' : body.kind === 'info' ? 'info' : null;
  const message = clean(body.message, 1000);
  if (!kind) return res.status(400).json({ message: 'Type de message invalide.' });
  if (message.length < 10) return res.status(400).json({ message: 'Le message est trop court (10 caractères minimum).' });
  if (body.sendEmail !== undefined && typeof body.sendEmail !== 'boolean') return res.status(400).json({ message: 'Valeur invalide.' });

  const order = await Order.findOne({ orderNumber: req.params.id });
  if (!order) return res.status(404).json({ message: 'Commande introuvable.' });

  const target = order.user ? await User.findById(order.user) : null;
  if (!target) {
    return res.status(404).json({ message: "Le compte de ce client n'existe plus : contactez-le par WhatsApp.", code: 'USER_GONE' });
  }
  if (target.role === 'admin') return res.status(400).json({ message: 'Impossible d\'envoyer un avertissement à un administrateur.' });

  const notice = await Notice.create({ user: target._id, orderNumber: order.orderNumber, kind, message });

  if (kind === 'warning') {
    target.warningsCount = (target.warningsCount || 0) + 1;
    await target.save();
  }

  // Copie par e-mail (en arrière-plan : la réponse ne dépend pas du service d'envoi)
  if (body.sendEmail !== false) {
    sendMail({
      to: target.email,
      subject: kind === 'warning'
        ? `Avertissement concernant votre commande ${order.orderNumber} - Berlly Boutique`
        : `Message concernant votre commande ${order.orderNumber} - Berlly Boutique`,
      text: `Bonjour ${target.name || ''},\n\n${message}\n\nCommande concernée : ${order.orderNumber}\n\nBerlly Boutique\nWhatsApp : +257 67 52 97 51`,
    }).catch((err) => console.error("Envoi du message au client impossible :", err.message));
  }

  res.status(201).json({ notice: serializeNotice(notice), warningsCount: target.warningsCount || 0 });
}));

/* ---------- Utilisateurs ---------- */
const USER_ID_RE = /^[a-f0-9]{24}$/;
const USER_STATUSES = ['active', 'suspended'];

router.get('/users', requireAdmin, asyncHandler(async (req, res) => {
  const [users, orders, pending] = await Promise.all([
    User.find({}).sort({ createdAt: -1 }),
    Order.find({}),
    DeletionRequest.find({ status: 'pending' }),
  ]);

  const counts = new Map();
  for (const order of orders) {
    if (order.user) counts.set(String(order.user), (counts.get(String(order.user)) || 0) + 1);
  }
  const wantsDeletion = new Set(pending.map((r) => String(r.user)));

  res.json({
    users: users.map((u) => ({ ...serializeAdminUser(u, counts.get(String(u._id)) || 0), deletionRequested: wantsDeletion.has(String(u._id)) })),
  });
}));

// Cible valide d'une action de gestion : ni soi-même, ni le propriétaire ; un administrateur n'est modifiable que par le propriétaire
async function findManagedUser(req, res) {
  if (!USER_ID_RE.test(req.params.id)) { res.status(400).json({ message: 'Utilisateur invalide.' }); return null; }

  const target = await User.findById(req.params.id);
  if (!target) { res.status(404).json({ message: 'Utilisateur introuvable.' }); return null; }
  if (String(target._id) === req.userId) { res.status(400).json({ message: 'Vous ne pouvez pas modifier votre propre compte ici.' }); return null; }
  if (isOwner(target)) { res.status(400).json({ message: 'Le compte du propriétaire est protégé.' }); return null; }
  if (target.role === 'admin' && !isOwner(req.user)) {
    res.status(403).json({ message: 'Seul le propriétaire peut modifier un administrateur.' });
    return null;
  }
  return target;
}

router.patch('/users/:id', requireAdmin, asyncHandler(async (req, res) => {
  const target = await findManagedUser(req, res);
  if (!target) return;

  const body = req.body || {};
  let promoted = false;

  if ('status' in body) {
    if (!USER_STATUSES.includes(body.status)) return res.status(400).json({ message: 'Statut invalide.' });
    target.status = body.status;
  }
  if ('emailVerified' in body) {
    if (body.emailVerified !== true) return res.status(400).json({ message: 'Seule la validation de l\'e-mail est possible.' });
    target.emailVerified = true;
    target.verifyCodeHash = '';
  }

  // Promouvoir / rétrograder : réservé au propriétaire. Un administrateur promu devra activer la double authentification à sa prochaine connexion.
  if ('role' in body) {
    if (!isOwner(req.user)) return res.status(403).json({ message: 'Seul le propriétaire peut promouvoir ou rétrograder un utilisateur.' });
    if (body.role === 'admin') {
      if (target.role === 'admin') return res.status(400).json({ message: 'Ce compte est déjà administrateur.' });
      if (target.emailVerified === false) return res.status(400).json({ message: 'Son adresse e-mail doit d\'abord être vérifiée.' });
      if (target.status === 'suspended') return res.status(400).json({ message: 'Réactivez d\'abord ce compte.' });
      target.role = 'admin';
      target.promotedAt = new Date();
      promoted = true;
    } else if (body.role === 'user') {
      if (target.role !== 'admin') return res.status(400).json({ message: 'Ce compte n\'est pas administrateur.' });
      target.role = 'user';
      target.promotedAt = undefined;
    } else {
      return res.status(400).json({ message: 'Rôle invalide.' });
    }
    target.tokenVersion = (target.tokenVersion || 0) + 1; // ses sessions actuelles sont coupées : il se reconnecte avec son nouveau rôle
  }

  // Téléphone perdu : on remet la double authentification à zéro (l'utilisateur pourra la reconfigurer)
  if (body.resetTwoFactor === true) {
    twoFactor.reset(target);
    target.tokenVersion = (target.tokenVersion || 0) + 1;
  }

  await target.save();

  if (promoted) {
    sendMail({
      to: target.email,
      subject: 'Vous êtes maintenant administrateur de Berlly Boutique',
      text: `Bonjour ${target.name || ''},\n\nVous avez été promu(e) administrateur de Berlly Boutique. Par sécurité, la double authentification est obligatoire : à votre prochaine connexion, vous serez guidé(e) pour l'activer avec une application d'authentification (Google Authenticator, Microsoft Authenticator...).\n\nBerlly Boutique`,
    }).catch((err) => console.error("Notification de promotion impossible :", err.message));
  }

  res.json({ user: serializeAdminUser(target) });
}));

// Les commandes passées restent dans l'historique (elles gardent le nom et l'e-mail du client)
router.delete('/users/:id', requireAdmin, asyncHandler(async (req, res) => {
  const target = await findManagedUser(req, res);
  if (!target) return;

  await User.deleteOne({ _id: target._id });
  res.json({ message: 'Utilisateur supprimé.' });
}));

/* ---------- Demandes de suppression de compte ---------- */
const serializeDeletion = (r) => ({
  id: String(r._id),
  status: r.status,
  reason: r.reason,
  name: r.snapshot ? r.snapshot.name : '',
  username: r.snapshot ? r.snapshot.username : '',
  email: r.snapshot ? r.snapshot.email : '',
  decisionNote: r.decisionNote || '',
  createdAt: r.createdAt,
  decidedAt: r.decidedAt || null,
});

router.get('/deletion-requests', requireAdmin, asyncHandler(async (req, res) => {
  const all = await DeletionRequest.find({}).sort({ createdAt: -1 });
  const ordered = [...all.filter((r) => r.status === 'pending'), ...all.filter((r) => r.status !== 'pending')];
  res.json({ requests: ordered.slice(0, 100).map(serializeDeletion) });
}));

router.patch('/deletion-requests/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!USER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Demande invalide.' });

  const decision = req.body && req.body.decision;
  if (decision !== 'approve' && decision !== 'reject') return res.status(400).json({ message: 'Décision invalide.' });
  const note = clean(req.body.note || '', 500);

  const request = await DeletionRequest.findById(req.params.id);
  if (!request) return res.status(404).json({ message: 'Demande introuvable.' });
  if (request.status !== 'pending') return res.status(409).json({ message: 'Cette demande a déjà été traitée.' });

  const user = await User.findById(request.user);

  if (decision === 'approve') {
    if (user && user.role === 'admin') return res.status(400).json({ message: 'Un compte administrateur ne peut pas être supprimé ici.' });
    if (user) await User.deleteOne({ _id: user._id });
    request.status = 'approved';
    sendMail({
      to: request.snapshot.email,
      subject: 'Votre compte Berlly Boutique a été supprimé',
      text: `Bonjour ${request.snapshot.name || ''},\n\nComme vous l'avez demandé, votre compte Berlly Boutique (@${request.snapshot.username}) a été supprimé. Vos anciennes commandes restent dans notre historique comptable.\n\nMerci de votre confiance.\nBerlly Boutique`,
    }).catch((err) => console.error("E-mail de suppression de compte impossible :", err.message));
  } else {
    request.status = 'rejected';
    if (user) {
      const message = note
        ? `Votre demande de suppression de compte a été refusée. Motif : ${note}`
        : 'Votre demande de suppression de compte a été refusée. Contactez-nous sur WhatsApp au +257 67 52 97 51 pour en discuter.';
      await Notice.create({ user: user._id, kind: 'info', message });
      sendMail({ to: user.email, subject: 'Votre demande de suppression de compte', text: `Bonjour ${user.name || ''},\n\n${message}\n\nBerlly Boutique` })
        .catch((err) => console.error("E-mail de refus impossible :", err.message));
    }
  }

  request.decisionNote = note;
  request.decidedAt = new Date();
  await request.save();
  res.json({ request: serializeDeletion(request) });
}));

/* ---------- Avis des clients (modération) ---------- */
const serializeReview = (r) => ({
  id: String(r._id), orderId: r.orderNumber, name: r.displayName, rating: r.rating, comment: r.comment || '', status: r.status, createdAt: r.createdAt,
});

router.get('/reviews', requireAdmin, asyncHandler(async (req, res) => {
  const reviews = await Review.find({}).sort({ createdAt: -1 });
  res.json({ reviews: reviews.slice(0, 200).map(serializeReview) });
}));

router.patch('/reviews/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!USER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Avis invalide.' });
  const status = req.body && req.body.status;
  if (status !== 'published' && status !== 'hidden') return res.status(400).json({ message: 'Statut invalide.' });

  const review = await Review.findById(req.params.id);
  if (!review) return res.status(404).json({ message: 'Avis introuvable.' });
  review.status = status;
  await review.save();
  res.json({ review: serializeReview(review) });
}));

router.delete('/reviews/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!USER_ID_RE.test(req.params.id)) return res.status(400).json({ message: 'Avis invalide.' });
  const result = await Review.deleteOne({ _id: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Avis introuvable.' });
  res.json({ message: 'Avis supprimé.' });
}));

/* ---------- Produits ---------- */
const sortedProducts = () => Product.find({}).sort({ position: 1 });

// Lit et vérifie les champs reçus. Retourne { values } ou { error }.
function readProductFields(body, { partial }) {
  const values = {};

  if (!partial || body.name !== undefined) {
    const name = clean(body.name, 120);
    if (name.length < 2) return { error: 'Le nom du produit est obligatoire (2 caractères minimum).' };
    values.name = name;
  }
  if (!partial || body.price !== undefined) {
    if (!Number.isInteger(body.price) || body.price < 1 || body.price > 100000000) {
      return { error: 'Prix invalide (nombre entier de FBu, supérieur à 0).' };
    }
    values.price = body.price;
  }
  if (!partial || body.category !== undefined) {
    if (!isString(body.category) || !Product.CATEGORIES.includes(body.category)) {
      return { error: 'Catégorie invalide.' };
    }
    values.category = body.category;
  }
  if (body.discount !== undefined) {
    if (!Number.isInteger(body.discount) || body.discount < 0 || body.discount > 90) {
      return { error: 'Réduction invalide (nombre entier de 0 à 90 %).' };
    }
    values.discountPercent = body.discount;
  }
  for (const flag of ['featured', 'active']) {
    if (body[flag] !== undefined) {
      if (typeof body[flag] !== 'boolean') return { error: 'Valeur invalide.' };
      values[flag] = body[flag];
    }
  }
  if (body.image !== undefined && body.image !== null && body.image !== '') {
    if (!validPhoto(body.image)) return { error: 'Image invalide (JPEG, PNG ou WebP, 300 Ko maximum).' };
    values.imageData = body.image;
  }
  if (body.removeImage === true) values.removeImage = true;

  return { values };
}

async function saveImage(slug, data) {
  const existing = await ProductImage.findOne({ slug });
  if (existing) {
    existing.data = data;
    await existing.save();
  } else {
    await ProductImage.create({ slug, data });
  }
}

router.get('/products', requireAdmin, asyncHandler(async (req, res) => {
  const products = await sortedProducts();
  res.json({ products: products.map((p) => serializeProduct(p, { admin: true })) });
}));

router.post('/products', requireAdmin, asyncHandler(async (req, res) => {
  const { values, error } = readProductFields(req.body || {}, { partial: false });
  if (error) return res.status(400).json({ message: error });

  const { imageData, removeImage, ...fields } = values;
  const base = slugify(fields.name);

  let product;
  for (let attempt = 0; attempt < 6 && !product; attempt++) {
    const slug = attempt === 0 ? base : `${base.slice(0, 50)}-${attempt + 1}`;
    if (await Product.findOne({ slug })) continue;
    try {
      product = await Product.create({
        ...fields, slug, hasImage: !!imageData, position: Date.now(),
      });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err; // slug pris entre-temps : on réessaie
    }
  }
  if (!product) return res.status(409).json({ message: 'Un produit du même nom existe déjà. Changez légèrement le nom.' });

  if (imageData) await saveImage(product.slug, imageData);
  res.status(201).json({ product: serializeProduct(product, { admin: true }) });
}));

router.patch('/products/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(400).json({ message: 'Produit invalide.' });

  const product = await Product.findOne({ slug: req.params.id });
  if (!product) return res.status(404).json({ message: 'Produit introuvable.' });

  const { values, error } = readProductFields(req.body || {}, { partial: true });
  if (error) return res.status(400).json({ message: error });

  const { imageData, removeImage, ...fields } = values;
  Object.assign(product, fields);

  if (imageData) {
    await saveImage(product.slug, imageData);
    product.hasImage = true;
  } else if (removeImage) {
    await ProductImage.deleteOne({ slug: product.slug });
    product.hasImage = false;
    product.image = '';
  }

  await product.save();
  res.json({ product: serializeProduct(product, { admin: true }) });
}));

// Notes abusives (votes en masse, etc.) : l'administrateur remet les étoiles d'un produit à zéro
router.delete('/products/:id/ratings', requireAdmin, asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(400).json({ message: 'Produit invalide.' });

  const product = await Product.findOne({ slug: req.params.id });
  if (!product) return res.status(404).json({ message: 'Produit introuvable.' });

  await ProductRating.deleteMany({ product: product.slug });
  product.ratingSum = 0;
  product.ratingCount = 0;
  await product.save({ timestamps: false });
  res.json({ product: serializeProduct(product, { admin: true }) });
}));

router.delete('/products/:id', requireAdmin, asyncHandler(async (req, res) => {
  if (!SLUG_RE.test(req.params.id)) return res.status(400).json({ message: 'Produit invalide.' });

  const result = await Product.deleteOne({ slug: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Produit introuvable.' });

  await ProductImage.deleteOne({ slug: req.params.id });
  await ProductRating.deleteMany({ product: req.params.id });
  res.json({ message: 'Produit supprimé.' });
}));

module.exports = router;
