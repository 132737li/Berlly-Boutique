/* =========================================
   BERLLY BOUTIQUE - ADMIN : UTILISATEURS
========================================= */

let allUsers = [];

const $ = (id) => document.getElementById(id);

function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function formatDate(value, withTime) {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return withTime
        ? date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })
        : date.toLocaleDateString("fr-FR");
}

function showMessage(text, ok) {
    const box = $("users-message");
    box.textContent = text || "";
    box.className = "form-message " + (text ? (ok ? "ok" : "error") : "");
}

function handleError(err) {
    if (err.status === 401 || err.status === 403) {
        window.location.href = "index.html";
        return;
    }
    showMessage(err.message, false);
}

function updateCounters() {
    $("count-total").textContent = allUsers.length;
    $("count-active").textContent = allUsers.filter((u) => u.status === "active").length;
    $("count-suspended").textContent = allUsers.filter((u) => u.status === "suspended").length;
    $("count-unverified").textContent = allUsers.filter((u) => !u.emailVerified).length;
}

function visibleUsers() {
    const search = $("user-search").value.trim().toLowerCase();
    const filter = $("user-filter").value;

    return allUsers.filter((u) => {
        if (filter === "active" && u.status !== "active") return false;
        if (filter === "suspended" && u.status !== "suspended") return false;
        if (filter === "unverified" && u.emailVerified) return false;
        if (!search) return true;
        return [u.name, u.username, u.email, u.phone].some((value) => String(value || "").toLowerCase().includes(search));
    });
}

async function changeUser(user, fields, success) {
    try {
        await API.admin.updateUser(user.id, fields);
        showMessage(success, true);
        await loadUsers(false);
    } catch (err) {
        handleError(err);
    }
}

function renderTable() {
    const rows = visibleUsers();
    const body = $("users-table");
    body.textContent = "";

    if (rows.length === 0) {
        const tr = make("tr");
        const td = make("td", "", "Aucun utilisateur.");
        td.colSpan = 8;
        tr.appendChild(td);
        body.appendChild(tr);
        return;
    }

    rows.forEach((user) => {
        const tr = make("tr");

        const who = make("td");
        who.style.whiteSpace = "normal";
        who.appendChild(make("strong", "", user.name || "(sans nom)"));
        who.appendChild(document.createElement("br"));
        who.appendChild(make("small", "", "@" + user.username));
        if (user.role === "admin") who.appendChild(make("span", "status status-confirmed", "Admin"));
        if (user.warningsCount) who.appendChild(make("span", "status status-pending", "⚠ " + user.warningsCount + (user.warningsCount > 1 ? " avertissements" : " avertissement")));

        const mail = make("td");
        mail.style.whiteSpace = "normal";
        mail.appendChild(make("span", "", user.email));
        mail.appendChild(document.createElement("br"));
        mail.appendChild(make("small", "", user.emailVerified ? "✓ vérifié" : "⚠ non vérifié"));

        const statusCell = make("td");
        statusCell.appendChild(make("span", "status " + (user.status === "active" ? "status-delivered" : "status-cancelled"),
            user.status === "active" ? "Actif" : "Suspendu"));

        const actions = make("td", "row-actions");
        if (user.role !== "admin") {
            const toggle = make("button", "action-button", user.status === "active" ? "Suspendre" : "Réactiver");
            toggle.addEventListener("click", () => {
                const suspend = user.status === "active";
                if (suspend && !confirm("Suspendre " + (user.name || user.username) + " ? Il ne pourra plus se connecter ni commander.")) return;
                changeUser(user, { status: suspend ? "suspended" : "active" }, suspend ? "Compte suspendu." : "Compte réactivé.");
            });
            actions.appendChild(toggle);

            if (!user.emailVerified) {
                const verify = make("button", "action-button view-button", "Valider l'e-mail");
                verify.addEventListener("click", () => changeUser(user, { emailVerified: true }, "E-mail marqué comme vérifié."));
                actions.appendChild(verify);
            }

            const del = make("button", "action-button delete-button", "Supprimer");
            del.addEventListener("click", async () => {
                if (!confirm("Supprimer définitivement le compte de " + (user.name || user.username) + " ?\n(Ses commandes restent dans l'historique.)")) return;
                try {
                    await API.admin.deleteUser(user.id);
                    showMessage("Compte supprimé.", true);
                    await loadUsers(false);
                } catch (err) { handleError(err); }
            });
            actions.appendChild(del);
        } else {
            actions.appendChild(make("small", "", "Compte protégé"));
        }

        tr.append(who, mail, make("td", "", user.phone || "-"), make("td", "", formatDate(user.createdAt)),
            make("td", "", formatDate(user.lastLoginAt, true)), make("td", "", String(user.ordersCount)), statusCell, actions);
        body.appendChild(tr);
    });
}

async function loadUsers(clearMessage) {
    if (clearMessage !== false) showMessage("");
    try {
        allUsers = await API.admin.users();
        updateCounters();
        renderTable();
    } catch (err) {
        handleError(err);
        $("users-table").textContent = "";
    }
}

document.addEventListener("DOMContentLoaded", () => {
    if (!API.admin.isLoggedIn()) return; // admin.js redirige déjà vers l'entrée de l'espace admin

    $("user-search").addEventListener("input", renderTable);
    $("user-filter").addEventListener("change", renderTable);
    loadUsers();
});
