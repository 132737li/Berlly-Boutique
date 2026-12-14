/* =========================================
   BERLLY BOUTIQUE
   ADMINISTRATION
========================================= */

let ordersData = [];


/* =========================================
   RÉCUPÉRER LES COMMANDES
========================================= */

function getOrders() {
    return ordersData;
}


/* =========================================
   SAUVEGARDER LES COMMANDES
========================================= */

async function refreshOrders() {

    try {
        ordersData = await API.admin.orders();
    } catch (err) {
        if (err.code === "TWOFA_REQUIRED") { API.logout(); window.location.href = "../connexion.html"; return; }
        if (err.status === 401 || err.status === 403) {
            window.location.href = "index.html";
            return false;
        }
        alert(err.message);
        return false;
    }

    return true;
}


/* =========================================
   FORMAT PRIX
========================================= */

function formatMoney(amount) {

    return Math.round(Number(amount) || 0)
        .toLocaleString("fr-FR") + " FBu";

}


/* =========================================
   FORMAT DATE
========================================= */

function formatDate(date) {

    if (!date) return "-";

    return new Date(date).toLocaleString("fr-FR");

}


/* =========================================
   PROTECTION ADMIN
========================================= */

function checkAdminAccess() {

    const currentPage =
        window.location.pathname.split("/").pop();

    if (currentPage === "index.html" || currentPage === "") {
        return;
    }

    if (!API.admin.isLoggedIn()) {

        window.location.href = "index.html";

    }

}


/* =========================================
   CONNEXION
========================================= */

function setupLogin() {

    const box = document.getElementById("admin-entry");

    if (!box) return;

    // Administrateur déjà connecté : direction le tableau de bord
    if (API.admin.isLoggedIn()) {
        window.location.href = "dashboard.html";
        return;
    }

    const message = document.getElementById("entry-message");
    const link = document.getElementById("entry-link");

    if (API.isLoggedIn()) {
        message.textContent = "Le compte actuellement connecté n'a pas accès à l'espace administrateur.";
        link.textContent = "Se connecter avec un autre compte";
        link.addEventListener("click", (event) => {
            event.preventDefault();
            API.logout();
            window.location.href = "../connexion.html";
        });
    } else {
        message.textContent = "Connectez-vous avec votre compte administrateur pour continuer.";
        link.textContent = "Se connecter";
    }

}


/* =========================================
   DÉCONNEXION
========================================= */

function setupLogout() {

    const button =
        document.getElementById("logout-button");

    if (!button) return;


    button.addEventListener("click", function() {

        API.admin.logout();

        window.location.href = "index.html";

    });

}


/* =========================================
   DASHBOARD
========================================= */

async function loadDashboard() {

    const totalElement =
        document.getElementById("total-orders");

    if (!totalElement) return;


    if (!(await refreshOrders())) return;

    const orders = getOrders();


    const pending =
        orders.filter(
            order => order.status === "En attente"
        ).length;


    const confirmed =
        orders.filter(
            order => order.status === "Confirmée"
        ).length;


    const totalSales =
        orders.reduce(
            (total, order) =>
                total + Number(order.total || 0),
            0
        );


    totalElement.textContent =
        orders.length;


    document.getElementById(
        "pending-orders"
    ).textContent = pending;


    document.getElementById(
        "confirmed-orders"
    ).textContent = confirmed;


    document.getElementById(
        "total-sales"
    ).textContent =
        formatMoney(totalSales);


    loadRecentOrders(orders);

}


/* =========================================
   DERNIÈRES COMMANDES
========================================= */

function loadRecentOrders(orders) {

    const container =
        document.getElementById("recent-orders");

    if (!container) return;


    const recent =
        [...orders]
        .sort(
            (a, b) =>
                new Date(b.date) -
                new Date(a.date)
        )
        .slice(0, 5);


    if (recent.length === 0) {

        container.innerHTML = `

            <tr>

                <td colspan="6"
                    style="text-align:center;padding:30px;">

                    Aucune commande enregistrée.

                </td>

            </tr>

        `;

        return;

    }


    container.innerHTML =
        recent.map(order => `

            <tr>

                <td>
                    ${escapeHTML(order.id)}
                </td>

                <td>
                    ${escapeHTML(order.name)}
                </td>

                <td>
                    ${escapeHTML(order.phone)}
                </td>

                <td>
                    ${formatMoney(order.total)}
                </td>

                <td>
                    ${formatDate(order.date)}
                </td>

                <td>
                    ${getStatusHTML(order.status)}
                </td>

            </tr>

        `).join("");

}


