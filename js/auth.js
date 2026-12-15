/* =====================================================
   Berlly Boutique - Authentification (branchée sur l'API)
   Nécessite js/api.js chargé AVANT ce fichier.
   Plus aucun mot de passe n'est stocké dans le navigateur.
   ===================================================== */

const $ = (id) => document.getElementById(id);

function setMessage(el, text, ok) {
  if (!el) return;
  el.textContent = text || '';
  el.style.color = ok ? '#2e7d32' : '#c62828';
}

function setBusy(form, busy) {
  const btn = form && form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = busy;
}

/* ---------- Afficher / cacher le mot de passe ---------- */
function togglePassword(inputId, button) {
  const input = $(inputId);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  if (button) button.textContent = show ? '🙈' : '👁';
}

/* ---------- Générateur (aléatoire cryptographique) ---------- */
function generatePassword(inputId) {
  const input = $(inputId);
  if (!input) return;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_+=';
  const buf = new Uint32Array(16);
  crypto.getRandomValues(buf);
  input.value = Array.from(buf, (n) => chars[n % chars.length]).join('');
  input.type = 'text';
  checkPasswordStrength(input);
  const confirm = $('register-confirm');
  if (confirm) confirm.value = input.value;
  setTimeout(() => { input.type = 'password'; }, 3000);
}

/* ---------- Force du mot de passe ---------- */
function checkPasswordStrength(input) {
  if (!input) return;
  const p = input.value || '';
  let score = 0;
  if (p.length >= 8) score++;
  if (p.length >= 12) score++;
  if (/[A-Z]/.test(p)) score++;
  if (/[a-z]/.test(p)) score++;
  if (/[0-9]/.test(p)) score++;
  if (/[^A-Za-z0-9]/.test(p)) score++;

  const prefix = input.id === 'reset-password' ? 'reset-' : '';
  const bar = $(prefix + 'strength-bar');
  const text = $(prefix + 'strength-text');
  if (!bar || !text) return;

  if (!p) { bar.style.width = '0%'; bar.style.background = ''; text.textContent = 'Force du mot de passe'; }
  else if (score <= 2) { bar.style.width = '30%'; bar.style.background = '#e74c3c'; text.textContent = 'Mot de passe faible'; }
  else if (score <= 4) { bar.style.width = '65%'; bar.style.background = '#f1c40f'; text.textContent = 'Mot de passe moyen'; }
  else { bar.style.width = '100%'; bar.style.background = '#2ecc71'; text.textContent = 'Mot de passe fort 🔐'; }
}

/* ---------- Inscription ---------- */
async function handleRegister(event) {
  event.preventDefault();
  const form = event.target;
  const msg = $('register-message');

  const fields = {
    name: $('register-name').value.trim(),
    username: $('register-username').value.trim().toLowerCase(),
    email: $('register-email').value.trim().toLowerCase(),
    phone: $('register-phone').value.trim(),
    password: $('register-password').value,
    website: $('register-website') ? $('register-website').value : '', // champ piège anti-spam : doit rester vide
  };

  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(fields.username)) {
    return setMessage(msg, "Nom d'utilisateur : 3 à 30 caractères (lettres, chiffres, point, tiret ou underscore).");
  }
  if (fields.password.length < 8) return setMessage(msg, 'Le mot de passe doit contenir au moins 8 caractères.');
  if (fields.password !== $('register-confirm').value) return setMessage(msg, 'Les mots de passe ne correspondent pas.');

  const human = Human.read(form);
  if (!human) return setMessage(msg, 'Répondez à la question de vérification : prouvez que vous n\'êtes pas un robot.');
  Object.assign(fields, human);

  setBusy(form, true);
  setMessage(msg, 'Création du compte…', true);
  try {
    await API.register(fields);
    setMessage(msg, 'Compte créé ! Un code de vérification vient d\'être envoyé à votre e-mail…', true);
    setTimeout(() => { window.location.href = 'verification.html'; }, 900);
  } catch (err) {
    setMessage(msg, err.message);
    setBusy(form, false);
    Human.refresh(form); // le jeton précédent est utilisé : nouvelle question
  }
}

/* ---------- Connexion (mot de passe, puis code de l'application si la double authentification est activée) ---------- */
let pendingChallenge = null;

function showLoginStep(step) {
  $('login-step1').hidden = step !== 1;
  $('login-step2').hidden = step !== 2;
  const button = document.querySelector('#login-form button[type="submit"]');
  if (button) button.textContent = step === 1 ? 'Se connecter' : 'Valider le code';
  if (step === 2) { $('login-code').value = ''; $('login-code').focus(); } else pendingChallenge = null;
}

function afterLogin(user, delay) {
  // E-mail pas encore vérifié : on propose directement la saisie du code
  const next = user && user.emailVerified === false ? 'verification.html' : 'index.html';
  setTimeout(() => { window.location.href = next; }, delay);
}

