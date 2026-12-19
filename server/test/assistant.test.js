process.env.ASSISTANT_RATE_MAX = '1000'; // la limite est testée à part, avec une autre adresse IP
const { test, describe, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

require('../support/setup');
const { createApp } = require('../src/app');
const app = createApp();

const realFetch = global.fetch;
let sent = null;
function fakeAI(text, { status = 200 } = {}) {
  global.fetch = async (url, options) => {
    sent = { url: String(url), headers: options.headers, body: JSON.parse(options.body) };
    return { ok: status === 200, status, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
  };
}
const ask = (messages) => request(app).post('/api/assistant').send({ messages });
const hi = [{ role: 'user', content: 'Bonjour' }];

afterEach(() => { global.fetch = realFetch; delete process.env.GEMINI_API_KEY; sent = null; });

describe('Assistant IA', () => {
  test('sans clé configurée : 503 et aucun appel au service d\'IA', async () => {
    let called = false;
    global.fetch = async () => { called = true; };
    const res = await ask(hi);
    assert.equal(res.status, 503);
    assert.equal(called, false);
  });

  test('messages invalides refusés (400)', async () => {
    process.env.GEMINI_API_KEY = 'cle-test';
    fakeAI('ok');
    for (const messages of [undefined, [], 'texte', [{ role: 'system', content: 'x' }], [{ role: 'assistant', content: 'x' }], [{ role: 'user', content: '   ' }]]) {
      const res = await request(app).post('/api/assistant').send({ messages });
      assert.equal(res.status, 400, JSON.stringify(messages));
    }
    assert.equal(sent, null);
  });

  test('réponse : texte nettoyé, produits cités relus de la base, clé dans l\'en-tête et jamais dans la réponse', async () => {
    process.env.GEMINI_API_KEY = 'cle-secrete-test';
    fakeAI('Je vous conseille le mascara [[mascara]] et un produit inventé [[produit-fantome]].');
    const res = await ask(hi);
    assert.equal(res.status, 200);
    assert.ok(!res.body.reply.includes('[['), 'les repères [[ ]] sont retirés du texte');
    assert.deepEqual(res.body.products.map((p) => p.id), ['mascara'], 'un produit qui n\'existe pas est ignoré');
    assert.equal(typeof res.body.products[0].price, 'number');
    assert.equal(sent.headers['x-goog-api-key'], 'cle-secrete-test');
    assert.ok(!JSON.stringify(res.body).includes('cle-secrete-test'));
    assert.ok(!sent.url.includes('cle-secrete-test'), 'la clé n\'est pas dans l\'adresse');
  });

  test('le catalogue avec les prix du serveur est donné à l\'IA ; l\'historique est limité et nettoyé', async () => {
    process.env.GEMINI_API_KEY = 'k';
    fakeAI('Bonjour !');
    const history = [];
    for (let i = 0; i < 14; i++) history.push({ role: i % 2 ? 'assistant' : 'user', content: 'message ' + i });
    history.push({ role: 'user', content: 'x'.repeat(2000) });
    await ask(history);
    const system = sent.body.systemInstruction.parts[0].text;
    assert.match(system, /mascara \| /);
    assert.match(system, /Lumicash, Ecocash, PayPal/);
    assert.ok(sent.body.contents.length <= 10);
    assert.equal(sent.body.contents[0].role, 'user');
    assert.ok(sent.body.contents[sent.body.contents.length - 1].parts[0].text.length <= 500);
  });

  test('service d\'IA en panne : 502 avec un message poli (pas de détail technique)', async () => {
    process.env.GEMINI_API_KEY = 'k';
    fakeAI('', { status: 429 });
    const res = await ask(hi);
    assert.equal(res.status, 502);
    assert.ok(!/429|gemini|google/i.test(res.body.message));
  });

  test('limite par minute : 429 après quelques questions', async () => {
    process.env.GEMINI_API_KEY = 'k';
    fakeAI('ok');
    process.env.ASSISTANT_RATE_MAX = '3';
    const send = () => request(app).post('/api/assistant').set('X-Forwarded-For', '203.0.113.9').send({ messages: hi });
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await send()).status);
    process.env.ASSISTANT_RATE_MAX = '1000';
    assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
  });
});