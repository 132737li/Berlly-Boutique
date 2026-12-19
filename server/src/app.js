const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const config = require('./config');
const { notFound, errorHandler } = require('./middleware/errors');

function createApp() {
  const app = express();

  app.set('trust proxy', 1); // derrière le proxy de Render : IP réelle pour la limitation de débit
  app.disable('x-powered-by');

  // HTTPS obligatoire en production : tout accès en http:// est redirigé (sauf le test de santé de l'hébergeur)
  if (config.isProd) {
    app.use((req, res, next) => {
      if (req.secure || req.path === '/api/health') return next();
      if (req.method === 'GET' || req.method === 'HEAD') return res.redirect(308, `https://${req.headers.host}${req.originalUrl}`);
      return res.status(403).json({ message: 'Connexion sécurisée (HTTPS) obligatoire.' });
    });
  }

  app.use(helmet({
    hsts: { maxAge: 31536000, includeSubDomains: true }, // le navigateur n'essaiera plus jamais le http:// pendant 1 an
  }));
  app.use(
    cors({
      origin(origin, callback) {
        // Sans en-tête Origin (curl, tests) ou depuis un site autorisé
        if (!origin || config.clientOrigins.includes(origin)) return callback(null, true);
        callback(null, false);
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Device-Id'],
      maxAge: 86400,
    })
  );
  app.use(express.json({ limit: '400kb' })); // la plus grosse requête légitime est une photo de profil (300 Ko max)

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/human', require('./routes/human'));
  app.use('/api/products', require('./routes/products'));
  app.use('/api/assistant', require('./routes/assistant'));
  app.use('/api/orders', require('./routes/orders'));
  app.use('/api/notices', require('./routes/notices'));
  app.use('/api/account', require('./routes/account'));
  app.use('/api/reviews', require('./routes/reviews'));
  app.use('/api/admin', require('./routes/admin'));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
