/* ===== STATE ===== */
let currentUser = null;
let currentProject = null;
let allTasks = [];
let allUsers = [];
let currentTags = [];
let editingTaskId = null;
let currentProjectView = 'board';
let socket = null;
let sidebarCollapsed = false;

const STATUS_CONFIG = {
  todo:        { label: 'À faire',     emoji: '📋', color: '#64748b', dot: '#64748b' },
  in_progress: { label: 'En cours',    emoji: '⚡', color: '#2563EB', dot: '#3b82f6' },
  in_review:   { label: 'En révision', emoji: '🔍', color: '#D97706', dot: '#f59e0b' },
  done:        { label: 'Terminé',     emoji: '✅', color: '#16A34A', dot: '#22c55e' },
};

const PRIORITY_CONFIG = {
  urgent: { label: 'Urgent',  emoji: '🔴' },
  high:   { label: 'Haute',   emoji: '🟠' },
  medium: { label: 'Moyenne', emoji: '🟡' },
  low:    { label: 'Basse',   emoji: '🔵' },
};

/* ===== INIT ===== */
window.addEventListener('DOMContentLoaded', async () => {
  const token = localStorage.getItem('rbmc_token');
  if (token) {
    try {
      currentUser = await API.me();
      initApp();
      return;
    } catch {
      localStorage.removeItem('rbmc_token');
    }
  }
  // Check if first launch
  const { needsSetup } = await API.setupStatus();
  if (needsSetup) {
    showSetupScreen();
  } else {
    showAuthScreen();
  }
});

function showSetupScreen() {
  document.getElementById('setup-screen').classList.remove('hidden');
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app').classList.add('hidden');
}

function showAuthScreen() {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('setup-screen').classList.add('hidden');
  document.getElementById('app').classList.add('hidden');
}

async function initApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');

  // Set user avatar
  const av = document.getElementById('sidebar-avatar');
  av.textContent = currentUser.username[0].toUpperCase();
  av.style.background = currentUser.color || '#7C3AED';
  document.getElementById('sidebar-username').textContent = currentUser.username;

  allUsers = await API.getUsers();
  initSocket();
  await loadProjects();
  showView('home');
}

function initSocket() {
  socket = io();
  socket.on('task:created', (task) => {
    if (task.project_id === currentProject?.id) {
      allTasks.push(task);
      renderCurrentView();
      showToast(`✨ Nouvelle tâche : ${task.title}`, 'info');
    }
  });
  socket.on('task:updated', (task) => {
    if (task.project_id === currentProject?.id) {
      allTasks = allTasks.map(t => t.id === task.id ? task : t);
      renderCurrentView();
    }
  });
  socket.on('task:deleted', ({ id }) => {
    allTasks = allTasks.filter(t => t.id !== id);
    renderCurrentView();
    closeModal('task-modal');
  });
  socket.on('task:moved', (task) => {
    if (task.project_id === currentProject?.id) {
      allTasks = allTasks.map(t => t.id === task.id ? task : t);
      renderCurrentView();
    }
  });
  socket.on('comment:added', ({ taskId, comment }) => {
    if (editingTaskId === taskId) renderComments(taskId);
  });
}

/* ===== AUTH ===== */
async function handleSetup(e) {
  e.preventDefault();
  const username = document.getElementById('setup-username').value;
  const email = document.getElementById('setup-email').value;
  const password = document.getElementById('setup-password').value;
  const errEl = document.getElementById('setup-error');
  errEl.textContent = '';
  try {
    const res = await API.setup(username, email, password);
    localStorage.setItem('rbmc_token', res.token);
    currentUser = res.user;
    document.getElementById('setup-screen').classList.add('hidden');
    initApp();
  } catch (err) {
    errEl.textContent = err.message;
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';
  try {
    const res = await API.login(email, password);
    localStorage.setItem('rbmc_token', res.token);
    currentUser = res.user;
    document.getElementById('auth-screen').classList.add('hidden');
    initApp();
  } catch (err) {
    errEl.textContent = err.message;
  }
}

function logout() {
  localStorage.removeItem('rbmc_token');
  currentUser = null;
  currentProject = null;
  socket?.disconnect();
  showAuthScreen();
}

/* ===== VIEWS ===== */
function showView(view) {
  document.querySelectorAll('.view').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));

  if (view === 'home') {
    document.getElementById('view-home').classList.remove('hidden');
    renderDashboard();
  } else if (view === 'settings') {
    document.getElementById('view-settings').classList.remove('hidden');
    renderSettings();
  } else if (view === 'project' && currentProject) {
    document.getElementById('view-project').classList.remove('hidden');
  }
}

