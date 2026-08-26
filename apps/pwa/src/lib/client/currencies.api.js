import { getJson, sendJson } from './http.js';

export const list = () => getJson('/api/currencies');
export const refresh = () => sendJson('POST', '/api/currencies/refresh');

// Currency codes for the add/edit dropdowns. Never blocks: resolves the cached
// (or default ['EUR']) list immediately via onCodes, then refreshes it from the
// DB in the background. EUR is always present and always first.
export function loadCodes(onCodes) {
  let codes = ['EUR'];
  try {
    const cached = JSON.parse(localStorage.getItem('tomsy.currencies') || 'null');
    if (Array.isArray(cached) && cached.includes('EUR')) codes = cached;
  } catch (e) {}
  onCodes(codes);
  list()
    .then((rows) => {
      const fresh = rows.map((r) => r.code);
      if (fresh.includes('EUR')) {
        localStorage.setItem('tomsy.currencies', JSON.stringify(fresh));
        onCodes(fresh);
      }
    })
    .catch((e) => console.error('Could not load currencies:', e));
}
