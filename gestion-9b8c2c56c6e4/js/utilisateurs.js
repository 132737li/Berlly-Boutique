/* =========================================
   BERLLY BOUTIQUE - ADMIN : UTILISATEURS
   Liste, statuts, promotion (propriétaire), réinitialisation 2FA, demandes de suppression de compte
========================================= */

let allUsers = [];
let isOwnerViewer = false;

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
    if (err.code === "TWOFA_REQUIRED") { API.logout(); window.location.href = "../connexion.html"; return; }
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
        if (filter === "admin" && u.role !== "admin") return false;
        if (!search) return true;
        return [u.name, u.username, u.email, u.phone].some((value) => String(value || "").toLowerCase().includes(search));
    });
}

async function changeUser(user, fields, success) {
    try {
        await API.admin.updateUser(user.id, fields);
        showMessage(success, true);
        await loadAll(false);
    } catch (err) {
        handleError(err);
    }
}

function button(label, className, onClick) {
    const node = make("button", "action-button " + className, label);
    node.addEventListener("click", onClick);
    return node;
}

function actionsFor(user) {
    const actions = make("td", "row-actions");
    const name = user.name || user.username;

    if (user.owner) {
        actions.appendChild(make("small", "", "Propriétaire (protégé)"));
        return actions;
    }
    if (user.role === "admin" && !isOwnerViewer) {
        actions.appendChild(make("small", "", "Réservé au propriétaire"));
        return actions;
    }

    actions.appendChild(button(user.status === "active" ? "Suspendre" : "Réactiver", "", () => {
        const suspend = user.status === "active";
        if (suspend && !confirm("Suspendre " + name + " ? Il ne pourra plus se connecter ni commander.")) return;
        changeUser(user, { status: suspend ? "suspended" : "active" }, suspend ? "Compte suspendu." : "Compte réactivé.");
    }));

    if (!user.emailVerified) {
        actions.appendChild(button("Valider l'e-mail", "view-button",
            () => changeUser(user, { emailVerified: true }, "E-mail marqué comme vérifié.")));
    }

    if (user.twoFactorEnabled) {
        actions.appendChild(button("Réinitialiser la 2FA", "",
            () => {
                if (!confirm("Réinitialiser la double authentification de " + name + " ? (à faire s'il a perdu son téléphone)")) return;
                changeUser(user, { resetTwoFactor: true }, "Double authentification réinitialisée.");
            }));
    }

    // Promouvoir / rétrograder : seulement le propriétaire
    if (isOwnerViewer && user.role !== "admin" && user.emailVerified && user.status === "active") {
        actions.appendChild(button("Promouvoir admin", "promote-button", () => {
            if (!confirm("Promouvoir " + name + " administrateur ?\n\nIl aura accès à tout l'espace admin (commandes, produits, utilisateurs). La double authentification lui sera imposée à sa prochaine connexion.")) return;
            changeUser(user, { role: "admin" }, name + " est maintenant administrateur.");
        }));
    }
    if (isOwnerViewer && user.role === "admin") {
        actions.appendChild(button("Rétrograder", "promote-button", () => {
            if (!confirm("Retirer les droits d'administrateur à " + name + " ?")) return;
            changeUser(user, { role: "user" }, name + " n'est plus administrateur.");
        }));
    }

    actions.appendChild(button("Supprimer", "delete-button", async () => {
        if (!confirm("Supprimer définitivement le compte de " + name + " ?\n(Ses commandes restent dans l'historique.)")) return;
        try {
            await API.admin.deleteUser(user.id);
            showMessage("Compte supprimé.", true);
            await loadAll(false);
        } catch (err) { handleError(err); }
    }));
    return actions;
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
        if (user.role === "admin") who.appendChild(make("span", "status status-confirmed", user.owner ? "Propriétaire" : "Admin"));
        if (user.warningsCount) who.appendChild(make("span", "status status-pending", "⚠ " + user.warningsCount + (user.warningsCount > 1 ? " avertissements" : " avertissement")));
        if (user.deletionRequested) who.appendChild(make("span", "status status-cancelled", "Suppression demandée"));

        const mail = make("td");
        mail.style.whiteSpace = "normal";
        mail.appendChild(make("span", "", user.email));
        mail.appendChild(document.createElement("br"));
        mail.appendChild(make("small", "", (user.emailVerified ? "✓ e-mail vérifié" : "⚠ e-mail non vérifié") + " · " + (user.twoFactorEnabled ? "🔐 2FA" : "sans 2FA")));

        const statusCell = make("td");
        statusCell.appendChild(make("span", "status " + (user.status === "active" ? "status-delivered" : "status-cancelled"),
            user.status === "active" ? "Actif" : "Suspendu"));

        tr.append(who, mail, make("td", "", user.phone || "-"), make("td", "", formatDate(user.createdAt)),
            make("td", "", formatDate(user.lastLoginAt, true)), make("td", "", String(user.ordersCount)), statusCell, actionsFor(user));
        body.appendChild(tr);
    });
}

/* ---------- Demandes de suppression de compte ---------- */
function renderDeletions(requests) {
    const pending = requests.filter((r) => r.status === "pending");
    const section = $("deletion-section");
    section.hidden = pending.length === 0;
    $("deletion-count").textContent = pending.length;

    const body = $("deletion-table");
    body.textContent = "";

    pending.forEach((request) => {
        const tr = make("tr");

        const who = make("td");
        who.style.whiteSpace = "normal";
        who.appendChild(make("strong", "", request.name || "(sans nom)"));
        who.appendChild(document.createElement("br"));
        who.appendChild(make("small", "", "@" + request.username + " · " + request.email));

        const reason = make("td", "", request.reason);
        reason.style.whiteSpace = "normal";

        const actions = make("td", "row-actions");
        actions.appendChild(button("Accepter la suppression", "delete-button", async () => {
            if (!confirm("Supprimer définitivement le compte de " + (request.name || request.username) + " ?\nSes commandes restent dans l'historique. Il sera prévenu par e-mail.")) return;
            try {
                await API.admin.decideDeletion(request.id, "approve");
                showMessage("Compte supprimé, le client a été prévenu par e-mail.", true);
                await loadAll(false);
            } catch (err) { handleError(err); }
        }));
        actions.appendChild(button("Refuser", "", async () => {
            const note = prompt("Motif du refus (visible par le client, facultatif) :", "");
            if (note === null) return;
            try {
                await API.admin.decideDeletion(request.id, "reject", note);
                showMessage("Demande refusée, le client a été prévenu.", true);
                await loadAll(false);
            } catch (err) { handleError(err); }
        }));

        tr.append(who, reason, make("td", "", formatDate(request.createdAt)), actions);
        body.appendChild(tr);
    });
}

async function loadAll(clearMessage) {
    if (clearMessage !== false) showMessage("");
    try {
        const [users, requests] = await Promise.all([API.admin.users(), API.admin.deletionRequests()]);
        allUsers = users;
        updateCounters();
        renderTable();
        renderDeletions(requests);
    } catch (err) {
        handleError(err);
        $("users-table").textContent = "";
    }
}

document.addEventListener("DOMContentLoaded", () => {
    if (!API.admin.isLoggedIn()) return; // admin.js redirige déjà vers l'entrée de l'espace admin

    const me = API.getUser();
    isOwnerViewer = !!(me && me.owner);

    $("user-search").addEventListener("input", renderTable);
    $("user-filter").addEventListener("change", renderTable);
    loadAll();
});
