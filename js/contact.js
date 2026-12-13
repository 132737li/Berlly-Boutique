/* =====================================================
   Berlly Boutique - Formulaire de contact
   Vérifie les champs, bloque les robots (champ piège + délai minimum),
   puis ouvre WhatsApp avec le message prêt à envoyer.
   ===================================================== */
(function () {
  'use strict';

  var WHATSAPP_NUMBER = '25767529751';
  var MIN_SECONDS = 3;
  var opened = Date.now();

  function field(id) { return document.getElementById(id); }

  function setError(input, message) {
    var box = document.getElementById(input.id + '-error');
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
    if (box) box.textContent = message || '';
  }

  function validate() {
    var ok = true;
    var checks = [
      ['contact-name', function (v) { return v.length >= 2 ? '' : 'Saisissez votre nom complet.'; }],
      ['contact-phone', function (v) { return /^\+?[0-9 ().-]{7,20}$/.test(v) ? '' : 'Numéro invalide (ex : +257 67 52 97 51).'; }],
      ['contact-email', function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Adresse e-mail invalide.'; }],
      ['contact-address', function (v) { return v.length >= 3 ? '' : 'Saisissez votre adresse.'; }],
      ['contact-message', function (v) { return v.length >= 10 ? '' : 'Votre message est trop court (10 caractères minimum).'; }]
    ];

    checks.forEach(function (check) {
      var input = field(check[0]);
      var message = check[1](input.value.trim());
      setError(input, message);
      if (message) ok = false;
    });
    return ok;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = field('contact-form');
    if (!form) return;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var status = field('contact-status');

      if (!validate()) {
        status.textContent = 'Veuillez corriger les champs signalés.';
        return;
      }

      // Anti-spam : le champ piège doit rester vide et le formulaire ne peut pas être envoyé en un clin d'œil
      if (field('contact-website').value || (Date.now() - opened) / 1000 < MIN_SECONDS) {
        status.textContent = 'Merci de patienter quelques secondes avant d\'envoyer.';
        return;
      }

      var human = window.Human && Human.read(form);
      if (!human) {
        status.textContent = 'Répondez à la question de vérification : prouvez que vous n\'êtes pas un robot.';
        return;
      }

      var text =
        'Message depuis le site Berlly Boutique\n\n' +
        'Nom : ' + field('contact-name').value.trim() + '\n' +
        'Téléphone : ' + field('contact-phone').value.trim() + '\n' +
        'E-mail : ' + field('contact-email').value.trim() + '\n' +
        'Adresse : ' + field('contact-address').value.trim() + '\n\n' +
        field('contact-message').value.trim();

      // La fenêtre WhatsApp est ouverte tout de suite (clic de l'utilisateur) pour ne pas être bloquée, puis dirigée vers WhatsApp si la vérification réussit
      var popup = window.open('', '_blank');
      if (popup) popup.opener = null;
      status.textContent = 'Vérification en cours…';

      API.verifyHuman(human).then(function () {
        var url = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(text);
        if (popup) popup.location.href = url; else window.location.href = url;
        status.textContent = 'Ouverture de WhatsApp pour envoyer votre message…';
        form.reset();
        opened = Date.now();
      }).catch(function (err) {
        if (popup) popup.close();
        status.textContent = err.message;
      }).then(function () {
        Human.refresh(form);
      });
    });
  });
})();
