// Catalogue officiel de la boutique : SEULE source de vérité pour les prix.
// Le navigateur n'envoie que l'identifiant et la quantité ; nom, prix et image sont relus ici.
// Pour changer un prix ou ajouter un produit : modifier ce fichier, puis redéployer l'API
// (et garder le même prix dans la page HTML : `npm run check-catalog` vérifie la cohérence).

const PRODUCTS = [
  { id: "anti-transpirant", name: "Anti-transpirant", price: 10000, image: "images/produits/Anti-transpirant.webp" },
  { id: "beurre-corporel", name: "Beurre corporel", price: 25000, image: "images/produits/beurre corporel.webp" },
  { id: "champoing", name: "Champoing", price: 20000, image: "images/produits/champoing.webp" },
  { id: "creme-hydratante", name: "Crème hydratante", price: 25000, image: "images/produits/creme hydratante.webp" },
  { id: "fond-de-teint", name: "Fond de teint", price: 20000, image: "images/produits/font de teint.webp" },
  { id: "gel-nettoyant", name: "Gel nettoyant", price: 20000, image: "images/produits/Gel nettoyant.webp" },
  { id: "gommage-corporel", name: "Gommage corporel", price: 20000, image: "images/produits/gommage corporel.webp" },
  { id: "hair-remover", name: "Hair remover", price: 10000, image: "images/produits/Hair remover.webp" },
  { id: "huile-capillaire", name: "Huile capillaire", price: 30000, image: "images/produits/huile capillaire.webp" },
  { id: "kit-maquillage", name: "Maquillage", price: 75000, image: "images/produits/maquillage.webp" },
  { id: "lait-corporel", name: "Lait corporel", price: 25000, image: "images/produits/lait corporel.webp" },
  { id: "lingette", name: "Lingette", price: 10000, image: "images/produits/Lingette.webp" },
  { id: "lip-gloss", name: "Lip Gloss", price: 10000, image: "images/produits/Lip gloss.webp" },
  { id: "mascara", name: "Mascara", price: 25000, image: "images/produits/mascara.webp" },
  { id: "masque-capillaire", name: "Masque capillaire", price: 25000, image: "images/produits/hair masque.webp" },
  { id: "parfum-chanel", name: "Chanel", price: 80000, image: "images/produits/chanel.webp" },
  { id: "parfum-moonlight", name: "Moon Light", price: 50000, image: "images/produits/moonlight.webp" },
  { id: "parfum-populaire", name: "Parfum", price: 10000, image: "images/produits/Parfum.webp" },
  { id: "parfum-revelry", name: "Revelry", price: 30000, image: "images/produits/reverly.webp" },
  { id: "rouge-a-levre", name: "Rouge à lèvres", price: 35000, image: "images/produits/rouge a levre.webp" },
  { id: "serum-visage", name: "Sérum visage", price: 30000, image: "images/produits/serum facial.webp" },
].map((p) => Object.freeze(p));

const BY_ID = new Map(PRODUCTS.map((p) => [p.id, p]));

module.exports = {
  PRODUCTS: Object.freeze(PRODUCTS),
  getProduct: (id) => (typeof id === 'string' ? BY_ID.get(id) || null : null),
};
