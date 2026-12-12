/* --- Berlly Boutique - Gestion du panier & commande --- */

const CART_KEY = 'berlly_cart';
const WHATSAPP_NUMBER = '25767529751'; // numéro WhatsApp de la boutique

/* Emojis écrits en codes Unicode : ils s'affichent correctement quel que soit l'encodage du fichier */
const EMOJI = {
  bag: '\u{1F6CD}\uFE0F',  // 🛍️
  user: '\u{1F464}',       // 👤
  phone: '\u{1F4DE}',      // 📞
  home: '\u{1F3E0}',       // 🏠
  box: '\u{1F4E6}',        // 📦
  money: '\u{1F4B0}',      // 💰
  card: '\u{1F4B3}',       // 💳
  tag: '\u{1F516}',        // 🔖
  check: '\u2714'          // ✔
};

/* ---------- Utilitaires panier ---------- */

function getCart() {
  try {
    const data = localStorage.getItem(CART_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.warn('Erreur lecture panier', e);
    return [];
  }
}

function saveCart(cart) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart || []));
  } catch (e) {
    console.error('Erreur sauvegarde panier', e);
  }
  updateCartBadge();
}

function addToCart(id, name, price, image, quantity = 1) {
  quantity = parseInt(quantity, 10) || 1;

  const cart = getCart();
  const existing = cart.find(item => String(item.id) === String(id));

  if (existing) {
    existing.quantity = (existing.quantity || 0) + quantity;
  } else {
    cart.push({
      id: String(id),
      name,
      price: Number(price) || 0,
      image,
      quantity
    });
  }

  saveCart(cart);
  showToast(`${name} ajouté au panier ${EMOJI.check}`);
}

function removeFromCart(id) {
  let cart = getCart();
  cart = cart.filter(item => String(item.id) !== String(id));
  saveCart(cart);
  renderCartPage();
}

function updateQuantity(id, quantity) {
  quantity = parseInt(quantity, 10);

  let cart = getCart();

  if (isNaN(quantity) || quantity < 1) {
    cart = cart.filter(item => String(item.id) !== String(id));
  } else {
    const item = cart.find(item => String(item.id) === String(id));
    if (item) item.quantity = quantity;
  }

  saveCart(cart);
  renderCartPage();
}

function clearCart() {
  try {
    localStorage.removeItem(CART_KEY);
  } catch (e) {
    console.error('Erreur clearCart', e);
  }
  updateCartBadge();
}

function getCartTotal() {
  return getCart().reduce((sum, item) => sum + (Number(item.price) || 0) * (item.quantity || 0), 0);
}

function getCartCount() {
  return getCart().reduce((sum, item) => sum + (item.quantity || 0), 0);
}

function formatFBu(amount) {
  const rounded = Math.round(Number(amount) || 0);
  return new Intl.NumberFormat('fr-FR').format(rounded) + ' FBu';
}

/* ---------- Badge du panier ---------- */

function updateCartBadge() {
  document.querySelectorAll('.cart-count').forEach(badge => {
    const count = getCartCount();
    badge.textContent = count;
    badge.style.display = count > 0 ? 'inline-flex' : 'none';
    badge.setAttribute('aria-label', `${count} article${count > 1 ? 's' : ''} dans le panier`);
  });
}

/* ---------- Notification ---------- */

function showToast(message) {
  let toast = document.getElementById('cart-toast');

  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'cart-toast';
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add('show');

  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 2200);
}

/* ---------- Page Panier ---------- */

function renderCartPage() {
  const container = document.getElementById('cart-items');
  const totalEl = document.getElementById('cart-total-value');

  if (!container) return;

  const cart = getCart();

  if (cart.length === 0) {
    container.innerHTML = `
      <p class="empty-cart">
        Votre panier est vide.
        <a href="produits.html">Voir nos produits</a>
      </p>
    `;
  } else {
    container.innerHTML = cart.map(item => `
      <div class="cart-item">
        <img src="${escapeHtml(item.image || '')}" alt="${escapeHtml(item.name)}">
        <div class="cart-item-info">
          <h3>${escapeHtml(item.name)}</h3>
          <p class="price">${formatFBu(item.price)}</p>
        </div>

        <div class="cart-item-qty">
          <button type="button" onclick="updateQuantity('${item.id}', ${item.quantity - 1})">&minus;</button>
          <span>${item.quantity}</span>
          <button type="button" onclick="updateQuantity('${item.id}', ${item.quantity + 1})">+</button>
        </div>

        <p class="cart-item-subtotal">${formatFBu(item.price * item.quantity)}</p>

        <button type="button" class="remove-btn" onclick="removeFromCart('${item.id}')" title="Retirer">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>
    `).join('');
  }

  if (totalEl) {
    totalEl.textContent = formatFBu(getCartTotal());
  }
}

