// Logique de la double authentification (état stocké dans user.twoFactor)
const crypto = require('crypto');
const QRCode = require('qrcode');
const config = require('../config');
const { encrypt, decrypt } = require('./secretbox');
const { generateSecret, verifyTotp, otpauthUri } = require('./totp');

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const BACKUP_COUNT = 8;

const state = (user) => ({
  enabled: false, secretEnc: '', pendingEnc: '', backupHashes: [], lastStep: 0, failures: 0, lockUntil: null,
  ...(user.twoFactor && typeof user.twoFactor.toObject === 'function' ? user.twoFactor.toObject() : user.twoFactor || {}),
});

// On réaffecte tout l'objet : fonctionne avec Mongoose comme avec les faux modèles des tests
const update = (user, patch) => { user.twoFactor = { ...state(user), ...patch }; };

const isEnabled = (user) => state(user).enabled === true;
const backupDigest = (code) => crypto.createHmac('sha256', config.twoFactorKey).update(`backup:${code}`).digest('hex');
const normalizeBackup = (code) => String(code ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

function newBackupCodes() {
  const codes = Array.from({ length: BACKUP_COUNT }, () => {
    const raw = crypto.randomBytes(5).toString('hex');
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { codes, hashes: codes.map((c) => backupDigest(normalizeBackup(c))) };
}

// Démarre l'activation : nouveau secret « en attente » + QR code
async function startSetup(user) {
  const secret = generateSecret();
  update(user, { pendingEnc: encrypt(secret) });
  const uri = otpauthUri({ secret, account: user.email, issuer: 'Berlly Boutique' });
  const qr = await QRCode.toString(uri, { type: 'svg', margin: 1, width: 220 });
  return { secret: secret.match(/.{1,4}/g).join(' '), uri, qr };
}

function lockedFor(user) {
  const s = state(user);
  return s.lockUntil && new Date(s.lockUntil) > new Date() ? Math.ceil((new Date(s.lockUntil) - Date.now()) / 60000) : 0;
}

function registerFailure(user) {
  const s = state(user);
  const failures = (s.failures || 0) + 1;
  update(user, failures >= MAX_FAILURES ? { failures: 0, lockUntil: new Date(Date.now() + LOCK_MS) } : { failures });
}

// Vérifie un code de l'application OU un code de secours. Retourne { ok, usedBackup } et met à jour l'état (à enregistrer ensuite)
function checkCode(user, input, { pending = false } = {}) {
  const s = state(user);
  const secretEnc = pending ? s.pendingEnc : s.secretEnc;
  if (!secretEnc) return { ok: false };

  const step = verifyTotp(decrypt(secretEnc), input, { lastStep: pending ? 0 : s.lastStep });
  if (step) {
    update(user, { lastStep: step, failures: 0, lockUntil: null });
    return { ok: true };
  }

  if (!pending) {
    const digest = backupDigest(normalizeBackup(input));
    if (normalizeBackup(input).length === 10 && s.backupHashes.includes(digest)) {
      update(user, { backupHashes: s.backupHashes.filter((h) => h !== digest), failures: 0, lockUntil: null });
      return { ok: true, usedBackup: true };
    }
  }
  return { ok: false };
}

function activate(user) {
  const s = state(user);
  const { codes, hashes } = newBackupCodes();
  update(user, { enabled: true, secretEnc: s.pendingEnc, pendingEnc: '', backupHashes: hashes, failures: 0, lockUntil: null });
  return codes;
}

function regenerateBackupCodes(user) {
  const { codes, hashes } = newBackupCodes();
  update(user, { backupHashes: hashes });
  return codes;
}

const reset = (user) => update(user, { enabled: false, secretEnc: '', pendingEnc: '', backupHashes: [], lastStep: 0, failures: 0, lockUntil: null });
const backupCodesLeft = (user) => state(user).backupHashes.length;

module.exports = { isEnabled, startSetup, checkCode, registerFailure, lockedFor, activate, regenerateBackupCodes, reset, backupCodesLeft };
