const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { User, Notice, mails, seedAdmin } = require('../support/setup');
const { createApp } = require('../src/app');

const app = createApp();
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const FAKE_ADDRESS = 'John Doe 123 Main Street, Apt 4B New York, NY 10001 United States of America';

before(seedAdmin);

async function clientWithOrder(username) {
  const reg = await request(app).post('/api/auth/register').send({
    name: 'Jocks', username, email: `${username}@gmail.com`, phone: '+25762452240', password: 'MotDePasse-123',
  });
  User.store.find((u) => u.username === username).emailVerified = true;
  const order = await request(app).post('/api/orders').set(bearer(reg.body.token)).send({
    name: 'Jocks', phone: '+25762452240', address: FAKE_ADDRESS, payment: 'Paiement à la livraison', cart: [{ id: 'lingette', quantity: 1 }],
  });
  return { token: reg.body.token, userId: reg.body.user.id, orderId: order.body.order.id };
}

describe('Messages de l\'administrateur aux clients', () => {
  let admin, jocks, other;

  test('préparation', async () => {
    admin = (await request(app).post('/api/auth/login').send({ username: 'patron', password: 'MotDePasseAdmin-2026' })).body.token;
    jocks = await clientWithOrder('jocks');
    other = await clientWithOrder('autreclient');
    assert.ok(jocks.orderId && other.orderId);
  });

  test('seul un administrateur peut envoyer un message', async () => {
    const body = { kind: 'warning', message: 'Merci de donner une vraie adresse de livraison.' };
    assert.equal((await request(app).post(`/api/admin/orders/${jocks.orderId}/notice`).send(body)).status, 401);
    assert.equal((await request(app).post(`/api/admin/orders/${jocks.orderId}/notice`).set(bearer(jocks.token)).send(body)).status, 403);
  });

  test('avertissement : enregistré, compteur +1, copie par e-mail', async () => {
    const before = mails.length;
    const res = await request(app).post(`/api/admin/orders/${jocks.orderId}/notice`).set(bearer(admin)).send({
      kind: 'warning', message: 'Votre commande contient une fausse adresse. Si cela continue, votre compte sera suspendu ou supprimé.',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.notice.kind, 'warning');
    assert.equal(res.body.notice.orderId, jocks.orderId);
    assert.equal(res.body.warningsCount, 1);

    assert.equal(mails.length, before + 1);
    assert.equal(mails.at(-1).to, 'jocks@gmail.com');
    assert.match(mails.at(-1).subject, /Avertissement/);
    assert.match(mails.at(-1).text, /fausse adresse/);
  });

  test("sans copie par e-mail si l'admin le décide, et un message d'information ne compte pas comme avertissement", async () => {
    const before = mails.length;
    const res = await request(app).post(`/api/admin/orders/${jocks.orderId}/notice`).set(bearer(admin)).send({
      kind: 'info', message: 'Pouvez-vous nous préciser votre quartier à Bujumbura ?', sendEmail: false,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.warningsCount, 1);
    assert.equal(mails.length, before);
  });

  test('le client voit ses messages, et seulement les siens', async () => {
    const mine = await request(app).get('/api/notices').set(bearer(jocks.token));
    assert.equal(mine.status, 200);
    assert.equal(mine.body.notices.length, 2);
    assert.equal(mine.body.notices[0].read, false);
    assert.ok(mine.body.notices.some((n) => n.kind === 'warning' && /fausse adresse/.test(n.message)));

    assert.equal((await request(app).get('/api/notices').set(bearer(other.token))).body.notices.length, 0);
    assert.equal((await request(app).get('/api/notices')).status, 401);
  });

  test("« J'ai compris » marque le message comme lu ; impossible pour le message d'un autre", async () => {
    const id = (await request(app).get('/api/notices').set(bearer(jocks.token))).body.notices[0].id;
    assert.equal((await request(app).post(`/api/notices/${id}/read`).set(bearer(other.token))).status, 404);
    assert.equal((await request(app).post(`/api/notices/${id}/read`).set(bearer(jocks.token))).body.notice.read, true);
    assert.equal((await request(app).post('/api/notices/pas-un-id/read').set(bearer(jocks.token))).status, 400);
  });

  test('le nombre d\'avertissements est visible dans la liste des utilisateurs', async () => {
    const row = (await request(app).get('/api/admin/users').set(bearer(admin))).body.users.find((u) => u.username === 'jocks');
    assert.equal(row.warningsCount, 1);
  });

  test('messages invalides refusés', async () => {
    const url = `/api/admin/orders/${jocks.orderId}/notice`;
    for (const body of [
      { kind: 'warning', message: 'court' },
      { kind: 'menace', message: 'Un message suffisamment long.' },
      { message: 'Un message suffisamment long.' },
      { kind: 'warning', message: { $ne: '' } },
      { kind: 'warning', message: 'Un message suffisamment long.', sendEmail: 'oui' },
    ]) {
      assert.equal((await request(app).post(url).set(bearer(admin)).send(body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await request(app).post('/api/admin/orders/CMD-INCONNU-1/notice').set(bearer(admin)).send({ kind: 'info', message: 'Un message suffisamment long.' })).status, 404);
    assert.equal((await request(app).post('/api/admin/orders/pas%20une%20commande/notice').set(bearer(admin)).send({ kind: 'info', message: 'Un message suffisamment long.' })).status, 400);
  });

  test('compte supprimé : message impossible (WhatsApp à la place)', async () => {
    const gone = await clientWithOrder('disparu');
    await request(app).delete(`/api/admin/users/${gone.userId}`).set(bearer(admin));
    const res = await request(app).post(`/api/admin/orders/${gone.orderId}/notice`).set(bearer(admin)).send({ kind: 'warning', message: 'Un message suffisamment long.' });
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 'USER_GONE');
  });

  test('suppression du client : ses messages ne ressortent à personne', async () => {
    assert.ok(Notice.store.length >= 2);
    assert.equal((await request(app).get('/api/notices').set(bearer(other.token))).body.notices.length, 0);
  });
});
