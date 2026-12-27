import {
  getActiveStorageInfo,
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
    const storage = getActiveStorageInfo();
    const authRequired = isAuthRequired();
    const authenticated = isAdminAuthenticated(req);

    if (req.method === 'GET') {
      if (!storage.enabled) {
        return sendJson(res, 200, {
          storageMode: 'browser-local',
          storageProvider: 'browser-local',
          storageLabel: '本地模式',
          authRequired: false,
          authenticated: true,
          blobEnabled: storage.mediaUploadEnabled,
          settings: DEFAULT_SETTINGS,
        });
      }
      const settings = await getSettings();
      return sendJson(res, 200, {
        storageMode: 'cloud',
        storageProvider: storage.provider,
        storageLabel: storage.label,
        authRequired,
        authenticated,
        blobEnabled: storage.mediaUploadEnabled,
        settings,
      });
    }

    if (req.method === 'POST') {
      if (!storage.enabled) {
        return sendJson(res, 503, { error: '尚未配置云端存储（阿里云 OSS / 腾讯云 COS 或 Redis）' });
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
