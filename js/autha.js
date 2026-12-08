/* =====================================================
   Berlly Boutique - Authentification (auth.js corrigé)
   ===================================================== */

const USERS_KEY = 'berlly_users';
const CURRENT_USER_KEY = 'berlly_current_user';
const RESET_EMAIL_KEY = 'berlly_reset_email';

/* =====================================================
   UTILITAIRES
   ===================================================== */

function getUsers() {
  try {
    const data = localStorage.getItem(USERS_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.warn('Erreur lecture users depuis localStorage', e);
    return [];
  }
}

function saveUsers(users) {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users || []));
  } catch (e) {
    console.error('Erreur sauvegarde users', e);
  }
}

/* =====================================================
   AFFICHER / CACHER MOT DE PASSE
   ===================================================== */

function togglePassword(inputId, button) {
  const input = document.getElementById(inputId);
  if (!input) return;

  if (input.type === 'password') {
    input.type = 'text';
    if (button) button.textContent = '🙈';
  } else {
    input.type = 'password';
    if (button) button.textContent = '👁';
  }
}

/* =====================================================
   GÉNÉRATEUR DE MOT DE PASSE
   ===================================================== */

function generatePassword(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;

  const characters =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ' +
    'abcdefghijklmnopqrstuvwxyz' +
    '0123456789' +
    '!@#$%^&*()_+-=[]{}';

  let password = '';
  for (let i = 0; i < 16; i++) {
    const index = Math.floor(Math.random() * characters.length);
    password += characters[index];
  }

  input.value = password;
  input.type = 'text';
  checkPasswordStrength(input);

  setTimeout(() => {
    input.type = 'password';
  }, 3000);
}

/* =====================================================
   FORCE DU MOT DE PASSE
   ===================================================== */

function checkPasswordStrength(input) {
  if (!input) return;

  const password = input.value || '';
  let score = 0;

  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[a-z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

  let bar = null;
  let text = null;

  if (input.id === 'register-password') {
    bar = document.getElementById('strength-bar');
    text = document.getElementById('strength-text');
  } else if (input.id === 'reset-password') {
    bar = document.getElementById('reset-strength-bar');
    text = document.getElementById('reset-strength-text');
  }

  if (!bar || !text) return;

  if (password.length === 0) {
    bar.style.width = '0%';
    bar.style.background = '';
    text.textContent = 'Force du mot de passe';
  } else if (score <= 2) {
    bar.style.width = '30%';
    bar.style.background = '#e74c3c';
    text.textContent = 'Mot de passe faible';
  } else if (score <= 4) {
    bar.style.width = '65%';
    bar.style.background = '#f1c40f';
    text.textContent = 'Mot de passe moyen';
  } else {
    bar.style.width = '100%';
    bar.style.background = '#2ecc71';
    text.textContent = 'Mot de passe fort 🔐';
  }
}

/* =====================================================
   INSCRIPTION
   ===================================================== */

function handleRegister(event) {
  if (event && event.preventDefault) event.preventDefault();

  const nameEl = document.getElementById('register-name');
  const emailEl = document.getElementById('register-email');
  const phoneEl = document.getElementById('register-phone');
  const passwordEl = document.getElementById('register-password');
  const confirmEl = document.getElementById('register-confirm');
  const message = document.getElementById('register-message');

  if (!emailEl || !passwordEl || !confirmEl || !message) return;

  const name = (nameEl ? nameEl.value.trim() : '');
  const email = (emailEl.value || '').trim().toLowerCase();
  const phone = (phoneEl ? phoneEl.value.trim() : '');
  const password = passwordEl.value || '';
  const confirm = confirmEl.value || '';

  message.textContent = '';

  if (!email) {
    message.textContent = 'Veuillez saisir une adresse e-mail.';
    emailEl.focus();
    return;
  }

  if (password !== confirm) {
    message.textContent = 'Les mots de passe ne correspondent pas.';
    return;
  }

  if (password.length < 8) {
    message.textContent = 'Le mot de passe doit contenir au moins 8 caractères.';
    return;
  }

  const users = getUsers();
  const existingUser = users.find(u => u.email === email);

  if (existingUser) {
    message.textContent = 'Un compte existe déjà avec cette adresse e-mail.';
    return;
  }

  const newUser = {
    id: 'USER-' + Date.now(),
    name: name,
    email: email,
    phone: phone,
    password: password,
    createdAt: new Date().toISOString()
  };

  users.push(newUser);
  saveUsers(users);

  try {
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(newUser));
  } catch (e) {
    console.error('Impossible de sauvegarder current user', e);
  }

  message.textContent = 'Compte créé avec succès !';

  setTimeout(() => {
    window.location.href = 'index.html';
  }, 1000);
}

/* =====================================================
   CONNEXION
   ===================================================== */

function handleLogin(event) {
  if (event && event.preventDefault) event.preventDefault();

  const emailEl = document.getElementById('login-email');
  const passwordEl = document.getElementById('login-password');
  const message = document.getElementById('login-message');

  if (!emailEl || !passwordEl || !message) return;

  const email = (emailEl.value || '').trim().toLowerCase();
  const password = passwordEl.value || '';

  message.textContent = '';

  if (!email || !password) {
    message.textContent = 'Veuillez saisir votre adresse e-mail et mot de passe.';
    return;
  }

  const users = getUsers();
  const user = users.find(u => u.email === email && u.password === password);

  if (!user) {
    message.textContent = 'Adresse e-mail ou mot de passe incorrect.';
    return;
  }

  try {
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
  } catch (e) {
    console.error('Impossible de sauvegarder current user', e);
  }

  message.textContent = 'Connexion réussie !';

  setTimeout(() => {
    window.location.href = 'index.html';
  }, 700);
}

