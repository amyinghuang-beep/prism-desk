// 统一数据客户端：优先对接 /api/*（Vercel Serverless / 本地 dev_server.py），
// 若部署到无后端静态环境则自动无缝降级为 localStorage 本地模式，确保开箱即用。

import { DEFAULT_SETTINGS, DEMO_ARTICLES } from './demo-data.js';
import { generateCoverDataUrl } from './themes.js';

const LS_ARTICLES_KEY = 'inkpress_articles_v1';
const LS_NOTES_KEY = 'inkpress_notes_v1';
const LS_SETTINGS_KEY = 'inkpress_settings_v1';
const LS_LIKED_KEY = 'inkpress_liked_ids_v1';

// 本地极速缓存键（打开页面 0ms 瞬时渲染，随后后台与腾讯云 COS 静默同步）
const CACHE_SETTINGS_KEY = 'prism_cache_settings_v1';
const CACHE_ARTICLES_PUB_KEY = 'prism_cache_articles_pub_v1';
const CACHE_ARTICLES_ALL_KEY = 'prism_cache_articles_all_v1';
const CACHE_NOTES_KEY = 'prism_cache_notes_v1';

function readCache(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeCache(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export function getCachedSettings() {
  const s = readCache(CACHE_SETTINGS_KEY, null);
  return s ? { ...DEFAULT_SETTINGS, ...s } : null;
}

export function getCachedArticles(scope = 'published') {
  const key = scope === 'all' ? CACHE_ARTICLES_ALL_KEY : CACHE_ARTICLES_PUB_KEY;
  const cached = readCache(key, null);
  return Array.isArray(cached) ? cached : null;
}

export function getCachedArticleById(id) {
  if (!id) return null;
  const all = readCache(CACHE_ARTICLES_ALL_KEY, []) || [];
  const pub = readCache(CACHE_ARTICLES_PUB_KEY, []) || [];
  return all.find((a) => a.id === id) || pub.find((a) => a.id === id) || null;
}

export function getCachedNotes() {
  const cached = readCache(CACHE_NOTES_KEY, null);
  return Array.isArray(cached) ? cached : null;
}

export function cacheArticleInstant(article) {
  if (!article || !article.id) return;
  const upsertInto = (key, onlyPub) => {
    const list = readCache(key, null);
    if (!Array.isArray(list)) return;
    const idx = list.findIndex((a) => a.id === article.id);
    if (onlyPub && article.status !== 'published') {
      if (idx >= 0) {
        list.splice(idx, 1);
        writeCache(key, list);
      }
      return;
    }
    if (idx >= 0) list[idx] = { ...list[idx], ...article };
    else list.unshift(article);
    writeCache(key, list);
  };
  upsertInto(CACHE_ARTICLES_ALL_KEY, false);
  upsertInto(CACHE_ARTICLES_PUB_KEY, true);
}

export function saveArticleKeepalive(article) {
  if (!article) return;
  cacheArticleInstant(article);
  if (backendMode === 'api') {
    try {
      fetch('/api/articles', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ article }),
      }).catch(() => {});
    } catch {}
  } else {
    const list = readLocalArticles();
    const idx = list.findIndex((a) => a.id === article.id);
    if (idx >= 0) list[idx] = { ...list[idx], ...article, updatedAt: new Date().toISOString() };
    else list.unshift({ ...article, updatedAt: new Date().toISOString() });
    writeLocalArticles(list);
  }
}

let backendMode = null; // 'api' | 'local'
let serverInfo = {
  storageMode: 'local', // 'cloud' | 'local-file' | 'browser-local'
  storageLabel: '',
  authRequired: false,
  authenticated: true,
  blobEnabled: false,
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

// ===== 本地浏览器降级存储 =====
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
      content: '四面体是决策的地方，三棱镜是把复杂世界拆开、看见所有光谱颜色的地方。日常零散的念头，先落在这里。',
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
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('NON_JSON_API');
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

export async function initClient() {
  if (backendMode) return serverInfo;
  try {
    const data = await apiFetch('/api/settings');
    if (data && data.storageMode && data.storageMode !== 'browser-local') {
      backendMode = 'api';
      serverInfo = {
        storageMode: data.storageMode,
        storageLabel: data.storageLabel || '',
        authRequired: Boolean(data.authRequired),
        authenticated: Boolean(data.authenticated),
        blobEnabled: Boolean(data.blobEnabled),
      };
      return serverInfo;
    }
  } catch {
    // 后端未连接或未配置 Redis 时，优雅降级为浏览器本地模式
  }
  backendMode = 'local';
  serverInfo = {
    storageMode: 'browser-local',
    authRequired: false,
    authenticated: true,
    blobEnabled: false,
  };
  return serverInfo;
}

export function getServerInfo() {
  return serverInfo;
}

export async function fetchSettings() {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/settings');
    serverInfo = {
      storageMode: data.storageMode,
      storageLabel: data.storageLabel || '',
      authRequired: Boolean(data.authRequired),
      authenticated: Boolean(data.authenticated),
      blobEnabled: Boolean(data.blobEnabled),
    };
    const merged = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
    writeCache(CACHE_SETTINGS_KEY, merged);
    return merged;
  }
  const local = readLocalSettings();
  writeCache(CACHE_SETTINGS_KEY, local);
  return local;
}

