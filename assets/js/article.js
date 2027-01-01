import {
  fetchSettings,
  fetchArticles,
  fetchArticleById,
  subscribeLiveSync,
  getCachedSettings,
  getCachedArticles,
  getCachedArticleById,
  interactArticle,
  getLikedSet,
  setLikedLocal,
  getArticleUrl,
  hasCustomCoverPosition,
  buildCoverImgStyle,
  showToast,
} from './api.js?v=20261229i';
import {
  escapeHtml,
  formatDate,
  formatRelativeDate,
  countWords,
  estimateReadMinutes,
  sanitizeArticleHtml,
  stripHtml,
  normalizeMediaUrl,
  highlightKeywordHtml,
  clearSearchHighlights,
  highlightAndScrollInContainer,
  focusSearchMark,
} from './themes.js?v=20270101b';
import { initFontZoom, getFontScale, setFontScale } from './font-zoom.js?v=20261229b';

const FONT_SIZES = [
  { label: '标准', px: '16px' },
  { label: '偏大', px: '18px' },
  { label: '超大', px: '20px' },
];
const READER_MODES = [
  { id: 'light', label: '日间' },
  { id: 'sepia', label: '护眼' },
  { id: 'dark', label: '夜间' },
];

let fontIdx = Number(localStorage.getItem('inkpress_font_idx') || 0) % FONT_SIZES.length;
let modeIdx = Number(localStorage.getItem('inkpress_mode_idx') || 0) % READER_MODES.length;
let currentArticle = null;
let siteSettings = null;
let allPublished = [];

function resolveArticleId() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('id')) return params.get('id');
  const match = window.location.pathname.match(/^\/p\/([^/]+)/);
  if (match) return decodeURIComponent(match[1]);
  return '';
}

function applyReaderPrefs() {
  const f = FONT_SIZES[fontIdx];
  const m = READER_MODES[modeIdx];
  document.documentElement.style.setProperty('--reader-font-size', f.px);
  document.body.setAttribute('data-reader-mode', m.id);
  document.getElementById('fontSizeBtn').textContent = `字号 · ${f.label}`;
  document.getElementById('readerModeBtn').textContent = m.label;
}

function buildToc(bodyEl) {
  const headings = Array.from(bodyEl.querySelectorAll('h1, h2, h3'));
  const aside = document.getElementById('tocAside');
  const list = document.getElementById('tocList');
  if (headings.length < 2) {
    aside.hidden = true;
    return;
  }
  aside.hidden = false;
  list.innerHTML = headings
    .map((h, idx) => {
      const hid = `sec-${idx + 1}`;
      h.id = hid;
      const lvl = h.tagName.toLowerCase() === 'h3' ? 'toc-level-3' : '';
      return `<li><a class="toc-link ${lvl}" href="#${hid}" data-target="${hid}">${escapeHtml(h.textContent.trim())}</a></li>`;
    })
    .join('');

  const links = Array.from(list.querySelectorAll('.toc-link'));
  const onScroll = () => {
    let activeId = headings[0].id;
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= 120) activeId = h.id;
    }
    links.forEach((l) => l.classList.toggle('active', l.dataset.target === activeId));
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

function renderComments(comments = []) {
  const sorted = [...comments].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const countEl = document.getElementById('commentCount');
  if (countEl) countEl.textContent = sorted.length;
  const listEl = document.getElementById('commentList');
  if (!listEl) return;
  if (!sorted.length) {
    listEl.innerHTML = `<p style="color:var(--text-tertiary);font-size:13.5px;">还没有留言，来写下第一条读后感吧。</p>`;
    return;
  }
  listEl.innerHTML = sorted
    .map(
      (c) => `
      <div class="comment-item">
        <div class="comment-top">
          <span class="comment-author">
            ${escapeHtml(c.author || '匿名读者')}
            ${c.pinned ? '<span class="pill pill-green" style="font-size:11px;padding:1px 6px;">精选</span>' : ''}
          </span>
          <span class="comment-time">${formatRelativeDate(c.createdAt)}</span>
        </div>
        <div class="comment-body">${escapeHtml(c.content)}</div>
      </div>
    `
    )
    .join('');
}

