// Vérification « je ne suis pas un robot » sans service externe : une petite question de calcul.
// Le jeton est signé par le serveur (HMAC) et ne contient PAS la réponse : rien n'est stocké en base.
//   - valable 5 minutes, utilisable une seule fois (anti-rejeu)
//   - refusé si la réponse arrive en moins de 2 secondes (un robot répond instantanément)
const crypto = require('crypto');
const config = require('../config');

const TTL_MS = 5 * 60 * 1000;
const MIN_DELAY_MS = 2000;
const used = new Map(); // id -> date d'expiration (mémoire du serveur)

const sign = (text) => crypto.createHmac('sha256', config.jwtSecret).update(`human:${text}`).digest('base64url');

function forget(now) {
  for (const [id, exp] of used) if (exp < now) used.delete(id);
}

function createChallenge(now = Date.now()) {
  const a = crypto.randomInt(3, 13);
  const b = crypto.randomInt(2, 10);
  const subtract = crypto.randomInt(0, 2) === 1 && a > b;
  const answer = subtract ? a - b : a + b;

  const id = crypto.randomBytes(8).toString('hex');
  const token = `${id}.${now}.${sign(`${id}.${now}.${answer}`)}`;
  return { token, question: `Combien font ${a} ${subtract ? '-' : '+'} ${b} ?` };
}

// Chaque jeton ne sert qu'une fois, même si la réponse est fausse : pas de devinette répétée sur le même jeton
function verifyHuman(token, answer, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 200) return false;
  const text = String(answer ?? '').trim();
  if (!/^\d{1,3}$/.test(text)) return false;

  const parts = token.split('.');
  if (parts.length !== 3 || !/^[a-f0-9]{16}$/.test(parts[0]) || !/^\d{10,15}$/.test(parts[1])) return false;
  const [id, issued, signature] = parts;

  forget(now);
  if (used.has(id)) return false;
  used.set(id, now + TTL_MS);

  const age = now - Number(issued);
  if (age < MIN_DELAY_MS || age > TTL_MS) return false;

  const expected = Buffer.from(sign(`${id}.${issued}.${Number(text)}`));
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// Utilisé par les routes : répond 400 avec un code « HUMAN_FAILED » si la vérification échoue
function requireHuman(req, res, next) {
  if (!config.humanCheck) return next();
  const body = req.body || {};
  if (verifyHuman(body.humanToken, body.humanAnswer)) return next();
  return res.status(400).json({
    message: 'Vérification anti-robot incorrecte ou expirée. Répondez à la nouvelle question.',
    code: 'HUMAN_FAILED',
  });
}

module.exports = { createChallenge, verifyHuman, requireHuman };
