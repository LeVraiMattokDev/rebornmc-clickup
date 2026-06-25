const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const authMiddleware = require('../middleware/auth');

router.use(authMiddleware);

router.get('/', (req, res) => {
  const projects = db.prepare(`
    SELECT p.*, u.username as owner_name,
      (SELECT COUNT(*) FROM tasks WHERE project_id = p.id) as task_count,
      (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'done') as done_count
    FROM projects p
    LEFT JOIN users u ON p.owner_id = u.id
    WHERE p.owner_id = ?
      OR p.id IN (SELECT project_id FROM project_members WHERE user_id = ?)
    ORDER BY p.created_at DESC
  `).all(req.user.id, req.user.id);
  res.json(projects);
});

router.post('/', (req, res) => {
  const { name, description, color, icon, discord_webhook } = req.body;
  if (!name) return res.status(400).json({ error: 'Nom du projet requis' });

  const id = uuidv4();
  db.prepare('INSERT INTO projects (id, name, description, color, icon, owner_id, discord_webhook) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id, name, description || '', color || '#7C3AED', icon || '🎮', req.user.id, discord_webhook || null
  );

  // Create default lists
  const defaultLists = ['À faire', 'En cours', 'En révision', 'Terminé'];
  defaultLists.forEach((listName, i) => {
    db.prepare('INSERT INTO lists (id, name, project_id, position) VALUES (?, ?, ?, ?)').run(uuidv4(), listName, id, i);
  });

  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  res.status(201).json(project);
});

router.get('/:id', (req, res) => {
  const project = db.prepare(`
    SELECT p.*, u.username as owner_name
    FROM projects p
    LEFT JOIN users u ON p.owner_id = u.id
    WHERE p.id = ?
  `).get(req.params.id);

  if (!project) return res.status(404).json({ error: 'Projet introuvable' });

  const members = db.prepare(`
    SELECT u.id, u.username, u.email, u.color, pm.role
    FROM project_members pm
    JOIN users u ON pm.user_id = u.id
    WHERE pm.project_id = ?
  `).all(req.params.id);

  const lists = db.prepare('SELECT * FROM lists WHERE project_id = ? ORDER BY position').all(req.params.id);

  res.json({ ...project, members, lists });
});

router.put('/:id', (req, res) => {
  const { name, description, color, icon, discord_webhook } = req.body;
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND owner_id = ?').get(req.params.id, req.user.id);
  if (!project) return res.status(403).json({ error: 'Non autorisé' });

  db.prepare('UPDATE projects SET name = ?, description = ?, color = ?, icon = ?, discord_webhook = ? WHERE id = ?').run(
    name || project.name,
    description !== undefined ? description : project.description,
    color || project.color,
    icon || project.icon,
    discord_webhook !== undefined ? discord_webhook : project.discord_webhook,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  res.json(updated);
});

router.delete('/:id', (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND owner_id = ?').get(req.params.id, req.user.id);
  if (!project) return res.status(403).json({ error: 'Non autorisé' });
  db.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

router.post('/:id/members', (req, res) => {
  const { user_id, role } = req.body;
  const project = db.prepare('SELECT * FROM projects WHERE id = ? AND owner_id = ?').get(req.params.id, req.user.id);
  if (!project) return res.status(403).json({ error: 'Non autorisé' });

  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(user_id);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });

  db.prepare('INSERT OR REPLACE INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)').run(req.params.id, user_id, role || 'member');
  res.json({ success: true });
});

router.get('/:id/activity', (req, res) => {
  const logs = db.prepare(`
    SELECT al.*, u.username, u.color
    FROM activity_log al
    LEFT JOIN users u ON al.user_id = u.id
    WHERE al.project_id = ?
    ORDER BY al.created_at DESC
    LIMIT 50
  `).all(req.params.id);
  res.json(logs);
});

module.exports = router;
