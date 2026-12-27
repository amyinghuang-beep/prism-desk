import {
  getRedisConfig,
  getSettings,
  saveSettingsToStore,
  isAuthRequired,
  isAdminAuthenticated,
  DEFAULT_SETTINGS,
  sendJson,
  readJsonBody,
} from './_lib/store.js';

export default async function handler(req, res) {
  try {
    const redis = getRedisConfig();
    const authRequired = isAuthRequired();
    const authenticated = isAdminAuthenticated(req);
    const blobEnabled = Boolean(process.env.BLOB_READ_WRITE_TOKEN);

    if (req.method === 'GET') {
      if (!redis.enabled) {
        return sendJson(res, 200, {
          storageMode: 'browser-local',
          authRequired: false,
          authenticated: true,
          blobEnabled: false,
          settings: DEFAULT_SETTINGS,
        });
      }
      const settings = await getSettings();
      return sendJson(res, 200, {
        storageMode: 'cloud',
        authRequired,
        authenticated,
        blobEnabled,
        settings,
      });
    }

    if (req.method === 'POST') {
      if (!redis.enabled) {
        return sendJson(res, 503, { error: '尚未连接 Upstash Redis 云端存储' });
      }
      if (!authenticated) {
        return sendJson(res, 401, { error: '请先登录创作后台' });
      }
      const body = await readJsonBody(req);
      const saved = await saveSettingsToStore(body.settings || {});
      return sendJson(res, 200, { ok: true, settings: saved });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '服务器内部错误' });
  }
}
