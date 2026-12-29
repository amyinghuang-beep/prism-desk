import crypto from 'node:crypto';

/**
 * 零依赖对象存储引擎：原生支持 阿里云 OSS 与 腾讯云 COS（特别适合香港 / 新加坡免备案节点）
 * 同时承载文章 JSON 数据（data/*）与图片素材（media/*），无需额外数据库或 Vercel Blob。
 */

function normalizeAliyunRegion(raw = '') {
  const r = String(raw || '').trim().toLowerCase();
  if (!r) return 'oss-cn-hongkong';
  return r.startsWith('oss-') ? r : `oss-${r}`;
}

export function getObjectStorageConfig() {
  const providerHint = String(process.env.STORAGE_PROVIDER || '').trim().toLowerCase();

  // 1. 阿里云 OSS 配置检测
  const ossBucket = (process.env.OSS_BUCKET || '').trim();
  const ossAk = (process.env.OSS_ACCESS_KEY_ID || '').trim();
  const ossSk = (process.env.OSS_ACCESS_KEY_SECRET || '').trim();
  const ossRegion = normalizeAliyunRegion(process.env.OSS_REGION || 'oss-cn-hongkong');
  const ossPublicDomain = (process.env.OSS_PUBLIC_DOMAIN || '').trim().replace(/\/+$/, '');
  const ossEnabled = Boolean(ossBucket && ossAk && ossSk);

  // 2. 腾讯云 COS 配置检测
  const cosBucket = (process.env.COS_BUCKET || '').trim();
  const cosSid = (process.env.COS_SECRET_ID || '').trim();
  const cosSkey = (process.env.COS_SECRET_KEY || '').trim();
  const cosRegion = (process.env.COS_REGION || 'ap-hongkong').trim().toLowerCase();
  const cosPublicDomain = (process.env.COS_PUBLIC_DOMAIN || '').trim().replace(/\/+$/, '');
  const cosEnabled = Boolean(cosBucket && cosSid && cosSkey);

  const publicRead = String(process.env.STORAGE_PUBLIC_READ || '').trim().toLowerCase() === 'true';

  if ((providerHint === 'tencent-cos' || providerHint === 'cos') && cosEnabled) {
    return {
      enabled: true,
      provider: 'tencent-cos',
      label: '腾讯云 COS',
      bucket: cosBucket,
      region: cosRegion,
      host: `${cosBucket}.cos.${cosRegion}.myqcloud.com`,
      secretId: cosSid,
      secretKey: cosSkey,
      publicDomain: cosPublicDomain,
      publicRead,
    };
  }

  if (ossEnabled) {
    return {
      enabled: true,
      provider: 'aliyun-oss',
      label: '阿里云 OSS',
      bucket: ossBucket,
      region: ossRegion,
      host: `${ossBucket}.${ossRegion}.aliyuncs.com`,
      accessKeyId: ossAk,
      accessKeySecret: ossSk,
      publicDomain: ossPublicDomain,
      publicRead,
    };
  }

  if (cosEnabled) {
    return {
      enabled: true,
      provider: 'tencent-cos',
      label: '腾讯云 COS',
      bucket: cosBucket,
      region: cosRegion,
      host: `${cosBucket}.cos.${cosRegion}.myqcloud.com`,
      secretId: cosSid,
      secretKey: cosSkey,
      publicDomain: cosPublicDomain,
      publicRead,
    };
  }

  return { enabled: false, provider: null, label: '' };
}

function cleanKey(key) {
  return String(key || '').replace(/^\/+/, '');
}

// ===== 阿里云 OSS 签名 (官方 V1 HMAC-SHA1) =====
function buildAliyunAuthHeader(cfg, method, key, contentType, gmtDate) {
  const canonicalResource = `/${cfg.bucket}/${cleanKey(key)}`;
  const stringToSign = `${method.toUpperCase()}\n\n${contentType || ''}\n${gmtDate}\n${canonicalResource}`;
  const signature = crypto
    .createHmac('sha1', cfg.accessKeySecret)
    .update(stringToSign, 'utf8')
    .digest('base64');
  return `OSS ${cfg.accessKeyId}:${signature}`;
}

