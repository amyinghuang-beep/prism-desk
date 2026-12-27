import {
  verifyPassword,
  createSessionCookie,
  clearSessionCookie,
  isAuthRequired,
  isAdminAuthenticated,
  sendJson,
  readJsonBody,
} from './_lib/store.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return sendJson(res, 200, {
      authRequired: isAuthRequired(),
      authenticated: isAdminAuthenticated(req),
    });
  }

  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });

  try {
    const body = await readJsonBody(req);
    if (body.action === 'logout') {
      res.setHeader('Set-Cookie', clearSessionCookie());
      return sendJson(res, 200, { ok: true });
    }

    if (!verifyPassword(body.password)) {
      return sendJson(res, 401, { error: '管理员密码不正确，请重试' });
    }
    res.setHeader('Set-Cookie', createSessionCookie());
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '认证失败' });
  }
}
