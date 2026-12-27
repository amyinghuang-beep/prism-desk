import {
  fetchSettings,
  fetchArticles,
  fetchNotes,
  addNote,
  togglePinNote,
  deleteNote,
  loginAdmin,
  getServerInfo,
  resolveCoverUrl,
  getArticleUrl,
  showToast,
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

// ===== 右侧纵向「碎念 · Notes」竖栏 =====
function renderNotes() {
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? allNotes.filter((n) => `${n.content || ''} ${n.tag || ''}`.toLowerCase().includes(q))
    : allNotes;

  document.getElementById('notesCountBadge').textContent = allNotes.length;
  document.getElementById('statNotes').textContent = allNotes.length;

  const stream = document.getElementById('notesStream');
  if (!filtered.length) {
    stream.innerHTML = `<div class="notes-empty">${q ? '没有找到匹配的碎念。' : '还没有碎念记录。<br/>点击右上角「+ 记一条」，随时落下一闪而过的想法。'}</div>`;
    return;
  }

  const info = getServerInfo();
  const canEdit = !info.authRequired || info.authenticated;

  stream.innerHTML = filtered
    .map(
      (n) => `
      <article class="note-card ${n.pinned ? 'pinned' : ''}" data-note-id="${escapeHtml(n.id)}">
        <div class="note-card-top">
          <div class="note-meta-left">
            ${n.tag ? `<span class="note-tag-pill"># ${escapeHtml(n.tag)}</span>` : ''}
            <span>${formatRelativeDate(n.createdAt)}</span>
          </div>
          ${
            canEdit
              ? `
            <div class="note-card-actions">
              <button type="button" class="note-act-btn" data-pin-note="${escapeHtml(n.id)}" title="${n.pinned ? '取消置顶' : '置顶'}">${n.pinned ? '取消置顶' : '置顶'}</button>
              <button type="button" class="note-act-btn danger" data-del-note="${escapeHtml(n.id)}" title="删除">删</button>
            </div>`
              : ''
          }
        </div>
        <div class="note-card-content">${escapeHtml(n.content)}</div>
      </article>
    `
    )
    .join('');

  stream.querySelectorAll('[data-pin-note]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        allNotes = await togglePinNote(btn.dataset.pinNote);
        renderNotes();
        showToast('已更新置顶状态', 'success', 1400);
      } catch (err) {
        if (err.status === 401) openHomeLoginModal();
        else showToast(err.message || '操作失败', 'error');
      }
    });
  });

  stream.querySelectorAll('[data-del-note]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('确定删除这条碎念吗？')) return;
      try {
        allNotes = await deleteNote(btn.dataset.delNote);
        renderNotes();
        showToast('碎念已删除', 'success', 1400);
      } catch (err) {
        if (err.status === 401) openHomeLoginModal();
        else showToast(err.message || '删除失败', 'error');
      }
    });
  });
}

function openHomeLoginModal() {
  document.getElementById('homeLoginError').textContent = '';
  document.getElementById('homeLoginPassword').value = '';
  document.getElementById('homeLoginModal').hidden = false;
  setTimeout(() => document.getElementById('homeLoginPassword').focus(), 50);
}

function bindNoteEvents() {
  const composer = document.getElementById('noteComposer');
  const toggleBtn = document.getElementById('toggleNoteComposerBtn');
  const contentInput = document.getElementById('noteContentInput');
  const tagInput = document.getElementById('noteTagInput');

  toggleBtn.addEventListener('click', () => {
    const info = getServerInfo();
    if (info.authRequired && !info.authenticated) {
      openHomeLoginModal();
      return;
    }
    composer.hidden = !composer.hidden;
    if (!composer.hidden) contentInput.focus();
  });

  document.getElementById('cancelNoteBtn').addEventListener('click', () => {
    composer.hidden = true;
  });

  const submitNote = async () => {
    const content = contentInput.value.trim();
    const tag = tagInput.value.trim();
    if (!content) return;
    try {
      allNotes = await addNote({ content, tag });
      contentInput.value = '';
      tagInput.value = '';
      composer.hidden = true;
      renderNotes();
      showToast('已记下这条碎念', 'success', 1600);
    } catch (err) {
      if (err.status === 401) openHomeLoginModal();
      else showToast(err.message || '发布失败', 'error');
    }
  };

  composer.addEventListener('submit', (e) => {
    e.preventDefault();
    submitNote();
  });

  contentInput.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitNote();
    }
  });

  // 首页快速验证后台密码
  const modal = document.getElementById('homeLoginModal');
  document.getElementById('closeHomeLoginModal').addEventListener('click', () => (modal.hidden = true));
  document.getElementById('cancelHomeLoginBtn').addEventListener('click', () => (modal.hidden = true));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.hidden = true;
  });
  document.getElementById('homeLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    document.getElementById('homeLoginError').textContent = '';
    try {
      await loginAdmin(document.getElementById('homeLoginPassword').value);
      modal.hidden = true;
      renderNotes();
      composer.hidden = false;
      contentInput.focus();
      showToast('验证成功，可以直接记录碎念了', 'success');
    } catch (err) {
      document.getElementById('homeLoginError').textContent = err.message || '密码不正确';
    }
  });
}

async function boot() {
  initFontZoom();
  bindNoteEvents();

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
    renderArticles();
    renderNotes();
  });
}

boot();