/* =====================================================
   MOT DE PASSE OUBLIÉ
   ===================================================== */

function handleForgotPassword(event) {
  if (event && event.preventDefault) event.preventDefault();

  const emailEl = document.getElementById('forgot-email');
  const message = document.getElementById('forgot-message');

  if (!emailEl || !message) return;

  const email = (emailEl.value || '').trim().toLowerCase();
  message.textContent = '';

  if (!email) {
    message.textContent = 'Veuillez saisir votre adresse e-mail.';
    emailEl.focus();
    return;
  }

  const users = getUsers();
  const user = users.find(u => u.email === email);

  if (!user) {
    message.textContent = 'Aucun compte trouvé avec cette adresse e-mail.';
    return;
  }

  try {
    localStorage.setItem(RESET_EMAIL_KEY, email);
  } catch (e) {
    console.error('Impossible de sauvegarder reset email', e);
  }

  message.textContent = 'Adresse trouvée. Vous pouvez créer un nouveau mot de passe.';

  setTimeout(() => {
    window.location.href = 'nouveau-mot-de-passe.html';
  }, 1000);
}

/* =====================================================
   NOUVEAU MOT DE PASSE
   ===================================================== */

function handleResetPassword(event) {
  if (event && event.preventDefault) event.preventDefault();

  const passwordEl = document.getElementById('reset-password');
  const confirmEl = document.getElementById('reset-confirm');
  const message = document.getElementById('reset-message');

  if (!passwordEl || !confirmEl || !message) return;

  const password = passwordEl.value || '';
  const confirm = confirmEl.value || '';

  message.textContent = '';

  const email = localStorage.getItem(RESET_EMAIL_KEY);

  if (!email) {
    message.textContent = 'Aucune demande de réinitialisation trouvée.';
    return;
  }

  if (password.length < 8) {
    message.textContent = 'Le mot de passe doit contenir au moins 8 caractères.';
    return;
  }

  if (password !== confirm) {
    message.textContent = 'Les mots de passe ne correspondent pas.';
    return;
  }

  const users = getUsers();
  const index = users.findIndex(u => u.email === email);

  if (index === -1) {
    message.textContent = 'Utilisateur introuvable.';
    return;
  }

  users[index].password = password;
  saveUsers(users);

  localStorage.removeItem(RESET_EMAIL_KEY);

  message.textContent = 'Mot de passe modifié avec succès !';

  setTimeout(() => {
    window.location.href = 'connexion.html';
  }, 1200);
}

/* =====================================================
   PROFIL
   ===================================================== */

function loadProfile() {
  const data = localStorage.getItem(CURRENT_USER_KEY);

  if (!data) {
    window.location.href = 'connexion.html';
    return;
  }

  let user;
  try {
    user = JSON.parse(data);
  } catch (e) {
    console.error('Erreur parse current user', e);
    window.location.href = 'connexion.html';
    return;
  }

  const name = document.getElementById('profile-name');
  const email = document.getElementById('profile-email');
  const phone = document.getElementById('profile-phone');

  if (name) name.value = user.name || '';
  if (email) email.value = user.email || '';
  if (phone) phone.value = user.phone || '';
}

/* =====================================================
   MODIFICATION DU PROFIL
   ===================================================== */

function handleProfileUpdate(event) {
  if (event && event.preventDefault) event.preventDefault();

  const data = localStorage.getItem(CURRENT_USER_KEY);
  if (!data) {
    window.location.href = 'connexion.html';
    return;
  }

  let currentUser;
  try {
    currentUser = JSON.parse(data);
  } catch (e) {
    console.error('Erreur parse current user', e);
    window.location.href = 'connexion.html';
    return;
  }

  const name = document.getElementById('profile-name')?.value.trim() || '';
  const phone = document.getElementById('profile-phone')?.value.trim() || '';
  const message = document.getElementById('profile-message');

  if (!message) return;

  const users = getUsers();
  const index = users.findIndex(u => u.id === currentUser.id);

  if (index === -1) {
    message.textContent = 'Utilisateur introuvable.';
    return;
  }

  users[index].name = name;
  users[index].phone = phone;

  saveUsers(users);

  try {
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(users[index]));
  } catch (e) {
    console.error('Impossible de mettre à jour current user', e);
  }

  message.textContent = 'Profil mis à jour avec succès !';
}

/* =====================================================
   DÉCONNEXION
   ===================================================== */

function logout() {
  try {
    localStorage.removeItem(CURRENT_USER_KEY);
  } catch (e) {
    console.error('Erreur lors de la suppression du current user', e);
  }
  window.location.href = 'connexion.html';
}

/* =====================================================
   INITIALISATION
   ===================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const registerForm = document.getElementById('register-form');
  if (registerForm) registerForm.addEventListener('submit', handleRegister);

  const loginForm = document.getElementById('login-form');
  if (loginForm) loginForm.addEventListener('submit', handleLogin);

  const forgotForm = document.getElementById('forgot-form');
  if (forgotForm) forgotForm.addEventListener('submit', handleForgotPassword);

  const resetForm = document.getElementById('reset-form');
  if (resetForm) resetForm.addEventListener('submit', handleResetPassword);

  const profileForm = document.getElementById('profile-form');
  if (profileForm) {
    loadProfile();
    profileForm.addEventListener('submit', handleProfileUpdate);
  }

  const registerPassword = document.getElementById('register-password');
  if (registerPassword) registerPassword.addEventListener('input', () => checkPasswordStrength(registerPassword));

  const resetPassword = document.getElementById('reset-password');
  if (resetPassword) resetPassword.addEventListener('input', () => checkPasswordStrength(resetPassword));
});