/* =========================================
   HISTORIQUE
========================================= */

async function loadOrdersTable() {

    const table =
        document.getElementById("orders-table");

    if (!table) return;


    if (!(await refreshOrders())) return;

    displayOrders();


    const search =
        document.getElementById("order-search");

    const filter =
        document.getElementById("status-filter");


    if (search) {

        search.addEventListener(
            "input",
            displayOrders
        );

    }


    if (filter) {

        filter.addEventListener(
            "change",
            displayOrders
        );

    }

}


/* =========================================
   AFFICHER LES COMMANDES
========================================= */

function displayOrders() {

    const table =
        document.getElementById("orders-table");

    if (!table) return;


    let orders = getOrders();


    const search =
        document.getElementById("order-search")
            ?.value
            .toLowerCase()
            .trim();


    const status =
        document.getElementById("status-filter")
            ?.value;


    /* RECHERCHE */

    if (search) {

        orders = orders.filter(order => {

            return (

                String(order.id)
                    .toLowerCase()
                    .includes(search)

                ||

                String(order.name)
                    .toLowerCase()
                    .includes(search)

                ||

                String(order.phone)
                    .toLowerCase()
                    .includes(search)

            );

        });

    }


    /* FILTRE STATUT */

    if (
        status &&
        status !== "all"
    ) {

        orders = orders.filter(
            order =>
                order.status === status
        );

    }


    /* PLUS RÉCENT EN PREMIER */

    orders.sort(
        (a, b) =>
            new Date(b.date) -
            new Date(a.date)
    );


    if (orders.length === 0) {

        table.innerHTML = `

            <tr>

                <td colspan="9"
                    style="text-align:center;padding:30px;">

                    Aucune commande trouvée.

                </td>

            </tr>

        `;

        return;

    }


    table.innerHTML =
        orders.map(order => `

            <tr>

                <td>
                    <strong>
                        ${escapeHTML(order.id)}
                    </strong>
                </td>


                <td>
                    ${escapeHTML(order.name)}
                </td>


                <td>
                    ${escapeHTML(order.phone)}
                </td>


                <td>
                    ${escapeHTML(order.address)}
                </td>


                <td>
                    <strong>
                        ${formatMoney(order.total)}
                    </strong>
                </td>


                <td>
                    ${escapeHTML(order.payment)}
                </td>


                <td>
                    ${formatDate(order.date)}
                </td>


                <td>

                    <select
                        onchange="changeOrderStatus('${order.id}', this.value)"
                    >

                        <option value="En attente"
                            ${order.status === "En attente" ? "selected" : ""}>
                            En attente
                        </option>

                        <option value="Confirmée"
                            ${order.status === "Confirmée" ? "selected" : ""}>
                            Confirmée
                        </option>

                        <option value="Expédiée"
                            ${order.status === "Expédiée" ? "selected" : ""}>
                            Expédiée
                        </option>

                        <option value="Livrée"
                            ${order.status === "Livrée" ? "selected" : ""}>
                            Livrée
                        </option>

                        <option value="Annulée"
                            ${order.status === "Annulée" ? "selected" : ""}>
                            Annulée
                        </option>

                    </select>

                </td>


                <td>

                    <button
                        class="action-button view-button"
                        onclick="viewOrder('${order.id}')"
                        title="Voir les détails"
                    >

                        <i class="fa-solid fa-eye"></i>

                    </button>


                    <button
                        class="action-button contact-button"
                        onclick="openNotice('${order.id}')"
                        title="Contacter ou avertir le client"
                        aria-label="Contacter ou avertir le client"
                    >

                        <i class="fa-solid fa-message"></i>

                    </button>


                    <button
                        class="action-button delete-button"
                        onclick="deleteOrder('${order.id}')"
                        title="Supprimer"
                    >

                        <i class="fa-solid fa-trash"></i>

                    </button>

                </td>

            </tr>

        `).join("");

}


/* =========================================
   MODIFIER LE STATUT
========================================= */

