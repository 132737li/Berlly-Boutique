// Produits de départ : copiés dans la base au tout premier démarrage (si elle est vide).
// Ensuite, tout se gère depuis l'espace admin ; ce fichier n'est plus utilisé.
const SEED_PRODUCTS = [
  { slug: "serum-visage", name: "Sérum visage", price: 30000, category: "visage", image: "images/produits/serum facial.webp", featured: false },
  { slug: "creme-hydratante", name: "Crème hydratante", price: 25000, category: "visage", image: "images/produits/creme hydratante.webp", featured: false },
  { slug: "gel-nettoyant", name: "Gel nettoyant", price: 20000, category: "visage", image: "images/produits/Gel nettoyant.webp", featured: false },
  { slug: "champoing", name: "Champoing", price: 20000, category: "cheveux", image: "images/produits/champoing.webp", featured: false },
  { slug: "huile-capillaire", name: "Huile capillaire", price: 30000, category: "cheveux", image: "images/produits/huile capillaire.webp", featured: false },
  { slug: "masque-capillaire", name: "Masque capillaire", price: 25000, category: "cheveux", image: "images/produits/hair masque.webp", featured: false },
  { slug: "lait-corporel", name: "Lait corporel", price: 25000, category: "corps", image: "images/produits/lait corporel.webp", featured: false },
  { slug: "gommage-corporel", name: "Gommage corporel", price: 20000, category: "corps", image: "images/produits/gommage corporel.webp", featured: false },
  { slug: "beurre-corporel", name: "Beurre corporel", price: 25000, category: "corps", image: "images/produits/beurre corporel.webp", featured: false },
  { slug: "hair-remover", name: "Hair remover", price: 10000, category: "corps", image: "images/produits/Hair remover.webp", featured: true },
  { slug: "anti-transpirant", name: "Anti-transpirant", price: 10000, category: "corps", image: "images/produits/Anti-transpirant.webp", featured: false },
  { slug: "lingette", name: "Lingette", price: 10000, category: "corps", image: "images/produits/Lingette.webp", featured: false },
  { slug: "parfum-chanel", name: "Chanel", price: 80000, category: "parfums", image: "images/produits/chanel.webp", featured: false },
  { slug: "parfum-moonlight", name: "Moon Light", price: 50000, category: "parfums", image: "images/produits/moonlight.webp", featured: false },
  { slug: "parfum-revelry", name: "Revelry", price: 30000, category: "parfums", image: "images/produits/reverly.webp", featured: false },
  { slug: "parfum-populaire", name: "Parfum", price: 10000, category: "parfums", image: "images/produits/Parfum.webp", featured: true },
  { slug: "rouge-a-levre", name: "Rouge à lèvres", price: 35000, category: "maquillage", image: "images/produits/rouge a levre.webp", featured: false },
  { slug: "mascara", name: "Mascara", price: 25000, category: "maquillage", image: "images/produits/mascara.webp", featured: false },
  { slug: "fond-de-teint", name: "Fond de teint", price: 20000, category: "maquillage", image: "images/produits/font de teint.webp", featured: false },
  { slug: "lip-gloss", name: "Lip Gloss", price: 10000, category: "maquillage", image: "images/produits/Lip gloss.webp", featured: true },
  { slug: "kit-maquillage", name: "Maquillage", price: 75000, category: "maquillage", image: "images/produits/maquillage.webp", featured: false }
];

module.exports = { SEED_PRODUCTS };
