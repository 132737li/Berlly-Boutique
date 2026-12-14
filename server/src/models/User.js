const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 80, default: '' },
    // Nom d'utilisateur : identifiant de connexion (minuscules, unique, non modifiable).
    // "sparse" : les anciens comptes créés sans nom d'utilisateur ne bloquent pas l'index.
    username: {
      type: String,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
      unique: true,
      sparse: true,
      immutable: true,
    },
    // L'e-mail sert uniquement à récupérer le mot de passe.
    // immutable : Mongoose refuse toute modification de l'e-mail après la création
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      immutable: true,
    },
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    passwordHash: { type: String, required: true },
    // Photo de profil : petite image JPEG/PNG/WebP encodée en data URL (256x256 côté site)
    photo: { type: String, default: '', maxlength: 300000 },
    resetTokenHash: { type: String, default: '' },
    resetTokenExpires: { type: Date },

    // Rôle : « admin » uniquement pour le compte défini dans les variables d'environnement du serveur
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    // Statut géré par l'administrateur : un compte suspendu ne peut plus se connecter ni commander
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },

    // Vérification de l'e-mail à l'inscription (code à 6 chiffres).
    // Pas de valeur par défaut : les anciens comptes (champ absent) sont considérés comme vérifiés.
    emailVerified: { type: Boolean },
    verifyCodeHash: { type: String, default: '' },
    verifyCodeExpires: { type: Date },
    verifyAttempts: { type: Number, default: 0 },
    verifySentAt: { type: Date },

    // Nombre d'avertissements envoyés par l'administrateur (fausses informations sur une commande, etc.)
    warningsCount: { type: Number, default: 0 },

    lastLoginAt: { type: Date },

    // Augmenté à chaque changement de mot de passe ou de réglage de sécurité : coupe toutes les anciennes sessions
    tokenVersion: { type: Number, default: 0 },
    // Date à laquelle le propriétaire a promu ce compte administrateur (absente pour le compte du propriétaire)
    promotedAt: { type: Date },

    // Double authentification (application d'authentification). Le secret est chiffré (voir utils/secretbox.js)
    twoFactor: {
      enabled: { type: Boolean, default: false },
      secretEnc: { type: String, default: '' },
      pendingEnc: { type: String, default: '' },
      backupHashes: { type: [String], default: [] },
      lastStep: { type: Number, default: 0 },
      failures: { type: Number, default: 0 },
      lockUntil: { type: Date },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