async function handleLogin(event) {
  event.preventDefault();
  const form = event.target;
  const msg = $('login-message');

  /* Étape 2 : code de l'application (ou code de secours) */
  if (pendingChallenge) {
    const code = $('login-code').value.trim();
    if (!code) return setMessage(msg, 'Saisissez le code de votre application d\'authentification.');

    setBusy(form, true);
    try {
      const result = await API.loginTwoFactor(pendingChallenge, code);
      setMessage(msg, result.usedBackup ? `Code de secours utilisé : il vous en reste ${result.backupCodesLeft}.` : 'Connexion réussie !', true);
      afterLogin(result.user, result.usedBackup ? 1800 : 600);
    } catch (err) {
      setMessage(msg, err.message);
      if (err.code === 'TWOFA_EXPIRED') showLoginStep(1);
      setBusy(form, false);
    }
    return;
  }

  /* Étape 1 : nom d'utilisateur + mot de passe */
  const username = $('login-username').value.trim();
  const password = $('login-password').value;
  if (!username || !password) return setMessage(msg, "Veuillez saisir votre nom d'utilisateur et votre mot de passe.");

  setBusy(form, true);
  setMessage(msg, 'Connexion…', true);
  try {
    const result = await API.login(username, password);
    if (!result) throw new Error('Réponse inattendue du serveur. Rechargez la page (ou videz le cache du site) et réessayez.');

    if (result.twoFactorRequired) {
      pendingChallenge = result.challenge;
      showLoginStep(2);
      setMessage(msg, '');
      setBusy(form, false);
      return;
    }
    if (result.twoFactorSetupRequired) {
      // Compte administrateur sans double authentification : il doit l'activer avant d'entrer
      sessionStorage.setItem('berlly_setup_token', result.setupToken);
      setMessage(msg, 'Double authentification obligatoire pour l\'administrateur : activation…', true);
      setTimeout(() => { window.location.href = 'securite.html?setup=1'; }, 700);
      return;
    }

    setMessage(msg, 'Connexion réussie !', true);
    afterLogin(result, 600);
  } catch (err) {
    setMessage(msg, err.message);
    setBusy(form, false);
  }
}

/* ---------- Mot de passe oublié ---------- */
async function handleForgotPassword(event) {
  event.preventDefault();
  const form = event.target;
  const msg = $('forgot-message');
  const email = $('forgot-email').value.trim();
  if (!email) return setMessage(msg, 'Veuillez saisir votre adresse e-mail.');

  const human = Human.read(form);
  if (!human) return setMessage(msg, 'Répondez à la question de vérification : prouvez que vous n\'êtes pas un robot.');

  setBusy(form, true);
  try {
    const data = await API.forgotPassword(email, human);
    setMessage(msg, data.message, true);
  } catch (err) {
    setMessage(msg, err.message);
  }
  setBusy(form, false);
  Human.refresh(form);
}

/* ---------- Nouveau mot de passe (lien reçu par e-mail : ?token=...) ---------- */
async function handleResetPassword(event) {
  event.preventDefault();
  const form = event.target;
  const msg = $('reset-message');
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const password = $('reset-password').value;

  if (!token) return setMessage(msg, 'Lien invalide. Refaites une demande de réinitialisation.');
  if (password.length < 8) return setMessage(msg, 'Le mot de passe doit contenir au moins 8 caractères.');
  if (password !== $('reset-confirm').value) return setMessage(msg, 'Les mots de passe ne correspondent pas.');

  setBusy(form, true);
  try {
    await API.resetPassword(token, password);
    setMessage(msg, 'Mot de passe modifié ! Redirection vers la connexion…', true);
    setTimeout(() => { window.location.href = 'connexion.html'; }, 1400);
  } catch (err) {
    setMessage(msg, err.message);
    setBusy(form, false);
  }
}

/* ---------- Profil ---------- */
const DEFAULT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#f3d3de"/>' +
  '<circle cx="32" cy="24" r="12" fill="#c2185b"/><path d="M8 64c0-14 11-24 24-24s24 10 24 24z" fill="#c2185b"/></svg>'
);
let pendingPhoto; // undefined = inchangée, '' = supprimée, sinon data URL

function fillProfile(user) {
  $('profile-name').value = user.name || '';
  $('profile-username').value = user.username || '';
  $('profile-email').value = user.email || '';
  $('profile-phone').value = user.phone || '';
  $('profile-photo-preview').src = user.photo || DEFAULT_AVATAR;

  const verify = $('profile-verify');
  if (verify) {
    verify.innerHTML = user.emailVerified === false
      ? '<span style="color:#b3261e">⚠ E-mail non vérifié.</span> <a href="verification.html">Saisir mon code</a>'
      : '<span style="color:#1e7e34">✓ E-mail vérifié</span>';
  }
}

async function loadProfile() {
  if (!API.isLoggedIn()) { window.location.href = 'connexion.html'; return; }
  const cached = API.getUser();
  if (cached) fillProfile(cached);
  try {
    fillProfile(await API.refreshUser());
  } catch (err) {
    if (err.status === 401) window.location.href = 'connexion.html';
  }
}

