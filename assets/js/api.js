// 统一数据客户端：优先对接 /api/*（Vercel Serverless / 本地 dev_server.py），
// 仅在纯静态无后端环境（非云端站点）才降级为 localStorage；
// 云端站点遇到网络波动绝不静默丢到本地，而是自动暂存待同步队列并在恢复后无损补传！

import { DEFAULT_SETTINGS, DEMO_ARTICLES } from './demo-data.js?v=20261228b';
import { generateCoverDataUrl, normalizeMediaUrl } from './themes.js?v=20261229f';

const LS_ARTICLES_KEY = 'inkpress_articles_v1';
const LS_NOTES_KEY = 'inkpress_notes_v1';
const LS_SETTINGS_KEY = 'inkpress_settings_v1';
const LS_LIKED_KEY = 'inkpress_liked_ids_v1';

// 本地极速缓存键（打开页面 0ms 瞬时渲染，随后后台与腾讯云 COS 静默同步）
const CACHE_SETTINGS_KEY = 'prism_cache_settings_v1';
const CACHE_ARTICLES_PUB_KEY = 'prism_cache_articles_pub_v1';
const CACHE_ARTICLES_ALL_KEY = 'prism_cache_articles_all_v1';
const CACHE_NOTES_KEY = 'prism_cache_notes_v1';
const CACHE_BOARDS_KEY = 'prism_cache_boards_v1';
const LS_BOARDS_KEY = 'inkpress_boards_v1';

// 云端站点标识与断网待补传队列（防止手机/电脑弱网时写的内容丢失或滞留本地）
const KNOWN_API_KEY = 'prism_known_api_v1';
const PENDING_NOTES_KEY = 'prism_pending_notes_v1';
const PENDING_ARTICLES_KEY = 'prism_pending_articles_v1';
const DEMO_ARTICLE_IDS = new Set(DEMO_ARTICLES.map((a) => a.id));
const DEFAULT_WELCOME_NOTE_CONTENT =
  '四面体是决策的地方，三棱镜是把复杂世界拆开、看见所有光谱颜色的地方。日常零散的念头，先落在这里。';

