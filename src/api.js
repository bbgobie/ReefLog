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

function uploadWithProgress(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    const apiKey = getStoredApiKey();
    if (apiKey) {
      xhr.setRequestHeader('X-API-Key', apiKey);
    }

    let lastLoaded = 0;
    let lastTotal = 0;

    xhr.upload.onprogress = (event) => {
      if (!onProgress || !event.lengthComputable) return;
      lastLoaded = event.loaded;
      lastTotal = event.total;
      const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
      onProgress({
        phase: event.loaded >= event.total ? 'processing' : 'uploading',
        loaded: event.loaded,
        total: event.total,
        percent,
      });
    };

    xhr.upload.onload = () => {
      onProgress?.({
        phase: 'processing',
        loaded: lastLoaded,
        total: lastTotal,
        percent: 100,
      });
    };

    xhr.onload = () => {
      let data = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        const err = new Error((data && data.error) || `Upload failed (${xhr.status})`);
        err.status = xhr.status;
        reject(err);
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading photo'));
    };

    xhr.send(formData);
  });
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
  getDosingProducts: (parameter) =>
    request(`/api/dosing/products${parameter ? `?parameter=${encodeURIComponent(parameter)}` : ''}`),
  createDosingProduct: (payload) =>
    request('/api/dosing/products', { method: 'POST', body: JSON.stringify(payload) }),
  updateDosingProduct: (idOrKey, payload) =>
    request(`/api/dosing/products/${encodeURIComponent(idOrKey)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteDosingProduct: (idOrKey) =>
    request(`/api/dosing/products/${encodeURIComponent(idOrKey)}`, { method: 'DELETE' }),
  getDosingRecommendations: ({ recoverToTarget = false, recoveryDays = 7 } = {}) => {
    const params = new URLSearchParams();
    params.set('recover_to_target', String(Boolean(recoverToTarget)));
    params.set('recovery_days', String(recoveryDays || 7));
    return request(`/api/dosing/recommendations?${params.toString()}`);
  },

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
  uploadLivestockPhoto: (livestockId, formData, onProgress) =>
    uploadWithProgress(`/api/livestock/${livestockId}/photos`, formData, onProgress),
  getTankPhotos: (order = 'desc') =>
    request(`/api/tank-photos?order=${encodeURIComponent(order)}`),
  uploadTankPhoto: (formData, onProgress) =>
    uploadWithProgress('/api/tank-photos', formData, onProgress),
  getLivestockNotes: (livestockId, order = 'desc') =>
    request(`/api/livestock/${livestockId}/notes?order=${encodeURIComponent(order)}`),
  addLivestockNote: (livestockId, payload) =>
    request(`/api/livestock/${livestockId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, source: 'web' }),
    }),
  updateLivestockNote: (noteId, payload) =>
    request(`/api/livestock/notes/${noteId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteLivestockNote: (noteId) =>
    request(`/api/livestock/notes/${noteId}`, { method: 'DELETE' }),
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
