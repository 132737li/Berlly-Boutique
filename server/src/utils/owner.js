const config = require('../config');

// Propriétaire = le compte défini dans les variables d'environnement (ADMIN_USERNAME / ADMIN_EMAIL).
// Lui seul peut promouvoir ou rétrograder d'autres administrateurs ; personne ne peut le modifier depuis l'admin.
const isOwner = (user) => !!user && user.role === 'admin' && !!config.adminUsername &&
  user.username === config.adminUsername && user.email === config.adminEmail;

module.exports = { isOwner };
