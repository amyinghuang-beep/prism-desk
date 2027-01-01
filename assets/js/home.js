import {
  fetchSettings,
  fetchArticles,
  fetchNotes,
  flushPendingSync,
  getPendingSyncSummary,
  subscribeLiveSync,
  getCachedSettings,
  getCachedArticles,
  getCachedNotes,
  getServerInfo,
  resolveCoverUrl,
  buildCoverImgStyle,
  getArticleUrl,
  showToast,
} from './api.js?v=20261229i';
import {
  escapeHtml,
  formatDate,
  formatRelativeDate,
  countWords,
  estimateReadMinutes,
  stripHtml,
  extractParagraphSummary,
  formatSummaryHtml,
  highlightKeywordHtml,
  findMatchingSnippets,
} from './themes.js?v=20270101b';
import { initFontZoom } from './font-zoom.js?v=20261229b';

let allArticles = [];
let allNotes = [];
let siteSettings = null;
let searchQuery = '';
let lastArticlesSig = '';
let lastNotesSig = '';

function computeArticlesSig(list = []) {
  return JSON.stringify(
    list.map((a) => [
      a.id,
      a.title,
      a.summary,
      a.coverUrl,
      a.coverPreset,
      a.coverPosition ? `${a.coverPosition.x},${a.coverPosition.y},${a.coverPosition.scale}` : '',
      a.pinned,
      a.updatedAt,
      a.views,
      a.likes,
      (a.tags || []).join(','),
    ])
  );
}

function computeNotesSig(list = []) {
  return JSON.stringify(list.map((n) => [n.id, n.content, n.tag, n.pinned, n._pendingSync]));
}

function renderAvatar(el, settings) {
  const src = settings.avatarUrl || '/icons/logo.svg';
  el.innerHTML = `<img src="${escapeHtml(src)}" alt="${escapeHtml(settings.siteName || '三棱镜')}" />`;
}

function renderProfile() {
  document.title = `${siteSettings.siteName} · 认知公式化 · 决策诗歌化 · 执行格式化`;
  document.getElementById('headerSiteName').textContent = siteSettings.siteName;
  document.getElementById('profileName').textContent = siteSettings.siteName;
  document.getElementById('profileBio').textContent = siteSettings.bio || '';
  renderAvatar(document.getElementById('headerAvatar'), siteSettings);
  renderAvatar(document.getElementById('profileAvatar'), siteSettings);

  const info = getServerInfo();
  const pending = getPendingSyncSummary();
  const badge = document.getElementById('modeBadge');
  badge.style.cursor = 'pointer';
  badge.title = '点击立即从云端刷新同步';
  if (pending.total > 0) {
    badge.textContent = info.offline
      ? `本机暂存 ${pending.total} 条 · 待连网同步`
      : `有 ${pending.total} 条本机未上传 · 点此同步`;
    badge.className = 'pill pill-amber';
  } else if (info.offline) {
    badge.textContent = '网络波动 · 点击重试同步';
    badge.className = 'pill pill-amber';
  } else if (info.storageMode === 'cloud') {
    badge.textContent = info.storageLabel ? `${info.storageLabel} 已同步` : '云端已同步';
    badge.className = 'pill pill-green';
  } else if (info.storageMode === 'local-file') {
    badge.textContent = '本地预览模式';
    badge.className = 'pill pill-amber';
  } else {
    badge.textContent = '本地浏览模式';
    badge.className = 'pill pill-gray';
  }

  const totalViews = allArticles.reduce((acc, a) => acc + (a.views || 0), 0);
  document.getElementById('statArticles').textContent = allArticles.length;
  document.getElementById('statNotes').textContent = allNotes.length;
  document.getElementById('statViews').textContent = totalViews;
  const ma = document.getElementById('mtabArticlesCount');
  const mn = document.getElementById('mtabNotesCount');
  if (ma) ma.textContent = allArticles.length;
  if (mn) mn.textContent = allNotes.length;
  document.getElementById('footerText').textContent = `${siteSettings.siteName} · ${siteSettings.footerNote || '自由写作，长期留存'}`;
}