function toggleSidebar() {
  sidebarCollapsed = !sidebarCollapsed;
  document.getElementById('sidebar').classList.toggle('collapsed', sidebarCollapsed);
}

function toggleUserMenu() {
  document.getElementById('user-menu').classList.toggle('hidden');
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.sidebar-footer')) {
    document.getElementById('user-menu').classList.add('hidden');
  }
});

/* ===== PROJECTS ===== */
async function loadProjects() {
  const projects = await API.getProjects().catch(() => []);
  renderProjectList(projects);
  return projects;
}

function renderProjectList(projects) {
  const el = document.getElementById('project-list');
  el.innerHTML = '';
  if (!projects.length) {
    el.innerHTML = '<div style="padding:8px 10px;font-size:12px;color:var(--text-3)">Aucun projet</div>';
    return;
  }
  projects.forEach(p => {
    const item = document.createElement('div');
    item.className = `project-nav-item${currentProject?.id === p.id ? ' active' : ''}`;
    item.dataset.id = p.id;
    item.innerHTML = `<span class="project-nav-icon">${p.icon || '🎮'}</span>
      <span class="nav-label" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(p.name)}</span>
      <span style="font-size:11px;color:var(--text-3)" class="nav-label">${p.task_count || 0}</span>`;
    item.onclick = () => openProject(p.id);
    el.appendChild(item);
  });
}

async function openProject(id) {
  if (currentProject?.id !== id && socket) {
    if (currentProject) socket.emit('leave:project', currentProject.id);
    socket.emit('join:project', id);
  }
  try {
    currentProject = await API.getProject(id);
    allTasks = await API.getTasks(id);

    document.getElementById('project-title').textContent = currentProject.name;
    document.getElementById('project-icon').textContent = currentProject.icon || '🎮';

    populateAssigneeFilter();
    setProjectView(currentProjectView);
    showView('project');

    document.querySelectorAll('.project-nav-item').forEach(el => {
      el.classList.toggle('active', el.dataset.id === id);
    });
  } catch (err) {
    showToast('Erreur lors du chargement du projet', 'error');
  }
}

function openProjectModal() {
  document.getElementById('project-name').value = '';
  document.getElementById('project-description').value = '';
  document.getElementById('project-webhook').value = '';
  document.getElementById('project-color').value = '#7C3AED';
  document.querySelectorAll('.icon-opt').forEach(el => el.classList.remove('selected'));
  document.querySelector('.icon-opt').classList.add('selected');
  document.getElementById('project-modal').classList.remove('hidden');
}