/* ---------- Page Produit ---------- */

function changeProductQty(delta) {
  const input = document.getElementById('product-qty');
  if (!input) return;

  const min = parseInt(input.min, 10) || 1;
  let value = (parseInt(input.value, 10) || min) + delta;
  if (value < min) value = min;
  input.value = value;
  updateProductSubtotal();
}

function updateProductSubtotal() {
  const input = document.getElementById('product-qty');
  const subtotalEl = document.getElementById('product-subtotal');
  if (!input || !subtotalEl) return;

  const price = Number(subtotalEl.dataset.price || 0);
  const qty = parseInt(input.value, 10) || 1;
  subtotalEl.textContent = formatFBu(price * qty);
}

function addProductToCart(id, name, price, image) {
  const input = document.getElementById('product-qty');
  const qty = input ? (parseInt(input.value, 10) || 1) : 1;
  addToCart(id, name, price, image, qty);
}

/* ---------- Page Commande ---------- */

function renderOrderSummary() {
  const container = document.getElementById('order-items');
  const totalEl = document.getElementById('order-total-value');
  if (!container) return;

  const cart = getCart();

  if (cart.length === 0) {
    container.innerHTML = `
      <p>
        Votre panier est vide.
        <a href="produits.html">Voir les produits</a>
      </p>
    `;
  } else {
    container.innerHTML = cart.map(item => `
      <div class="order-item">
        <span>${escapeHtml(item.name)} &times; ${item.quantity}</span>
        <span>${formatFBu(item.price * item.quantity)}</span>
      </div>
    `).join('');
  }

  if (totalEl) totalEl.textContent = formatFBu(getCartTotal());
}

/* ---------- Paiement ---------- */

function togglePaymentDetails() {
  const select = document.getElementById('payment-method');
  if (!select) return;

  document.querySelectorAll('.payment-details').forEach(el => {
    el.style.display = 'none';
    el.querySelectorAll('input').forEach(inp => inp.required = false);
  });

  const target = document.getElementById('details-' + select.value);
  if (target) {
    target.style.display = 'block';
    target.querySelectorAll('input[data-required="true"]').forEach(inp => inp.required = true);
  }
}

/* ---------- Message WhatsApp ---------- */

function buildWhatsAppMessage(order) {
  const lines = [];

  lines.push(`${EMOJI.bag} *Nouvelle commande ${order.id} - Berlly Boutique*`);
  lines.push('');
  lines.push(`${EMOJI.user} Nom : ${order.name}`);
  lines.push(`${EMOJI.phone} Téléphone : ${order.phone}`);
  lines.push(`${EMOJI.home} Adresse : ${order.address}`);
  lines.push('');
  lines.push(`${EMOJI.box} *Produits commandés :*`);

  order.cart.forEach(item => {
    lines.push(`- ${item.name} x${item.quantity} = ${formatFBu(item.price * item.quantity)}`);
  });

  lines.push('');
  lines.push(`${EMOJI.money} *Total : ${formatFBu(order.total)}*`);
  lines.push(`${EMOJI.card} Paiement : ${order.payment}`);

  if (order.transactionRef) {
    lines.push(`${EMOJI.tag} Référence de transaction : ${order.transactionRef}`);
  }

  return lines.join('\n');
}

/* ---------- Validation et envoi de la commande ---------- */

