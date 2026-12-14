/* =====================================================
   Berlly Boutique - Page « Mon profil » : sécurité, mot de passe, demande de suppression de compte
   Nécessite js/api.js et js/auth.js (setMessage, setBusy, $).
   ===================================================== */
(function () {
  'use strict';

  var byId = function (id) { return document.getElementById(id); };
  var say = function (id, text, ok) { setMessage(byId(id), text, ok); };

  /* ---------- Double authentification : état ---------- */
  function showSecurity(user) {
    var status = byId('twofa-status');
    if (!status) return;
    status.textContent = user.twoFactorEnabled
      ? '✓ Double authentification activée' + (user.role === 'admin' ? ' (obligatoire pour l\'administrateur)' : '')
      : '⚠ Double authentification non activée : activez-la pour mieux protéger votre compte.';
    status.style.color = user.twoFactorEnabled ? '#1e7e34' : '#8a5a00';

    // L'administrateur ne peut pas supprimer son compte ici
    if (user.role === 'admin' && byId('deletion-section')) byId('deletion-section').hidden = true;
  }

  /* ---------- Changer le mot de passe ---------- */
  async function changePassword(event) {
    event.preventDefault();
    var current = byId('pw-current').value;
    var next = byId('pw-new').value;

    if (next.length < 8) return say('password-message', 'Le nouveau mot de passe doit contenir au moins 8 caractères.');
    if (next !== byId('pw-confirm').value) return say('password-message', 'Les nouveaux mots de passe ne correspondent pas.');

    setBusy(event.target, true);
    try {
      await API.changePassword(current, next);
      event.target.reset();
      say('password-message', 'Mot de passe modifié. Vos autres appareils ont été déconnectés.', true);
    } catch (err) {
      say('password-message', err.message);
    }
    setBusy(event.target, false);
  }

  /* ---------- Suppression de compte : demande ---------- */
  var LABELS = { pending: 'En attente de la réponse de l\'administrateur', approved: 'Acceptée', rejected: 'Refusée', cancelled: 'Annulée' };

  function showDeletion(request) {
    var box = byId('deletion-status');
    var form = byId('deletion-form');
    var cancel = byId('del-cancel');
    var pending = request && request.status === 'pending';

    form.hidden = !!pending;
    cancel.hidden = !pending;

    if (!request || request.status === 'cancelled') { box.hidden = true; return; }

    box.hidden = false;
    box.textContent = '';
    var title = document.createElement('strong');
    title.textContent = 'Votre demande (' + new Date(request.createdAt).toLocaleDateString('fr-FR') + ') : ' + (LABELS[request.status] || request.status);
    box.appendChild(title);
    if (request.decisionNote) {
      var note = document.createElement('p');
      note.textContent = 'Réponse : ' + request.decisionNote;
      box.appendChild(note);
    }
    box.className = 'deletion-status ' + (pending ? 'is-pending' : request.status === 'rejected' ? 'is-rejected' : '');
  }

  async function sendDeletion(event) {
    event.preventDefault();
    var reason = byId('del-reason').value.trim();
    if (reason.length < 10) return say('deletion-message', 'Expliquez votre demande en quelques mots (10 caractères minimum).');
    if (!confirm('Envoyer votre demande de suppression de compte à l\'administrateur ?')) return;

    setBusy(event.target, true);
    try {
      showDeletion(await API.requestDeletion(reason));
      byId('del-reason').value = '';
      say('deletion-message', 'Demande envoyée. L\'administrateur vous répondra.', true);
    } catch (err) {
      say('deletion-message', err.message);
    }
    setBusy(event.target, false);
  }

  async function cancelDeletion() {
    try {
      await API.cancelDeletion();
      showDeletion(null);
      say('deletion-message', 'Demande annulée.', true);
    } catch (err) {
      say('deletion-message', err.message);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!byId('password-form') || !window.API || !API.isLoggedIn()) return;

    var cached = API.getUser();
    if (cached) showSecurity(cached);
    API.refreshUser().then(showSecurity).catch(function () {});

    API.deletionStatus().then(showDeletion).catch(function () {});

    byId('password-form').addEventListener('submit', changePassword);
    byId('deletion-form').addEventListener('submit', sendDeletion);
    byId('del-cancel').addEventListener('click', cancelDeletion);
  });
})();
