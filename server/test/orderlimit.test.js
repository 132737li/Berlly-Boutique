process.env.ORDER_RATE_LIMIT_MAX = '3';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { User } = require('../support/setup');
const { createApp } = require('../src/app');

test('limitation de débit : trop de commandes = 429', async () => {
  const app = createApp();
  const signup = await request(app).post('/api/auth/register').send({
    name: 'Spam', username: 'spammer', email: 'spam@test.com', phone: '79000000', password: 'MotDePasse-123',
  });
  User.store.find((u) => u.username === 'spammer').emailVerified = true;
  const token = signup.body.token;
  const codes = [];
  for (let i = 0; i < 5; i++) {
    const res = await request(app).post('/api/orders').set('Authorization', `Bearer ${token}`).send({
      name: 'Spam', phone: '79000000', address: 'Bujumbura', payment: 'Paiement à la livraison',
      cart: [{ id: 'lingette', quantity: 1 }],
    });
    codes.push(res.status);
  }
  assert.deepEqual(codes, [201, 201, 201, 429, 429]);
});