function readJsonLs(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonLs(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

function removeLs(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

function isCloudOrigin() {
  try {
    if (window.location.protocol === 'https:') return true;
    if (localStorage.getItem(KNOWN_API_KEY) === '1') return true;
  } catch {}
  return false;
}

function sortNotesList(list) {
  return [...list].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

function readPendingNotes() {
  const list = readJsonLs(PENDING_NOTES_KEY, []);
  return Array.isArray(list) ? list : [];
}

function writePendingNotes(list) {
  if (!list || !list.length) removeLs(PENDING_NOTES_KEY);
  else writeJsonLs(PENDING_NOTES_KEY, list);
}

function readPendingArticles() {
  const list = readJsonLs(PENDING_ARTICLES_KEY, []);
  return Array.isArray(list) ? list : [];
}

function writePendingArticles(list) {
  if (!list || !list.length) removeLs(PENDING_ARTICLES_KEY);
  else writeJsonLs(PENDING_ARTICLES_KEY, list);
}

function enqueuePendingArticle(article) {
  if (!article || !article.id) return;
  const list = readPendingArticles().filter((a) => a.id !== article.id);
  list.unshift({ ...article, _pendingSync: true });
  writePendingArticles(list);
}

function dequeuePendingArticle(id) {
  if (!id) return;
  const list = readPendingArticles();
  const next = list.filter((a) => a.id !== id);
  if (next.length !== list.length) writePendingArticles(next);
}

function collectStrandedLocalNotes() {
  const pending = readPendingNotes();
  const legacyRaw = readJsonLs(LS_NOTES_KEY, []);
  const legacy = Array.isArray(legacyRaw)
    ? legacyRaw.filter((n) => {
        if (!n || !String(n.content || '').trim()) return false;
        if (n.id === 'note-welcome-1' && String(n.content || '').trim() === DEFAULT_WELCOME_NOTE_CONTENT) {
          return false;
        }
        return true;
      })
    : [];

  const byId = new Map();
  for (const n of [...legacy, ...pending]) {
    if (!n || !String(n.content || '').trim()) continue;
    const id = n.id || `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    byId.set(id, { ...n, id });
  }
  return [...byId.values()];
}

function collectStrandedLocalArticles() {
  const pending = readPendingArticles();
  const legacyRaw = readJsonLs(LS_ARTICLES_KEY, []);
  const legacy = Array.isArray(legacyRaw)
    ? legacyRaw.filter((a) => a && a.id && !DEMO_ARTICLE_IDS.has(a.id))
    : [];

  const byId = new Map();
  for (const a of [...legacy, ...pending]) {
    if (!a || !a.id) continue;
    byId.set(a.id, a);
  }
  return [...byId.values()];
}

export function getPendingSyncSummary() {
  const notes = isCloudOrigin() ? collectStrandedLocalNotes().length : readPendingNotes().length;
  const articles = isCloudOrigin() ? collectStrandedLocalArticles().length : readPendingArticles().length;
  return { notes, articles, total: notes + articles };
}

function mergePendingIntoNotes(cloudNotes = []) {
  const pending = isCloudOrigin() ? collectStrandedLocalNotes() : readPendingNotes();
  if (!pending.length) return sortNotesList(cloudNotes);
  const byId = new Map(cloudNotes.map((n) => [n.id, n]));
  const sigs = new Set(cloudNotes.map((n) => `${(n.content || '').trim()}::${(n.tag || '').trim()}`));
  for (const p of pending) {
    const sig = `${(p.content || '').trim()}::${(p.tag || '').trim()}`;
    if (!byId.has(p.id) && !sigs.has(sig)) {
      byId.set(p.id, { ...p, _pendingSync: true });
    }
  }
  return sortNotesList([...byId.values()]);
}

export function getCachedSettings() {
  const s = readJsonLs(CACHE_SETTINGS_KEY, null);
  return s ? { ...DEFAULT_SETTINGS, ...s } : null;
}

export function getCachedArticles(scope = 'published') {
  const key = scope === 'all' ? CACHE_ARTICLES_ALL_KEY : CACHE_ARTICLES_PUB_KEY;
  const cached = readJsonLs(key, null);
  return Array.isArray(cached) ? cached : null;
}

export function getCachedArticleById(id) {
  if (!id) return null;
  const all = readJsonLs(CACHE_ARTICLES_ALL_KEY, []) || [];
  const pub = readJsonLs(CACHE_ARTICLES_PUB_KEY, []) || [];
  return all.find((a) => a.id === id) || pub.find((a) => a.id === id) || null;
}

export function getCachedNotes() {
  const cached = readJsonLs(CACHE_NOTES_KEY, null);
  if (Array.isArray(cached)) return mergePendingIntoNotes(cached);
  const pending = isCloudOrigin() ? collectStrandedLocalNotes() : [];
  return pending.length ? sortNotesList(pending.map((n) => ({ ...n, _pendingSync: true }))) : null;
}

export function cacheArticleInstant(article) {
  if (!article || !article.id) return;
  const upsertInto = (key, onlyPub) => {
    const list = readJsonLs(key, null);
    if (!Array.isArray(list)) return;
    const idx = list.findIndex((a) => a.id === article.id);
    if (onlyPub && article.status !== 'published') {
      if (idx >= 0) {
        list.splice(idx, 1);
        writeJsonLs(key, list);
      }
      return;
    }
    if (idx >= 0) list[idx] = { ...list[idx], ...article };
    else list.unshift(article);
    writeJsonLs(key, list);
  };
  upsertInto(CACHE_ARTICLES_ALL_KEY, false);
  upsertInto(CACHE_ARTICLES_PUB_KEY, true);
}

export function saveArticleKeepalive(article) {
  if (!article) return;
  cacheArticleInstant(article);
  if (backendMode === 'api' || isCloudOrigin()) {
    enqueuePendingArticle(article);
    try {
      fetch('/api/articles', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ article }),
      })
        .then((res) => {
          if (res && res.ok) dequeuePendingArticle(article.id);
        })
        .catch(() => {});
    } catch {}
  } else {
    const list = readLocalArticles();
    const idx = list.findIndex((a) => a.id === article.id);
    if (idx >= 0) list[idx] = { ...list[idx], ...article, updatedAt: new Date().toISOString() };
    else list.unshift({ ...article, updatedAt: new Date().toISOString() });
    writeLocalArticles(list);
  }
}

let backendMode = null; // 'api' | 'local' | null (待连接/重试)
let serverInfo = {
  storageMode: isCloudOrigin() ? 'cloud' : 'local', // 'cloud' | 'local-file' | 'browser-local'
  storageLabel: isCloudOrigin() ? '云端存储' : '',
  authRequired: false,
  authenticated: !isCloudOrigin(),
  blobEnabled: false,
  offline: false,
  lastSyncedAt: null,
};

// ===== Toast 通知系统 =====
let toastContainer = null;
export function showToast(message, type = 'info', duration = 2600) {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  const el = document.createElement('div');
  el.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'opacity 180ms ease, transform 180ms ease';
    setTimeout(() => el.remove(), 200);
  }, duration);
}

// ===== 本地浏览器降级存储（仅纯静态无后端环境使用） =====
function readLocalSettings() {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

function writeLocalSettings(settings) {
  localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
}

function readLocalArticles() {
  try {
    const raw = localStorage.getItem(LS_ARTICLES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  const seeded = DEMO_ARTICLES.map((a) => ({ ...a }));
  localStorage.setItem(LS_ARTICLES_KEY, JSON.stringify(seeded));
  return seeded;
}

function writeLocalArticles(list) {
  localStorage.setItem(LS_ARTICLES_KEY, JSON.stringify(list));
}

function readLocalNotes() {
  try {
    const raw = localStorage.getItem(LS_NOTES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  const seeded = [
    {
      id: 'note-welcome-1',
      content: DEFAULT_WELCOME_NOTE_CONTENT,
      tag: '闪念',
      pinned: true,
      createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    },
  ];
  localStorage.setItem(LS_NOTES_KEY, JSON.stringify(seeded));
  return seeded;
}

function writeLocalNotes(list) {
  localStorage.setItem(LS_NOTES_KEY, JSON.stringify(list));
}

export function getLikedSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(LS_LIKED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

export function setLikedLocal(articleId, liked) {
  const set = getLikedSet();
  if (liked) set.add(articleId);
  else set.delete(articleId);
  localStorage.setItem(LS_LIKED_KEY, JSON.stringify([...set]));
}

async function apiFetch(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err = new Error('NON_JSON_API');
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export async function initClient({ force = false } = {}) {
  if (backendMode === 'api' && !force) return serverInfo;
  if (backendMode === 'local' && !force && !isCloudOrigin()) return serverInfo;
  try {
    const data = await apiFetch('/api/settings');
    if (data && data.storageMode && data.storageMode !== 'browser-local') {
      backendMode = 'api';
      try {
        localStorage.setItem(KNOWN_API_KEY, '1');
      } catch {}
      serverInfo = {
        storageMode: data.storageMode,
        storageLabel: data.storageLabel || '',
        authRequired: Boolean(data.authRequired),
        authenticated: Boolean(data.authenticated),
        blobEnabled: Boolean(data.blobEnabled),
        offline: false,
        lastSyncedAt: Date.now(),
      };
      return serverInfo;
    }
    // 明确返回 browser-local（后端未配置存储环境变量）
    backendMode = 'local';
    serverInfo = {
      storageMode: 'browser-local',
      storageLabel: '本地模式',
      authRequired: false,
      authenticated: true,
      blobEnabled: false,
      offline: false,
      lastSyncedAt: Date.now(),
    };
    return serverInfo;
  } catch {
    // 关键修复：若当前在已部署的 HTTPS 线上站点或已知有云端后端，遇到偶发断网绝不永久降级为浏览器本地模式！
    if (isCloudOrigin()) {
      backendMode = null;
      serverInfo = {
        ...serverInfo,
        storageMode: 'cloud',
        offline: true,
      };
      return serverInfo;
    }
  }
  backendMode = 'local';
  serverInfo = {
    storageMode: 'browser-local',
    storageLabel: '本地模式',
    authRequired: false,
    authenticated: true,
    blobEnabled: false,
    offline: false,
    lastSyncedAt: Date.now(),
  };
  return serverInfo;
}

export function getServerInfo() {
  return serverInfo;
}

let _flushInFlight = null;

/**
 * 自动补传本机待同步队列 & 旧版弱网误落到 localStorage 的碎念/长文（幂等并集，绝不覆盖云端数据）
 */
export async function flushPendingSync({ silent = false } = {}) {
  if (_flushInFlight) return _flushInFlight;
  _flushInFlight = (async () => {
    const strandedNotes = isCloudOrigin() ? collectStrandedLocalNotes() : readPendingNotes();
    const strandedArticles = isCloudOrigin() ? collectStrandedLocalArticles() : readPendingArticles();
    const totalPending = strandedNotes.length + strandedArticles.length;
    if (!totalPending) {
      return { ok: true, syncedNotes: 0, syncedArticles: 0, pendingCount: 0, needsAuth: false };
    }

    await initClient();
    if (backendMode !== 'api') {
      return { ok: false, syncedNotes: 0, syncedArticles: 0, pendingCount: totalPending, needsAuth: false };
    }
    if (serverInfo.authRequired && !serverInfo.authenticated) {
      return { ok: false, syncedNotes: 0, syncedArticles: 0, pendingCount: totalPending, needsAuth: true };
    }

    let syncedNotes = 0;
    let syncedArticles = 0;

    if (strandedNotes.length) {
      try {
        const res = await apiFetch('/api/notes', {
          method: 'POST',
          body: JSON.stringify({ action: 'sync_merge', notes: strandedNotes }),
        });
        syncedNotes = Number(res.mergedCount) || 0;
        writePendingNotes([]);
        if (isCloudOrigin()) removeLs(LS_NOTES_KEY);
        if (Array.isArray(res.notes)) {
          writeJsonLs(CACHE_NOTES_KEY, res.notes);
        }
      } catch (err) {
        if (err.status === 401) {
          serverInfo.authenticated = false;
          return { ok: false, syncedNotes: 0, syncedArticles: 0, pendingCount: totalPending, needsAuth: true };
        }
      }
    }

    if (strandedArticles.length) {
      const remaining = [];
      for (const art of strandedArticles) {
        try {
          const clean = { ...art };
          delete clean._pendingSync;
          const res = await apiFetch('/api/articles', {
            method: 'POST',
            body: JSON.stringify({ article: clean }),
          });
          if (res.article) cacheArticleInstant(res.article);
          syncedArticles += 1;
        } catch (err) {
          remaining.push(art);
          if (err.status === 401) {
            serverInfo.authenticated = false;
            break;
          }
        }
      }
      writePendingArticles(remaining);
      if (!remaining.length && isCloudOrigin()) removeLs(LS_ARTICLES_KEY);
    }

    if (!silent && (syncedNotes > 0 || syncedArticles > 0)) {
      const parts = [];
      if (syncedNotes > 0) parts.push(`${syncedNotes} 条碎念`);
      if (syncedArticles > 0) parts.push(`${syncedArticles} 篇长文`);
      showToast(`已自动把本机未同步的 ${parts.join('、')} 补传到云端`, 'success', 3600);
    }

    const left = getPendingSyncSummary().total;
    return { ok: left === 0, syncedNotes, syncedArticles, pendingCount: left, needsAuth: false };
  })();

  try {
    return await _flushInFlight;
  } finally {
    _flushInFlight = null;
  }
}

export async function fetchSettings() {
  await initClient({ force: serverInfo.offline });
  if (backendMode === 'api') {
    const data = await apiFetch('/api/settings');
    serverInfo = {
      storageMode: data.storageMode,
      storageLabel: data.storageLabel || '',
      authRequired: Boolean(data.authRequired),
      authenticated: Boolean(data.authenticated),
      blobEnabled: Boolean(data.blobEnabled),
      offline: false,
      lastSyncedAt: Date.now(),
    };
    const merged = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
    writeJsonLs(CACHE_SETTINGS_KEY, merged);
    return merged;
  }
  if (isCloudOrigin() && serverInfo.offline) {
    return getCachedSettings() || { ...DEFAULT_SETTINGS };
  }
  const local = readLocalSettings();
  writeJsonLs(CACHE_SETTINGS_KEY, local);
  return local;
}

export async function saveSettings(settings) {
  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    const data = await apiFetch('/api/settings', {
      method: 'POST',
      body: JSON.stringify({ settings }),
    });
    writeJsonLs(CACHE_SETTINGS_KEY, data.settings);
    return data.settings;
  }
  if (isCloudOrigin()) {
    throw new Error('当前网络不稳定，无法保存到云端，请稍后重试');
  }
  const merged = { ...readLocalSettings(), ...settings };
  writeLocalSettings(merged);
  writeJsonLs(CACHE_SETTINGS_KEY, merged);
  return merged;
}

export async function loginAdmin(password) {
  await initClient({ force: backendMode !== 'api' });
  if (backendMode !== 'api') {
    if (isCloudOrigin()) throw new Error('无法连接到云端服务器，请检查网络后重试');
    serverInfo.authenticated = true;
    return { ok: true };
  }
  const data = await apiFetch('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'login', password }),
  });
  serverInfo.authenticated = true;
  serverInfo.offline = false;
  return data;
}

export async function logoutAdmin() {
  await initClient();
  if (backendMode !== 'api') return { ok: true };
  const data = await apiFetch('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'logout' }),
  });
  serverInfo.authenticated = false;
  return data;
}

export async function fetchArticles({ scope = 'published' } = {}) {
  await initClient({ force: serverInfo.offline });
  if (backendMode === 'api') {
    const data = await apiFetch(`/api/articles?scope=${encodeURIComponent(scope)}`);
    const list = data.articles || [];
    serverInfo.offline = false;
    serverInfo.lastSyncedAt = Date.now();
    writeJsonLs(scope === 'all' ? CACHE_ARTICLES_ALL_KEY : CACHE_ARTICLES_PUB_KEY, list);
    if (scope === 'all') {
      writeJsonLs(CACHE_ARTICLES_PUB_KEY, list.filter((a) => a.status === 'published'));
    }
    return list;
  }
  if (isCloudOrigin() && serverInfo.offline) {
    return getCachedArticles(scope) || [];
  }
  let list = readLocalArticles();
  if (scope !== 'all') {
    list = list.filter((a) => a.status === 'published');
  }
  const sorted = list.sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime();
  });
  writeJsonLs(scope === 'all' ? CACHE_ARTICLES_ALL_KEY : CACHE_ARTICLES_PUB_KEY, sorted);
  return sorted;
}

export async function fetchArticleById(id) {
  await initClient({ force: serverInfo.offline });
  if (backendMode === 'api') {
    const data = await apiFetch(`/api/articles?id=${encodeURIComponent(id)}`);
    serverInfo.offline = false;
    serverInfo.lastSyncedAt = Date.now();
    if (data.article) cacheArticleInstant(data.article);
    return data.article || null;
  }
  if (isCloudOrigin() && serverInfo.offline) {
    return getCachedArticleById(id);
  }
  const list = readLocalArticles();
  return list.find((a) => a.id === id) || null;
}

export async function saveArticle(article) {
  cacheArticleInstant(article);
  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    try {
      const data = await apiFetch('/api/articles', {
        method: 'POST',
        body: JSON.stringify({ article }),
      });
      serverInfo.offline = false;
      serverInfo.lastSyncedAt = Date.now();
      if (data.article) {
        dequeuePendingArticle(data.article.id);
        cacheArticleInstant(data.article);
      }
      return data.article;
    } catch (err) {
      if (!err.status || err.status >= 500) {
        serverInfo.offline = true;
        enqueuePendingArticle(article);
        err.queuedLocally = true;
      }
      throw err;
    }
  }
  if (isCloudOrigin()) {
    enqueuePendingArticle(article);
    const err = new Error('网络暂不可用，文章已暂存本机，连网后将自动同步到云端');
    err.queuedLocally = true;
    throw err;
  }
  const list = readLocalArticles();
  const now = new Date().toISOString();
  const id = article.id || `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const idx = list.findIndex((a) => a.id === id);
  const existing = idx >= 0 ? list[idx] : {};
  const next = {
    views: 0,
    likes: 0,
    comments: [],
    createdAt: existing.createdAt || now,
    ...existing,
    ...article,
    id,
    updatedAt: now,
  };
  if (next.status === 'published' && !next.publishedAt) {
    next.publishedAt = now;
  }
  if (idx >= 0) list[idx] = next;
  else list.unshift(next);
  writeLocalArticles(list);
  cacheArticleInstant(next);
  return next;
}

export async function deleteArticle(id) {
  const prune = (key) => {
    const cached = readJsonLs(key, null);
    if (Array.isArray(cached)) writeJsonLs(key, cached.filter((a) => a.id !== id));
  };
  prune(CACHE_ARTICLES_ALL_KEY);
  prune(CACHE_ARTICLES_PUB_KEY);
  dequeuePendingArticle(id);
  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    await apiFetch(`/api/articles?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  }
  if (isCloudOrigin()) {
    throw new Error('网络暂不可用，请连网后再删除');
  }
  const list = readLocalArticles().filter((a) => a.id !== id);
  writeLocalArticles(list);
  return true;
}

export async function interactArticle(payload) {
  await initClient();
  if (backendMode === 'api') {
    return apiFetch('/api/interact', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  if (isCloudOrigin()) {
    throw new Error('网络连接不稳定，请稍后重试');
  }
  const list = readLocalArticles();
  const idx = list.findIndex((a) => a.id === payload.articleId);
  if (idx < 0) throw new Error('文章不存在');
  const art = list[idx];
  if (payload.action === 'view') {
    art.views = (art.views || 0) + 1;
  } else if (payload.action === 'like') {
    art.likes = Math.max(0, (art.likes || 0) + (payload.delta || 1));
  } else if (payload.action === 'comment') {
    art.comments = art.comments || [];
    art.comments.unshift({
      id: `c-${Date.now().toString(36)}`,
      author: (payload.author || '匿名读者').slice(0, 24),
      content: (payload.content || '').slice(0, 500),
      createdAt: new Date().toISOString(),
      pinned: false,
    });
  } else if (payload.action === 'delete_comment') {
    art.comments = (art.comments || []).filter((c) => c.id !== payload.commentId);
  } else if (payload.action === 'pin_comment') {
    art.comments = (art.comments || []).map((c) =>
      c.id === payload.commentId ? { ...c, pinned: !c.pinned } : c
    );
  }
  list[idx] = art;
  writeLocalArticles(list);
  return { ok: true, views: art.views, likes: art.likes, comments: art.comments };
}

export async function uploadImage(dataUrl, filename = 'image.jpg') {
  await initClient();
  if (backendMode === 'api' && serverInfo.blobEnabled) {
    try {
      const data = await apiFetch('/api/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, filename }),
      });
      if (data.url) return data.url;
    } catch {
      // 自动回退内嵌压缩图片
    }
  }
  return dataUrl;
}

export async function resolveLocalImagePath(localPath) {
  await initClient();
  if (backendMode === 'api' && serverInfo.storageMode === 'local-file') {
    const data = await apiFetch('/api/local-image', {
      method: 'POST',
      body: JSON.stringify({ path: localPath }),
    });
    return data.dataUrl;
  }
  return null;
}

export async function fetchNotes() {
  await initClient({ force: serverInfo.offline });
  if (backendMode === 'api') {
    const data = await apiFetch('/api/notes');
    const cloudList = data.notes || [];
    serverInfo.offline = false;
    serverInfo.lastSyncedAt = Date.now();
    writeJsonLs(CACHE_NOTES_KEY, cloudList);
    return mergePendingIntoNotes(cloudList);
  }
  if (isCloudOrigin() && serverInfo.offline) {
    return getCachedNotes() || [];
  }
  const sorted = sortNotesList(readLocalNotes());
  writeJsonLs(CACHE_NOTES_KEY, sorted);
  return sorted;
}

export async function addNote({ content, tag = '' }) {
  const cleanContent = String(content || '').trim().slice(0, 1000);
  const cleanTag = String(tag || '').trim().slice(0, 20);
  const noteObj = {
    id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    content: cleanContent,
    tag: cleanTag,
    pinned: false,
    createdAt: new Date().toISOString(),
  };

  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    try {
      const data = await apiFetch('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ action: 'create', ...noteObj }),
      });
      serverInfo.offline = false;
      serverInfo.lastSyncedAt = Date.now();
      const list = data.notes || [];
      writeJsonLs(CACHE_NOTES_KEY, list);
      return mergePendingIntoNotes(list);
    } catch (err) {
      if (err.status === 401 || err.status === 400) throw err;
      // 弱网 / 临时断网：写入待补传队列，绝不丢失也不静默冒充已同步
      serverInfo.offline = true;
      const pending = readPendingNotes();
      pending.unshift(noteObj);
      writePendingNotes(pending);
      const merged = mergePendingIntoNotes(readJsonLs(CACHE_NOTES_KEY, []) || []);
      merged._offlineQueued = true;
      return merged;
    }
  }

  if (isCloudOrigin()) {
    const pending = readPendingNotes();
    pending.unshift(noteObj);
    writePendingNotes(pending);
    const merged = mergePendingIntoNotes(readJsonLs(CACHE_NOTES_KEY, []) || []);
    merged._offlineQueued = true;
    return merged;
  }

  const list = readLocalNotes();
  list.unshift(noteObj);
  writeLocalNotes(list);
  writeJsonLs(CACHE_NOTES_KEY, list);
  return list;
}

export async function updateNoteContent(id, { content, tag = '' }) {
  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    const data = await apiFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ id, content, tag }),
    });
    const list = data.notes || [];
    writeJsonLs(CACHE_NOTES_KEY, list);
    return mergePendingIntoNotes(list);
  }
  if (isCloudOrigin()) {
    throw new Error('网络暂不可用，请连网后再保存修改');
  }
  const list = readLocalNotes().map((n) =>
    n.id === id ? { ...n, content: String(content || '').trim().slice(0, 1000), tag: String(tag || '').trim().slice(0, 20) } : n
  );
  writeLocalNotes(list);
  writeJsonLs(CACHE_NOTES_KEY, list);
  return list;
}

export async function togglePinNote(id) {
  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    const data = await apiFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ action: 'toggle_pin', id }),
    });
    const list = data.notes || [];
    writeJsonLs(CACHE_NOTES_KEY, list);
    return mergePendingIntoNotes(list);
  }
  if (isCloudOrigin()) {
    throw new Error('网络暂不可用，请连网后再操作');
  }
  const list = sortNotesList(readLocalNotes().map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)));
  writeLocalNotes(list);
  writeJsonLs(CACHE_NOTES_KEY, list);
  return list;
}

export async function deleteNote(id) {
  // 若是待补传的本地暂存碎念，直接从队列移除即可
  const pending = readPendingNotes();
  if (pending.some((n) => n.id === id)) {
    writePendingNotes(pending.filter((n) => n.id !== id));
    return mergePendingIntoNotes(readJsonLs(CACHE_NOTES_KEY, []) || []);
  }
  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    const data = await apiFetch(`/api/notes?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const list = data.notes || [];
    writeJsonLs(CACHE_NOTES_KEY, list);
    return mergePendingIntoNotes(list);
  }
  if (isCloudOrigin()) {
    throw new Error('网络暂不可用，请连网后再删除');
  }
  const list = readLocalNotes().filter((n) => n.id !== id);
  writeLocalNotes(list);
  writeJsonLs(CACHE_NOTES_KEY, list);
  return list;
}

/**
 * 极省流量跨端自动同步：
 * 仅在切回网页标签、手机亮屏返回、恢复网络时按需刷新（彻底取消空转定时轮询，内置 8 秒防抖，几乎零流量消耗）。
 */
export function subscribeLiveSync(onRefresh, { intervalMs = 0, cooldownMs = 8000 } = {}) {
  let running = false;
  let lastRun = 0;

  const trigger = async (reason, { force = false } = {}) => {
    if (running) return;
    if (!force && document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (!force && now - lastRun < cooldownMs) return;
    running = true;
    lastRun = now;
    try {
      await onRefresh(reason);
    } catch {
      // 后台静默同步失败不打断阅读
    } finally {
      running = false;
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') trigger('visibility');
  });
  window.addEventListener('focus', () => trigger('focus'));
  window.addEventListener('pageshow', (e) => trigger('pageshow', { force: Boolean(e.persisted) }));
  window.addEventListener('online', () => trigger('online', { force: true }));

  let timer = null;
  if (intervalMs > 0) {
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') trigger('interval');
    }, intervalMs);
  }

  return {
    triggerNow: () => trigger('manual', { force: true }),
    stop: () => {
      if (timer) clearInterval(timer);
    },
  };
}

export function getCachedBoards() {
  return readJsonLs(CACHE_BOARDS_KEY, null);
}

export async function fetchBoards() {
  await initClient({ force: serverInfo.offline });
  if (backendMode === 'api') {
    const data = await apiFetch('/api/boards');
    serverInfo.offline = false;
    serverInfo.lastSyncedAt = Date.now();
    writeJsonLs(CACHE_BOARDS_KEY, data);
    return data;
  }
  if (isCloudOrigin() && serverInfo.offline) {
    return getCachedBoards() || { activeBoardId: '', boards: [] };
  }
  const local = readJsonLs(LS_BOARDS_KEY, { activeBoardId: '', boards: [] });
  writeJsonLs(CACHE_BOARDS_KEY, local);
  return local;
}

export async function saveBoards(payload) {
  writeJsonLs(CACHE_BOARDS_KEY, payload);
  await initClient({ force: backendMode !== 'api' });
  if (backendMode === 'api') {
    const data = await apiFetch('/api/boards', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    serverInfo.offline = false;
    serverInfo.lastSyncedAt = Date.now();
    writeJsonLs(CACHE_BOARDS_KEY, data);
    return data;
  }
  if (isCloudOrigin()) {
    throw new Error('网络暂不可用，白板改动已暂存本机');
  }
  writeJsonLs(LS_BOARDS_KEY, payload);
  return payload;
}

export function resolveCoverUrl(article, siteName = '', variant = 'wide') {
  if (article.coverUrl) return normalizeMediaUrl(article.coverUrl);
  return generateCoverDataUrl(article.title, article.collection || siteName, article.coverPreset || 0, variant);
}

export function getArticleUrl(id) {
  return `/article.html?id=${encodeURIComponent(id)}`;
}
