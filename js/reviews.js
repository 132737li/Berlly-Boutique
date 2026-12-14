/* =====================================================
   Berlly Boutique - Avis des clients sur la page d'accueil (note moyenne + derniers commentaires)
   La section reste cachée tant qu'il n'y a aucun avis publié.
   ===================================================== */
(function () {
  'use strict';

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent : un commentaire n'est jamais interprété comme du HTML
    return node;
  }

  var stars = function (n) { return '★'.repeat(n) + '☆'.repeat(5 - n); };

  document.addEventListener('DOMContentLoaded', function () {
    var section = document.getElementById('reviews-section');
    if (!section || !window.API) return;

    API.reviews().then(function (data) {
      if (!data.count) return;

      var average = String(data.average).replace('.', ',');
      var summary = document.getElementById('reviews-summary');
      summary.textContent = '';
      summary.appendChild(make('span', 'reviews-stars', stars(Math.round(data.average))));
      summary.appendChild(make('strong', '', ' ' + average + '/5'));
      summary.appendChild(document.createTextNode(' · ' + data.count + (data.count > 1 ? ' avis' : ' avis') + ' de clients'));

      var grid = document.getElementById('reviews-grid');
      grid.textContent = '';
      data.reviews.forEach(function (review) {
        var card = make('article', 'review-card');
        var rating = make('p', 'review-stars', stars(review.rating));
        rating.setAttribute('aria-label', review.rating + ' étoiles sur 5');
        card.appendChild(rating);
        if (review.comment) card.appendChild(make('p', 'review-text', '« ' + review.comment + ' »'));
        card.appendChild(make('p', 'review-author', review.name + ' · ' + new Date(review.date).toLocaleDateString('fr-FR')));
        grid.appendChild(card);
      });

      section.hidden = false;
    }).catch(function () { /* hors connexion ou API endormie : la section reste cachée */ });
  });
})();
