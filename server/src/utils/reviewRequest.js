// Demande d'avis : envoyée UNE fois par commande, quand elle passe à « Livrée »
const config = require('../config');
const User = require('../models/User');
const Notice = require('../models/Notice');
const { sendMail } = require('./mailer');

async function requestReview(order) {
  if (order.reviewRequestedAt) return false;

  const user = order.user ? await User.findById(order.user) : null;
  if (!user || user.status === 'suspended') return false;

  await Notice.create({
    user: user._id,
    orderNumber: order.orderNumber,
    kind: 'review',
    message: `Votre commande ${order.orderNumber} a été livrée. Vous êtes satisfait(e) ? Donnez-nous votre avis : une note de 1 à 5 étoiles et un petit commentaire.`,
  });

  order.reviewRequestedAt = new Date();
  await order.save();

  const link = `${config.clientUrl || ''}/avis.html?order=${encodeURIComponent(order.orderNumber)}`;
  sendMail({
    to: user.email,
    subject: `Votre commande ${order.orderNumber} est livrée : donnez votre avis`,
    text: `Bonjour ${user.name || ''},\n\nVotre commande ${order.orderNumber} a été livrée. Merci de votre confiance !\n\nVotre avis nous aide à nous améliorer et aide d'autres clientes à choisir. Notez votre expérience de 1 à 5 étoiles et laissez un commentaire (une minute suffit) :\n${link}\n\nBerlly Boutique`,
  }).catch((err) => console.error("Envoi de la demande d'avis impossible :", err.message));
  return true;
}

module.exports = { requestReview };
