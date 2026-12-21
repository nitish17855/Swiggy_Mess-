// Thin API helper with structured error handling and optional Idempotency-Key header.

async function request(path, { method = 'GET', body = undefined, headers = {} } = {}) {
  const opts = {
    method,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...headers,
    },
  };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    return {
      ok: false,
      status: 0,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the local Mess+ server. Check that it is running and retry.',
      },
    };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return {
      ok: false,
      status: res.status,
      error: json?.error || {
        code: 'REQUEST_FAILED',
        message: `Request failed (HTTP ${res.status}).`,
      },
    };
  }
  return { ok: true, status: res.status, data: json.data, revision: json.revision };
}

export const api = {
  getState: () => request('/api/state'),
  getStudentMe: () => request('/api/student/me'),
  getFoodStatus: () => request('/api/food/status'),
  setPreference: (messOnly) =>
    request('/api/student/preference', { method: 'POST', body: { messOnly } }),
  createReservation: ({ batchId, generation, idempotencyKey }) =>
    request('/api/student/reservations', {
      method: 'POST',
      body: { batchId, generation },
      headers: { 'Idempotency-Key': idempotencyKey },
    }),
  loadScene: (scene) => request('/api/demo/scene', { method: 'POST', body: { scene } }),
  demoAction: ({ generation, action }) =>
    request('/api/demo/action', { method: 'POST', body: { generation, action } }),
  kitchenAction: ({ batchId, generation, action }) =>
    request('/api/kitchen/action', { method: 'POST', body: { batchId, generation, action } }),
  pickupAction: ({ batchId, generation, action }) =>
    request('/api/pickup/action', { method: 'POST', body: { batchId, generation, action } }),
  redeemPickup: ({ batchId, generation, code, token }) =>
    request('/api/pickup/redeem', {
      method: 'POST',
      body: code ? { batchId, generation, code } : { batchId, generation, token },
    }),
  searchRestaurants: (query,offset=0) =>
    request('/api/food/restaurants', { method: 'POST', body: { query, offset } }),
  getRestaurantMenu: ({ restaurantId, page = 1, pageSize = 5 }) =>
    request('/api/food/menu', { method: 'POST', body: { restaurantId, page, pageSize } }),
  searchDishes: ({ restaurantId, query, vegOnly = true, offset = 0 }) =>
    request('/api/food/dishes', { method: 'POST', body: { restaurantId, query, vegOnly, offset } }),
  enableSwiggy: () => request('/api/food/enable-swiggy',{method:'POST',body:{confirm:true}}),
  useLocalExamples: () => request('/api/food/use-local', { method: 'POST', body: {} }),
  useConfiguredSource: () => request('/api/food/use-configured', { method: 'POST', body: {} }),
  setMenu: (generation,messItems) => request('/api/operator/menu', {method:'POST',body:{generation,messItems}}),
  createDraft: ({ generation, sourceSelectionId }) =>
    request('/api/operator/draft', { method: 'POST', body: { generation, sourceSelectionId } }),
  openBatchFromDraft: ({ generation, draftId }) =>
    request('/api/operator/open', { method: 'POST', body: { generation, draftId } }),
  disconnectSwiggy: () => request('/api/connect/swiggy/disconnect', { method: 'POST', body: {} }),
};

export function createAttemptKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `attempt-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}