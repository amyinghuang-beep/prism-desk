import crypto from 'node:crypto';
import { isAdminAuthenticated, sendJson, readJsonBody } from './_lib/store.js';
import {
  getObjectStorageConfig,
  putBinaryObject,
  buildMediaPublicUrl,
} from './_lib/object-storage.js';

async function readRawBuffer(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body instanceof Uint8Array) return Buffer.from(req.body);
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

// 优先上传至阿里云 OSS / 腾讯云 COS（香港/新加坡节点）；支持直接二进制上传（免 Base64 膨胀与解析卡顿）及 JSON dataUrl 兼容
export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!isAdminAuthenticated(req)) return sendJson(res, 401, { error: '请先登录创作后台' });

  try {
    const rawContentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    let mime = '';
    let buffer = null;

    if (rawContentType.startsWith('image/')) {
      mime = rawContentType;
      buffer = await readRawBuffer(req);
      if (!buffer || !buffer.length) return sendJson(res, 400, { error: '图片内容为空' });
      if (buffer.length > 10 * 1024 * 1024) return sendJson(res, 413, { error: '单张图片不能超过 10MB' });
    } else {
      const body = await readJsonBody(req);
      const dataUrl = String(body.dataUrl || '');
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) return sendJson(res, 400, { error: '无效的图片格式' });
      mime = match[1];
      buffer = Buffer.from(match[2], 'base64');
    }

    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg';
    const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

    // 1. 优先：阿里云 OSS / 腾讯云 COS
    const objCfg = getObjectStorageConfig();
    if (objCfg.enabled) {
      const key = `media/${filename}`;
      await putBinaryObject(key, buffer, mime);
      return sendJson(res, 200, {
        ok: true,
        url: buildMediaPublicUrl(key),
        key,
        provider: objCfg.provider,
      });
    }

    // 2. 备选：Vercel Blob
    const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
    if (blobToken) {
      const pathname = `prism-desk/${filename}`;
      const uploadRes = await fetch(`https://blob.vercel-storage.com/${pathname}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${blobToken}`,
          'x-api-version': '7',
          'x-content-type': mime,
          'x-add-random-suffix': '0',
        },
        body: buffer,
      });
      if (!uploadRes.ok) {
        const txt = await uploadRes.text().catch(() => '');
        return sendJson(res, 502, { error: `Blob 上传失败: ${txt}` });
      }
      const result = await uploadRes.json();
      return sendJson(res, 200, { ok: true, url: result.url, provider: 'vercel-blob' });
    }

    return sendJson(res, 501, { error: '尚未配置云端图片存储，前端将自动内嵌压缩图' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '图片上传失败' });
  }
}
