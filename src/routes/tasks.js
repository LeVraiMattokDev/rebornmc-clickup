const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const authMiddleware = require('../middleware/auth');
const { sendDiscordWebhook, buildTaskEmbed } = require('../utils/discord');

router.use(authMiddleware);

function getTaskWithDetails(taskId) {
  return db.prepare(`
    SELECT t.*,
      u.username as assignee_username, u.color as assignee_color,
      c.username as creator_username,
      p.name as project_name, p.icon as project_icon, p.discord_webhook,
      l.name as list_name
    FROM tasks t
    LEFT JOIN users u ON t.assignee_id = u.id
    LEFT JOIN users c ON t.creator_id = c.id
    LEFT JOIN projects p ON t.project_id = p.id
    LEFT JOIN lists l ON t.list_id = l.id
    WHERE t.id = ?
  `).get(taskId);
}

function logActivity(projectId, taskId, userId, action, details) {
  db.prepare('INSERT INTO activity_log (id, project_id, task_id, user_id, action, details) VALUES (?, ?, ?, ?, ?, ?)').run(
    uuidv4(), projectId, taskId, userId, action, JSON.stringify(details)
  );
}

// Tasks assigned to current user across all their projects
router.get('/assigned', (req, res) => {
  const tasks = db.prepare(`
    SELECT t.*, p.name as project_name, p.icon as project_icon,
      u.username as assignee_username, u.color as assignee_color
    FROM tasks t
    JOIN projects p ON t.project_id = p.id
    LEFT JOIN users u ON t.assignee_id = u.id
    WHERE t.assignee_id = ?
      AND t.status != 'done'
    ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC
    LIMIT 10
  `).all(req.user.id);
  res.json(tasks);
});

