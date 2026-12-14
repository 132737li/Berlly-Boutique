/* =====================================================
   Berlly Boutique - Page « Sécurité du compte » : double authentification
   Deux usages :
   - utilisateur connecté : activer / désactiver / nouveaux codes de secours
   - administrateur qui vient de se connecter SANS double authentification : activation OBLIGATOIRE (jeton limité, ?setup=1)
   ===================================================== */
(function () {
  'use strict';

  var byId = function (id) { return document.getElementById(id); };
  var say = function (text, ok) { setMessage(byId('sec-message'), text, ok); };
  var params = new URLSearchParams(location.search);
  var setupToken = params.get('setup') ? sessionStorage.getItem('berlly_setup_token') : null;
  var currentCodes = [];

  function show(id) {
    ['sec-off', 'sec-qr', 'sec-backup', 'sec-on'].forEach(function (section) { byId(section).hidden = section !== id; });
  }

  /* ---------- Activation ---------- */
  async function start() {
    say('Préparation…', true);
    byId('sec-start').disabled = true;
    try {
      var setup = await API.twoFactorSetup(setupToken);
      byId('sec-qr-img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(setup.qr);
      byId('sec-secret').textContent = setup.secret;
      show('sec-qr');
      say('');
      byId('sec-code').focus();
    } catch (err) {
      say(err.message);
      byId('sec-start').disabled = false;
      if (err.status === 401 && setupToken) { sessionStorage.removeItem('berlly_setup_token'); setTimeout(function () { location.href = 'connexion.html'; }, 1500); }
    }
  }

  async function enable(event) {
    event.preventDefault();
    var code = byId('sec-code').value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) return say('Saisissez le code à 6 chiffres affiché par l\'application.');

    setBusy(event.target, true);
    try {
      var result = await API.twoFactorEnable(code, setupToken);
      sessionStorage.removeItem('berlly_setup_token');
      setupToken = null;
      showBackupCodes(result.backupCodes);
      say('');
    } catch (err) {
      say(err.message);
      setBusy(event.target, false);
    }
  }

  /* ---------- Codes de secours ---------- */
  function showBackupCodes(codes) {
    currentCodes = codes;
    var list = byId('sec-codes');
    list.textContent = '';
    codes.forEach(function (code) {
      var item = document.createElement('li');
      item.textContent = code;
      list.appendChild(item);
    });
    byId('sec-noted').checked = false;
    byId('sec-continue').disabled = true;
    show('sec-backup');
  }

  function codesText() {
    return 'Codes de secours - Berlly Boutique\n(chaque code ne fonctionne qu\'une seule fois)\n\n' + currentCodes.join('\n') + '\n';
  }

  function copyCodes() {
    var text = codesText();
    var done = function () { say('Codes copiés. Collez-les dans un endroit sûr.', true); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done).catch(function () { say('Copie impossible : notez les codes à la main.'); });
    else say('Copie impossible : notez les codes à la main.');
  }

  function downloadCodes() {
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([codesText()], { type: 'text/plain' }));
    link.download = 'berlly-codes-de-secours.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  /* ---------- Gestion quand c'est déjà activé ---------- */
  async function newCodes(event) {
    event.preventDefault();
    setBusy(event.target, true);
    try {
      var result = await API.newBackupCodes(byId('codes-password').value, byId('codes-code').value.trim());
      event.target.reset();
      showBackupCodes(result.backupCodes);
      say('Nouveaux codes générés : les anciens ne fonctionnent plus.', true);
    } catch (err) {
      say(err.message);
    }
    setBusy(event.target, false);
  }

  async function disable(event) {
    event.preventDefault();
    if (!confirm('Désactiver la double authentification ? Votre compte sera moins protégé.')) return;
    setBusy(event.target, true);
    try {
      await API.twoFactorDisable(byId('off-password').value, byId('off-code').value.trim());
      event.target.reset();
      show('sec-off');
      byId('sec-start').disabled = false;
      say('Double authentification désactivée.', true);
    } catch (err) {
      say(err.message);
    }
    setBusy(event.target, false);
  }

  /* ---------- Démarrage ---------- */
  async function init() {
    if (setupToken) {
      // Administrateur en cours de connexion : pas de lien « profil » avant d'avoir terminé
      byId('sec-required').hidden = false;
      byId('sec-back').parentElement.hidden = true;
      show('sec-off');
      return start();
    }
    if (!API.isLoggedIn()) { location.href = 'connexion.html'; return; }

    var user = API.getUser();
    try { user = await API.refreshUser(); } catch (err) { if (err.status === 401) { location.href = 'connexion.html'; return; } }

    if (user.role === 'admin') byId('sec-disable-block').hidden = true; // obligatoire : pas de désactivation
    show(user.twoFactorEnabled ? 'sec-on' : 'sec-off');
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('sec-start').addEventListener('click', start);
    byId('sec-enable-form').addEventListener('submit', enable);
    byId('sec-codes-form').addEventListener('submit', newCodes);
    byId('sec-disable-form').addEventListener('submit', disable);
    byId('sec-copy').addEventListener('click', copyCodes);
    byId('sec-download').addEventListener('click', downloadCodes);
    byId('sec-noted').addEventListener('change', function (e) { byId('sec-continue').disabled = !e.target.checked; });
    byId('sec-continue').addEventListener('click', function () {
      var user = API.getUser();
      location.href = user && user.role === 'admin' && user.adminPath ? 'index.html' : 'profil.html';
    });
    init();
  });
})();
