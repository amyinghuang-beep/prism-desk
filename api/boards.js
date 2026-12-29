import {
  getActiveStorageInfo,
  getBoardsData,
  saveBoardsData,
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

    if (req.method === 'GET') {
      const data = await getBoardsData();
      return sendJson(res, 200, data);
    }

    if (req.method === 'POST') {
      if (!isAdminAuthenticated(req)) {
        return sendJson(res, 401, { error: '请先登录后台再保存白板' });
      }
      const body = await readJsonBody(req);
      const saved = await saveBoardsData(body);
      return sendJson(res, 200, { ok: true, ...saved });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '白板服务异常' });
  }
}
