import crypto from 'node:crypto';
import {
  getObjectStorageConfig,
  getJsonObject,
  putJsonObject,
  deleteObject,
  listObjectKeys,
} from './object-storage.js';

export const DEFAULT_SETTINGS = {
  siteName: '三棱镜',
  authorName: 'ANYING',
  bio: '认知公式化，决策诗歌化，执行格式化。',
  avatarText: '△',
  avatarColor: '#7d5233',
  avatarUrl: '',
  defaultTheme: 'warm-paper',
  footerNote: '三棱镜 · 认知公式化 · 决策诗歌化 · 执行格式化',
  collections: [],
};

const SEED_NOTES = [
  {
    id: 'note-welcome-1',
    content: '四面体是决策的地方，三棱镜是把复杂世界拆开、看见所有光谱颜色的地方。日常零散的念头，先落在这里。',
    tag: '闪念',
    pinned: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
  },
];

const SEED_ARTICLES = [
  {
    id: 'anying-manifesto',
    title: '认知公式化，决策诗歌化，执行格式化',
    summary: '把混沌的世界压缩成可计算的公式，把关键的选择写进克制的诗行，再把日常的行动落入稳定的格式。这是三棱镜的写作坐标系。',
    author: 'ANYING',
    collection: '认知公式化',
    tags: ['认知公式化', '决策诗歌化', '执行格式化'],
    coverUrl: '',
    coverPreset: 0,
    theme: 'warm-paper',
    status: 'published',
    isOriginal: true,
    pinned: true,
    allowComments: true,
    views: 128,
    likes: 24,
    comments: [],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 36).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
    contentHtml: `<p>大多数人的内耗，源于三件事混在了一起：用情绪去理解世界，用焦虑去做选择，用临时起意去执行。</p><p><strong>三棱镜</strong> 像一座思想三棱镜，试图把这三层彻底分光拆开，让每一层都回到它最锋利的形态。</p><h2>一、认知公式化</h2><div class="wx-formula-card"><div class="wx-formula-label">认知公式 · FORMULA</div><div class="wx-formula-expr">清醒度 = 有效结构 ÷ 情绪噪音</div></div><h2>二、决策诗歌化</h2><div class="wx-poem-block"><p>凡事问归处，</p><p>不与噪音争；</p><p>该舍一念断，</p><p>既行步步生。</p></div><h2>三、执行格式化</h2><div class="wx-protocol-card"><div class="wx-protocol-title">执行协议 · PROTOCOL</div><ol><li><strong>定界</strong>：明确每次行动的唯一目标与截止边界；</li><li><strong>成模</strong>：把高频动作沉淀为固定模板与检查清单；</li><li><strong>复盘</strong>：用客观记录替代事后自责，反哺下一条公式。</li></ol></div>`,
  },
];

export function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  return { url, token, enabled: Boolean(url && token) };
}

export function getActiveStorageInfo() {
  const obj = getObjectStorageConfig();
  if (obj.enabled) {
    return {
      enabled: true,
      type: 'object-storage',
      provider: obj.provider,
      label: obj.label,
      mediaUploadEnabled: true,
    };
  }
  const redis = getRedisConfig();
  if (redis.enabled) {
    return {
      enabled: true,
      type: 'redis',
      provider: 'upstash-redis',
      label: 'Upstash Redis',
      mediaUploadEnabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    };
  }
  return {
    enabled: false,
    type: 'none',
    provider: 'browser-local',
    label: '本地模式',
    mediaUploadEnabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
  };
}

