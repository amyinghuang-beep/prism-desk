import { fetchSettings, fetchArticles, getServerInfo, resolveCoverUrl, getArticleUrl } from './api.js';
import { escapeHtml, formatDate, countWords, estimateReadMinutes, stripHtml } from './themes.js';
import { initFontZoom } from './font-zoom.js';

let allArticles = [];
let siteSettings = null;
let activeCollection = '全部';
let searchQuery = '';

function renderAvatar(el, settings) {
  if (settings.avatarUrl) {
    el.innerHTML = `<img src="${escapeHtml(settings.avatarUrl)}" alt="${escapeHtml(settings.siteName)}" />`;
  } else {
    el.style.background = settings.avatarColor || '#7d5233';
    el.textContent = (settings.avatarText || settings.siteName || '△').slice(0, 1);
  }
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
    badge.textContent = '云端已同步';
    badge.className = 'pill pill-green';
  } else if (info.storageMode === 'local-file') {
    badge.textContent = '本地预览模式';
    badge.className = 'pill pill-amber';
  } else {
    badge.textContent = '本地浏览模式';
    badge.className = 'pill pill-gray';
  }

  const collections = new Set(
    allArticles.map((a) => a.collection).filter(Boolean)
  );
  const totalViews = allArticles.reduce((acc, a) => acc + (a.views || 0), 0);
  document.getElementById('statArticles').textContent = allArticles.length;
  document.getElementById('statCollections').textContent = collections.size;
  document.getElementById('statViews').textContent = totalViews;
  document.getElementById('footerText').textContent = `${siteSettings.siteName} · ${siteSettings.footerNote || '自由写作，长期留存'}`;
}

function renderCollectionTabs() {
  const fromArticles = allArticles.map((a) => a.collection).filter(Boolean);
  const unique = ['全部', ...new Set([...(siteSettings.collections || []), ...fromArticles])];
  const container = document.getElementById('collectionTabs');
  container.innerHTML = unique
    .map((name) => {
      const count = name === '全部' ? allArticles.length : allArticles.filter((a) => a.collection === name).length;
      return `<button type="button" class="tab-chip ${activeCollection === name ? 'active' : ''}" data-collection="${escapeHtml(name)}">${escapeHtml(name)} <span style="opacity:.65;font-size:12px;">${count}</span></button>`;
    })
    .join('');

  container.querySelectorAll('.tab-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCollection = btn.dataset.collection;
      renderCollectionTabs();
      renderArticles();
    });
  });
}

function getFilteredArticles() {
  const q = searchQuery.trim().toLowerCase();
  return allArticles.filter((a) => {
    if (activeCollection !== '全部' && a.collection !== activeCollection) return false;
    if (!q) return true;
    const hay = [
      a.title,
      a.summary,
      a.collection,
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
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="1.5" style="margin:0 auto;">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
        </svg>
        <h3>${searchQuery ? '没有找到匹配的文章' : '还没有已发布的文章'}</h3>
        <p>${searchQuery ? '试试换个关键词，或切换回“全部”分类查看。' : '点击右上角进入创作后台，写下你的第一篇图文吧。'}</p>
        <a href="/studio.html" class="btn btn-primary">去写一篇文章</a>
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
          ${featured.collection ? `<span class="pill pill-gray"># ${escapeHtml(featured.collection)}</span>` : ''}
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
                  ${art.collection ? `<span class="pill pill-gray"># ${escapeHtml(art.collection)}</span>` : ''}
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

async function boot() {
  initFontZoom();
  const params = new URLSearchParams(window.location.search);
  const initialCollection = params.get('collection');
  if (initialCollection) activeCollection = initialCollection;

  const [settings, articles] = await Promise.all([
    fetchSettings(),
    fetchArticles({ scope: 'published' }),
  ]);
  siteSettings = settings;
  allArticles = articles;

  renderProfile();
  renderCollectionTabs();
  renderArticles();

  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderArticles();
  });
}

boot();
