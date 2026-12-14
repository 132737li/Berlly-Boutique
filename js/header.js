/* =====================================================
   Berlly Boutique - Header : visiteur / utilisateur connecté
   - Visiteur : liens Inscription + Connexion visibles
   - Connecté : bouton Profil (photo + prénom) avec menu
                (Modifier le profil, Mes commandes, Se déconnecter)
   Lit le même utilisateur que auth.js (berlly_current_user).
   ===================================================== */

(function () {
  'use strict';

  var CURRENT_USER_KEY = 'berlly_current_user';
  var TOKEN_KEY = 'berlly_token';

  var DEFAULT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    '<rect width="64" height="64" fill="#f3d3de"/>' +
    '<circle cx="32" cy="24" r="12" fill="#c2185b"/>' +
    '<path d="M8 64c0-14 11-24 24-24s24 10 24 24z" fill="#c2185b"/></svg>'
  );

  // Connecté = jeton de session présent (délivré par le serveur) + profil en cache
  function getCurrentUser() {
    try {
      if (!localStorage.getItem(TOKEN_KEY)) return null;
      var raw = localStorage.getItem(CURRENT_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function displayName(user) {
    if (user.name && user.name.trim()) return user.name.trim();
    return (user.email || 'Profil').split('@')[0];
  }

  function closeDropdown() {
    var btn = document.getElementById('user-btn');
    var dropdown = document.getElementById('user-dropdown');
    if (!btn || !dropdown) return;
    dropdown.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }


  // Bouton « Espace Admin » : visible uniquement pour le compte administrateur.
  // L'adresse vient du serveur (elle n'est écrite dans aucun fichier public) ; on refuse tout ce qui ressemble à une URL externe.
  function renderAdminButton(user) {
    var headerAuth = document.getElementById('header-auth');
    var old = document.getElementById('admin-btn');
    if (old) old.remove();
    if (!headerAuth || !user || user.role !== 'admin') return;

    var path = String(user.adminPath || '');
    if (!/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(path) || path.indexOf('..') !== -1) return;

    var link = document.createElement('a');
    link.id = 'admin-btn';
    link.className = 'admin-btn';
    link.href = path;
    link.setAttribute('aria-label', 'Espace Admin');
    link.innerHTML = '<i class="fa-solid fa-chart-line" aria-hidden="true"></i><span class="admin-btn-label">Espace Admin</span>';
    headerAuth.insertBefore(link, headerAuth.firstChild);
  }

  // Rappel discret tant que l'e-mail n'est pas vérifié (la commande est impossible sans)
  function renderVerifyBanner(user) {
    var old = document.getElementById('verify-banner');
    var onVerifyPage = /verification\.html$/.test(location.pathname);
    if (!user || user.emailVerified !== false || onVerifyPage) {
      if (old) old.remove();
      return;
    }
    if (old) return;

    var header = document.querySelector('header');
    if (!header) return;
    var banner = document.createElement('div');
    banner.id = 'verify-banner';
    banner.className = 'verify-banner';
    banner.innerHTML = 'Confirmez votre adresse e-mail pour pouvoir commander. <a href="verification.html">Saisir mon code</a>';
    header.insertAdjacentElement('afterend', banner);
  }


  // Messages de l'administrateur (avertissements...) : affichés en haut de la page jusqu'à « J'ai compris »
  var noticeFor = null;
  function renderNotices(user) {
    var old = document.getElementById('notice-banners');
    if (!user) {
      if (old) old.remove();
      noticeFor = null;
      return;
    }
    if (noticeFor === user.id || !window.API) return;
    noticeFor = user.id;

    API.notices().then(function (list) {
      var unread = list.filter(function (n) { return !n.read; }).slice(0, 3);
      var box = document.getElementById('notice-banners');
      if (box) box.remove();
      var header = document.querySelector('header');
      if (!unread.length || !header) return;

      box = document.createElement('div');
      box.id = 'notice-banners';
      unread.forEach(function (n) {
        var row = document.createElement('div');
        row.className = 'notice-banner notice-' + n.kind;
        row.setAttribute('role', 'alert');

        var text = document.createElement('p');
        var title = document.createElement('strong');
        title.textContent = (n.kind === 'warning' ? 'Avertissement de Berlly Boutique : ' : n.kind === 'review' ? '⭐ Votre avis nous intéresse : ' : 'Message de Berlly Boutique : ');
        text.appendChild(title);
        // textContent : le message n'est jamais interprété comme du HTML
        text.appendChild(document.createTextNode(n.message + (n.orderId ? ' (commande ' + n.orderId + ')' : '')));

        var button = document.createElement('button');
        button.type = 'button';

        row.appendChild(text);

        if (n.kind === 'review' && /^CMD-[A-Za-z0-9-]+$/.test(n.orderId)) {
          // Demande d'avis : bouton vers la page de notation ; « Plus tard » ne la marque pas comme lue
          var rate = document.createElement('a');
          rate.className = 'notice-link';
          rate.href = 'avis.html?order=' + encodeURIComponent(n.orderId);
          rate.textContent = 'Donner mon avis';
          row.appendChild(rate);

          button.textContent = 'Plus tard';
          button.addEventListener('click', function () {
            row.remove();
            if (!box.children.length) box.remove();
          });
        } else {
          button.textContent = 'J\'ai compris';
          button.addEventListener('click', function () {
            API.markNoticeRead(n.id).catch(function () { /* sera réaffiché à la prochaine visite */ });
            row.remove();
            if (!box.children.length) box.remove();
          });
        }

        row.appendChild(button);
        box.appendChild(row);
      });
      header.insertAdjacentElement('afterend', box);
    }).catch(function () { noticeFor = null; });
  }

  function render() {
    var guestLinks = document.getElementById('guest-links');
    var headerAuth = document.getElementById('header-auth');
    var userMenu = document.getElementById('user-menu');
    var user = getCurrentUser();

    if (guestLinks) guestLinks.hidden = !!user;
    if (headerAuth) headerAuth.hidden = !user;
    if (userMenu) userMenu.hidden = !user;

    renderAdminButton(user);
    renderVerifyBanner(user);
    renderNotices(user);

    if (!user) {
      closeDropdown();
      return;
    }

    var name = displayName(user);
    var label = document.getElementById('user-label');
    var avatar = document.getElementById('user-avatar');
    var fullname = document.getElementById('user-fullname');
    var email = document.getElementById('user-email');

    if (label) label.textContent = name.split(' ')[0];
    // Les pages affichent une icône par défaut : on la remplace par la photo du profil quand il y en a une
    var userBtn = document.getElementById('user-btn');
    if (!avatar && userBtn) {
      avatar = document.createElement('img');
      avatar.id = 'user-avatar';
      avatar.className = 'user-avatar';
      avatar.alt = '';
      userBtn.insertBefore(avatar, userBtn.firstChild);
    }
    var icon = userBtn ? userBtn.querySelector('i') : null;
    if (avatar) {
      if (user.photo) {
        avatar.src = user.photo;
        avatar.hidden = false;
        if (icon) icon.hidden = true;
      } else {
        avatar.hidden = true;
        if (icon) icon.hidden = false;
      }
    }
    if (fullname) fullname.textContent = name;
    if (email) email.textContent = user.email || '';
  }

  function logout() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(CURRENT_USER_KEY);
    } catch (e) {
      console.error('Erreur lors de la déconnexion', e);
    }
    window.location.href = 'connexion.html';
  }

  /* ---------- Menu hamburger (petits écrans ; masqué en CSS sur grand écran) ---------- */
  function setupBurger() {
    var header = document.querySelector('header');
    var nav = header && header.querySelector('nav');
    if (!header || !nav || header.querySelector('.menu-toggle')) return;

    if (!nav.id) nav.id = 'main-nav';

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'menu-toggle';
    toggle.setAttribute('aria-label', 'Ouvrir le menu');
    toggle.setAttribute('aria-controls', nav.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = '<span></span><span></span><span></span>';
    header.appendChild(toggle);

    function setOpen(open) {
      header.classList.toggle('menu-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    }

    toggle.addEventListener('click', function (event) {
      event.stopPropagation();
      setOpen(!header.classList.contains('menu-open'));
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('click', function (event) {
      if (!header.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') setOpen(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 992) setOpen(false);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    setupBurger();
    render();

    // Resynchronise photo/nom avec le serveur ; si la session a expiré, l'API la supprime et l'en-tête repasse en "visiteur"
    if (window.API && window.API.isLoggedIn()) {
      window.API.refreshUser().then(render).catch(function () { render(); });
    }

    var btn = document.getElementById('user-btn');
    var dropdown = document.getElementById('user-dropdown');
    var logoutBtn = document.getElementById('menu-logout');

    if (btn && dropdown) {
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        var willOpen = dropdown.hidden;
        dropdown.hidden = !willOpen;
        btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });

      document.addEventListener('click', function (event) {
        if (!dropdown.hidden && !dropdown.contains(event.target)) closeDropdown();
      });

      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closeDropdown();
      });
    }

    if (logoutBtn) logoutBtn.addEventListener('click', logout);
  });

  // Connexion / déconnexion / modification dans un autre onglet
  window.addEventListener('storage', function (event) {
    if (event.key === CURRENT_USER_KEY || event.key === TOKEN_KEY) render();
  });
})();
