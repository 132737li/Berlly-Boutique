/* =========================================
   BERLLY BOUTIQUE - ADMIN : AVIS DES CLIENTS (modération)
========================================= */

const $ = (id) => document.getElementById(id);

function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function showMessage(text, ok) {
    const box = $("reviews-message");
    box.textContent = text || "";
    box.className = "form-message " + (text ? (ok ? "ok" : "error") : "");
}

function handleError(err) {
    if (err.code === "TWOFA_REQUIRED") { API.logout(); window.location.href = "../connexion.html"; return; }
    if (err.status === 401 || err.status === 403) {
        window.location.href = "index.html";
        return;
    }
    showMessage(err.message, false);
}

function render(reviews) {
    const published = reviews.filter((r) => r.status === "published");
    const average = published.length ? published.reduce((sum, r) => sum + r.rating, 0) / published.length : 0;

    $("reviews-average").textContent = published.length ? average.toFixed(1).replace(".", ",") + " / 5" : "-";
    $("reviews-published").textContent = published.length;
    $("reviews-hidden").textContent = reviews.length - published.length;

    const body = $("reviews-table");
    body.textContent = "";

    if (reviews.length === 0) {
        const tr = make("tr");
        const td = make("td", "", "Aucun avis pour le moment : ils arrivent après les livraisons.");
        td.colSpan = 7;
        tr.appendChild(td);
        body.appendChild(tr);
        return;
    }

    reviews.forEach((review) => {
        const tr = make("tr");

        const comment = make("td", "", review.comment || "(sans commentaire)");
        comment.style.whiteSpace = "normal";

        const stars = make("td", "", "★".repeat(review.rating) + "☆".repeat(5 - review.rating));
        stars.style.color = "#f5a623";
        stars.style.letterSpacing = "2px";

        const status = make("td");
        status.appendChild(make("span", "status " + (review.status === "published" ? "status-delivered" : "status-cancelled"),
            review.status === "published" ? "Publié" : "Masqué"));

        const actions = make("td", "row-actions");
        const toggle = make("button", "action-button", review.status === "published" ? "Masquer" : "Publier");
        toggle.addEventListener("click", async () => {
            try {
                await API.admin.setReviewStatus(review.id, review.status === "published" ? "hidden" : "published");
                await load();
            } catch (err) { handleError(err); }
        });
        const del = make("button", "action-button delete-button", "Supprimer");
        del.addEventListener("click", async () => {
            if (!confirm("Supprimer définitivement cet avis ?")) return;
            try {
                await API.admin.deleteReview(review.id);
                showMessage("Avis supprimé.", true);
                await load();
            } catch (err) { handleError(err); }
        });
        actions.append(toggle, del);

        tr.append(make("td", "", new Date(review.createdAt).toLocaleDateString("fr-FR")), make("td", "", review.name),
            make("td", "", review.orderId), stars, comment, status, actions);
        body.appendChild(tr);
    });
}

async function load() {
    try {
        render(await API.admin.reviews());
    } catch (err) {
        handleError(err);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    if (!API.admin.isLoggedIn()) return;
    load();
});
