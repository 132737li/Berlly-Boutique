/* =====================================================
   Berlly Boutique - Page « Donner mon avis » (note de 1 à 5 étoiles + commentaire)
   Lien : avis.html?order=CMD-...  (reçu par e-mail et en haut du site après la livraison)
   ===================================================== */
(function () {
  'use strict';

  var byId = function (id) { return document.getElementById(id); };
  var orderId = new URLSearchParams(location.search).get('order') || '';
  var LABELS = { 5: 'Excellent', 4: 'Très bien', 3: 'Correct', 2: 'Décevant', 1: 'Mauvais' };

  function say(text, ok) {
    var box = byId('review-message');
    box.textContent = text || '';
    box.style.color = ok ? '#2e7d32' : '#c62828';
  }

  function showDone(review) {
    byId('review-form-box').hidden = true;
    byId('review-done').hidden = false;
    byId('review-done-stars').textContent = '★'.repeat(review.rating) + '☆'.repeat(5 - review.rating);
    byId('review-done-stars').setAttribute('aria-label', review.rating + ' étoiles sur 5');
    byId('review-done-comment').textContent = review.comment ? '« ' + review.comment + ' »' : '';
    say('');
  }

  async function load() {
    if (!orderId) return say('Lien incomplet : ouvrez cette page depuis le message reçu après votre livraison.');
    if (!API.isLoggedIn()) { location.href = 'connexion.html'; return; }

    try {
      var info = await API.reviewOrder(orderId);
      if (info.review) return showDone(info.review);
      if (!info.canReview) return say('Vous pourrez donner votre avis une fois la commande livrée.');

      byId('review-order').textContent = 'Commande ' + info.order.id + ' : ' + info.order.items.join(', ');
      byId('review-form-box').hidden = false;
      say('');
    } catch (err) {
      if (err.status === 401) { location.href = 'connexion.html'; return; }
      say(err.message);
    }
  }

  async function submit(event) {
    event.preventDefault();
    var checked = document.querySelector('input[name="rating"]:checked');
    if (!checked) return say('Choisissez une note en touchant les étoiles.');

    var button = event.target.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      var review = await API.submitReview(orderId, Number(checked.value), byId('review-comment').value.trim());
      showDone(review);
    } catch (err) {
      say(err.message);
      button.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!byId('review-form')) return;
    byId('review-form').addEventListener('submit', submit);
    byId('review-comment').addEventListener('input', function (e) { byId('review-count').textContent = e.target.value.length; });
    document.querySelectorAll('input[name="rating"]').forEach(function (input) {
      input.addEventListener('change', function () { byId('rating-text').textContent = input.value + '/5 : ' + LABELS[input.value]; });
    });
    load();
  });
})();
