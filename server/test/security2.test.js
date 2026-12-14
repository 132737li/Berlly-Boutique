const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { User, Order, Notice, DeletionRequest, Review, mails, seedAdmin, loginAdmin, ADMIN_TOTP_SECRET } = require('../support/setup');
const { createApp } = require('../src/app');
const { codeAt, base32Decode } = require('../src/utils/totp');
const config = require('../src/config');

const app = createApp();
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const PASSWORD = 'MotDePasse-123';

before(seedAdmin);

async function newClient(username, { verified = true } = {}) {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Marie Kamikazi', username, email: `${username}@gmail.com`, phone: '79000000', password: PASSWORD,
  });
  if (verified) User.store.find((u) => u.username === username).emailVerified = true;
  return { token: res.body.token, id: res.body.user.id, username };
}

// Décalage de 30 s pour éviter le rejeu du dernier code utilisé (un code ne sert qu'une fois)
const nextCode = (secret, offsetSteps = 0) => codeAt(secret, Date.now() + offsetSteps * 30000);

describe('Double authentification : activation et connexion', () => {
  let client, secret, backupCodes;

  test('préparation', async () => { client = await newClient('deuxfa'); });

  test("l'activation donne un secret + un QR code, et le secret n'est jamais stocké en clair", async () => {
    const res = await request(app).post('/api/auth/2fa/setup').set(bearer(client.token));
    assert.equal(res.status, 200);
    assert.match(res.body.uri, /^otpauth:\/\/totp\/Berlly%20Boutique:/);
    assert.match(res.body.qr, /^<svg/);
    secret = res.body.secret.replace(/\s/g, '');
    assert.match(secret, /^[A-Z2-7]{32}$/);

    const stored = JSON.stringify(User.store.find((u) => u.username === 'deuxfa').twoFactor);
    assert.ok(!stored.includes(secret), 'secret chiffré en base');
  });

  test("mauvais code refusé ; bon code active et remet 8 codes de secours", async () => {
    assert.equal((await request(app).post('/api/auth/2fa/enable').set(bearer(client.token)).send({ code: '123456' })).status, 400);
    const res = await request(app).post('/api/auth/2fa/enable').set(bearer(client.token)).send({ code: codeAt(secret) });
    assert.equal(res.status, 200);
    assert.equal(res.body.backupCodes.length, 8);
    assert.match(res.body.backupCodes[0], /^[a-f0-9]{5}-[a-f0-9]{5}$/);
    assert.equal(res.body.user.twoFactorEnabled, true);
    backupCodes = res.body.backupCodes;
    assert.equal((await request(app).post('/api/auth/2fa/setup').set(bearer(client.token))).status, 400, 'déjà activée');
  });

  test('connexion en deux étapes : pas de session avant le code', async () => {
    const step1 = await request(app).post('/api/auth/login').send({ username: 'deuxfa', password: PASSWORD });
    assert.equal(step1.body.twoFactorRequired, true);
    assert.equal(step1.body.token, undefined);

    // le jeton intermédiaire n'est JAMAIS une session
    assert.equal((await request(app).get('/api/auth/me').set(bearer(step1.body.challenge))).status, 401);
    assert.equal((await request(app).get('/api/orders/mine').set(bearer(step1.body.challenge))).status, 401);

    assert.equal((await request(app).post('/api/auth/2fa/login').send({ challenge: step1.body.challenge, code: '000000' })).status, 401);
    const ok = await request(app).post('/api/auth/2fa/login').send({ challenge: step1.body.challenge, code: nextCode(secret, 1) });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    assert.equal((await request(app).get('/api/auth/me').set(bearer(ok.body.token))).status, 200);
  });

  test("un code ne sert qu'une fois (rejeu refusé)", async () => {
    const code = nextCode(secret, 1); // même période que le test précédent
    const step1 = await request(app).post('/api/auth/login').send({ username: 'deuxfa', password: PASSWORD });
    assert.equal((await request(app).post('/api/auth/2fa/login').send({ challenge: step1.body.challenge, code })).status, 401);
  });

  test('code de secours : fonctionne UNE fois', async () => {
    const code = backupCodes[0];
    const first = await request(app).post('/api/auth/login').send({ username: 'deuxfa', password: PASSWORD });
    const ok = await request(app).post('/api/auth/2fa/login').send({ challenge: first.body.challenge, code });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.usedBackup, true);
    assert.equal(ok.body.backupCodesLeft, 7);

    const again = await request(app).post('/api/auth/login').send({ username: 'deuxfa', password: PASSWORD });
    assert.equal((await request(app).post('/api/auth/2fa/login').send({ challenge: again.body.challenge, code })).status, 401);
  });

  test('5 mauvais codes verrouillent la connexion 15 minutes, même avec le bon code', async () => {
    const user = User.store.find((u) => u.username === 'deuxfa');
    user.twoFactor = { ...user.twoFactor, lastStep: 0, failures: 0, lockUntil: null };
    const step1 = await request(app).post('/api/auth/login').send({ username: 'deuxfa', password: PASSWORD });
    for (let i = 0; i < 5; i++) {
      assert.equal((await request(app).post('/api/auth/2fa/login').send({ challenge: step1.body.challenge, code: '111111' })).status, 401);
    }
    const locked = await request(app).post('/api/auth/2fa/login').send({ challenge: step1.body.challenge, code: nextCode(secret, 0) });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.code, 'TWOFA_LOCKED');
    user.twoFactor = { ...user.twoFactor, failures: 0, lockUntil: null };
  });

  test("jeton intermédiaire falsifié ou mal typé refusé", async () => {
    assert.equal((await request(app).post('/api/auth/2fa/login').send({ challenge: 'abc', code: '123456' })).status, 401);
    const jwt = require('jsonwebtoken');
    const session = jwt.sign({ sub: client.id, tv: 0 }, config.jwtSecret, { algorithm: 'HS256', expiresIn: '5m' });
    assert.equal((await request(app).post('/api/auth/2fa/login').send({ challenge: session, code: '123456' })).status, 401, 'un jeton de session n\'est pas un défi 2FA');
  });

  test('désactivation : mot de passe + code requis', async () => {
    const login = async () => {
      const user = User.store.find((u) => u.username === 'deuxfa'); user.twoFactor = { ...user.twoFactor, lastStep: 0 };
      const s1 = await request(app).post('/api/auth/login').send({ username: 'deuxfa', password: PASSWORD });
      return (await request(app).post('/api/auth/2fa/login').send({ challenge: s1.body.challenge, code: backupCodes[1] })).body.token;
    };
    const token = await login();
    assert.equal((await request(app).post('/api/auth/2fa/disable').set(bearer(token)).send({ password: 'faux-faux-faux', code: backupCodes[2] })).status, 401);
    const ok = await request(app).post('/api/auth/2fa/disable').set(bearer(token)).send({ password: PASSWORD, code: backupCodes[2] });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.twoFactorEnabled, false);
    const plain = await request(app).post('/api/auth/login').send({ username: 'deuxfa', password: PASSWORD });
    assert.ok(plain.body.token, 'connexion simple de nouveau possible');
  });
});

describe("Double authentification obligatoire pour l'administrateur", () => {
  test('connexion : le code est exigé ; sans 2FA configurée, seule la page d\'activation est ouverte', async () => {
    const boss = User.store.find((u) => u.username === 'patron');
    const saved = boss.twoFactor;
    boss.twoFactor = { enabled: false, secretEnc: '', pendingEnc: '', backupHashes: [], lastStep: 0, failures: 0, lockUntil: null };

    const step1 = await request(app).post('/api/auth/login').send({ username: 'patron', password: 'MotDePasseAdmin-2026' });
    assert.equal(step1.body.twoFactorSetupRequired, true);
    assert.equal(step1.body.token, undefined, 'pas de session sans 2FA');

    // le jeton d'activation ne donne accès à RIEN d'autre
    const setupToken = step1.body.setupToken;
    assert.equal((await request(app).get('/api/admin/orders').set(bearer(setupToken))).status, 401);
    assert.equal((await request(app).get('/api/auth/me').set(bearer(setupToken))).status, 401);

    // ... sauf activer la 2FA, ce qui ouvre la session
    const start = await request(app).post('/api/auth/2fa/setup').set(bearer(setupToken));
    assert.equal(start.status, 200);
    const secret = start.body.secret.replace(/\s/g, '');
    const done = await request(app).post('/api/auth/2fa/enable').set(bearer(setupToken)).send({ code: codeAt(secret) });
    assert.equal(done.status, 200);
    assert.ok(done.body.token, 'session ouverte à la fin de l\'activation');
    assert.equal(done.body.user.role, 'admin');
    assert.equal((await request(app).get('/api/admin/orders').set(bearer(done.body.token))).status, 200);

    boss.twoFactor = saved;
  });

  test("une session admin ouverte SANS 2FA n'a aucun accès aux routes admin", async () => {
    const boss = User.store.find((u) => u.username === 'patron');
    const token = await loginAdmin(app, request);
    const saved = boss.twoFactor;
    boss.twoFactor = { ...saved, enabled: false };
    const res = await request(app).get('/api/admin/users').set(bearer(token));
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'TWOFA_REQUIRED');
    boss.twoFactor = saved;
  });

  test("l'administrateur ne peut pas désactiver sa double authentification", async () => {
    const token = await loginAdmin(app, request);
    const res = await request(app).post('/api/auth/2fa/disable').set(bearer(token)).send({ password: 'MotDePasseAdmin-2026', code: nextCode(ADMIN_TOTP_SECRET, 1) });
    assert.equal(res.status, 403);
  });

  test('ADMIN_RESET_2FA remet la 2FA de l\'admin à zéro au démarrage (secours)', async () => {
    config.adminResetTwoFactor = true;
    try {
      const { ensureAdminAccount } = require('../src/adminAccount');
      await ensureAdminAccount({ log() {}, warn() {}, error() {} });
      const boss = User.store.find((u) => u.username === 'patron');
      assert.equal(boss.twoFactor.enabled, false);
    } finally {
      config.adminResetTwoFactor = false;
      await seedAdmin();
    }
  });
});

describe('Promouvoir un utilisateur administrateur (propriétaire seulement)', () => {
  let owner, target;

  test('préparation', async () => {
    owner = await loginAdmin(app, request);
    target = await newClient('futuradmin');
  });

  test('le propriétaire promeut : rôle admin, sessions coupées, 2FA exigée à la prochaine connexion', async () => {
    const res = await request(app).patch(`/api/admin/users/${target.id}`).set(bearer(owner)).send({ role: 'admin' });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'admin');
    assert.match(mails.at(-1).subject, /administrateur/);

    assert.equal((await request(app).get('/api/auth/me').set(bearer(target.token))).status, 401, 'ancienne session coupée');

    const login = await request(app).post('/api/auth/login').send({ username: 'futuradmin', password: PASSWORD });
    assert.equal(login.body.twoFactorSetupRequired, true);

    const start = await request(app).post('/api/auth/2fa/setup').set(bearer(login.body.setupToken));
    const code = codeAt(start.body.secret.replace(/\s/g, ''));
    const done = await request(app).post('/api/auth/2fa/enable').set(bearer(login.body.setupToken)).send({ code });
    target.token = done.body.token;
    assert.equal(done.body.user.role, 'admin');
    assert.equal(done.body.user.owner, false);
    assert.equal((await request(app).get('/api/admin/users').set(bearer(target.token))).status, 200);
  });

  test("un administrateur promu ne peut ni promouvoir, ni modifier un autre admin, ni toucher au propriétaire", async () => {
    const other = await newClient('simple');
    assert.equal((await request(app).patch(`/api/admin/users/${other.id}`).set(bearer(target.token)).send({ role: 'admin' })).status, 403);

    const ownerId = String(User.store.find((u) => u.username === 'patron')._id);
    assert.equal((await request(app).patch(`/api/admin/users/${ownerId}`).set(bearer(target.token)).send({ status: 'suspended' })).status, 400);
    assert.equal((await request(app).delete(`/api/admin/users/${ownerId}`).set(bearer(target.token))).status, 400);

    // mais il gère les clients ordinaires
    assert.equal((await request(app).patch(`/api/admin/users/${other.id}`).set(bearer(target.token)).send({ status: 'suspended' })).status, 200);
  });

  test("conditions : e-mail non vérifié, compte suspendu ou déjà admin refusés", async () => {
    const unverified = await newClient('nonverifie', { verified: false });
    assert.equal((await request(app).patch(`/api/admin/users/${unverified.id}`).set(bearer(owner)).send({ role: 'admin' })).status, 400);
    assert.equal((await request(app).patch(`/api/admin/users/${target.id}`).set(bearer(owner)).send({ role: 'admin' })).status, 400, 'déjà admin');
    assert.equal((await request(app).patch(`/api/admin/users/${target.id}`).set(bearer(owner)).send({ role: 'superadmin' })).status, 400);
  });

  test('rétrograder : perd aussitôt les droits ; un redémarrage ne rétrograde pas un admin promu', async () => {
    await seedAdmin(); // redémarrage du serveur
    assert.equal(User.store.find((u) => u.username === 'futuradmin').role, 'admin', 'toujours admin après redémarrage');

    const res = await request(app).patch(`/api/admin/users/${target.id}`).set(bearer(owner)).send({ role: 'user' });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'user');
    assert.equal((await request(app).get('/api/admin/users').set(bearer(target.token))).status, 401);
  });

  test("un compte admin « fantôme » (sans promotion du propriétaire) est rétrogradé au démarrage", async () => {
    const ghost = await newClient('fantome');
    const u = User.store.find((x) => x.username === 'fantome');
    u.role = 'admin';
    await seedAdmin();
    assert.equal(u.role, 'user');
  });

  test("réinitialiser la 2FA d'un client (téléphone perdu)", async () => {
    const lost = await newClient('telperdu');
    const start = await request(app).post('/api/auth/2fa/setup').set(bearer(lost.token));
    await request(app).post('/api/auth/2fa/enable').set(bearer(lost.token)).send({ code: codeAt(start.body.secret.replace(/\s/g, '')) });
    assert.equal(User.store.find((u) => u.username === 'telperdu').twoFactor.enabled, true);

    const res = await request(app).patch(`/api/admin/users/${lost.id}`).set(bearer(owner)).send({ resetTwoFactor: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.twoFactorEnabled, false);
    assert.ok((await request(app).post('/api/auth/login').send({ username: 'telperdu', password: PASSWORD })).body.token);
  });
});

describe('Changer son mot de passe', () => {
  test('ancien mot de passe exigé, nouvelle session, anciennes sessions coupées, e-mail d\'alerte', async () => {
    const c = await newClient('chgpwd');
    const bad = await request(app).post('/api/auth/change-password').set(bearer(c.token)).send({ currentPassword: 'faux-faux-faux', newPassword: 'NouveauMdp-2026' });
    assert.equal(bad.status, 401);
    assert.equal((await request(app).post('/api/auth/change-password').set(bearer(c.token)).send({ currentPassword: PASSWORD, newPassword: 'court' })).status, 400);
    assert.equal((await request(app).post('/api/auth/change-password').set(bearer(c.token)).send({ currentPassword: PASSWORD, newPassword: PASSWORD })).status, 400);

    const before = mails.length;
    const ok = await request(app).post('/api/auth/change-password').set(bearer(c.token)).send({ currentPassword: PASSWORD, newPassword: 'NouveauMdp-2026' });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token && ok.body.token !== c.token);
    assert.equal(mails.length, before + 1);
    assert.match(mails.at(-1).subject, /mot de passe/i);

    assert.equal((await request(app).get('/api/auth/me').set(bearer(c.token))).status, 401, 'ancien appareil déconnecté');
    assert.equal((await request(app).get('/api/auth/me').set(bearer(ok.body.token))).status, 200);
    assert.ok((await request(app).post('/api/auth/login').send({ username: 'chgpwd', password: 'NouveauMdp-2026' })).body.token);
    assert.equal((await request(app).post('/api/auth/login').send({ username: 'chgpwd', password: PASSWORD })).status, 401);
    assert.equal((await request(app).post('/api/auth/change-password').send({})).status, 401);
  });
});