function buildAliyunPresignedGetUrl(cfg, key, ttlSeconds = 7200, { stableBucket = false } = {}) {
  const k = cleanKey(key);
  const nowSec = stableBucket
    ? Math.floor(Date.now() / 1000 / 1800) * 1800
    : Math.floor(Date.now() / 1000);
  const expires = nowSec + ttlSeconds;
  const stringToSign = `GET\n\n\n${expires}\n/${cfg.bucket}/${k}`;
  const sig = crypto
    .createHmac('sha1', cfg.accessKeySecret)
    .update(stringToSign, 'utf8')
    .digest('base64');
  const base = cfg.publicDomain || `https://${cfg.host}`;
  return `${base}/${k}?OSSAccessKeyId=${encodeURIComponent(cfg.accessKeyId)}&Expires=${expires}&Signature=${encodeURIComponent(sig)}`;
}

// ===== 腾讯云 COS 签名 (官方 REST SHA1) =====
function buildTencentCosAuth(cfg, method, key, ttlSeconds = 3600, { stableBucket = false, queryParams = null } = {}) {
  const k = cleanKey(key);
  const now = stableBucket
    ? Math.floor(Date.now() / 1000 / 1800) * 1800
    : Math.floor(Date.now() / 1000);
  const keyTime = `${now - 60};${now + ttlSeconds}`;
  const signKey = crypto.createHmac('sha1', cfg.secretKey).update(keyTime).digest('hex');
  const qEntries = queryParams
    ? Object.entries(queryParams)
        .map(([qk, qv]) => [encodeURIComponent(String(qk).toLowerCase()), encodeURIComponent(String(qv ?? ''))])
        .sort((a, b) => a[0].localeCompare(b[0]))
    : [];
  const urlParamList = qEntries.map(([qk]) => qk).join(';');
  const httpParams = qEntries.map(([qk, qv]) => `${qk}=${qv}`).join('&');
  const httpString = `${method.toLowerCase()}\n/${k}\n${httpParams}\nhost=${cfg.host.toLowerCase()}\n`;
  const sha1HttpString = crypto.createHash('sha1').update(httpString).digest('hex');
  const stringToSign = `sha1\n${keyTime}\n${sha1HttpString}\n`;
  const signature = crypto.createHmac('sha1', signKey).update(stringToSign).digest('hex');
  return `q-sign-algorithm=sha1&q-ak=${encodeURIComponent(cfg.secretId)}&q-sign-time=${keyTime}&q-key-time=${keyTime}&q-header-list=host&q-url-param-list=${urlParamList}&q-signature=${signature}`;
}

function buildTencentPresignedGetUrl(cfg, key, ttlSeconds = 7200, { stableBucket = false } = {}) {
  const k = cleanKey(key);
  const auth = buildTencentCosAuth(cfg, 'GET', k, ttlSeconds, { stableBucket });
  const base = cfg.publicDomain || `https://${cfg.host}`;
  return `${base}/${k}?${auth}`;
}

async function signedFetch(method, key, { body = undefined, contentType = '' } = {}) {
  const cfg = getObjectStorageConfig();
  if (!cfg.enabled) throw new Error('OBJECT_STORAGE_NOT_CONFIGURED');
  const k = cleanKey(key);
  const url = `https://${cfg.host}/${k}`;
  const headers = {};

  if (contentType) headers['Content-Type'] = contentType;

  if (cfg.provider === 'aliyun-oss') {
    const gmtDate = new Date().toUTCString();
    headers.Date = gmtDate;
    headers.Authorization = buildAliyunAuthHeader(cfg, method, k, contentType, gmtDate);
  } else {
    headers.Host = cfg.host;
    headers.Authorization = buildTencentCosAuth(cfg, method, k, 600);
  }

  return fetch(url, {
    method,
    headers,
    body,
    cache: 'no-store',
  });
}

