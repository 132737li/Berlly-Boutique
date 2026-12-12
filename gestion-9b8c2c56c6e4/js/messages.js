/* =========================================
   BERLLY BOUTIQUE - ADMIN : CONTACTER UN CLIENT À PARTIR D'UNE COMMANDE
   (avertir quand les informations d'une commande sont fausses)
   Utilise getOrders() de admin.js et l'API (API.admin.sendNotice).
========================================= */
(function () {
    "use strict";

    const TEMPLATES = {
        warning1: {
            kind: "warning",
            text: (o) => "Bonjour " + o.name + ", votre commande " + o.id + " contient des informations qui semblent fausses ou impossibles à vérifier (adresse, nom ou téléphone). " +
                "Merci de passer vos commandes avec vos vraies informations de livraison. " +
                "Si cela se reproduit, votre compte sera bloqué ou supprimé. - Berlly Boutique"
        },
        warning2: {
            kind: "warning",
            text: (o) => "Bonjour " + o.name + ", ceci est un DERNIER AVERTISSEMENT concernant votre commande " + o.id + " : les informations fournies sont fausses. " +
                "Lors d'une prochaine commande avec de fausses informations, votre compte sera suspendu ou supprimé sans nouvel avis. - Berlly Boutique"
        },
        info: {
            kind: "info",
            text: (o) => "Bonjour " + o.name + ", nous avons besoin de précisions pour traiter votre commande " + o.id + " (adresse exacte et numéro de téléphone). " +
                "Merci de nous répondre sur WhatsApp au +257 67 52 97 51. - Berlly Boutique"
        }
    };

    let current = null;

    const $ = (id) => document.getElementById(id);

    function setStatus(text, ok) {
        const box = $("notice-status");
        box.textContent = text || "";
        box.className = "form-message " + (text ? (ok ? "ok" : "error") : "");
    }

    function fillTemplate() {
        const template = TEMPLATES[$("notice-template").value];
        $("notice-text").value = template.text(current);
    }

    function close() {
        $("notice-modal").classList.remove("show");
        current = null;
    }

    // Numéro pour wa.me : chiffres seulement, avec l'indicatif du Burundi (257) si le numéro n'en a pas
    function whatsappNumber(phone) {
        let digits = String(phone || "").replace(/\D/g, "");
        if (digits.startsWith("00")) digits = digits.slice(2);
        if (digits.length === 8) digits = "257" + digits;
        return digits.length >= 10 ? digits : "";
    }

    window.openNotice = function (orderId) {
        const order = getOrders().find((item) => item.id === orderId);
        if (!order || !$("notice-modal")) return;

        current = order;
        $("notice-summary").textContent =
            "Commande " + order.id + " - " + order.name + " - " + order.phone + " - " + order.address;
        $("notice-template").value = "warning1";
        $("notice-email").checked = true;
        $("notice-suspend").hidden = !order.userId;
        fillTemplate();
        setStatus("");
        $("notice-modal").classList.add("show");
    };

    async function send() {
        if (!current) return;
        const message = $("notice-text").value.trim();
        if (message.length < 10) return setStatus("Le message est trop court.", false);

        const button = $("notice-send");
        button.disabled = true;
        setStatus("Envoi...", true);
        try {
            const result = await API.admin.sendNotice(current.id, {
                kind: TEMPLATES[$("notice-template").value].kind,
                message: message,
                sendEmail: $("notice-email").checked
            });
            setStatus("Message envoyé. Le client le verra dès sa prochaine visite (avertissements envoyés à ce client : " + result.warningsCount + ").", true);
        } catch (err) {
            if (err.status === 401) { window.location.href = "index.html"; return; }
            setStatus(err.message, false);
        }
        button.disabled = false;
    }

    function openWhatsapp() {
        if (!current) return;
        const number = whatsappNumber(current.phone);
        if (!number) return setStatus("Numéro de téléphone inutilisable pour WhatsApp : " + current.phone, false);
        const text = encodeURIComponent($("notice-text").value.trim());
        window.open("https://wa.me/" + number + "?text=" + text, "_blank", "noopener");
    }

    async function suspend() {
        if (!current || !current.userId) return;
        if (!confirm("Suspendre le compte de " + current.name + " ? Il ne pourra plus se connecter ni commander.")) return;
        try {
            await API.admin.updateUser(current.userId, { status: "suspended" });
            setStatus("Compte suspendu. Vous pouvez le réactiver depuis la page Utilisateurs.", true);
        } catch (err) {
            setStatus(err.message, false);
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        const modal = $("notice-modal");
        if (!modal) return;

        $("close-notice").addEventListener("click", close);
        modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
        document.addEventListener("keydown", (event) => { if (event.key === "Escape" && modal.classList.contains("show")) close(); });
        $("notice-template").addEventListener("change", fillTemplate);
        $("notice-send").addEventListener("click", send);
        $("notice-whatsapp").addEventListener("click", openWhatsapp);
        $("notice-suspend").addEventListener("click", suspend);
    });
})();
