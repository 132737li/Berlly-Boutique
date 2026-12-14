// Chiffrement des secrets gardés en base (clé de l'application d'authentification) : AES-256-GCM.
// Même si la base fuit, les secrets ne sont pas lisibles sans la clé du serveur (TWOFA_ENC_KEY dans Render).
const crypto = require('crypto');
const config = require('../config');

const key = crypto.createHash('sha256').update(`secretbox:${config.twoFactorKey}`).digest();

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url')).join('.');
}

function decrypt(payload) {
  const [iv, tag, data] = String(payload).split('.').map((part) => Buffer.from(part, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt };
