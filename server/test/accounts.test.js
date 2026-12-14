const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { User, Order, mails, seedAdmin, loginAdmin } = require('../support/setup');
const { createApp } = require('../src/app');

const app = createApp();
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const lastCode = () => mails.at(-1).text.match(/: (\d{6})/)[1];

async function register(username, email) {
  return request(app).post('/api/auth/register').send({ name: 'Cliente Test', username, email, phone: '79000000', password: 'MotDePasse-123' });
}

before(seedAdmin);

describe('Vérification de l\'e-mail à l\'inscription', () => {
  let token;

  test("l'inscription envoie un code à 6 chiffres et crée un compte non vérifié", async () => {
    const before = mails.length;
    const res = await register('verif1', 'verif1@gmail.com');
    assert.equal(res.status, 201);
    assert.equal(res.body.user.emailVerified, false);
    token = res.body.token;
    assert.equal(mails.length, before + 1);
    assert.equal(mails.at(-1).to, 'verif1@gmail.com');
    assert.match(mails.at(-1).subject, /code de vérification/i);
    assert.match(lastCode(), /^\d{6}$/);
    assert.equal(User.store.find((u) => u.username === 'verif1').verifyCodeHash.includes(lastCode()), false, 'le code n\'est jamais stocké en clair');
  });

  test('tant que l\'e-mail n\'est pas vérifié : connexion possible mais commande refusée', async () => {
    const login = await request(app).post('/api/auth/login').send({ username: 'verif1', password: 'MotDePasse-123' });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.emailVerified, false);

    const order = await request(app).post('/api/orders').set(bearer(token)).send({
      name: 'Cliente', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison', cart: [{ id: 'lingette', quantity: 1 }],
    });
    assert.equal(order.status, 403);
    assert.equal(order.body.code, 'EMAIL_NOT_VERIFIED');
  });

  test('mauvais code refusé (et comptabilisé), format invalide refusé', async () => {
    assert.equal((await request(app).post('/api/auth/verify-email').set(bearer(token)).send({ code: '12345' })).status, 400);
    assert.equal((await request(app).post('/api/auth/verify-email').set(bearer(token)).send({ code: { $ne: '' } })).status, 400);
    assert.equal((await request(app).post('/api/auth/verify-email').send({ code: '123456' })).status, 401);
    const wrong = lastCode() === '000000' ? '111111' : '000000';
    const res = await request(app).post('/api/auth/verify-email').set(bearer(token)).send({ code: wrong });
    assert.equal(res.status, 400);
    assert.equal(User.store.find((u) => u.username === 'verif1').verifyAttempts, 1);
  });

  test('renvoi du code : délai de 60 secondes, puis nouveau code qui remplace l\'ancien', async () => {
    const tooSoon = await request(app).post('/api/auth/resend-verification').set(bearer(token));
    assert.equal(tooSoon.status, 429);

    const user = User.store.find((u) => u.username === 'verif1');
    const oldCode = lastCode();
    user.verifySentAt = new Date(Date.now() - 61000);
    const ok = await request(app).post('/api/auth/resend-verification').set(bearer(token));
    assert.equal(ok.status, 200);
    const newCode = lastCode();
    assert.equal(user.verifyAttempts, 0, 'les essais repartent à zéro');
    if (newCode !== oldCode) {
      assert.equal((await request(app).post('/api/auth/verify-email').set(bearer(token)).send({ code: oldCode })).status, 400, 'l\'ancien code ne marche plus');
    }
  });

  test('5 mauvais essais bloquent le code, même le bon', async () => {
    const user = User.store.find((u) => u.username === 'verif1');
    const good = lastCode();
    user.verifyAttempts = 5;
    const res = await request(app).post('/api/auth/verify-email').set(bearer(token)).send({ code: good });
    assert.equal(res.status, 429);
    user.verifyAttempts = 0;
  });

  test('code expiré refusé', async () => {
    const user = User.store.find((u) => u.username === 'verif1');
    const good = lastCode();
    const original = user.verifyCodeExpires;
    user.verifyCodeExpires = new Date(Date.now() - 1000);
    assert.equal((await request(app).post('/api/auth/verify-email').set(bearer(token)).send({ code: good })).status, 400);
    user.verifyCodeExpires = original;
  });

  test('le bon code vérifie le compte : la commande passe', async () => {
    const res = await request(app).post('/api/auth/verify-email').set(bearer(token)).send({ code: lastCode() });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.emailVerified, true);

    const order = await request(app).post('/api/orders').set(bearer(token)).send({
      name: 'Cliente', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison', cart: [{ id: 'lingette', quantity: 1 }],
    });
    assert.equal(order.status, 201);
  });

  test('réinitialiser son mot de passe par e-mail vérifie aussi l\'adresse', async () => {
    await register('verif2', 'verif2@gmail.com');
    await request(app).post('/api/auth/forgot-password').send({ email: 'verif2@gmail.com' });
    const link = mails.at(-1).text.match(/token=([a-f0-9]{64})/)[1];
    assert.equal((await request(app).post('/api/auth/reset-password').send({ token: link, password: 'NouveauMdp-2026' })).status, 200);
    assert.equal(User.store.find((u) => u.username === 'verif2').emailVerified, true);
  });
});

describe('Compte administrateur (variables d\'environnement)', () => {
  test('créé au démarrage : rôle admin, e-mail vérifié, mot de passe = hash de Render', async () => {
    const boss = User.store.find((u) => u.username === 'patron');
    assert.equal(boss.role, 'admin');
    assert.equal(boss.name, 'Berlly Boss');
    assert.equal(boss.email, 'boss@test.com');
    assert.equal(boss.emailVerified, true);
    assert.ok(boss.passwordHash.startsWith('$2'), 'seul un hash est stocké');
    assert.ok(!JSON.stringify(boss).includes('MotDePasseAdmin-2026'));
  });

  test('nom d\'utilisateur et e-mail de l\'admin ne peuvent pas être pris par un inscrit', async () => {
    assert.equal((await register('patron', 'autre@gmail.com')).status, 409);
    assert.equal((await register('quelquun', 'boss@test.com')).status, 409);
  });

  test('redémarrer le serveur ne crée pas de doublon et applique un nouveau hash', async () => {
    const config = require('../src/config');
    const bcrypt = require('bcryptjs');
    const old = config.adminPasswordHash;
    config.adminPasswordHash = bcrypt.hashSync('AutreMotDePasse-2027', 4);
    try {
      await seedAdmin();
      assert.equal(User.store.filter((u) => u.role === 'admin').length, 1);
      assert.equal((await request(app).post('/api/auth/login').send({ username: 'patron', password: 'MotDePasseAdmin-2026' })).status, 401);
      const relog = await request(app).post('/api/auth/login').send({ username: 'patron', password: 'AutreMotDePasse-2027' });
      assert.equal(relog.status, 200);
      assert.equal(relog.body.twoFactorRequired, true);
    } finally {
      config.adminPasswordHash = old;
      await seedAdmin();
    }
  });

  test('un compte ordinaire qui occupe le nom admin est remplacé (son ancien jeton ne donne rien)', async () => {
    const config = require('../src/config');
    const user = await User.create({ name: 'Squatteur', username: 'squat', email: 'squat@test.com', passwordHash: '$2a$04$x', role: 'user' });
    const jwt = require('jsonwebtoken');
    const staleToken = jwt.sign({ sub: String(user._id) }, config.jwtSecret, { algorithm: 'HS256', expiresIn: '1h' });

    const saved = [config.adminUsername, config.adminEmail];
    config.adminUsername = 'squat';
    config.adminEmail = 'squat@test.com';
    try {
      await seedAdmin();
      assert.equal((await request(app).get('/api/admin/users').set(bearer(staleToken))).status, 401, "l'ancien jeton ne correspond plus à aucun compte");
      const admins = User.store.filter((u) => u.role === 'admin');
      assert.equal(admins.length, 1);
      assert.equal(admins[0].username, 'squat');
    } finally {
      [config.adminUsername, config.adminEmail] = saved;
      await seedAdmin();
    }
    assert.equal(User.store.filter((u) => u.role === 'admin' && u.username === 'patron').length, 1);
  });

  test('sans configuration, aucun compte admin n\'est créé', async () => {
    const config = require('../src/config');
    const count = User.store.length;
    const old = config.adminPasswordHash;
    config.adminPasswordHash = '';
    try {
      assert.equal(await seedAdmin(), null);
      assert.equal(User.store.length, count);
    } finally { config.adminPasswordHash = old; }
  });
});

describe('Gestion des utilisateurs par l\'administrateur', () => {
  let admin, clientId, clientToken;

  test('liste : statuts, vérification et nombre de commandes ; jamais de hash ni de photo', async () => {
    admin = await loginAdmin(app, request);
    const created = await register('gerable', 'gerable@gmail.com');
    clientToken = created.body.token;
    clientId = created.body.user.id;

    const res = await request(app).get('/api/admin/users').set(bearer(admin));
    assert.equal(res.status, 200);
    const row = res.body.users.find((u) => u.username === 'gerable');
    assert.deepEqual(
      { status: row.status, emailVerified: row.emailVerified, role: row.role, ordersCount: row.ordersCount },
      { status: 'active', emailVerified: false, role: 'user', ordersCount: 0 }
    );
    const text = JSON.stringify(res.body);
    assert.ok(!text.includes('passwordHash') && !text.includes('verifyCodeHash') && !text.includes('"photo"'));
    assert.equal(res.body.users.find((u) => u.username === 'patron').role, 'admin');
  });

  test("l'admin peut valider l'e-mail d'un client à la main", async () => {
    const res = await request(app).patch(`/api/admin/users/${clientId}`).set(bearer(admin)).send({ emailVerified: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.emailVerified, true);
    assert.equal((await request(app).patch(`/api/admin/users/${clientId}`).set(bearer(admin)).send({ emailVerified: false })).status, 400);
  });

  test('suspendre : connexion refusée, jeton existant coupé aussitôt, commandes bloquées ; réactiver rétablit', async () => {
    assert.equal((await request(app).patch(`/api/admin/users/${clientId}`).set(bearer(admin)).send({ status: 'suspended' })).status, 200);

    const login = await request(app).post('/api/auth/login').send({ username: 'gerable', password: 'MotDePasse-123' });
    assert.equal(login.status, 403);
    assert.equal(login.body.code, 'ACCOUNT_SUSPENDED');
    assert.equal((await request(app).post('/api/auth/login').send({ username: 'gerable', password: 'faux-faux-faux' })).status, 401, 'mauvais mot de passe : pas d\'indice sur le statut');

    assert.equal((await request(app).get('/api/auth/me').set(bearer(clientToken))).status, 403);
    assert.equal((await request(app).get('/api/orders/mine').set(bearer(clientToken))).status, 403);

    assert.equal((await request(app).patch(`/api/admin/users/${clientId}`).set(bearer(admin)).send({ status: 'active' })).status, 200);
    assert.equal((await request(app).get('/api/auth/me').set(bearer(clientToken))).status, 200);
  });

  test("la liste compte les commandes d'un client", async () => {
    await request(app).post('/api/orders').set(bearer(clientToken)).send({
      name: 'G', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison', cart: [{ id: 'lingette', quantity: 1 }],
    });
    const row = (await request(app).get('/api/admin/users').set(bearer(admin))).body.users.find((u) => u.username === 'gerable');
    assert.equal(row.ordersCount, 1);
  });

  test("valeurs et cibles invalides : statut inconnu, id douteux, soi-même, autre admin", async () => {
    assert.equal((await request(app).patch(`/api/admin/users/${clientId}`).set(bearer(admin)).send({ status: 'banni' })).status, 400);
    assert.equal((await request(app).patch(`/api/admin/users/${clientId}`).set(bearer(admin)).send({ status: { $ne: 1 } })).status, 400);
    assert.equal((await request(app).patch('/api/admin/users/pas-un-id').set(bearer(admin)).send({ status: 'active' })).status, 400);
    assert.equal((await request(app).patch('/api/admin/users/ffffffffffffffffffffffff').set(bearer(admin)).send({ status: 'active' })).status, 404);

    const bossId = User.store.find((u) => u.username === 'patron')._id;
    assert.equal((await request(app).patch(`/api/admin/users/${bossId}`).set(bearer(admin)).send({ status: 'suspended' })).status, 400, "l'admin ne peut pas se suspendre");
    assert.equal((await request(app).delete(`/api/admin/users/${bossId}`).set(bearer(admin))).status, 400, "l'admin ne peut pas se supprimer");
  });

  test("un client ne peut ni lister, ni modifier, ni supprimer d'utilisateur", async () => {
    assert.equal((await request(app).get('/api/admin/users').set(bearer(clientToken))).status, 403);
    assert.equal((await request(app).patch(`/api/admin/users/${clientId}`).set(bearer(clientToken)).send({ status: 'active' })).status, 403);
    assert.equal((await request(app).delete(`/api/admin/users/${clientId}`).set(bearer(clientToken))).status, 403);
    assert.equal((await request(app).get('/api/admin/users')).status, 401);
  });

  test('suppression : le compte disparaît, son historique de commandes reste', async () => {
    const ordersBefore = Order.store.filter((o) => String(o.user) === String(clientId)).length;
    assert.ok(ordersBefore >= 1);
    assert.equal((await request(app).delete(`/api/admin/users/${clientId}`).set(bearer(admin))).status, 200);
    assert.equal((await request(app).delete(`/api/admin/users/${clientId}`).set(bearer(admin))).status, 404);
    assert.equal(User.store.some((u) => u.username === 'gerable'), false);
    assert.equal(Order.store.filter((o) => String(o.user) === String(clientId)).length, ordersBefore);
    assert.equal((await request(app).get('/api/auth/me').set(bearer(clientToken))).status, 401, 'son jeton ne marche plus');
  });
});