function drawShareCard(article, settings) {
  const canvas = document.getElementById('shareCardCanvas');
  canvas.width = 760;
  canvas.height = 980;
  const ctx = canvas.getContext('2d');

  // 卡片米纸底色
  ctx.fillStyle = '#f5f0e6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 内层米白卡片
  ctx.fillStyle = '#fbf8f1';
  ctx.beginPath();
  ctx.roundRect(36, 36, 688, 908, 22);
  ctx.fill();

  // 顶部棕墨色带
  ctx.fillStyle = '#7d5233';
  ctx.beginPath();
  ctx.roundRect(36, 36, 688, 12, [22, 22, 0, 0]);
  ctx.fill();

  // 专栏头
  ctx.fillStyle = '#7d5233';
  ctx.font = '600 24px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(settings.siteName || '三棱镜', 82, 118);

  ctx.fillStyle = '#927c68';
  ctx.font = '400 20px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`${article.author || settings.authorName} · ${formatDate(article.publishedAt || article.updatedAt)}`, 82, 154);

  // 标题自动换行
  const wrapText = (text, maxWidth, font, maxLines) => {
    ctx.font = font;
    const lines = [];
    let cur = '';
    for (const ch of text) {
      if (ctx.measureText(cur + ch).width > maxWidth && cur) {
        lines.push(cur);
        cur = ch;
        if (lines.length === maxLines) break;
      } else {
        cur += ch;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    return lines;
  };

  const titleLines = wrapText(
    article.title || '未命名文章',
    596,
    '700 40px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    3
  );
  ctx.fillStyle = '#433224';
  ctx.font = '700 40px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  let y = 248;
  for (const l of titleLines) {
    ctx.fillText(l, 82, y);
    y += 58;
  }

  // 分割线
  ctx.fillStyle = '#dfd1bc';
  ctx.fillRect(82, y + 10, 64, 4);

  // 摘要摘录
  const excerpt = article.summary || stripHtml(article.contentHtml).slice(0, 140);
  const bodyLines = wrapText(
    excerpt,
    596,
    '400 25px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    7
  );
  ctx.fillStyle = '#6b5542';
  ctx.font = '400 25px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  y += 66;
  for (const l of bodyLines) {
    ctx.fillText(l, 82, y);
    y += 44;
  }

  // 底部链接提示
  ctx.strokeStyle = '#e6decb';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(82, 822);
  ctx.lineTo(678, 822);
  ctx.stroke();

  ctx.fillStyle = '#433224';
  ctx.font = '600 21px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('打开链接阅读全文', 82, 868);

  ctx.fillStyle = '#927c68';
  ctx.font = '400 18px Menlo, Consolas, monospace';
  const urlStr = window.location.href.replace(/^https?:\/\//, '').slice(0, 52);
  ctx.fillText(urlStr, 82, 902);
}

function renderArticle() {
  const container = document.getElementById('articleContainer');
  if (!currentArticle) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>没有找到这篇文章</h3>
        <p>它可能已被删除，或尚未公开。</p>
        <a href="/" class="btn btn-primary">返回专栏首页</a>
      </div>
    `;
    return;
  }

  const art = currentArticle;
  document.title = `${art.title || '未命名文章'} · ${siteSettings.siteName}`;
  document.getElementById('editLinkBtn').href = `/studio.html?id=${encodeURIComponent(art.id)}`;

  const words = countWords(art.contentHtml);
  const mins = estimateReadMinutes(words);
  const liked = getLikedSet().has(art.id);

  // 上一篇 / 下一篇
  const idx = allPublished.findIndex((a) => a.id === art.id);
  const prevArt = idx > 0 ? allPublished[idx - 1] : null;
  const nextArt = idx >= 0 && idx < allPublished.length - 1 ? allPublished[idx + 1] : null;

  container.innerHTML = `
    <header class="article-header">
      <h1 class="article-title">${escapeHtml(art.title || '未命名文章')}</h1>
      <div class="article-meta-bar">
        ${art.isOriginal ? '<span class="pill-original">原创</span>' : ''}
        <span>${escapeHtml(art.author || siteSettings.authorName)}</span>
        <a href="/" class="article-account-link">${escapeHtml(siteSettings.siteName)}</a>
        <span>${formatDate(art.publishedAt || art.updatedAt)}</span>
        <span>${words} 字 · 约 ${mins} 分钟</span>
      </div>
    </header>

    ${
      art.coverUrl
        ? `<div class="article-hero-cover ${hasCustomCoverPosition(art) ? 'is-framed' : ''}"><img src="${escapeHtml(normalizeMediaUrl(art.coverUrl))}" alt="${escapeHtml(art.title)}"${hasCustomCoverPosition(art) ? ` style="${buildCoverImgStyle(art)}"` : ''} /></div>`
        : ''
    }

    <div class="wx-article-body" id="articleBody" data-theme="${escapeHtml(art.theme || siteSettings.defaultTheme || 'warm-paper')}">
      ${sanitizeArticleHtml(art.contentHtml || '<p>暂无正文内容。</p>')}
    </div>

    ${
      art.tags && art.tags.length
        ? `<div class="article-tags">${art.tags.map((t) => `<span class="tag-chip"># ${escapeHtml(t)}</span>`).join('')}</div>`
        : ''
    }

    <div class="article-copyright">${escapeHtml(siteSettings.footerNote || '')}</div>

    <div class="interact-bar">
      <div class="interact-left">阅读 <strong id="viewCount">${art.views || 0}</strong></div>
      <div class="interact-actions">
        <button type="button" class="btn btn-sm like-btn ${liked ? 'liked' : ''}" id="likeBtn">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="${liked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path>
          </svg>
          <span>赞</span>
          <strong id="likeCount">${art.likes || 0}</strong>
        </button>
        <button type="button" class="btn btn-sm" id="copyLinkBtn">复制链接</button>
        <button type="button" class="btn btn-sm" id="openShareBtn">分享卡片</button>
      </div>
    </div>

    ${
      prevArt || nextArt
        ? `
      <nav class="prev-next-nav" aria-label="延伸阅读">
        ${
          prevArt
            ? `<a class="prev-next-card" href="${getArticleUrl(prevArt.id)}"><div class="prev-next-label">← 上一篇</div><div class="prev-next-title">${escapeHtml(prevArt.title)}</div></a>`
            : '<div></div>'
        }
        ${
          nextArt
            ? `<a class="prev-next-card" href="${getArticleUrl(nextArt.id)}" style="text-align:right;"><div class="prev-next-label">下一篇 →</div><div class="prev-next-title">${escapeHtml(nextArt.title)}</div></a>`
            : '<div></div>'
        }
      </nav>`
        : ''
    }

    ${
      art.allowComments !== false
        ? `
      <section class="comments-section" id="commentsSection">
        <div class="comments-header">
          <h3>读者留言（<span id="commentCount">0</span>）</h3>
        </div>
        <form class="comment-form" id="commentForm">
          <textarea class="form-textarea" id="commentContent" placeholder="写下你的想法或补充…" rows="3" maxlength="500" required></textarea>
          <div class="comment-form-row">
            <input type="text" class="form-input comment-author-input" id="commentAuthor" placeholder="你的昵称（选填）" maxlength="24" />
            <button type="submit" class="btn btn-primary btn-sm">发表留言</button>
          </div>
        </form>
        <div class="comment-list" id="commentList"></div>
      </section>`
        : ''
    }
  `;

  // 目录与图片灯箱
  const bodyEl = document.getElementById('articleBody');
  buildToc(bodyEl);
  bodyEl.querySelectorAll('img').forEach((img) => {
    img.style.cursor = 'zoom-in';
    img.addEventListener('click', () => {
      document.getElementById('lightboxImg').src = img.src;
      document.getElementById('lightbox').hidden = false;
    });
  });

  // 查找跳转：若带 ?q=... 参数，自动将文中命中词标红并平滑滚动定位到目标文段
  const urlParams = new URLSearchParams(window.location.search);
  const searchQ = (urlParams.get('q') || '').trim();
  const searchHitIdx = Number(urlParams.get('hit')) || 0;
  if (searchQ) {
    const titleEl = container.querySelector('.article-title');
    if (titleEl) titleEl.innerHTML = highlightKeywordHtml(art.title || '未命名文章', searchQ);
    let { marks, activeIndex } = highlightAndScrollInContainer(bodyEl, searchQ, {
      hitIndex: searchHitIdx,
      temporary: false,
    });
    const oldBar = document.getElementById('articleSearchJumpBar');
    if (oldBar) oldBar.remove();
    if (marks.length) {
      const bar = document.createElement('div');
      bar.className = 'search-jump-bar';
      bar.id = 'articleSearchJumpBar';
      bar.innerHTML = `
        <span class="search-jump-label">「${escapeHtml(searchQ)}」</span>
        <span class="search-jump-count" id="artJumpCount">${activeIndex + 1}/${marks.length}</span>
        <button type="button" class="search-jump-btn" id="artJumpPrev" title="上一处">↑</button>
        <button type="button" class="search-jump-btn" id="artJumpNext" title="下一处">↓</button>
        <button type="button" class="search-jump-btn" id="artJumpClear" title="清除标红">✕</button>
      `;
      document.body.appendChild(bar);
      const syncCount = () => {
        const c = document.getElementById('artJumpCount');
        if (c) c.textContent = `${activeIndex + 1}/${marks.length}`;
      };
      document.getElementById('artJumpPrev')?.addEventListener('click', () => {
        activeIndex = focusSearchMark(marks, activeIndex - 1);
        syncCount();
      });
      document.getElementById('artJumpNext')?.addEventListener('click', () => {
        activeIndex = focusSearchMark(marks, activeIndex + 1);
        syncCount();
      });
      document.getElementById('artJumpClear')?.addEventListener('click', () => {
        clearSearchHighlights(bodyEl);
        if (titleEl) titleEl.textContent = art.title || '未命名文章';
        bar.remove();
        try {
          const u = new URL(window.location.href);
          u.searchParams.delete('q');
          u.searchParams.delete('hit');
          window.history.replaceState({}, '', u);
        } catch {}
      });
    }
  }

  // 点赞
  const likeBtn = document.getElementById('likeBtn');
  likeBtn.addEventListener('click', async () => {
    const isLiked = getLikedSet().has(art.id);
    const delta = isLiked ? -1 : 1;
    setLikedLocal(art.id, !isLiked);
    likeBtn.classList.toggle('liked', !isLiked);
    likeBtn.querySelector('svg').setAttribute('fill', !isLiked ? 'currentColor' : 'none');
    const countEl = document.getElementById('likeCount');
    countEl.textContent = Math.max(0, Number(countEl.textContent) + delta);
    try {
      const res = await interactArticle({ articleId: art.id, action: 'like', delta });
      if (typeof res.likes === 'number') countEl.textContent = res.likes;
      showToast(!isLiked ? '感谢点赞支持' : '已取消点赞', 'success', 1600);
    } catch {
      showToast('操作失败，请稍后重试', 'error');
    }
  });

  // 复制链接
  document.getElementById('copyLinkBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('文章链接已复制', 'success');
    } catch {
      showToast('请直接复制浏览器地址栏链接');
    }
  });

  // 分享卡片
  document.getElementById('openShareBtn').addEventListener('click', () => {
    drawShareCard(art, siteSettings);
    document.getElementById('shareModal').hidden = false;
  });

  // 留言
  renderComments(art.comments || []);
  const commentForm = document.getElementById('commentForm');
  if (commentForm) {
    commentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const content = document.getElementById('commentContent').value.trim();
      const author = document.getElementById('commentAuthor').value.trim() || '热心读者';
      if (!content) return;
      try {
        const res = await interactArticle({
          articleId: art.id,
          action: 'comment',
          author,
          content,
        });
        art.comments = res.comments || art.comments;
        renderComments(art.comments);
        document.getElementById('commentContent').value = '';
        showToast('留言发布成功', 'success');
      } catch (err) {
        showToast(err.message || '留言失败', 'error');
      }
    });
  }
}

async function boot() {
  initFontZoom();
  applyReaderPrefs();

  document.getElementById('fontSizeBtn').addEventListener('click', () => {
    fontIdx = (fontIdx + 1) % FONT_SIZES.length;
    localStorage.setItem('inkpress_font_idx', String(fontIdx));
    applyReaderPrefs();
    // 同步缩放提示，保持直观反馈
    const targetScale = fontIdx === 0 ? 1 : fontIdx === 1 ? 1.12 : 1.25;
    if (Math.abs(getFontScale() - targetScale) > 0.01) {
      setFontScale(targetScale, true);
    }
  });

  document.getElementById('readerModeBtn').addEventListener('click', () => {
    modeIdx = (modeIdx + 1) % READER_MODES.length;
    localStorage.setItem('inkpress_mode_idx', String(modeIdx));
    applyReaderPrefs();
  });

  document.getElementById('lightbox').addEventListener('click', () => {
    document.getElementById('lightbox').hidden = true;
  });

  const shareModal = document.getElementById('shareModal');
  document.getElementById('closeShareModal').addEventListener('click', () => (shareModal.hidden = true));
  shareModal.addEventListener('click', (e) => {
    if (e.target === shareModal) shareModal.hidden = true;
  });
  document.getElementById('copyShareUrlBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(window.location.href).catch(() => {});
    showToast('链接已复制', 'success');
  });
  document.getElementById('downloadShareCardBtn').addEventListener('click', () => {
    const canvas = document.getElementById('shareCardCanvas');
    const a = document.createElement('a');
    a.download = `${(currentArticle?.title || 'share-card').slice(0, 20)}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  });

  // 阅读进度条
  window.addEventListener(
    'scroll',
    () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;
      document.getElementById('readProgress').style.width = `${pct}%`;
    },
    { passive: true }
  );

  const id = resolveArticleId();

  // 0ms 秒开：若本地缓存已有该篇文章，立即渲染正文，后台静默刷新最新阅读量与留言
  const cSettings = getCachedSettings();
  const cArticle = id ? getCachedArticleById(id) : null;
  if (cSettings && cArticle) {
    siteSettings = cSettings;
    allPublished = getCachedArticles('published') || [];
    currentArticle = cArticle;
    document.getElementById('headerSiteName').textContent = cSettings.siteName;
    const avatarEl = document.getElementById('headerAvatar');
    avatarEl.innerHTML = `<img src="${escapeHtml(cSettings.avatarUrl || '/icons/logo.svg')}" alt="${escapeHtml(cSettings.siteName || '三棱镜')}" />`;
    renderArticle();
  }

  const [settings, list, article] = await Promise.all([
    fetchSettings(),
    fetchArticles({ scope: 'published' }),
    id ? fetchArticleById(id) : Promise.resolve(null),
  ]);
  siteSettings = settings;
  allPublished = list;
  currentArticle = article;

  document.getElementById('headerSiteName').textContent = settings.siteName;
  const avatarEl = document.getElementById('headerAvatar');
  const avatarSrc = settings.avatarUrl || '/icons/logo.svg';
  avatarEl.innerHTML = `<img src="${escapeHtml(avatarSrc)}" alt="${escapeHtml(settings.siteName || '三棱镜')}" />`;

  renderArticle();

  // 切回标签页或手机亮屏时自动刷新最新正文与留言
  subscribeLiveSync(async () => {
    if (!id) return;
    const [freshList, freshArt] = await Promise.all([
      fetchArticles({ scope: 'published' }),
      fetchArticleById(id),
    ]);
    if (freshArt && freshArt.updatedAt !== currentArticle?.updatedAt) {
      allPublished = freshList;
      currentArticle = freshArt;
      renderArticle();
    }
  }, { intervalMs: 0 });

  // 记录阅读量（同一会话防刷）
  if (currentArticle && currentArticle.status === 'published') {
    const viewKey = `inkpress_viewed_${currentArticle.id}`;
    if (!sessionStorage.getItem(viewKey)) {
      sessionStorage.setItem(viewKey, '1');
      interactArticle({ articleId: currentArticle.id, action: 'view' })
        .then((res) => {
          const el = document.getElementById('viewCount');
          if (el && typeof res.views === 'number') el.textContent = res.views;
        })
        .catch(() => {});
    }
  }
}

boot();
