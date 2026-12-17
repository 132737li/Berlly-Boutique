const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { User, Product, ProductRating, seedAdmin, loginAdmin } = require('../support/setup');
const { createApp } = require('../src/app');

const app = createApp();
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const dev = (n) => `appareil-test-${String(n).padStart(6, '0')}-abcdef`; // identifiant d'appareil anonyme
const rate = (id, rating, device) => request(app).post(`/api/products/${id}/rate`).set(device ? { 'X-Device-Id': device } : {}).send({ rating });

before(seedAdmin);

describe('Étoiles des produits : vote ouvert à tous', () => {
  test('un visiteur NON connecté peut voter ; la fiche et la liste montrent la note', async () => {
    const res = await rate('mascara', 5, dev(1));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.rating, { average: 5, count: 1 });
    assert.equal(res.body.myRating, 5);

    const one = await request(app).get('/api/products/mascara');
    assert.equal(one.body.product.rating.count, 1);
    const list = await request(app).get('/api/products?category=maquillage');
    assert.deepEqual(list.body.products.find((p) => p.id === 'mascara').rating, { average: 5, count: 1 });
    assert.deepEqual(list.body.products.find((p) => p.id === 'lip-gloss').rating, { average: 0, count: 0 }, 'produit sans vote');
  });

  test('moyenne de plusieurs visiteurs, arrondie à une décimale', async () => {
    await rate('mascara', 4, dev(2));
    const res = await rate('mascara', 4, dev(3));
    assert.deepEqual(res.body.rating, { average: 4.3, count: 3 }); // (5+4+4)/3
  });

  test("un visiteur ne vote qu'une fois par produit : revoter MODIFIE sa note", async () => {
    const res = await rate('mascara', 1, dev(1)); // avait mis 5
    assert.deepEqual(res.body.rating, { average: 3, count: 3 }); // (1+4+4)/3, toujours 3 votes
    assert.equal(ProductRating.store.filter((r) => r.product === 'mascara').length, 3);
  });

  test('chaque produit a ses propres étoiles', async () => {
    const res = await rate('lip-gloss', 2, dev(1));
    assert.deepEqual(res.body.rating, { average: 2, count: 1 });
    assert.equal((await request(app).get('/api/products/mascara')).body.product.rating.count, 3);
  });

  test('notes invalides refusées', async () => {
    for (const rating of [0, 6, -1, 3.5, '5', null, undefined, [5], { $gt: 0 }]) {
      assert.equal((await request(app).post('/api/products/mascara/rate').set({ 'X-Device-Id': dev(9) }).send({ rating })).status, 400, JSON.stringify(rating));
    }
    assert.equal((await request(app).post('/api/products/mascara/rate').set({ 'X-Device-Id': dev(9) }).send({})).status, 400);
  });

  test("identifiant d'appareil absent ou douteux refusé (sauf compte connecté)", async () => {
    assert.equal((await rate('mascara', 5)).status, 400);
    for (const bad of ['court', 'x'.repeat(80), 'avec des espaces dans lidentifiant', '<script>alert(1)</script>']) {
      assert.equal((await rate('mascara', 5, bad)).status, 400, bad);
    }
  });

  test('produit inconnu, masqué ou identifiant douteux : introuvable', async () => {
    assert.equal((await rate('produit-inexistant', 5, dev(1))).status, 404);
    assert.equal((await rate('..%2F..%2Fetc', 5, dev(1))).status, 404);
    Product.store.find((p) => p.slug === 'gel-nettoyant').active = false;
    assert.equal((await rate('gel-nettoyant', 5, dev(1))).status, 404, 'produit masqué : pas de vote');
    assert.equal((await request(app).get('/api/products/gel-nettoyant')).status, 404);
    Product.store.find((p) => p.slug === 'gel-nettoyant').active = true;
  });

  test('compte connecté : le vote est lié au compte (même si l\'appareil change)', async () => {
    const reg = await request(app).post('/api/auth/register').send({ name: 'Marie K', username: 'votante', email: 'votante@gmail.com', phone: '79000000', password: 'MotDePasse-123' });
    const token = reg.body.token;
    const first = await request(app).post('/api/products/champoing/rate').set({ ...bearer(token), 'X-Device-Id': dev(20) }).send({ rating: 5 });
    assert.equal(first.status, 200);
    const again = await request(app).post('/api/products/champoing/rate').set({ ...bearer(token), 'X-Device-Id': dev(21) }).send({ rating: 3 });
    assert.deepEqual(again.body.rating, { average: 3, count: 1 }, 'un seul vote par compte, quel que soit l\'appareil');
    assert.ok(ProductRating.store.some((r) => r.voter.startsWith('u:')));

    // un compte connecté peut voter sans identifiant d'appareil
    assert.equal((await request(app).post('/api/products/champoing/rate').set(bearer(token)).send({ rating: 4 })).status, 200);
  });

  test('jeton invalide ou compte suspendu : traité comme visiteur anonyme (jamais de blocage)', async () => {
    const res = await request(app).post('/api/products/serum-visage/rate').set({ Authorization: 'Bearer pas.un.jeton', 'X-Device-Id': dev(30) }).send({ rating: 4 });
    assert.equal(res.status, 200);
    assert.ok(ProductRating.store.some((r) => r.voter === `d:${dev(30)}`));
  });

  test("limite par adresse IP et par produit : impossible de gonfler la note en changeant d'identifiant", async () => {
    let blocked = 0;
    for (let i = 100; i < 115; i++) {
      const res = await request(app).post('/api/products/huile-capillaire/rate').set({ 'X-Device-Id': dev(i), 'X-Forwarded-For': '203.0.113.7' }).send({ rating: 5 });
      if (res.status === 429) blocked++;
    }
    assert.equal(blocked, 5, '10 votes acceptés, les suivants refusés');
    assert.equal((await request(app).get('/api/products/huile-capillaire')).body.product.rating.count, 10);

    // une autre adresse IP n'est pas concernée
    assert.equal((await request(app).post('/api/products/huile-capillaire/rate').set({ 'X-Device-Id': dev(200), 'X-Forwarded-For': '198.51.100.9' }).send({ rating: 4 })).status, 200);
  });

  test("l'adresse IP n'est jamais enregistrée en clair", async () => {
    const stored = JSON.stringify(ProductRating.store);
    assert.ok(!stored.includes('203.0.113.7') && !stored.includes('127.0.0.1'));
  });
});