export async function redisCmd(cmdArray) {
  const { url, token, enabled } = getRedisConfig();
  if (!enabled) throw new Error('REDIS_NOT_CONFIGURED');
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(cmdArray),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Upstash Redis error ${res.status}: ${text}`);
  }
  const data = await res.json();
  return data.result;
}

function parseJson(raw, fallback = null) {
  if (!raw) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
  return raw;
}

// ===== 统一键值层（自动路由至 阿里云 OSS / 腾讯云 COS 或 Upstash Redis） =====
async function kvGetJson(key, fallback = null) {
  const info = getActiveStorageInfo();
  if (info.type === 'object-storage') {
    return getJsonObject(`data/${key}.json`, fallback);
  }
  const raw = await redisCmd(['GET', `inkpress:${key}`]);
  return parseJson(raw, fallback);
}

async function kvSetJson(key, value) {
  const info = getActiveStorageInfo();
  if (info.type === 'object-storage') {
    return putJsonObject(`data/${key}.json`, value);
  }
  await redisCmd(['SET', `inkpress:${key}`, JSON.stringify(value)]);
  return true;
}

async function kvDelete(key) {
  const info = getActiveStorageInfo();
  if (info.type === 'object-storage') {
    return deleteObject(`data/${key}.json`);
  }
  await redisCmd(['DEL', `inkpress:${key}`]);
  return true;
}

export async function getSettings() {
  const stored = await kvGetJson('settings', null);
  return { ...DEFAULT_SETTINGS, ...(stored || {}) };
}

export async function saveSettingsToStore(nextSettings) {
  const current = await getSettings();
  const merged = {
    ...current,
    siteName: String(nextSettings.siteName || current.siteName).slice(0, 40),
    authorName: String(nextSettings.authorName || current.authorName).slice(0, 32),
    bio: String(nextSettings.bio ?? current.bio).slice(0, 200),
    avatarText: String(nextSettings.avatarText || current.avatarText).slice(0, 2),
    avatarColor: String(nextSettings.avatarColor || current.avatarColor).slice(0, 20),
    avatarUrl: String(nextSettings.avatarUrl ?? current.avatarUrl).slice(0, 200000),
    defaultTheme: String(nextSettings.defaultTheme || current.defaultTheme).slice(0, 32),
    footerNote: String(nextSettings.footerNote ?? current.footerNote).slice(0, 160),
    collections: Array.isArray(nextSettings.collections)
      ? nextSettings.collections.map((c) => String(c).trim()).filter(Boolean).slice(0, 20)
      : current.collections,
  };
  await kvSetJson('settings', merged);
  return merged;
}

// 模块级热缓存（同实例内跳过重复的 initialized 检查，大幅减少 COS 请求次数）
let _seededInMemory = false;

async function ensureSeeded() {
  if (_seededInMemory) return;
  const initialized = await kvGetJson('initialized', null);
  if (initialized) {
    _seededInMemory = true;
    return;
  }
  const ids = [];
  for (const art of SEED_ARTICLES) {
    await kvSetJson(`articles/${art.id}`, art);
    ids.push(art.id);
  }
  await kvSetJson('article_ids', ids);
  await kvSetJson('articles_bundle', SEED_ARTICLES);
  await kvSetJson('initialized', { v: 1, at: new Date().toISOString() });
  _seededInMemory = true;
}

function sortArticlesList(list) {
  return [...list].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    const ta = new Date(a.publishedAt || a.updatedAt || 0).getTime();
    const tb = new Date(b.publishedAt || b.updatedAt || 0).getTime();
    return tb - ta;
  });
}

// 单文件聚合索引：一次 COS GET 即可拿到全部文章，告别 2+N 次串行请求
async function loadAllArticlesFast() {
  const bundle = await kvGetJson('articles_bundle', null);
  if (Array.isArray(bundle)) {
    _seededInMemory = true;
    return bundle;
  }
  await ensureSeeded();
  const ids = (await kvGetJson('article_ids', [])) || [];
  if (!ids.length) return [];
  const info = getActiveStorageInfo();
  let list = [];
  if (info.type === 'redis') {
    const keys = ids.map((id) => `inkpress:articles/${id}`);
    const rows = await redisCmd(['MGET', ...keys]);
    list = (Array.isArray(rows) ? rows : []).map((r) => parseJson(r, null)).filter(Boolean);
  } else {
    const rows = await Promise.all(ids.map((id) => kvGetJson(`articles/${id}`, null)));
    list = rows.filter(Boolean);
  }
  const sorted = sortArticlesList(list);
  await kvSetJson('articles_bundle', sorted).catch(() => {});
  return sorted;
}

export async function listArticles({ includeDrafts = false } = {}) {
  const info = getActiveStorageInfo();
  if (includeDrafts && info.type === 'object-storage') {
    const [bundle, objectKeys] = await Promise.all([
      loadAllArticlesFast(),
      listObjectKeys('data/articles/').catch(() => []),
    ]);
    const byId = new Map(bundle.map((a) => [a.id, a]));
    const missingIds = [];
    for (const key of objectKeys) {
      const m = key.match(/^data\/articles\/([^/]+)\.json$/);
      if (m && m[1] && !byId.has(m[1])) missingIds.push(m[1]);
    }
    if (missingIds.length) {
      // 自愈：若存在因并发写入而未被收录进 articles_bundle 的单篇文章，自动捞回并修复索引！
      const recovered = (await Promise.all(missingIds.map((id) => kvGetJson(`articles/${id}`, null)))).filter(Boolean);
      if (recovered.length) {
        for (const art of recovered) byId.set(art.id, art);
        const healed = sortArticlesList([...byId.values()]);
        await Promise.all([
          kvSetJson('articles_bundle', healed),
          kvSetJson('article_ids', healed.map((a) => a.id)),
        ]).catch(() => {});
        return healed;
      }
    }
    return sortArticlesList(bundle);
  }
  const list = await loadAllArticlesFast();
  return sortArticlesList(list.filter((a) => includeDrafts || a.status === 'published'));
}

export async function getArticleById(id) {
  const safeId = sanitizeId(id);
  if (!safeId) return null;
  const direct = await kvGetJson(`articles/${safeId}`, null);
  if (direct) return direct;
  await ensureSeeded();
  return kvGetJson(`articles/${safeId}`, null);
}

export async function upsertArticle(input) {
  const now = new Date().toISOString();
  const id = sanitizeId(input.id) || `post-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  // 优先读取单篇最新文件，避免被旧索引覆盖互动数据或创建时间
  const existingDirect = await kvGetJson(`articles/${id}`, null);
  const existing = existingDirect || {};

  const status = input.status === 'published' ? 'published' : input.status === 'archived' ? 'archived' : 'draft';
  const next = {
    id,
    title: String(input.title || '').slice(0, 100),
    summary: String(input.summary || '').slice(0, 240),
    author: String(input.author || '').slice(0, 40),
    collection: String(input.collection || '').slice(0, 40),
    tags: Array.isArray(input.tags) ? input.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10) : [],
    coverUrl: String(input.coverUrl || '').slice(0, 1200000),
    coverPreset: Number.isFinite(Number(input.coverPreset)) ? Number(input.coverPreset) : 0,
    coverPosition: (() => {
      const p = input.coverPosition && typeof input.coverPosition === 'object' ? input.coverPosition : existing.coverPosition;
      if (!p || typeof p !== 'object') return { x: 50, y: 50, scale: 1 };
      const x = Number.isFinite(Number(p.x)) ? Math.min(100, Math.max(0, Math.round(Number(p.x) * 10) / 10)) : 50;
      const y = Number.isFinite(Number(p.y)) ? Math.min(100, Math.max(0, Math.round(Number(p.y) * 10) / 10)) : 50;
      const scale = Number.isFinite(Number(p.scale)) ? Math.min(2.5, Math.max(1, Math.round(Number(p.scale) * 100) / 100)) : 1;
      return { x, y, scale };
    })(),
    theme: String(input.theme || 'warm-paper').slice(0, 32),
    status,
    isOriginal: input.isOriginal !== false,
    pinned: Boolean(input.pinned),
    allowComments: input.allowComments !== false,
    contentHtml: String(input.contentHtml || '').slice(0, 2500000),
    views: existing.views || 0,
    likes: existing.likes || 0,
    comments: Array.isArray(existing.comments) ? existing.comments : [],
    createdAt: existing.createdAt || now,
    updatedAt: now,
    publishedAt: status === 'published' ? (existing.publishedAt || now) : (existing.publishedAt || ''),
  };

  // 云端历史版本自动保护：若已有文章的标题发生变化、或正文大幅变动/间隔超 2 分钟，先将旧版自动备份至 data/history/<id>.json（保留最近 15 版），任何意外覆写都可在云端找回！
  if (existingDirect && (existingDirect.title || existingDirect.contentHtml)) {
    const oldTitle = String(existingDirect.title || '').trim();
    const newTitle = next.title.trim();
    const oldHtml = String(existingDirect.contentHtml || '');
    const newHtml = next.contentHtml;
    const titleChanged = Boolean(oldTitle && oldTitle !== newTitle);
    const contentChanged = oldHtml !== newHtml;
    const prevUpdatedMs = new Date(existingDirect.updatedAt || 0).getTime();
    const elapsedMs = Date.now() - (Number.isFinite(prevUpdatedMs) ? prevUpdatedMs : 0);
    const shrankSignificantly = oldHtml.length > 60 && newHtml.length < oldHtml.length * 0.85;
    if (contentChanged && (titleChanged || shrankSignificantly || elapsedMs > 120000)) {
      try {
        const hist = (await kvGetJson(`history/${id}`, [])) || [];
        const listHist = Array.isArray(hist) ? hist : [];
        listHist.unshift({
          savedAt: existingDirect.updatedAt || now,
          title: oldTitle,
          summary: existingDirect.summary || '',
          contentHtml: oldHtml,
          status: existingDirect.status || 'draft',
        });
        await kvSetJson(`history/${id}`, listHist.slice(0, 15));
      } catch {
        // 历史归档不阻塞主保存流程
      }
    }
  }

  // 第 1 步：先确保单篇独立文件安全落盘（哪怕后续索引发生极端并发，单篇原文也 100% 永不丢失）
  await kvSetJson(`articles/${id}`, next);

  // 第 2 步：读取最新聚合索引并合并写入
  const list = await loadAllArticlesFast();
  const idx = list.findIndex((a) => a.id === id);
  if (idx >= 0) list[idx] = next;
  else list.unshift(next);
  const sorted = sortArticlesList(list);
  const ids = sorted.map((a) => a.id);

  await Promise.all([
    kvSetJson('articles_bundle', sorted),
    kvSetJson('article_ids', ids),
  ]);
  return next;
}

