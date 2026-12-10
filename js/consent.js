/* =====================================================
   Berlly Boutique - Bandeau de consentement + mesure d'audience
   - Le panier, la connexion et ce choix sont indispensables : ils ne demandent pas de consentement.
   - L'outil de mesure d'audience ne se charge QUE si le visiteur clique sur « Accepter ».
   Pour activer la mesure d'audience, renseignez UNE des deux valeurs ci-dessous :
     GOATCOUNTER_CODE : le code de votre compte gratuit sur goatcounter.com (sans cookie)
     GA_MEASUREMENT_ID : l'identifiant Google Analytics 4 (ex : G-XXXXXXXXXX)
   ===================================================== */
(function () {
  'use strict';

  var GOATCOUNTER_CODE = 'berlly-boutique';
  var GA_MEASUREMENT_ID = '';

  var KEY = 'berlly_consent';

  function read() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function write(value) {
    try { localStorage.setItem(KEY, value); } catch (e) { /* stockage bloqué : le bandeau reviendra */ }
  }

  function loadScript(src, attrs) {
    var script = document.createElement('script');
    script.async = true;
    script.src = src;
    Object.keys(attrs || {}).forEach(function (name) { script.setAttribute(name, attrs[name]); });
    document.head.appendChild(script);
  }

  var analyticsLoaded = false;
  function loadAnalytics() {
    if (analyticsLoaded) return;
    analyticsLoaded = true;

    if (GOATCOUNTER_CODE) {
      loadScript('https://gc.zgo.at/count.js', {
        'data-goatcounter': 'https://' + GOATCOUNTER_CODE + '.goatcounter.com/count'
      });
    }

    if (GA_MEASUREMENT_ID) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', GA_MEASUREMENT_ID, { anonymize_ip: true });
      loadScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_MEASUREMENT_ID));
    }
  }

  function closeBanner() {
    var banner = document.getElementById('cookie-banner');
    if (banner) banner.remove();
    document.body.classList.remove('consent-open');
  }

  function choose(value) {
    write(value);
    closeBanner();
    if (value === 'granted') loadAnalytics();
  }

  function openBanner() {
    if (document.getElementById('cookie-banner')) return;

    var banner = document.createElement('div');
    banner.id = 'cookie-banner';
    banner.className = 'cookie-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-live', 'polite');
    banner.setAttribute('aria-label', 'Choix concernant les cookies');
    banner.innerHTML =
      '<p>Nous utilisons le stockage de votre navigateur pour votre connexion et votre panier (indispensable). ' +
      'Avec votre accord, nous mesurons aussi l\'audience du site pour l\'améliorer. ' +
      '<a href="confidentialite.html">En savoir plus</a></p>' +
      '<div class="cookie-actions">' +
      '<button type="button" class="cookie-refuse">Refuser</button>' +
      '<button type="button" class="cookie-accept">Accepter</button>' +
      '</div>';

    banner.querySelector('.cookie-accept').addEventListener('click', function () { choose('granted'); });
    banner.querySelector('.cookie-refuse').addEventListener('click', function () { choose('denied'); });

    document.body.appendChild(banner);
    document.body.classList.add('consent-open');
  }

  document.addEventListener('DOMContentLoaded', function () {
    var saved = read();
    if (saved === 'granted') loadAnalytics();
    if (saved !== 'granted' && saved !== 'denied') openBanner();

    // Lien « Gérer les cookies » du pied de page
    document.querySelectorAll('[data-open-cookies]').forEach(function (el) {
      el.addEventListener('click', function () {
        try { localStorage.removeItem(KEY); } catch (e) { /* ignoré */ }
        openBanner();
      });
    });
  });
})();
