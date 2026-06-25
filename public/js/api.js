const API = (() => {
  const BASE = '/api';

  function getToken() {
    return localStorage.getItem('rbmc_token');
  }

  async function request(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    const token = getToken();
    if (token) opts.headers['Authorization'] = `Bearer ${token}`;
    if (body !== undefined) opts.body = JSON.stringify(body);

    const res = await fetch(`${BASE}${path}`, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  return {
    // Auth
    setupStatus: () => request('GET', '/auth/setup-status'),
    setup: (username, email, password) => request('POST', '/auth/setup', { username, email, password }),
    login: (email, password) => request('POST', '/auth/login', { email, password }),
    me: () => request('GET', '/auth/me'),
    getUsers: () => request('GET', '/auth/users'),

    // Projects
    getProjects: () => request('GET', '/projects'),
    createProject: (data) => request('POST', '/projects', data),
    getProject: (id) => request('GET', `/projects/${id}`),
    updateProject: (id, data) => request('PUT', `/projects/${id}`, data),
    deleteProject: (id) => request('DELETE', `/projects/${id}`),
    getActivity: (projectId) => request('GET', `/projects/${projectId}/activity`),

    // Tasks
    getAssignedTasks: () => request('GET', '/tasks/assigned'),
    getTasks: (projectId, filters = {}) => {
      const qs = new URLSearchParams(filters).toString();
      return request('GET', `/tasks/project/${projectId}${qs ? '?' + qs : ''}`);
    },
    createTask: (projectId, data) => request('POST', `/tasks/project/${projectId}`, data),
    getTask: (id) => request('GET', `/tasks/${id}`),
    updateTask: (id, data) => request('PUT', `/tasks/${id}`, data),
    moveTask: (id, position, status) => request('PATCH', `/tasks/${id}/position`, { position, status }),
    deleteTask: (id) => request('DELETE', `/tasks/${id}`),

    // Comments
    addComment: (taskId, content) => request('POST', `/tasks/${taskId}/comments`, { content }),
    deleteComment: (taskId, commentId) => request('DELETE', `/tasks/${taskId}/comments/${commentId}`),
  };
})();