export async function getArticleHistory(id) {
  const safeId = sanitizeId(id);
  if (!safeId) return [];
  const hist = await kvGetJson(`history/${safeId}`, []);
  return Array.isArray(hist) ? hist : [];
}

// ===== 云端回收站（软删除，永远可一键找回） =====
function sortTrashList(list = []) {
  return [...list].sort((a, b) => new Date(b.deletedAt || 0).getTime() - new Date(a.deletedAt || 0).getTime());
}

export async function listTrashArticles() {
  const stored = await kvGetJson('trash', []);
  return Array.isArray(stored) ? sortTrashList(stored) : [];
}

export async function moveArticleToTrash(id) {
  const safeId = sanitizeId(id);
  if (!safeId) return null;
  const list = await loadAllArticlesFast();
  const direct = await kvGetJson(`articles/${safeId}`, null);
  const target = direct || list.find((a) => a.id === safeId) || null;

  const remaining = list.filter((a) => a.id !== safeId);
  const ids = remaining.map((a) => a.id);

  let trashedEntry = null;
  if (target) {
    const now = new Date().toISOString();
    trashedEntry = {
      ...target,
      previousStatus: target.status || 'draft',
      deletedAt: now,
    };
    const trash = (await listTrashArticles()).filter((a) => a.id !== safeId);
    trash.unshift(trashedEntry);
    await Promise.all([
      kvSetJson(`trash/${safeId}`, trashedEntry),
      kvSetJson('trash', sortTrashList(trash).slice(0, 200)),
    ]);
  }

  await Promise.all([
    kvDelete(`articles/${safeId}`),
    kvSetJson('articles_bundle', remaining),
    kvSetJson('article_ids', ids),
  ]);
  return trashedEntry;
}

