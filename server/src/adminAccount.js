// Crée ou met à jour le compte administrateur à chaque démarrage du serveur.
// Les variables d'environnement (Render) sont la seule source de vérité :
//   ADMIN_NAME, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD_HASH (hash bcrypt, jamais le mot de passe en clair)
// Changer le hash dans Render puis redémarrer = changer le mot de passe de l'admin.
const config = require('./config');
const User = require('./models/User');
const twoFactor = require('./utils/twoFactor');

const BCRYPT_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

async function ensureAdminAccount(log = console) {
  const { adminUsername: username, adminEmail: email, adminName: name, adminPasswordHash: passwordHash } = config;

  if (!username || !email || !passwordHash) {
    log.warn("Compte administrateur non configuré (ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD_HASH) : aucun accès admin.");
    return null;
  }
  if (!BCRYPT_RE.test(passwordHash)) {
    log.error("ADMIN_PASSWORD_HASH n'est pas un hash bcrypt valide (voir « npm run hash-password ») : compte admin non créé.");
    return null;
  }

  // Seuls le propriétaire (ce compte) et les administrateurs qu'il a promus depuis l'admin (promotedAt) gardent le rôle :
  // tout autre compte admin trouvé en base (ancien propriétaire, modification manuelle) est rétrogradé
  for (const other of await User.find({ role: 'admin' })) {
    const isOwnerAccount = other.username === username && other.email === email;
    if (!isOwnerAccount && !other.promotedAt) {
      other.role = 'user';
      other.tokenVersion = (other.tokenVersion || 0) + 1;
      await other.save();
    }
  }

  let admin = await User.findOne({ username });
  const byEmail = await User.findOne({ email });

  // Un compte ordinaire qui occupe déjà ce nom ou cet e-mail est supprimé : sinon son ancien jeton
  // de connexion pourrait servir à entrer dans le compte admin.
  for (const taken of [admin, byEmail]) {
    if (taken && !(taken.role === 'admin' && taken.username === username && taken.email === email)) {
      await User.deleteOne({ _id: taken._id });
      if (taken === admin) admin = null;
    }
  }
  if (admin && (admin.role !== 'admin' || admin.email !== email)) admin = null;

  if (!admin) {
    admin = await User.create({ name, username, email, phone: '', passwordHash, role: 'admin', status: 'active', emailVerified: true });
    log.log(`Compte administrateur « ${username} » créé.`);
  } else {
    admin.name = name;
    admin.passwordHash = passwordHash;
    admin.role = 'admin';
    admin.status = 'active';
    admin.emailVerified = true;
    if (config.adminResetTwoFactor) {
      // Secours : l'administrateur a perdu son téléphone. Il devra reconfigurer la double authentification à sa prochaine connexion.
      twoFactor.reset(admin);
      admin.tokenVersion = (admin.tokenVersion || 0) + 1;
      log.warn('ADMIN_RESET_2FA=true : double authentification de l\'administrateur réinitialisée. Retirez cette variable de Render.');
    }
    await admin.save();
  }
  return admin;
}

module.exports = { ensureAdminAccount };
