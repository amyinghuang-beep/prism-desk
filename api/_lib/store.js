import crypto from 'node:crypto';

export const DEFAULT_SETTINGS = {
  siteName: '墨笺专栏',
  authorName: '安影',
  bio: '独立思考，认真写作。一个完全属于自己的中文长文空间，安静、自由、长期留存。',
  avatarText: '墨',
  avatarColor: '#07c160',
  avatarUrl: '',
  defaultTheme: 'wechat-classic',
  footerNote: '本文首发于个人独立专栏，欢迎分享链接，转载请注明出处。',
  collections: ['随笔与思考', '方法与工具', '阅读札记'],
};

const SEED_ARTICLES = [
  {
    id: 'welcome-independent-writing',
    title: '为什么我决定告别公众号，搭建一个完全属于自己的写作平台',
    summary: '当我们把每一篇认真写下的文字交托给封闭平台，也就交出了排版自由、修改权和长期存档权。这篇文章记录我搬回独立网页专栏的初衷。',
    author: '安影',
    collection: '随笔与思考',
    tags: ['写作', '独立博客', '数字花园'],
    coverUrl: '',
    coverPreset: 0,
    theme: 'wechat-classic',
    status: 'published',
    isOriginal: true,
    pinned: true,
    allowComments: true,
    views: 128,
    likes: 24,
    comments: [
      {
        id: 'c-demo-1',
        author: '林澈',
        content: '这个排版阅读起来太舒服了，比公众号清爽很多，没有底部杂乱的广告和推荐。',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
        pinned: true,
      },
    ],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 36).toISOString(),
    contentHtml: `<p>写文章这件事，原本应该非常单纯：打开一张干净的纸，把脑子里反复打磨过的念头落成句子，再发给愿意静下心来读完的人。</p><p>过去几年里，微信公众号确实培养了一代中文读者的长文阅读习惯——居中的 <strong>677px 黄金栏宽</strong>、克制的留白、舒适的行距，让手机和电脑上的阅读都像翻开一本精致的小册子。</p><blockquote><p>真正让人留恋的从来不是平台本身，而是那种「写得顺手、读得舒服」的排版质感。</p></blockquote><h2>一、为什么想要一个自己的写作空间？</h2><p>随着文章越写越多，封闭平台的束缚也越来越明显：</p><ul><li><strong>随时修改的自由</strong>：发出去之后发现错别字或想补充新思考，不必再受字数修改限制。</li><li><strong>链接开放与长期留存</strong>：每一篇文章都拥有干净、永久、任何浏览器都能直接打开的网址。</li><li><strong>更安静的阅读体验</strong>：没有弹窗广告，读者打开页面就是纯粹的文字。</li></ul><div class="wx-callout"><div class="wx-callout-title">写作台小贴士</div><p>点击页面右上角的「创作后台」，你可以像在公众号后台一样编辑这篇文章：支持直接粘贴图片、输入 <code>/</code> 呼出排版菜单、一键切换 6 套公众号风排版主题，还能在手机预览框里查看最终效果。</p></div><hr /><p>愿这里成为你长期写作、沉淀思考的安静角落。现在就可以进入创作后台，写下你的第一篇正式文章。</p>`,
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