export async function restoreTrashArticle(id, targetStatus = '') {
  const safeId = sanitizeId(id);
  if (!safeId) return null;
  const trash = await listTrashArticles();
  const direct = await kvGetJson(`trash/${safeId}`, null);
  const entry = direct || trash.find((a) => a.id === safeId) || null;
  if (!entry) return null;

  const { deletedAt, previousStatus, ...rest } = entry;
  const nextStatus =
    targetStatus === 'published' || targetStatus === 'archived' || targetStatus === 'draft'
      ? targetStatus
      : previousStatus === 'archived'
        ? 'archived'
        : 'draft';

  const restored = await upsertArticle({ ...rest, id: safeId, status: nextStatus });
  const nextTrash = trash.filter((a) => a.id !== safeId);
  await Promise.all([
    kvDelete(`trash/${safeId}`),
    kvSetJson('trash', nextTrash),
  ]);
  return restored;
}

export async function purgeTrashArticle(id) {
  const safeId = sanitizeId(id);
  if (!safeId) return false;
  const nextTrash = (await listTrashArticles()).filter((a) => a.id !== safeId);
  await Promise.all([
    kvDelete(`trash/${safeId}`),
    kvSetJson('trash', nextTrash),
  ]);
  return true;
}

export async function emptyTrash() {
  const trash = await listTrashArticles();
  await Promise.all([
    ...trash.map((a) => kvDelete(`trash/${sanitizeId(a.id)}`).catch(() => {})),
    kvSetJson('trash', []),
  ]);
  return true;
}

