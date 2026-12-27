import {
  fetchSettings,
  fetchArticles,
  fetchNotes,
  getCachedSettings,
  getCachedArticles,
  getCachedNotes,
  getServerInfo,
  resolveCoverUrl,
  getArticleUrl,
} from './api.js';
import {
  escapeHtml,
  formatDate,
  formatRelativeDate,
  countWords,
  estimateReadMinutes,
  stripHtml,
} from './themes.js';
import { initFontZoom } from './font-zoom.js';

let allArticles = [];
let allNotes = [];
let siteSettings = null;
let searchQuery = '';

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
  const badge = document.getElementById('modeBadge');
  if (info.storageMode === 'cloud') {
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

  const [featured, ...rest] = list;
  const featuredCover = resolveCoverUrl(featured, siteSettings.siteName);
  const featuredWords = countWords(featured.contentHtml);
  const featuredMins = estimateReadMinutes(featuredWords);
  const featuredSummary = featured.summary || stripHtml(featured.contentHtml).slice(0, 110);

  featuredSlot.innerHTML = `
    <a class="featured-card" href="${getArticleUrl(featured.id)}">
      <div class="featured-cover">
        <img src="${featuredCover}" alt="${escapeHtml(featured.title)}" loading="eager" />
      </div>
      <div class="featured-body">
        <div class="article-badges">
          ${featured.pinned ? '<span class="pill pill-green">置顶头条</span>' : ''}
          ${featured.isOriginal ? '<span class="pill-original">原创</span>' : ''}
          ${(featured.tags || []).slice(0, 3).map((t) => `<span class="pill pill-gray"># ${escapeHtml(t)}</span>`).join('')}
        </div>
        <h2 class="featured-title">${escapeHtml(featured.title || '未命名文章')}</h2>
        <p class="featured-summary">${escapeHtml(featuredSummary)}</p>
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
    return;
  }

  feedSlot.innerHTML = `
    <div class="feed-list">
      ${rest
        .map((art) => {
          const cover = resolveCoverUrl(art, siteSettings.siteName, 'thumb');
          const summary = art.summary || stripHtml(art.contentHtml).slice(0, 95);
          const mins = estimateReadMinutes(countWords(art.contentHtml));
          return `
            <a class="feed-item" href="${getArticleUrl(art.id)}">
              <div class="feed-content">
                <div class="article-badges">
                  ${art.isOriginal ? '<span class="pill-original">原创</span>' : ''}
                  ${(art.tags || []).slice(0, 2).map((t) => `<span class="pill pill-gray"># ${escapeHtml(t)}</span>`).join('')}
                </div>
                <h3 class="feed-title">${escapeHtml(art.title || '未命名文章')}</h3>
                <p class="feed-summary">${escapeHtml(summary)}</p>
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
                <img src="${cover}" alt="${escapeHtml(art.title)}" loading="lazy" />
              </div>
            </a>
          `;
        })
        .join('')}
    </div>
  `;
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
          ${n.pinned ? '<span class="pill pill-green" style="font-size:10.5px;padding:0 6px;">置顶</span>' : ''}
        </div>
        <div class="note-card-content">${escapeHtml(n.content)}</div>
      </article>
    `
    )
    .join('');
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
    renderProfile();
    renderArticles();
    renderNotes();
  }

  const [settings, articles, notes] = await Promise.all([
    fetchSettings(),
    fetchArticles({ scope: 'published' }),
    fetchNotes().catch(() => []),
  ]);
  siteSettings = settings;
  allArticles = articles;
  allNotes = notes;

  renderProfile();
  renderArticles();
  renderNotes();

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
