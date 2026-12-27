import crypto from 'node:crypto';
import { isAdminAuthenticated, sendJson, readJsonBody } from './_lib/store.js';

// 可选：配置 Vercel Blob (BLOB_READ_WRITE_TOKEN) 后，图片自动存入 CDN，大幅减小文章体积
export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  if (!isAdminAuthenticated(req)) return sendJson(res, 401, { error: '请先登录创作后台' });

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return sendJson(res, 501, { error: 'Vercel Blob 未配置，前端将自动内嵌压缩图' });
  }

  try {
    const body = await readJsonBody(req);
    const dataUrl = String(body.dataUrl || '');
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) return sendJson(res, 400, { error: '无效的图片格式' });

    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const pathname = `inkpress/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

    const uploadRes = await fetch(`https://blob.vercel-storage.com/${pathname}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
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
    return sendJson(res, 200, { ok: true, url: result.url });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '图片上传失败' });
  }
}
