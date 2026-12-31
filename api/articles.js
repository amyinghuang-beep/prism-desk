import {
  getActiveStorageInfo,
  listArticles,
  getArticleById,
  getArticleHistory,
  listTrashArticles,
  upsertArticle,
  moveArticleToTrash,
  restoreTrashArticle,
  purgeTrashArticle,
  emptyTrash,
  isAdminAuthenticated,
  sendJson,
  readJsonBody,
} from './_lib/store.js';

export default async function handler(req, res) {
  try {
    const storage = getActiveStorageInfo();
    if (!storage.enabled) {
      return sendJson(res, 503, { error: '尚未配置云端存储，请配置阿里云 OSS / 腾讯云 COS 环境变量' });
    }

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const id = url.searchParams.get('id');
    const historyId = url.searchParams.get('history');
    const scope = url.searchParams.get('scope') || 'published';
    const isAdmin = isAdminAuthenticated(req);

    if (req.method === 'GET') {
      if (historyId) {
        if (!isAdmin) return sendJson(res, 401, { error: '请先登录创作后台' });
        const versions = await getArticleHistory(historyId);
        return sendJson(res, 200, { versions });
      }
      if (id) {
        const article = await getArticleById(id);
        if (!article) return sendJson(res, 404, { error: '文章不存在' });
        if (article.status !== 'published' && !isAdmin) {
          return sendJson(res, 403, { error: '该草稿仅作者可见' });
        }
        return sendJson(res, 200, { article });
      }

      if (scope === 'trash') {
        if (!isAdmin) return sendJson(res, 401, { error: '请先登录创作后台' });
        const articles = await listTrashArticles();
        return sendJson(res, 200, { articles });
      }
      const includeDrafts = scope === 'all' && isAdmin;
      if (scope === 'all' && !isAdmin) {
        return sendJson(res, 401, { error: '请先登录创作后台' });
      }
      const articles = await listArticles({ includeDrafts });
      return sendJson(res, 200, { articles });
    }

    if (req.method === 'POST') {
      if (!isAdmin) return sendJson(res, 401, { error: '请先登录创作后台' });
      const body = await readJsonBody(req);
      if (body.action === 'restore_trash') {
        if (!body.id) return sendJson(res, 400, { error: '缺少文章 ID' });
        const restored = await restoreTrashArticle(body.id, body.targetStatus || '');
        if (!restored) return sendJson(res, 404, { error: '回收站中找不到该文章' });
        return sendJson(res, 200, { ok: true, article: restored });
      }
      if (!body.article) return sendJson(res, 400, { error: '缺少文章数据' });
      const saved = await upsertArticle(body.article);
      return sendJson(res, 200, { ok: true, article: saved });
    }

    if (req.method === 'DELETE') {
      if (!isAdmin) return sendJson(res, 401, { error: '请先登录创作后台' });
      const permanent = url.searchParams.get('permanent') === '1';
      if (scope === 'trash' && url.searchParams.get('empty') === '1') {
        await emptyTrash();
        return sendJson(res, 200, { ok: true });
      }
      if (!id) return sendJson(res, 400, { error: '缺少文章 ID' });
      if (permanent) {
        await purgeTrashArticle(id);
        return sendJson(res, 200, { ok: true, permanent: true });
      }
      const trashed = await moveArticleToTrash(id);
      return sendJson(res, 200, { ok: true, trashed });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '文章服务异常' });
  }
}
