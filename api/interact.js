import crypto from 'node:crypto';
import {
  getActiveStorageInfo,
  getArticleById,
  saveExactArticle,
  isAdminAuthenticated,
  sendJson,
  readJsonBody,
} from './_lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });

  try {
    const storage = getActiveStorageInfo();
    if (!storage.enabled) return sendJson(res, 503, { error: '尚未配置云端存储' });

    const body = await readJsonBody(req);
    const { articleId, action } = body;
    if (!articleId || !action) return sendJson(res, 400, { error: '参数不完整' });

    const article = await getArticleById(articleId);
    if (!article) return sendJson(res, 404, { error: '文章不存在' });

    if (action === 'view') {
      article.views = (article.views || 0) + 1;
      await saveExactArticle(article);
      return sendJson(res, 200, { ok: true, views: article.views });
    }

    if (action === 'like') {
      const delta = Number(body.delta) < 0 ? -1 : 1;
      article.likes = Math.max(0, (article.likes || 0) + delta);
      await saveExactArticle(article);
      return sendJson(res, 200, { ok: true, likes: article.likes });
    }

    if (action === 'comment') {
      if (article.allowComments === false) return sendJson(res, 403, { error: '作者已关闭本文留言' });
      const content = String(body.content || '').trim().slice(0, 500);
      if (!content) return sendJson(res, 400, { error: '留言内容不能为空' });
      const author = String(body.author || '热心读者').trim().slice(0, 24) || '热心读者';
      article.comments = Array.isArray(article.comments) ? article.comments : [];
      article.comments.unshift({
        id: `c-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
        author,
        content,
        createdAt: new Date().toISOString(),
        pinned: false,
      });
      article.comments = article.comments.slice(0, 200);
      await saveExactArticle(article);
      return sendJson(res, 200, { ok: true, comments: article.comments });
    }

    if (action === 'delete_comment' || action === 'pin_comment') {
      if (!isAdminAuthenticated(req)) return sendJson(res, 401, { error: '仅管理员可执行此操作' });
      const cid = String(body.commentId || '');
      article.comments = Array.isArray(article.comments) ? article.comments : [];
      if (action === 'delete_comment') {
        article.comments = article.comments.filter((c) => c.id !== cid);
      } else {
        article.comments = article.comments.map((c) => (c.id === cid ? { ...c, pinned: !c.pinned } : c));
      }
      await saveExactArticle(article);
      return sendJson(res, 200, { ok: true, comments: article.comments });
    }

    return sendJson(res, 400, { error: '不支持的互动类型' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || '互动请求失败' });
  }
}
