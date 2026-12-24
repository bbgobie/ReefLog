const API_KEY_STORAGE = 'reeflog_api_key';

export function getStoredApiKey() {
  try {
    return localStorage.getItem(API_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setStoredApiKey(key) {
  try {
    if (key) {
      localStorage.setItem(API_KEY_STORAGE, key);
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

async function request(path, options = {}) {
  const apiKey = getStoredApiKey();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(apiKey ? { 'X-API-Key': apiKey } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(path, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getSummary: () => request('/api/summary'),
  getHistory: ({ days, parameter } = {}) => {
    const params = new URLSearchParams();
    if (days) params.set('days', String(days));
    if (parameter) params.set('parameter', parameter);
    const qs = params.toString();
    return request(`/api/history${qs ? `?${qs}` : ''}`);
  },
  getParameters: (trackedOnly = false) =>
    request(`/api/parameters${trackedOnly ? '?tracked=true' : ''}`),
  createParameter: (payload) =>
    request('/api/parameters', { method: 'POST', body: JSON.stringify(payload) }),
  updateParameter: (idOrKey, payload) =>
    request(`/api/parameters/${encodeURIComponent(idOrKey)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteParameter: (idOrKey) =>
    request(`/api/parameters/${encodeURIComponent(idOrKey)}`, { method: 'DELETE' }),
  getReadings: ({ parameter, limit = 200 } = {}) => {
    const params = new URLSearchParams();
    if (parameter) params.set('parameter', parameter);
    if (limit) params.set('limit', String(limit));
    return request(`/api/readings?${params.toString()}`);
  },
  logReadings: (payload) =>
    request('/api/readings', {
      method: 'POST',
      body: JSON.stringify({ ...payload, source: 'web' }),
    }),
  updateReading: (id, payload) =>
    request(`/api/readings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteReading: (id) =>
    request(`/api/readings/${id}`, { method: 'DELETE' }),
  getSettings: () => request('/api/settings'),
  updateSettings: (payload) =>
    request('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  getBackups: () => request('/api/backups'),
  updateBackupSettings: (payload) =>
    request('/api/backups/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  createBackup: () => request('/api/backups', { method: 'POST', body: '{}' }),
  restoreBackup: (filename) =>
    request(`/api/backups/${encodeURIComponent(filename)}/restore`, {
      method: 'POST',
      body: '{}',
    }),
  downloadBackup: async (filename) => {
    const apiKey = getStoredApiKey();
    const res = await fetch(`/api/backups/${encodeURIComponent(filename)}/download`, {
      headers: apiKey ? { 'X-API-Key': apiKey } : {},
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return res.blob();
  },

  // Maintenance
  getMaintenanceTasks: (activeOnly = false) =>
    request(`/api/maintenance/tasks${activeOnly ? '?active=true' : ''}`),
  createMaintenanceTask: (payload) =>
    request('/api/maintenance/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  updateMaintenanceTask: (id, payload) =>
    request(`/api/maintenance/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMaintenanceTask: (id) =>
    request(`/api/maintenance/tasks/${id}`, { method: 'DELETE' }),
  completeMaintenanceTask: (id, payload = {}) =>
    request(`/api/maintenance/tasks/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, source: 'web' }),
    }),
  getMaintenanceLogs: (limit = 100) => request(`/api/maintenance/logs?limit=${limit}`),
  logAdHocMaintenance: (payload) =>
    request('/api/maintenance/logs', {
      method: 'POST',
      body: JSON.stringify({ ...payload, source: 'web' }),
    }),
  deleteMaintenanceLog: (id) =>
    request(`/api/maintenance/logs/${id}`, { method: 'DELETE' }),

  // Automated Dosing
  getDosingChannels: () => request('/api/dosing/channels'),
  createDosingChannel: (payload) =>
    request('/api/dosing/channels', {
      method: 'POST',
      body: JSON.stringify({ ...payload, source: 'web' }),
    }),
  updateDosingChannel: (id, payload) =>
    request(`/api/dosing/channels/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...payload, source: 'web' }),
    }),
  deleteDosingChannel: (id) =>
    request(`/api/dosing/channels/${id}`, { method: 'DELETE' }),
  getDosingLogs: (limit = 100) => request(`/api/dosing/logs?limit=${limit}`),
  deleteDosingLog: (id) =>
    request(`/api/dosing/logs/${id}`, { method: 'DELETE' }),

  // Livestock
  getLivestock: ({ category, status } = {}) => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (status) params.set('status', status);
    const qs = params.toString();
    return request(`/api/livestock${qs ? `?${qs}` : ''}`);
  },
  createLivestock: (payload) =>
    request('/api/livestock', { method: 'POST', body: JSON.stringify(payload) }),
  updateLivestock: (id, payload) =>
    request(`/api/livestock/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteLivestock: (id) =>
    request(`/api/livestock/${id}`, { method: 'DELETE' }),

  // Livestock & Full Tank Photos
  getLivestockPhotos: (livestockId, order = 'desc') =>
    request(`/api/livestock/${livestockId}/photos?order=${encodeURIComponent(order)}`),
  uploadLivestockPhoto: (livestockId, formData) =>
    request(`/api/livestock/${livestockId}/photos`, { method: 'POST', body: formData }),
  getTankPhotos: (order = 'desc') =>
    request(`/api/tank-photos?order=${encodeURIComponent(order)}`),
  uploadTankPhoto: (formData) =>
    request('/api/tank-photos', { method: 'POST', body: formData }),
  updatePhoto: (id, payload) =>
    request(`/api/photos/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deletePhoto: (id) =>
    request(`/api/photos/${id}`, { method: 'DELETE' }),
  fetchPhotoBlob: async (url) => {
    const apiKey = getStoredApiKey();
    const res = await fetch(url, {
      headers: apiKey ? { 'X-API-Key': apiKey } : {},
    });
    if (!res.ok) {
      throw new Error(`Failed to load image (${res.status})`);
    }
    return res.blob();
  },
};
