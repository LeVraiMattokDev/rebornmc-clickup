const axios = require('axios');

const PRIORITY_COLORS = {
  urgent: 0xFF0000,
  high: 0xFF6B00,
  medium: 0xFFD700,
  low: 0x00B4D8,
};

const STATUS_EMOJIS = {
  todo: '📋',
  in_progress: '⚡',
  in_review: '🔍',
  done: '✅',
};

const PRIORITY_EMOJIS = {
  urgent: '🔴',
  high: '🟠',
  medium: '🟡',
  low: '🔵',
};

const ACTION_COLORS = {
  created: 0x7C3AED,
  updated: 0x2563EB,
  deleted: 0xDC2626,
  completed: 0x16A34A,
  assigned: 0xD97706,
  commented: 0x0891B2,
};

async function sendDiscordWebhook(webhookUrl, embed) {
  if (!webhookUrl) return;
  try {
    await axios.post(webhookUrl, { embeds: [embed] }, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 5000,
    });
  } catch (err) {
    console.error('[Discord Webhook] Failed to send:', err.message);
  }
}

function buildTaskEmbed(action, task, actor, extra = {}) {
  const statusEmoji = STATUS_EMOJIS[task.status] || '📋';
  const priorityEmoji = PRIORITY_EMOJIS[task.priority] || '🟡';
  const color = action === 'completed' ? ACTION_COLORS.completed : ACTION_COLORS[action] || 0x7C3AED;

  const actionLabels = {
    created: '✨ Tâche créée',
    updated: '✏️ Tâche modifiée',
    deleted: '🗑️ Tâche supprimée',
    completed: '✅ Tâche complétée',
    assigned: '👤 Tâche assignée',
    commented: '💬 Nouveau commentaire',
    status_changed: '🔄 Statut modifié',
    priority_changed: '⚠️ Priorité modifiée',
  };

  const embed = {
    title: `${actionLabels[action] || action} — ${task.title}`,
    color,
    timestamp: new Date().toISOString(),
    footer: {
      text: 'RebornMC Task Manager',
      icon_url: 'https://i.imgur.com/4M4SxiJ.png',
    },
    fields: [],
  };

  if (task.status && action !== 'deleted') {
    embed.fields.push({
      name: 'Statut',
      value: `${statusEmoji} ${formatStatus(task.status)}`,
      inline: true,
    });
  }

  if (task.priority && action !== 'deleted') {
    embed.fields.push({
      name: 'Priorité',
      value: `${priorityEmoji} ${formatPriority(task.priority)}`,
      inline: true,
    });
  }

  if (actor) {
    embed.fields.push({
      name: 'Par',
      value: `👤 ${actor.username}`,
      inline: true,
    });
  }

  if (task.assignee_username && action !== 'deleted') {
    embed.fields.push({
      name: 'Assigné à',
      value: `👤 ${task.assignee_username}`,
      inline: true,
    });
  }

  if (task.due_date && action !== 'deleted') {
    embed.fields.push({
      name: 'Échéance',
      value: `📅 ${new Date(task.due_date).toLocaleDateString('fr-FR')}`,
      inline: true,
    });
  }

  if (extra.old_status && extra.new_status) {
    embed.fields.push({
      name: 'Changement de statut',
      value: `${STATUS_EMOJIS[extra.old_status] || '📋'} ${formatStatus(extra.old_status)} → ${STATUS_EMOJIS[extra.new_status] || '📋'} ${formatStatus(extra.new_status)}`,
      inline: false,
    });
  }

  if (extra.comment) {
    embed.fields.push({
      name: 'Commentaire',
      value: extra.comment.length > 200 ? extra.comment.substring(0, 200) + '...' : extra.comment,
      inline: false,
    });
  }

  if (task.project_name) {
    embed.fields.push({
      name: 'Projet',
      value: `${task.project_icon || '🎮'} ${task.project_name}`,
      inline: true,
    });
  }

  return embed;
}

function formatStatus(status) {
  const labels = {
    todo: 'À faire',
    in_progress: 'En cours',
    in_review: 'En révision',
    done: 'Terminé',
  };
  return labels[status] || status;
}

function formatPriority(priority) {
  const labels = {
    urgent: 'Urgent',
    high: 'Haute',
    medium: 'Moyenne',
    low: 'Basse',
  };
  return labels[priority] || priority;
}

module.exports = { sendDiscordWebhook, buildTaskEmbed };