// Redimensionne la photo en 256x256 (WebP, sinon JPEG) pour rester sous la limite de 300 Ko
function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error('Le fichier doit être une image.'));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const side = Math.min(img.width, img.height);
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      let data = canvas.toDataURL('image/webp', 0.8);
      if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', 0.8);
      resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible.")); };
    img.src = url;
  });
}

async function handleProfileUpdate(event) {
  event.preventDefault();
  const msg = $('profile-message');
  const body = { name: $('profile-name').value.trim(), phone: $('profile-phone').value.trim() };
  if (pendingPhoto !== undefined) body.photo = pendingPhoto;

  setBusy(event.target, true);
  try {
    const user = await API.updateProfile(body);
    pendingPhoto = undefined;
    fillProfile(user);
    setMessage(msg, 'Profil mis à jour avec succès !', true);
  } catch (err) {
    setMessage(msg, err.message);
  }
  setBusy(event.target, false);
}


/* ---------- Vérification de l'e-mail ---------- */
function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!domain) return '';
  return local.slice(0, 2) + '***@' + domain;
}

let resendTimer = null;
function startResendCountdown(seconds) {
  const button = $('verify-resend');
  if (!button) return;
  clearInterval(resendTimer);
  let left = seconds;
  const tick = () => {
    button.disabled = left > 0;
    button.textContent = left > 0 ? `Renvoyer le code (${left} s)` : 'Renvoyer le code';
    left -= 1;
    if (left < -1) clearInterval(resendTimer);
  };
  tick();
  resendTimer = setInterval(tick, 1000);
}

async function loadVerification() {
  if (!API.isLoggedIn()) { window.location.href = 'connexion.html'; return; }
  let user = API.getUser();
  try { user = await API.refreshUser(); } catch (err) { if (err.status === 401 || err.status === 403) { window.location.href = 'connexion.html'; return; } }
  if (user && user.emailVerified !== false) { window.location.href = 'index.html'; return; }
  if ($('verify-email-label') && user) $('verify-email-label').textContent = maskEmail(user.email);
  startResendCountdown(60);
}

async function handleVerify(event) {
  event.preventDefault();
  const msg = $('verify-message');
  const code = $('verify-code').value.replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return setMessage(msg, 'Saisissez le code à 6 chiffres.');

  setBusy(event.target, true);
  try {
    await API.verifyEmail(code);
    setMessage(msg, 'Adresse e-mail vérifiée ! Redirection…', true);
    setTimeout(() => { window.location.href = 'index.html'; }, 900);
  } catch (err) {
    setMessage(msg, err.message);
    setBusy(event.target, false);
  }
}

async function handleResend() {
  const msg = $('verify-message');
  const button = $('verify-resend');
  button.disabled = true;
  try {
    const data = await API.resendVerification();
    setMessage(msg, data.message, true);
    startResendCountdown(60);
  } catch (err) {
    setMessage(msg, err.message);
    startResendCountdown(err.status === 429 ? 30 : 5);
  }
}

function logout() {
  API.logout();
  window.location.href = 'connexion.html';
}

/* ---------- Initialisation ---------- */
document.addEventListener('DOMContentLoaded', () => {
  const bind = (id, evt, fn) => { const el = $(id); if (el) el.addEventListener(evt, fn); };

  bind('register-form', 'submit', handleRegister);
  bind('login-form', 'submit', handleLogin);
  bind('login-code-back', 'click', () => { showLoginStep(1); setMessage($('login-message'), ''); });
  bind('login-code-backup', 'click', () => {
    $('login-code').placeholder = 'abcde-12345';
    $('login-code').style.letterSpacing = '1px';
    $('login-code').focus();
    setMessage($('login-message'), 'Saisissez l\'un de vos codes de secours (format abcde-12345).', true);
  });
  bind('forgot-form', 'submit', handleForgotPassword);
  bind('reset-form', 'submit', handleResetPassword);
  bind('verify-form', 'submit', handleVerify);
  bind('verify-resend', 'click', handleResend);
  if ($('verify-form')) loadVerification();
  bind('register-password', 'input', (e) => checkPasswordStrength(e.target));
  bind('reset-password', 'input', (e) => checkPasswordStrength(e.target));

  if ($('profile-form')) {
    loadProfile();
    bind('profile-form', 'submit', handleProfileUpdate);
    bind('profile-photo', 'change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        pendingPhoto = await resizePhoto(file);
        $('profile-photo-preview').src = pendingPhoto;
        setMessage($('profile-message'), 'Photo prête : cliquez sur « Enregistrer ».', true);
      } catch (err) { setMessage($('profile-message'), err.message); }
    });
    bind('profile-photo-remove', 'click', () => {
      pendingPhoto = '';
      $('profile-photo-preview').src = DEFAULT_AVATAR;
    });
    bind('profile-logout', 'click', logout);
  }

  // Déjà connecté : inutile de rester sur connexion / inscription
  if ((($('login-form') || $('register-form'))) && API.isLoggedIn()) window.location.href = 'index.html';
});
