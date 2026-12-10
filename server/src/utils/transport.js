// Envoi réel des e-mails. Quatre modes, par ordre de priorité :
//   1. Resend (API web, port 443)  -> demande un domaine vérifié pour écrire à tout le monde
//   2. Brevo  (API web, port 443)  -> une simple adresse d'envoi vérifiée suffit (pas de domaine)
//   3. SMTP (nodemailer)           -> utile en local ou sur un hébergeur qui autorise le SMTP
//   4. Console                     -> développement : le message s'affiche dans le terminal du serveur
// Les modes 1 et 2 fonctionnent sur l'offre gratuite de Render (qui bloque le SMTP).
const nodemailer = require('nodemailer');

const RESEND_URL = 'https://api.resend.com/emails';
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 10000;

async function sendWithResend({ to, subject, text }, { config, fetchFn }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchFn(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.mailFrom, to: [to], subject, text }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Resend a refusé l'envoi (HTTP ${response.status}) ${detail.slice(0, 300)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

// « Berlly Boutique <adresse@exemple.com> » -> { name, email }
function parseSender(from) {
  const match = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+)>\s*$/.exec(from || '');
  return match ? { name: match[1].trim() || undefined, email: match[2] } : { email: String(from || '').trim() };
}

async function sendWithBrevo({ to, subject, text }, { config, fetchFn }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchFn(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': config.brevoApiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: parseSender(config.mailFrom), to: [{ email: to }], subject, textContent: text }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Brevo a refusé l'envoi (HTTP ${response.status}) ${detail.slice(0, 300)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function deliver(mail, { config, fetchFn = globalThis.fetch, log = console.log } = {}) {
  if (config.resendApiKey) return sendWithResend(mail, { config, fetchFn });
  if (config.brevoApiKey) return sendWithBrevo(mail, { config, fetchFn });

  if (config.smtp.host) {
    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
    return transporter.sendMail({ from: config.mailFrom, to: mail.to, subject: mail.subject, text: mail.text });
  }

  log(`\n[MAIL non envoyé - aucun service d'e-mail configuré]\nÀ : ${mail.to}\nObjet : ${mail.subject}\n${mail.text}\n`);
}

module.exports = { deliver, parseSender };
