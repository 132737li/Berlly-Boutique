/* =====================================================
   Berlly Boutique - Assistant IA (fenêtre de discussion sur toutes les pages)
   - Les questions partent vers le serveur (POST /api/assistant) : la clé du service d'IA n'est jamais dans le navigateur.
   - Les produits proposés viennent du serveur avec leurs prix : « Ajouter au panier » utilise le panier du site.
   Nécessite js/api.js (adresse du serveur). js/cart.js est facultatif (sans lui : bouton « Voir »).
   ===================================================== */
(function () {
  'use strict';
  if (!window.API || !document.body) return;

  var KEY = 'berlly_assistant_chat';
  var MAX_KEPT = 12;
  var history = [];
  var busy = false;
  var NO_IMAGE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#f3e3ea"/></svg>'
  );

  var WELCOME = 'Bonjour ! Je suis l\'assistant de Berlly Boutique. Je peux vous conseiller un produit, répondre à vos questions et vous aider à commander. Vous pouvez m\'écrire en français, kirundi, anglais ou swahili.';
  var SUGGESTIONS = ['Conseille-moi un produit pour le visage', 'Quels sont les moyens de paiement ?', 'Y a-t-il des promotions ?'];

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function money(n) { return typeof formatFBu === 'function' ? formatFBu(n) : n + ' FBu'; }

  function load() {
    try { var saved = JSON.parse(sessionStorage.getItem(KEY) || '[]'); if (Array.isArray(saved)) history = saved.slice(-MAX_KEPT); } catch (e) { history = []; }
  }
  function save() {
    try { sessionStorage.setItem(KEY, JSON.stringify(history.slice(-MAX_KEPT))); } catch (e) { /* ignoré */ }
  }

  /* ---------- Fenêtre ---------- */
  var button = make('button', 'ai-launcher');
  button.type = 'button';
  button.setAttribute('aria-label', 'Ouvrir l\'assistant');
  button.appendChild(make('span', 'ai-launcher-icon', '✨'));
  button.appendChild(make('span', 'ai-launcher-text', 'Assistant'));

  var panel = make('section', 'ai-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Assistant Berlly Boutique');
  panel.hidden = true;

  var head = make('header', 'ai-head');
  head.appendChild(make('strong', '', 'Assistant Berlly'));
  var reset = make('button', 'ai-head-btn', 'Nouvelle discussion');
  reset.type = 'button';
  var close = make('button', 'ai-head-btn ai-close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', 'Fermer');
  head.append(reset, close);

  var log = make('div', 'ai-log');
  log.setAttribute('aria-live', 'polite');
  var suggest = make('div', 'ai-suggest');

  var form = make('form', 'ai-form');
  var input = make('input');
  input.type = 'text';
  input.maxLength = 500;
  input.placeholder = 'Posez votre question…';
  input.setAttribute('aria-label', 'Votre question');
  input.autocomplete = 'off';
  var send = make('button', 'ai-send', 'Envoyer');
  send.type = 'submit';
  form.append(input, send);

  var note = make('p', 'ai-note', 'Assistant IA : il peut se tromper. Vérifiez votre panier avant de commander.');

  panel.append(head, log, suggest, form, note);
  document.body.append(button, panel);

  /* ---------- Messages ---------- */
  function fillText(node, text) {
    // **gras** et retours à la ligne, sans jamais injecter de HTML
    String(text).split('\n').forEach(function (line, i) {
      if (i) node.appendChild(document.createElement('br'));
      line.split(/\*\*(.+?)\*\*/g).forEach(function (part, j) {
        if (!part) return;
        node.appendChild(j % 2 ? make('strong', '', part) : document.createTextNode(part));
      });
    });
  }

  function scroll() { log.scrollTop = log.scrollHeight; }

  function bubble(role, text) {
    var row = make('div', 'ai-msg ai-' + role);
    var b = make('div', 'ai-bubble');
    fillText(b, text);
    row.appendChild(b);
    log.appendChild(row);
    scroll();
    return row;
  }

  function productCard(p) {
    var card = make('div', 'ai-product');
    var imageSrc = API.imageUrl(p.image) || '';
    var img = make('img');
    img.src = imageSrc || NO_IMAGE;
    img.alt = p.name;
    img.loading = 'lazy';
    img.addEventListener('error', function () { img.src = NO_IMAGE; });

    var info = make('div', 'ai-product-info');
    info.appendChild(make('strong', '', p.name));
    var price = make('span', 'ai-price');
    var onSale = p.discount > 0 && p.oldPrice > p.price;
    price.appendChild(make('span', onSale ? 'ai-price-now' : '', money(p.price)));
    if (onSale) price.appendChild(make('s', 'ai-price-old', money(p.oldPrice)));
    info.appendChild(price);

    var actions = make('div', 'ai-product-actions');
    var see = make('a', 'ai-btn ai-btn-light', 'Voir');
    see.href = 'produit.html?id=' + encodeURIComponent(p.id);
    actions.appendChild(see);
    if (typeof addToCart === 'function') {
      var add = make('button', 'ai-btn', 'Ajouter au panier');
      add.type = 'button';
      add.addEventListener('click', function () {
        addToCart(p.id, p.name, p.price, imageSrc);
        add.textContent = 'Ajouté ✔';
        add.disabled = true;
        if (!card.querySelector('.ai-cart-link')) {
          var cart = make('a', 'ai-cart-link', 'Voir mon panier');
          cart.href = 'panier.html';
          info.appendChild(cart);
        }
      });
      actions.appendChild(add);
    }
    info.appendChild(actions);
    card.append(img, info);
    return card;
  }

  function productsRow(list) {
    var wrap = make('div', 'ai-products');
    list.forEach(function (p) { wrap.appendChild(productCard(p)); });
    log.appendChild(wrap);
    scroll();
  }

  function render() {
    log.textContent = '';
    bubble('bot', WELCOME);
    history.forEach(function (m) { bubble(m.role === 'user' ? 'user' : 'bot', m.content); });
    suggest.hidden = history.length > 0;
  }

  /* ---------- Envoi ---------- */
  async function ask(text) {
    if (busy || !text) return;
    busy = true;
    send.disabled = true;
    suggest.hidden = true;
    history.push({ role: 'user', content: text });
    bubble('user', text);

    var wait = bubble('bot', 'Je réfléchis…');
    var slow = setTimeout(function () { wait.firstChild.textContent = 'Je réfléchis… le serveur se réveille, cela peut prendre jusqu\'à une minute.'; }, 6000);

    try {
      var response = await fetch(API.url + '/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-MAX_KEPT) }),
      });
      var data = null;
      try { data = await response.json(); } catch (e) { /* réponse vide */ }
      clearTimeout(slow);
      wait.remove();
      if (!response.ok || !data || !data.reply) {
        history.pop();
        bubble('bot', (data && data.message) || 'Désolé, je ne peux pas répondre pour le moment. Réessayez dans un instant.');
      } else {
        history.push({ role: 'assistant', content: data.reply });
        bubble('bot', data.reply);
        if (data.products && data.products.length) productsRow(data.products);
      }
    } catch (e) {
      clearTimeout(slow);
      wait.remove();
      history.pop();
      bubble('bot', 'Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.');
    }
    save();
    busy = false;
    send.disabled = false;
    input.focus();
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var text = input.value.trim();
    input.value = '';
    ask(text);
  });

  SUGGESTIONS.forEach(function (text) {
    var chip = make('button', 'ai-chip', text);
    chip.type = 'button';
    chip.addEventListener('click', function () { ask(text); });
    suggest.appendChild(chip);
  });

  reset.addEventListener('click', function () { history = []; save(); render(); input.focus(); });

  function open() { panel.hidden = false; button.hidden = true; document.body.classList.add('ai-open'); render(); input.focus(); }
  function shut() { panel.hidden = true; button.hidden = false; document.body.classList.remove('ai-open'); button.focus(); }
  button.addEventListener('click', open);
  close.addEventListener('click', shut);
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape' && !panel.hidden) shut(); });

  load();
})();