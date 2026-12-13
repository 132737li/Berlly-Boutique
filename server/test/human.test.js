const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

require('../support/setup');
const config = require('../src/config');
const { createChallenge, verifyHuman } = require('../src/utils/human');
const { createApp } = require('../src/app');

const app = createApp();

function solve(question) {
  const [, a, op, b] = /(\d+) ([+-]) (\d+)/.exec(question);
  return op === '+' ? Number(a) + Number(b) : Number(a) - Number(b);
}

// Une réponse correcte donnée « il y a 3 secondes » (le jeton a été émis dans le passé)
const aged = (ms = 3000) => {
  const c = createChallenge(Date.now() - ms);
  return { ...c, answer: solve(c.question) };
};

before(() => { config.humanCheck = true; });
after(() => { config.humanCheck = false; });

describe('Vérification anti-robot : le défi', () => {
  test('le serveur propose une question de calcul sans révéler la réponse', async () => {
    const res = await request(app).get('/api/human/challenge');
    assert.equal(res.status, 200);
    assert.match(res.body.question, /^Combien font \d+ [+-] \d+ \?$/);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.body.token.split('.').length, 3);
    assert.ok(solve(res.body.question) >= 0);
    // Deux demandes donnent deux jetons différents
    assert.notEqual((await request(app).get('/api/human/challenge')).body.token, res.body.token);
  });

  test('bonne réponse acceptée, une seule fois', () => {
    const c = aged();
    assert.equal(verifyHuman(c.token, c.answer), true);
    assert.equal(verifyHuman(c.token, c.answer), false, 'un jeton ne sert qu\'une fois');
  });

  test('mauvaise réponse refusée, et le jeton est brûlé même ensuite', () => {
    const c = aged();
    assert.equal(verifyHuman(c.token, c.answer + 1), false);
    assert.equal(verifyHuman(c.token, c.answer), false, 'pas de seconde chance sur le même jeton');
  });

  test('réponse trop rapide (robot) ou trop tardive refusée', () => {
    const fast = aged(500);
    assert.equal(verifyHuman(fast.token, fast.answer), false);
    const late = aged(6 * 60 * 1000);
    assert.equal(verifyHuman(late.token, late.answer), false);
  });

  test('jeton falsifié, mal formé ou réponse bizarre refusés', () => {
    const c = aged();
    const [id, iat] = c.token.split('.');
    for (const bad of [`${id}.${iat}.abcd`, `${id}.${Number(iat) - 10000}.${c.token.split('.')[2]}`, 'pas.un.jeton', '', null, undefined, { $ne: 1 }, 'x'.repeat(500)]) {
      assert.equal(verifyHuman(bad, c.answer), false, String(bad).slice(0, 30));
    }
    const fresh = aged();
    for (const answer of ['', 'abc', '1e3', '-1', null, undefined, {}, [], '12345']) {
      assert.equal(verifyHuman(createChallenge(Date.now() - 3000).token, answer), false, JSON.stringify(answer));
    }
    assert.equal(verifyHuman(fresh.token, fresh.answer), true, 'le jeton intact fonctionne toujours');
  });

  test('POST /api/human/verify (formulaire de contact)', async () => {
    const c = aged();
    assert.equal((await request(app).post('/api/human/verify').send({ humanToken: c.token, humanAnswer: String(c.answer) })).status, 200);
    const again = await request(app).post('/api/human/verify').send({ humanToken: c.token, humanAnswer: String(c.answer) });
    assert.equal(again.status, 400);
    assert.equal(again.body.code, 'HUMAN_FAILED');
    assert.equal((await request(app).post('/api/human/verify').send({})).status, 400);
  });
});

describe('Vérification anti-robot : formulaires protégés', () => {
  const account = { name: 'Humaine', username: 'humaine', email: 'humaine@gmail.com', phone: '79000000', password: 'MotDePasse-123' };

  test("l'inscription exige la vérification", async () => {
    const without = await request(app).post('/api/auth/register').send(account);
    assert.equal(without.status, 400);
    assert.equal(without.body.code, 'HUMAN_FAILED');

    const wrong = aged();
    assert.equal((await request(app).post('/api/auth/register').send({ ...account, humanToken: wrong.token, humanAnswer: String(wrong.answer + 3) })).body.code, 'HUMAN_FAILED');

    const ok = aged();
    const res = await request(app).post('/api/auth/register').send({ ...account, humanToken: ok.token, humanAnswer: String(ok.answer) });
    assert.equal(res.status, 201);
  });

  test('un même jeton ne permet pas de créer plusieurs comptes', async () => {
    const c = aged();
    const send = (n) => request(app).post('/api/auth/register').send({
      ...account, username: `bot${n}`, email: `bot${n}@gmail.com`, humanToken: c.token, humanAnswer: String(c.answer),
    });
    assert.equal((await send(1)).status, 201);
    assert.equal((await send(2)).status, 400);
  });

  test('« mot de passe oublié » exige la vérification', async () => {
    assert.equal((await request(app).post('/api/auth/forgot-password').send({ email: 'humaine@gmail.com' })).status, 400);
    const c = aged();
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'humaine@gmail.com', humanToken: c.token, humanAnswer: String(c.answer) });
    assert.equal(res.status, 200);
  });

  test('la connexion ne la demande pas (limitée par le nombre d\'essais)', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'humaine', password: 'MotDePasse-123' });
    assert.equal(res.status, 200);
  });
});
