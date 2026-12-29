import { getObjectStorageConfig, getBinaryObject } from './_lib/object-storage.js';
import { sendJson } from './_lib/store.js';

function guessImageMime(key, fallbackType = '') {
  if (fallbackType && fallbackType.startsWith('image/')) return fallbackType;
  const lower = String(key || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

/**
 * 同源图片直出代理接口（香港节点 hkg1 直连腾讯云香港 COS）：
 * - 彻底消除 302 跨域跳转至 *.myqcloud.com 导致的 Safari 网页 App 裂图、签名过期与 COS 强制 attachment 下载问题；
 * - 每张上传图片均有唯一随机文件名，配合 1 年 immutable 浏览器 + CDN 缓存，每张图只从腾讯云拉取一次，几乎零 COS 下行流量。
 */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const cfg = getObjectStorageConfig();
  if (!cfg.enabled) return sendJson(res, 404, { error: '对象存储未配置' });

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const key = String(url.searchParams.get('key') || '').trim();

  // 严格限制仅允许 media/ 下的安全文件名，绝对禁止访问 data/
  if (!/^media\/[a-zA-Z0-9._-]+$/.test(key)) {
    return sendJson(res, 400, { error: '非法的媒体路径' });
  }

  try {
    const obj = await getBinaryObject(key);
    if (!obj) return sendJson(res, 404, { error: '图片不存在' });

    const mime = guessImageMime(key, obj.contentType);
    res.statusCode = 200;
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Length', String(obj.buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    if (obj.etag) res.setHeader('ETag', obj.etag);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(obj.buffer);
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '图片加载失败' });
  }
}
