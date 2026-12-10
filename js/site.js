/* =====================================================
   Berlly Boutique - Réglages communs à toutes les pages
   1. Force le HTTPS (sauf en local)
   2. Bouton flottant « Commander sur WhatsApp » (appel à l'action)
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
})();
