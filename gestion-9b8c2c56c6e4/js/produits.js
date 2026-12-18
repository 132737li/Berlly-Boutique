/* =========================================
   BERLLY BOUTIQUE - ADMIN : PRODUITS
========================================= */

const CATEGORY_LABELS = {
    visage: "Visage", cheveux: "Cheveux", corps: "Corps",
    parfums: "Parfums", maquillage: "Maquillage", autres: "Autres"
};

let allProducts = [];
let editingId = null;      // identifiant du produit en cours de modification
let newImage = null;       // image choisie (data URL WebP) à envoyer
let removeImage = false;   // true = retirer l'image existante

const $ = (id) => document.getElementById(id);

function showMessage(text, ok) {
    const box = $("form-message");
    box.textContent = text || "";
    box.className = "form-message " + (text ? (ok ? "ok" : "error") : "");
}

function money(amount) {
    return Number(amount).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ") + " FBu";
}

function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// Les images du site sont écrites « images/... » : depuis ce sous-dossier, il faut remonter d'un cran
function imageSrc(path) {
    const url = API.imageUrl(path);
    if (!url || /^(https?:|data:)/.test(url)) return url;
    return "../" + url;
}

function handleError(err) {
    if (err.code === "TWOFA_REQUIRED") { API.logout(); window.location.href = "../connexion.html"; return; }
    if (err.status === 401 || err.status === 403) {
        window.location.href = "index.html";
        return;
    }
    showMessage(err.message, false);
}


/* ---------- Image : réduction + conversion en WebP dans le navigateur ---------- */

function prepareImage(file) {
    return new Promise((resolve, reject) => {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
            return reject(new Error("Image JPEG, PNG ou WebP uniquement."));
        }
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            const max = 800;
            const ratio = Math.min(1, max / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * ratio);
            canvas.height = Math.round(img.height * ratio);
            canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);

            // On baisse la qualité jusqu'à passer sous la limite du serveur (300 000 caractères)
            let data = "";
            for (const quality of [0.85, 0.75, 0.65, 0.5, 0.4]) {
                data = canvas.toDataURL("image/webp", quality);
                if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", quality);
                if (data.length <= 290000) return resolve(data);
            }
            reject(new Error("Image trop lourde : choisissez-en une plus petite."));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible.")); };
        img.src = url;
    });
}

function setPreview(src) {
    const preview = $("p-preview");
    if (src) { preview.src = src; preview.hidden = false; } else { preview.removeAttribute("src"); preview.hidden = true; }
    $("p-remove-image").hidden = !src;
}


/* ---------- Formulaire ---------- */

function resetForm() {
    editingId = null; newImage = null; removeImage = false;
    $("product-form").reset();
    $("p-active").checked = true;
    $("form-title").textContent = "Ajouter un produit";
    $("p-submit").textContent = "Ajouter le produit";
    $("p-cancel").hidden = true;
    setPreview("");
}