describe('Étoiles des produits : administration', () => {
  let admin, client;

  test('préparation', async () => {
    admin = await loginAdmin(app, request);
    client = (await request(app).post('/api/auth/register').send({ name: 'C', username: 'clientnote', email: 'clientnote@gmail.com', phone: '79000000', password: 'MotDePasse-123' })).body.token;
  });

  test("l'admin voit les notes et peut remettre un produit à zéro (votes abusifs)", async () => {
    const list = await request(app).get('/api/admin/products').set(bearer(admin));
    assert.equal(list.body.products.find((p) => p.id === 'huile-capillaire').rating.count, 11);

    assert.equal((await request(app).delete('/api/admin/products/huile-capillaire/ratings').set(bearer(client))).status, 403);
    assert.equal((await request(app).delete('/api/admin/products/huile-capillaire/ratings')).status, 401);

    const res = await request(app).delete('/api/admin/products/huile-capillaire/ratings').set(bearer(admin));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.product.rating, { average: 0, count: 0 });
    assert.equal(ProductRating.store.filter((r) => r.product === 'huile-capillaire').length, 0);
    assert.equal((await request(app).delete('/api/admin/products/inconnu-total/ratings').set(bearer(admin))).status, 404);

    // après remise à zéro, les mêmes visiteurs peuvent revoter
    assert.equal((await rate('huile-capillaire', 5, dev(100))).status, 200);
  });

  test("supprimer un produit supprime aussi ses votes", async () => {
    const created = await request(app).post('/api/admin/products').set(bearer(admin)).send({ name: 'Produit éphémère', price: 1000, category: 'autres' });
    const id = created.body.product.id;
    await rate(id, 4, dev(300));
    assert.equal(ProductRating.store.filter((r) => r.product === id).length, 1);
    await request(app).delete(`/api/admin/products/${id}`).set(bearer(admin));
    assert.equal(ProductRating.store.filter((r) => r.product === id).length, 0);
  });
});
