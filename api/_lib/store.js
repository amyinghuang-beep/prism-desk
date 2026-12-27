import crypto from 'node:crypto';

export const DEFAULT_SETTINGS = {
  siteName: '三棱镜台 Prism Desk',
  authorName: 'ANYING',
  bio: '认知公式化，决策诗歌化，执行格式化。',
  avatarText: '△',
  avatarColor: '#7d5233',
  avatarUrl: '',
  defaultTheme: 'warm-paper',
  footerNote: '三棱镜台 Prism Desk · 认知公式化 · 决策诗歌化 · 执行格式化',
  collections: ['认知公式化', '决策诗歌化', '执行格式化'],
};

const SEED_ARTICLES = [
  {
    id: 'anying-manifesto',
    title: '认知公式化，决策诗歌化，执行格式化',
    summary: '把混沌的世界压缩成可计算的公式，把关键的选择写进克制的诗行，再把日常的行动落入稳定的格式。这是三棱镜台 Prism Desk 的写作坐标系。',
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
    contentHtml: `<p>大多数人的内耗，源于三件事混在了一起：用情绪去理解世界，用焦虑去做选择，用临时起意去执行。</p><p><strong>三棱镜台 Prism Desk</strong> 像一座思想三棱镜，试图把这三层彻底分光拆开，让每一层都回到它最锋利的形态。</p><h2>一、认知公式化</h2><div class="wx-formula-card"><div class="wx-formula-label">认知公式 · FORMULA</div><div class="wx-formula-expr">清醒度 = 有效结构 ÷ 情绪噪音</div></div><h2>二、决策诗歌化</h2><div class="wx-poem-block"><p>凡事问归处，</p><p>不与噪音争；</p><p>该舍一念断，</p><p>既行步步生。</p></div><h2>三、执行格式化</h2><div class="wx-protocol-card"><div class="wx-protocol-title">执行协议 · PROTOCOL</div><ol><li><strong>定界</strong>：明确每次行动的唯一目标与截止边界；</li><li><strong>成模</strong>：把高频动作沉淀为固定模板与检查清单；</li><li><strong>复盘</strong>：用客观记录替代事后自责，反哺下一条公式。</li></ol></div>`,
  },
];

export function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  return { url, token, enabled: Boolean(url && token) };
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

export async function getSettings() {
  const raw = await redisCmd(['GET', 'inkpress:settings']);
  const stored = parseJson(raw, null);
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
  await redisCmd(['SET', 'inkpress:settings', JSON.stringify(merged)]);
  return merged;
}

async function ensureSeeded() {
  const flag = await redisCmd(['GET', 'inkpress:initialized']);
  if (flag) return;
  const ids = [];
  for (const art of SEED_ARTICLES) {
    await redisCmd(['SET', `inkpress:article:${art.id}`, JSON.stringify(art)]);
    ids.push(art.id);
  }
  await redisCmd(['SET', 'inkpress:article_ids', JSON.stringify(ids)]);
  await redisCmd(['SET', 'inkpress:initialized', '1']);
}

export async function listArticles({ includeDrafts = false } = {}) {
  await ensureSeeded();
  const rawIds = await redisCmd(['GET', 'inkpress:article_ids']);
  const ids = parseJson(rawIds, []);
  if (!ids.length) return [];

  const keys = ids.map((id) => `inkpress:article:${id}`);
  const rows = await redisCmd(['MGET', ...keys]);
  const list = (Array.isArray(rows) ? rows : [])
    .map((r) => parseJson(r, null))
    .filter(Boolean)
    .filter((a) => includeDrafts || a.status === 'published');

  return list.sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    const ta = new Date(a.publishedAt || a.updatedAt || 0).getTime();
    const tb = new Date(b.publishedAt || b.updatedAt || 0).getTime();
    return tb - ta;
  });
}

export async function getArticleById(id) {
  await ensureSeeded();
  const safeId = sanitizeId(id);
  if (!safeId) return null;
  const raw = await redisCmd(['GET', `inkpress:article:${safeId}`]);
  return parseJson(raw, null);
}

export async function upsertArticle(input) {
  await ensureSeeded();
  const now = new Date().toISOString();
  const id = sanitizeId(input.id) || `post-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const existing = (await getArticleById(id)) || {};

  const status = input.status === 'published' ? 'published' : 'draft';
  const next = {
    id,
    title: String(input.title || '').slice(0, 100),
    summary: String(input.summary || '').slice(0, 240),
    author: String(input.author || '').slice(0, 40),
    collection: String(input.collection || '').slice(0, 40),
    tags: Array.isArray(input.tags) ? input.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10) : [],
    coverUrl: String(input.coverUrl || '').slice(0, 1200000),
    coverPreset: Number.isFinite(Number(input.coverPreset)) ? Number(input.coverPreset) : 0,
    theme: String(input.theme || 'wechat-classic').slice(0, 32),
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

  await redisCmd(['SET', `inkpress:article:${id}`, JSON.stringify(next)]);

  const rawIds = await redisCmd(['GET', 'inkpress:article_ids']);
  const ids = parseJson(rawIds, []);
  if (!ids.includes(id)) {
    ids.unshift(id);
    await redisCmd(['SET', 'inkpress:article_ids', JSON.stringify(ids)]);
  }
  return next;
}

export async function removeArticle(id) {
  const safeId = sanitizeId(id);
  if (!safeId) return false;
  await redisCmd(['DEL', `inkpress:article:${safeId}`]);
  const rawIds = await redisCmd(['GET', 'inkpress:article_ids']);
  const ids = parseJson(rawIds, []).filter((x) => x !== safeId);
  await redisCmd(['SET', 'inkpress:article_ids', JSON.stringify(ids)]);
  return true;
}

export async function saveExactArticle(article) {
  await redisCmd(['SET', `inkpress:article:${article.id}`, JSON.stringify(article)]);
  return article;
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
