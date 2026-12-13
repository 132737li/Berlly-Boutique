/* =====================================================
   Berlly Boutique - Vérification « je ne suis pas un robot »
   Place une petite question de calcul dans chaque bloc <div data-human>.
   Les formulaires envoient ensuite { humanToken, humanAnswer } au serveur, qui vérifie.
   Utilisation : Human.read(form) -> { humanToken, humanAnswer } ou null ; Human.refresh(form) pour une nouvelle question.
   Nécessite js/api.js.
   ===================================================== */
(function () {
  'use strict';

  var counter = 0;

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function load(box) {
    var state = box._human;
    state.token = '';
    state.input.value = '';
    state.input.disabled = true;
    state.question.textContent = 'Chargement de la question…';

    return API.humanChallenge().then(function (challenge) {
      state.token = challenge.token;
      state.question.textContent = challenge.question;
      state.input.disabled = false;
    }).catch(function () {
      state.question.textContent = 'Question indisponible : touchez ↻ pour réessayer.';
    });
  }

  function build(box) {
    var id = 'human-answer-' + (++counter);

    var label = make('label', 'human-label', 'Vérification de sécurité');
    label.setAttribute('for', id);

    var help = make('p', 'human-help', 'Prouvez que vous n\'êtes pas un robot : répondez à cette question.');

    var question = make('span', 'human-question');
    question.setAttribute('aria-live', 'polite');

    var input = make('input', 'human-input');
    input.id = id;
    input.type = 'text';
    input.inputMode = 'numeric';
    input.maxLength = 3;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Votre réponse');

    var refresh = make('button', 'human-refresh', '↻');
    refresh.type = 'button';
    refresh.title = 'Nouvelle question';
    refresh.setAttribute('aria-label', 'Nouvelle question');
    refresh.addEventListener('click', function () { load(box); });

    var row = make('div', 'human-row');
    row.appendChild(question);
    row.appendChild(input);
    row.appendChild(refresh);

    box.textContent = '';
    box.appendChild(label);
    box.appendChild(help);
    box.appendChild(row);

    box._human = { question: question, input: input, token: '' };
    load(box);
  }

  window.Human = {
    // Réponse saisie, prête à être envoyée ; null si la case est vide ou la question pas chargée
    read: function (form) {
      var box = form.querySelector('[data-human]');
      var state = box && box._human;
      var answer = state ? state.input.value.trim() : '';
      if (!state || !state.token || !/^\d{1,3}$/.test(answer)) return null;
      return { humanToken: state.token, humanAnswer: answer };
    },

    // Nouvelle question (à appeler après chaque envoi : un jeton ne sert qu'une fois)
    refresh: function (form) {
      var box = form.querySelector('[data-human]');
      if (box && box._human) load(box);
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (!window.API) return;
    document.querySelectorAll('[data-human]').forEach(build);
  });
})();
