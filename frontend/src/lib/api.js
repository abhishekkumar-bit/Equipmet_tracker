// Empty in development and when the backend serves the app; set VITE_API_URL only for a separate API domain.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

let onUnauthorized = () => {};
export const setUnauthorizedHandler = fn => { onUnauthorized = fn; };

export const apiUrl = path => BASE + path;

export async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, credentials: 'include', headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(BASE + path, opts);
  } catch {
    throw new Error('Cannot reach the server. Check your connection.');
  }
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
  if (res.status === 401 && path !== '/api/login' && path !== '/api/me') {
    onUnauthorized();
    throw new Error('Your session has ended. Please log in again.');
  }
  if (!res.ok) throw new Error((data && data.error) || res.statusText);
  return data;
}
