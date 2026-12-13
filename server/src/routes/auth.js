const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const config = require('../config');
const User = require('../models/User');
const { signToken, requireUser } = require('../middleware/auth');
const { authLimiter, verifyLimiter } = require('../middleware/limiters');
const { requireHuman } = require('../utils/human');
const { asyncHandler } = require('../middleware/errors');
const { serializeUser } = require('../utils/serialize');
const { sendMail } = require('../utils/mailer');
const { PHONE_RE, RESERVED_USERNAMES, isString, clean, validEmail, validPassword, validPhoto, validUsername, normalizeUsername } = require('../utils/validate');

const router = express.Router();

// Sert à garder le même temps de réponse quand l'e-mail n'existe pas (anti-énumération)
const DUMMY_HASH = bcrypt.hashSync('mot-de-passe-factice', config.bcryptRounds);

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
// Le jeton ne contient que l'identifiant : le rôle et le statut sont relus en base à chaque requête (voir middleware/auth.js)
const sessionFor = (user) => ({
  token: signToken({ sub: String(user._id) }, user.role === 'admin' ? '8h' : '7d'),
  user: serializeUser(user),
});

/* ---------- Vérification de l'e-mail (code à 6 chiffres) ---------- */
const CODE_VALIDITY_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const codeDigest = (code) => crypto.createHmac('sha256', config.jwtSecret).update(code).digest('hex');

// Prépare un nouveau code sur l'utilisateur (à enregistrer ensuite) et le retourne
function issueVerificationCode(user) {
  const code = String(crypto.randomInt(100000, 1000000));
  user.verifyCodeHash = codeDigest(code);
  user.verifyCodeExpires = new Date(Date.now() + CODE_VALIDITY_MS);
  user.verifyAttempts = 0;
  user.verifySentAt = new Date();
  return code;
}

// Envoi en arrière-plan : le temps de réponse ne dépend pas du service d'e-mail
function mailVerificationCode(user, code) {
  sendMail({
    to: user.email,
    subject: `Votre code de vérification Berlly Boutique : ${code}`,
    text: `Bonjour,\n\nVotre code de vérification est : ${code}\n\nIl est valable 15 minutes. Saisissez-le sur le site pour confirmer votre adresse e-mail.\n\nSi vous n'avez pas créé de compte, ignorez ce message.`,
  }).catch((err) => console.error("Envoi du code de vérification impossible :", err.message));
}

/* ---------- Inscription ---------- */
router.post('/register', authLimiter, requireHuman, asyncHandler(async (req, res) => {
  const { name, username, email, phone, password, website } = req.body || {};

  // Champ piège anti-spam : invisible pour les humains, les robots le remplissent
  if (website) return res.status(400).json({ message: 'Inscription refusée.' });

  if (!validUsername(username)) {
    return res.status(400).json({ message: "Nom d'utilisateur invalide : 3 à 30 caractères (lettres, chiffres, point, tiret ou underscore)." });
  }
  const normalizedUsername = normalizeUsername(username);
  if (RESERVED_USERNAMES.includes(normalizedUsername)) {
    return res.status(400).json({ message: "Ce nom d'utilisateur n'est pas disponible." });
  }
  if (!validEmail(email)) return res.status(400).json({ message: 'Adresse e-mail invalide.' });
  if (!validPassword(password)) {
    return res.status(400).json({ message: 'Le mot de passe doit contenir entre 8 et 72 caractères.' });
  }

  const cleanPhone = clean(phone, 30);
  if (cleanPhone && !PHONE_RE.test(cleanPhone)) {
    return res.status(400).json({ message: 'Numéro de téléphone invalide.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (await User.findOne({ username: normalizedUsername })) {
    return res.status(409).json({ message: "Ce nom d'utilisateur est déjà pris." });
  }
  if (await User.findOne({ email: normalizedEmail })) {
    return res.status(409).json({ message: 'Un compte existe déjà avec cette adresse e-mail.' });
  }

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);

  let user;
  try {
    user = await User.create({
      name: clean(name, 80), username: normalizedUsername, email: normalizedEmail, phone: cleanPhone, passwordHash,
      emailVerified: false,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const field = err.keyPattern ? Object.keys(err.keyPattern)[0] : 'email';
      return res.status(409).json({ message: field === 'username' ? "Ce nom d'utilisateur est déjà pris." : 'Un compte existe déjà avec cette adresse e-mail.' });
    }
    throw err;
  }

  const code = issueVerificationCode(user);
  await user.save();
  mailVerificationCode(user, code);

  res.status(201).json(sessionFor(user));
}));

/* ---------- Connexion ---------- */
router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  const { username, password } = req.body || {};

  if (!isString(username) || !username.trim() || username.length > 60 || !isString(password)) {
    return res.status(400).json({ message: "Veuillez saisir votre nom d'utilisateur et votre mot de passe." });
  }

  const user = await User.findOne({ username: normalizeUsername(username) });
  const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !passwordOk) {
    return res.status(401).json({ message: "Nom d'utilisateur ou mot de passe incorrect." });
  }

  // Mot de passe correct, mais compte suspendu par l'administrateur
  if (user.status === 'suspended') {
    return res.status(403).json({ message: 'Ce compte est suspendu. Contactez Berlly Boutique.', code: 'ACCOUNT_SUSPENDED' });
  }

  user.lastLoginAt = new Date();
  await user.save();

  res.json(sessionFor(user));
}));

