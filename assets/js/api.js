// 统一数据客户端：优先对接 /api/*（Vercel Serverless / 本地 dev_server.py），
// 若部署到无后端静态环境则自动无缝降级为 localStorage 本地模式，确保开箱即用。

import { DEFAULT_SETTINGS, DEMO_ARTICLES } from './demo-data.js';
import { generateCoverDataUrl } from './themes.js';

const LS_ARTICLES_KEY = 'inkpress_articles_v1';
const LS_SETTINGS_KEY = 'inkpress_settings_v1';
const LS_LIKED_KEY = 'inkpress_liked_ids_v1';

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
    return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  }
  return readLocalSettings();
}

export async function saveSettings(settings) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/settings', {
      method: 'POST',
      body: JSON.stringify({ settings }),
    });
    return data.settings;
  }
  const merged = { ...readLocalSettings(), ...settings };
  writeLocalSettings(merged);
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
    return data.articles || [];
  }
  let list = readLocalArticles();
  if (scope !== 'all') {
    list = list.filter((a) => a.status === 'published');
  }
  return list.sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime();
  });
}

export async function fetchArticleById(id) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch(`/api/articles?id=${encodeURIComponent(id)}`);
    return data.article || null;
  }
  const list = readLocalArticles();
  return list.find((a) => a.id === id) || null;
}

export async function saveArticle(article) {
  await initClient();
  if (backendMode === 'api') {
    const data = await apiFetch('/api/articles', {
      method: 'POST',
      body: JSON.stringify({ article }),
    });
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
  return next;
}

export async function deleteArticle(id) {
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

export function resolveCoverUrl(article, siteName = '', variant = 'wide') {
  if (article.coverUrl) return article.coverUrl;
  return generateCoverDataUrl(article.title, article.collection || siteName, article.coverPreset || 0, variant);
}

export function getArticleUrl(id) {
  return `/article.html?id=${encodeURIComponent(id)}`;
}
