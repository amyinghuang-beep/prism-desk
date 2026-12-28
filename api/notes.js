import {
  getActiveStorageInfo,
  listNotes,
  createNote,
  mergeNotes,
  updateNote,
  removeNote,
  isAdminAuthenticated,
  sendJson,
  readJsonBody,
} from './_lib/store.js';

export default async function handler(req, res) {
  try {
    const storage = getActiveStorageInfo();
    if (!storage.enabled) {
      return sendJson(res, 503, { error: '尚未配置云端存储' });
    }

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const id = url.searchParams.get('id');
    const isAdmin = isAdminAuthenticated(req);

    if (req.method === 'GET') {
      const notes = await listNotes();
      return sendJson(res, 200, { notes });
    }

    if (req.method === 'POST') {
      if (!isAdmin) return sendJson(res, 401, { error: '请先输入后台密码登录' });
      const body = await readJsonBody(req);
      if (body.action === 'sync_merge' && Array.isArray(body.notes)) {
        const result = await mergeNotes(body.notes);
        return sendJson(res, 200, { ok: true, ...result });
      }
      if (body.action === 'toggle_pin' && body.id) {
        const notes = await updateNote(body.id, { togglePin: true });
        return sendJson(res, 200, { ok: true, notes });
      }
      if (body.id && body.action !== 'create') {
        const notes = await updateNote(body.id, {
          content: body.content,
          tag: body.tag,
        });
        return sendJson(res, 200, { ok: true, notes });
      }
      const content = String(body.content || '').trim();
      if (!content) return sendJson(res, 400, { error: '想法内容不能为空' });
      const result = await createNote({
        id: body.id || '',
        content,
        tag: body.tag || '',
        createdAt: body.createdAt || '',
      });
      return sendJson(res, 200, { ok: true, ...result });
    }

    if (req.method === 'DELETE') {
      if (!isAdmin) return sendJson(res, 401, { error: '请先输入后台密码登录' });
      if (!id) return sendJson(res, 400, { error: '缺少 Note ID' });
      const notes = await removeNote(id);
      return sendJson(res, 200, { ok: true, notes });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '碎念服务异常' });
  }
}