async function changeOrderStatus(id, newStatus) {

    try {
        await API.admin.setStatus(id, newStatus);
    } catch (err) {
        alert(err.message);
    }

    await refreshOrders();
    displayOrders();

}


/* =========================================
   VOIR UNE COMMANDE
========================================= */

function viewOrder(id) {

    const orders = getOrders();


    const order =
        orders.find(
            item => item.id === id
        );


    if (!order) return;


    const modal =
        document.getElementById("order-modal");


    const details =
        document.getElementById("order-details");


    if (!modal || !details) return;


    const products =
        Array.isArray(order.cart)
            ? order.cart
            : [];


    let productsHTML = "";


    if (products.length > 0) {

        productsHTML =
            products.map(product => `

                <div class="order-product">

                    <span>

                        ${escapeHTML(product.name)}

                        × ${Number(product.quantity) || 1}

                    </span>

                    <strong>

                        ${formatMoney(
                            Number(product.price || 0) *
                            Number(product.quantity || 1)
                        )}

                    </strong>

                </div>

            `).join("");

    }

    else {

        productsHTML =
            "<p>Aucun produit enregistré.</p>";

    }


    details.innerHTML = `

        <div class="order-detail-line">
            <strong>Numéro :</strong>
            ${escapeHTML(order.id)}
        </div>

        <div class="order-detail-line">
            <strong>Client :</strong>
            ${escapeHTML(order.name)}
        </div>

        <div class="order-detail-line">
            <strong>Téléphone :</strong>
            ${escapeHTML(order.phone)}
        </div>

        <div class="order-detail-line">
            <strong>Adresse :</strong>
            ${escapeHTML(order.address)}
        </div>

        <div class="order-detail-line">
            <strong>Paiement :</strong>
            ${escapeHTML(order.payment)}
        </div>

        <div class="order-detail-line">
            <strong>Référence :</strong>
            ${escapeHTML(
                order.transactionRef || "Aucune"
            )}
        </div>

        <div class="order-detail-line">
            <strong>Date :</strong>
            ${formatDate(order.date)}
        </div>

        <div class="order-detail-line">
            <strong>Statut :</strong>
            ${getStatusHTML(order.status)}
        </div>

        <div class="order-products">

            <h3>Produits commandés</h3>

            ${productsHTML}

        </div>

        <h3 style="margin-top:20px;">

            Total :
            ${formatMoney(order.total)}

        </h3>

    `;


    modal.classList.add("show");

}


/* =========================================
   SUPPRIMER
========================================= */

async function deleteOrder(id) {

    if (!confirm("Voulez-vous vraiment supprimer cette commande ?")) return;

    try {
        await API.admin.remove(id);
    } catch (err) {
        alert(err.message);
        return;
    }

    await refreshOrders();
    displayOrders();
    loadDashboard();

}


/* =========================================
   STATUT
========================================= */

function getStatusHTML(status) {

    let className =
        "status-pending";


    if (status === "Confirmée") {

        className =
            "status-confirmed";

    }

    else if (status === "Expédiée") {

        className =
            "status-shipped";

    }

    else if (status === "Livrée") {

        className =
            "status-delivered";

    }

    else if (status === "Annulée") {

        className =
            "status-cancelled";

    }


    return `

        <span class="status ${className}">

            ${escapeHTML(
                status || "En attente"
            )}

        </span>

    `;

}


/* =========================================
   PROTECTION CONTRE HTML
========================================= */

function escapeHTML(value) {

    return String(value ?? "")

        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}


/* =========================================
   MODAL
========================================= */

function setupModal() {

    const modal =
        document.getElementById("order-modal");


    const close =
        document.getElementById("close-modal");


    if (!modal || !close) return;


    close.addEventListener(
        "click",
        function() {

            modal.classList.remove("show");

        }
    );


    modal.addEventListener(
        "click",
        function(event) {

            if (event.target === modal) {

                modal.classList.remove("show");

            }

        }
    );

}


/* =========================================
   DÉMARRAGE
========================================= */

document.addEventListener(
    "DOMContentLoaded",
    function() {

        checkAdminAccess();

        setupLogin();

        setupLogout();

        loadDashboard();

        loadOrdersTable();

        setupModal();

    }
);