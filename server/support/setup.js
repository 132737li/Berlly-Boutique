// Environnement de test : modèles simulés en mémoire (aucune base MongoDB nécessaire)
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-1234';
process.env.BCRYPT_ROUNDS = '4';
process.env.CLIENT_ORIGINS = 'https://boutique.example';
process.env.CLIENT_URL = 'https://boutique.example/site';
process.env.ADMIN_USERNAME = 'patron';
process.env.ADMIN_EMAIL = 'boss@test.com';
process.env.ADMIN_NAME = 'Berlly Boss';
process.env.HUMAN_CHECK = process.env.HUMAN_CHECK || 'off'; // les tests dédiés (human.test.js) le réactivent
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX || '1000';
process.env.ORDER_RATE_LIMIT_MAX = process.env.ORDER_RATE_LIMIT_MAX || '1000';
process.env.ADMIN_PASSWORD_HASH = require('bcryptjs').hashSync('MotDePasseAdmin-2026', 4);

const path = require('path');

let counter = 1;
const newId = () => (counter++).toString(16).padStart(24, '0');

function matches(doc, filter) {
  return Object.entries(filter).every(([key, cond]) => {
    if (cond && typeof cond === 'object' && '$gt' in cond) return doc[key] > cond.$gt;
    return String(doc[key]) === String(cond);
  });
}

function fakeModel({ unique = [], defaults = {} } = {}) {
  const store = [];

  class Doc {
    constructor(data) {
      Object.assign(this, defaults, data);
      this._id = newId();
      this.createdAt = new Date();
    }
    async save() {
      this.updatedAt = new Date();
      if (!store.includes(this)) store.push(this);
      return this;
    }
  }

  return {
    store,
    async create(data) {
      for (const key of unique) {
        if (store.some((d) => d[key] === data[key])) {
          const err = new Error('duplicate key');
          err.code = 11000;
          throw err;
        }
      }
      const doc = new Doc(data);
      store.push(doc);
      return doc;
    },
    findOne: async (filter) => store.find((d) => matches(d, filter)) || null,
    findById: async (id) => store.find((d) => String(d._id) === String(id)) || null,
    find(filter = {}) {
      const rows = store.filter((d) => matches(d, filter));
      const promise = Promise.resolve(rows);
      promise.sort = (spec) => {
        const [[key, dir]] = Object.entries(spec);
        return Promise.resolve([...rows].sort((a, b) => (dir < 0 ? b[key] - a[key] : a[key] - b[key])));
      };
      return promise;
    },
    async deleteMany(filter) {
      const before = store.length;
      for (let i = store.length - 1; i >= 0; i--) if (matches(store[i], filter)) store.splice(i, 1);
      return { deletedCount: before - store.length };
    },
    async countDocuments() {
      return store.length;
    },
    async deleteOne(filter) {
      const i = store.findIndex((d) => matches(d, filter));
      if (i >= 0) store.splice(i, 1);
      return { deletedCount: i >= 0 ? 1 : 0 };
    },
  };
}

function stub(file, exports) {
  const resolved = require.resolve(path.join('..', 'src', file));
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
}

const User = fakeModel({ unique: ['email', 'username'], defaults: { name: '', phone: '', photo: '', resetTokenHash: '', role: 'user', status: 'active', verifyAttempts: 0, warningsCount: 0, tokenVersion: 0 } });
const Notice = fakeModel({ defaults: { kind: 'info', orderNumber: '' } });
const DeletionRequest = fakeModel({ defaults: { status: 'pending', decisionNote: '' } });
const ProductRating = fakeModel({ defaults: { ipHash: '' } });
const Review = fakeModel({ unique: ['orderNumber'], defaults: { status: 'published', comment: '' } });
const Order = fakeModel({ unique: ['orderNumber'], defaults: { status: 'En attente', payment: '', transactionRef: '' } });
Order.STATUSES = ['En attente', 'Confirmée', 'Expédiée', 'Livrée', 'Annulée'];

const Product = fakeModel({ unique: ['slug'], defaults: { featured: false, active: true, image: '', hasImage: false, ratingSum: 0, ratingCount: 0 } });
Product.CATEGORIES = ['visage', 'cheveux', 'corps', 'parfums', 'maquillage', 'autres'];
const ProductImage = fakeModel({ unique: ['slug'] });
// Les produits de départ sont déjà en « base » (create s'exécute de façon synchrone dans ce faux modèle)
require('../src/seed-products').SEED_PRODUCTS.forEach((p, i) => Product.create({ ...p, position: 1000 + i }));

const mails = [];
stub('models/User.js', User);
stub('models/Order.js', Order);
stub('models/Notice.js', Notice);
stub('models/DeletionRequest.js', DeletionRequest);
stub('models/Review.js', Review);
stub('models/ProductRating.js', ProductRating);
stub('models/Product.js', Product);
stub('models/ProductImage.js', ProductImage);
stub('utils/mailer.js', { sendMail: async (mail) => { mails.push(mail); } });

// Crée le compte administrateur à partir des variables d'environnement, comme au démarrage du vrai serveur,
// puis active sa double authentification (obligatoire pour l'admin) avec un secret de test connu.
const ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
const quiet = { log() {}, warn() {}, error() {} };

async function seedAdmin() {
  const admin = await require('../src/adminAccount').ensureAdminAccount(quiet);
  if (admin) {
    const { encrypt } = require('../src/utils/secretbox');
    admin.twoFactor = { enabled: true, secretEnc: encrypt(ADMIN_TOTP_SECRET), pendingEnc: '', backupHashes: [], lastStep: 0, failures: 0, lockUntil: null };
  }
  return admin;
}

// Connexion complète de l'administrateur (mot de passe + code de l'application) ; retourne son jeton de session
async function loginAdmin(app, request, { username = 'patron', password = 'MotDePasseAdmin-2026' } = {}) {
  const boss = User.store.find((u) => u.username === username);
  if (boss && boss.twoFactor) boss.twoFactor = { ...boss.twoFactor, lastStep: 0, failures: 0, lockUntil: null };
  const first = await request(app).post('/api/auth/login').send({ username, password });
  if (!first.body.twoFactorRequired) return first.body.token;
  const { codeAt } = require('../src/utils/totp');
  const second = await request(app).post('/api/auth/2fa/login').send({ challenge: first.body.challenge, code: codeAt(ADMIN_TOTP_SECRET) });
  return second.body.token;
}

module.exports = { User, Order, Notice, Product, ProductImage, ProductRating, DeletionRequest, Review, mails, seedAdmin, loginAdmin, ADMIN_TOTP_SECRET };
