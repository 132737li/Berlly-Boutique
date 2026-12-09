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
})();
