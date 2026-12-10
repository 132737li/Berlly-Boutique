const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

require('../support/setup');
const config = require('../src/config');
const { createApp } = require('../src/app');

describe('Sécurité : anti-spam et HTTPS', () => {
  test("inscription : un robot qui remplit le champ piège est refusé", async () => {
    const app = createApp();
    const body = { name: 'Bot', username: 'robot1', email: 'bot@test.com', phone: '79000000', password: 'MotDePasse-123' };
    assert.equal((await request(app).post('/api/auth/register').send({ ...body, website: 'http://spam.example' })).status, 400);
    assert.equal((await request(app).post('/api/auth/register').send(body)).status, 201, 'un humain (champ vide) passe');
  });

  test('production : http:// est redirigé vers https://, sauf le test de santé', async () => {
    const previous = config.isProd;
    config.isProd = true;
    try {
      const app = createApp();
      const redirected = await request(app).get('/api/products').set('Host', 'api.exemple.bi');
      assert.equal(redirected.status, 308);
      assert.equal(redirected.headers.location, 'https://api.exemple.bi/api/products');

      assert.equal((await request(app).post('/api/auth/login').set('Host', 'api.exemple.bi').send({})).status, 403);
      assert.equal((await request(app).get('/api/health')).status, 200);

      const secure = await request(app).get('/api/products').set('X-Forwarded-Proto', 'https');
      assert.equal(secure.status, 200);
      assert.match(secure.headers['strict-transport-security'], /max-age=31536000/);
    } finally {
      config.isProd = previous;
    }
  });
});