export async function getJsonObject(key, fallback = null) {
  const res = await signedFetch('GET', key);
  if (res.status === 404) return fallback;
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`对象存储读取失败 (${res.status}): ${txt.slice(0, 200)}`);
  }
  const text = await res.text();
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export async function putJsonObject(key, value) {
  const body = JSON.stringify(value);
  const res = await signedFetch('PUT', key, {
    body,
    contentType: 'application/json; charset=utf-8',
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`对象存储写入失败 (${res.status}): ${txt.slice(0, 200)}`);
  }
  return true;
}

export async function putBinaryObject(key, buffer, contentType) {
  const res = await signedFetch('PUT', key, {
    body: buffer,
    contentType: contentType || 'application/octet-stream',
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`图片上传对象存储失败 (${res.status}): ${txt.slice(0, 200)}`);
  }
  return true;
}

export async function getBinaryObject(key) {
  const res = await signedFetch('GET', key);
  if (res.status === 404) return null;
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`对象存储图片读取失败 (${res.status}): ${txt.slice(0, 200)}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const contentType = res.headers.get('content-type') || '';
  const etag = res.headers.get('etag') || '';
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType,
    etag,
  };
}

export async function deleteObject(key) {
  const res = await signedFetch('DELETE', key);
  if (res.status === 404) return true;
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`对象存储删除失败 (${res.status}): ${txt.slice(0, 200)}`);
  }
  return true;
}

export async function listObjectKeys(prefix = '') {
  const cfg = getObjectStorageConfig();
  if (!cfg.enabled) return [];
  const queryParams = { prefix: cleanKey(prefix), 'max-keys': '1000' };
  const qs = new URLSearchParams(queryParams).toString();
  const url = `https://${cfg.host}/?${qs}`;
  const headers = {};
  if (cfg.provider === 'aliyun-oss') {
    const gmtDate = new Date().toUTCString();
    headers.Date = gmtDate;
    headers.Authorization = buildAliyunAuthHeader(cfg, 'GET', '', '', gmtDate);
  } else {
    headers.Host = cfg.host;
    headers.Authorization = buildTencentCosAuth(cfg, 'GET', '', 600, { queryParams });
  }
  const res = await fetch(url, { method: 'GET', headers, cache: 'no-store' });
  if (!res.ok) return [];
  const xml = await res.text();
  const keys = [];
  const re = /<Key>([^<]+)<\/Key>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    keys.push(m[1]);
  }
  return keys;
}

/**
 * 返回可供浏览器直接显示的图片 URL：
 * - 若配置了自定义域名或 STORAGE_PUBLIC_READ=true，直接返回高速直链；
 * - 若 Bucket 保持默认「私有」安全模式，则返回 /api/media?key=...（自动 302 跳转到 1 小时签名直链，零 Vercel 流量且私有桶开箱即用）。
 */
export function buildMediaPublicUrl(key) {
  const cfg = getObjectStorageConfig();
  const k = cleanKey(key);
  if (cfg.publicDomain) {
    return `${cfg.publicDomain}/${k}`;
  }
  if (cfg.publicRead) {
    return `https://${cfg.host}/${k}`;
  }
  return `/api/media?key=${encodeURIComponent(k)}&v=2`;
}

export function getPresignedMediaUrl(key, ttlSeconds = 7200, opts = {}) {
  const cfg = getObjectStorageConfig();
  if (!cfg.enabled) throw new Error('OBJECT_STORAGE_NOT_CONFIGURED');
  if (cfg.provider === 'aliyun-oss') {
    return buildAliyunPresignedGetUrl(cfg, key, ttlSeconds, opts);
  }
  return buildTencentPresignedGetUrl(cfg, key, ttlSeconds, opts);
}
