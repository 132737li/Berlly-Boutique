const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { seedAdmin } = require('../support/setup');
const { createApp } = require('../src/app');

const app = createApp();
before(seedAdmin);
// 1 pixel WebP valide (très petit) encodé en data URL
const PIXEL = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

describe('Produits : catalogue public', () => {
  test('liste par catégorie, produits à la une, catégorie invalide', async () => {
    const visage = await request(app).get('/api/products?category=visage');
    assert.equal(visage.status, 200);
    assert.deepEqual(visage.body.products.map((p) => p.id), ['serum-visage', 'creme-hydratante', 'gel-nettoyant']);
    assert.ok(visage.body.products.every((p) => p.category === 'visage'));

    const featured = await request(app).get('/api/products?featured=1');
    assert.equal(featured.body.products.length, 3);

    assert.equal((await request(app).get('/api/products?category=voitures')).status, 400);
    assert.equal((await request(app).get('/api/products?category[$ne]=x')).status, 400);
  });
});

describe('Produits : administration', () => {
  let admin, userToken, newId;

  test('connexion admin', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'patron', password: 'MotDePasseAdmin-2026' });
    admin = res.body.token;
    assert.ok(admin);
    userToken = (await request(app).post('/api/auth/register').send({
      name: 'Client', username: 'clientp', email: 'clientp@test.com', phone: '79000000', password: 'MotDePasse-123',
    })).body.token;
    require('../support/setup').User.store.find((u) => u.username === 'clientp').emailVerified = true;
  });

  test('refusé sans jeton admin (ni avec un jeton client)', async () => {
    assert.equal((await request(app).get('/api/admin/products')).status, 401);
    assert.equal((await request(app).post('/api/admin/products').send({})).status, 401);
    assert.equal((await request(app).post('/api/admin/products').set(bearer(userToken)).send({ name: 'X' })).status, 403);
    assert.equal((await request(app).delete('/api/admin/products/mascara').set(bearer(userToken))).status, 403);
  });

  test('ajout : slug généré, catégorie, image, visible dans la page de la catégorie', async () => {
    const res = await request(app).post('/api/admin/products').set(bearer(admin)).send({
      name: 'Crème Éclat Nuit', price: 18000, category: 'visage', image: PIXEL,
    });
    assert.equal(res.status, 201);
    newId = res.body.product.id;
    assert.equal(newId, 'creme-eclat-nuit');
    assert.match(res.body.product.image, /^\/api\/products\/creme-eclat-nuit\/image\?v=\d+$/);

    const list = await request(app).get('/api/products?category=visage');
    assert.equal(list.body.products.length, 4);
    assert.equal(list.body.products.at(-1).id, newId, 'le nouveau produit est affiché en dernier');

    const dup = await request(app).post('/api/admin/products').set(bearer(admin)).send({ name: 'Crème Éclat Nuit', price: 1000, category: 'corps' });
    assert.equal(dup.body.product.id, 'creme-eclat-nuit-2');
  });

  test("l'image envoyée est servie avec le bon type et autorisée pour le site", async () => {
    const res = await request(app).get(`/api/products/${newId}/image`);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/webp');
    assert.equal(res.headers['cross-origin-resource-policy'], 'cross-origin');
    assert.equal((await request(app).get('/api/products/mascara/image')).status, 404);
    assert.equal((await request(app).get('/api/products/..%2Fx/image')).status, 404);
  });

  test('champs invalides refusés', async () => {
    const bad = [
      { name: '', price: 1000, category: 'visage' },
      { name: 'A', price: 1000, category: 'visage' },
      { name: 'Produit', price: 0, category: 'visage' },
      { name: 'Produit', price: -5, category: 'visage' },
      { name: 'Produit', price: 10.5, category: 'visage' },
      { name: 'Produit', price: '1000', category: 'visage' },
      { name: 'Produit', price: 1e12, category: 'visage' },
      { name: 'Produit', price: 1000, category: 'armes' },
      { name: 'Produit', price: 1000, category: { $ne: '' } },
      { name: { $ne: '' }, price: 1000, category: 'visage' },
      { name: 'Produit', price: 1000, category: 'visage', image: 'data:text/html;base64,PHNjcmlwdD4=' },
      { name: 'Produit', price: 1000, category: 'visage', image: 'http://evil.example/x.png' },
      { name: 'Produit', price: 1000, category: 'visage', featured: 'oui' },
    ];
    for (const body of bad) {
      assert.equal((await request(app).post('/api/admin/products').set(bearer(admin)).send(body)).status, 400, JSON.stringify(body).slice(0, 70));
    }
  });

  test('modification : le prix change, le client paie le nouveau prix', async () => {
    const edit = await request(app).patch(`/api/admin/products/${newId}`).set(bearer(admin)).send({ price: 20000, name: 'Crème Éclat Nuit+' });
    assert.equal(edit.status, 200);
    assert.equal(edit.body.product.price, 20000);
    assert.equal(edit.body.product.id, newId, "l'identifiant ne change jamais");

    const order = await request(app).post('/api/orders').set(bearer(userToken)).send({
      name: 'Client', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison',
      cart: [{ id: newId, quantity: 2 }],
    });
    assert.equal(order.status, 201);
    assert.equal(order.body.order.total, 40000);
    assert.equal(order.body.order.cart[0].name, 'Crème Éclat Nuit+');
    assert.match(order.body.order.cart[0].image, /^\/api\/products\/creme-eclat-nuit\/image/);

    assert.equal((await request(app).patch('/api/admin/products/inconnu-total').set(bearer(admin)).send({ price: 5 })).status, 404);
    assert.equal((await request(app).patch(`/api/admin/products/${newId}`).set(bearer(admin)).send({ price: 'gratuit' })).status, 400);
  });

  test('désactivé = invisible et impossible à commander ; réactivable', async () => {
    await request(app).patch(`/api/admin/products/${newId}`).set(bearer(admin)).send({ active: false });
    const pub = await request(app).get('/api/products?category=visage');
    assert.ok(!pub.body.products.some((p) => p.id === newId));
    const all = await request(app).get('/api/admin/products').set(bearer(admin));
    assert.equal(all.body.products.find((p) => p.id === newId).active, false);

    const order = await request(app).post('/api/orders').set(bearer(userToken)).send({
      name: 'Client', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison', cart: [{ id: newId, quantity: 1 }],
    });
    assert.equal(order.status, 400);

    await request(app).patch(`/api/admin/products/${newId}`).set(bearer(admin)).send({ active: true });
    assert.ok((await request(app).get('/api/products?category=visage')).body.products.some((p) => p.id === newId));
  });

  test("retirer l'image, puis supprimer le produit", async () => {
    const noImg = await request(app).patch(`/api/admin/products/${newId}`).set(bearer(admin)).send({ removeImage: true });
    assert.equal(noImg.body.product.image, '');
    assert.equal((await request(app).get(`/api/products/${newId}/image`)).status, 404);

    assert.equal((await request(app).delete(`/api/admin/products/${newId}`).set(bearer(admin))).status, 200);
    assert.equal((await request(app).delete(`/api/admin/products/${newId}`).set(bearer(admin))).status, 404);
    assert.ok(!(await request(app).get('/api/products')).body.products.some((p) => p.id === newId));
  });

  test('catégorie « corps » : changer un produit de catégorie le déplace de page', async () => {
    await request(app).patch('/api/admin/products/mascara').set(bearer(admin)).send({ category: 'cheveux', featured: true });
    assert.ok((await request(app).get('/api/products?category=cheveux')).body.products.some((p) => p.id === 'mascara'));
    assert.ok(!(await request(app).get('/api/products?category=maquillage')).body.products.some((p) => p.id === 'mascara'));
  });
});
