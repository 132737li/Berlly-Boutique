const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
const { deliver, parseSender } = require('../src/utils/transport');

const mail = { to: 'cliente@test.com', subject: 'Sujet', text: 'Bonjour' };
const base = { mailFrom: 'Berlly <no-reply@exemple.bi>', smtp: { host: '' }, resendApiKey: 're_secret123' };

describe('E-mails : Resend', () => {
  test("envoie à l'API Resend avec la clé et le bon contenu", async () => {
    let call;
    await deliver(mail, { config: base, fetchFn: async (url, options) => { call = { url, options }; return { ok: true }; } });
    assert.equal(call.url, 'https://api.resend.com/emails');
    assert.equal(call.options.headers.Authorization, 'Bearer re_secret123');
    assert.deepEqual(JSON.parse(call.options.body), { from: base.mailFrom, to: ['cliente@test.com'], subject: 'Sujet', text: 'Bonjour' });
  });

  test('un refus de Resend devient une erreur sans exposer la clé', async () => {
    const refuse = async () => ({ ok: false, status: 403, text: async () => 'You can only send testing emails to your own email address' });
    await assert.rejects(deliver(mail, { config: base, fetchFn: refuse }), (err) => {
      assert.match(err.message, /HTTP 403/);
      assert.ok(!err.message.includes('re_secret123'));
      return true;
    });
  });

  test('sans clé Resend ni SMTP : affichage console, aucun appel réseau', async () => {
    let logged = '';
    const fetchFn = async () => { throw new Error('ne doit pas être appelé'); };
    await deliver(mail, { config: { ...base, resendApiKey: '' }, fetchFn, log: (t) => { logged += t; } });
    assert.match(logged, /cliente@test.com/);
  });
});

describe('E-mails : Brevo', () => {
  const brevo = { mailFrom: 'Berlly Boutique <berllyboutique@gmail.com>', smtp: { host: '' }, resendApiKey: '', brevoApiKey: 'xkeysib-secret456' };

  test("envoie à l'API Brevo avec la clé et l'expéditeur séparé en nom + adresse", async () => {
    let call;
    await deliver(mail, { config: brevo, fetchFn: async (url, options) => { call = { url, options }; return { ok: true }; } });
    assert.equal(call.url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(call.options.headers['api-key'], 'xkeysib-secret456');
    assert.deepEqual(JSON.parse(call.options.body), {
      sender: { name: 'Berlly Boutique', email: 'berllyboutique@gmail.com' },
      to: [{ email: 'cliente@test.com' }], subject: 'Sujet', textContent: 'Bonjour',
    });
  });

  test('un refus de Brevo devient une erreur sans exposer la clé', async () => {
    const refuse = async () => ({ ok: false, status: 401, text: async () => 'Key not found' });
    await assert.rejects(deliver(mail, { config: brevo, fetchFn: refuse }), (err) => {
      assert.match(err.message, /HTTP 401/);
      assert.ok(!err.message.includes('xkeysib-secret456'));
      return true;
    });
  });

  test("Resend garde la priorité s'il est configuré aussi", async () => {
    let url;
    await deliver(mail, { config: { ...brevo, resendApiKey: 're_x' }, fetchFn: async (u) => { url = u; return { ok: true }; } });
    assert.match(url, /resend\.com/);
  });

  test("lecture de l'expéditeur : avec nom, guillemets ou adresse seule", () => {
    assert.deepEqual(parseSender('"Berlly Boutique" <a@b.bi>'), { name: 'Berlly Boutique', email: 'a@b.bi' });
    assert.deepEqual(parseSender('a@b.bi'), { email: 'a@b.bi' });
  });
});
