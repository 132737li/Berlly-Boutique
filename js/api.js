/* =====================================================
   Berlly Boutique - Client de l'API (backend)
   Toutes les communications avec le serveur passent ici.
   ===================================================== */

(function () {
  'use strict';

  /* ⚠ ÉTAPE DE DÉPLOIEMENT : remplace cette adresse par celle de ton API (Render, Railway...)
     En local (localhost / fichier ouvert directement), l'API est supposée sur http://localhost:5000 */
  var PRODUCTION_API_URL = 'https://berlly-boutique.onrender.com/api';

  var isLocal = ['localhost', '127.0.0.1', ''].indexOf(window.location.hostname) !== -1;
  var API_URL = window.BERLLY_API_URL || (isLocal ? 'http://localhost:5000/api' : PRODUCTION_API_URL);

  var TOKEN_KEY = 'berlly_token';
  var USER_KEY = 'berlly_current_user'; // copie du profil (sans mot de passe) pour l'affichage

  // Anciennes versions du site : les comptes (avec mots de passe en clair) étaient dans le navigateur
  try { localStorage.removeItem('berlly_users'); } catch (e) { /* ignoré */ }

  /* ---------- Stockage ---------- */

  function read(storage, key) {
    try { return storage.getItem(key); } catch (e) { return null; }
  }
  function write(storage, key, value) {
    try { storage.setItem(key, value); } catch (e) { console.error('Stockage impossible', e); }
  }
  function remove(storage, key) {
    try { storage.removeItem(key); } catch (e) { /* ignoré */ }
  }

  function setSession(data) {
    write(localStorage, TOKEN_KEY, data.token);
    write(localStorage, USER_KEY, JSON.stringify(data.user));
  }
  function clearSession() {
    remove(localStorage, TOKEN_KEY);
    remove(localStorage, USER_KEY);
  }

  /* ---------- Requêtes ---------- */

  async function request(path, options) {
    options = options || {};
    // Un seul compte et une seule session : l'administrateur est un utilisateur dont le rôle est « admin » (vérifié par le serveur)
    var token = read(localStorage, TOKEN_KEY);

    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;

    var response;
    try {
      response = await fetch(API_URL + path, {
        method: options.method || 'GET',
        headers: headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
    } catch (e) {
      var offline = new Error(isLocal
          ? "Serveur local injoignable : lancez « npm run dev » dans le dossier server (adresse attendue : " + API_URL + "), et vérifiez que l'adresse de ce site figure dans CLIENT_ORIGINS du fichier .env."
          : 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.');
      offline.status = 0;
      throw offline;
    }

    var data = null;
    try { data = await response.json(); } catch (e) { /* réponse sans JSON */ }

    if (!response.ok) {
      // Session expirée : on la nettoie (sauf pour une connexion, où 401 = mauvais mot de passe)
      var suspended = response.status === 403 && data && data.code === 'ACCOUNT_SUSPENDED';
      if ((response.status === 401 || suspended) && token && !options.keepSession) clearSession();
      var error = new Error((data && data.message) || 'Une erreur est survenue. Réessayez.');
      error.status = response.status;
      error.code = (data && data.code) || '';
      throw error;
    }

    return data;
  }

  /* ---------- Clients ---------- */

  var API = {
    url: API_URL,

    isLoggedIn: function () { return !!read(localStorage, TOKEN_KEY); },

    getUser: function () {
      if (!read(localStorage, TOKEN_KEY)) return null;
      try { return JSON.parse(read(localStorage, USER_KEY)); } catch (e) { return null; }
    },

    register: async function (fields) {
      var data = await request('/auth/register', { method: 'POST', body: fields, keepSession: true });
      setSession(data);
      return data.user;
    },

    // Connexion : nom d'utilisateur + mot de passe (l'e-mail ne sert qu'à récupérer le mot de passe)
    login: async function (username, password) {
      var data = await request('/auth/login', { method: 'POST', body: { username: username, password: password }, keepSession: true });
      setSession(data);
      return data.user;
    },

    logout: function () { clearSession(); },

    // Resynchronise le profil avec le serveur (photo, nom...) ; déconnecte si la session a expiré
    refreshUser: async function () {
      var data = await request('/auth/me');
      write(localStorage, USER_KEY, JSON.stringify(data.user));
      return data.user;
    },

    // fields : { name, phone, photo } - l'e-mail n'est jamais envoyé (non modifiable)
    updateProfile: async function (fields) {
      var data = await request('/auth/me', { method: 'PATCH', body: fields });
      write(localStorage, USER_KEY, JSON.stringify(data.user));
      return data.user;
    },

    // Vérification de l'e-mail : code à 6 chiffres reçu par e-mail
    verifyEmail: async function (code) {
      var data = await request('/auth/verify-email', { method: 'POST', body: { code: code } });
      write(localStorage, USER_KEY, JSON.stringify(data.user));
      return data.user;
    },

    // Messages de l'administrateur (avertissements, informations)
    notices: async function () {
      var data = await request('/notices');
      return data.notices;
    },

    markNoticeRead: function (id) {
      return request('/notices/' + encodeURIComponent(id) + '/read', { method: 'POST' });
    },

    resendVerification: function () {
      return request('/auth/resend-verification', { method: 'POST' });
    },

    // human : { humanToken, humanAnswer } fourni par js/human.js
    forgotPassword: function (email, human) {
      var body = { email: email };
      if (human) { body.humanToken = human.humanToken; body.humanAnswer = human.humanAnswer; }
      return request('/auth/forgot-password', { method: 'POST', body: body, keepSession: true });
    },

    // Vérification « je ne suis pas un robot »
    humanChallenge: function () {
      return request('/human/challenge', { keepSession: true });
    },

    verifyHuman: function (human) {
      return request('/human/verify', { method: 'POST', body: human, keepSession: true });
    },

    resetPassword: function (token, password) {
      return request('/auth/reset-password', { method: 'POST', body: { token: token, password: password }, keepSession: true });
    },

    // Catalogue officiel (prix du serveur)
    // params facultatifs : { category: 'visage', featured: true }
    products: async function (params) {
      var query = [];
      if (params && params.category && params.category !== 'all') query.push('category=' + encodeURIComponent(params.category));
      if (params && params.featured) query.push('featured=1');
      var data = await request('/products' + (query.length ? '?' + query.join('&') : ''), { keepSession: true });
      return data.products;
    },

    // Adresse complète d'une image de produit : chemin du site (images/...) ou image envoyée depuis l'admin (/api/...)
    imageUrl: function (src) {
      if (typeof src !== 'string' || !src) return '';
      if (src.indexOf('/api/') === 0) return API_URL.replace(/\/api$/, '') + src;
      if (/^images\//.test(src)) return src;
      if (src.indexOf(API_URL.replace(/\/api$/, '') + '/api/') === 0) return src;
      return '';
    },

    createOrder: async function (order) {
      var data = await request('/orders', { method: 'POST', body: order });
      return data.order;
    },

    myOrders: async function () {
      var data = await request('/orders/mine');
      return data.orders;
    },

    admin: {
      // Administrateur = utilisateur connecté dont le rôle est « admin » (le serveur revérifie à chaque requête)
      isLoggedIn: function () {
        var user = API.getUser();
        return !!user && user.role === 'admin';
      },

      logout: function () { clearSession(); },

      orders: async function () {
        var data = await request('/admin/orders');
        return data.orders;
      },

      setStatus: async function (id, status) {
        var data = await request('/admin/orders/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: { status: status } });
        return data.order;
      },

      remove: function (id) {
        return request('/admin/orders/' + encodeURIComponent(id), { method: 'DELETE' });
      },

      // Message à un client à partir d'une commande : { kind: 'warning' | 'info', message, sendEmail }
      sendNotice: function (orderId, fields) {
        return request('/admin/orders/' + encodeURIComponent(orderId) + '/notice', { method: 'POST', body: fields });
      },

      /* --- Produits --- */
      products: async function () {
        var data = await request('/admin/products');
        return data.products;
      },

      createProduct: async function (fields) {
        var data = await request('/admin/products', { method: 'POST', body: fields });
        return data.product;
      },

      updateProduct: async function (id, fields) {
        var data = await request('/admin/products/' + encodeURIComponent(id), { method: 'PATCH', body: fields });
        return data.product;
      },

      deleteProduct: function (id) {
        return request('/admin/products/' + encodeURIComponent(id), { method: 'DELETE' });
      },

      /* --- Utilisateurs --- */
      users: async function () {
        var data = await request('/admin/users');
        return data.users;
      },

      // fields : { status: 'active' | 'suspended' } ou { emailVerified: true }
      updateUser: async function (id, fields) {
        var data = await request('/admin/users/' + encodeURIComponent(id), { method: 'PATCH', body: fields });
        return data.user;
      },

      deleteUser: function (id) {
        return request('/admin/users/' + encodeURIComponent(id), { method: 'DELETE' });
      },
    },
  };

  window.API = API;
})();