describe('Suppression de compte : demande + accord de l\'administrateur', () => {
  let admin, c;
  test('préparation', async () => { admin = await loginAdmin(app, request); c = await newClient('partant'); });

  test('raison obligatoire ; une seule demande à la fois ; e-mail à la boutique', async () => {
    assert.equal((await request(app).post('/api/account/deletion').set(bearer(c.token)).send({ reason: 'court' })).status, 400);
    const before = mails.length;
    const ok = await request(app).post('/api/account/deletion').set(bearer(c.token)).send({ reason: 'Je ne commande plus, je souhaite supprimer mon compte.' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.request.status, 'pending');
    assert.equal(mails.length, before + 1);
    assert.equal(mails.at(-1).to, config.orderNotifyEmail);
    assert.equal((await request(app).post('/api/account/deletion').set(bearer(c.token)).send({ reason: 'Encore une demande pour test.' })).status, 409);
    assert.equal((await request(app).get('/api/account/deletion').set(bearer(c.token))).body.request.status, 'pending');
  });

  test("le compte n'est PAS supprimé tant que l'administrateur n'a pas répondu", async () => {
    assert.equal((await request(app).get('/api/auth/me').set(bearer(c.token))).status, 200);
    const list = await request(app).get('/api/admin/deletion-requests').set(bearer(admin));
    assert.equal(list.body.requests[0].status, 'pending');
    assert.equal(list.body.requests[0].username, 'partant');
    const row = (await request(app).get('/api/admin/users').set(bearer(admin))).body.users.find((u) => u.username === 'partant');
    assert.equal(row.deletionRequested, true);
  });

  test('refus : le compte reste, le client est prévenu avec le motif', async () => {
    const id = (await request(app).get('/api/admin/deletion-requests').set(bearer(admin))).body.requests[0].id;
    const res = await request(app).patch(`/api/admin/deletion-requests/${id}`).set(bearer(admin)).send({ decision: 'reject', note: 'Une commande est encore en cours.' });
    assert.equal(res.status, 200);
    assert.equal(res.body.request.status, 'rejected');
    assert.equal((await request(app).get('/api/auth/me').set(bearer(c.token))).status, 200);
    const notice = (await request(app).get('/api/notices').set(bearer(c.token))).body.notices[0];
    assert.match(notice.message, /commande est encore en cours/);
    assert.equal((await request(app).patch(`/api/admin/deletion-requests/${id}`).set(bearer(admin)).send({ decision: 'approve' })).status, 409, 'déjà traitée');
  });

  test('accord : le compte est supprimé, le client prévenu par e-mail ; annulation possible avant la réponse', async () => {
    await request(app).post('/api/account/deletion').set(bearer(c.token)).send({ reason: 'Je confirme, merci de supprimer mon compte.' });
    assert.equal((await request(app).delete('/api/account/deletion').set(bearer(c.token))).status, 200, 'le client peut annuler');
    assert.equal((await request(app).delete('/api/account/deletion').set(bearer(c.token))).status, 404);

    await request(app).post('/api/account/deletion').set(bearer(c.token)).send({ reason: 'Cette fois c\'est définitif, merci.' });
    const id = (await request(app).get('/api/admin/deletion-requests').set(bearer(admin))).body.requests.find((r) => r.status === 'pending').id;
    const res = await request(app).patch(`/api/admin/deletion-requests/${id}`).set(bearer(admin)).send({ decision: 'approve' });
    assert.equal(res.status, 200);
    assert.equal(User.store.some((u) => u.username === 'partant'), false);
    assert.equal(mails.at(-1).to, 'partant@gmail.com');
    assert.match(mails.at(-1).subject, /supprimé/);
    assert.equal((await request(app).get('/api/auth/me').set(bearer(c.token))).status, 401);
  });

  test("seul l'administrateur répond ; un administrateur ne peut pas demander sa suppression", async () => {
    const other = await newClient('curieux');
    await request(app).post('/api/account/deletion').set(bearer(other.token)).send({ reason: 'Demande de test pour les droits.' });
    const id = (await request(app).get('/api/admin/deletion-requests').set(bearer(admin))).body.requests.find((r) => r.username === 'curieux').id;
    assert.equal((await request(app).patch(`/api/admin/deletion-requests/${id}`).set(bearer(other.token)).send({ decision: 'approve' })).status, 403);
    assert.equal((await request(app).get('/api/admin/deletion-requests').set(bearer(other.token))).status, 403);
    assert.equal((await request(app).post('/api/account/deletion').set(bearer(admin)).send({ reason: 'Je veux supprimer ce compte admin.' })).status, 403);
    assert.equal((await request(app).get('/api/account/deletion')).status, 401);
  });
});

describe('E-mail à chaque nouvelle commande', () => {
  test('la boutique reçoit les détails de la commande', async () => {
    const c = await newClient('acheteuse');
    const before = mails.length;
    const res = await request(app).post('/api/orders').set(bearer(c.token)).send({
      name: 'Marie K', phone: '79000000', address: 'Bujumbura, Rohero', payment: 'Lumicash', transactionRef: 'ABC123XYZ',
      cart: [{ id: 'lingette', quantity: 2 }],
    });
    assert.equal(res.status, 201);
    assert.equal(mails.length, before + 1);
    const mail = mails.at(-1);
    assert.equal(mail.to, config.orderNotifyEmail);
    assert.match(mail.subject, new RegExp(`Nouvelle commande ${res.body.order.id}`));
    assert.match(mail.text, /Marie K/);
    assert.match(mail.text, /Bujumbura, Rohero/);
    assert.match(mail.text, /Lumicash \(code ABC123XYZ\)/);
    assert.match(mail.text, /Total : [\d ]+ FBu/);
  });

  test('sans adresse de notification configurée : aucun e-mail, la commande passe quand même', async () => {
    const saved = config.orderNotifyEmail;
    config.orderNotifyEmail = '';
    try {
      const c = await newClient('silencieuse');
      const before = mails.length;
      const res = await request(app).post('/api/orders').set(bearer(c.token)).send({
        name: 'S', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison', cart: [{ id: 'lingette', quantity: 1 }],
      });
      assert.equal(res.status, 201);
      assert.equal(mails.length, before);
    } finally { config.orderNotifyEmail = saved; }
  });
});

describe('Demande d\'avis (5 étoiles + commentaire)', () => {
  let admin, c, orderId;

  test('préparation : une commande', async () => {
    admin = await loginAdmin(app, request);
    c = await newClient('avisclient');
    orderId = (await request(app).post('/api/orders').set(bearer(c.token)).send({
      name: 'Marie K', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison', cart: [{ id: 'lingette', quantity: 1 }],
    })).body.order.id;
  });

  test("passer la commande à « Livrée » envoie la demande d'avis (message + e-mail), une seule fois", async () => {
    await request(app).patch(`/api/admin/orders/${orderId}/status`).set(bearer(admin)).send({ status: 'Confirmée' });
    assert.equal((await request(app).get('/api/notices').set(bearer(c.token))).body.notices.length, 0, 'pas avant la livraison');

    const before = mails.length;
    await request(app).patch(`/api/admin/orders/${orderId}/status`).set(bearer(admin)).send({ status: 'Livrée' });
    const notices = (await request(app).get('/api/notices').set(bearer(c.token))).body.notices;
    assert.equal(notices.length, 1);
    assert.equal(notices[0].kind, 'review');
    assert.equal(notices[0].orderId, orderId);
    assert.equal(mails.length, before + 1);
    assert.match(mails.at(-1).text, new RegExp(`avis\\.html\\?order=${orderId}`));

    await request(app).patch(`/api/admin/orders/${orderId}/status`).set(bearer(admin)).send({ status: 'Annulée' });
    await request(app).patch(`/api/admin/orders/${orderId}/status`).set(bearer(admin)).send({ status: 'Livrée' });
    assert.equal((await request(app).get('/api/notices').set(bearer(c.token))).body.notices.length, 1, 'jamais deux demandes');
  });

  test('notes et commentaires invalides refusés', async () => {
    const post = (body) => request(app).post('/api/reviews').set(bearer(c.token)).send({ orderId, ...body });
    for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: '5' }, {}, { rating: 5, comment: { $ne: '' } }]) {
      assert.equal((await post(bad)).status, 400, JSON.stringify(bad));
    }
    assert.equal((await request(app).post('/api/reviews').set(bearer(c.token)).send({ orderId: 'pas un numero', rating: 5 })).status, 400);
    assert.equal((await request(app).post('/api/reviews').send({ orderId, rating: 5 })).status, 401);
  });

  test("on ne peut noter que SA commande, une fois livrée", async () => {
    const stranger = await newClient('etrangere');
    assert.equal((await request(app).post('/api/reviews').set(bearer(stranger.token)).send({ orderId, rating: 5 })).status, 404);

    const pending = (await request(app).post('/api/orders').set(bearer(c.token)).send({
      name: 'M', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison', cart: [{ id: 'lingette', quantity: 1 }],
    })).body.order.id;
    assert.equal((await request(app).post('/api/reviews').set(bearer(c.token)).send({ orderId: pending, rating: 5 })).status, 400, 'pas encore livrée');
  });

  test("avis publié avec nom abrégé, demande d'avis retirée, boutique prévenue, un seul avis par commande", async () => {
    const before = mails.length;
    const res = await request(app).post('/api/reviews').set(bearer(c.token)).send({ orderId, rating: 5, comment: 'Livraison rapide et produits de qualité, merci !' });
    assert.equal(res.status, 201);
    assert.equal(res.body.review.name, 'Marie K.', 'nom de famille réduit à l\'initiale');
    assert.equal(mails.length, before + 1);
    assert.match(mails.at(-1).subject, /★★★★★/);

    const notice = (await request(app).get('/api/notices').set(bearer(c.token))).body.notices[0];
    assert.equal(notice.read, true);
    assert.equal((await request(app).post('/api/reviews').set(bearer(c.token)).send({ orderId, rating: 1 })).status, 409);

    const info = await request(app).get(`/api/reviews/order/${orderId}`).set(bearer(c.token));
    assert.equal(info.body.canReview, false);
    assert.equal(info.body.review.rating, 5);
  });

  test("page d'accueil : avis publiés + moyenne ; l'admin peut masquer ou supprimer", async () => {
    const pub = await request(app).get('/api/reviews');
    assert.equal(pub.body.count, 1);
    assert.equal(pub.body.average, 5);
    assert.ok(!JSON.stringify(pub.body).includes('avisclient'), 'aucune donnée personnelle');

    const id = (await request(app).get('/api/admin/reviews').set(bearer(admin))).body.reviews[0].id;
    assert.equal((await request(app).patch(`/api/admin/reviews/${id}`).set(bearer(c.token)).send({ status: 'hidden' })).status, 403);
    assert.equal((await request(app).patch(`/api/admin/reviews/${id}`).set(bearer(admin)).send({ status: 'hidden' })).status, 200);
    assert.equal((await request(app).get('/api/reviews')).body.count, 0, 'avis masqué = invisible');
    assert.equal((await request(app).patch(`/api/admin/reviews/${id}`).set(bearer(admin)).send({ status: 'nimporte' })).status, 400);
    assert.equal((await request(app).delete(`/api/admin/reviews/${id}`).set(bearer(admin))).status, 200);
    assert.equal((await request(app).delete(`/api/admin/reviews/${id}`).set(bearer(admin))).status, 404);
  });
});
