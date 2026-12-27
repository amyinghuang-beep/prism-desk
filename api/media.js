import { getObjectStorageConfig, getPresignedMediaUrl } from './_lib/object-storage.js';
import { sendJson } from './_lib/store.js';

/**
 * 私有 Bucket 图片直连跳转接口：
 * 仅允许访问 media/ 目录下的图片，302 跳转至阿里云 OSS / 腾讯云 COS 1 小时签名直链，
 * 浏览器直接从香港/新加坡对象存储拉图，不消耗 Vercel 图片流量，且 Bucket 可保持默认「私有」安全模式！
 */
export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });

  const cfg = getObjectStorageConfig();
  if (!cfg.enabled) return sendJson(res, 404, { error: '对象存储未配置' });

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const key = String(url.searchParams.get('key') || '').trim();

  // 严格限制仅允许 media/ 下的安全文件名，绝对禁止访问 data/
  if (!/^media\/[a-zA-Z0-9._-]+$/.test(key)) {
    return sendJson(res, 400, { error: '非法的媒体路径' });
  }

  try {
    const signedUrl = getPresignedMediaUrl(key, 3600);
    res.statusCode = 302;
    res.setHeader('Location', signedUrl);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.end();
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '媒体签名失败' });
  }
}
