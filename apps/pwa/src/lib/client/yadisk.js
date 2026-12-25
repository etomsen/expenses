// Yandex Disk client — talks to the Disk REST API (cloud-api.yandex.net)
// directly from the page. The WebDAV endpoint is NOT usable here: it serves no
// CORS headers, so a browser app can never read its responses; the REST API
// does support CORS. Files live in the app folder ("app:/" paths — the OAuth
// app is registered with the app-folder scope, so the token can't touch the
// rest of the user's Disk). They stay plain Disk files, reachable over WebDAV
// from any other client.

const API = 'https://cloud-api.yandex.net/v1/disk';
const TOKEN_KEY = 'yadisk-token';

// OAuth app id from https://oauth.yandex.ru (scope: access to the app folder
// on Disk, redirect URI: the deployed app URL). Empty → the Connect dialog
// only accepts a manually obtained OAuth token.
export const CLIENT_ID = '8681f3a66b22404887c55160c269d3a1';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch (e) {
    return '';
  }
}

export const isConnected = () => !!getToken();

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token.trim());
}

export function disconnect() {
  localStorage.removeItem(TOKEN_KEY);
}

export function signInUrl() {
  return 'https://oauth.yandex.ru/authorize?response_type=token&client_id=' + encodeURIComponent(CLIENT_ID);
}

// The OAuth implicit flow redirects back with #access_token=…&… — pick the
// token up on page load and clean the URL. Returns true if one was found.
export function consumeRedirectToken() {
  const m = /[#&]access_token=([^&]+)/.exec(location.hash);
  if (!m) return false;
  setToken(decodeURIComponent(m[1]));
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

async function api(path) {
  const token = getToken();
  if (!token) throw new Error('Not connected to Yandex Disk.');
  const res = await fetch(API + path, { headers: { Authorization: 'OAuth ' + token } });
  if (res.status === 401) throw new Error('Yandex Disk token is invalid or expired — reconnect.');
  return res;
}

// Verify the token actually works (used by Connect). Asks for the app folder's
// metadata — the app-folder scope does NOT allow GET /v1/disk/ (403), so this
// is the cheapest call the token is guaranteed to be allowed to make.
export async function checkConnection() {
  const res = await api('/resources?path=' + encodeURIComponent('app:/'));
  if (!res.ok) throw new Error('Yandex Disk: HTTP ' + res.status);
}

// Thrown when the download href itself is unreachable from this browser.
// Privacy features that proxy cross-site requests (Chrome IP Protection,
// iCloud Private Relay) cover *.yandex.ru/net, and Yandex drops their proxies
// on the downloader/storage hosts — the fetch dies at network level while a
// plain top-level navigation to the same href still works. Callers can offer
// that navigation as a manual fallback.
export class DownloadBlockedError extends Error {
  constructor(file, href) {
    super('Browser blocked the download from Yandex Disk');
    this.name = 'DownloadBlockedError';
    this.file = file;
    this.href = href;
  }
}

// Signed, short-lived download URL for a file in the app folder, or null when
// the file doesn't exist. Goes to cloud-api only (reachable even through the
// privacy proxies), so callers can re-request a FRESH href right when they
// need one — a stored href may already be expired.
export async function downloadHref(name) {
  const res = await api('/resources/download?path=' + encodeURIComponent('app:/' + name));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Yandex Disk download: HTTP ' + res.status);
  const { href } = await res.json();
  return href;
}

// Returns the file's text, or null when it doesn't exist on Disk yet.
export async function download(name) {
  const href = await downloadHref(name);
  if (href == null) return null;
  let file;
  try {
    file = await fetch(href);
  } catch (e) {
    throw new DownloadBlockedError(name, href);
  }
  if (!file.ok) throw new Error('Yandex Disk download: HTTP ' + file.status);
  return file.text();
}

export async function upload(name, text) {
  const res = await api('/resources/upload?path=' + encodeURIComponent('app:/' + name) + '&overwrite=true');
  if (!res.ok) throw new Error('Yandex Disk upload: HTTP ' + res.status);
  const { href } = await res.json();
  const put = await fetch(href, { method: 'PUT', body: text });
  if (!put.ok) throw new Error('Yandex Disk upload: HTTP ' + put.status);
}
