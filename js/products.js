/* =====================================================
   Berlly Boutique - Affichage automatique des produits
   Chaque page marque sa grille avec data-products="visage" (ou "all", "featured").
   Les cartes écrites dans le HTML restent affichées le temps que l'API réponde
   (ou si elle est injoignable) ; dès qu'elle répond, elles sont remplacées
   par les produits de la base, gérés depuis l'espace admin.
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

    var card = make('article', 'product-card');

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

    card.appendChild(img);
    card.appendChild(make(headingTag, '', product.name));
    card.appendChild(make('p', 'price', 'Prix: ' + money(product.price)));
    if (window.Rating) card.appendChild(Rating.build(product)); // étoiles : note moyenne + vote
    card.appendChild(button);
    return card;
  }

  async function fillGrid(grid) {
    var kind = grid.getAttribute('data-products');
    var params = kind === 'featured' ? { featured: true } : kind === 'all' ? {} : { category: kind };

    // Même niveau de titre que les cartes déjà présentes (h2 ou h3), pour garder le style de la page
    var existing = grid.querySelector('.product-card h2, .product-card h3');
    var headingTag = existing ? existing.tagName.toLowerCase() : 'h3';

    var products;
    try {
      products = await API.products(params);
    } catch (e) {
      return; // API injoignable : on garde les cartes de secours du HTML
    }

    grid.textContent = '';

    if (products.length === 0) {
      var empty = make('p', 'products-empty', 'Aucun produit dans cette catégorie pour le moment. Revenez bientôt !');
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