async function handleOrderSubmit(event) {
  if (event && event.preventDefault) event.preventDefault();

  const currentUser = window.API && API.isLoggedIn() ? API.getUser() : null;

  if (!currentUser) {
    alert('Vous devez créer un compte ou vous connecter avant de passer une commande.');
    window.location.href = 'connexion.html';
    return false;
  }

  const cart = getCart();
  if (cart.length === 0) {
    alert('Votre panier est vide. Ajoutez des produits avant de commander.');
    return false;
  }

  const name = (document.getElementById('order-name')?.value || '').trim();
  const phone = (document.getElementById('order-phone')?.value || '').trim();
  const address = (document.getElementById('order-address')?.value || '').trim();

  if (!name || !phone || !address) {
    alert('Veuillez remplir tous les champs obligatoires.');
    return false;
  }

  const paymentSelect = document.getElementById('payment-method');
  const paymentValue = paymentSelect ? paymentSelect.value : '';
  const paymentLabel = paymentSelect ? paymentSelect.options[paymentSelect.selectedIndex].text : '';

  let transactionRef = '';
  if (paymentValue === 'lumicash' || paymentValue === 'ecocash') {
    const refInput = document.getElementById('ref-' + paymentValue);
    transactionRef = refInput ? refInput.value.trim() : '';
    if (!transactionRef) {
      alert('Veuillez indiquer le code de transaction reçu par SMS après votre paiement ' + paymentLabel + '.');
      return false;
    }
  }

  const submitBtn = event && event.target ? event.target.querySelector('button[type="submit"]') : null;
  if (submitBtn) submitBtn.disabled = true;

  let savedOrder;
  try {
    // Le serveur recalcule le total et rattache la commande au compte connecté
    savedOrder = await API.createOrder({
      name: name,
      phone: phone,
      address: address,
      cart: cart.map(i => ({ id: i.id, quantity: i.quantity })), // le serveur retrouve lui-même les prix
      payment: paymentLabel,
      transactionRef: transactionRef
    });
  } catch (err) {
    if (submitBtn) submitBtn.disabled = false;
    if (err.status === 401 || err.code === 'ACCOUNT_SUSPENDED') {
      alert(err.code === 'ACCOUNT_SUSPENDED' ? err.message : 'Votre session a expiré. Veuillez vous reconnecter.');
      window.location.href = 'connexion.html';
    } else if (err.code === 'EMAIL_NOT_VERIFIED') {
      alert(err.message);
      window.location.href = 'verification.html';
    } else {
      alert('Commande non enregistrée : ' + err.message);
    }
    return false;
  }

  // Message WhatsApp construit avec les données confirmées par le serveur (prix officiels)
  const message = buildWhatsAppMessage(savedOrder);

  clearCart();

  const encoded = encodeURIComponent(message);
  window.location.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encoded}`;

  return false;
}

/* ---------- Recherche de produits ---------- */

function filterProducts(query) {
  const term = (query || '').trim().toLowerCase();
  document.querySelectorAll('.product-card').forEach(card => {
    const title = card.querySelector('h2, h3');
    const name = title ? title.textContent.toLowerCase() : '';
    card.style.display = name.includes(term) ? '' : 'none';
  });
}

/* ---------- Helpers ---------- */

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/* ---------- Synchronisation avec le catalogue du serveur ---------- */

// Les prix affichés dans le panier viennent du serveur (jamais d'une ancienne valeur gardée dans le navigateur)
const LEGACY_IDS = { 'creme-hydratante-detail': 'creme-hydratante' };

async function syncCartWithCatalog() {
  if (!window.API) return;

  const cart = getCart();
  if (cart.length === 0) return;

  let products;
  try {
    products = await API.products();
  } catch (e) {
    return; // serveur injoignable : le serveur recalculera de toute façon les prix à la commande
  }

  const byId = new Map(products.map(p => [p.id, p]));
  const merged = new Map();

  cart.forEach(item => {
    const id = LEGACY_IDS[item.id] || item.id;
    const product = byId.get(id);
    if (!product) return; // produit retiré du catalogue
    const quantity = Math.min(99, (merged.has(id) ? merged.get(id).quantity : 0) + (parseInt(item.quantity, 10) || 1));
    merged.set(id, { id: id, name: product.name, price: product.price, image: API.imageUrl(product.image), quantity: quantity });
  });

  const fresh = Array.from(merged.values());
  if (JSON.stringify(fresh) !== JSON.stringify(cart)) {
    saveCart(fresh);
    renderCartPage();
    renderOrderSummary();
  }
}

/* ---------- Initialisation ---------- */

document.addEventListener('DOMContentLoaded', () => {
  updateCartBadge();
  renderCartPage();
  renderOrderSummary();
  togglePaymentDetails();
  updateProductSubtotal();

  if (document.getElementById('cart-items') || document.getElementById('order-items')) syncCartWithCatalog();

  window.addEventListener('storage', (e) => {
    if (e.key === CART_KEY) {
      updateCartBadge();
      renderCartPage();
      renderOrderSummary();
    }
  });
});