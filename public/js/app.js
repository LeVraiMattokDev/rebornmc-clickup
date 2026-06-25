/* ===== STATE ===== */
let currentUser = null;
let currentProject = null;
let allTasks = [];
let allUsers = [];
let currentTags = [];
let editingTaskId = null;
let currentProjectView = 'board';
let currentView = 'dashboard';
let socket = null;

const STATUS_CONFIG = {
  todo:        { label: 'À faire',     emoji: '📋', dot: '#64748b' },
  in_progress: { label: 'En cours',    emoji: '⚡', dot: '#3b82f6' },
  in_review:   { label: 'En révision', emoji: '🔍', dot: '#f59e0b' },
  done:        { label: 'Terminé',     emoji: '✅', dot: '#22c55e' },
};

const PRIORITY_CONFIG = {
  urgent: { label: 'Urgent',  emoji: '🔴', bg: 'bg-red-500/15 text-red-400' },
  high:   { label: 'Haute',   emoji: '🟠', bg: 'bg-orange-500/15 text-orange-400' },
  medium: { label: 'Moyenne', emoji: '🟡', bg: 'bg-yellow-500/15 text-yellow-400' },
  low:    { label: 'Basse',   emoji: '🔵', bg: 'bg-blue-500/15 text-blue-400' },
};

const STATUS_PILL = {
  todo:        'bg-slate-500/15 text-slate-400',
  in_progress: 'bg-blue-500/15 text-blue-400',
  in_review:   'bg-amber-500/15 text-amber-400',
  done:        'bg-green-500/15 text-green-400',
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
  const { needsSetup } = await API.setupStatus();
  if (needsSetup) showSetupScreen();
  else showAuthScreen();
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
  document.getElementById('setup-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');

  const sidebarAv = document.getElementById('sidebar-user-avatar');
  sidebarAv.textContent = currentUser.username[0].toUpperCase();
  sidebarAv.style.background = currentUser.color || '#7C3AED';

  const topAv = document.getElementById('topbar-avatar');
  topAv.textContent = currentUser.username[0].toUpperCase();
  topAv.style.background = currentUser.color || '#7C3AED';

  document.getElementById('sidebar-username').textContent = currentUser.username;

  allUsers = await API.getUsers();
  initSocket();
  await loadProjects();
  showView('dashboard');
}

