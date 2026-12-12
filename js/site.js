/* =====================================================
   Berlly Boutique - Réglages communs à toutes les pages
   1. Force le HTTPS (sauf en local)
   2. Bouton flottant « Commander sur WhatsApp » (appel à l'action)
   3. Application installable (PWA) : service worker + bouton « Installer l'application »
   ===================================================== */
(function () {
  'use strict';

  var WHATSAPP_NUMBER = '25767529751';

  // 1. HTTPS : une page ouverte en http:// sur le vrai site repart en https://
  var host = location.hostname;
  var isLocal = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(host) || host === '' || /\.local$/.test(host);
  if (location.protocol === 'http:' && !isLocal) {
    location.replace('https://' + location.host + location.pathname + location.search + location.hash);
    return;
  }

  // 2. Bouton WhatsApp (absent des pages de connexion/inscription/profil pour ne pas les encombrer)
  document.addEventListener('DOMContentLoaded', function () {
    if (document.querySelector('.auth-container') || document.body.classList.contains('orders-page')) return;

    var text = encodeURIComponent('Bonjour Berlly Boutique, je souhaite des informations sur vos produits.');
    var link = document.createElement('a');
    link.className = 'whatsapp-cta';
    link.href = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + text;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'Commander ou poser une question sur WhatsApp');
    link.innerHTML = '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i><span>Commander sur WhatsApp</span>';
    document.body.appendChild(link);
  });

  // 3. PWA : le service worker rend le site installable et utilisable (en partie) hors connexion
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || isLocal)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) {
        console.warn('Service worker non enregistré :', err.message);
      });
    });
  }

  // Bouton « Installer l'application » (Chrome / Edge / Android) : placé dans le pied de page.
  // Sur iPhone : Partager > Sur l'écran d'accueil.
  var installEvent = null;

  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    installEvent = event;

    document.addEventListener('DOMContentLoaded', addInstallButton);
    if (document.readyState !== 'loading') addInstallButton();
  });

  function addInstallButton() {
    var links = document.querySelector('.legal-links');
    if (!installEvent || !links || links.querySelector('[data-install]')) return;

    var button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-install', '');
    button.textContent = 'Installer l\'application';
    button.addEventListener('click', function () {
      if (!installEvent) return;
      installEvent.prompt();
      installEvent.userChoice.finally(function () {
        installEvent = null;
        button.remove();
      });
    });
    links.appendChild(button);
  }

  window.addEventListener('appinstalled', function () {
    installEvent = null;
    var button = document.querySelector('[data-install]');
    if (button) button.remove();
  });
})();