async function saveProject() {
  const name = document.getElementById('project-name').value.trim();
  if (!name) return showToast('Nom du projet requis', 'error');

  const icon = document.querySelector('.icon-opt.selected')?.textContent || '🎮';
  const color = document.getElementById('project-color').value;
  const description = document.getElementById('project-description').value.trim();
  const discord_webhook = document.getElementById('project-webhook').value.trim() || null;

  try {
    const project = await API.createProject({ name, description, color, icon, discord_webhook });
    closeModal('project-modal');
    await loadProjects();
    await openProject(project.id);
    showToast(`Projet "${name}" créé !`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openProjectSettingsModal() {
  if (!currentProject) return;
  document.getElementById('ps-name').value = currentProject.name;
  document.getElementById('ps-description').value = currentProject.description || '';
  document.getElementById('ps-webhook').value = currentProject.discord_webhook || '';
  document.getElementById('project-settings-modal').classList.remove('hidden');
}

async function updateProject() {
  const name = document.getElementById('ps-name').value.trim();
  const description = document.getElementById('ps-description').value.trim();
  const discord_webhook = document.getElementById('ps-webhook').value.trim() || null;

  try {
    currentProject = await API.updateProject(currentProject.id, { name, description, discord_webhook });
    document.getElementById('project-title').textContent = currentProject.name;
    closeModal('project-settings-modal');
    await loadProjects();
    showToast('Projet mis à jour', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteProject() {
  if (!confirm(`Supprimer le projet "${currentProject.name}" ? Cette action est irréversible.`)) return;
  try {
    await API.deleteProject(currentProject.id);
    currentProject = null;
    allTasks = [];
    await loadProjects();
    showView('home');
    closeModal('project-settings-modal');
    showToast('Projet supprimé', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function selectIcon(el) {
  document.querySelectorAll('.icon-opt').forEach(e => e.classList.remove('selected'));
  el.classList.add('selected');
}

function setProjectColor(color) {
  document.getElementById('project-color').value = color;
}

/* ===== VIEWS SWITCHER ===== */
function setProjectView(view) {
  currentProjectView = view;
  document.getElementById('btn-board').classList.toggle('active', view === 'board');
  document.getElementById('btn-list').classList.toggle('active', view === 'list');
  document.getElementById('board-view').classList.toggle('hidden', view !== 'board');
  document.getElementById('list-view').classList.toggle('hidden', view !== 'list');
  renderCurrentView();
}

function renderCurrentView() {
  const filtered = getFilteredTasks();
  if (currentProjectView === 'board') renderBoard(filtered);
  else renderList(filtered);
}

function getFilteredTasks() {
  const search = document.getElementById('search-tasks')?.value.toLowerCase() || '';
  const priority = document.getElementById('filter-priority')?.value || '';
  const assignee = document.getElementById('filter-assignee')?.value || '';

  return allTasks.filter(t => {
    if (search && !t.title.toLowerCase().includes(search) && !(t.description || '').toLowerCase().includes(search)) return false;
    if (priority && t.priority !== priority) return false;
    if (assignee && t.assignee_id !== assignee) return false;
    return true;
  });
}

function filterTasks() {
  renderCurrentView();
}

function populateAssigneeFilter() {
  const sel = document.getElementById('filter-assignee');
  if (!sel) return;
  sel.innerHTML = '<option value="">Assigné</option>';
  allUsers.forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = u.username;
    sel.appendChild(opt);
  });
}

/* ===== BOARD ===== */
function renderBoard(tasks) {
  const container = document.getElementById('board-columns');
  container.innerHTML = '';

  Object.entries(STATUS_CONFIG).forEach(([status, cfg]) => {
    const statusTasks = tasks.filter(t => t.status === status);
    const col = document.createElement('div');
    col.className = 'board-column';
    col.dataset.status = status;

    col.innerHTML = `
      <div class="board-column-header">
        <div class="column-title-wrap">
          <div class="column-status-dot" style="background:${cfg.dot}"></div>
          <span class="column-title">${cfg.emoji} ${cfg.label}</span>
          <span class="column-count">${statusTasks.length}</span>
        </div>
        <button class="column-add-btn" onclick="openTaskModal('${status}')">+</button>
      </div>
      <div class="board-column-body" data-status="${status}"
        ondragover="handleDragOver(event)"
        ondragleave="handleDragLeave(event)"
        ondrop="handleDrop(event, '${status}')">
      </div>
    `;

    const body = col.querySelector('.board-column-body');
    statusTasks.sort((a, b) => a.position - b.position).forEach(task => {
      body.appendChild(createTaskCard(task));
    });

    if (!statusTasks.length) {
      body.innerHTML = `<div class="empty-state"><span class="icon">${cfg.emoji}</span><p>Aucune tâche</p></div>`;
    }

    container.appendChild(col);
  });
}

function createTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'task-card';
  card.draggable = true;
  card.dataset.id = task.id;

  const tags = JSON.parse(task.tags || '[]');
  const tagsHtml = tags.map(t => `<span class="task-tag">${escHtml(t)}</span>`).join('');
  const dueStr = task.due_date ? formatDueDate(task.due_date) : '';
  const isOverdue = task.due_date && new Date(task.due_date) < new Date() && task.status !== 'done';
  const priorityCfg = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
  const avatarHtml = task.assignee_username
    ? `<div class="task-avatar" style="background:${task.assignee_color || '#7C3AED'}" title="${escHtml(task.assignee_username)}">${task.assignee_username[0].toUpperCase()}</div>`
    : '';

  card.innerHTML = `
    ${task.cover_color ? `<div class="task-card-cover" style="background:${task.cover_color}"></div>` : ''}
    <div class="task-card-title">${escHtml(task.title)}</div>
    ${tags.length ? `<div class="task-card-tags">${tagsHtml}</div>` : ''}
    <div class="task-card-meta">
      <span class="priority-badge ${task.priority}">${priorityCfg.emoji} ${priorityCfg.label}</span>
      <div style="display:flex;align-items:center;gap:6px">
        ${dueStr ? `<span class="task-due ${isOverdue ? 'overdue' : ''}">${dueStr}</span>` : ''}
        ${avatarHtml}
      </div>
    </div>
  `;

  card.addEventListener('click', () => openTaskModal(null, task.id));
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('taskId', task.id);
    card.classList.add('dragging');
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  return card;
}

/* ===== DRAG & DROP ===== */
function handleDragOver(e) {
  e.preventDefault();
  e.currentTarget.classList.add('drag-over');
}
function handleDragLeave(e) {
  if (!e.currentTarget.contains(e.relatedTarget)) {
    e.currentTarget.classList.remove('drag-over');
  }
}
async function handleDrop(e, newStatus) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  const taskId = e.dataTransfer.getData('taskId');
  if (!taskId) return;

  const colTasks = allTasks.filter(t => t.status === newStatus && t.id !== taskId);
  const newPos = colTasks.length + 1;

  try {
    const updated = await API.moveTask(taskId, newPos, newStatus);
    allTasks = allTasks.map(t => t.id === taskId ? updated : t);
    renderCurrentView();
  } catch (err) {
    showToast('Erreur lors du déplacement', 'error');
  }
}

/* ===== LIST VIEW ===== */
function renderList(tasks) {
  const el = document.getElementById('task-list-rows');
  el.innerHTML = '';
  if (!tasks.length) {
    el.innerHTML = '<div class="empty-state"><span class="icon">📋</span><p>Aucune tâche</p></div>';
    return;
  }
  tasks.forEach(task => {
    const row = document.createElement('div');
    row.className = 'task-list-row';
    const cfg = STATUS_CONFIG[task.status];
    const pCfg = PRIORITY_CONFIG[task.priority];
    const dueStr = task.due_date ? formatDueDate(task.due_date) : '—';
    const isOverdue = task.due_date && new Date(task.due_date) < new Date() && task.status !== 'done';
    row.innerHTML = `
      <span class="task-list-title">${escHtml(task.title)}</span>
      <span><span class="status-pill ${task.status}">${cfg?.emoji || ''} ${cfg?.label || task.status}</span></span>
      <span class="priority-badge ${task.priority}">${pCfg?.emoji || ''} ${pCfg?.label || task.priority}</span>
      <span class="assignee-chip">
        ${task.assignee_username ? `<div class="task-avatar" style="background:${task.assignee_color||'#7C3AED'};width:20px;height:20px;font-size:9px">${task.assignee_username[0].toUpperCase()}</div> ${escHtml(task.assignee_username)}` : '—'}
      </span>
      <span class="${isOverdue ? 'task-due overdue' : 'task-due'}">${dueStr}</span>
    `;
    row.onclick = () => openTaskModal(null, task.id);
    el.appendChild(row);
  });
}

/* ===== TASK MODAL ===== */
async function openTaskModal(defaultStatus, taskId) {
  editingTaskId = taskId || null;
  currentTags = [];

  // Populate assignee select
  const sel = document.getElementById('task-assignee');
  sel.innerHTML = '<option value="">Non assigné</option>';
  allUsers.forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = u.username;
    sel.appendChild(opt);
  });

  // Set comment avatar
  const commentAv = document.getElementById('comment-avatar');
  if (commentAv && currentUser) {
    commentAv.textContent = currentUser.username[0].toUpperCase();
    commentAv.style.background = currentUser.color || '#7C3AED';
  }

  if (taskId) {
    // Edit mode
    try {
      const task = await API.getTask(taskId);
      document.getElementById('task-modal-title-display').textContent = 'Modifier la tâche';
      document.getElementById('task-title-input').value = task.title;
      document.getElementById('task-description').value = task.description || '';
      document.getElementById('task-status').value = task.status;
      document.getElementById('task-priority').value = task.priority;
      document.getElementById('task-assignee').value = task.assignee_id || '';
      document.getElementById('task-due-date').value = task.due_date ? task.due_date.split('T')[0] : '';

      currentTags = JSON.parse(task.tags || '[]');
      renderTagsDisplay();

      const cover = document.getElementById('task-modal-cover');
      cover.style.background = task.cover_color ? `linear-gradient(135deg, ${task.cover_color}, ${task.cover_color}88)` : '';

      document.getElementById('comments-section').classList.remove('hidden');
      renderComments(taskId, task.comments);
    } catch {
      showToast('Erreur lors du chargement', 'error');
      return;
    }
  } else {
    // Create mode
    document.getElementById('task-modal-title-display').textContent = 'Nouvelle tâche';
    document.getElementById('task-title-input').value = '';
    document.getElementById('task-description').value = '';
    document.getElementById('task-status').value = defaultStatus || 'todo';
    document.getElementById('task-priority').value = 'medium';
    document.getElementById('task-assignee').value = '';
    document.getElementById('task-due-date').value = '';
    document.getElementById('task-modal-cover').style.background = '';
    document.getElementById('comments-section').classList.add('hidden');
    currentTags = [];
    renderTagsDisplay();
  }

  document.getElementById('task-modal').classList.remove('hidden');
  document.getElementById('task-title-input').focus();
}

async function saveTask() {
  const title = document.getElementById('task-title-input').value.trim();
  if (!title) return showToast('Titre requis', 'error');

  const data = {
    title,
    description: document.getElementById('task-description').value.trim(),
    status: document.getElementById('task-status').value,
    priority: document.getElementById('task-priority').value,
    assignee_id: document.getElementById('task-assignee').value || null,
    due_date: document.getElementById('task-due-date').value || null,
    tags: currentTags,
  };

  try {
    if (editingTaskId) {
      const updated = await API.updateTask(editingTaskId, data);
      allTasks = allTasks.map(t => t.id === editingTaskId ? updated : t);
      showToast('Tâche mise à jour', 'success');
    } else {
      const task = await API.createTask(currentProject.id, data);
      allTasks.push(task);
      showToast('Tâche créée', 'success');
    }
    renderCurrentView();
    closeModal('task-modal');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ===== TAGS ===== */
function handleTagInput(e) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const val = e.target.value.trim().replace(/,$/, '');
    if (val && !currentTags.includes(val)) {
      currentTags.push(val);
      renderTagsDisplay();
    }
    e.target.value = '';
  }
}

function renderTagsDisplay() {
  const el = document.getElementById('tags-display');
  el.innerHTML = currentTags.map((tag, i) =>
    `<span class="tag-chip">${escHtml(tag)}<button class="tag-chip-remove" onclick="removeTag(${i})">×</button></span>`
  ).join('');
}

function removeTag(i) {
  currentTags.splice(i, 1);
  renderTagsDisplay();
}

/* ===== COMMENTS ===== */
function renderComments(taskId, comments) {
  if (!comments) {
    API.getTask(taskId).then(task => renderComments(taskId, task.comments)).catch(() => {});
    return;
  }
  const el = document.getElementById('comments-list');
  el.innerHTML = '';
  comments.forEach(c => {
    const div = document.createElement('div');
    div.className = 'comment-item';
    const isOwn = c.user_id === currentUser?.id;
    div.innerHTML = `
      <div class="activity-avatar" style="background:${c.color||'#7C3AED'}">${c.username[0].toUpperCase()}</div>
      <div class="comment-content">
        <div class="comment-header">
          <span class="comment-author">${escHtml(c.username)}</span>
          <div style="display:flex;gap:6px;align-items:center">
            <span class="comment-time">${timeAgo(c.created_at)}</span>
            ${isOwn ? `<button class="comment-delete" onclick="deleteComment('${taskId}','${c.id}')">✕</button>` : ''}
          </div>
        </div>
        <div class="comment-text">${escHtml(c.content)}</div>
      </div>
    `;
    el.appendChild(div);
  });
}

async function handleCommentSubmit(e) {
  if (e.key === 'Enter') submitComment();
}

async function submitComment() {
  const input = document.getElementById('comment-input');
  const content = input.value.trim();
  if (!content || !editingTaskId) return;
  try {
    await API.addComment(editingTaskId, content);
    input.value = '';
    const task = await API.getTask(editingTaskId);
    renderComments(editingTaskId, task.comments);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteComment(taskId, commentId) {
  try {
    await API.deleteComment(taskId, commentId);
    const task = await API.getTask(taskId);
    renderComments(taskId, task.comments);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ===== DASHBOARD ===== */
async function renderDashboard() {
  const projects = await API.getProjects().catch(() => []);
  const statsEl = document.getElementById('stats-row');

  const totalTasks = projects.reduce((s, p) => s + (p.task_count || 0), 0);
  statsEl.innerHTML = `
    <div class="stat-card">
      <div class="stat-icon">🎮</div>
      <div class="stat-value">${projects.length}</div>
      <div class="stat-label">Projets actifs</div>
    </div>
    <div class="stat-card">
      <div class="stat-icon">📋</div>
      <div class="stat-value">${totalTasks}</div>
      <div class="stat-label">Tâches totales</div>
    </div>
    <div class="stat-card">
      <div class="stat-icon">👤</div>
      <div class="stat-value">${allUsers.length}</div>
      <div class="stat-label">Membres</div>
    </div>
    <div class="stat-card">
      <div class="stat-icon">✅</div>
      <div class="stat-value">${allTasks.filter(t => t.status === 'done').length}</div>
      <div class="stat-label">Terminées</div>
    </div>
  `;

  // Recent activity from first project
  const activityEl = document.getElementById('home-activity');
  if (projects.length) {
    try {
      const logs = await API.getActivity(projects[0].id);
      activityEl.innerHTML = logs.slice(0, 10).map(l => {
        const details = JSON.parse(l.details || '{}');
        return `
          <div class="activity-item">
            <div class="activity-avatar" style="background:${l.color||'#7C3AED'}">${(l.username||'?')[0].toUpperCase()}</div>
            <div>
              <div class="activity-text"><strong>${escHtml(l.username||'?')}</strong> ${formatAction(l.action, details)}</div>
              <div class="activity-time">${timeAgo(l.created_at)}</div>
            </div>
          </div>
        `;
      }).join('') || '<p style="color:var(--text-3);font-size:13px">Aucune activité</p>';
    } catch {}
  } else {
    activityEl.innerHTML = '<div class="empty-state"><span class="icon">🎮</span><p>Créez un projet pour commencer !</p></div>';
  }
}

function formatAction(action, details) {
  const map = {
    created: `a créé la tâche <strong>${escHtml(details.title||'')}</strong>`,
    updated: `a mis à jour <strong>${escHtml(details.title||'')}</strong>`,
    deleted: `a supprimé la tâche <strong>${escHtml(details.title||'')}</strong>`,
    status_changed: `a changé le statut : ${details.old} → ${details.new}`,
    priority_changed: `a changé la priorité : ${details.old} → ${details.new}`,
    commented: `a commenté : "${escHtml((details.content||'').substring(0,60))}"`,
  };
  return map[action] || action;
}

/* ===== SETTINGS ===== */
function renderSettings() {
  const info = document.getElementById('settings-user-info');
  if (info && currentUser) {
    info.textContent = `Connecté en tant que ${currentUser.username} (${currentUser.email})`;
  }
}

function saveGlobalWebhook() {
  const url = document.getElementById('global-webhook').value.trim();
  localStorage.setItem('rbmc_global_webhook', url);
  showToast('Webhook sauvegardé localement', 'success');
}

/* ===== MODALS ===== */
function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  if (id === 'task-modal') {
    editingTaskId = null;
    currentTags = [];
  }
}

function closeModalOnOverlay(e, id) {
  if (e.target === document.getElementById(id)) closeModal(id);
}

/* ===== TOAST ===== */
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icons = { success: '✅', error: '❌', info: 'ℹ️' };
  toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span><span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 200);
  }, 3500);
}

/* ===== UTILS ===== */
function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return 'à l\'instant';
  if (s < 3600) return `il y a ${Math.floor(s/60)}m`;
  if (s < 86400) return `il y a ${Math.floor(s/3600)}h`;
  return `il y a ${Math.floor(s/86400)}j`;
}

function formatDueDate(dateStr) {
  const d = new Date(dateStr);
  return `${d.getDate()}/${d.getMonth()+1}`;
}