function initSocket() {
  socket = io();
  socket.on('task:created', (task) => {
    if (task.project_id === currentProject?.id) {
      if (!allTasks.some(t => t.id === task.id)) {
        allTasks.push(task);
      }
      renderCurrentView();
      if (task.creator_id !== currentUser?.id) {
        showToast(`Nouvelle tâche : ${task.title}`, 'info');
      }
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
  socket.on('comment:added', ({ taskId }) => {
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
  socket = null;
  showAuthScreen();
}

/* ===== VIEWS ===== */
function showView(view) {
  currentView = view;
  document.querySelectorAll('.main-view').forEach(el => el.classList.add('hidden'));
  const viewEl = document.getElementById(`view-${view}`);
  if (viewEl) viewEl.classList.remove('hidden');

  ['dashboard', 'kanban', 'projects', 'team'].forEach(v => {
    const navEl = document.getElementById(`nav-${v}`);
    if (!navEl) return;
    if (v === view) {
      navEl.classList.add('text-primary', 'bg-surface-container-high');
      navEl.classList.remove('text-on-surface-variant');
    } else {
      navEl.classList.remove('text-primary', 'bg-surface-container-high');
      navEl.classList.add('text-on-surface-variant');
    }
  });

  if (view === 'dashboard') renderDashboard();
  else if (view === 'projects') renderProjectsGrid();
  else if (view === 'team') renderTeam();
  else if (view === 'settings') renderSettings();
  else if (view === 'kanban' && !currentProject) {
    document.getElementById('kanban-project-title').textContent = 'Sélectionnez un projet';
    document.getElementById('kanban-project-name').textContent = '';
    document.getElementById('board-columns').innerHTML = `
      <div class="flex flex-col items-center justify-center gap-lg text-center text-on-surface-variant mx-auto py-2xl w-full">
        <span class="material-symbols-outlined text-[64px] text-primary/40">view_kanban</span>
        <p class="text-headline-sm text-on-surface">Aucun projet sélectionné</p>
        <p class="text-body-md">Choisissez un projet dans la barre latérale ou créez-en un nouveau.</p>
      </div>
    `;
  }
}

function onGlobalSearch() {
  if (currentView === 'kanban') filterTasks();
}

/* ===== PROJECTS ===== */
async function loadProjects() {
  const projects = await API.getProjects().catch(() => []);
  renderProjectList(projects);
  return projects;
}

function renderProjectList(projects) {
  const el = document.getElementById('sidebar-project-list');
  el.innerHTML = '';
  if (!projects.length) {
    el.innerHTML = '<p class="text-label-sm text-on-surface-variant px-md py-xs">Aucun projet</p>';
    return;
  }
  projects.forEach(p => {
    const isActive = currentProject?.id === p.id;
    const item = document.createElement('div');
    item.className = `flex items-center gap-sm px-md py-sm rounded-lg cursor-pointer text-label-md transition-all ${isActive ? 'text-primary bg-surface-container-high' : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'}`;
    item.dataset.id = p.id;
    item.innerHTML = `
      <span class="text-base shrink-0">${p.icon || '🎮'}</span>
      <span class="flex-1 truncate">${escHtml(p.name)}</span>
      <span class="text-label-sm">${p.task_count || 0}</span>
    `;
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

    document.getElementById('kanban-project-title').textContent = currentProject.name;
    document.getElementById('kanban-project-name').textContent = currentProject.name;

    populateAssigneeFilter();

    document.querySelectorAll('#sidebar-project-list > div').forEach(el => {
      const isActive = el.dataset.id === id;
      el.className = `flex items-center gap-sm px-md py-sm rounded-lg cursor-pointer text-label-md transition-all ${isActive ? 'text-primary bg-surface-container-high' : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'}`;
    });

    setProjectView(currentProjectView);
    showView('kanban');
  } catch {
    showToast('Erreur lors du chargement du projet', 'error');
  }
}

function openProjectModal() {
  document.getElementById('project-name').value = '';
  document.getElementById('project-description').value = '';
  document.getElementById('project-webhook').value = '';
  document.getElementById('project-color').value = '#7C3AED';
  document.querySelectorAll('.icon-opt').forEach(el => {
    el.classList.remove('selected', 'border-primary', 'bg-primary/10');
    el.classList.add('border-transparent');
  });
  const first = document.querySelector('.icon-opt');
  if (first) {
    first.classList.add('selected', 'border-primary', 'bg-primary/10');
    first.classList.remove('border-transparent');
  }
  document.getElementById('project-modal').classList.remove('hidden');
}

async function saveProject() {
  const name = document.getElementById('project-name').value.trim();
  if (!name) return showToast('Nom du projet requis', 'error');

  const icon = document.querySelector('.icon-opt.selected')?.textContent.trim() || '🎮';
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
    document.getElementById('kanban-project-title').textContent = currentProject.name;
    document.getElementById('kanban-project-name').textContent = currentProject.name;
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
    closeModal('project-settings-modal');
    showView('dashboard');
    showToast('Projet supprimé', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function selectIcon(el) {
  document.querySelectorAll('.icon-opt').forEach(e => {
    e.classList.remove('selected', 'border-primary', 'bg-primary/10');
    e.classList.add('border-transparent');
  });
  el.classList.add('selected', 'border-primary', 'bg-primary/10');
  el.classList.remove('border-transparent');
}

function setProjectColor(color) {
  document.getElementById('project-color').value = color;
}

/* ===== VIEW SWITCHER ===== */
function setProjectView(view) {
  currentProjectView = view;
  const btnBoard = document.getElementById('btn-board');
  const btnList = document.getElementById('btn-list');
  const activeClass = 'bg-surface-container-highest text-on-surface';
  const inactiveClass = 'text-on-surface-variant hover:text-on-surface';

  btnBoard.className = `flex items-center gap-xs px-md py-xs rounded text-label-md transition-all ${view === 'board' ? activeClass : inactiveClass}`;
  btnList.className = `flex items-center gap-xs px-md py-xs rounded text-label-md transition-all ${view === 'list' ? activeClass : inactiveClass}`;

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

function filterTasks() { renderCurrentView(); }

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
    col.className = 'w-72 shrink-0 flex flex-col h-full';
    col.dataset.status = status;

    col.innerHTML = `
      <div class="flex items-center justify-between mb-md shrink-0">
        <div class="flex items-center gap-sm">
          <div class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${cfg.dot}"></div>
          <span class="text-label-md font-semibold text-on-surface">${cfg.label}</span>
          <span class="text-label-sm text-on-surface-variant bg-surface-container-high rounded-full px-2 py-0.5 font-medium">${statusTasks.length}</span>
        </div>
        <button onclick="openTaskModal('${status}')" class="text-on-surface-variant hover:text-primary hover:bg-surface-container-high transition-colors p-xs rounded-lg" title="Ajouter une tâche">
          <span class="material-symbols-outlined text-[20px]">add</span>
        </button>
      </div>
      <div class="board-column-body flex flex-col gap-sm flex-1 overflow-y-auto pb-sm min-h-[80px]" data-status="${status}"
        ondragover="handleDragOver(event)"
        ondragleave="handleDragLeave(event)"
        ondrop="handleDrop(event,'${status}')">
      </div>
    `;

    const body = col.querySelector('.board-column-body');
    if (statusTasks.length) {
      statusTasks.sort((a, b) => a.position - b.position).forEach(task => body.appendChild(createTaskCard(task)));
    } else {
      body.innerHTML = `
        <div class="flex flex-col items-center justify-center py-lg gap-sm text-center border-2 border-dashed border-outline-variant/40 rounded-xl min-h-[80px]">
          <span class="text-2xl opacity-30">${cfg.emoji}</span>
          <p class="text-label-sm text-on-surface-variant">Aucune tâche</p>
        </div>
      `;
    }

    container.appendChild(col);
  });
}

function createTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'bg-surface-container border border-outline-variant rounded-xl p-md cursor-pointer hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5 transition-all group';
  card.draggable = true;
  card.dataset.id = task.id;

  const tags = JSON.parse(task.tags || '[]');
  const pCfg = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
  const isOverdue = task.due_date && new Date(task.due_date) < new Date() && task.status !== 'done';
  const dueStr = task.due_date ? formatDueDate(task.due_date) : '';

  const coverHtml = task.cover_color
    ? `<div class="h-1.5 rounded-full mb-sm opacity-80" style="background:${task.cover_color}"></div>`
    : '';

  const tagsHtml = tags.length
    ? `<div class="flex flex-wrap gap-1 mb-sm">${tags.map(t => `<span class="text-label-sm px-xs py-0.5 rounded-full bg-primary/10 text-primary">${escHtml(t)}</span>`).join('')}</div>`
    : '';

  const avatarHtml = task.assignee_username
    ? `<div class="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style="background:${task.assignee_color || '#7C3AED'}" title="${escHtml(task.assignee_username)}">${task.assignee_username[0].toUpperCase()}</div>`
    : '';

  const dueHtml = dueStr
    ? `<span class="text-label-sm flex items-center gap-xs ${isOverdue ? 'text-error' : 'text-on-surface-variant'}"><span class="material-symbols-outlined text-[14px]">schedule</span>${dueStr}</span>`
    : '';

  card.innerHTML = `
    ${coverHtml}
    <p class="text-body-sm font-medium text-on-surface group-hover:text-primary transition-colors mb-sm leading-snug">${escHtml(task.title)}</p>
    ${tagsHtml}
    <div class="flex items-center justify-between gap-sm mt-xs">
      <span class="text-label-sm px-sm py-0.5 rounded-full font-medium ${pCfg.bg}">${pCfg.emoji} ${pCfg.label}</span>
      <div class="flex items-center gap-sm ml-auto">
        ${dueHtml}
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
  try {
    const updated = await API.moveTask(taskId, colTasks.length + 1, newStatus);
    allTasks = allTasks.map(t => t.id === taskId ? updated : t);
    renderCurrentView();
  } catch {
    showToast('Erreur lors du déplacement', 'error');
  }
}

/* ===== LIST VIEW ===== */
function renderList(tasks) {
  const el = document.getElementById('task-list-rows');
  el.innerHTML = '';
  if (!tasks.length) {
    el.innerHTML = `
      <div class="flex flex-col items-center justify-center py-2xl gap-md text-on-surface-variant">
        <span class="material-symbols-outlined text-[48px] text-primary/40">check_box_outline_blank</span>
        <p class="text-body-md">Aucune tâche</p>
      </div>
    `;
    return;
  }
  tasks.forEach(task => {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-[1fr_140px_120px_140px_110px] px-margin py-sm border-b border-outline-variant hover:bg-surface-container-high transition-colors cursor-pointer items-center';
    const cfg = STATUS_CONFIG[task.status];
    const pCfg = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
    const dueStr = task.due_date ? formatDueDate(task.due_date) : '—';
    const isOverdue = task.due_date && new Date(task.due_date) < new Date() && task.status !== 'done';
    const statusCls = STATUS_PILL[task.status] || 'bg-surface-container text-on-surface-variant';
    row.innerHTML = `
      <span class="text-body-sm font-medium text-on-surface truncate pr-lg">${escHtml(task.title)}</span>
      <span><span class="text-label-sm px-sm py-0.5 rounded-full ${statusCls}">${cfg?.emoji || ''} ${cfg?.label || task.status}</span></span>
      <span><span class="text-label-sm px-sm py-0.5 rounded-full font-medium ${pCfg.bg}">${pCfg.emoji} ${pCfg.label}</span></span>
      <span class="flex items-center gap-sm">
        ${task.assignee_username
          ? `<div class="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style="background:${task.assignee_color||'#7C3AED'}">${task.assignee_username[0].toUpperCase()}</div>
             <span class="text-body-sm text-on-surface truncate">${escHtml(task.assignee_username)}</span>`
          : '<span class="text-body-sm text-on-surface-variant">—</span>'}
      </span>
      <span class="text-label-sm ${isOverdue ? 'text-error' : 'text-on-surface-variant'}">${dueStr}</span>
    `;
    row.onclick = () => openTaskModal(null, task.id);
    el.appendChild(row);
  });
}

/* ===== TASK MODAL ===== */
async function openTaskModal(defaultStatus, taskId) {
  editingTaskId = taskId || null;
  currentTags = [];

  const sel = document.getElementById('task-assignee');
  sel.innerHTML = '<option value="">Non assigné</option>';
  allUsers.forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = u.username;
    sel.appendChild(opt);
  });

  const commentAv = document.getElementById('comment-avatar');
  if (commentAv && currentUser) {
    commentAv.textContent = currentUser.username[0].toUpperCase();
    commentAv.style.background = currentUser.color || '#7C3AED';
  }

  if (taskId) {
    try {
      const task = await API.getTask(taskId);
      document.getElementById('task-modal-heading').textContent = 'Modifier la tâche';
      document.getElementById('task-title-input').value = task.title;
      document.getElementById('task-description').value = task.description || '';
      document.getElementById('task-status').value = task.status;
      document.getElementById('task-priority').value = task.priority;
      document.getElementById('task-assignee').value = task.assignee_id || '';
      document.getElementById('task-due-date').value = task.due_date ? task.due_date.split('T')[0] : '';
      currentTags = JSON.parse(task.tags || '[]');
      renderTagsDisplay();

      const cover = document.getElementById('task-modal-cover');
      cover.style.background = task.cover_color
        ? `linear-gradient(135deg, ${task.cover_color}22, ${task.cover_color}44)`
        : '';

      document.getElementById('comments-section').classList.remove('hidden');
      renderComments(taskId, task.comments);
    } catch {
      showToast('Erreur lors du chargement', 'error');
      return;
    }
  } else {
    document.getElementById('task-modal-heading').textContent = 'Nouvelle tâche';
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
    `<span class="flex items-center gap-xs text-label-sm px-sm py-0.5 rounded-full bg-primary/10 text-primary">${escHtml(tag)}<button class="ml-xs text-primary/50 hover:text-primary transition-colors leading-none text-base" onclick="removeTag(${i})">×</button></span>`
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
  if (!comments.length) {
    el.innerHTML = '<p class="text-label-sm text-on-surface-variant text-center py-sm">Aucun commentaire</p>';
    return;
  }
  comments.forEach(c => {
    const div = document.createElement('div');
    div.className = 'flex gap-sm items-start';
    const isOwn = c.user_id === currentUser?.id;
    div.innerHTML = `
      <div class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style="background:${c.color||'#7C3AED'}">${c.username[0].toUpperCase()}</div>
      <div class="flex-1 min-w-0">
        <div class="flex items-center justify-between gap-sm mb-xs">
          <span class="text-label-md font-semibold text-on-surface">${escHtml(c.username)}</span>
          <div class="flex items-center gap-sm">
            <span class="text-label-sm text-on-surface-variant">${timeAgo(c.created_at)}</span>
            ${isOwn ? `<button onclick="deleteComment('${taskId}','${c.id}')" class="text-on-surface-variant hover:text-error transition-colors"><span class="material-symbols-outlined text-[16px]">delete</span></button>` : ''}
          </div>
        </div>
        <p class="text-body-sm text-on-surface-variant break-words">${escHtml(c.content)}</p>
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
  const [projects, assignedTasks] = await Promise.all([
    API.getProjects().catch(() => []),
    API.getAssignedTasks().catch(() => []),
  ]);

  const totalTasks = projects.reduce((s, p) => s + (p.task_count || 0), 0);

  document.getElementById('dashboard-metrics').innerHTML = `
    ${metricCard('folder', 'Projets actifs', projects.length, '#8B5CF6')}
    ${metricCard('task_alt', 'Tâches totales', totalTasks, '#3B82F6')}
    ${metricCard('group', 'Membres', allUsers.length, '#10B981')}
  `;

  const tbody = document.getElementById('dashboard-task-table');
  if (!assignedTasks.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="py-xl text-center text-on-surface-variant text-body-sm">Aucune tâche assignée</td></tr>`;
  } else {
    tbody.innerHTML = assignedTasks.map(t => {
      const cfg = STATUS_CONFIG[t.status];
      const statusCls = STATUS_PILL[t.status] || '';
      const dueStr = t.due_date ? formatDueDate(t.due_date) : '—';
      const isOverdue = t.due_date && new Date(t.due_date) < new Date();
      return `
        <tr class="hover:bg-surface-container-high transition-colors cursor-pointer" onclick="openTaskInContext('${t.id}','${t.project_id}')">
          <td class="py-md px-lg text-body-sm font-medium text-on-surface">${escHtml(t.title)}</td>
          <td class="py-md px-lg"><span class="text-label-sm px-sm py-0.5 rounded-full bg-primary/10 text-primary">${t.project_icon || '🎮'} ${escHtml(t.project_name || '')}</span></td>
          <td class="py-md px-lg"><span class="text-label-sm px-sm py-0.5 rounded-full ${statusCls}">${cfg?.emoji || ''} ${cfg?.label || t.status}</span></td>
          <td class="py-md px-lg text-right text-label-sm ${isOverdue ? 'text-error font-medium' : 'text-on-surface-variant'}">${dueStr}</td>
        </tr>
      `;
    }).join('');
  }

  const activityEl = document.getElementById('dashboard-activity');
  if (!projects.length) {
    activityEl.innerHTML = `
      <div class="flex flex-col items-center justify-center py-xl gap-md text-center">
        <span class="material-symbols-outlined text-[48px] text-primary/40">rocket_launch</span>
        <p class="text-body-sm text-on-surface-variant">Créez un projet pour commencer !</p>
      </div>
    `;
    return;
  }
  try {
    const logs = await API.getActivity(projects[0].id);
    if (!logs.length) {
      activityEl.innerHTML = '<p class="text-body-sm text-on-surface-variant text-center py-lg">Aucune activité récente</p>';
    } else {
      activityEl.innerHTML = logs.slice(0, 12).map(l => {
        const details = JSON.parse(l.details || '{}');
        return `
          <div class="relative flex gap-sm mb-lg">
            <div class="z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style="background:${l.color||'#7C3AED'}">${(l.username||'?')[0].toUpperCase()}</div>
            <div class="flex-1 pt-1">
              <p class="text-body-sm text-on-surface"><span class="font-semibold">${escHtml(l.username||'?')}</span> ${formatAction(l.action, details)}</p>
              <p class="text-label-sm text-on-surface-variant mt-xs">${timeAgo(l.created_at)}</p>
            </div>
          </div>
        `;
      }).join('');
    }
  } catch {
    activityEl.innerHTML = '<p class="text-body-sm text-on-surface-variant text-center py-lg">Erreur de chargement</p>';
  }
}

function metricCard(icon, label, value, color) {
  return `
    <div class="bg-surface-container-low border border-outline-variant rounded-xl p-lg flex flex-col gap-sm">
      <div class="flex justify-between items-start">
        <div>
          <p class="text-label-sm text-on-surface-variant uppercase tracking-wider mb-xs">${label}</p>
          <p class="text-headline-lg font-bold text-on-surface">${value}</p>
        </div>
        <div class="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style="background:${color}22">
          <span class="material-symbols-outlined" style="color:${color}">${icon}</span>
        </div>
      </div>
    </div>
  `;
}

async function openTaskInContext(taskId, projectId) {
  if (!currentProject || currentProject.id !== projectId) {
    await openProject(projectId);
  }
  openTaskModal(null, taskId);
}

function formatAction(action, details) {
  const map = {
    created: `a créé <strong class="text-on-surface">${escHtml(details.title||'')}</strong>`,
    updated: `a mis à jour <strong class="text-on-surface">${escHtml(details.title||'')}</strong>`,
    deleted: `a supprimé <strong class="text-on-surface">${escHtml(details.title||'')}</strong>`,
    status_changed: `a changé le statut : <strong class="text-on-surface">${details.old} → ${details.new}</strong>`,
    priority_changed: `a changé la priorité : <strong class="text-on-surface">${details.old} → ${details.new}</strong>`,
    commented: `a commenté : <em class="text-on-surface-variant">"${escHtml((details.content||'').substring(0,60))}"</em>`,
  };
  return map[action] || action;
}

/* ===== PROJECTS GRID ===== */
async function renderProjectsGrid() {
  const projects = await API.getProjects().catch(() => []);
  renderProjectList(projects);

  const grid = document.getElementById('projects-grid');
  if (!projects.length) {
    grid.innerHTML = `
      <div class="col-span-full flex flex-col items-center justify-center py-2xl gap-md text-center">
        <span class="material-symbols-outlined text-[64px] text-primary/40">folder_open</span>
        <p class="text-headline-sm text-on-surface">Aucun projet</p>
        <p class="text-body-md text-on-surface-variant">Commencez par créer votre premier projet.</p>
        <button onclick="openProjectModal()" class="mt-sm bg-[#8B5CF6] hover:bg-[#7c3aed] text-white text-label-md px-lg py-sm rounded-lg flex items-center gap-sm transition-colors">
          <span class="material-symbols-outlined text-[18px]">add</span> Nouveau projet
        </button>
      </div>
    `;
    return;
  }

  grid.innerHTML = projects.map(p => {
    const total = p.task_count || 0;
    const done = p.done_count || 0;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const color = p.color || '#7C3AED';
    return `
      <div onclick="openProject('${p.id}')" class="bg-surface-container-low border border-outline-variant rounded-xl p-lg cursor-pointer hover:border-primary/50 hover:shadow-xl hover:shadow-primary/5 transition-all group flex flex-col gap-md">
        <div class="flex items-start justify-between">
          <div class="w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0" style="background:${color}22">${p.icon || '🎮'}</div>
          <span class="text-label-sm text-on-surface-variant bg-surface-container-high px-sm py-0.5 rounded-full">${total} tâche${total !== 1 ? 's' : ''}</span>
        </div>
        <div>
          <h3 class="text-headline-sm font-semibold text-on-surface group-hover:text-primary transition-colors mb-xs">${escHtml(p.name)}</h3>
          <p class="text-body-sm text-on-surface-variant line-clamp-2">${escHtml(p.description || 'Aucune description')}</p>
        </div>
        <div class="mt-auto pt-sm">
          <div class="flex justify-between items-center mb-xs">
            <span class="text-label-sm text-on-surface-variant">Progression</span>
            <span class="text-label-sm font-semibold text-on-surface">${pct}%</span>
          </div>
          <div class="w-full bg-surface-container-high rounded-full h-1.5 overflow-hidden">
            <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%;background:${color}"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

/* ===== TEAM ===== */
async function renderTeam() {
  const grid = document.getElementById('team-grid');
  if (!allUsers.length) {
    grid.innerHTML = `
      <div class="col-span-full flex flex-col items-center justify-center py-2xl gap-md text-center text-on-surface-variant">
        <span class="material-symbols-outlined text-[64px] text-primary/40">group</span>
        <p class="text-headline-sm text-on-surface">Aucun membre</p>
      </div>
    `;
    return;
  }
  grid.innerHTML = allUsers.map(u => {
    const roleBadge = u.role === 'admin' ? 'bg-primary/15 text-primary' : 'bg-surface-container-high text-on-surface-variant';
    const roleLabel = u.role === 'admin' ? 'Administrateur' : 'Membre';
    return `
      <div class="bg-surface-container-low border border-outline-variant rounded-xl p-lg flex items-center gap-lg hover:border-primary/50 transition-all">
        <div class="w-14 h-14 rounded-full flex items-center justify-center text-xl font-bold text-white shrink-0" style="background:${u.color || '#7C3AED'}">${u.username[0].toUpperCase()}</div>
        <div class="flex-1 min-w-0">
          <p class="text-label-md font-semibold text-on-surface truncate">${escHtml(u.username)}</p>
          <p class="text-body-sm text-on-surface-variant truncate mb-sm">${escHtml(u.email)}</p>
          <span class="text-label-sm px-sm py-0.5 rounded-full font-medium ${roleBadge}">${roleLabel}</span>
        </div>
      </div>
    `;
  }).join('');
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
  const borderColor = { success: 'border-green-500/30', error: 'border-error/30', info: 'border-primary/30' };
  const icons = { success: 'check_circle', error: 'error', info: 'info' };
  const iconColors = { success: 'text-green-400', error: 'text-error', info: 'text-primary' };

  toast.className = `toast-enter flex items-center gap-sm px-md py-sm border rounded-xl text-on-surface text-label-md shadow-2xl min-w-[240px] bg-surface-container-high ${borderColor[type] || borderColor.info}`;
  toast.innerHTML = `
    <span class="material-symbols-outlined text-[20px] shrink-0 ${iconColors[type] || iconColors.info}">${icons[type] || icons.info}</span>
    <span class="flex-1">${message}</span>
    <button onclick="this.parentElement.remove()" class="text-on-surface-variant hover:text-on-surface transition-colors shrink-0 ml-xs">
      <span class="material-symbols-outlined text-[18px]">close</span>
    </button>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.remove('toast-enter');
    toast.classList.add('toast-exit');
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
