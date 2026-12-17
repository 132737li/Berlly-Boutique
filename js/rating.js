/* =====================================================
   Berlly Boutique - Étoiles des produits (ouvert à TOUS : connecté ou non)
   Sous chaque produit : note moyenne + nombre d'avis, et 5 étoiles pour voter.
   Un visiteur vote une fois par produit et peut changer sa note. Son vote est retenu sur cet appareil.
   Utilisation : Rating.build(product) -> élément à insérer ; Rating.hydrate() pour les emplacements [data-rating-for="id-produit"]
   Nécessite js/api.js.
   ===================================================== */
(function () {
  'use strict';

  var KEY = 'berlly_my_ratings';

  function mine() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }

  function remember(id, rating) {
    var all = mine();
    all[id] = rating;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* stockage bloqué : le vote reste enregistré côté serveur */ }
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent : jamais de HTML venant de la base
    return node;
  }

  function summaryText(rating) {
    if (!rating || !rating.count) return 'Pas encore de note';
    return String(rating.average).replace('.', ',') + '/5 (' + rating.count + ' avis)';
  }

  function build(product) {
    var rating = product.rating || { average: 0, count: 0 };

    var box = make('div', 'product-rating');

    // Moyenne : étoiles remplies en proportion (ex. 4,3/5 = 86 %)
    var summary = make('div', 'rating-summary');
    var stars = make('span', 'stars-static', '★★★★★');
    stars.setAttribute('role', 'img');
    var text = make('span', 'rating-text');
    summary.appendChild(stars);
    summary.appendChild(text);

    // Vote : 5 étoiles (rangées de 5 à 1 pour l'aperçu au survol, affichées de 1 à 5)
    var vote = make('div', 'rating-vote');
    vote.appendChild(make('span', 'rating-vote-label', 'Votre note :'));
    var group = make('span', 'rating-stars');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Noter ' + product.name);

    var buttons = [];
    for (var value = 5; value >= 1; value--) {
      var button = make('button', 'rate-star', '★');
      button.type = 'button';
      button.setAttribute('data-value', String(value));
      button.setAttribute('aria-label', 'Noter ' + value + ' sur 5');
      button.title = value + ' sur 5';
      buttons.push(button);
      group.appendChild(button);
    }
    vote.appendChild(group);

    var status = make('span', 'rating-status');
    status.setAttribute('aria-live', 'polite');
    vote.appendChild(status);

    box.appendChild(summary);
    box.appendChild(vote);

    function show(current) {
      stars.style.setProperty('--p', (current.average / 5 * 100) + '%');
      stars.setAttribute('aria-label', current.count ? 'Note moyenne ' + String(current.average).replace('.', ',') + ' sur 5' : 'Pas encore de note');
      text.textContent = summaryText(current);
    }

    function paintMine(n) {
      buttons.forEach(function (b) { b.classList.toggle('on', Number(b.getAttribute('data-value')) <= n); });
      status.textContent = n ? 'Votre note : ' + n + '/5' : '';
    }

    show(rating);
    paintMine(mine()[product.id] || 0);

    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        var chosen = Number(b.getAttribute('data-value'));
        status.textContent = 'Envoi…';
        API.rateProduct(product.id, chosen).then(function (result) {
          remember(product.id, chosen);
          show(result.rating);
          paintMine(chosen);
          status.textContent = 'Merci ! Votre note : ' + chosen + '/5';
        }).catch(function (err) {
          status.textContent = err.message;
        });
      });
    });

    return box;
  }

  // Page de détail d'un produit : <div data-rating-for="creme-hydratante"></div>
  function hydrate() {
    document.querySelectorAll('[data-rating-for]').forEach(function (slot) {
      API.product(slot.getAttribute('data-rating-for')).then(function (product) {
        slot.textContent = '';
        slot.appendChild(build(product));
      }).catch(function () { /* hors connexion : pas d'étoiles */ });
    });
  }

  window.Rating = { build: build, hydrate: hydrate };

  document.addEventListener('DOMContentLoaded', function () {
    if (window.API) hydrate();
  });
})();