export async function removeArticle(id) {
  await moveArticleToTrash(id);
  return true;
}

export async function saveExactArticle(article) {
  // 互动操作（阅读量/点赞/留言）只合并互动字段，绝不拿旧快照覆盖作者正在编辑的最新正文！
  const latest = (await kvGetJson(`articles/${article.id}`, null)) || article;
  const merged = {
    ...latest,
    views: article.views,
    likes: article.likes,
    comments: Array.isArray(article.comments) ? article.comments : (latest.comments || []),
  };
  await kvSetJson(`articles/${merged.id}`, merged);
  const list = await loadAllArticlesFast();
  const idx = list.findIndex((a) => a.id === merged.id);
  if (idx >= 0) list[idx] = merged;
  else list.unshift(merged);
  await kvSetJson('articles_bundle', sortArticlesList(list));
  return merged;
}

// ===== 碎片化小 Note（碎念） =====
function sortNotes(list) {
  return [...list].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

export async function listNotes() {
  const stored = await kvGetJson('notes', null);
  if (Array.isArray(stored)) return sortNotes(stored);
  await kvSetJson('notes', SEED_NOTES);
  return sortNotes(SEED_NOTES);
}

export async function createNote({ id = '', content, tag = '', createdAt = '' }) {
  const notes = await listNotes();
  const cleanContent = String(content || '').trim().slice(0, 1000);
  const cleanTag = String(tag || '').trim().slice(0, 20);
  const safeId = sanitizeId(id) || `note-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const existing = notes.find((n) => n.id === safeId);
  if (existing) {
    return { note: existing, notes };
  }
  const isoDate = createdAt && !Number.isNaN(Date.parse(createdAt))
    ? new Date(createdAt).toISOString()
    : new Date().toISOString();
  const note = {
    id: safeId,
    content: cleanContent,
    tag: cleanTag,
    pinned: false,
    createdAt: isoDate,
  };
  const next = sortNotes([note, ...notes]).slice(0, 500);
  await kvSetJson('notes', next);
  return { note, notes: next };
}

export async function mergeNotes(incomingList = []) {
  const existing = await listNotes();
  const byId = new Map(existing.map((n) => [n.id, n]));
  const existingSigs = new Set(existing.map((n) => `${(n.content || '').trim()}::${(n.tag || '').trim()}`));
  let mergedCount = 0;

  for (const raw of Array.isArray(incomingList) ? incomingList : []) {
    if (!raw || typeof raw !== 'object') continue;
    const content = String(raw.content || '').trim().slice(0, 1000);
    if (!content) continue;
    const safeId = sanitizeId(raw.id) || `note-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    if (safeId === 'note-welcome-1') continue;
    const tag = String(raw.tag || '').trim().slice(0, 20);
    const sig = `${content}::${tag}`;
    if (byId.has(safeId) || existingSigs.has(sig)) continue;
    const isoDate = raw.createdAt && !Number.isNaN(Date.parse(raw.createdAt))
      ? new Date(raw.createdAt).toISOString()
      : new Date().toISOString();
    const note = {
      id: safeId,
      content,
      tag,
      pinned: Boolean(raw.pinned),
      createdAt: isoDate,
    };
    byId.set(safeId, note);
    existingSigs.add(sig);
    mergedCount += 1;
  }

  const next = sortNotes([...byId.values()]).slice(0, 500);
  if (mergedCount > 0) {
    await kvSetJson('notes', next);
  }
  return { mergedCount, notes: next };
}

