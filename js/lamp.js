// ===== Lampe de connexion - Berlly Boutique =====
// L'affichage du formulaire est géré par le CSS (body[data-on="true"]).
// GSAP et Draggable ne servent qu'à animer la cordelette : sans eux, la lampe marche quand même.
(function () {
  "use strict";

  var body = document.body;
  var root = document.documentElement;
  var card = document.querySelector(".auth-card");

  var hasGsap = typeof gsap !== "undefined";
  var hasDraggable = typeof Draggable !== "undefined";

  var cordBead = document.querySelector(".cord-bead");
  var cordLine = document.querySelector(".cord-line");
  var hitArea = document.querySelector(".cord-hit");
  var shade = document.querySelector(".lamp-shade");

  var isOn = false;

  // Son du clic (silencieux si non supporté)
  var clickSound = null;
  try {
    clickSound = new Audio("https://assets.codepen.io/605876/click.mp3");
    clickSound.preload = "auto";
  } catch (e) {
    clickSound = null;
  }

  function setLamp(on) {
    isOn = on;
    body.dataset.on = on ? "true" : "false";
    root.style.setProperty("--on", on ? 1 : 0);
  }

  function toggleLamp() {
    setLamp(!isOn);

    if (clickSound) {
      try {
        clickSound.currentTime = 0;
        var p = clickSound.play();
        if (p && p.catch) p.catch(function () {});
      } catch (e) { /* ignore */ }
    }

    // Quand on allume : curseur dans le premier champ du formulaire
    if (isOn && card) {
      var first = card.querySelector("input, button, textarea, select");
      if (first) setTimeout(function () { first.focus(); }, 550);
    }
  }

  // Remet la corde en place (animation élastique si GSAP est là)
  function resetCord() {
    if (!hasGsap) return;
    if (cordBead) gsap.to(cordBead, { y: 0, duration: 0.6, ease: "elastic.out(1, 0.4)" });
    if (cordLine) gsap.to(cordLine, { attr: { y2: 180 }, duration: 0.6, ease: "elastic.out(1, 0.4)" });
  }

  function onKey(e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleLamp();
    }
  }

  try {
    // Cliquer sur l'abat-jour allume aussi la lampe (pratique sur téléphone)
    if (shade) shade.addEventListener("click", toggleLamp);

    if (hitArea) {
      hitArea.setAttribute("tabindex", "0");
      hitArea.setAttribute("role", "button");
      hitArea.setAttribute("aria-label", "Allumer ou éteindre la lampe");
      hitArea.addEventListener("keydown", onKey);

      if (hasGsap && hasDraggable) {
        gsap.registerPlugin(Draggable);
        Draggable.create(hitArea, {
          type: "y",
          bounds: { minY: 0, maxY: 60 },
          onDrag: function () {
            if (cordBead) gsap.set(cordBead, { y: this.y });
            if (cordLine) gsap.set(cordLine, { attr: { y2: 180 + this.y } });
          },
          onRelease: function () {
            if (this.y > 30) toggleLamp();
            gsap.set(hitArea, { y: 0 });
            resetCord();
          },
          onClick: function () {
            toggleLamp();
          }
        });
      } else {
        // Sans GSAP : un simple clic sur la cordelette suffit
        hitArea.addEventListener("click", toggleLamp);
      }
    }
  } catch (err) {
    // Filet de sécurité : ne jamais laisser le visiteur bloqué sans formulaire
    console.error("Lampe : erreur, formulaire affiché directement.", err);
    setLamp(true);
  }
})();