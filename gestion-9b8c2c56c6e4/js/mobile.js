/* =========================================
   ADMIN - Tableaux lisibles sur téléphone
   Recopie le titre de chaque colonne dans les cellules (data-label) :
   le CSS s'en sert pour afficher chaque ligne sous forme de carte.
========================================= */
(function () {
    "use strict";

    function addLabels(table) {
        const heads = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent.trim());

        table.querySelectorAll("tbody tr").forEach((row) => {
            Array.from(row.children).forEach((cell, index) => {
                if (cell.colSpan > 1 || !heads[index]) return;
                cell.setAttribute("data-label", heads[index]);
            });
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        document.querySelectorAll("table").forEach((table) => {
            addLabels(table);

            const body = table.querySelector("tbody");
            if (body) new MutationObserver(() => addLabels(table)).observe(body, { childList: true });
        });
    });

    /* ---------- Menu hamburger (petits écrans ; masqué en CSS sur grand écran) ---------- */
    function setupBurger() {
        const sidebar = document.querySelector(".sidebar");
        const nav = sidebar && sidebar.querySelector("nav");
        if (!sidebar || !nav || sidebar.querySelector(".menu-toggle")) return;

        nav.id = nav.id || "admin-nav";

        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "menu-toggle";
        toggle.setAttribute("aria-label", "Ouvrir le menu");
        toggle.setAttribute("aria-controls", nav.id);
        toggle.setAttribute("aria-expanded", "false");
        toggle.innerHTML = "<span></span><span></span><span></span>";
        sidebar.insertBefore(toggle, nav);

        function setOpen(open) {
            sidebar.classList.toggle("menu-open", open);
            toggle.setAttribute("aria-expanded", open ? "true" : "false");
            toggle.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
        }

        toggle.addEventListener("click", (event) => {
            event.stopPropagation();
            setOpen(!sidebar.classList.contains("menu-open"));
        });
        nav.addEventListener("click", (event) => {
            if (event.target.closest("a")) setOpen(false);
        });
        document.addEventListener("click", (event) => {
            if (!sidebar.contains(event.target)) setOpen(false);
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") setOpen(false);
        });
        window.addEventListener("resize", () => {
            if (window.innerWidth > 900) setOpen(false);
        });
    }

    document.addEventListener("DOMContentLoaded", setupBurger);
})();