export async function updateNote(id, patch = {}) {
  const safeId = sanitizeId(id);
  const notes = await listNotes();
  const next = notes.map((n) => {
    if (n.id !== safeId) return n;
    return {
      ...n,
      content: patch.content !== undefined ? String(patch.content).trim().slice(0, 1000) : n.content,
      tag: patch.tag !== undefined ? String(patch.tag).trim().slice(0, 20) : n.tag,
      pinned: patch.togglePin ? !n.pinned : n.pinned,
    };
  });
  const sorted = sortNotes(next);
  await kvSetJson('notes', sorted);
  return sorted;
}

export async function removeNote(id) {
  const safeId = sanitizeId(id);
  const notes = (await listNotes()).filter((n) => n.id !== safeId);
  await kvSetJson('notes', notes);
  return sortNotes(notes);
}

// ===== 关系白板（Heptabase 风格画布） =====
export async function getBoardsData() {
  const stored = await kvGetJson('boards', null);
  if (stored && Array.isArray(stored.boards)) {
    return {
      activeBoardId: stored.activeBoardId || (stored.boards[0]?.id || ''),
      boards: stored.boards,
      updatedAt: stored.updatedAt || '',
    };
  }
  return { activeBoardId: '', boards: [], updatedAt: '' };
}

export async function saveBoardsData(payload = {}) {
  const rawBoards = Array.isArray(payload.boards) ? payload.boards.slice(0, 30) : [];
  const cleanedBoards = rawBoards.map((b, idx) => ({
    id: sanitizeId(b.id) || `board-${Date.now().toString(36)}-${idx}`,
    name: String(b.name || '未命名白板').trim().slice(0, 40) || '未命名白板',
    viewport: {
      x: Number.isFinite(Number(b.viewport?.x)) ? Number(b.viewport.x) : 0,
      y: Number.isFinite(Number(b.viewport?.y)) ? Number(b.viewport.y) : 0,
      zoom: Number.isFinite(Number(b.viewport?.zoom)) ? Math.min(2, Math.max(0.25, Number(b.viewport.zoom))) : 1,
    },
    sections: Array.isArray(b.sections) ? b.sections.slice(0, 60) : [],
    nodes: Array.isArray(b.nodes) ? b.nodes.slice(0, 300) : [],
    edges: Array.isArray(b.edges) ? b.edges.slice(0, 500) : [],
    updatedAt: new Date().toISOString(),
  }));
  const next = {
    activeBoardId: sanitizeId(payload.activeBoardId) || (cleanedBoards[0]?.id || ''),
    boards: cleanedBoards,
    updatedAt: new Date().toISOString(),
  };
  await kvSetJson('boards', next);
  return next;
}

export function sanitizeId(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
}

// ===== 管理员会话认证 (HMAC-SHA256 HttpOnly Cookie) =====
const COOKIE_NAME = 'inkpress_session';

function getSessionSecret() {
  const base = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || '';
  return crypto.createHash('sha256').update(`inkpress::${base}`).digest('hex');
}

export function isAuthRequired() {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim());
}

export function verifyPassword(input) {
  const expected = (process.env.ADMIN_PASSWORD || '').trim();
  if (!expected) return true;
  const a = Buffer.from(String(input || ''));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionCookie() {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 14; // 14 天
  const payload = `admin.${exp}`;
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  const token = `${payload}.${sig}`;
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 14}${secure}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function isAdminAuthenticated(req) {
  if (!isAuthRequired()) return true;
  const cookieHeader = req.headers?.cookie || '';
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return false;
  const parts = match[1].split('.');
  if (parts.length !== 3) return false;
  const [role, expStr, sig] = parts;
  if (role !== 'admin') return false;
  const exp = Number(expStr);
  if (!exp || Date.now() > exp) return false;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(`${role}.${expStr}`).digest('hex');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  return JSON.parse(raw);
}