router.get('/project/:projectId', (req, res) => {
  const { status, priority, assignee, search } = req.query;
  let query = `
    SELECT t.*,
      u.username as assignee_username, u.color as assignee_color,
      c.username as creator_username,
      l.name as list_name
    FROM tasks t
    LEFT JOIN users u ON t.assignee_id = u.id
    LEFT JOIN users c ON t.creator_id = c.id
    LEFT JOIN lists l ON t.list_id = l.id
    WHERE t.project_id = ?
  `;
  const params = [req.params.projectId];

  if (status) { query += ' AND t.status = ?'; params.push(status); }
  if (priority) { query += ' AND t.priority = ?'; params.push(priority); }
  if (assignee) { query += ' AND t.assignee_id = ?'; params.push(assignee); }
  if (search) { query += ' AND (t.title LIKE ? OR t.description LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }

  query += ' ORDER BY t.position ASC, t.created_at DESC';
  const tasks = db.prepare(query).all(...params);
  res.json(tasks);
});

router.post('/project/:projectId', async (req, res) => {
  const { title, description, status, priority, assignee_id, due_date, tags, list_id, cover_color } = req.body;
  if (!title) return res.status(400).json({ error: 'Titre requis' });

  const maxPos = db.prepare('SELECT MAX(position) as max FROM tasks WHERE project_id = ? AND status = ?').get(req.params.projectId, status || 'todo');
  const position = (maxPos?.max || 0) + 1;

  const id = uuidv4();
  db.prepare(`
    INSERT INTO tasks (id, title, description, status, priority, project_id, list_id, assignee_id, creator_id, due_date, position, tags, cover_color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, title, description || '', status || 'todo', priority || 'medium', req.params.projectId, list_id || null, assignee_id || null, req.user.id, due_date || null, position, JSON.stringify(tags || []), cover_color || null);

  const task = getTaskWithDetails(id);
  const actor = db.prepare('SELECT username FROM users WHERE id = ?').get(req.user.id);

  logActivity(req.params.projectId, id, req.user.id, 'created', { title });

  if (task?.discord_webhook) {
    const embed = buildTaskEmbed('created', task, actor);
    await sendDiscordWebhook(task.discord_webhook, embed);
  }

  req.app.get('io').to(`project:${req.params.projectId}`).emit('task:created', task);
  res.status(201).json(task);
});

router.get('/:id', (req, res) => {
  const task = getTaskWithDetails(req.params.id);
  if (!task) return res.status(404).json({ error: 'Tâche introuvable' });
  const comments = db.prepare(`
    SELECT c.*, u.username, u.color FROM comments c
    JOIN users u ON c.user_id = u.id
    WHERE c.task_id = ? ORDER BY c.created_at ASC
  `).all(req.params.id);
  res.json({ ...task, comments });
});

router.put('/:id', async (req, res) => {
  const task = getTaskWithDetails(req.params.id);
  if (!task) return res.status(404).json({ error: 'Tâche introuvable' });

  const { title, description, status, priority, assignee_id, due_date, tags, cover_color } = req.body;
  const oldStatus = task.status;
  const oldPriority = task.priority;

  db.prepare(`
    UPDATE tasks SET
      title = ?, description = ?, status = ?, priority = ?,
      assignee_id = ?, due_date = ?, tags = ?, cover_color = ?
    WHERE id = ?
  `).run(
    title !== undefined ? title : task.title,
    description !== undefined ? description : task.description,
    status || task.status,
    priority || task.priority,
    assignee_id !== undefined ? assignee_id : task.assignee_id,
    due_date !== undefined ? due_date : task.due_date,
    tags !== undefined ? JSON.stringify(tags) : task.tags,
    cover_color !== undefined ? cover_color : task.cover_color,
    req.params.id
  );

  const updated = getTaskWithDetails(req.params.id);
  const actor = db.prepare('SELECT username FROM users WHERE id = ?').get(req.user.id);

  let action = 'updated';
  const extra = {};

  if (status && status !== oldStatus) {
    action = status === 'done' ? 'completed' : 'status_changed';
    extra.old_status = oldStatus;
    extra.new_status = status;
    logActivity(task.project_id, task.id, req.user.id, 'status_changed', { old: oldStatus, new: status });
  } else if (priority && priority !== oldPriority) {
    action = 'priority_changed';
    logActivity(task.project_id, task.id, req.user.id, 'priority_changed', { old: oldPriority, new: priority });
  } else {
    logActivity(task.project_id, task.id, req.user.id, 'updated', { title: updated.title });
  }

  if (updated?.discord_webhook) {
    const embed = buildTaskEmbed(action, updated, actor, extra);
    await sendDiscordWebhook(updated.discord_webhook, embed);
  }

  req.app.get('io').to(`project:${task.project_id}`).emit('task:updated', updated);
  res.json(updated);
});

router.patch('/:id/position', (req, res) => {
  const { position, status } = req.body;
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
  if (!task) return res.status(404).json({ error: 'Tâche introuvable' });

  db.prepare('UPDATE tasks SET position = ?, status = ? WHERE id = ?').run(position, status || task.status, req.params.id);
  const updated = getTaskWithDetails(req.params.id);
  req.app.get('io').to(`project:${task.project_id}`).emit('task:moved', updated);
  res.json(updated);
});

router.delete('/:id', async (req, res) => {
  const task = getTaskWithDetails(req.params.id);
  if (!task) return res.status(404).json({ error: 'Tâche introuvable' });

  const actor = db.prepare('SELECT username FROM users WHERE id = ?').get(req.user.id);
  const webhookUrl = task.discord_webhook;
  const projectId = task.project_id;

  db.prepare('DELETE FROM tasks WHERE id = ?').run(req.params.id);
  logActivity(projectId, req.params.id, req.user.id, 'deleted', { title: task.title });

  if (webhookUrl) {
    const embed = buildTaskEmbed('deleted', task, actor);
    await sendDiscordWebhook(webhookUrl, embed);
  }

  req.app.get('io').to(`project:${projectId}`).emit('task:deleted', { id: req.params.id });
  res.json({ success: true });
});

router.post('/:id/comments', async (req, res) => {
  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'Contenu requis' });

  const task = getTaskWithDetails(req.params.id);
  if (!task) return res.status(404).json({ error: 'Tâche introuvable' });

  const id = uuidv4();
  db.prepare('INSERT INTO comments (id, task_id, user_id, content) VALUES (?, ?, ?, ?)').run(id, req.params.id, req.user.id, content);

  const comment = db.prepare(`
    SELECT c.*, u.username, u.color FROM comments c
    JOIN users u ON c.user_id = u.id WHERE c.id = ?
  `).get(id);

  const actor = db.prepare('SELECT username FROM users WHERE id = ?').get(req.user.id);
  logActivity(task.project_id, task.id, req.user.id, 'commented', { content: content.substring(0, 100) });

  if (task.discord_webhook) {
    const embed = buildTaskEmbed('commented', task, actor, { comment: content });
    await sendDiscordWebhook(task.discord_webhook, embed);
  }

  req.app.get('io').to(`project:${task.project_id}`).emit('comment:added', { taskId: req.params.id, comment });
  res.status(201).json(comment);
});

router.delete('/:taskId/comments/:commentId', (req, res) => {
  const comment = db.prepare('SELECT * FROM comments WHERE id = ? AND user_id = ?').get(req.params.commentId, req.user.id);
  if (!comment) return res.status(403).json({ error: 'Non autorisé' });
  db.prepare('DELETE FROM comments WHERE id = ?').run(req.params.commentId);
  const task = db.prepare('SELECT project_id FROM tasks WHERE id = ?').get(req.params.taskId);
  if (task) req.app.get('io').to(`project:${task.project_id}`).emit('comment:deleted', { taskId: req.params.taskId, commentId: req.params.commentId });
  res.json({ success: true });
});

module.exports = router;
