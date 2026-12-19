/* =====================================================
   Berlly Boutique - Affichage automatique des produits
   Chaque page marque sa grille avec data-products="visage" (ou "all", "featured", "promo").
   AUCUN prix n'est écrit dans les pages : tout vient du serveur (prix gérés depuis l'espace admin).
   Pendant le chargement on affiche un message ; si le serveur est injoignable, un bouton « Réessayer ».
   Promotions : un produit en promotion arrive avec discount (en %) et oldPrice (ancien prix) ;
   son « price » est déjà le prix remisé.
   Nécessite js/api.js et js/cart.js chargés avant.
   ===================================================== */
(function () {
  var NO_IMAGE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect width="300" height="300" fill="#f3e3ea"/>' +
    '<text x="150" y="158" font-family="Arial" font-size="18" fill="#a77a8a" text-anchor="middle">Image à venir</text></svg>'
  );

  function money(amount) {
    return typeof formatFBu === 'function' ? formatFBu(amount) : amount + ' FBu';
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent : jamais de HTML venant de la base
    return node;
  }

  function buildCard(product, headingTag) {
    var imageSrc = API.imageUrl(product.image);
    var onSale = product.discount > 0 && product.oldPrice > product.price;

    var card = make('article', 'product-card' + (onSale ? ' on-sale' : ''));

    var img = make('img');
    img.src = imageSrc || NO_IMAGE;
    img.alt = product.name;
    img.loading = 'lazy';
    img.addEventListener('error', function () { img.src = NO_IMAGE; });

    var button = make('button', '', 'Ajouter au panier');
    button.type = 'button';
    button.addEventListener('click', function () {
      addToCart(product.id, product.name, product.price, imageSrc);
    });

    var price = make('p', 'price');
    if (onSale) {
      price.appendChild(document.createTextNode('Prix: '));
      price.appendChild(make('span', 'price-now', money(product.price)));
      price.appendChild(make('span', 'price-old', money(product.oldPrice)));
    } else {
      price.textContent = 'Prix: ' + money(product.price);
    }

    // Image et nom mènent à la fiche du produit (produit.html?id=...)
    var href = 'produit.html?id=' + encodeURIComponent(product.id);
    var imageLink = make('a', 'product-link');
    imageLink.href = href;
    imageLink.setAttribute('aria-label', 'Voir ' + product.name);
    imageLink.appendChild(img);
    var title = make(headingTag);
    var titleLink = make('a', '', product.name);
    titleLink.href = href;
    title.appendChild(titleLink);

    card.appendChild(imageLink);
    if (onSale) card.appendChild(make('span', 'promo-badge', '-' + product.discount + '%'));
    card.appendChild(title);
    card.appendChild(price);
    if (window.Rating) card.appendChild(Rating.build(product)); // étoiles : note moyenne + vote
    card.appendChild(button);
    return card;
  }

  // Message quand il n'y a aucune promotion
  function promoEmpty() {
    var box = make('div', 'promo-empty');
    box.appendChild(make('strong', '', 'Pas de promotion aujourd\'hui'));
    box.appendChild(make('p', '', 'Mais continuez à commander : il y aura peut-être une promotion la prochaine fois.'));
    var link = make('a', 'btn', 'Voir tous les produits');
    link.href = 'produits.html';
    box.appendChild(link);
    return box;
  }

  // Chargement en cours (le serveur gratuit peut mettre une minute à se réveiller)
  function showLoading(grid, kind) {
    grid.textContent = '';
    var base = kind === 'promo' ? 'Chargement des promotions…' : 'Chargement des produits…';
    var message = make('p', 'products-loading', base);
    message.setAttribute('role', 'status');
    grid.appendChild(message);
    setTimeout(function () {
      if (message.parentNode === grid) message.textContent = base + ' Le serveur se réveille, cela peut prendre jusqu\'à une minute.';
    }, 6000);
  }

  function showError(grid, kind) {
    grid.textContent = '';
    var box = make('div', 'products-error');
    box.appendChild(make('p', '', kind === 'promo'
      ? 'Impossible de charger les promotions pour le moment.'
      : 'Impossible de charger les produits pour le moment.'));
    var retry = make('button', '', 'Réessayer');
    retry.type = 'button';
    retry.addEventListener('click', function () { fillGrid(grid); });
    box.appendChild(retry);
    grid.appendChild(box);
  }

  async function fillGrid(grid) {
    var kind = grid.getAttribute('data-products');
    var params = kind === 'featured' ? { featured: true }
      : kind === 'promo' ? { promo: true }
      : kind === 'all' ? {}
      : { category: kind };
    var headingTag = grid.getAttribute('data-heading') === 'h2' ? 'h2' : 'h3';

    showLoading(grid, kind);

    var products;
    try {
      products = await API.products(params);
    } catch (e) {
      showError(grid, kind);
      return;
    }

    grid.textContent = '';

    if (products.length === 0) {
      if (kind === 'promo') {
        grid.appendChild(promoEmpty());
        return;
      }
      var empty = make('p', 'products-empty', kind === 'featured'
        ? 'Aucun produit mis en avant pour le moment. Découvrez tous nos produits !'
        : 'Aucun produit dans cette catégorie pour le moment. Revenez bientôt !');
      empty.style.gridColumn = '1 / -1';
      empty.style.textAlign = 'center';
      empty.style.padding = '30px 0';
      grid.appendChild(empty);
      return;
    }

    products.forEach(function (product) {
      grid.appendChild(buildCard(product, headingTag));
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!window.API) return;
    document.querySelectorAll('[data-products]').forEach(fillGrid);
  });
})();