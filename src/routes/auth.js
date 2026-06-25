const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const authMiddleware = require('../middleware/auth');

const COLORS = ['#7C3AED', '#2563EB', '#DC2626', '#D97706', '#16A34A', '#0891B2', '#DB2777'];

// Indique si le setup initial est nécessaire (aucun utilisateur)
router.get('/setup-status', (req, res) => {
  const count = db.prepare('SELECT COUNT(*) as n FROM users').get();
  res.json({ needsSetup: count.n === 0 });
});

// Création du compte administrateur initial — bloqué si un utilisateur existe déjà
router.post('/setup', (req, res) => {
  const count = db.prepare('SELECT COUNT(*) as n FROM users').get();
  if (count.n > 0) {
    return res.status(403).json({ error: 'Configuration déjà effectuée' });
  }

  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Tous les champs sont requis' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Le mot de passe doit faire au moins 6 caractères' });
  }

  const hashedPassword = bcrypt.hashSync(password, 10);
  const id = uuidv4();

  db.prepare('INSERT INTO users (id, username, email, password, color, role) VALUES (?, ?, ?, ?, ?, ?)').run(
    id, username, email, hashedPassword, '#7C3AED', 'admin'
  );

  const token = jwt.sign({ id, username, email }, process.env.JWT_SECRET || 'rebornmc_secret_key', { expiresIn: '30d' });
  res.json({ token, user: { id, username, email, color: '#7C3AED', role: 'admin' } });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email et mot de passe requis' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Email ou mot de passe incorrect' });
  }

  const token = jwt.sign(
    { id: user.id, username: user.username, email: user.email },
    process.env.JWT_SECRET || 'rebornmc_secret_key',
    { expiresIn: '30d' }
  );
  res.json({ token, user: { id: user.id, username: user.username, email: user.email, color: user.color, role: user.role } });
});

router.get('/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT id, username, email, color, role, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json(user);
});

router.get('/users', authMiddleware, (req, res) => {
  const users = db.prepare('SELECT id, username, email, color FROM users').all();
  res.json(users);
});

module.exports = router;