function getFilteredArticles() {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return allArticles;
  return allArticles.filter((a) => {
    const hay = [
      a.title,
      a.summary,
      a.author,
      ...(a.tags || []),
      stripHtml(a.contentHtml || ''),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

function renderArticles() {
  const featuredSlot = document.getElementById('featuredSlot');
  const feedSlot = document.getElementById('feedSlot');
  const list = getFilteredArticles();

  if (!list.length) {
    featuredSlot.innerHTML = '';
    feedSlot.innerHTML = `
      <div class="empty-state">
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#927c68" stroke-width="1.5" style="margin:0 auto;">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
        </svg>
        <h3>${searchQuery ? '没有找到匹配的长文' : '还没有已发布的长文'}</h3>
        <p>${searchQuery ? '试试换个关键词搜索。' : '点击右上角进入创作后台，写下你的第一篇正式图文吧。'}</p>
        <a href="/studio.html" class="btn btn-primary">去写一篇长文</a>
      </div>
    `;
    return;
  }

  const rawQ = searchQuery.trim();
  const buildSearchArticleUrl = (artId, hitIdx = 0) => {
    const base = getArticleUrl(artId);
    if (!rawQ) return base;
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}q=${encodeURIComponent(rawQ)}${hitIdx > 0 ? `&hit=${hitIdx}` : ''}`;
  };

  const renderCardBodySummary = (art, fallbackSummary, maxSnippets = 2) => {
    if (!rawQ) return `<div class="${maxSnippets > 1 ? 'featured-summary' : 'feed-summary'}">${formatSummaryHtml(fallbackSummary)}</div>`;
    const hits = findMatchingSnippets(art, rawQ, maxSnippets);
    if (!hits.length) {
      return `<div class="${maxSnippets > 1 ? 'featured-summary' : 'feed-summary'}">${highlightKeywordHtml(fallbackSummary, rawQ)}</div>`;
    }
    return `
      <div class="search-hit-snippets">
        ${hits
          .map(
            (h) => `
          <div class="search-hit-snippet" data-jump-url="${escapeHtml(buildSearchArticleUrl(art.id, h.hitIndex))}">
            <span class="search-hit-badge">${h.source === 'summary' ? '命中摘要' : '相关文段'}</span>${h.html}
          </div>
        `
          )
          .join('')}
      </div>
    `;
  };

  const [featured, ...rest] = list;
  const featuredCover = resolveCoverUrl(featured, siteSettings.siteName);
  const featuredCoverStyle = buildCoverImgStyle(featured);
  const featuredWords = countWords(featured.contentHtml);
  const featuredMins = estimateReadMinutes(featuredWords);
  const featuredSummary = featured.summary || extractParagraphSummary(featured.contentHtml, 140);
  const featuredHits = rawQ ? findMatchingSnippets(featured, rawQ, 2) : [];
  const featuredHref = buildSearchArticleUrl(featured.id, featuredHits[0]?.hitIndex || 0);

  featuredSlot.innerHTML = `
    <a class="featured-card" href="${featuredHref}">
      <div class="featured-cover">
        <img src="${featuredCover}" alt="${escapeHtml(featured.title)}" loading="eager"${featuredCoverStyle ? ` style="${featuredCoverStyle}"` : ''} />
      </div>
      <div class="featured-body">
        <div class="article-badges">
          ${featured.pinned ? '<span class="pill pill-green">置顶头条</span>' : ''}
          ${featured.isOriginal ? '<span class="pill-original">原创</span>' : ''}
          ${(featured.tags || []).slice(0, 3).map((t) => `<span class="pill pill-gray"># ${rawQ ? highlightKeywordHtml(t, rawQ) : escapeHtml(t)}</span>`).join('')}
        </div>
        <h2 class="featured-title">${rawQ ? highlightKeywordHtml(featured.title || '未命名文章', rawQ) : escapeHtml(featured.title || '未命名文章')}</h2>
        ${renderCardBodySummary(featured, featuredSummary, 2)}
        <div class="meta-line">
          <div class="meta-group">
            <span>${escapeHtml(featured.author || siteSettings.authorName)}</span>
            <span>${formatDate(featured.publishedAt || featured.updatedAt)}</span>
            <span>约 ${featuredMins} 分钟阅读</span>
          </div>
          <div class="meta-group">
            <span class="meta-item">阅读 ${featured.views || 0}</span>
            <span class="meta-item">赞 ${featured.likes || 0}</span>
          </div>
        </div>
      </div>
    </a>
  `;

  if (!rest.length) {
    feedSlot.innerHTML = '';
  } else {
    feedSlot.innerHTML = `
      <div class="feed-list">
        ${rest
          .map((art) => {
            const cover = resolveCoverUrl(art, siteSettings.siteName, 'thumb');
            const summary = art.summary || extractParagraphSummary(art.contentHtml, 110);
            const mins = estimateReadMinutes(countWords(art.contentHtml));
            const hits = rawQ ? findMatchingSnippets(art, rawQ, 2) : [];
            const artHref = buildSearchArticleUrl(art.id, hits[0]?.hitIndex || 0);
            return `
              <a class="feed-item" href="${artHref}">
                <div class="feed-content">
                  <div class="article-badges">
                    ${art.isOriginal ? '<span class="pill-original">原创</span>' : ''}
                    ${(art.tags || []).slice(0, 2).map((t) => `<span class="pill pill-gray"># ${rawQ ? highlightKeywordHtml(t, rawQ) : escapeHtml(t)}</span>`).join('')}
                  </div>
                  <h3 class="feed-title">${rawQ ? highlightKeywordHtml(art.title || '未命名文章', rawQ) : escapeHtml(art.title || '未命名文章')}</h3>
                  ${renderCardBodySummary(art, summary, 2)}
                  <div class="meta-line">
                    <div class="meta-group">
                      <span>${formatDate(art.publishedAt || art.updatedAt)}</span>
                      <span>${mins} 分钟</span>
                      <span>阅读 ${art.views || 0}</span>
                      <span>赞 ${art.likes || 0}</span>
                    </div>
                  </div>
                </div>
                <div class="feed-thumb">
                  <img src="${cover}" alt="${escapeHtml(art.title)}" loading="lazy"${buildCoverImgStyle(art) ? ` style="${buildCoverImgStyle(art)}"` : ''} />
                </div>
              </a>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // 点击具体的相关文段，直接跳到该文段所在位置
  [featuredSlot, feedSlot].forEach((slot) => {
    slot.querySelectorAll('[data-jump-url]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        window.location.href = el.dataset.jumpUrl;
      });
    });
  });
}

// ===== 右侧纵向「碎念 · Notes」展示竖栏（独立于长文） =====
function renderNotes() {
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? allNotes.filter((n) => `${n.content || ''} ${n.tag || ''}`.toLowerCase().includes(q))
    : allNotes;

  document.getElementById('notesCountBadge').textContent = allNotes.length;
  document.getElementById('statNotes').textContent = allNotes.length;

  const stream = document.getElementById('notesStream');
  if (!filtered.length) {
    stream.innerHTML = `<div class="notes-empty">${q ? '没有找到匹配的碎念。' : '还没有碎念记录。<br/>点击右上角「写碎念」，进入专属页面记录零散想法。'}</div>`;
    return;
  }

  stream.innerHTML = filtered
    .map(
      (n) => `
      <article class="note-card ${n.pinned ? 'pinned' : ''}" data-note-id="${escapeHtml(n.id)}">
        <div class="note-card-top">
          <div class="note-meta-left">
            ${n.tag ? `<span class="note-tag-pill"># ${escapeHtml(n.tag)}</span>` : ''}
            <span>${formatRelativeDate(n.createdAt)}</span>
          </div>
          <div style="display:inline-flex;align-items:center;gap:4px;">
            ${n._pendingSync ? '<span class="pill pill-amber" style="font-size:10.5px;padding:0 6px;">待同步</span>' : ''}
            ${n.pinned ? '<span class="pill pill-green" style="font-size:10.5px;padding:0 6px;">置顶</span>' : ''}
          </div>
        </div>
        <div class="note-card-content">${searchQuery.trim() ? highlightKeywordHtml(n.content, searchQuery.trim()) : escapeHtml(n.content)}</div>
      </article>
    `
    )
    .join('');
}

async function syncFromCloud({ manual = false } = {}) {
  const flushRes = await flushPendingSync({ silent: false }).catch(() => null);
  const [settings, articles, notes] = await Promise.all([
    fetchSettings(),
    fetchArticles({ scope: 'published' }),
    fetchNotes().catch(() => allNotes),
  ]);
  siteSettings = settings;
  allArticles = articles;
  allNotes = notes;

  renderProfile();
  // 只有文章/碎念内容真正有变化时才重绘 DOM，绝不无谓销毁重拉封面图片（零额外图片流量！）
  const nextArtSig = computeArticlesSig(allArticles);
  if (nextArtSig !== lastArticlesSig) {
    lastArticlesSig = nextArtSig;
    renderArticles();
  }
  const nextNoteSig = computeNotesSig(allNotes);
  if (nextNoteSig !== lastNotesSig) {
    lastNotesSig = nextNoteSig;
    renderNotes();
  }

  if (manual) {
    if (flushRes?.needsAuth && flushRes.pendingCount > 0) {
      showToast(`本机有 ${flushRes.pendingCount} 条未上传内容，正在带你去登录补传…`, 'info', 2600);
      setTimeout(() => {
        window.location.href = '/notes.html';
      }, 600);
    } else {
      showToast('已同步云端最新长文与碎念', 'success', 1500);
    }
  }
}

async function boot() {
  initFontZoom();

  // 0ms 首屏秒开：优先从本地缓存立刻渲染，后台同步腾讯云 COS 最新数据
  const cSettings = getCachedSettings();
  const cArticles = getCachedArticles('published');
  const cNotes = getCachedNotes();
  if (cSettings && (cArticles || cNotes)) {
    siteSettings = cSettings;
    allArticles = cArticles || [];
    allNotes = cNotes || [];
    lastArticlesSig = computeArticlesSig(allArticles);
    lastNotesSig = computeNotesSig(allNotes);
    renderProfile();
    renderArticles();
    renderNotes();
  }

  await syncFromCloud({ manual: false });

  // 点击顶部刷新按钮或同步徽章可立即手动拉取云端最新内容
  const refreshBtn = document.getElementById('homeRefreshBtn');
  const triggerManualRefresh = async () => {
    if (refreshBtn?.classList.contains('is-spinning')) return;
    refreshBtn?.classList.add('is-spinning');
    if (refreshBtn) refreshBtn.disabled = true;
    try {
      await syncFromCloud({ manual: true });
    } catch (err) {
      showToast(err?.message || '刷新失败，请检查网络后重试', 'error');
    } finally {
      refreshBtn?.classList.remove('is-spinning');
      if (refreshBtn) refreshBtn.disabled = false;
    }
  };
  refreshBtn?.addEventListener('click', triggerManualRefresh);
  document.getElementById('modeBadge')?.addEventListener('click', triggerManualRefresh);

  // 极省流量按需跨端同步：仅在切回标签页、手机亮屏返回、恢复网络时刷新（零后台定时轮询）
  subscribeLiveSync(() => syncFromCloud({ manual: false }), { intervalMs: 0, cooldownMs: 8000 });

  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    const mInp = document.getElementById('mobileSearchInput');
    if (mInp && mInp.value !== searchQuery) mInp.value = searchQuery;
    renderArticles();
    renderNotes();
  });

  // iPhone 手机端搜索展开条
  const mobileSearchBar = document.getElementById('mobileSearchBar');
  const mobileSearchInput = document.getElementById('mobileSearchInput');
  document.getElementById('mobileSearchToggle')?.addEventListener('click', () => {
    mobileSearchBar.hidden = !mobileSearchBar.hidden;
    if (!mobileSearchBar.hidden) mobileSearchInput.focus();
  });
  document.getElementById('closeMobileSearchBtn')?.addEventListener('click', () => {
    mobileSearchBar.hidden = true;
    if (searchQuery) {
      searchQuery = '';
      mobileSearchInput.value = '';
      document.getElementById('searchInput').value = '';
      renderArticles();
      renderNotes();
    }
  });
  mobileSearchInput?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    document.getElementById('searchInput').value = searchQuery;
    renderArticles();
    renderNotes();
  });

  // iPhone 手机端「长文 / 碎念」微信公众号式分段切换
  const homeShell = document.getElementById('homeShell');
  document.querySelectorAll('#mobileHomeTabs .mobile-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.mtab;
      homeShell.setAttribute('data-mobile-tab', tab);
      document.querySelectorAll('#mobileHomeTabs .mobile-tab-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
    });
  });
}

boot();