function startEdit(product) {
    editingId = product.id; newImage = null; removeImage = false;
    $("p-name").value = product.name;
    $("p-price").value = product.price;
    $("p-discount").value = product.discount || "";
    $("p-category").value = product.category;
    $("p-featured").checked = product.featured;
    $("p-active").checked = product.active;
    $("p-image").value = "";
    setPreview(imageSrc(product.image));
    $("form-title").textContent = "Modifier : " + product.name;
    $("p-submit").textContent = "Enregistrer les modifications";
    $("p-cancel").hidden = false;
    showMessage("");
    $("product-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function submitForm(event) {
    event.preventDefault();

    const price = Number($("p-price").value);
    const body = {
        name: $("p-name").value.trim(),
        price: price,
        category: $("p-category").value,
        featured: $("p-featured").checked,
        active: $("p-active").checked
    };

    const discountRaw = $("p-discount").value.trim();
    const discount = discountRaw === "" ? 0 : Number(discountRaw);
    if (!Number.isInteger(discount) || discount < 0 || discount > 90) return showMessage("La réduction doit être un nombre entier entre 0 et 90 %.", false);
    body.discount = discount;

    if (body.name.length < 2) return showMessage("Saisissez le nom du produit.", false);
    if (!Number.isInteger(price) || price < 1) return showMessage("Le prix doit être un nombre entier supérieur à 0.", false);

    if (newImage) body.image = newImage;
    if (removeImage && !newImage) body.removeImage = true;

    const button = $("p-submit");
    button.disabled = true;
    showMessage("Enregistrement...", true);

    try {
        if (editingId) {
            await API.admin.updateProduct(editingId, body);
            showMessage("Produit modifié : le site est déjà à jour.", true);
        } else {
            await API.admin.createProduct(body);
            showMessage("Produit ajouté : il apparaît maintenant sur le site.", true);
        }
        resetForm();
        showMessage(editingId === null ? "Produit enregistré : le site est déjà à jour." : "", true);
        await loadProducts();
    } catch (err) {
        handleError(err);
    }
    button.disabled = false;
}


/* ---------- Liste ---------- */

// Prix : en promotion, on montre le prix remisé, l'ancien prix barré et le pourcentage
function priceCell(product) {
    const td = make("td");
    if (product.discount > 0) {
        const now = make("strong", "", money(product.salePrice));
        const old = make("span", "", money(product.price));
        old.style.cssText = "text-decoration:line-through;opacity:.6;margin-left:6px;font-size:.9em";
        const badge = make("span", "", "-" + product.discount + " %");
        badge.style.cssText = "display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#c2185b;color:#fff;font-size:12px;font-weight:700";
        td.append(now, old, badge);
    } else {
        td.textContent = money(product.price);
    }
    return td;
}

// Promotion rapide : même réduction pour tous les produits affichés (selon le filtre de catégorie)
async function bulkDiscount(percent) {
    const msg = $("bulk-message");
    const filter = $("category-filter").value;
    const targets = allProducts.filter((p) => (filter === "all" || p.category === filter) && (p.discount || 0) !== percent);

    if (targets.length === 0) { msg.textContent = "Rien à changer."; msg.className = "form-message"; return; }
    const question = percent
        ? "Appliquer " + percent + " % de réduction à " + targets.length + " produit(s) ?"
        : "Retirer la promotion de " + targets.length + " produit(s) ?";
    if (!confirm(question)) return;

    msg.textContent = "Enregistrement..."; msg.className = "form-message ok";
    try {
        for (const product of targets) await API.admin.updateProduct(product.id, { discount: percent });
        msg.textContent = percent ? "Promotion appliquée : le site est déjà à jour." : "Promotions retirées.";
        msg.className = "form-message ok";
        await loadProducts();
    } catch (err) {
        if (err.status === 401 || err.status === 403 || err.code === "TWOFA_REQUIRED") return handleError(err);
        msg.textContent = err.message; msg.className = "form-message error";
    }
}

function renderTable() {
    const filter = $("category-filter").value;
    const rows = allProducts.filter((p) => filter === "all" || p.category === filter);
    const body = $("products-table");
    body.textContent = "";
    $("product-count").textContent = "(" + rows.length + ")";

    if (rows.length === 0) {
        const tr = make("tr");
        const td = make("td", "", "Aucun produit.");
        td.colSpan = 8;
        tr.appendChild(td);
        body.appendChild(tr);
        return;
    }

    rows.forEach((product) => {
        const tr = make("tr");

        const rating = product.rating || { average: 0, count: 0 };
        const ratingCell = make("td", "", rating.count
            ? "★ " + String(rating.average).replace(".", ",") + " (" + rating.count + ")"
            : "-");

        const imgCell = make("td");
        const img = make("img", "thumb");
        img.src = imageSrc(product.image) || "";
        img.alt = "";
        if (!img.src) img.hidden = true;
        imgCell.appendChild(img);

        const name = make("td", "", product.name);
        name.style.whiteSpace = "normal";

        const status = make("span", "status " + (product.active ? "status-delivered" : "status-cancelled"),
            product.active ? "En vente" : "Masqué");

        const actions = make("td", "row-actions");
        const edit = make("button", "action-button view-button", "Modifier");
        edit.addEventListener("click", () => startEdit(product));

        const toggle = make("button", "action-button", product.active ? "Masquer" : "Remettre en vente");
        toggle.addEventListener("click", async () => {
            try { await API.admin.updateProduct(product.id, { active: !product.active }); await loadProducts(); }
            catch (err) { handleError(err); }
        });

        const del = make("button", "action-button delete-button", "Supprimer");
        del.addEventListener("click", async () => {
            if (!confirm("Supprimer définitivement « " + product.name + " » ?\n(Les anciennes commandes ne sont pas modifiées.)")) return;
            try { await API.admin.deleteProduct(product.id); if (editingId === product.id) resetForm(); await loadProducts(); }
            catch (err) { handleError(err); }
        });

        actions.append(edit, toggle);

        if (rating.count) {
            const reset = make("button", "action-button", "Notes à zéro");
            reset.addEventListener("click", async () => {
                if (!confirm("Remettre à zéro les étoiles de « " + product.name + " » ? (" + rating.count + " vote(s) seront effacés)")) return;
                try { await API.admin.resetRatings(product.id); await loadProducts(); }
                catch (err) { handleError(err); }
            });
            actions.appendChild(reset);
        }

        actions.appendChild(del);

        const statusCell = make("td"); statusCell.appendChild(status);

        tr.append(imgCell, name, make("td", "", CATEGORY_LABELS[product.category] || product.category),
            priceCell(product), ratingCell, make("td", "", product.featured ? "Oui" : "-"), statusCell, actions);
        body.appendChild(tr);
    });
}

async function loadProducts() {
    try {
        allProducts = await API.admin.products();
        renderTable();
    } catch (err) {
        handleError(err);
        $("products-table").textContent = "";
    }
}


document.addEventListener("DOMContentLoaded", () => {
    if (!API.admin.isLoggedIn()) return; // admin.js redirige déjà vers la connexion

    $("product-form").addEventListener("submit", submitForm);
    $("p-cancel").addEventListener("click", () => { resetForm(); showMessage(""); });
    $("category-filter").addEventListener("change", renderTable);

    $("bulk-apply").addEventListener("click", () => {
        const percent = Number($("bulk-percent").value);
        if (!Number.isInteger(percent) || percent < 1 || percent > 90) {
            $("bulk-message").textContent = "Saisissez une réduction entière entre 1 et 90 %.";
            $("bulk-message").className = "form-message error";
            return;
        }
        bulkDiscount(percent);
    });
    $("bulk-clear").addEventListener("click", () => bulkDiscount(0));

    $("p-image").addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            newImage = await prepareImage(file);
            removeImage = false;
            setPreview(newImage);
            showMessage("");
        } catch (err) {
            e.target.value = "";
            showMessage(err.message, false);
        }
    });

    $("p-remove-image").addEventListener("click", () => {
        newImage = null; removeImage = true; $("p-image").value = ""; setPreview("");
    });

    loadProducts();
});