/* ---------- Mon profil ---------- */
router.get('/me', requireUser, asyncHandler(async (req, res) => {
  res.json({ user: serializeUser(req.user) });
}));

/* ---------- Vérification de l'e-mail ---------- */
router.post('/verify-email', requireUser, verifyLimiter, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.emailVerified !== false) return res.json({ user: serializeUser(user) });

  const code = isString(req.body && req.body.code) ? req.body.code.replace(/\s/g, '') : '';
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ message: 'Saisissez le code à 6 chiffres reçu par e-mail.' });

  if (!user.verifyCodeHash || !user.verifyCodeExpires || new Date(user.verifyCodeExpires) < new Date()) {
    return res.status(400).json({ message: 'Ce code a expiré. Demandez un nouveau code.' });
  }
  if ((user.verifyAttempts || 0) >= MAX_CODE_ATTEMPTS) {
    return res.status(429).json({ message: 'Trop d\'essais. Demandez un nouveau code.' });
  }

  const expected = Buffer.from(user.verifyCodeHash);
  const given = Buffer.from(codeDigest(code));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    user.verifyAttempts = (user.verifyAttempts || 0) + 1;
    await user.save();
    return res.status(400).json({ message: 'Code incorrect.' });
  }

  user.emailVerified = true;
  user.verifyCodeHash = '';
  user.verifyCodeExpires = undefined;
  user.verifyAttempts = 0;
  await user.save();
  res.json({ user: serializeUser(user) });
}));

router.post('/resend-verification', requireUser, verifyLimiter, asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.emailVerified !== false) return res.json({ message: 'Votre adresse e-mail est déjà vérifiée.' });

  const wait = RESEND_COOLDOWN_MS - (Date.now() - new Date(user.verifySentAt || 0).getTime());
  if (wait > 0) {
    return res.status(429).json({ message: `Patientez ${Math.ceil(wait / 1000)} secondes avant de redemander un code.` });
  }

  const code = issueVerificationCode(user);
  await user.save();
  mailVerificationCode(user, code);
  res.json({ message: 'Un nouveau code vient d\'être envoyé.' });
}));

router.patch('/me', requireUser, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const user = req.user;

  // Le nom d'utilisateur et l'e-mail sont non modifiables : toute tentative de les changer est refusée
  if ('username' in body && (!isString(body.username) || normalizeUsername(body.username) !== (user.username || ''))) {
    return res.status(400).json({ message: "Le nom d'utilisateur ne peut pas être modifié." });
  }
  if ('email' in body && (!isString(body.email) || body.email.trim().toLowerCase() !== user.email)) {
    return res.status(400).json({ message: "L'adresse e-mail ne peut pas être modifiée." });
  }

  if ('name' in body) user.name = clean(body.name, 80);

  if ('phone' in body) {
    const phone = clean(body.phone, 30);
    if (phone && !PHONE_RE.test(phone)) return res.status(400).json({ message: 'Numéro de téléphone invalide.' });
    user.phone = phone;
  }

  if ('photo' in body) {
    if (body.photo === '' || body.photo === null) {
      user.photo = '';
    } else if (validPhoto(body.photo)) {
      user.photo = body.photo;
    } else {
      return res.status(400).json({ message: 'Photo invalide (JPEG, PNG ou WebP, 300 Ko maximum).' });
    }
  }

  await user.save();
  res.json({ user: serializeUser(user) });
}));

/* ---------- Mot de passe oublié ---------- */
router.post('/forgot-password', authLimiter, requireHuman, asyncHandler(async (req, res) => {
  const { email } = req.body || {};
  if (!validEmail(email)) return res.status(400).json({ message: 'Adresse e-mail invalide.' });

  const user = await User.findOne({ email: email.trim().toLowerCase() });

  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = sha256(token);
    user.resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    const link = `${config.clientUrl}/nouveau-mot-de-passe.html?token=${token}`;
    // Envoi en arrière-plan : la réponse est aussi rapide que le compte existe ou non (rien à deviner par le temps de réponse)
    sendMail({
      to: user.email,
      subject: 'Réinitialisation de votre mot de passe - Berlly Boutique',
      text: `Bonjour,\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable 30 minutes) :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
    }).catch((err) => console.error("Envoi de l'e-mail de réinitialisation impossible :", err.message));
  }

  // Même réponse que le compte existe ou non (ne révèle pas quels e-mails sont inscrits)
  res.json({ message: "Si un compte existe avec cette adresse, un lien de réinitialisation vient d'être envoyé." });
}));

router.post('/reset-password', authLimiter, asyncHandler(async (req, res) => {
  const { token, password } = req.body || {};

  if (!isString(token) || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({ message: 'Lien de réinitialisation invalide ou expiré.' });
  }
  if (!validPassword(password)) {
    return res.status(400).json({ message: 'Le mot de passe doit contenir entre 8 et 72 caractères.' });
  }

  const user = await User.findOne({ resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() } });
  if (!user) return res.status(400).json({ message: 'Lien de réinitialisation invalide ou expiré.' });

  user.passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  user.resetTokenHash = '';
  user.resetTokenExpires = undefined;
  // Avoir reçu le lien sur sa boîte mail prouve qu'elle appartient bien à la personne
  user.emailVerified = true;
  await user.save();

  res.json({ message: 'Mot de passe modifié avec succès.' });
}));

module.exports = router;
