require('dotenv').config();

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function required(name) {
  const value = env[name];
  if (!value) throw new Error(`Variable d'environnement manquante : ${name} (voir .env.example)`);
  return value;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET doit contenir au moins 32 caractères.');
}

if (isProd && /remplace|changeme|exemple/i.test(jwtSecret)) {
  throw new Error('JWT_SECRET est encore la valeur d\'exemple : générez une vraie clé secrète (voir .env.example).');
}

const list = (value) => (value || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

module.exports = {
  isProd,
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGODB_URI || '',
  jwtSecret,
  clientOrigins: list(env.CLIENT_ORIGINS),
  clientUrl: (env.CLIENT_URL || '').replace(/\/$/, ''),
  // Compte administrateur : créé/mis à jour au démarrage à partir de ces variables (le mot de passe n'est connu que sous forme de hash)
  adminUsername: (env.ADMIN_USERNAME || '').trim().toLowerCase(),
  adminEmail: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminName: (env.ADMIN_NAME || 'Administrateur').trim(),
  adminAreaPath: (env.ADMIN_AREA_PATH || 'gestion-9b8c2c56c6e4/index.html').trim(),
  // Clé qui chiffre les secrets de la double authentification en base. À définir séparément de JWT_SECRET (sinon changer
  // JWT_SECRET rendrait ces secrets illisibles) : TWOFA_ENC_KEY dans Render.
  twoFactorKey: env.TWOFA_ENC_KEY || jwtSecret,
  // Adresse qui reçoit un e-mail à chaque nouvelle commande (par défaut : l'e-mail de l'administrateur)
  orderNotifyEmail: (env.ORDER_NOTIFY_EMAIL || env.ADMIN_EMAIL || '').trim().toLowerCase(),
  // Secours : si l'administrateur perd son téléphone, ADMIN_RESET_2FA=true (puis redémarrage) lui permet de reconfigurer sa double authentification
  adminResetTwoFactor: env.ADMIN_RESET_2FA === 'true',
  adminPasswordHash: env.ADMIN_PASSWORD_HASH || '',
  rateLimitMax: Number(env.RATE_LIMIT_MAX) || 20,
  orderRateLimitMax: Number(env.ORDER_RATE_LIMIT_MAX) || 10,
  bcryptRounds: Number(env.BCRYPT_ROUNDS) || 12,
  // Resend (recommandé en ligne) : clé API commençant par re_
  // Vérification « je ne suis pas un robot » sur l'inscription et le mot de passe oublié (désactivable uniquement pour les tests : HUMAN_CHECK=off)
  humanCheck: env.HUMAN_CHECK !== 'off',
  resendApiKey: env.RESEND_API_KEY || '',
  // Brevo : clé API commençant par xkeysib- (brevo.com > SMTP et API > Clés API)
  brevoApiKey: env.BREVO_API_KEY || '',
  mailFrom: env.MAIL_FROM || (env.RESEND_API_KEY ? 'Berlly Boutique <onboarding@resend.dev>' : 'Berlly Boutique <berllyboutique@gmail.com>'),
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT) || 587,
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
  },
};
