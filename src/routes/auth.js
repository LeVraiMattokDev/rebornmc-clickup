const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const authMiddleware = require('../middleware/auth');

const COLORS = ['#7C3AED', '#2563EB', '#DC2626', '#D97706', '#16A34A', '#0891B2', '#DB2777'];

router.post('/register', (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Tous les champs sont requis' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Le mot de passe doit faire au moins 6 caractères' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(email, username);
  if (existing) {
    return res.status(409).json({ error: 'Email ou nom d\'utilisateur déjà utilisé' });
  }

  const hashedPassword = bcrypt.hashSync(password, 10);
  const id = uuidv4();
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];

  db.prepare('INSERT INTO users (id, username, email, password, color) VALUES (?, ?, ?, ?, ?)').run(id, username, email, hashedPassword, color);

  const token = jwt.sign({ id, username, email }, process.env.JWT_SECRET || 'rebornmc_secret_key', { expiresIn: '30d' });
  res.json({ token, user: { id, username, email, color } });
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
