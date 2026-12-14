# Mettre Berlly Boutique en ligne

Trois morceaux, tous gratuits pour démarrer : **MongoDB Atlas** (la base), **Render** (l'API), **GitHub Pages** (le site).
Ce fichier n'est pas publié sur le site (le déploiement ne copie que les pages, css, js, images et le dossier admin `gestion-9b8c2c56c6e4`).

## 1. La base de données (MongoDB Atlas)
1. Crée un cluster gratuit (M0) sur https://www.mongodb.com/atlas.
2. *Database Access* → crée un utilisateur avec un **nouveau** mot de passe (l'ancien a été exposé : supprime-le).
3. *Network Access* → ajoute `0.0.0.0/0` (Render n'a pas d'IP fixe ; la base reste protégée par le mot de passe).
4. *Connect → Drivers* → copie l'adresse, remplace `<password>` et ajoute le nom de la base :
   `mongodb+srv://UTILISATEUR:MOT_DE_PASSE@cluster0.xxxxx.mongodb.net/berlly_boutique?appName=Cluster0`

## 2. Les secrets (sur ton ordinateur, dans le dossier `server`)
```bash
npm install
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # -> JWT_SECRET
npm run hash-password -- "TonNouveauMotDePasseAdmin"                       # -> ADMIN_PASSWORD_HASH
npm test                                                                   # doit afficher : fail 0
npm run check-catalog                                                      # prix des pages = prix du serveur
```

## 3. L'API (Render)
1. Pousse le projet sur GitHub (le `.gitignore` empêche d'envoyer `.env`).
2. https://render.com → *New → Web Service* → ton dépôt.
   Root Directory : `server` · Build : `npm install` · Start : `npm start` · Health check : `/api/health`
3. *Environment* → ajoute :

| Variable | Valeur |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | l'adresse de l'étape 1 |
| `JWT_SECRET` | la clé de l'étape 2 |
| `CLIENT_ORIGINS` | `https://132737li.github.io` (uniquement ton site, **sans** les adresses localhost) |
| `CLIENT_URL` | `https://132737li.github.io/Berlly-Boutique` |
| `ADMIN_USERNAME` | ton nom d'admin |
| `ADMIN_PASSWORD_HASH` | le hash de l'étape 2 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | ton service d'e-mail (voir plus bas) |

4. Une fois déployé, ouvre `https://TON-API.onrender.com/api/health` : tu dois voir `{"status":"ok"}`,
   et `https://TON-API.onrender.com/api/products` doit afficher les 21 produits.

Le plan gratuit s'endort après 15 min sans visite : la première requête peut prendre ~30 s.

## 4. Le site (GitHub Pages)
1. Dans `js/api.js`, remplace `https://VOTRE-API.onrender.com/api` par `https://TON-API.onrender.com/api`.
2. GitHub → *Settings → Pages* → Source : **GitHub Actions**.
3. Pousse sur la branche `main` : le site se met à jour tout seul.

## 5. E-mails du « mot de passe oublié » (Resend)
L'offre gratuite de Render bloque le SMTP : on utilise l'API web de Resend (https, port 443).
1. https://resend.com/api-keys → créer une clé API (commence par `re_`).
2. Render → *Environment* : ajouter `RESEND_API_KEY` (la clé) et `MAIL_FROM` (voir ci-dessous), puis redéployer.
3. **Domaine** : tant que vous n'avez pas vérifié un domaine dans Resend (*Domains → Add Domain*, puis ajouter les enregistrements DNS demandés),
   Resend n'envoie qu'à **votre propre adresse** (celle du compte Resend), avec `MAIL_FROM="Berlly Boutique <onboarding@resend.dev>"`.
   Avec un domaine vérifié (ex : `berlly-boutique.bi`), mettre `MAIL_FROM="Berlly Boutique <no-reply@berlly-boutique.bi>"` : tous vos clients reçoivent leurs e-mails.
4. Test : « Mot de passe oublié » avec l'e-mail de votre compte Resend. En cas d'échec, l'erreur exacte est dans les *Logs* de Render.

### Variante sans domaine : Brevo (gratuit, 300 e-mails par jour)
1. Créer un compte sur brevo.com, puis *Expéditeurs, domaines et IP dédiées → Expéditeurs → Ajouter* : saisir `berllyboutique@gmail.com`,
   puis cliquer sur le lien reçu dans cette boîte Gmail pour valider.
2. *SMTP et API → Clés API → Générer* : copier la clé (commence par `xkeysib-`).
3. Render → *Environment* : `BREVO_API_KEY` = la clé, et `MAIL_FROM` = `Berlly Boutique <berllyboutique@gmail.com>` (exactement l'adresse validée). Ne pas définir `RESEND_API_KEY`.
4. Les e-mails peuvent arriver dans les courriers indésirables au début : demander aux clients de vérifier leurs spams.

## 5 bis. Compte administrateur (Render)
Variables à ajouter dans Render → *Environment* (puis redéployer) :

| Variable | Valeur |
|---|---|
| `ADMIN_NAME` | `Berlly Boss` |
| `ADMIN_USERNAME` | `berllyb2026` |
| `ADMIN_EMAIL` | `berllyboutique@gmail.com` |
| `ADMIN_PASSWORD_HASH` | le hash de votre mot de passe (voir ci-dessous) |
| `ADMIN_AREA_PATH` | `gestion-9b8c2c56c6e4/index.html` |

Générer le hash sur votre ordinateur (le mot de passe n'est jamais envoyé nulle part) :
```bash
cd server
npm run hash-password -- "VotreMotDePasseAdmin"
```
Copiez la valeur affichée (elle commence par `$2a$` ou `$2b$`) dans `ADMIN_PASSWORD_HASH`. Au démarrage, le serveur crée le compte
(ou met à jour son mot de passe si le hash a changé) et retire le rôle admin à tout autre compte.
Connexion : page *Connexion* habituelle → bouton **Espace Admin** dans l'en-tête.

## 5 ter. Double authentification, e-mails de commande, avis
Variables Render à ajouter (en plus de celles du compte administrateur) :

| Variable | Valeur |
|---|---|
| `TWOFA_ENC_KEY` | une clé aléatoire (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). **À ne jamais changer ensuite.** |
| `ORDER_NOTIFY_EMAIL` | l'adresse qui reçoit les nouvelles commandes (par défaut : `ADMIN_EMAIL`) |

- **Première connexion de l'administrateur** : après le mot de passe, l'espace admin n'est accessible qu'une fois la double authentification activée
  (application Google/Microsoft Authenticator ou Authy : scanner le QR code, saisir le code, noter les 8 codes de secours).
- **Téléphone perdu** : utiliser un code de secours. Sans code de secours : mettre `ADMIN_RESET_2FA=true` dans Render, redéployer, se reconnecter
  (la double authentification est à reconfigurer), puis **supprimer** la variable.
- **Promouvoir un administrateur** : page *Utilisateurs* → « Promouvoir admin » (réservé au propriétaire). Il devra activer la double authentification.
- **Avis** : quand une commande passe à « Livrée », le client reçoit une demande d'avis (bandeau + e-mail). Les avis se modèrent dans la page *Avis*.
- **Nouvelle dépendance serveur** : `qrcode` (QR code de la double authentification). Lancer `npm install` dans `server` avant de publier.

## 6. Test final (dans cet ordre)
1. Créer un compte, se déconnecter, se reconnecter.
2. Modifier le profil + la photo.
3. « Mot de passe oublié » → recevoir l'e-mail → changer le mot de passe.
4. Ajouter un produit, commander (paiement à la livraison), vérifier WhatsApp.
5. « Mes commandes » : la commande apparaît.
6. `/gestion-9b8c2c56c6e4/` (adresse secrète de l'admin, à garder pour toi) : se connecter, changer le statut ; le client le voit.

## 7. Réglages à faire une seule fois (hors du code)
- **HTTPS** : GitHub → *Settings → Pages* → cocher **Enforce HTTPS**. Sur Render, le HTTPS est automatique (l'API redirige déjà http → https).
- **Mesure d'audience** : ouvrir `js/consent.js`, renseigner `GOATCOUNTER_CODE` (compte gratuit sur goatcounter.com, sans cookie)
  ou `GA_MEASUREMENT_ID` (Google Analytics 4). Tant que c'est vide, rien n'est mesuré.
- **Google** : dans Google Search Console, ajouter le site puis envoyer `https://132737li.github.io/Berlly-Boutique/sitemap.xml`.
- **Nom de domaine personnalisé** : si vous en achetez un, remplacer `https://132737li.github.io/Berlly-Boutique/` par la nouvelle adresse
  dans `404.html`, `sitemap.xml`, `robots.txt` et les balises `canonical` / `og:` de chaque page (rechercher-remplacer dans tout le projet).
- **Textes légaux** : relire `confidentialite.html` et `conditions.html` (livraison, remboursements...) et les adapter à vos pratiques réelles.