export async function saveSettings(settings) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/settings', {
      method: 'POST',
      body: JSON.stringify({ settings }),
    });
    writeCache(CACHE_SETTINGS_KEY, data.settings);
    return data.settings;
  }
  const merged = { ...readLocalSettings(), ...settings };
  writeLocalSettings(merged);
  writeCache(CACHE_SETTINGS_KEY, merged);
  return merged;
}

export async function loginAdmin(password) {
  await initClient();
  if (backendMode !== 'api') {
    serverInfo.authenticated = true;
    return { ok: true };
  }
  const data = await apiFetch('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'login', password }),
  });
  serverInfo.authenticated = true;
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
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch(`/api/articles?scope=${encodeURIComponent(scope)}`);
    const list = data.articles || [];
    writeCache(scope === 'all' ? CACHE_ARTICLES_ALL_KEY : CACHE_ARTICLES_PUB_KEY, list);
    if (scope === 'all') {
      writeCache(CACHE_ARTICLES_PUB_KEY, list.filter((a) => a.status === 'published'));
    }
    return list;
  }
  let list = readLocalArticles();
  if (scope !== 'all') {
    list = list.filter((a) => a.status === 'published');
  }
  const sorted = list.sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime();
  });
  writeCache(scope === 'all' ? CACHE_ARTICLES_ALL_KEY : CACHE_ARTICLES_PUB_KEY, sorted);
  return sorted;
}

export async function fetchArticleById(id) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch(`/api/articles?id=${encodeURIComponent(id)}`);
    if (data.article) cacheArticleInstant(data.article);
    return data.article || null;
  }
  const list = readLocalArticles();
  return list.find((a) => a.id === id) || null;
}

export async function saveArticle(article) {
  cacheArticleInstant(article);
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/articles', {
      method: 'POST',
      body: JSON.stringify({ article }),
    });
    if (data.article) cacheArticleInstant(data.article);
    return data.article;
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
    const cached = readCache(key, null);
    if (Array.isArray(cached)) writeCache(key, cached.filter((a) => a.id !== id));
  };
  prune(CACHE_ARTICLES_ALL_KEY);
  prune(CACHE_ARTICLES_PUB_KEY);
  await initClient();
  if (backendMode === 'api') {
    await apiFetch(`/api/articles?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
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
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/notes');
    const list = data.notes || [];
    writeCache(CACHE_NOTES_KEY, list);
    return list;
  }
  const sorted = readLocalNotes().sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
  writeCache(CACHE_NOTES_KEY, sorted);
  return sorted;
}

export async function addNote({ content, tag = '' }) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ content, tag }),
    });
    const list = data.notes || [];
    writeCache(CACHE_NOTES_KEY, list);
    return list;
  }
  const list = readLocalNotes();
  list.unshift({
    id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    content: String(content || '').trim().slice(0, 1000),
    tag: String(tag || '').trim().slice(0, 20),
    pinned: false,
    createdAt: new Date().toISOString(),
  });
  writeLocalNotes(list);
  writeCache(CACHE_NOTES_KEY, list);
  return list;
}

export async function updateNoteContent(id, { content, tag = '' }) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ id, content, tag }),
    });
    const list = data.notes || [];
    writeCache(CACHE_NOTES_KEY, list);
    return list;
  }
  const list = readLocalNotes().map((n) =>
    n.id === id ? { ...n, content: String(content || '').trim().slice(0, 1000), tag: String(tag || '').trim().slice(0, 20) } : n
  );
  writeLocalNotes(list);
  writeCache(CACHE_NOTES_KEY, list);
  return list;
}

export async function togglePinNote(id) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ action: 'toggle_pin', id }),
    });
    const list = data.notes || [];
    writeCache(CACHE_NOTES_KEY, list);
    return list;
  }
  const list = readLocalNotes().map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n));
  list.sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
  writeLocalNotes(list);
  writeCache(CACHE_NOTES_KEY, list);
  return list;
}

export async function deleteNote(id) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch(`/api/notes?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const list = data.notes || [];
    writeCache(CACHE_NOTES_KEY, list);
    return list;
  }
  const list = readLocalNotes().filter((n) => n.id !== id);
  writeLocalNotes(list);
  writeCache(CACHE_NOTES_KEY, list);
  return list;
}

export function resolveCoverUrl(article, siteName = '', variant = 'wide') {
  if (article.coverUrl) return article.coverUrl;
  return generateCoverDataUrl(article.title, article.collection || siteName, article.coverPreset || 0, variant);
}

export function getArticleUrl(id) {
  return `/article.html?id=${encodeURIComponent(id)}`;
}
