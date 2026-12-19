/* =====================================================
   Berlly Boutique - Page de détail d'un produit : produit.html?id=identifiant-du-produit
   Le nom, le prix, la promotion et la note viennent du serveur (aucun prix écrit dans la page).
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
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function message(box, text, withRetry) {
    box.textContent = '';
    var wrap = make('div', 'products-error');
    wrap.style.gridColumn = '1 / -1';
    wrap.appendChild(make('p', '', text));
    if (withRetry) {
      var retry = make('button', '', 'Réessayer');
      retry.type = 'button';
      retry.addEventListener('click', load);
      wrap.appendChild(retry);
    } else {
      var link = make('a', 'btn', 'Voir tous les produits');
      link.href = 'produits.html';
      wrap.appendChild(link);
    }
    box.appendChild(wrap);
  }

  function render(box, product) {
    var imageSrc = API.imageUrl(product.image);
    var onSale = product.discount > 0 && product.oldPrice > product.price;
    document.title = product.name + ' | Berlly Boutique';
    box.textContent = '';

    var imageBox = make('div', 'product-image');
    var img = make('img');
    img.src = imageSrc || NO_IMAGE;
    img.alt = product.name;
    img.addEventListener('error', function () { img.src = NO_IMAGE; });
    imageBox.appendChild(img);

    var info = make('div', 'product-info');
    var back = make('a', 'back-link', '← Retour aux produits');
    back.href = 'produits.html';
    info.appendChild(back);
    info.appendChild(make('h1', '', product.name));

    var price = make('p', 'price');
    price.appendChild(make('span', onSale ? 'price-now' : '', money(product.price)));
    if (onSale) {
      price.appendChild(make('span', 'price-old', money(product.oldPrice)));
      price.appendChild(make('span', 'promo-badge-inline', '-' + product.discount + '%'));
    }
    info.appendChild(price);

    if (window.Rating) info.appendChild(Rating.build(product));

    var qtyLabel = make('label', '', 'Quantité :');
    qtyLabel.setAttribute('for', 'product-qty');
    info.appendChild(qtyLabel);

    var qty = make('div', 'qty-selector');
    var minus = make('button', '', '−'); minus.type = 'button';
    minus.addEventListener('click', function () { changeProductQty(-1); });
    var input = make('input'); input.type = 'number'; input.id = 'product-qty'; input.value = '1'; input.min = '1';
    input.addEventListener('input', function () { updateProductSubtotal(); });
    var plus = make('button', '', '+'); plus.type = 'button';
    plus.addEventListener('click', function () { changeProductQty(1); });
    qty.append(minus, input, plus);
    info.appendChild(qty);

    var subtotal = make('p', 'subtotal-line');
    subtotal.appendChild(document.createTextNode('Sous-total : '));
    var subtotalValue = make('span', '', money(product.price));
    subtotalValue.id = 'product-subtotal';
    subtotalValue.setAttribute('data-price', String(product.price));
    subtotal.appendChild(subtotalValue);
    info.appendChild(subtotal);

    var add = make('button', '', 'Ajouter au panier'); add.type = 'button';
    add.addEventListener('click', function () { addProductToCart(product.id, product.name, product.price, imageSrc); });
    info.appendChild(add);

    box.append(imageBox, info);
  }

  async function load() {
    var box = document.getElementById('product-detail');
    if (!box || !window.API) return;

    var id = new URLSearchParams(location.search).get('id');
    if (!id) return message(box, 'Aucun produit sélectionné.', false);

    box.textContent = '';
    var loading = make('p', 'products-loading', 'Chargement du produit…');
    loading.setAttribute('role', 'status');
    box.appendChild(loading);

    var product;
    try {
      product = await API.product(id);
    } catch (e) {
      if (e.status === 400 || e.status === 404) return message(box, 'Ce produit n\'existe plus ou n\'est plus en vente.', false);
      return message(box, 'Impossible de charger ce produit pour le moment.', true);
    }
    render(box, product);
  }

  document.addEventListener('DOMContentLoaded', load);
})();