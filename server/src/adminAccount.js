// Crée ou met à jour le compte administrateur à chaque démarrage du serveur.
// Les variables d'environnement (Render) sont la seule source de vérité :
//   ADMIN_NAME, ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD_HASH (hash bcrypt, jamais le mot de passe en clair)
// Changer le hash dans Render puis redémarrer = changer le mot de passe de l'admin.
const config = require('./config');
const User = require('./models/User');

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

  // Un seul administrateur : tout autre compte admin est rétrogradé
  for (const other of await User.find({ role: 'admin' })) {
    if (other.username !== username || other.email !== email) {
      other.role = 'user';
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
    await admin.save();
  }
  return admin;
}

module.exports = { ensureAdminAccount };
