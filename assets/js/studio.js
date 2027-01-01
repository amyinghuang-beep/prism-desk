import {
  fetchSettings,
  saveSettings,
  fetchArticles,
  fetchNotes,
  addNote,
  flushPendingSync,
  subscribeLiveSync,
  getCachedSettings,
  getCachedArticles,
  getCachedNotes,
  cacheArticleInstant,
  saveArticleKeepalive,
  saveArticle,
  deleteArticle,
  fetchTrashArticles,
  getCachedTrashArticles,
  restoreTrashArticle,
  purgeTrashArticle,
  emptyTrashArticles,
  interactArticle,
  uploadImage,
  uploadImageBlob,
  resolveLocalImagePath,
  loginAdmin,
  logoutAdmin,
  getServerInfo,
  resolveCoverUrl,
  normalizeCoverPosition,
  getArticleUrl,
  showToast,
  getVaultEntries,
  getArticleSnapshots,
  getAllLocalSnapshots,
  setActiveDraftId,
  getActiveDraftId,
  getPendingSyncSummary,
} from './api.js?v=20261231a';
import {
  ARTICLE_THEMES,
  COVER_PRESETS,
  escapeHtml,
  countWords,
  estimateReadMinutes,
  formatDate,
  formatRelativeDate,
  stripHtml,
  extractParagraphSummary,
  highlightKeywordHtml,
  findMatchingSnippets,
  clearSearchHighlights,
  highlightAndScrollInContainer,
  focusSearchMark,
  sanitizeArticleHtml,
  compressImageFile,
  compressImageToBlob,
  buildInlineStyledHtml,
  htmlToMarkdown,
} from './themes.js?v=20270101b';
import { initFontZoom } from './font-zoom.js?v=20261229b';

const TEXT_COLORS = [
  '#433224', '#6b5542', '#927c68', '#7d5233', '#a64928', '#946f2c',
  '#2e7d52', '#365f8c', '#5b4b8a', '#b8443a', '#1f1f1f', '#b46924',
  '#0f766e', '#1d4ed8', '#be185d', '#65a30d', '#7c2d12', '#64748b',
];

const HIGHLIGHT_COLORS = [
  '#f5df9d', '#fde2c4', '#fadce2', '#d7f2e3', '#d8ecfa', '#e8e0fa',
  '#eae2d3', '#fef08a', '#fed7aa', '#fbcfe8', '#bbf7d0', '#bae6fd',
];

const FONT_SIZE_PRESETS = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28, 32];

let currentTextColor = '#7d5233';
let currentHighlightColor = '#f5df9d';
let currentFontSizePx = 16;

const SLASH_COMMANDS = [
  { id: 'formula', icon: 'ƒ', label: '认知公式卡', desc: '将复杂思考凝练为可复用公式' },
  { id: 'poem', icon: '诗', label: '决策诗节块', desc: '以克制韵律沉淀关键抉择心法' },
  { id: 'protocol', icon: '✓', label: '执行协议卡', desc: '将动作固化为清晰可执行步骤' },
  { id: 'h1', icon: 'H1', label: '一级标题', desc: '章节主标题，带底部分隔线' },
  { id: 'h2', icon: 'H2', label: '二级标题', desc: '公众号经典左侧色条小标题' },
  { id: 'h3', icon: 'H3', label: '三级标题', desc: '段内细分子标题' },
  { id: 'blockquote', icon: '“', label: '引用块', desc: '金句摘录或名言引用' },
  { id: 'callout', icon: '✦', label: '提示卡片', desc: '带底色的重点总结框' },
  { id: 'badge', icon: '01', label: '编号小标徽章', desc: '公众号常见胶囊式分节标题' },
  { id: 'ul', icon: '•', label: '无序列表', desc: '要点罗列' },
  { id: 'ol', icon: '1.', label: '有序列表', desc: '步骤清单' },
  { id: 'image', icon: '图', label: '插入图片', desc: '本地上传并自动压缩优化' },
  { id: 'codeblock', icon: '</>', label: '代码块', desc: '等宽字体代码或摘录框' },
  { id: 'hr', icon: '—', label: '优雅分割线', desc: '柔光渐变分隔线' },
  { id: 'table', icon: '表', label: '插入表格', desc: '3×3 米纸棕墨风格可编辑表格' },
];

let siteSettings = null;
let articles = [];
let trashArticles = [];
let currentArticle = null;
let sidebarFilter = 'all';
let sidebarSearch = '';
let isDirty = false;
let autosaveTimer = null;
let editorSessionGen = 0; // 每次切换文章单调递增，彻底杜绝旧异步保存回调串改新文章 currentArticle
let editSeq = 0; // 当前文章编辑序列号，确保保存期间的新输入绝不被误标为已保存
let savedSelectionRange = null;
let slashActiveIndex = 0;
let slashTriggerNode = null;
let tempAvatarUrl = '';
// 追踪后台静默上传中的图片，确保 0ms 瞬时上屏的同时，保存/发布前自动替换成永久云端 URL
const pendingImageUploads = new Map();
let pendingCoverUpload = null;
// 编辑器搜索高亮定位状态（临时红标绝不写入保存的 HTML）
let studioSearchMarks = [];
let studioSearchActiveIdx = -1;
let studioSearchActiveQuery = '';

function clearStudioSearchHighlight() {
  clearSearchHighlights(editorCanvas);
  studioSearchMarks = [];
  studioSearchActiveIdx = -1;
  studioSearchActiveQuery = '';
  const bar = $('studioSearchJumpBar');
  if (bar) bar.hidden = true;
}

function updateStudioSearchJumpBar() {
  const bar = $('studioSearchJumpBar');
  if (!bar) return;
  if (!studioSearchMarks.length || !studioSearchActiveQuery) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const lbl = $('studioSearchJumpLabel');
  const cnt = $('studioSearchJumpCount');
  if (lbl) lbl.textContent = `「${studioSearchActiveQuery}」`;
  if (cnt) cnt.textContent = `${studioSearchActiveIdx + 1}/${studioSearchMarks.length}`;
}

function applyStudioSearchHighlight(query, hitIndex = 0) {
  const q = String(query || '').trim();
  if (!q) {
    clearStudioSearchHighlight();
    return;
  }
  const { marks, activeIndex } = highlightAndScrollInContainer(editorCanvas, q, {
    hitIndex,
    temporary: true,
  });
  studioSearchMarks = marks;
  studioSearchActiveIdx = activeIndex;
  studioSearchActiveQuery = q;
  updateStudioSearchJumpBar();
}

async function waitForPendingImageUploads() {
  const tasks = [...pendingImageUploads.values()];
  if (pendingCoverUpload) tasks.push(pendingCoverUpload);
  if (!tasks.length) return;
  await Promise.allSettled(tasks);
}

const $ = (id) => document.getElementById(id);

// ===== DOM 引用 =====
const editorCanvas = $('editorCanvas');
const titleInput = $('articleTitleInput');
const authorInput = $('articleAuthorInput');
const tagsInput = $('articleTagsInput');
const originalCheck = $('articleOriginalCheck');
const summaryInput = $('articleSummaryInput');
const pinnedCheck = $('articlePinnedCheck');
const commentsCheck = $('articleCommentsCheck');
const slashMenu = $('slashMenu');
const selectionBubble = $('selectionBubble');

function setSaveStatus(text, unsaved = false) {
  $('saveStatusText').textContent = text;
  $('saveDot').classList.toggle('unsaved', unsaved);
}

function syncUrlWithArticleId(id) {
  try {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('id', id);
    else url.searchParams.delete('id');
    window.history.replaceState({}, '', url);
  } catch {}
}

function hasAnyEditorContent() {
  if (titleInput.value.trim()) return true;
  if (editorCanvas.querySelector('img, hr, table')) return true;
  return Boolean(editorCanvas.textContent.replace(/\u200B/g, '').trim());
}

function updateSidebarDraftBadge() {
  const badge = $('sidebarDraftBadge');
  if (!badge) return;
  const draftCount = articles.filter((a) => a.status === 'draft').length;
  const pendingCount = articles.filter((a) => a._pendingSync).length + getPendingSyncSummary().articles;
  if (draftCount > 0 || pendingCount > 0) {
    badge.hidden = false;
    const fullText = pendingCount > 0 ? `${draftCount}草稿·待同步` : `${draftCount}草稿`;
    badge.innerHTML = `<span class="badge-full">${fullText}</span><span class="badge-compact">${draftCount}</span>`;
    badge.classList.toggle('has-pending', pendingCount > 0);
  } else {
    badge.hidden = true;
  }
}

function updateArticleStatusUi(status) {
  const isPub = status === 'published';
  const isArchived = status === 'archived';
  $('publishBtn').textContent = isPub ? '更新' : '发布';
  const pill = $('articleStatePill');
  if (pill) {
    pill.textContent = isPub ? '已发布' : isArchived ? '已归档（仅自己可见）' : '草稿';
    pill.className = `pill ${isPub ? 'pill-green' : isArchived ? 'pill-archive' : 'pill-gray'}`;
  }
  const archBtn = $('archiveArticleBtn');
  if (archBtn) {
    archBtn.textContent = isArchived ? '移回草稿' : '归档';
    archBtn.classList.toggle('is-archived', isArchived);
    archBtn.title = isArchived ? '取消归档，移回草稿箱继续编辑' : '归档：舍不得删但不对外发布，仅自己可见';
  }
  const menuArchBtn = $('menuArchiveBtn');
  if (menuArchBtn) {
    menuArchBtn.textContent = isArchived ? '↩ 取消归档（移回草稿）' : '📦 归档本文（不发布）';
  }
}

function markDirty() {
  isDirty = true;
  editSeq += 1;
  updateWordCount();
  updateEmptyPlaceholder();

  // 铁律：只要敲下第一个字，0ms 立刻形成正式草稿并锁进本机永久保险箱（哪怕立刻断网/关闭窗口也绝不丢一字）
  if (currentArticle) {
    // 严格校验 DOM 绑定的文章 ID 与 currentArticle 一致，杜绝任何跨文章误写
    if (editorCanvas.dataset.articleId && editorCanvas.dataset.articleId !== currentArticle.id) {
      return;
    }
    const hasContent = hasAnyEditorContent();
    if (hasContent) {
      if (currentArticle._isUnsaved) {
        currentArticle._isUnsaved = false;
      }
      const nowIso = new Date().toISOString();
      const localDraft = {
        ...collectArticlePayload(),
        updatedAt: nowIso,
        _pendingSync: true,
      };
      try {
        cacheArticleInstant(localDraft, { dirty: true });
      } catch {}
      // 立刻更新左侧草稿列表 + 网址 ?id=... + 活跃草稿记忆
      const idx = articles.findIndex((a) => a.id === localDraft.id);
      if (idx >= 0) articles[idx] = { ...articles[idx], ...localDraft };
      else articles.unshift(localDraft);
      syncUrlWithArticleId(localDraft.id);
      if (localDraft.status === 'draft') {
        setActiveDraftId(localDraft.id);
      }
      renderSidebarList();
      setSaveStatus('已存本机草稿 · 同步中…', true);
    } else {
      setSaveStatus('正在输入…', true);
    }
  }

  if (autosaveTimer) clearTimeout(autosaveTimer);
  const scheduledGen = editorSessionGen;
  // 停笔 0.8 秒自动同步至腾讯云香港 COS（绑定当前会话代数，切换文章后绝不误触发）
  autosaveTimer = setTimeout(() => {
    if (editorSessionGen !== scheduledGen) return;
    persistCurrentArticle({ silent: true });
  }, 800);
}

function syncBlockPlaceholders() {
  editorCanvas.querySelectorAll('[data-placeholder]').forEach((el) => {
    const hasText = Boolean(el.textContent.replace(/\u200B/g, '').trim()) || Boolean(el.querySelector('img, hr, table'));
    el.classList.toggle('is-ph-empty', !hasText);
    if (hasText) {
      el.removeAttribute('data-placeholder');
      el.classList.remove('wx-ph-block', 'is-ph-empty');
    }
  });
}

function updateEmptyPlaceholder() {
  syncBlockPlaceholders();
  const empty = !editorCanvas.textContent.trim() && !editorCanvas.querySelector('img, hr');
  editorCanvas.classList.toggle('is-empty', empty);
}

function updateWordCount() {
  const words = countWords(editorCanvas.innerHTML);
  const mins = estimateReadMinutes(words);
  $('wordCounter').textContent = `${words.toLocaleString()} 字 · 约 ${mins} 分钟`;
}

function autoGrowTitle() {
  titleInput.style.height = 'auto';
  titleInput.style.height = `${titleInput.scrollHeight}px`;
  $('titleCounter').textContent = `${titleInput.value.length}/64`;
}

function saveSelection() {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && editorCanvas.contains(sel.anchorNode)) {
    savedSelectionRange = sel.getRangeAt(0).cloneRange();
  }
}

function restoreSelection() {
  editorCanvas.focus();
  if (savedSelectionRange) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(savedSelectionRange);
  }
}

function insertHtmlAtCaret(html) {
  restoreSelection();
  document.execCommand('insertHTML', false, html);
  saveSelection();
  markDirty();
}

function renderThemePicker() {
  const activeTheme = currentArticle?.theme || siteSettings?.defaultTheme || 'warm-paper';
  $('themeGrid').innerHTML = ARTICLE_THEMES.map(
    (t) => `
    <button type="button" class="theme-option ${t.id === activeTheme ? 'active' : ''}" data-theme-id="${t.id}">
      <span class="theme-dot" style="background:${t.swatch};"></span>
      <div>
        <div class="theme-option-name">${t.name}</div>
        <div class="theme-option-desc">${t.desc}</div>
      </div>
    </button>
  `
  ).join('');

  $('themeGrid').querySelectorAll('.theme-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!currentArticle) return;
      currentArticle.theme = btn.dataset.themeId;
      editorCanvas.setAttribute('data-theme', currentArticle.theme);
      renderThemePicker();
      markDirty();
    });
  });
}

function applyCoverFramingToPreview() {
  const img = $('coverPreviewImg');
  const box = $('coverDropZone');
  const hint = $('coverDragHint');
  const bar = $('coverFramingBar');
  const zoomRange = $('coverZoomRange');
  const zoomVal = $('coverZoomVal');
  if (!img || !box || !currentArticle) return;

  const hasCustom = Boolean(currentArticle.coverUrl || pendingCoverUpload);
  const pos = normalizeCoverPosition(currentArticle.coverPosition);
  box.classList.toggle('has-custom-cover', hasCustom);
  if (hint) hint.hidden = !hasCustom;
  if (bar) bar.hidden = !hasCustom;

  if (hasCustom) {
    img.style.objectPosition = `${pos.x}% ${pos.y}%`;
    img.style.transformOrigin = `${pos.x}% ${pos.y}%`;
    img.style.transform = `scale(${pos.scale})`;
    if (zoomRange && document.activeElement !== zoomRange) {
      zoomRange.value = String(pos.scale);
    }
    if (zoomVal) zoomVal.textContent = `${Math.round(pos.scale * 100)}%`;
  } else {
    img.style.objectPosition = '50% 50%';
    img.style.transformOrigin = '50% 50%';
    img.style.transform = 'scale(1)';
  }
}

function updateCoverPreview() {
  if (!currentArticle) return;
  const preview = resolveCoverUrl(
    {
      ...currentArticle,
      title: titleInput.value.trim() || '未命名文章',
      collection: siteSettings.siteName,
    },
    siteSettings.siteName
  );
  $('coverPreviewImg').src = preview;
  applyCoverFramingToPreview();
  const urlInput = $('coverUrlInput');
  if (urlInput && document.activeElement !== urlInput) {
    urlInput.value = currentArticle.coverUrl && !currentArticle.coverUrl.startsWith('data:')
      ? currentArticle.coverUrl
      : '';
  }
}

function renderStudioComments() {
  const box = $('studioCommentsBox');
  const listEl = $('studioCommentsList');
  const comments = currentArticle?.comments || [];
  if (!comments.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  listEl.innerHTML = comments
    .map(
      (c) => `
      <div class="studio-comment-row">
        <div>
          <div style="font-weight:600;margin-bottom:3px;">
            ${escapeHtml(c.author || '匿名读者')}
            ${c.pinned ? '<span class="pill pill-green" style="margin-left:6px;">精选</span>' : ''}
            <span style="font-weight:400;color:var(--text-tertiary);margin-left:6px;font-size:12px;">${formatRelativeDate(c.createdAt)}</span>
          </div>
          <div style="color:var(--text-secondary);">${escapeHtml(c.content)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button type="button" class="btn btn-sm" data-pin-comment="${escapeHtml(c.id)}">${c.pinned ? '取消精选' : '精选'}</button>
          <button type="button" class="btn btn-sm btn-danger" data-del-comment="${escapeHtml(c.id)}">删除</button>
        </div>
      </div>
    `
    )
    .join('');

  listEl.querySelectorAll('[data-pin-comment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await interactArticle({
        articleId: currentArticle.id,
        action: 'pin_comment',
        commentId: btn.dataset.pinComment,
      });
      currentArticle.comments = res.comments || currentArticle.comments;
      renderStudioComments();
      showToast('已更新精选状态', 'success', 1500);
    });
  });

  listEl.querySelectorAll('[data-del-comment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await interactArticle({
        articleId: currentArticle.id,
        action: 'delete_comment',
        commentId: btn.dataset.delComment,
      });
      currentArticle.comments = res.comments || currentArticle.comments;
      renderStudioComments();
      showToast('留言已删除', 'success', 1500);
    });
  });
}

/**
 * 切换文章前的无阻塞安全落盘：
 * 0ms 同步快照当前文章到本机永久保险箱，并把云端保存丢到独立后台任务；
 * 独立后台任务只更新该篇文章自己的条目，绝对不会回写或篡改切换后的 currentArticle！
 */
function flushCurrentArticleDetached() {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  if (!currentArticle || !hasAnyEditorContent()) return;
  if (editorCanvas.dataset.articleId && editorCanvas.dataset.articleId !== currentArticle.id) return;
  if (!isDirty && !currentArticle._pendingSync) return;

  const payload = collectArticlePayload();
  const stamped = { ...payload, updatedAt: new Date().toISOString(), _pendingSync: true };
  try {
    cacheArticleInstant(stamped, { dirty: true, snapshot: true });
  } catch {}
  const idx = articles.findIndex((a) => a.id === stamped.id);
  if (idx >= 0) articles[idx] = { ...articles[idx], ...stamped };
  else articles.unshift(stamped);

  // 独立异步同步到云端：仅更新 articles[id]，绝不碰 currentArticle 或编辑器 DOM
  saveArticle(payload)
    .then((saved) => {
      if (!saved?.id) return;
      const cleanSaved = { ...saved, _pendingSync: false };
      const i = articles.findIndex((a) => a.id === saved.id);
      if (i >= 0) articles[i] = cleanSaved;
      else articles.unshift(cleanSaved);
      renderSidebarList();
    })
    .catch(() => {
      // 已安全锁进本机永久保险箱与待同步队列，绝不丢失
    });
}

function renderSidebarList() {
  updateSidebarDraftBadge();
  const rawQ = sidebarSearch.trim();
  const q = rawQ.toLowerCase();
  const filtered = articles.filter((a) => {
    if (sidebarFilter !== 'all' && a.status !== sidebarFilter) return false;
    if (!q) return true;
    const hay = `${a.title || ''} ${a.summary || ''} ${a.collection || ''} ${(a.tags || []).join(' ')} ${stripHtml(a.contentHtml || '')}`.toLowerCase();
    return hay.includes(q);
  });

  const listEl = $('articleList');
  if (!filtered.length) {
    listEl.innerHTML = `<div style="text-align:center;padding:32px 12px;color:var(--text-tertiary);font-size:13px;">暂无符合条件的文章</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((a) => {
      const active = currentArticle && currentArticle.id === a.id;
      const isPub = a.status === 'published';
      const isArchived = a.status === 'archived';
      const isPending = Boolean(a._pendingSync);
      const pillClass = isPub ? 'pill-green' : isArchived ? 'pill-archive' : 'pill-gray';
      const pillText = isPub ? '已发布' : isArchived ? '归档' : '草稿';
      const titleHtml = rawQ ? highlightKeywordHtml(a.title || '无标题草稿', rawQ) : escapeHtml(a.title || '无标题草稿');
      const hitSnippets = rawQ ? findMatchingSnippets(a, rawQ, 1) : [];
      const snippetHtml = hitSnippets.length
        ? `<div class="doc-item-hit-snippet">${hitSnippets[0].html}</div>`
        : '';
      return `
        <div class="doc-item ${active ? 'active' : ''}" data-doc-id="${escapeHtml(a.id)}" data-hit-idx="${hitSnippets[0]?.hitIndex ?? 0}">
          <div class="doc-item-title">${titleHtml}</div>
          ${snippetHtml}
          <div class="doc-item-meta">
            <span>
              <span class="pill ${pillClass}" style="padding:1px 6px;font-size:11px;">${pillText}</span>
              ${isPending ? '<span class="pill pill-pending" style="padding:1px 6px;font-size:10.5px;margin-left:4px;">本机已存</span>' : ''}
              <span style="margin-left:5px;">${formatRelativeDate(a.updatedAt)}</span>
            </span>
            <span class="doc-item-actions">
              ${isPub ? `<a href="${getArticleUrl(a.id)}" target="_blank" class="mini-icon-btn" title="查看公开页" onclick="event.stopPropagation()">↗</a>` : ''}
              <button type="button" class="mini-icon-btn" data-archive-id="${escapeHtml(a.id)}" title="${isArchived ? '取消归档，移回草稿' : '归档（私密保存，不发布）'}">${isArchived ? '↩' : '📦'}</button>
              <button type="button" class="mini-icon-btn danger" data-delete-id="${escapeHtml(a.id)}" title="移入回收站">✕</button>
            </span>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('.doc-item').forEach((item) => {
    item.addEventListener('click', () => {
      const targetDocId = item.dataset.docId;
      const hitIdx = Number(item.dataset.hitIdx) || 0;
      const activeQuery = sidebarSearch.trim();
      if (currentArticle && currentArticle.id === targetDocId) {
        if (activeQuery) applyStudioSearchHighlight(activeQuery, hitIdx);
        if (window.innerWidth <= 960) {
          $('studioSidebar').classList.add('collapsed');
          const bd = $('sidebarBackdrop');
          if (bd) bd.hidden = true;
        }
        return;
      }
      flushCurrentArticleDetached();
      const found = articles.find((x) => x.id === targetDocId);
      if (found) {
        loadArticleIntoEditor(found);
        if (activeQuery) {
          requestAnimationFrame(() => applyStudioSearchHighlight(activeQuery, hitIdx));
        }
      }
      if (window.innerWidth <= 960) {
        $('studioSidebar').classList.add('collapsed');
        const bd = $('sidebarBackdrop');
        if (bd) bd.hidden = true;
      }
    });
  });

  listEl.querySelectorAll('[data-archive-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.archiveId;
      const target = articles.find((x) => x.id === id);
      if (!target) return;
      const nextStatus = target.status === 'archived' ? 'draft' : 'archived';
      if (currentArticle?.id === id) {
        await persistCurrentArticle({ status: nextStatus, silent: false });
        return;
      }
      try {
        const saved = await saveArticle({ ...target, status: nextStatus });
        const idx = articles.findIndex((a) => a.id === saved.id);
        if (idx >= 0) articles[idx] = { ...saved, _pendingSync: false };
        renderSidebarList();
        showToast(
          nextStatus === 'archived'
            ? `《${target.title || '无标题'}》已归档（仅自己可见，不对外发布）`
            : `《${target.title || '无标题'}》已移回草稿箱`,
          'success',
          2200
        );
      } catch (err) {
        showToast(err.message || '操作失败', 'error');
      }
    });
  });

  listEl.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.deleteId;
      const target = articles.find((x) => x.id === id);
      if (!confirm(`确定将《${target?.title || '无标题草稿'}》移入回收站吗？\n（可在左下角「🛟 保险箱/回收站」随时一键找回）`)) return;
      try {
        const res = await deleteArticle(id);
        articles = articles.filter((x) => x.id !== id);
        if (res?.trashed) {
          trashArticles = [res.trashed, ...trashArticles.filter((t) => t.id !== id)];
        }
        if (currentArticle?.id === id) {
          setActiveDraftId('');
          if (articles.length) loadArticleIntoEditor(articles[0]);
          else createFreshDraft({ focus: true, clearActive: true });
        }
        renderSidebarList();
        showToast('已移入回收站，可在「🛟 保险箱/回收站」随时找回', 'success', 2600);
      } catch (err) {
        showToast(err.message || '移入回收站失败', 'error');
      }
    });
  });
}

function loadArticleIntoEditor(article, { syncUrl = true } = {}) {
  // 关键：切换文章第一时间清除旧定时器与搜索高亮并递增会话代数，彻底隔离任何在途保存回调
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  clearStudioSearchHighlight();
  editorSessionGen += 1;
  editSeq = 0;

  clearImageSelection();
  currentArticle = { ...article };
  editorCanvas.dataset.articleId = article.id || '';
  titleInput.value = article.title || '';
  autoGrowTitle();
  authorInput.value = article.author || siteSettings?.authorName || '';
  tagsInput.value = (article.tags || []).join(', ');
  originalCheck.checked = article.isOriginal !== false;
  summaryInput.value = article.summary || '';
  $('summaryCounter').textContent = `${summaryInput.value.length}/240`;
  pinnedCheck.checked = Boolean(article.pinned);
  commentsCheck.checked = article.allowComments !== false;

  editorCanvas.innerHTML = sanitizeArticleHtml(article.contentHtml || '<p><br></p>');
  normalizeBareDivsToParagraphs(editorCanvas);
  editorCanvas.setAttribute('data-theme', article.theme || siteSettings?.defaultTheme || 'warm-paper');

  updateArticleStatusUi(article.status);

  renderThemePicker();
  updateCoverPreview();
  updateWordCount();
  updateEmptyPlaceholder();
  renderStudioComments();
  renderSidebarList();

  isDirty = false;
  setSaveStatus(
    article._isUnsaved
      ? '新建文章（输入即自动存草稿）'
      : article._pendingSync
        ? '已存本机保险箱 · 等待同步云端'
        : (article.updatedAt ? `已同步云端 · ${formatRelativeDate(article.updatedAt)}` : '新建文章'),
    Boolean(article._pendingSync)
  );

  if (syncUrl) {
    syncUrlWithArticleId(article.id && !article._isUnsaved ? article.id : '');
  }
  if (article.id && !article._isUnsaved && article.status === 'draft') {
    setActiveDraftId(article.id);
  }
}

function createFreshDraft({ focus = true, clearActive = false } = {}) {
  if (clearActive) setActiveDraftId('');
  const now = new Date().toISOString();
  const draft = {
    id: `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    summary: '',
    author: siteSettings?.authorName || '',
    collection: '',
    tags: [],
    coverUrl: '',
    coverPreset: Math.floor(Math.random() * COVER_PRESETS.length),
    coverPosition: { x: 50, y: 50, scale: 1 },
    theme: siteSettings?.defaultTheme || 'warm-paper',
    status: 'draft',
    isOriginal: true,
    pinned: false,
    allowComments: true,
    contentHtml: '<p><br></p>',
    views: 0,
    likes: 0,
    comments: [],
    createdAt: now,
    updatedAt: '',
    _isUnsaved: true,
  };
  loadArticleIntoEditor(draft, { syncUrl: true });
  if (focus) titleInput.focus();
}

function getCleanEditorHtml() {
  const clone = editorCanvas.cloneNode(true);
  clone.querySelectorAll('.wx-img-resize-handle, .wx-img-size-badge, .wx-img-upload-pill').forEach((el) => el.remove());
  clone.querySelectorAll('.is-img-selected, .is-img-uploading, .is-search-target-block, .wx-ph-block, .is-ph-empty').forEach((el) => {
    el.classList.remove('is-img-selected', 'is-img-uploading', 'is-search-target-block', 'wx-ph-block', 'is-ph-empty');
  });
  clone.querySelectorAll('[data-placeholder]').forEach((el) => el.removeAttribute('data-placeholder'));
  // 剥离所有临时搜索标红节点，确保绝不污染保存的正文 HTML
  clone.querySelectorAll('mark[data-search-temp="1"], mark.search-hit-mark').forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    mark.remove();
  });
  clone.querySelectorAll('img[data-cloud-src]').forEach((img) => {
    const cloudSrc = img.getAttribute('data-cloud-src');
    if (cloudSrc) img.setAttribute('src', cloudSrc);
    img.removeAttribute('data-cloud-src');
    img.removeAttribute('data-local-blob');
  });
  clone.querySelectorAll('img[data-local-blob]').forEach((img) => {
    img.removeAttribute('data-local-blob');
  });
  normalizeBareDivsToParagraphs(clone);
  // 若有未填入第 2 张图的并排占位槽，保存时自动还原为干净单图
  clone.querySelectorAll('.wx-img-row').forEach((row) => {
    row.querySelectorAll('.wx-img-slot').forEach((s) => s.remove());
    const figs = Array.from(row.querySelectorAll(':scope > figure.wx-figure'));
    if (figs.length === 0) {
      row.remove();
    } else if (figs.length === 1) {
      const fig = figs[0];
      const w = row.getAttribute('data-width');
      if (w) {
        fig.setAttribute('data-width', w);
        fig.style.width = `${w}%`;
      }
      row.replaceWith(fig);
    }
  });
  return sanitizeArticleHtml(clone.innerHTML);
}

function collectArticlePayload(overrideStatus = null) {
  const tags = tagsInput.value
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  const contentHtml = getCleanEditorHtml();
  const nextStatus = overrideStatus || currentArticle.status || 'draft';

  const { _isUnsaved, ...baseArticle } = currentArticle;

  return {
    ...baseArticle,
    title: titleInput.value.trim(),
    author: authorInput.value.trim() || siteSettings?.authorName || '',
    collection: '',
    tags,
    coverPosition: normalizeCoverPosition(currentArticle.coverPosition),
    isOriginal: originalCheck.checked,
    summary: summaryInput.value.trim(),
    pinned: pinnedCheck.checked,
    allowComments: commentsCheck.checked,
    contentHtml,
    status: nextStatus,
  };
}

async function persistCurrentArticle({ status = null, silent = false } = {}) {
  if (!currentArticle) return null;
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  // 强不变量校验：DOM 绑定 ID 必须与 currentArticle.id 完全一致，防止任何跨文章串写
  if (editorCanvas.dataset.articleId && editorCanvas.dataset.articleId !== currentArticle.id) {
    return null;
  }

  const sessionGenAtStart = editorSessionGen;
  const editSeqAtStart = editSeq;
  const savingArticleId = currentArticle.id;
  const wasPublished = currentArticle.status === 'published';

  // 若仍有刚粘贴的图片在后台极速上传中：手动保存/发布先等它完成（通常 <0.3秒），静默自动保存则等图片传完后由回调自动触发
  const hasUploadingBlob =
    Boolean(pendingCoverUpload) ||
    Boolean(editorCanvas.querySelector('img[data-local-blob]:not([data-cloud-src])'));
  if (hasUploadingBlob) {
    if (silent && !status) {
      setSaveStatus('图片极速同步中…', true);
      return null;
    }
    setSaveStatus('正在完成图片同步…', true);
    await waitForPendingImageUploads();
    if (editorSessionGen !== sessionGenAtStart || currentArticle?.id !== savingArticleId) {
      return null;
    }
  }

  const payload = collectArticlePayload(status);

  // 若是完全空白的未保存新建页且非手动保存，跳过无效空请求
  if (silent && !status && !hasAnyEditorContent()) {
    if (editorSessionGen === sessionGenAtStart && editSeq === editSeqAtStart) {
      isDirty = false;
      setSaveStatus('新建文章（输入即自动存草稿）', false);
    }
    return null;
  }
  if (status === 'published' && !payload.title) {
    showToast('请先输入文章标题再发布', 'error');
    titleInput.focus();
    return null;
  }

  setSaveStatus('已存本机 · 同步云端中…', true);
  try {
    const saved = await saveArticle(payload);
    const cleanSaved = { ...saved, _pendingSync: false };
    const idx = articles.findIndex((a) => a.id === saved.id);
    if (idx >= 0) articles[idx] = cleanSaved;
    else articles.unshift(cleanSaved);

    // 核心防线：如果请求在途期间用户已经切换到另一篇文章，绝不篡改 currentArticle / DOM / URL！
    if (editorSessionGen !== sessionGenAtStart || currentArticle?.id !== savingArticleId) {
      renderSidebarList();
      return saved;
    }

    // 如果请求在途期间用户又继续敲了新字（editSeq 变大），保留 isDirty=true 并只更新元数据，不覆盖新输入
    const hadNewEditsDuringSave = editSeq !== editSeqAtStart;
    currentArticle = hadNewEditsDuringSave
      ? { ...cleanSaved, _pendingSync: true }
      : cleanSaved;

    if (!hadNewEditsDuringSave) {
      isDirty = false;
    }

    updateArticleStatusUi(saved.status);

    // 关键：同步网址 ?id=，刷新或重开页面绝不跳回空白页！
    syncUrlWithArticleId(saved.id);
    if (saved.status === 'draft') setActiveDraftId(saved.id);
    else if (saved.status === 'archived' && getActiveDraftId() === saved.id) setActiveDraftId('');

    const nowTime = new Date();
    const hhmm = `${String(nowTime.getHours()).padStart(2, '0')}:${String(nowTime.getMinutes()).padStart(2, '0')}`;
    setSaveStatus(hadNewEditsDuringSave ? '已存本机草稿 · 继续同步…' : `已同步云端 ${hhmm}`, hadNewEditsDuringSave);
    renderSidebarList();

    if (hadNewEditsDuringSave) {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      const nextGen = editorSessionGen;
      autosaveTimer = setTimeout(() => {
        if (editorSessionGen !== nextGen) return;
        persistCurrentArticle({ silent: true });
      }, 800);
    }

    if (!silent) {
      if (status === 'published') {
        if (!wasPublished) {
          setActiveDraftId('');
          showToast('发布成功！文章已上线，已为你开启新文章', 'success', 2600);
          createFreshDraft({ focus: false, clearActive: true });
        } else {
          showToast('更新成功！文章已同步上线', 'success');
        }
      } else if (status === 'archived') {
        showToast('已归档！仅自己可见，不会对外发布，可在左侧「归档」随时查阅', 'success', 2600);
      } else {
        showToast('草稿已保存并同步云端', 'success', 1800);
      }
    }
    return saved;
  } catch (err) {
    // 无论何种失败，saveArticle 都已把全文锁进本机永久保险箱与待同步队列
    const localSaved = { ...payload, updatedAt: new Date().toISOString(), _pendingSync: true };
    const idx = articles.findIndex((a) => a.id === localSaved.id);
    if (idx >= 0) articles[idx] = localSaved;
    else articles.unshift(localSaved);

    // 若用户已切去别的文章，绝不篡改 currentArticle！
    if (editorSessionGen !== sessionGenAtStart || currentArticle?.id !== savingArticleId) {
      renderSidebarList();
      return null;
    }

    currentArticle = localSaved;
    syncUrlWithArticleId(localSaved.id);
    if (localSaved.status !== 'published') setActiveDraftId(localSaved.id);
    renderSidebarList();

    if (err.status === 401) {
      openLoginModal();
      setSaveStatus('已安全存本机 · 登录后自动同步云端', true);
    } else if (err.queuedLocally) {
      setSaveStatus('已存本机保险箱 · 连网后自动同步', true);
      if (!silent) showToast('网络波动，文章已锁进本机保险箱，连网后将自动同步云端', 'info', 3400);
    } else {
      showToast(err.message || '云端同步失败，已安全保存在本机保险箱', 'error');
      setSaveStatus('已存本机保险箱 · 待重连同步', true);
    }
    return null;
  }
}

// ===== 自定义字号、文字颜色与高亮工具 =====
function normalizeHex(raw, fallback = '#7d5233') {
  let s = String(raw || '').trim();
  if (!s) return fallback;
  if (!s.startsWith('#')) s = `#${s}`;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function closeAllToolPopovers() {
  const ids = ['fontSizePopover', 'colorPopover', 'highlightPopover', 'moreActionsMenu'];
  ids.forEach((id) => {
    const el = $(id);
    if (el) el.hidden = true;
  });
}

function updateFontSizeUi(px) {
  currentFontSizePx = px;
  const badge = $('fontSizeBadge');
  if (badge) badge.textContent = `${px}px`;
  const input = $('customFontSizeInput');
  if (input && document.activeElement !== input) input.value = String(px);
  $('fontSizePresets')?.querySelectorAll('.fontsize-chip').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.size) === px);
  });
}

function applyFontSize(rawPx) {
  const px = Math.min(64, Math.max(10, Math.round(Number(rawPx) || 16)));
  const emStr = `${(px / 16).toFixed(4)}em`;
  restoreSelection();
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;

  if (sel.isCollapsed) {
    const span = document.createElement('span');
    span.setAttribute('data-font-size', String(px));
    span.style.fontSize = emStr;
    const zws = document.createTextNode('\u200B');
    span.appendChild(zws);
    const range = sel.getRangeAt(0);
    range.insertNode(span);
    const nextRange = document.createRange();
    nextRange.setStart(zws, 1);
    nextRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nextRange);
  } else {
    document.execCommand('fontSize', false, '7');
    const fonts = Array.from(editorCanvas.querySelectorAll('font[size="7"]'));
    let lastSpan = null;
    fonts.forEach((fontEl) => {
      const span = document.createElement('span');
      span.setAttribute('data-font-size', String(px));
      span.style.fontSize = emStr;
      while (fontEl.firstChild) span.appendChild(fontEl.firstChild);
      fontEl.replaceWith(span);
      lastSpan = span;
    });
    if (lastSpan) {
      const r = document.createRange();
      r.selectNodeContents(lastSpan);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }
  saveSelection();
  updateFontSizeUi(px);
  markDirty();
}

function resetFontSize() {
  applyFontSize(16);
}

function updateTextColorUi(hex) {
  currentTextColor = hex;
  const ind = $('textColorIndicator');
  if (ind) ind.style.borderBottomColor = hex;
  const picker = $('customTextColorInput');
  if (picker) picker.value = hex;
  const hexInput = $('customTextHexInput');
  if (hexInput && document.activeElement !== hexInput) hexInput.value = hex;
}

function applyTextColor(rawHex) {
  const hex = normalizeHex(rawHex, currentTextColor);
  restoreSelection();
  document.execCommand('foreColor', false, hex);
  saveSelection();
  updateTextColorUi(hex);
  markDirty();
}

function resetTextColor() {
  applyTextColor('#433224');
}

function updateHighlightColorUi(hex) {
  currentHighlightColor = hex;
  const ind = $('highlightIndicator');
  if (ind) ind.style.background = hex;
  const picker = $('customHighlightColorInput');
  if (picker) picker.value = hex;
  const hexInput = $('customHighlightHexInput');
  if (hexInput && document.activeElement !== hexInput) hexInput.value = hex;
}

function hasVisibleHighlightBg(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  const tag = el.tagName.toLowerCase();
  const bg = (el.style?.backgroundColor || '').trim().toLowerCase();
  const isTransparent = !bg || bg === 'transparent' || bg === 'inherit' || bg === 'initial' || bg === 'rgba(0, 0, 0, 0)';
  if (tag === 'mark') return !bg || !isTransparent;
  if (el.hasAttribute('data-highlight') && !isTransparent) return true;
  if (tag === 'span' && !isTransparent) return true;
  return false;
}

function getSelectionHighlightElement() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !editorCanvas.contains(sel.anchorNode)) return null;
  const range = sel.getRangeAt(0);

  // 1. 先检查光标/选区起点是否正落在高亮节点内
  let node = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer
    : range.startContainer.parentElement;
  while (node && node !== editorCanvas) {
    if (hasVisibleHighlightBg(node)) return node;
    node = node.parentElement;
  }

  // 2. 若拖动选区覆盖了内部的高亮节点，同样视为已高亮
  if (!range.collapsed) {
    const candidates = editorCanvas.querySelectorAll('mark, [data-highlight], span[style*="background"]');
    for (const el of candidates) {
      if (!hasVisibleHighlightBg(el)) continue;
      try {
        if (range.intersectsNode(el)) return el;
      } catch {}
    }
  }
  return null;
}

function unwrapElementKeepChildren(el) {
  const parent = el?.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  el.remove();
}

function cleanupEmptyHighlights() {
  editorCanvas.querySelectorAll('span[data-highlight], span[style*="background"], mark').forEach((el) => {
    const bg = (el.style?.backgroundColor || '').trim().toLowerCase();
    const isTransparent = bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)' || bg === 'inherit' || bg === 'initial';
    if (isTransparent || (el.tagName === 'SPAN' && !bg && el.hasAttribute('data-highlight'))) {
      el.removeAttribute('data-highlight');
      if (el.style) {
        el.style.backgroundColor = '';
        el.style.background = '';
        el.style.padding = '';
        el.style.borderRadius = '';
        if (!el.getAttribute('style')?.trim()) el.removeAttribute('style');
      }
      if (el.tagName === 'MARK' || (el.tagName === 'SPAN' && el.attributes.length === 0)) {
        unwrapElementKeepChildren(el);
      }
    }
  });
}

function applyHighlightColor(rawHex) {
  const hex = normalizeHex(rawHex, currentHighlightColor);
  restoreSelection();
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;

  if (sel.isCollapsed) {
    const mark = document.createElement('mark');
    mark.setAttribute('data-highlight', '1');
    mark.style.backgroundColor = hex;
    const zws = document.createTextNode('\u200B');
    mark.appendChild(zws);
    const range = sel.getRangeAt(0);
    range.insertNode(mark);
    const nextRange = document.createRange();
    nextRange.setStart(zws, 1);
    nextRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nextRange);
  } else {
    const ok = document.execCommand('hiliteColor', false, hex);
    if (!ok) document.execCommand('backColor', false, hex);
    editorCanvas.querySelectorAll('span[style*="background"]').forEach((el) => {
      const bg = (el.style.backgroundColor || '').trim().toLowerCase();
      if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
        el.setAttribute('data-highlight', '1');
        el.style.padding = '1px 3px';
        el.style.borderRadius = '3px';
      }
    });
  }
  saveSelection();
  updateHighlightColorUi(hex);
  syncToolbarFromSelection();
  markDirty();
}

function clearHighlight() {
  restoreSelection();
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !editorCanvas.contains(sel.anchorNode)) return;
  const range = sel.getRangeAt(0);

  if (sel.isCollapsed) {
    const hit = getSelectionHighlightElement();
    if (hit) unwrapElementKeepChildren(hit);
  } else {
    // 若选区完整覆盖或落在 <mark> 内，先处理 <mark> 再用 hiliteColor='transparent' 精确切分局部高亮
    const marks = Array.from(editorCanvas.querySelectorAll('mark')).filter((m) => {
      try {
        return range.intersectsNode(m);
      } catch {
        return false;
      }
    });
    marks.forEach((m) => unwrapElementKeepChildren(m));

    const ok = document.execCommand('hiliteColor', false, 'transparent');
    if (!ok) document.execCommand('backColor', false, 'transparent');

    // 再兜底清理选区内仍带高亮属性的 span（防止部分浏览器 hiliteColor('transparent') 不清内层 span）
    const selAfter = window.getSelection();
    if (selAfter && selAfter.rangeCount) {
      const rAfter = selAfter.getRangeAt(0);
      Array.from(editorCanvas.querySelectorAll('[data-highlight], span[style*="background"]')).forEach((el) => {
        if (!hasVisibleHighlightBg(el)) return;
        try {
          if (rAfter.intersectsNode(el)) {
            const elRange = document.createRange();
            elRange.selectNodeContents(el);
            const fullyCovered =
              rAfter.compareBoundaryPoints(Range.START_TO_START, elRange) <= 0 &&
              rAfter.compareBoundaryPoints(Range.END_TO_END, elRange) >= 0;
            if (fullyCovered) {
              el.removeAttribute('data-highlight');
              el.style.backgroundColor = '';
              el.style.background = '';
              el.style.padding = '';
              el.style.borderRadius = '';
              if (!el.getAttribute('style')?.trim()) el.removeAttribute('style');
              if (el.tagName === 'SPAN' && el.attributes.length === 0) {
                unwrapElementKeepChildren(el);
              }
            }
          }
        } catch {}
      });
    }
  }

  cleanupEmptyHighlights();
  saveSelection();
  syncToolbarFromSelection();
  markDirty();
}

function toggleHighlight() {
  restoreSelection();
  if (getSelectionHighlightElement()) {
    clearHighlight();
  } else {
    applyHighlightColor(currentHighlightColor);
  }
}

// ===== 统一段落结构：把浏览器偶发生成的裸 <div> 转为标准 <p>，避免行距忽近忽远 =====
function normalizeBareDivsToParagraphs(root) {
  if (!root) return;
  Array.from(root.children).forEach((el) => {
    if (el.tagName === 'DIV' && !el.className) {
      const p = document.createElement('p');
      while (el.firstChild) p.appendChild(el.firstChild);
      if (!p.childNodes.length) p.innerHTML = '<br>';
      el.replaceWith(p);
    }
  });
}

function getSelectedBlocksInEditor() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !editorCanvas.contains(sel.anchorNode)) return [];
  const range = sel.getRangeAt(0);
  const blockSelector = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, dd, dt, section, article, div:not(.wx-formula-card):not(.wx-protocol-card):not(.wx-poem-block):not(.wx-callout):not(.wx-section-badge):not(.wx-img-row):not(.wx-table-wrap):not(.wx-img-slot)';

  const findBlock = (node) => {
    if (!node) return null;
    if (node === editorCanvas) return null;
    let cur = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    while (cur && cur !== editorCanvas) {
      if (cur.matches?.(blockSelector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  };

  // 若光标直接落在 editorCanvas 下的裸文本节点里，先就地包进 <p>
  if (range.startContainer.parentNode === editorCanvas && range.startContainer.nodeType === Node.TEXT_NODE) {
    const textNode = range.startContainer;
    const p = document.createElement('p');
    editorCanvas.insertBefore(p, textNode);
    p.appendChild(textNode);
    const nr = document.createRange();
    nr.setStart(textNode, Math.min(range.startOffset, textNode.length));
    nr.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nr);
    return [p];
  }

  const visibleTextInIntersection = (blk) => {
    try {
      const bRange = document.createRange();
      bRange.selectNodeContents(blk);
      if (range.compareBoundaryPoints(Range.END_TO_START, bRange) >= 0) return '';
      if (range.compareBoundaryPoints(Range.START_TO_END, bRange) <= 0) return '';
      const clipped = bRange.cloneRange();
      if (range.compareBoundaryPoints(Range.START_TO_START, bRange) > 0) {
        clipped.setStart(range.startContainer, range.startOffset);
      }
      if (range.compareBoundaryPoints(Range.END_TO_END, bRange) < 0) {
        clipped.setEnd(range.endContainer, range.endOffset);
      }
      return clipped.toString().replace(/[\s\u200B\u00A0]+/g, '');
    } catch {
      return '';
    }
  };

  const startBlock = findBlock(range.startContainer);
  const endBlock = findBlock(range.endContainer);

  // 折叠光标（未拖选文字）：只精确返回光标所在的唯一块
  if (range.collapsed) {
    return startBlock ? [startBlock] : [];
  }

  if (!startBlock && !endBlock) return [];
  if (startBlock && (!endBlock || startBlock === endBlock)) return [startBlock];

  const allBlocks = Array.from(editorCanvas.querySelectorAll(blockSelector)).filter(
    (b) => !b.closest('.wx-formula-card, .wx-protocol-card, .wx-poem-block, .wx-callout, figure')
  );
  // 严格校验：只有“选区与该块实际相交部分包含至少 1 个可见字符”时才纳入，彻底杜绝拖选/三击误伤下一行或上一行！
  const touched = allBlocks.filter((b) => visibleTextInIntersection(b).length > 0);
  if (touched.length) return touched;
  return [startBlock || endBlock].filter(Boolean);
}

// 将 <li> 从 <ul>/<ol> 中干净提升为顶层 <p>（若在列表中间则自动把列表一分为二）
function liftListItemToParagraph(li) {
  const list = li?.parentElement;
  if (!list || (list.tagName !== 'UL' && list.tagName !== 'OL') || !list.parentNode) return li;
  const p = document.createElement('p');
  Array.from(li.childNodes).forEach((ch) => {
    // 避免浏览器把 <p> 嵌进 <li> 导致提升后出现 <p><p> 嵌套
    if (ch.nodeType === Node.ELEMENT_NODE && ch.tagName === 'P') {
      while (ch.firstChild) p.appendChild(ch.firstChild);
    } else {
      p.appendChild(ch);
    }
  });
  if (!p.childNodes.length) p.innerHTML = '<br>';

  const items = Array.from(list.children);
  const idx = items.indexOf(li);
  const before = items.slice(0, idx);
  const after = items.slice(idx + 1);
  const parent = list.parentNode;

  if (!before.length && !after.length) {
    parent.insertBefore(p, list);
    list.remove();
  } else if (!before.length) {
    li.remove();
    parent.insertBefore(p, list);
  } else if (!after.length) {
    li.remove();
    parent.insertBefore(p, list.nextSibling);
  } else {
    const newList = document.createElement(list.tagName.toLowerCase());
    after.forEach((item) => newList.appendChild(item));
    li.remove();
    parent.insertBefore(p, list.nextSibling);
    parent.insertBefore(newList, p.nextSibling);
  }
  return p;
}

// 将任意嵌套节点（如 <ul><p>、<li><p>、<blockquote><p>、<div style="margin-left">）干净拆分并提升一层，直到直属 editorCanvas 顶格对齐
function splitAndLiftOutOfParent(el) {
  const parent = el?.parentElement;
  if (!parent || parent === editorCanvas || !parent.parentNode) return el;
  const grand = parent.parentNode;

  // 若父元素是 <li>，先直接把 <li> 从 <ul>/<ol> 拆出为 <p>
  if (parent.tagName === 'LI' && (grand.tagName === 'UL' || grand.tagName === 'OL')) {
    const kids = Array.from(parent.children);
    if (kids.length <= 1) {
      return liftListItemToParagraph(parent);
    }
  }

  // 把 parent 在 el 处切为 [before] + el + [after]，保证前后兄弟元素结构不乱
  const siblings = Array.from(parent.childNodes);
  const idx = siblings.indexOf(el);
  const before = siblings.slice(0, idx).filter((n) => !(n.nodeType === Node.TEXT_NODE && !n.textContent.trim()));
  const after = siblings.slice(idx + 1).filter((n) => !(n.nodeType === Node.TEXT_NODE && !n.textContent.trim()));

  let lifted = el;
  if (el.tagName === 'LI') {
    const p = document.createElement('p');
    Array.from(el.childNodes).forEach((ch) => {
      if (ch.nodeType === Node.ELEMENT_NODE && ch.tagName === 'P') {
        while (ch.firstChild) p.appendChild(ch.firstChild);
      } else {
        p.appendChild(ch);
      }
    });
    if (!p.childNodes.length) p.innerHTML = '<br>';
    lifted = p;
  }

  if (!before.length && !after.length) {
    grand.insertBefore(lifted, parent);
    parent.remove();
  } else if (!before.length) {
    el.remove();
    grand.insertBefore(lifted, parent);
  } else if (!after.length) {
    el.remove();
    grand.insertBefore(lifted, parent.nextSibling);
  } else {
    const cloneAfter = document.createElement(parent.tagName.toLowerCase());
    if (parent.className) cloneAfter.className = parent.className;
    after.forEach((n) => cloneAfter.appendChild(n));
    el.remove();
    grand.insertBefore(lifted, parent.nextSibling);
    grand.insertBefore(cloneAfter, lifted.nextSibling);
  }
  return lifted;
}

// 解除缩进：彻底跳出任何 <ul>/<ol>/<li>/<blockquote>/<dl>/<dd>/嵌套 <div> 等缩进容器直达顶格，并清除左缩进样式与行首空白
function stripLeadingIndent(el) {
  if (!el) return;
  if (el.hasAttribute('style')) {
    el.style.marginLeft = '';
    el.style.paddingLeft = '';
    el.style.textIndent = '';
    el.style.marginInlineStart = '';
    el.style.paddingInlineStart = '';
    if (!el.getAttribute('style')?.trim()) el.removeAttribute('style');
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const firstText = walker.nextNode();
  if (firstText && firstText.nodeValue) {
    firstText.nodeValue = firstText.nodeValue.replace(/^[\t\u00A0\u3000 ]+/, '');
  }
}

const PROTECTED_PRISM_CONTAINERS = '.wx-formula-card, .wx-protocol-card, .wx-poem-block, .wx-callout, .wx-table-wrap, figure, .wx-img-row';

function getLeafSelectedBlocksInEditor() {
  const raw = getSelectedBlocksInEditor();
  if (raw.length <= 1) return raw;
  // 若选区同时命中的既有外层容器（如 <li>/<blockquote>/<div>）又有里面的 <p>，只保留最内层具体段落块，避免重复处理
  return raw.filter((el) => !raw.some((other) => other !== el && el.contains(other)));
}

function outdentAtSelection({ silent = false } = {}) {
  restoreSelection();
  const blocks = getLeafSelectedBlocksInEditor();
  if (!blocks.length) return false;

  let changed = false;
  const liftedTargets = [];

  blocks.forEach((blk) => {
    if (!editorCanvas.contains(blk)) return;
    let target = blk;

    // 1. 若位于 <li> 里且仅此一项，直接从列表提升为 <p>
    if (target.tagName === 'LI') {
      target = liftListItemToParagraph(target);
      changed = true;
    }

    // 2. 只要还嵌套在任何非三棱镜卡片的父容器里（<ul>/<ol>/<li>/<blockquote>/<dl>/<dd>/<div>/<section> 等），一路拆分提升到 editorCanvas 直接子级！
    let safety = 0;
    while (
      target &&
      target.parentElement &&
      target.parentElement !== editorCanvas &&
      !target.parentElement.matches?.(PROTECTED_PRISM_CONTAINERS) &&
      safety < 12
    ) {
      target = splitAndLiftOutOfParent(target);
      changed = true;
      safety += 1;
    }

    // 若提升出来的是非三棱镜专属卡片的 <div>/<blockquote>/<dd>/<section>/<article>，统一转为标准顶格 <p>（连带外部残留 class 一起清掉）
    const isPrismCard = target?.className && /\bwx-/.test(target.className);
    if (
      target &&
      target.parentElement === editorCanvas &&
      !isPrismCard &&
      ['DIV', 'BLOCKQUOTE', 'DD', 'DT', 'SECTION', 'ARTICLE'].includes(target.tagName)
    ) {
      const p = document.createElement('p');
      while (target.firstChild) p.appendChild(target.firstChild);
      if (!p.childNodes.length) p.innerHTML = '<br>';
      target.replaceWith(p);
      target = p;
      changed = true;
    }

    // 3. 清除内联缩进样式与行首全角/半角/制表符空白
    if (target) {
      const beforeText = target.textContent;
      const hadIndentStyle = Boolean(
        target.style?.marginLeft ||
          target.style?.paddingLeft ||
          target.style?.textIndent ||
          target.style?.marginInlineStart ||
          target.style?.paddingInlineStart
      );
      stripLeadingIndent(target);
      if (hadIndentStyle || target.textContent !== beforeText) changed = true;
      liftedTargets.push(target);
    }
  });

  if (liftedTargets.length) {
    const first = liftedTargets[0];
    const last = liftedTargets[liftedTargets.length - 1];
    if (editorCanvas.contains(first) && editorCanvas.contains(last)) {
      const sel = window.getSelection();
      const r = document.createRange();
      if (liftedTargets.length === 1) {
        r.selectNodeContents(last);
        r.collapse(false);
      } else {
        r.setStart(first, 0);
        r.setEnd(last, last.childNodes.length);
      }
      sel.removeAllRanges();
      sel.addRange(r);
      saveSelection();
    }
  }
  syncToolbarFromSelection();
  if (changed) {
    markDirty();
    if (!silent) showToast('已取消缩进并恢复顶格对齐', 'success', 1500);
  } else if (!silent) {
    showToast('当前行已经是顶格对齐了', 'info', 1400);
  }
  return changed;
}

// 100% 可靠的标题/正文切换（彻底取代浏览器不稳定的 execCommand('formatBlock')）
function setBlockTag(targetTag) {
  const tag = ['p', 'h1', 'h2', 'h3'].includes(targetTag) ? targetTag : 'p';
  restoreSelection();
  let blocks = getLeafSelectedBlocksInEditor();

  // 如果当前块（无论 P / DIV / H1-H3 / LI）里混有 <br> 软换行，先把所有行按 <br> 拆成独立段落，再只把选中的那一行改成标题！
  const selBefore = window.getSelection();
  if (
    blocks.length === 1 &&
    ['P', 'DIV', 'H1', 'H2', 'H3', 'LI'].includes(blocks[0].tagName) &&
    blocks[0].querySelector('br')
  ) {
    const blk = blocks[0];
    const parts = blk.innerHTML.split(/<br\s*\/?>/i).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1) {
      const selText = (selBefore?.toString() || '').replace(/[\s\u200B\u00A0]+/g, '');
      let targetIndices = [];
      if (selText) {
        parts.forEach((htmlPart, idx) => {
          const tmp = document.createElement('div');
          tmp.innerHTML = htmlPart;
          const linePlain = (tmp.textContent || '').replace(/[\s\u200B\u00A0]+/g, '');
          if (linePlain && (linePlain.includes(selText) || selText.includes(linePlain))) {
            targetIndices.push(idx);
          }
        });
      }
      if (!targetIndices.length && selBefore && selBefore.rangeCount) {
        const pre = document.createRange();
        pre.selectNodeContents(blk);
        pre.setEnd(selBefore.anchorNode, selBefore.anchorOffset);
        targetIndices = [Math.min(parts.length - 1, pre.cloneContents().querySelectorAll('br').length)];
      }
      if (!targetIndices.length) targetIndices = [0];

      const origTag = ['H1', 'H2', 'H3'].includes(blk.tagName) ? blk.tagName.toLowerCase() : 'p';
      const splitEls = parts.map((htmlPart) => {
        const np = document.createElement(origTag);
        np.innerHTML = htmlPart;
        blk.parentNode.insertBefore(np, blk);
        return np;
      });
      blk.remove();
      blocks = targetIndices.map((idx) => splitEls[idx]).filter(Boolean);
    }
  }
  if (!blocks.length) {
    editorCanvas.focus();
    const el = document.createElement(tag);
    el.innerHTML = '<br>';
    editorCanvas.appendChild(el);
    const sel = window.getSelection();
    const r = document.createRange();
    r.setStart(el, 0);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
    saveSelection();
    syncToolbarFromSelection();
    markDirty();
    return;
  }

  const created = [];
  blocks.forEach((blk) => {
    if (!editorCanvas.contains(blk)) return;
    let cur = blk;
    if (cur.tagName === 'LI') {
      cur = liftListItemToParagraph(cur);
    }
    let safety = 0;
    while (
      cur &&
      cur.parentElement &&
      cur.parentElement !== editorCanvas &&
      !cur.parentElement.matches?.(PROTECTED_PRISM_CONTAINERS) &&
      safety < 10
    ) {
      cur = splitAndLiftOutOfParent(cur);
      safety += 1;
    }
    if (cur.tagName === 'BLOCKQUOTE') {
      const firstP = cur.querySelector('p');
      if (firstP) cur = firstP;
    }
    const next = document.createElement(tag);
    while (cur.firstChild) next.appendChild(cur.firstChild);
    if (!next.childNodes.length) next.innerHTML = '<br>';

    // 切换为标题时，清掉内部可能覆盖标题大小的字号 span，确保标题样式立刻生效
    if (tag !== 'p') {
      next.querySelectorAll('span[style], font').forEach((sp) => {
        sp.removeAttribute('data-font-size');
        if (sp.style) {
          sp.style.fontSize = '';
          sp.style.fontFamily = '';
          sp.style.lineHeight = '';
          if (!sp.getAttribute('style')?.trim()) sp.removeAttribute('style');
        }
        if ((sp.tagName === 'SPAN' && sp.attributes.length === 0) || sp.tagName === 'FONT') {
          while (sp.firstChild) sp.parentNode.insertBefore(sp.firstChild, sp);
          sp.remove();
        }
      });
    }
    stripLeadingIndent(next);
    cur.replaceWith(next);
    created.push(next);
  });

  if (created.length) {
    const sel = window.getSelection();
    const r = document.createRange();
    if (created.length === 1) {
      r.selectNodeContents(created[0]);
      r.collapse(false);
    } else {
      r.setStart(created[0], 0);
      r.setEnd(created[created.length - 1], created[created.length - 1].childNodes.length);
    }
    sel.removeAllRanges();
    sel.addRange(r);
    saveSelection();
  }
  syncToolbarFromSelection();
  markDirty();
}

// 彻底清除格式：同时恢复默认正文段落、移除缩进/列表/标题/颜色/字号/高亮
function clearFormatAtSelection() {
  restoreSelection();
  const sel = window.getSelection();
  if (sel && sel.rangeCount && !sel.isCollapsed) {
    document.execCommand('removeFormat');
  }
  outdentAtSelection({ silent: true });
  const blocks = getLeafSelectedBlocksInEditor();
  blocks.forEach((blk) => {
    const plain = blk.textContent || '';
    const p = document.createElement('p');
    if (plain.trim()) p.textContent = plain.replace(/^[\t\u00A0\u3000 ]+/, '');
    else p.innerHTML = '<br>';
    blk.replaceWith(p);
    const r = document.createRange();
    r.selectNodeContents(p);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
  });
  saveSelection();
  syncToolbarFromSelection();
  markDirty();
  showToast('已恢复默认正文格式', 'success', 1500);
}

function syncToolbarFromSelection() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !editorCanvas.contains(sel.anchorNode)) return;
  let el = sel.anchorNode.nodeType === Node.ELEMENT_NODE ? sel.anchorNode : sel.anchorNode.parentElement;
  let foundPx = 16;
  let foundBlock = 'p';
  let foundBlockSet = false;
  while (el && el !== editorCanvas) {
    if (foundPx === 16 && el.hasAttribute('data-font-size')) {
      const n = Number(el.getAttribute('data-font-size'));
      if (Number.isFinite(n)) foundPx = n;
    }
    if (!foundBlockSet) {
      const t = el.tagName?.toLowerCase();
      if (t === 'h1' || t === 'h2' || t === 'h3' || t === 'p') {
        foundBlock = t;
        foundBlockSet = true;
      }
    }
    el = el.parentElement;
  }
  updateFontSizeUi(foundPx);
  const blockSelect = $('blockFormatSelect');
  if (blockSelect && document.activeElement !== blockSelect) {
    blockSelect.value = foundBlock;
  }
  const bubbleHeadingLabel = $('bubbleHeadingLabel');
  if (bubbleHeadingLabel) {
    const labelMap = { p: '正文', h1: 'H1', h2: 'H2', h3: 'H3' };
    bubbleHeadingLabel.textContent = labelMap[foundBlock] || '正文';
  }
  $('bubbleHeadingMenu')?.querySelectorAll('[data-bblock]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bblock === foundBlock);
  });
  const bubbleHighlightBtn = selectionBubble.querySelector('[data-baction="highlight"]');
  if (bubbleHighlightBtn) {
    bubbleHighlightBtn.classList.toggle('active', Boolean(getSelectionHighlightElement()));
  }
}

// ===== 编辑器排版动作 =====
function execEditorAction(action) {
  restoreSelection();
  switch (action) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'p':
      setBlockTag(action);
      return;
    case 'outdent':
      outdentAtSelection();
      return;
    case 'clearFormat':
      clearFormatAtSelection();
      return;
    case 'ul':
      document.execCommand('insertUnorderedList');
      break;
    case 'ol':
      document.execCommand('insertOrderedList');
      break;
    case 'highlight': {
      toggleHighlight();
      return;
    }
    case 'blockquote': {
      const selText = window.getSelection()?.toString()?.trim();
      if (selText) {
        insertHtmlAtCaret(`<blockquote><p>${escapeHtml(selText)}</p></blockquote><p><br></p>`);
      } else {
        const uid = `ph-${Date.now()}`;
        insertHtmlAtCaret(`<blockquote><p id="${uid}" class="wx-ph-block is-ph-empty" data-placeholder="在这里输入引用内容或金句…"><br></p></blockquote><p><br></p>`);
        const phEl = document.getElementById(uid);
        if (phEl) {
          phEl.removeAttribute('id');
          const r = document.createRange();
          r.setStart(phEl, 0);
          r.collapse(true);
          const s = window.getSelection();
          s.removeAllRanges();
          s.addRange(r);
          saveSelection();
        }
      }
      return;
    }
    case 'formula':
      insertHtmlAtCaret(
        `<div class="wx-formula-card"><div class="wx-formula-label">认知公式 · FORMULA</div><div class="wx-formula-expr wx-ph-block is-ph-empty" data-placeholder="结果 = 清晰度 × 杠杆 ÷ 噪音"><br></div></div><p><br></p>`
      );
      return;
    case 'poem':
      insertHtmlAtCaret(
        `<div class="wx-poem-block"><p class="wx-ph-block is-ph-empty" data-placeholder="在这里输入诗行…"><br></p></div><p><br></p>`
      );
      return;
    case 'protocol':
      insertHtmlAtCaret(
        `<div class="wx-protocol-card"><div class="wx-protocol-title">执行协议 · PROTOCOL</div><ol><li>触发条件：</li><li>标准动作：</li><li>验收格式：</li></ol></div><p><br></p>`
      );
      return;
    case 'callout': {
      const uid = `ph-${Date.now()}`;
      insertHtmlAtCaret(
        `<div class="wx-callout"><div class="wx-callout-title">重点提示</div><p id="${uid}" class="wx-ph-block is-ph-empty" data-placeholder="在这里补充要点、背景说明或行动清单…"><br></p></div><p><br></p>`
      );
      const phEl = document.getElementById(uid);
      if (phEl) {
        phEl.removeAttribute('id');
        const r = document.createRange();
        r.setStart(phEl, 0);
        r.collapse(true);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        saveSelection();
      }
      return;
    }
    case 'badge': {
      const uid = `ph-${Date.now()}`;
      insertHtmlAtCaret(`<div id="${uid}" class="wx-section-badge wx-ph-block is-ph-empty" data-placeholder="01 · 在这里输入小节标题"><br></div><p><br></p>`);
      const phEl = document.getElementById(uid);
      if (phEl) {
        phEl.removeAttribute('id');
        const r = document.createRange();
        r.setStart(phEl, 0);
        r.collapse(true);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        saveSelection();
      }
      return;
    }
    case 'codeblock': {
      const uid = `ph-${Date.now()}`;
      insertHtmlAtCaret(`<pre><code id="${uid}" class="wx-ph-block is-ph-empty" data-placeholder="// 在这里输入代码或结构化文本"><br></code></pre><p><br></p>`);
      const phEl = document.getElementById(uid);
      if (phEl) {
        phEl.removeAttribute('id');
        const r = document.createRange();
        r.setStart(phEl, 0);
        r.collapse(true);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        saveSelection();
      }
      return;
    }
    case 'hr':
      insertHtmlAtCaret(`<hr /><p><br></p>`);
      return;
    case 'table':
      insertHtmlAtCaret(
        `<div class="wx-table-wrap"><table class="wx-table"><thead><tr><th>维度</th><th>内容</th><th>备注</th></tr></thead><tbody><tr><td>项目 1</td><td></td><td></td></tr><tr><td>项目 2</td><td></td><td></td></tr></tbody></table></div><p><br></p>`
      );
      return;
    case 'link': {
      const url = prompt('请输入链接地址（以 https:// 开头）：', 'https://');
      if (url && /^https?:\/\//i.test(url.trim())) {
        const selText = window.getSelection()?.toString();
        if (selText) {
          document.execCommand('createLink', false, url.trim());
        } else {
          insertHtmlAtCaret(`<a href="${escapeHtml(url.trim())}" target="_blank" rel="noopener noreferrer">${escapeHtml(url.trim())}</a>`);
        }
      }
      return;
    }
    case 'image':
      $('inlineImageInput').click();
      return;
    default:
      break;
  }
  markDirty();
}

/**
 * 0ms 瞬时上屏 + 后台离主线程极速二进制直传：
 * 粘贴/选图瞬间就用本机内存 blobUrl 零延迟渲染进编辑器，同时后台压缩直传腾讯云 COS，
 * 传完后静默写入 data-cloud-src 并在预热完后无缝切换，零卡顿、零二次闪烁、绝不丢图。
 */
function createInstantFigureAndUpload(file) {
  const blobUrl = URL.createObjectURL(file);
  const fig = document.createElement('figure');
  fig.className = 'wx-figure is-img-uploading';
  fig.setAttribute('contenteditable', 'false');

  const img = document.createElement('img');
  img.src = blobUrl;
  img.setAttribute('data-local-blob', blobUrl);
  img.alt = file.name || '配图';

  const pill = document.createElement('span');
  pill.className = 'wx-img-upload-pill';
  pill.textContent = '同步中…';

  const cap = document.createElement('figcaption');
  cap.setAttribute('contenteditable', 'true');

  fig.appendChild(img);
  fig.appendChild(pill);
  fig.appendChild(cap);

  const sessionGenAtPaste = editorSessionGen;
  const articleIdAtPaste = currentArticle?.id || '';

  const uploadTask = (async () => {
    try {
      const { blob } = await compressImageToBlob(file, 1280, 0.82);
      const finalUrl = await uploadImageBlob(blob, file.name || 'image.jpg');

      const liveImg = Array.from(editorCanvas.querySelectorAll('img[data-local-blob]')).find(
        (el) => el.getAttribute('data-local-blob') === blobUrl
      );
      if (liveImg) {
        liveImg.setAttribute('data-cloud-src', finalUrl);
        const liveFig = liveImg.closest('figure.wx-figure');
        if (liveFig) {
          liveFig.classList.remove('is-img-uploading');
          liveFig.querySelectorAll('.wx-img-upload-pill').forEach((p) => p.remove());
        }
        // 静默预热云端图片后再替换 src，避免画面重新闪烁或白屏
        if (finalUrl.startsWith('data:')) {
          liveImg.src = finalUrl;
          liveImg.removeAttribute('data-local-blob');
          URL.revokeObjectURL(blobUrl);
        } else {
          const pre = new Image();
          pre.onload = () => {
            if (liveImg.isConnected && liveImg.getAttribute('data-local-blob') === blobUrl) {
              liveImg.src = finalUrl;
              liveImg.removeAttribute('data-local-blob');
            }
            URL.revokeObjectURL(blobUrl);
          };
          pre.onerror = () => {
            // 即使预热失败，data-cloud-src 已确保保存时写入永久云端地址
          };
          pre.src = finalUrl;
        }
        if (editorSessionGen === sessionGenAtPaste && currentArticle?.id === articleIdAtPaste) {
          markDirty();
        }
      } else {
        URL.revokeObjectURL(blobUrl);
      }
      return finalUrl;
    } catch (err) {
      const liveImg = Array.from(editorCanvas.querySelectorAll('img[data-local-blob]')).find(
        (el) => el.getAttribute('data-local-blob') === blobUrl
      );
      if (liveImg) {
        const liveFig = liveImg.closest('figure.wx-figure');
        if (liveFig) {
          liveFig.classList.remove('is-img-uploading');
          liveFig.querySelectorAll('.wx-img-upload-pill').forEach((p) => {
            p.textContent = '上传失败';
            p.classList.add('is-error');
          });
        }
      }
      showToast(err?.message || '图片同步云端失败，请重试', 'error');
      throw err;
    } finally {
      pendingImageUploads.delete(blobUrl);
    }
  })();

  pendingImageUploads.set(blobUrl, uploadTask);
  return { fig, blobUrl, uploadTask };
}

function handleInsertImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  // 若当前有打开的「并排第 2 张图」占位槽，直接 0ms 填入该槽位
  const activeSlot = editorCanvas.querySelector('.wx-img-slot');
  if (activeSlot) {
    fillPairSlotWithFile(activeSlot, file);
    return;
  }
  const { fig, blobUrl } = createInstantFigureAndUpload(file);
  insertHtmlAtCaret(`${fig.outerHTML}<p><br></p>`);
  const insertedImg = Array.from(editorCanvas.querySelectorAll('img[data-local-blob]')).find(
    (el) => el.getAttribute('data-local-blob') === blobUrl
  );
  const insertedFig = insertedImg?.closest('figure.wx-figure');
  if (insertedFig) selectImageBlock(insertedFig, insertedFig);
}

// ===== 照片缩放与双图并排交互系统 =====
let selectedImgBlock = null; // 选中的 figure.wx-figure 或 .wx-img-row
let selectedSingleFig = null; // 选中的具体 figure.wx-figure
let activePairSlot = null;

function isEmptySpacer(node) {
  if (!node) return false;
  if (node.nodeType === Node.TEXT_NODE) return !node.textContent.trim();
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  if (node.tagName === 'BR') return true;
  if (node.tagName === 'P' || node.tagName === 'DIV') {
    return !node.textContent.trim() && !node.querySelector('img, hr, figure, .wx-img-row');
  }
  return false;
}

function findAdjacentStandaloneFigure(fig) {
  if (!fig || fig.closest('.wx-img-row')) return null;
  let cur = fig.nextSibling;
  const skippedNext = [];
  while (cur && isEmptySpacer(cur)) {
    skippedNext.push(cur);
    cur = cur.nextSibling;
  }
  if (cur && cur.nodeType === Node.ELEMENT_NODE && cur.matches('figure.wx-figure')) {
    return { target: cur, dir: 'next', spacers: skippedNext };
  }
  cur = fig.previousSibling;
  const skippedPrev = [];
  while (cur && isEmptySpacer(cur)) {
    skippedPrev.push(cur);
    cur = cur.previousSibling;
  }
  if (cur && cur.nodeType === Node.ELEMENT_NODE && cur.matches('figure.wx-figure')) {
    return { target: cur, dir: 'prev', spacers: skippedPrev };
  }
  return null;
}

function getBlockWidthPct(block) {
  if (!block) return 100;
  const attr = Number(block.getAttribute('data-width'));
  if (Number.isFinite(attr) && attr >= 20 && attr <= 100) return Math.round(attr);
  const inlineMatch = (block.style.width || '').match(/^(\d+(?:\.\d+)?)%$/);
  if (inlineMatch) return Math.min(100, Math.max(20, Math.round(Number(inlineMatch[1]))));
  return 100;
}

function applyBlockWidthPct(block, rawPct, { dirty = true } = {}) {
  if (!block) return;
  const pct = Math.min(100, Math.max(20, Math.round(Number(rawPct) || 100)));
  block.setAttribute('data-width', String(pct));
  block.style.width = `${pct}%`;
  const slider = $('imgWidthSlider');
  const pctLabel = $('imgWidthPct');
  if (slider) slider.value = String(pct);
  if (pctLabel) pctLabel.textContent = `${pct}%`;
  $('imgControlBar')?.querySelectorAll('[data-img-size]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.imgSize) - pct) <= 2);
  });
  positionImageControlBar();
  if (dirty) markDirty();
}

function positionImageControlBar() {
  const bar = $('imgControlBar');
  if (!bar || !selectedImgBlock || !editorCanvas.contains(selectedImgBlock)) {
    if (bar) bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const rect = selectedImgBlock.getBoundingClientRect();
  const bw = bar.offsetWidth || 360;
  const bh = bar.offsetHeight || 38;
  const left = Math.max(10, Math.min(window.innerWidth - bw - 10, rect.left + rect.width / 2 - bw / 2));
  let top = rect.top - bh - 10;
  if (top < 64) top = Math.min(window.innerHeight - bh - 12, rect.bottom + 10);
  bar.style.left = `${left}px`;
  bar.style.top = `${top}px`;
}

function clearImageSelection() {
  if (selectedImgBlock) {
    selectedImgBlock.classList.remove('is-img-selected');
    selectedImgBlock.querySelectorAll(':scope > .wx-img-resize-handle, :scope > .wx-img-size-badge').forEach((el) => el.remove());
  }
  selectedImgBlock = null;
  selectedSingleFig = null;
  const bar = $('imgControlBar');
  if (bar) bar.hidden = true;
}

function attachResizeHandle(block) {
  if (!block || block.querySelector(':scope > .wx-img-resize-handle')) return;
  const handle = document.createElement('div');
  handle.className = 'wx-img-resize-handle';
  handle.setAttribute('contenteditable', 'false');
  handle.title = '左右拖动调整照片大小';
  block.appendChild(handle);

  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handle.setPointerCapture?.(e.pointerId);
    const canvasWidth = editorCanvas.clientWidth || 700;
    const startX = e.clientX;
    const startRect = block.getBoundingClientRect();
    const startWidthPx = startRect.width;

    let badge = block.querySelector(':scope > .wx-img-size-badge');
    if (!badge) {
      badge = document.createElement('div');
      badge.className = 'wx-img-size-badge';
      block.appendChild(badge);
    }
    badge.textContent = `${getBlockWidthPct(block)}%`;

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      // 照片居中排布，拖动右边柄时宽度按 2 倍灵敏度变化，边缘自然跟手
      const nextPx = startWidthPx + dx * 2;
      const pct = Math.min(100, Math.max(20, Math.round((nextPx / canvasWidth) * 100)));
      applyBlockWidthPct(block, pct, { dirty: false });
      badge.textContent = `${pct}%`;
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      badge?.remove();
      markDirty();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

function selectImageBlock(block, fig = null) {
  if (!block || !editorCanvas.contains(block)) {
    clearImageSelection();
    return;
  }
  if (selectedImgBlock && selectedImgBlock !== block) {
    clearImageSelection();
  }
  selectedImgBlock = block;
  selectedSingleFig = fig || (block.matches('figure.wx-figure') ? block : block.querySelector('figure.wx-figure'));
  block.classList.add('is-img-selected');
  attachResizeHandle(block);

  const isRow = block.classList.contains('wx-img-row');
  const figsInRow = isRow ? block.querySelectorAll(':scope > figure.wx-figure').length : 0;
  const hasSlot = isRow && Boolean(block.querySelector(':scope > .wx-img-slot'));

  $('imgAddPairBtn').hidden = isRow;
  const adj = !isRow ? findAdjacentStandaloneFigure(block) : null;
  $('imgMergeAdjBtn').hidden = isRow || !adj;
  $('imgSwapPairBtn').hidden = !(isRow && figsInRow >= 2);
  $('imgEqualHeightBtn').hidden = !(isRow && figsInRow >= 2);
  $('imgEqualHeightBtn').classList.toggle('active', isRow && block.classList.contains('wx-img-row-equal'));
  $('imgUnpairBtn').hidden = !(isRow && (figsInRow >= 2 || hasSlot));

  const pct = getBlockWidthPct(block);
  $('imgWidthSlider').value = String(pct);
  $('imgWidthPct').textContent = `${pct}%`;
  $('imgControlBar').querySelectorAll('[data-img-size]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.imgSize) - pct) <= 2);
  });

  selectionBubble.hidden = true;
  positionImageControlBar();
}

function unwrapRowToSingle(row) {
  if (!row || !row.parentNode) return null;
  row.querySelectorAll(':scope > .wx-img-slot, :scope > .wx-img-resize-handle, :scope > .wx-img-size-badge').forEach((el) => el.remove());
  const figs = Array.from(row.querySelectorAll(':scope > figure.wx-figure'));
  const parent = row.parentNode;
  if (!figs.length) {
    row.remove();
    return null;
  }
  figs.forEach((fig) => {
    fig.removeAttribute('style');
    fig.removeAttribute('data-width');
    parent.insertBefore(fig, row);
  });
  row.remove();
  return figs[0];
}

function fillPairSlotWithFile(slot, file) {
  if (!slot || !file || !file.type.startsWith('image/')) return;
  const row = slot.closest('.wx-img-row');
  const { fig } = createInstantFigureAndUpload(file);
  slot.replaceWith(fig);
  activePairSlot = null;
  if (row) {
    row.setAttribute('data-width', '100');
    row.style.width = '100%';
    selectImageBlock(row, fig);
  }
  markDirty();
}

function createPairSlotElement() {
  const slot = document.createElement('div');
  slot.className = 'wx-img-slot';
  slot.setAttribute('contenteditable', 'false');
  slot.setAttribute('tabindex', '0');
  slot.innerHTML = `
    <div class="wx-img-slot-title">+ 放入第 2 张照片</div>
    <div class="wx-img-slot-hint">点击选图 / 拖入图片 / 直接 ⌘V 粘贴</div>
    <button type="button" class="wx-img-slot-cancel">取消并排</button>
  `;
  slot.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('.wx-img-slot-cancel')) {
      const row = slot.closest('.wx-img-row');
      clearImageSelection();
      const first = unwrapRowToSingle(row);
      if (first) selectImageBlock(first, first);
      markDirty();
      return;
    }
    activePairSlot = slot;
    $('pairImageInput').click();
  });
  slot.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      e.stopPropagation();
      fillPairSlotWithFile(slot, imgItem.getAsFile());
    }
  });
  slot.addEventListener('dragover', (e) => {
    e.preventDefault();
    slot.classList.add('drag-over');
  });
  slot.addEventListener('dragleave', () => slot.classList.remove('drag-over'));
  slot.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    slot.classList.remove('drag-over');
    const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith('image/'));
    if (file) fillPairSlotWithFile(slot, file);
  });
  return slot;
}

function convertFigureToPairWithSlot(fig) {
  if (!fig || fig.closest('.wx-img-row')) return;
  clearImageSelection();
  const row = document.createElement('div');
  row.className = 'wx-img-row';
  row.setAttribute('contenteditable', 'false');
  row.setAttribute('data-width', '100');
  row.style.width = '100%';
  fig.removeAttribute('style');
  fig.removeAttribute('data-width');
  fig.parentNode.insertBefore(row, fig);
  row.appendChild(fig);
  const slot = createPairSlotElement();
  row.appendChild(slot);
  activePairSlot = slot;
  selectImageBlock(row, fig);
  slot.focus();
  showToast('可直接 ⌘V 粘贴第 2 张图，或点击右侧虚线框选图', 'info', 2800);
}

function mergeWithAdjacentFigure(fig) {
  const adj = findAdjacentStandaloneFigure(fig);
  if (!adj) return;
  clearImageSelection();
  adj.spacers.forEach((s) => s.remove());
  const firstFig = adj.dir === 'prev' ? adj.target : fig;
  const secondFig = adj.dir === 'prev' ? fig : adj.target;
  const row = document.createElement('div');
  row.className = 'wx-img-row';
  row.setAttribute('contenteditable', 'false');
  row.setAttribute('data-width', '100');
  row.style.width = '100%';
  firstFig.removeAttribute('style');
  firstFig.removeAttribute('data-width');
  secondFig.removeAttribute('style');
  secondFig.removeAttribute('data-width');
  firstFig.parentNode.insertBefore(row, firstFig);
  row.appendChild(firstFig);
  row.appendChild(secondFig);
  selectImageBlock(row, firstFig);
  markDirty();
  showToast('两张照片已并排合为一行', 'success', 1800);
}

/**
 * 将外部 HTML <table> 或 Markdown 管道表格清洗为三棱镜默认米纸棕墨风格表格（剥离全部外部颜色/字体/边框）
 */
function buildCleanTableHtml(tableEl) {
  const cleanCellText = (cell) => {
    const tmp = cell.cloneNode(true);
    tmp.querySelectorAll('script, style').forEach((n) => n.remove());
    tmp.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    tmp.querySelectorAll('p, div, li').forEach((el) => el.appendChild(document.createTextNode('\n')));
    const lines = (tmp.textContent || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u00A0/g, ' ')
      .split('\n')
      .map((s) => s.replace(/^[\t\u3000 ]+/, '').replace(/[ \t]+$/, ''))
      .filter(Boolean);
    return lines.map((l) => escapeHtml(l)).join('<br>');
  };

  const rows = Array.from(tableEl.querySelectorAll('tr')).filter((tr) => tr.closest('table') === tableEl);
  if (!rows.length) return '';

  const hasExplicitHeader = Boolean(tableEl.querySelector('thead tr, th'));
  let theadRows = [];
  let tbodyRows = [];

  rows.forEach((tr, idx) => {
    const isHeaderRow = Boolean(tr.closest('thead')) || Array.from(tr.children).every((c) => c.tagName === 'TH');
    if (isHeaderRow || (!hasExplicitHeader && idx === 0 && rows.length > 1)) {
      theadRows.push(tr);
    } else {
      tbodyRows.push(tr);
    }
  });

  const renderRow = (tr, forceTag = null) => {
    const cells = Array.from(tr.children).filter((c) => c.tagName === 'TH' || c.tagName === 'TD');
    if (!cells.length) return '';
    const inner = cells
      .map((cell) => {
        const tag = forceTag || (cell.tagName === 'TH' ? 'th' : 'td');
        const attrs = [];
        const cs = Number(cell.getAttribute('colspan'));
        const rs = Number(cell.getAttribute('rowspan'));
        if (cs > 1) attrs.push(` colspan="${cs}"`);
        if (rs > 1) attrs.push(` rowspan="${rs}"`);
        return `<${tag}${attrs.join('')}>${cleanCellText(cell)}</${tag}>`;
      })
      .join('');
    return `<tr>${inner}</tr>`;
  };

  const theadHtml = theadRows.length
    ? `<thead>${theadRows.map((tr) => renderRow(tr, 'th')).filter(Boolean).join('')}</thead>`
    : '';
  const tbodyHtml = tbodyRows.length
    ? `<tbody>${tbodyRows.map((tr) => renderRow(tr, 'td')).filter(Boolean).join('')}</tbody>`
    : '';

  if (!theadHtml && !tbodyHtml) return '';
  return `<div class="wx-table-wrap"><table class="wx-table">${theadHtml}${tbodyHtml}</table></div>`;
}

function parseMarkdownPipeTable(lines) {
  const splitRow = (line) => {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map((c) => c.trim());
  };
  const isSepLine = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);

  const out = [];
  let i = 0;
  let foundTable = false;

  while (i < lines.length) {
    if (
      i + 1 < lines.length &&
      lines[i].includes('|') &&
      isSepLine(lines[i + 1])
    ) {
      foundTable = true;
      const headers = splitRow(lines[i]);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && !isSepLine(lines[i])) {
        bodyRows.push(splitRow(lines[i]));
        i += 1;
      }
      const colCount = Math.max(headers.length, ...bodyRows.map((r) => r.length));
      const pad = (arr) => Array.from({ length: colCount }, (_, k) => arr[k] || '');
      const thead = `<thead><tr>${pad(headers).map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
      const tbody = bodyRows.length
        ? `<tbody>${bodyRows.map((r) => `<tr>${pad(r).map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>`
        : '';
      out.push(`<div class="wx-table-wrap"><table class="wx-table">${thead}${tbody}</table></div>`);
    } else {
      out.push(`<p>${escapeHtml(lines[i])}</p>`);
      i += 1;
    }
  }
  return foundTable ? out.join('') : null;
}

/**
 * 复制进来的外部内容自动彻底清除格式，回归三棱镜纯默认正文段落：
 * - 去掉外部字体、字号、加粗、标题、颜色、底色、列表、引用与任何前导缩进；
 * - 外部复制的表格（Excel/飞书/Notion/Word/网页/ChatGPT Markdown 表格）自动清洗并保留为三棱镜米纸棕墨表格；
 * - 换行统一转为标准单段 <p>，避免行距忽近忽远；
 * - 仅保留从三棱镜软件自身内部复制的专属卡片与双图并排结构。
 */
function normalizePastedContent(html, plainText) {
  const cleanLine = (s) =>
    String(s || '')
      .replace(/\u00A0/g, ' ')
      .replace(/^[\t\u3000 ]+/, '')
      .replace(/[ \t]+$/, '');

  // 1. 若粘贴的 HTML 包含三棱镜内部结构（照片、卡片、表格）或外部 <table> / <img>，
  //    按原始文档顺序完整保留图文混排，绝不丢弃图片前后的任何文字段落！
  const INTERNAL_SELECTOR = '.wx-formula-card, .wx-poem-block, .wx-protocol-card, .wx-callout, .wx-section-badge, .wx-img-row, figure.wx-figure, .wx-table-wrap';
  const hasInternalBlock = Boolean(html && /wx-(?:formula-card|poem-block|protocol-card|callout|section-badge|figure|img-row|table-wrap|table)/.test(html));
  const hasRichStructure = Boolean(html && (hasInternalBlock || /<(?:table|img)[\s>]/i.test(html)));

  if (hasRichStructure) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, meta, link').forEach((n) => n.remove());

    const chunks = [];
    let hasTable = false;
    let hasBlocks = false;

    const flushTextBlock = (raw) => {
      const lines = String(raw || '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map(cleanLine)
        .filter(Boolean);
      lines.forEach((l) => chunks.push(`<p>${escapeHtml(l)}</p>`));
    };

    const isSafeImgSrc = (src) =>
      /^(?:https?:\/\/|\/api\/media|\/icons\/|data:image\/|blob:)/i.test(String(src || '').trim());

    const buildExternalImgHtml = (imgEl) => {
      const rawSrc = (imgEl.getAttribute('src') || imgEl.getAttribute('data-src') || '').trim();
      if (!isSafeImgSrc(rawSrc)) return '';
      const alt = imgEl.getAttribute('alt') || '';
      return `<figure class="wx-figure" data-width="100"><img src="${escapeHtml(rawSrc)}" alt="${escapeHtml(alt)}" /></figure>`;
    };

    const walkMixed = (parent) => {
      let textBuf = '';
      const flushBuf = () => {
        if (textBuf.trim()) flushTextBlock(textBuf);
        textBuf = '';
      };

      Array.from(parent.childNodes).forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) {
          textBuf += node.textContent;
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        const tag = node.tagName.toLowerCase();

        // 保留三棱镜内部完整卡片、照片或表格块
        if (node.matches && node.matches(INTERNAL_SELECTOR)) {
          flushBuf();
          const cleanedBlock = sanitizeArticleHtml(node.outerHTML);
          if (cleanedBlock) {
            chunks.push(cleanedBlock);
            hasBlocks = true;
            if (node.matches('.wx-table-wrap') || node.querySelector('table')) hasTable = true;
          }
          return;
        }

        // 外部 <table> 转为干净的三棱镜表格
        if (tag === 'table') {
          flushBuf();
          const tHtml = buildCleanTableHtml(node);
          if (tHtml) {
            chunks.push(tHtml);
            hasTable = true;
            hasBlocks = true;
          }
          return;
        }

        // 外部 <img> 转为标准三棱镜 figure
        if (tag === 'img') {
          flushBuf();
          const imgHtml = buildExternalImgHtml(node);
          if (imgHtml) {
            chunks.push(imgHtml);
            hasBlocks = true;
          }
          return;
        }

        // 若容器内包含内部块、表格或图片，递归拆解以保持“图+文”精确交错顺序
        if (node.querySelector && node.querySelector(`${INTERNAL_SELECTOR}, table, img`)) {
          flushBuf();
          walkMixed(node);
          return;
        }

        if (tag === 'br') {
          textBuf += '\n';
          return;
        }

        const clone = node.cloneNode(true);
        clone.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
        clone.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote').forEach((b) => {
          b.appendChild(document.createTextNode('\n'));
        });
        textBuf += `\n${clone.textContent || ''}\n`;
      });

      flushBuf();
    };

    walkMixed(doc.body);

    if (chunks.length) {
      return {
        html: hasBlocks ? `${chunks.join('')}<p><br></p>` : chunks.join(''),
        inline: false,
        hasTable,
        hasBlocks,
      };
    }
  }

  let rawText = String(plainText || '').replace(/\r\n?/g, '\n');
  if (!rawText.trim() && html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style').forEach((n) => n.remove());
    doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    doc.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, tr').forEach((el) => {
      el.appendChild(document.createTextNode('\n'));
    });
    rawText = (doc.body.textContent || '').replace(/\r\n?/g, '\n');
  }

  if (!rawText.trim()) return { html: '', text: '', inline: true };

  // 3. 若纯文本是 Markdown 管道表格（如从 ChatGPT / Obsidian 复制的纯文本表格），自动转为干净表格！
  const mdLines = rawText.split('\n').map(cleanLine).filter(Boolean);
  if (mdLines.length >= 2) {
    const mdTableHtml = parseMarkdownPipeTable(mdLines);
    if (mdTableHtml) {
      return { html: `${mdTableHtml}<p><br></p>`, inline: false, hasTable: true };
    }
  }

  // 4. 若纯文本是 TSV 制表符表格（如从 Excel / Numbers / 飞书多维表格纯文本复制的多行多列 Tab 分隔数据）
  const rawNonEmptyLines = rawText.split('\n').filter((l) => l.trim());
  if (rawNonEmptyLines.length >= 2 && rawNonEmptyLines.every((l) => l.includes('\t'))) {
    const rows = rawNonEmptyLines.map((l) => l.split('\t').map(cleanLine));
    const colCount = Math.max(...rows.map((r) => r.length));
    if (colCount >= 2) {
      const pad = (arr) => Array.from({ length: colCount }, (_, k) => arr[k] || '');
      const thead = `<thead><tr>${pad(rows[0]).map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows.slice(1).map((r) => `<tr>${pad(r).map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      return {
        html: `<div class="wx-table-wrap"><table class="wx-table">${thead}${tbody}</table></div><p><br></p>`,
        inline: false,
        hasTable: true,
      };
    }
  }

  // 单行片段：直接纯文本行内粘贴，完全继承当前位置默认格式
  if (!rawText.includes('\n')) {
    const single = cleanLine(rawText);
    return { html: escapeHtml(single), text: single, inline: true };
  }

  // 多行内容：逐行清洗掉缩进与多余空行，统一生成间距一致的标准 <p> 段落
  const lines = mdLines;

  if (lines.length <= 1) {
    const single = lines[0] || cleanLine(rawText);
    return { html: escapeHtml(single), text: single, inline: true };
  }

  return {
    html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(''),
    text: lines.join('\n'),
    inline: false,
  };
}

/**
 * 一键排版美化：中英文/数字间自动加空格、清理多余空行与杂乱粘贴样式
 */
function runAutoFormat() {
  // 自动修复旧文章里被错误嵌在 <ul>/<ol> 直接子级的 <p>（无圆点却整块右缩进）
  Array.from(editorCanvas.querySelectorAll('ul > p, ol > p')).forEach((p) => {
    if (!p.closest('.wx-protocol-card, .wx-callout')) {
      splitAndLiftOutOfParent(p);
    }
  });
  normalizeBareDivsToParagraphs(editorCanvas);
  // 把旧文章中混入的段内 <br> 软换行拆成标准独立 <p>，彻底消除段距忽近忽远
  Array.from(editorCanvas.querySelectorAll(':scope > p')).forEach((p) => {
    if (!p.querySelector('br') || p.querySelector('img')) return;
    if (!p.textContent.trim()) return;
    const parts = p.innerHTML.split(/<br\s*\/?>/i).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1) {
      parts.forEach((htmlPart) => {
        const np = document.createElement('p');
        np.innerHTML = htmlPart;
        p.parentNode.insertBefore(np, p);
      });
      p.remove();
    }
  });
  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      let t = node.textContent;
      // 中英文 / 中文与数字之间添加空格
      t = t.replace(/([\u4e00-\u9fa5])([A-Za-z0-9])/g, '$1 $2');
      t = t.replace(/([A-Za-z0-9])([\u4e00-\u9fa5])/g, '$1 $2');
      node.textContent = t;
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'pre' || tag === 'code') return;
      // 清除粘贴带入的杂乱样式，但保留用户主动设置的字号（data-font-size）与高亮（mark / data-highlight）
      if (node.hasAttribute('style')) {
        node.style.fontFamily = '';
        node.style.lineHeight = '';
        node.style.letterSpacing = '';
        node.style.margin = '';
        node.style.padding = '';
        if (!node.hasAttribute('data-font-size')) {
          node.style.fontSize = '';
        }
        if (tag !== 'mark' && !node.hasAttribute('data-highlight')) {
          node.style.backgroundColor = '';
          node.style.background = '';
        }
        if (!node.getAttribute('style')?.trim()) node.removeAttribute('style');
      }
      Array.from(node.childNodes).forEach(walk);
      // 剥离已经没有任何属性的多余 <span> 外壳，彻底回归默认排版
      if (tag === 'span' && node.attributes.length === 0) {
        const parent = node.parentNode;
        if (parent) {
          while (node.firstChild) parent.insertBefore(node.firstChild, node);
          node.remove();
        }
      }
    }
  };
  walk(editorCanvas);

  // 移除连续多余空段落
  let emptyStreak = 0;
  Array.from(editorCanvas.children).forEach((el) => {
    const isEmptyP = el.tagName === 'P' && !el.textContent.trim() && !el.querySelector('img');
    if (isEmptyP) {
      emptyStreak += 1;
      if (emptyStreak > 1) el.remove();
    } else {
      emptyStreak = 0;
    }
  });

  markDirty();
  showToast('已完成一键排版美化（中英文间距 & 段落整理）', 'success');
}

// ===== Slash 命令菜单（/ 呼出） =====
function openSlashMenu() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  slashTriggerNode = range.startContainer;
  slashActiveIndex = 0;

  $('slashMenuItems').innerHTML = SLASH_COMMANDS.map(
    (cmd, idx) => `
    <button type="button" class="slash-item ${idx === 0 ? 'active' : ''}" data-slash-id="${cmd.id}" data-slash-idx="${idx}">
      <span class="slash-icon">${cmd.icon}</span>
      <div>
        <div class="slash-label">${cmd.label}</div>
        <div class="slash-desc">${cmd.desc}</div>
      </div>
    </button>
  `
  ).join('');

  $('slashMenuItems').querySelectorAll('.slash-item').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      triggerSlashCommand(btn.dataset.slashId);
    });
  });

  const left = Math.min(window.innerWidth - 266, Math.max(14, rect.left));
  const top = Math.min(window.innerHeight - 330, rect.bottom + 8);
  slashMenu.style.left = `${left}px`;
  slashMenu.style.top = `${top}px`;
  slashMenu.hidden = false;
}

function closeSlashMenu() {
  slashMenu.hidden = true;
  slashTriggerNode = null;
}

function triggerSlashCommand(cmdId) {
  // 删除刚刚输入的 "/"
  const sel = window.getSelection();
  if (sel && sel.rangeCount) {
    const range = sel.getRangeAt(0);
    if (range.startContainer.nodeType === Node.TEXT_NODE && range.startOffset > 0) {
      const txt = range.startContainer.textContent;
      if (txt[range.startOffset - 1] === '/') {
        const delRange = document.createRange();
        delRange.setStart(range.startContainer, range.startOffset - 1);
        delRange.setEnd(range.startContainer, range.startOffset);
        delRange.deleteContents();
      }
    }
  }
  closeSlashMenu();
  saveSelection();
  execEditorAction(cmdId);
}

// ===== Markdown 快捷输入触发（空格后自动转换） =====
function tryMarkdownShortcut() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
  const range = sel.getRangeAt(0);
  if (range.startContainer.nodeType !== Node.TEXT_NODE) return false;
  const textBefore = range.startContainer.textContent.slice(0, range.startOffset);
  const rules = [
    { re: /^#\s$/, cmd: 'h1' },
    { re: /^##\s$/, cmd: 'h2' },
    { re: /^###\s$/, cmd: 'h3' },
    { re: /^>\s$/, cmd: 'blockquote' },
    { re: /^[-*]\s$/, cmd: 'ul' },
    { re: /^1\.\s$/, cmd: 'ol' },
    { re: /^---\s$/, cmd: 'hr' },
  ];
  for (const r of rules) {
    if (r.re.test(textBefore)) {
      const del = document.createRange();
      del.setStart(range.startContainer, 0);
      del.setEnd(range.startContainer, range.startOffset);
      del.deleteContents();
      saveSelection();
      execEditorAction(r.cmd);
      return true;
    }
  }
  return false;
}

// ===== 选中文字悬浮气泡栏 =====
function updateSelectionBubble() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !editorCanvas.contains(sel.anchorNode)) {
    selectionBubble.hidden = true;
    const bm = $('bubbleHeadingMenu');
    if (bm) bm.hidden = true;
    return;
  }
  const text = sel.toString().trim();
  if (!text) {
    selectionBubble.hidden = true;
    const bm = $('bubbleHeadingMenu');
    if (bm) bm.hidden = true;
    return;
  }
  saveSelection();
  syncToolbarFromSelection();
  const rect = sel.getRangeAt(0).getBoundingClientRect();
  selectionBubble.hidden = false;
  const bw = selectionBubble.offsetWidth || 230;
  selectionBubble.style.left = `${Math.max(12, Math.min(window.innerWidth - bw - 12, rect.left + rect.width / 2 - bw / 2))}px`;
  selectionBubble.style.top = `${Math.max(10, rect.top - 44)}px`;
}

// ===== 手机预览器 =====
function openPhonePreview() {
  clearImageSelection();
  const art = collectArticlePayload();
  $('phoneTopSiteName').textContent = siteSettings.siteName;
  $('phoneTitle').textContent = art.title || '未命名文章';
  $('phoneMeta').innerHTML = `
    ${art.isOriginal ? '<span class="pill-original">原创</span>' : ''}
    <span>${escapeHtml(art.author || siteSettings.authorName)}</span>
    <span style="color:#7d5233;font-weight:500;">${escapeHtml(siteSettings.siteName)}</span>
    <span>${formatDate(art.publishedAt || new Date().toISOString())}</span>
  `;
  const phoneBody = $('phoneBody');
  phoneBody.setAttribute('data-theme', art.theme || 'warm-paper');
  phoneBody.innerHTML = art.contentHtml || '<p>暂无正文内容。</p>';
  $('phonePreviewModal').hidden = false;
}

// ===== 专栏设置弹窗 =====
function openSettingsModal() {
  $('setSiteName').value = siteSettings.siteName || '';
  $('setAuthorName').value = siteSettings.authorName || '';
  $('setBio').value = siteSettings.bio || '';
  $('setAvatarText').value = siteSettings.avatarText || '△';
  $('setAvatarColor').value = siteSettings.avatarColor || '#7d5233';
  $('setFooterNote').value = siteSettings.footerNote || '';
  tempAvatarUrl = siteSettings.avatarUrl || '';

  const info = getServerInfo();
  const modeMap = {
    cloud: `当前运行模式：云端已同步（${info.storageLabel || '云端存储'}，文章与图片直连国内国外）`,
    'local-file': '当前运行模式：本地开发服务器（数据保存在 .local-data/store.json）',
    'browser-local': '当前运行模式：浏览器本地存储（在 Vercel 环境变量配置阿里云 OSS 或腾讯云 COS 后自动升级为云端专栏）',
  };
  $('storageStatusHint').textContent = modeMap[info.storageMode] || '';
  $('settingsModal').hidden = false;
}

function openLoginModal() {
  $('loginErrorMsg').textContent = '';
  $('loginPasswordInput').value = '';
  $('loginModal').hidden = false;
  setTimeout(() => $('loginPasswordInput').focus(), 60);
}

// ===== 绑定所有事件 =====
function bindEvents() {
  // 侧边栏折叠与状态记忆（支持 ⌘\ / Ctrl+\ 与手机端点击遮罩关闭）
  const setSidebarCollapsed = (collapsed) => {
    $('studioSidebar').classList.toggle('collapsed', collapsed);
    const backdrop = $('sidebarBackdrop');
    if (backdrop) backdrop.hidden = collapsed || window.innerWidth > 960;
    const lbl = $('toggleSidebarLabel');
    if (lbl) lbl.textContent = collapsed ? '展开列表' : '隐藏左侧';
    try {
      localStorage.setItem('inkpress_sidebar_collapsed', collapsed ? '1' : '0');
    } catch {}
  };

  $('sidebarBackdrop')?.addEventListener('click', () => setSidebarCollapsed(true));

  $('toggleSidebarBtn').addEventListener('click', () => {
    const next = !$('studioSidebar').classList.contains('collapsed');
    setSidebarCollapsed(next);
  });

  // 顶部手动刷新同步按钮：先安全落盘当前未保存修改，再从云端拉取其他设备最新文章与草稿
  const studioRefreshBtn = $('studioRefreshBtn');
  studioRefreshBtn?.addEventListener('click', async () => {
    if (studioRefreshBtn.classList.contains('is-spinning')) return;
    studioRefreshBtn.classList.add('is-spinning');
    studioRefreshBtn.disabled = true;
    try {
      if (isDirty && hasAnyEditorContent()) {
        await persistCurrentArticle({ silent: true });
      }
      await refreshStudioFromCloud({ manual: true });
    } catch (err) {
      if (err?.status === 401) {
        openLoginModal();
      } else {
        showToast(err?.message || '刷新同步失败，请检查网络后重试', 'error');
      }
    } finally {
      studioRefreshBtn.classList.remove('is-spinning');
      studioRefreshBtn.disabled = false;
    }
  });

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
      e.preventDefault();
      const next = !$('studioSidebar').classList.contains('collapsed');
      setSidebarCollapsed(next);
    }
  });

  // 撤销 / 重做
  $('undoBtn').addEventListener('click', () => {
    editorCanvas.focus();
    document.execCommand('undo');
  });
  $('redoBtn').addEventListener('click', () => {
    editorCanvas.focus();
    document.execCommand('redo');
  });

  // 保存 / 归档 / 发布
  const toggleArchiveCurrent = () => {
    if (!currentArticle) return;
    if (!hasAnyEditorContent()) {
      showToast('空白文章无需归档，请先输入内容', 'info', 1800);
      return;
    }
    const nextStatus = currentArticle.status === 'archived' ? 'draft' : 'archived';
    persistCurrentArticle({ status: nextStatus, silent: false });
  };
  $('archiveArticleBtn')?.addEventListener('click', toggleArchiveCurrent);
  $('menuArchiveBtn')?.addEventListener('click', () => {
    $('moreActionsMenu').hidden = true;
    toggleArchiveCurrent();
  });
  $('saveDraftBtn').addEventListener('click', () => persistCurrentArticle({ status: 'draft' }));
  $('publishBtn').addEventListener('click', () => persistCurrentArticle({ status: 'published' }));

  // 离开页面、切应用或关闭窗口时，立即 0ms 锁入本机永久保险箱并尝试推送云端
  const flushOnLeave = () => {
    if (currentArticle && hasAnyEditorContent() && (isDirty || currentArticle._pendingSync)) {
      saveArticleKeepalive(collectArticlePayload());
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnLeave();
  });
  window.addEventListener('pagehide', flushOnLeave);
  window.addEventListener('beforeunload', flushOnLeave);

  // 快捷键 Cmd/Ctrl + S 保存
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      persistCurrentArticle({ silent: false });
    }
    if (e.altKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      toggleQuickNoteWindow();
    }
  });

  // ===== 写文章时的快捷碎念悬浮小窗 =====
  const QUICK_NOTE_DRAFT_KEY = 'prism_quick_note_draft_v1';
  const quickNoteWindow = $('quickNoteWindow');
  const quickNoteToggleBtn = $('quickNoteToggleBtn');
  const quickNoteContent = $('quickNoteContent');
  const quickNoteTag = $('quickNoteTag');
  const quickNoteCount = $('quickNoteCount');
  const quickNoteSubmitBtn = $('quickNoteSubmitBtn');
  const quickNoteQuoteBtn = $('quickNoteQuoteBtn');
  let quickNoteSubmitting = false;
  let quickNotesCache = [];

  const saveQuickNoteDraft = () => {
    try {
      const c = quickNoteContent.value;
      const t = quickNoteTag.value;
      if (c.trim()) {
        localStorage.setItem(QUICK_NOTE_DRAFT_KEY, JSON.stringify({ content: c, tag: t, at: Date.now() }));
      } else {
        localStorage.removeItem(QUICK_NOTE_DRAFT_KEY);
      }
    } catch {}
  };

  const restoreQuickNoteDraft = () => {
    try {
      const raw = localStorage.getItem(QUICK_NOTE_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d?.content && !quickNoteContent.value) {
        quickNoteContent.value = d.content;
        if (d.tag) quickNoteTag.value = d.tag;
        quickNoteCount.textContent = `${quickNoteContent.value.length}/1000`;
      }
    } catch {}
  };

  const renderQuickNoteExtras = (notesList = []) => {
    quickNotesCache = Array.isArray(notesList) ? notesList : [];
    const existingTags = [...new Set(quickNotesCache.map((n) => n.tag).filter(Boolean))];
    const chips = [...new Set([...existingTags, '闪念', '观察', '阅读'])].slice(0, 5);
    const tagsRow = $('quickNoteTagsRow');
    tagsRow.innerHTML = chips
      .map((t) => `<button type="button" class="quick-note-tag-chip" data-qn-tag="${escapeHtml(t)}"># ${escapeHtml(t)}</button>`)
      .join('');
    tagsRow.querySelectorAll('.quick-note-tag-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        quickNoteTag.value = btn.dataset.qnTag;
        saveQuickNoteDraft();
        quickNoteContent.focus();
      });
    });

    const recentWrap = $('quickNoteRecent');
    const recentList = $('quickNoteRecentList');
    const top2 = quickNotesCache.slice(0, 2);
    if (!top2.length) {
      recentWrap.hidden = true;
      return;
    }
    recentWrap.hidden = false;
    recentList.innerHTML = top2
      .map(
        (n) => `
        <div class="quick-note-recent-item">
          <div class="quick-note-recent-meta">
            ${n.tag ? `<span style="color:var(--brand);font-weight:500;"># ${escapeHtml(n.tag)}</span>` : ''}
            <span>${formatRelativeDate(n.createdAt)}</span>
            ${n._pendingSync ? '<span style="color:var(--warning);">· 待同步</span>' : ''}
          </div>
          <div class="quick-note-recent-text">${escapeHtml(n.content)}</div>
        </div>
      `
      )
      .join('');
  };

  const refreshQuickNotes = async () => {
    const cached = getCachedNotes();
    if (cached && cached.length) renderQuickNoteExtras(cached);
    try {
      const fresh = await fetchNotes();
      renderQuickNoteExtras(fresh);
    } catch {}
  };

  const openQuickNoteWindow = () => {
    closeAllToolPopovers();
    restoreQuickNoteDraft();
    // 若编辑器里当前选中了文字，提供一键“引用选中”按钮
    const sel = window.getSelection();
    const selectedText =
      sel && !sel.isCollapsed && editorCanvas.contains(sel.anchorNode) ? sel.toString().trim() : '';
    quickNoteQuoteBtn.hidden = !selectedText;
    quickNoteQuoteBtn.dataset.quoteText = selectedText.slice(0, 400);

    quickNoteWindow.hidden = false;
    quickNoteToggleBtn.classList.add('active');
    refreshQuickNotes();
    setTimeout(() => quickNoteContent.focus(), 40);
  };

  const closeQuickNoteWindow = () => {
    quickNoteWindow.hidden = true;
    quickNoteToggleBtn.classList.remove('active');
  };

  const toggleQuickNoteWindow = () => {
    if (quickNoteWindow.hidden) openQuickNoteWindow();
    else closeQuickNoteWindow();
  };

  quickNoteToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleQuickNoteWindow();
  });
  $('closeQuickNoteBtn')?.addEventListener('click', closeQuickNoteWindow);

  quickNoteQuoteBtn?.addEventListener('click', () => {
    const q = quickNoteQuoteBtn.dataset.quoteText || '';
    if (!q) return;
    const prefix = quickNoteContent.value.trim() ? `${quickNoteContent.value.trim()}\n\n` : '';
    quickNoteContent.value = `${prefix}「${q}」\n`.slice(0, 1000);
    quickNoteCount.textContent = `${quickNoteContent.value.length}/1000`;
    saveQuickNoteDraft();
    quickNoteContent.focus();
  });

  quickNoteContent?.addEventListener('input', () => {
    quickNoteCount.textContent = `${quickNoteContent.value.length}/1000`;
    saveQuickNoteDraft();
  });
  quickNoteTag?.addEventListener('input', saveQuickNoteDraft);

  const submitQuickNote = async () => {
    if (quickNoteSubmitting) return;
    const content = quickNoteContent.value.trim();
    const tag = quickNoteTag.value.trim();
    if (!content) {
      showToast('先写点碎念内容再发布吧', 'info', 1500);
      quickNoteContent.focus();
      return;
    }
    quickNoteSubmitting = true;
    quickNoteSubmitBtn.disabled = true;
    quickNoteSubmitBtn.textContent = '发布中…';
    try {
      const nextList = await addNote({ content, tag });
      quickNoteContent.value = '';
      quickNoteTag.value = '';
      quickNoteCount.textContent = '0/1000';
      try {
        localStorage.removeItem(QUICK_NOTE_DRAFT_KEY);
      } catch {}
      renderQuickNoteExtras(nextList);
      if (nextList._offlineQueued) {
        showToast('网络波动，碎念已暂存本机，连网后将自动同步', 'info', 3000);
      } else {
        showToast('碎念已发布并同步到首页', 'success', 1800);
      }
      quickNoteContent.focus();
    } catch (err) {
      if (err.status === 401) {
        openLoginModal();
        showToast('请先登录后台后再发布碎念', 'info', 2200);
      } else {
        showToast(err.message || '发布失败，文字已保留', 'error', 2800);
      }
    } finally {
      quickNoteSubmitting = false;
      quickNoteSubmitBtn.disabled = false;
      quickNoteSubmitBtn.textContent = '发布';
    }
  };

  $('quickNoteForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitQuickNote();
  });

  quickNoteContent?.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitQuickNote();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !quickNoteWindow.hidden) {
      closeQuickNoteWindow();
    }
  });

  // 新建图文 & 搜索筛选
  $('newArticleBtn').addEventListener('click', () => {
    flushCurrentArticleDetached();
    createFreshDraft({ focus: true, clearActive: true });
  });

  $('sidebarSearch').addEventListener('input', (e) => {
    sidebarSearch = e.target.value;
    renderSidebarList();
    if (!sidebarSearch.trim()) clearStudioSearchHighlight();
  });

  // 编辑器搜索定位浮动跳转条
  $('studioSearchPrevBtn')?.addEventListener('click', () => {
    if (!studioSearchMarks.length) return;
    studioSearchActiveIdx = focusSearchMark(studioSearchMarks, studioSearchActiveIdx - 1);
    updateStudioSearchJumpBar();
  });
  $('studioSearchNextBtn')?.addEventListener('click', () => {
    if (!studioSearchMarks.length) return;
    studioSearchActiveIdx = focusSearchMark(studioSearchMarks, studioSearchActiveIdx + 1);
    updateStudioSearchJumpBar();
  });
  $('studioSearchClearBtn')?.addEventListener('click', clearStudioSearchHighlight);

  $('sidebarFilters').querySelectorAll('.filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      sidebarFilter = btn.dataset.filter;
      $('sidebarFilters').querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderSidebarList();
    });
  });

  // 标题与元数据监听
  titleInput.addEventListener('input', () => {
    autoGrowTitle();
    updateCoverPreview();
    markDirty();
  });
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      editorCanvas.focus();
    }
  });
  [authorInput, tagsInput, originalCheck, pinnedCheck, commentsCheck].forEach((el) => {
    el.addEventListener('input', () => {
      updateCoverPreview();
      markDirty();
    });
    el.addEventListener('change', () => {
      updateCoverPreview();
      markDirty();
    });
  });

  summaryInput.addEventListener('input', () => {
    $('summaryCounter').textContent = `${summaryInput.value.length}/240`;
    markDirty();
  });

  $('extractSummaryBtn').addEventListener('click', () => {
    const plain = extractParagraphSummary(editorCanvas.innerHTML, 200);
    summaryInput.value = plain;
    $('summaryCounter').textContent = `${summaryInput.value.length}/240`;
    markDirty();
    showToast('已从正文自动提取分段摘要', 'success', 1500);
  });

  // 封面管理（支持上传、拖入、直接 ⌘V 粘贴图片、粘贴网址/路径、以及直接拖动+缩放调整构图）
  const resetCoverPosition = () => {
    if (!currentArticle) return;
    currentArticle.coverPosition = { x: 50, y: 50, scale: 1 };
    applyCoverFramingToPreview();
  };

  const applyCoverFile = (file) => {
    if (!file || !file.type.startsWith('image/') || !currentArticle) return;
    const targetGen = editorSessionGen;
    const targetId = currentArticle.id;
    const blobUrl = URL.createObjectURL(file);

    // 0ms 瞬时上屏封面预览，立刻可以拖动调整构图！
    currentArticle.coverPosition = { x: 50, y: 50, scale: 1 };
    $('coverPreviewImg').src = blobUrl;
    $('coverDropZone')?.classList.add('has-custom-cover');
    const hint = $('coverDragHint');
    if (hint) {
      hint.hidden = false;
      hint.textContent = '同步封面中…';
    }
    const bar = $('coverFramingBar');
    if (bar) bar.hidden = false;
    applyCoverFramingToPreview();

    const task = (async () => {
      try {
        const { blob } = await compressImageToBlob(file, 1400, 0.84);
        const cloudUrl = await uploadImageBlob(blob, file.name || 'cover.jpg');
        if (editorSessionGen === targetGen && currentArticle?.id === targetId) {
          currentArticle.coverUrl = cloudUrl;
          if (hint) hint.textContent = '✥ 拖动调整构图';
          const urlInput = $('coverUrlInput');
          if (urlInput && document.activeElement !== urlInput && !cloudUrl.startsWith('data:')) {
            urlInput.value = cloudUrl;
          }
          // 后台预热后再切换，画面完全不闪烁
          const pre = new Image();
          pre.onload = () => {
            if (editorSessionGen === targetGen && currentArticle?.id === targetId && $('coverPreviewImg').src === blobUrl) {
              $('coverPreviewImg').src = cloudUrl;
            }
            URL.revokeObjectURL(blobUrl);
          };
          pre.src = cloudUrl;
          markDirty();
        } else {
          URL.revokeObjectURL(blobUrl);
        }
      } catch (err) {
        URL.revokeObjectURL(blobUrl);
        if (hint) hint.textContent = '✥ 拖动调整构图';
        showToast(err?.message || '封面上传失败', 'error');
      } finally {
        if (pendingCoverUpload === task) pendingCoverUpload = null;
      }
    })();
    pendingCoverUpload = task;
  };

  const applyCoverUrlOrPath = async (raw) => {
    if (!currentArticle) return;
    const val = String(raw || '').trim().replace(/^["']|["']$/g, '');
    if (!val) return;

    // 1. 网络链接 / 站内路径 / data URL
    if (/^(https?:\/\/|\/icons\/|\/api\/|data:image\/)/i.test(val)) {
      currentArticle.coverUrl = val;
      currentArticle.coverPosition = { x: 50, y: 50, scale: 1 };
      updateCoverPreview();
      markDirty();
      showToast('封面链接已应用，可直接拖动调整构图', 'success', 1800);
      return;
    }

    // 2. 本机文件路径（/Users/... 或 file://...）
    if (/^(file:\/\/|\/Users\/|\/Volumes\/|\/tmp\/|[A-Za-z]:\\)/i.test(val)) {
      try {
        const localDataUrl = await resolveLocalImagePath(val);
        if (localDataUrl) {
          currentArticle.coverUrl = await uploadImage(localDataUrl, 'cover.png');
          currentArticle.coverPosition = { x: 50, y: 50, scale: 1 };
          updateCoverPreview();
          markDirty();
          showToast('已自动载入本地封面图片，可直接拖动调整构图', 'success', 1800);
          return;
        }
      } catch (err) {
        showToast(err.message || '本地路径读取失败', 'error');
        return;
      }
      // 线上浏览器安全机制禁止读取本机磁盘路径：给出最直接的“复制图片 -> ⌘V”引导
      showToast('线上网页无法直接读本地磁盘路径，请在原图右键点「复制图片」，然后在这里直接 ⌘V 粘贴（或拖入图片）！', 'info', 4800);
      return;
    }

    showToast('请输入有效的图片网址，或直接复制图片后在此按 ⌘V 粘贴', 'error', 2600);
  };

  const handleCoverPasteEvent = (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      applyCoverFile(imgItem.getAsFile());
      return;
    }
    const text = (e.clipboardData?.getData('text/plain') || '').trim();
    if (text && e.currentTarget === $('coverDropZone')) {
      e.preventDefault();
      $('coverUrlInput').value = text;
      applyCoverUrlOrPath(text);
    }
  };

  const coverDropZone = $('coverDropZone');
  const coverUrlInput = $('coverUrlInput');

  coverDropZone.addEventListener('paste', handleCoverPasteEvent);
  coverUrlInput.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      applyCoverFile(imgItem.getAsFile());
      return;
    }
    // 粘贴纯文本网址/路径后自动尝试应用
    setTimeout(() => {
      if (coverUrlInput.value.trim()) applyCoverUrlOrPath(coverUrlInput.value);
    }, 30);
  });

  $('applyCoverUrlBtn').addEventListener('click', () => applyCoverUrlOrPath(coverUrlInput.value));
  coverUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyCoverUrlOrPath(coverUrlInput.value);
    }
  });

  coverDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    coverDropZone.classList.add('drag-over');
  });
  coverDropZone.addEventListener('dragleave', () => coverDropZone.classList.remove('drag-over'));
  coverDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    coverDropZone.classList.remove('drag-over');
    const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith('image/'));
    if (file) applyCoverFile(file);
  });

  $('genCoverBtn').addEventListener('click', () => {
    if (!currentArticle) return;
    currentArticle.coverUrl = '';
    currentArticle.coverPosition = { x: 50, y: 50, scale: 1 };
    currentArticle.coverPreset = ((currentArticle.coverPreset || 0) + 1) % COVER_PRESETS.length;
    updateCoverPreview();
    markDirty();
  });
  $('clearCoverBtn').addEventListener('click', () => {
    if (!currentArticle) return;
    currentArticle.coverUrl = '';
    currentArticle.coverPosition = { x: 50, y: 50, scale: 1 };
    coverUrlInput.value = '';
    updateCoverPreview();
    markDirty();
  });

  // 封面直接拖动调整构图 + 缩放滑块（1:1 像素跟随，松手自动保存）
  let coverDragState = null;
  const coverBox = $('coverDropZone');
  const coverImg = $('coverPreviewImg');
  const coverDragHint = $('coverDragHint');
  const coverZoomRange = $('coverZoomRange');

  coverBox?.addEventListener('pointerdown', (e) => {
    if (!currentArticle || (!currentArticle.coverUrl && !pendingCoverUpload)) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = coverBox.getBoundingClientRect();
    const pos = normalizeCoverPosition(currentArticle.coverPosition);
    const natW = coverImg?.naturalWidth || rect.width;
    const natH = coverImg?.naturalHeight || rect.height;
    const coverRatio = Math.max(rect.width / natW, rect.height / natH);
    const overflowX = Math.max(0, natW * coverRatio * pos.scale - rect.width);
    const overflowY = Math.max(0, natH * coverRatio * pos.scale - rect.height);

    coverDragState = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: pos.x,
      startY: pos.y,
      scale: pos.scale,
      overflowX,
      overflowY,
      boxW: rect.width,
      boxH: rect.height,
      moved: false,
    };
    try {
      coverBox.setPointerCapture(e.pointerId);
    } catch {}
    coverBox.classList.add('is-dragging');
    if (coverDragHint) coverDragHint.textContent = '松手即保存构图';
  });

  coverBox?.addEventListener('pointermove', (e) => {
    if (!coverDragState || e.pointerId !== coverDragState.pointerId) return;
    const dx = e.clientX - coverDragState.startClientX;
    const dy = e.clientY - coverDragState.startClientY;
    if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) coverDragState.moved = true;

    let nextX = coverDragState.startX;
    let nextY = coverDragState.startY;
    // 若该方向存在实际裁切余量，采用精确 1:1 像素映射；否则保持居中不漂移
    if (coverDragState.overflowX > 2) {
      nextX = Math.min(100, Math.max(0, coverDragState.startX - (dx / coverDragState.overflowX) * 100));
    }
    if (coverDragState.overflowY > 2) {
      nextY = Math.min(100, Math.max(0, coverDragState.startY - (dy / coverDragState.overflowY) * 100));
    }
    currentArticle.coverPosition = normalizeCoverPosition({
      x: nextX,
      y: nextY,
      scale: coverDragState.scale,
    });
    applyCoverFramingToPreview();
  });

  const endCoverDrag = (e) => {
    if (!coverDragState || (e && e.pointerId !== coverDragState.pointerId)) return;
    const didMove = coverDragState.moved;
    try {
      coverBox.releasePointerCapture(coverDragState.pointerId);
    } catch {}
    coverDragState = null;
    coverBox.classList.remove('is-dragging');
    if (coverDragHint) coverDragHint.textContent = '✥ 拖动调整构图';
    if (didMove) markDirty();
  };

  coverBox?.addEventListener('pointerup', endCoverDrag);
  coverBox?.addEventListener('pointercancel', endCoverDrag);

  coverZoomRange?.addEventListener('input', () => {
    if (!currentArticle || (!currentArticle.coverUrl && !pendingCoverUpload)) return;
    const pos = normalizeCoverPosition(currentArticle.coverPosition);
    currentArticle.coverPosition = normalizeCoverPosition({
      ...pos,
      scale: Number(coverZoomRange.value) || 1,
    });
    applyCoverFramingToPreview();
  });
  coverZoomRange?.addEventListener('change', () => {
    if (!currentArticle?.coverUrl) return;
    markDirty();
  });

  $('resetCoverFramingBtn')?.addEventListener('click', () => {
    if (!currentArticle?.coverUrl) return;
    resetCoverPosition();
    markDirty();
    showToast('已恢复居中默认构图', 'info', 1400);
  });
  $('uploadCoverBtn').addEventListener('click', () => $('coverImageInput').click());
  $('coverImageInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await applyCoverFile(file);
  });

  // 格式化工具栏（打开标题下拉框前先保存选区，防止焦点切走导致无法设置标题）
  const blockSelect = $('blockFormatSelect');
  blockSelect.addEventListener('mousedown', saveSelection);
  blockSelect.addEventListener('focus', saveSelection);
  blockSelect.addEventListener('change', (e) => {
    execEditorAction(e.target.value);
  });

  $('editorToolbar').querySelectorAll('[data-cmd]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      restoreSelection();
      document.execCommand(btn.dataset.cmd);
      saveSelection();
      markDirty();
    });
  });

  $('editorToolbar').querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      saveSelection();
      execEditorAction(btn.dataset.action);
    });
  });

  $('autoFormatBtn').addEventListener('click', runAutoFormat);

  // ===== 字号选择器（预设 + 任意自定义 px） =====
  const fontSizePopover = $('fontSizePopover');
  $('fontSizePresets').innerHTML = FONT_SIZE_PRESETS.map(
    (sz) => `<button type="button" class="fontsize-chip ${sz === 16 ? 'active' : ''}" data-size="${sz}">${sz}</button>`
  ).join('');
  $('fontSizePickerBtn').addEventListener('mousedown', (e) => {
    e.preventDefault();
    saveSelection();
    const willOpen = fontSizePopover.hidden;
    closeAllToolPopovers();
    fontSizePopover.hidden = !willOpen;
  });
  $('fontSizePresets').querySelectorAll('.fontsize-chip').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      applyFontSize(Number(btn.dataset.size));
      fontSizePopover.hidden = true;
    });
  });
  $('applyCustomFontSizeBtn').addEventListener('click', () => {
    applyFontSize($('customFontSizeInput').value);
    fontSizePopover.hidden = true;
  });
  $('customFontSizeInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyFontSize($('customFontSizeInput').value);
      fontSizePopover.hidden = true;
    }
  });
  $('resetFontSizeBtn').addEventListener('mousedown', (e) => {
    e.preventDefault();
    resetFontSize();
    fontSizePopover.hidden = true;
  });

  // ===== 文字颜色选择器（18 色预设 + 取色器 + HEX 自定义） =====
  const colorPopover = $('colorPopover');
  $('colorGrid').innerHTML = TEXT_COLORS.map(
    (c) => `<button type="button" class="color-swatch" style="background:${c};" data-color="${c}" title="${c}"></button>`
  ).join('');
  $('textColorBtn').addEventListener('mousedown', (e) => {
    e.preventDefault();
    saveSelection();
    const willOpen = colorPopover.hidden;
    closeAllToolPopovers();
    colorPopover.hidden = !willOpen;
  });
  $('colorGrid').querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('mousedown', (e) => {
      e.preventDefault();
      applyTextColor(sw.dataset.color);
      colorPopover.hidden = true;
    });
  });
  $('customTextColorInput').addEventListener('input', (e) => {
    const hex = normalizeHex(e.target.value, currentTextColor);
    $('customTextHexInput').value = hex;
    updateTextColorUi(hex);
  });
  $('customTextColorInput').addEventListener('change', (e) => {
    applyTextColor(e.target.value);
  });
  $('applyCustomTextColorBtn').addEventListener('click', () => {
    applyTextColor($('customTextHexInput').value);
    colorPopover.hidden = true;
  });
  $('customTextHexInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyTextColor($('customTextHexInput').value);
      colorPopover.hidden = true;
    }
  });
  $('resetTextColorBtn').addEventListener('mousedown', (e) => {
    e.preventDefault();
    resetTextColor();
    colorPopover.hidden = true;
  });

  // ===== 高亮颜色选择器（12 色护眼预设 + 取色器 + HEX 自定义 + 清除） =====
  const highlightPopover = $('highlightPopover');
  $('highlightGrid').innerHTML = HIGHLIGHT_COLORS.map(
    (c) => `<button type="button" class="color-swatch" style="background:${c};" data-hcolor="${c}" title="${c}"></button>`
  ).join('');
  $('highlightColorBtn').addEventListener('mousedown', (e) => {
    e.preventDefault();
    saveSelection();
    const willOpen = highlightPopover.hidden;
    closeAllToolPopovers();
    highlightPopover.hidden = !willOpen;
  });
  $('highlightGrid').querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('mousedown', (e) => {
      e.preventDefault();
      restoreSelection();
      const targetHex = normalizeHex(sw.dataset.hcolor, currentHighlightColor);
      const hit = getSelectionHighlightElement();
      // 若选中的文字已经是同一种高亮底色，再点一次直接取消高亮恢复无色
      if (hit) {
        const probe = document.createElement('span');
        probe.style.backgroundColor = targetHex;
        if (hit.style?.backgroundColor && hit.style.backgroundColor === probe.style.backgroundColor) {
          clearHighlight();
          highlightPopover.hidden = true;
          return;
        }
      }
      applyHighlightColor(targetHex);
      highlightPopover.hidden = true;
    });
  });
  $('customHighlightColorInput').addEventListener('input', (e) => {
    const hex = normalizeHex(e.target.value, currentHighlightColor);
    $('customHighlightHexInput').value = hex;
    updateHighlightColorUi(hex);
  });
  $('customHighlightColorInput').addEventListener('change', (e) => {
    applyHighlightColor(e.target.value);
  });
  $('applyCustomHighlightBtn').addEventListener('click', () => {
    applyHighlightColor($('customHighlightHexInput').value);
    highlightPopover.hidden = true;
  });
  $('customHighlightHexInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyHighlightColor($('customHighlightHexInput').value);
      highlightPopover.hidden = true;
    }
  });
  $('clearHighlightBtn').addEventListener('mousedown', (e) => {
    e.preventDefault();
    clearHighlight();
    highlightPopover.hidden = true;
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.tb-popover-wrap')) {
      fontSizePopover.hidden = true;
      colorPopover.hidden = true;
      highlightPopover.hidden = true;
    }
    if (!e.target.closest('.dropdown-wrap')) $('moreActionsMenu').hidden = true;
  });

  // 内联图片上传
  $('inlineImageInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) handleInsertImageFile(file);
  });

  // 编辑器内容交互（输入、Slash 菜单、Markdown 快捷键、粘贴图片、拖拽图片；避开中文 IME 组合态）
  editorCanvas.addEventListener('input', (e) => {
    markDirty();
    if (e.isComposing) return;
    saveSelection();
    syncToolbarFromSelection();
    if (e.data === '/') {
      openSlashMenu();
    } else if (e.data === ' ') {
      closeSlashMenu();
      tryMarkdownShortcut();
    } else if (!slashMenu.hidden) {
      closeSlashMenu();
    }
  });

  // 强制浏览器 Enter 换行始终生成标准 <p>（绝不混用无边距 <div>，保持行距处处一致）
  editorCanvas.addEventListener('focus', () => {
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {}
  });

  editorCanvas.addEventListener('keydown', (e) => {
    if (!slashMenu.hidden) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        slashActiveIndex = (slashActiveIndex + 1) % SLASH_COMMANDS.length;
        $('slashMenuItems').querySelectorAll('.slash-item').forEach((el, i) => el.classList.toggle('active', i === slashActiveIndex));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        slashActiveIndex = (slashActiveIndex - 1 + SLASH_COMMANDS.length) % SLASH_COMMANDS.length;
        $('slashMenuItems').querySelectorAll('.slash-item').forEach((el, i) => el.classList.toggle('active', i === slashActiveIndex));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        triggerSlashCommand(SLASH_COMMANDS[slashActiveIndex].id);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeSlashMenu();
      }
      return;
    }

    // Shift + Tab 一键取消缩进 / 退出列表或引用
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      saveSelection();
      outdentAtSelection();
      return;
    }

    // Backspace 在列表项或引用块行首时，自动取消缩进变回普通顶格正文
    if (e.key === 'Backspace' && !e.isComposing) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const anchorEl = range.startContainer.nodeType === Node.ELEMENT_NODE
          ? range.startContainer
          : range.startContainer.parentElement;
        const containerBlock = anchorEl?.closest?.('li, blockquote');
        if (containerBlock && editorCanvas.contains(containerBlock)) {
          const pre = document.createRange();
          pre.selectNodeContents(containerBlock);
          pre.setEnd(range.startContainer, range.startOffset);
          if (pre.toString().length === 0) {
            e.preventDefault();
            saveSelection();
            outdentAtSelection({ silent: true });
            return;
          }
        }
      }
    }

    // Enter 在标题（H1/H2/H3）里按回车：下一行永远自动切回普通正文 <p>，绝不连带生成下一个标题！
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        const anchorEl = range.startContainer.nodeType === Node.ELEMENT_NODE
          ? range.startContainer
          : range.startContainer.parentElement;

        const headingEl = anchorEl?.closest?.('h1, h2, h3');
        if (headingEl && editorCanvas.contains(headingEl)) {
          e.preventDefault();
          if (!range.collapsed) range.deleteContents();
          const tailRange = document.createRange();
          tailRange.setStart(range.startContainer, range.startOffset);
          tailRange.setEnd(headingEl, headingEl.childNodes.length);
          const tailFrag = tailRange.extractContents();

          const nextP = document.createElement('p');
          nextP.appendChild(tailFrag);
          if (!nextP.textContent.trim() && !nextP.querySelector('img')) {
            nextP.innerHTML = '<br>';
          }
          if (!headingEl.textContent.trim()) {
            headingEl.innerHTML = '<br>';
          }
          headingEl.parentNode.insertBefore(nextP, headingEl.nextSibling);

          const nr = document.createRange();
          nr.setStart(nextP, 0);
          nr.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nr);
          saveSelection();
          syncToolbarFromSelection();
          markDirty();
          return;
        }

        const emptyLiOrBq = anchorEl?.closest?.('li, blockquote');
        if (sel.isCollapsed && emptyLiOrBq && editorCanvas.contains(emptyLiOrBq)) {
          const curLine = anchorEl.closest('p') || emptyLiOrBq;
          if (!curLine.textContent.trim() && !curLine.querySelector('img')) {
            e.preventDefault();
            saveSelection();
            outdentAtSelection({ silent: true });
            return;
          }
        }
      }
      setTimeout(() => {
        normalizeBareDivsToParagraphs(editorCanvas);
        syncToolbarFromSelection();
      }, 0);
    }
  });

  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && editorCanvas.contains(sel.anchorNode)) {
      saveSelection();
      syncToolbarFromSelection();
    }
  });

  editorCanvas.addEventListener('mouseup', () => {
    saveSelection();
    syncToolbarFromSelection();
    setTimeout(updateSelectionBubble, 10);
  });
  editorCanvas.addEventListener('keyup', () => {
    saveSelection();
    syncToolbarFromSelection();
    updateSelectionBubble();
  });
  // ===== 选中照片调大小 & 双图并排事件绑定 =====
  editorCanvas.addEventListener('click', (e) => {
    if (e.target.closest('figcaption') || e.target.closest('.wx-img-slot')) {
      return;
    }
    const fig = e.target.closest('figure.wx-figure');
    const row = e.target.closest('.wx-img-row');
    if (row) {
      e.preventDefault();
      selectImageBlock(row, fig);
      return;
    }
    if (fig) {
      e.preventDefault();
      selectImageBlock(fig, fig);
      return;
    }
    // 兼容旧文章里未包裹在 figure 里的裸 <img>：点击时自动升级为可调大小的 figure
    const bareImg = e.target.closest('img');
    if (bareImg && editorCanvas.contains(bareImg)) {
      e.preventDefault();
      const wrap = document.createElement('figure');
      wrap.className = 'wx-figure';
      wrap.setAttribute('contenteditable', 'false');
      const cap = document.createElement('figcaption');
      cap.setAttribute('contenteditable', 'true');
      bareImg.parentNode.insertBefore(wrap, bareImg);
      wrap.appendChild(bareImg);
      wrap.appendChild(cap);
      selectImageBlock(wrap, wrap);
      markDirty();
      return;
    }
    clearImageSelection();
  });

  $('imgControlBar')?.querySelectorAll('[data-img-size]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      applyBlockWidthPct(selectedImgBlock, Number(btn.dataset.imgSize));
    });
  });

  $('imgWidthSlider')?.addEventListener('input', (e) => {
    applyBlockWidthPct(selectedImgBlock, Number(e.target.value), { dirty: false });
  });
  $('imgWidthSlider')?.addEventListener('change', (e) => {
    applyBlockWidthPct(selectedImgBlock, Number(e.target.value), { dirty: true });
  });

  $('imgAddPairBtn')?.addEventListener('click', () => {
    if (selectedImgBlock && selectedImgBlock.matches('figure.wx-figure')) {
      convertFigureToPairWithSlot(selectedImgBlock);
    }
  });

  $('imgMergeAdjBtn')?.addEventListener('click', () => {
    if (selectedImgBlock && selectedImgBlock.matches('figure.wx-figure')) {
      mergeWithAdjacentFigure(selectedImgBlock);
    }
  });

  $('imgSwapPairBtn')?.addEventListener('click', () => {
    if (!selectedImgBlock || !selectedImgBlock.classList.contains('wx-img-row')) return;
    const figs = Array.from(selectedImgBlock.querySelectorAll(':scope > figure.wx-figure'));
    if (figs.length >= 2) {
      selectedImgBlock.insertBefore(figs[1], figs[0]);
      markDirty();
      showToast('已互换左右照片位置', 'success', 1400);
    }
  });

  $('imgEqualHeightBtn')?.addEventListener('click', () => {
    if (!selectedImgBlock || !selectedImgBlock.classList.contains('wx-img-row')) return;
    const isEqual = selectedImgBlock.classList.toggle('wx-img-row-equal');
    $('imgEqualHeightBtn').classList.toggle('active', isEqual);
    markDirty();
    showToast(isEqual ? '已切换为等高对齐裁剪' : '已恢复照片原始比例', 'success', 1500);
  });

  $('imgUnpairBtn')?.addEventListener('click', () => {
    if (!selectedImgBlock || !selectedImgBlock.classList.contains('wx-img-row')) return;
    const row = selectedImgBlock;
    clearImageSelection();
    const first = unwrapRowToSingle(row);
    if (first) selectImageBlock(first, first);
    markDirty();
    showToast('已拆分为上下两张照片', 'success', 1500);
  });

  $('imgDeleteBtn')?.addEventListener('click', () => {
    if (!selectedImgBlock) return;
    const block = selectedImgBlock;
    clearImageSelection();
    block.remove();
    markDirty();
    showToast('照片已移除', 'info', 1400);
  });

  $('pairImageInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const slot = activePairSlot || editorCanvas.querySelector('.wx-img-slot');
    if (file && slot) await fillPairSlotWithFile(slot, file);
  });

  $('editorScrollArea')?.addEventListener('scroll', () => {
    if (selectedImgBlock) positionImageControlBar();
  }, { passive: true });
  window.addEventListener('resize', () => {
    if (selectedImgBlock) positionImageControlBar();
  });

  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#selectionBubble') && !e.target.closest('#editorCanvas')) {
      selectionBubble.hidden = true;
      const bm = $('bubbleHeadingMenu');
      if (bm) bm.hidden = true;
    }
    if (!e.target.closest('#bubbleHeadingWrap')) {
      const bm = $('bubbleHeadingMenu');
      if (bm) bm.hidden = true;
    }
    if (!e.target.closest('#slashMenu')) closeSlashMenu();
    if (
      selectedImgBlock &&
      !e.target.closest('#imgControlBar') &&
      !e.target.closest('figure.wx-figure') &&
      !e.target.closest('.wx-img-row')
    ) {
      clearImageSelection();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!selectedImgBlock) return;
    if (e.key === 'Escape') {
      clearImageSelection();
    } else if (
      (e.key === 'Backspace' || e.key === 'Delete') &&
      document.activeElement?.tagName !== 'FIGCAPTION' &&
      !document.activeElement?.closest('input, textarea')
    ) {
      e.preventDefault();
      const block = selectedImgBlock;
      clearImageSelection();
      block.remove();
      markDirty();
    }
  });

  // 选中文字悬浮气泡点击
  selectionBubble.querySelectorAll('[data-bcmd]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      restoreSelection();
      document.execCommand(btn.dataset.bcmd);
      selectionBubble.hidden = true;
      markDirty();
    });
  });
  selectionBubble.querySelectorAll('[data-baction]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      selectionBubble.hidden = true;
      execEditorAction(btn.dataset.baction);
    });
  });

  // 悬浮气泡里的「正文 / H1 / H2 / H3」格式下拉选择器
  $('bubbleHeadingBtn')?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const menu = $('bubbleHeadingMenu');
    if (menu) menu.hidden = !menu.hidden;
  });
  $('bubbleHeadingMenu')?.querySelectorAll('[data-bblock]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      $('bubbleHeadingMenu').hidden = true;
      selectionBubble.hidden = true;
      setBlockTag(btn.dataset.bblock);
    });
  });

  // 粘贴处理：纯图片 0ms 瞬时上屏；图文混排同时完整保留文字与图片（不再丢字或丢图）
  editorCanvas.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const items = Array.from(cd.items || []);
    const imgItems = items.filter((it) => it.type.startsWith('image/'));
    const htmlData = cd.getData('text/html') || '';
    const textData = cd.getData('text/plain') || '';

    const isFilenameOnly = (s) => {
      const t = String(s || '').trim();
      return !t || /^[^\n\r]{1,180}\.(png|jpe?g|webp|gif|heic|bmp|tiff?)$/i.test(t);
    };

    let htmlVisibleText = '';
    if (htmlData) {
      const tmpDoc = new DOMParser().parseFromString(htmlData, 'text/html');
      tmpDoc.querySelectorAll('script, style').forEach((n) => n.remove());
      htmlVisibleText = (tmpDoc.body.textContent || '').trim();
    }

    // 仅当剪贴板里确实只有图片（plain 和 html 都没有正文文字）时，才走纯图快捷通道
    if (imgItems.length && isFilenameOnly(textData) && isFilenameOnly(htmlVisibleText)) {
      e.preventDefault();
      saveSelection();
      imgItems.forEach((it) => {
        const f = it.getAsFile();
        if (f) handleInsertImageFile(f);
      });
      return;
    }

    if (htmlData || textData) {
      e.preventDefault();
      const cleaned = normalizePastedContent(htmlData, textData);
      if (cleaned.html || cleaned.text) {
        // 如果当前停在旧版引用/提示块里且只有默认占位文字（如「在这里输入引用内容或金句…」），粘贴时自动清除占位文字
        const selCheck = window.getSelection();
        if (selCheck && selCheck.rangeCount) {
          const curNode = selCheck.anchorNode.nodeType === Node.ELEMENT_NODE
            ? selCheck.anchorNode
            : selCheck.anchorNode.parentElement;
          const legacyBlock = curNode?.closest?.('blockquote p, .wx-callout p, .wx-section-badge, pre code');
          if (legacyBlock) {
            const legacyTxt = legacyBlock.textContent.trim();
            if (
              legacyTxt === '在这里输入引用内容或金句…' ||
              legacyTxt === '在这里输入引用内容或金句...' ||
              legacyTxt === '在这里补充要点、背景说明或行动清单…' ||
              legacyTxt === '01 · 在这里输入小节标题' ||
              legacyTxt === '// 在这里输入代码或结构化文本'
            ) {
              legacyBlock.textContent = '';
            }
          }
        }

        // 如果当前停在任何缩进容器（<ul>/<ol>/<li>/<blockquote>/嵌套 <div>）里粘贴多段，或当前行是空的，先自动退出缩进到顶格！
        const sel = window.getSelection();
        if (sel && sel.rangeCount) {
          const anchorEl = sel.anchorNode.nodeType === Node.ELEMENT_NODE
            ? sel.anchorNode
            : sel.anchorNode.parentElement;
          const indented = anchorEl?.closest?.('ul, ol, li, blockquote, dd, dl');
          if (indented && editorCanvas.contains(indented) && (!cleaned.inline || !anchorEl.textContent?.trim())) {
            saveSelection();
            outdentAtSelection({ silent: true });
          }
        }

        if (cleaned.inline && cleaned.text !== undefined) {
          document.execCommand('insertText', false, cleaned.text);
        } else if (cleaned.hasTable || cleaned.hasBlocks) {
          // 含图片/卡片/表格的混排块直接按顶层节点插入 editorCanvas，彻底避开 execCommand('insertHTML') 吞字或拆坏结构
          const selNow = window.getSelection();
          let anchorBlock = null;
          if (selNow && selNow.rangeCount && editorCanvas.contains(selNow.anchorNode)) {
            let cur = selNow.anchorNode.nodeType === Node.ELEMENT_NODE
              ? selNow.anchorNode
              : selNow.anchorNode.parentElement;
            while (cur && cur.parentElement !== editorCanvas) {
              cur = cur.parentElement;
            }
            if (cur && cur.parentElement === editorCanvas) anchorBlock = cur;
          }
          const tpl = document.createElement('template');
          tpl.innerHTML = cleaned.html;
          const nodes = Array.from(tpl.content.childNodes);
          const lastNode = nodes[nodes.length - 1];
          const isAnchorEmpty =
            anchorBlock &&
            anchorBlock.tagName === 'P' &&
            !anchorBlock.textContent.trim() &&
            !anchorBlock.querySelector('img, table');

          if (anchorBlock) {
            const ref = anchorBlock.nextSibling;
            nodes.forEach((n) => editorCanvas.insertBefore(n, ref));
            if (isAnchorEmpty) anchorBlock.remove();
          } else {
            nodes.forEach((n) => editorCanvas.appendChild(n));
          }
          if (lastNode && editorCanvas.contains(lastNode) && selNow) {
            const r = document.createRange();
            r.selectNodeContents(lastNode);
            r.collapse(true);
            selNow.removeAllRanges();
            selNow.addRange(r);
          }
        } else {
          document.execCommand('insertHTML', false, cleaned.html);
          normalizeBareDivsToParagraphs(editorCanvas);
          // 清理浏览器在 insertHTML 后可能私自注入的 style <span>
          editorCanvas.querySelectorAll('span[style]').forEach((sp) => {
            if (sp.hasAttribute('data-font-size') || sp.hasAttribute('data-highlight')) return;
            sp.style.fontFamily = '';
            sp.style.fontSize = '';
            sp.style.letterSpacing = '';
            sp.style.lineHeight = '';
            sp.style.backgroundColor = '';
            sp.style.background = '';
            if (!sp.getAttribute('style')?.trim()) sp.removeAttribute('style');
            if (sp.attributes.length === 0 && sp.parentNode) {
              while (sp.firstChild) sp.parentNode.insertBefore(sp.firstChild, sp);
              sp.remove();
            }
          });
        }

        // 若剪贴板同时带了独立图片文件且 HTML 里未包含 <img>，补插图片，确保图文双全
        if (imgItems.length && !/<img[\s>]/i.test(cleaned.html || '')) {
          saveSelection();
          imgItems.forEach((it) => {
            const f = it.getAsFile();
            if (f) handleInsertImageFile(f);
          });
        }

        saveSelection();
        syncToolbarFromSelection();
        markDirty();
      }
    }
  });

  // 拖拽图片插入
  editorCanvas.addEventListener('dragover', (e) => {
    e.preventDefault();
    editorCanvas.classList.add('drag-over');
  });
  editorCanvas.addEventListener('dragleave', () => editorCanvas.classList.remove('drag-over'));
  editorCanvas.addEventListener('drop', (e) => {
    e.preventDefault();
    editorCanvas.classList.remove('drag-over');
    const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith('image/'));
    if (file) {
      saveSelection();
      handleInsertImageFile(file);
    }
  });

  // 导出下拉菜单
  $('moreActionsBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('moreActionsMenu').hidden = !$('moreActionsMenu').hidden;
  });

  $('copyWechatHtmlBtn').addEventListener('click', async () => {
    $('moreActionsMenu').hidden = true;
    const art = collectArticlePayload();
    const styledHtml = buildInlineStyledHtml(art.contentHtml, art.theme);
    try {
      if (window.ClipboardItem) {
        const item = new ClipboardItem({
          'text/html': new Blob([styledHtml], { type: 'text/html' }),
          'text/plain': new Blob([stripHtml(art.contentHtml)], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        await navigator.clipboard.writeText(styledHtml);
      }
      showToast('已复制带排版样式的图文（可直接粘贴到其他富文本平台）', 'success');
    } catch {
      showToast('复制失败，请检查浏览器剪贴板权限', 'error');
    }
  });

  $('exportMarkdownBtn').addEventListener('click', () => {
    $('moreActionsMenu').hidden = true;
    const art = collectArticlePayload();
    const md = htmlToMarkdown(art);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(art.title || 'article').replace(/[\\/:*?"<>|]/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Markdown 文件已下载', 'success');
  });

  $('viewLiveArticleBtn').addEventListener('click', async () => {
    $('moreActionsMenu').hidden = true;
    if (currentArticle?._isUnsaved && !isDirty) {
      showToast('当前是空白新文章，请先写作并保存或发布', 'info');
      return;
    }
    if (isDirty) await persistCurrentArticle({ silent: true });
    if (currentArticle?.id) {
      window.open(getArticleUrl(currentArticle.id), '_blank');
    }
  });

  // 手机预览（支持顶部返回按钮、框内 ✕、点击空白处、Esc 键四种方式一键返回电脑编辑界面）
  const closePhonePreview = () => {
    $('phonePreviewModal').hidden = true;
  };
  $('phonePreviewBtn').addEventListener('click', openPhonePreview);
  $('closePhonePreviewBtn').addEventListener('click', closePhonePreview);
  $('phoneInnerCloseBtn').addEventListener('click', closePhonePreview);
  $('phonePreviewModal').addEventListener('click', (e) => {
    if (!e.target.closest('#phoneFrame') && !e.target.closest('.phone-preview-topbar')) {
      closePhonePreview();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('phonePreviewModal').hidden) {
      closePhonePreview();
    }
  });
  $('previewToggleDarkBtn').addEventListener('click', () => {
    const frame = $('phoneFrame');
    const isDark = frame.getAttribute('data-reader-mode') === 'dark';
    frame.setAttribute('data-reader-mode', isDark ? 'light' : 'dark');
  });

  // 本地草稿保险箱 & 历史版本快照弹窗
  let activeVaultTab = 'articles';
  const formatExactTime = (ts) => {
    if (!ts) return '刚刚';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '刚刚';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}:${ss}`;
  };

  const renderVaultModal = () => {
    const entries = getVaultEntries();
    const artPane = $('vaultArticlesPane');
    const snapPane = $('vaultSnapshotsPane');
    const trashPane = $('vaultTrashPane');
    const syncBtn = $('vaultSyncNowBtn');
    const emptyTrashBtn = $('vaultEmptyTrashBtn');
    const trashTabBtn = $('vaultTrashTabBtn');

    artPane.hidden = activeVaultTab !== 'articles';
    snapPane.hidden = activeVaultTab !== 'snapshots';
    if (trashPane) trashPane.hidden = activeVaultTab !== 'trash';
    if (syncBtn) syncBtn.hidden = activeVaultTab === 'trash';
    if (emptyTrashBtn) emptyTrashBtn.hidden = activeVaultTab !== 'trash' || !trashArticles.length;
    if (trashTabBtn) {
      trashTabBtn.textContent = trashArticles.length ? `🗑 回收站 (${trashArticles.length})` : '🗑 回收站';
    }

    if (!entries.length) {
      artPane.innerHTML = '<div class="vault-empty">本机保险箱目前为空，只要你开始输入文字就会自动建立本地草稿副本。</div>';
    } else {
      artPane.innerHTML = `<div class="vault-list">${entries
        .map((e, idx) => {
          const art = e.article;
          const plain = stripHtml(art.contentHtml || '');
          const words = countWords(art.contentHtml || '');
          const stLabel = art.status === 'published' ? '已发布文章' : art.status === 'archived' ? '已归档' : '草稿';
          return `
            <div class="vault-item ${e.dirty ? 'is-dirty' : ''}">
              <div class="vault-item-head">
                <span class="vault-item-title">${escapeHtml(art.title || '无标题草稿')}</span>
                <span class="pill ${e.dirty ? 'pill-pending' : 'pill-green'}" style="font-size:11px;">
                  ${e.dirty ? '尚未同步云端（已安全存本机）' : '已同步云端'}
                </span>
              </div>
              <div class="vault-item-meta">
                <span>保存于 ${formatExactTime(e.savedAt)}</span>
                <span>约 ${words} 字</span>
                <span>${stLabel}</span>
              </div>
              <div class="vault-item-excerpt">${escapeHtml(plain.slice(0, 140) || '（仅有标题或图片）')}</div>
              <div class="vault-item-actions">
                <button type="button" class="btn btn-primary btn-sm" data-vault-open="${idx}">打开到编辑器</button>
                <button type="button" class="btn btn-sm" data-vault-download="${idx}">下载 .md 备份</button>
              </div>
            </div>
          `;
        })
        .join('')}</div>`;

      artPane.querySelectorAll('[data-vault-open]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const entry = entries[Number(btn.dataset.vaultOpen)];
          if (!entry?.article) return;
          const restored = { ...entry.article, _isUnsaved: false, _pendingSync: Boolean(entry.dirty) };
          const idx = articles.findIndex((a) => a.id === restored.id);
          if (idx >= 0) articles[idx] = restored;
          else articles.unshift(restored);
          loadArticleIntoEditor(restored, { syncUrl: true });
          $('vaultModal').hidden = true;
          showToast('已从本机保险箱恢复文章', 'success', 2000);
        });
      });

      artPane.querySelectorAll('[data-vault-download]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const entry = entries[Number(btn.dataset.vaultDownload)];
          if (!entry?.article) return;
          const md = htmlToMarkdown(entry.article);
          const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `${(entry.article.title || 'backup').replace(/[\\/:*?"<>|]/g, '_')}.md`;
          a.click();
          URL.revokeObjectURL(a.href);
        });
      });
    }

    // 始终展示本机全部文章的历史快照（按时间倒序），避免切换文章后看不到其他草稿的历史版本
    const allSnaps = getAllLocalSnapshots().slice(0, 60);

    if (!allSnaps.length) {
      snapPane.innerHTML = '<div class="vault-empty">暂无历史版本快照，写作过程中系统会每隔约 25 秒自动保存一个可回溯版本。</div>';
    } else {
      snapPane.innerHTML = `<div class="vault-list">${allSnaps
        .map((s, idx) => {
          const plain = stripHtml(s.contentHtml || '');
          const isCur = currentArticle && s.id === currentArticle.id;
          return `
            <div class="vault-item ${isCur ? 'is-dirty' : ''}">
              <div class="vault-item-head">
                <span class="vault-item-title">${escapeHtml(s.title || '无标题草稿')}</span>
                <span class="pill pill-gray" style="font-size:11px;">${formatExactTime(s.at)} · 约 ${s.wordCount || countWords(s.contentHtml || '')} 字</span>
              </div>
              <div class="vault-item-excerpt">${escapeHtml(plain.slice(0, 140) || '（仅有标题或图片）')}</div>
              <div class="vault-item-actions">
                <button type="button" class="btn btn-primary btn-sm" data-snap-restore="${idx}">恢复到原草稿</button>
                <button type="button" class="btn btn-sm" data-snap-copy-new="${idx}">另存为新草稿</button>
              </div>
            </div>
          `;
        })
        .join('')}</div>`;

      snapPane.querySelectorAll('[data-snap-restore]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const snap = allSnaps[Number(btn.dataset.snapRestore)];
          if (!snap) return;
          const base = articles.find((a) => a.id === snap.id) || currentArticle || {};
          loadArticleIntoEditor(
            {
              ...base,
              id: snap.id || base.id,
              title: snap.title || '',
              summary: snap.summary || base.summary || '',
              contentHtml: snap.contentHtml || '<p><br></p>',
              _isUnsaved: false,
            },
            { syncUrl: true }
          );
          markDirty();
          $('vaultModal').hidden = true;
          showToast('已恢复该历史版本，正在自动同步保存', 'success', 2400);
        });
      });

      snapPane.querySelectorAll('[data-snap-copy-new]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const snap = allSnaps[Number(btn.dataset.snapCopyNew)];
          if (!snap) return;
          createFreshDraft({ focus: false, clearActive: true });
          titleInput.value = snap.title ? `${snap.title}（恢复副本）` : '恢复副本';
          autoGrowTitle();
          editorCanvas.innerHTML = sanitizeArticleHtml(snap.contentHtml || '<p><br></p>');
          markDirty();
          $('vaultModal').hidden = true;
          showToast('已将历史版本另存为新草稿', 'success', 2200);
        });
      });
    }

    // 云端回收站：所有删除的文章都在这里安全保留，随时可恢复为草稿或直接转入归档
    if (trashPane) {
      if (!trashArticles.length) {
        trashPane.innerHTML = '<div class="vault-empty">回收站是空的。以后误删的任何文章都会先保存在这里，随时可以一键恢复。</div>';
      } else {
        trashPane.innerHTML = `<div class="vault-list">${trashArticles
          .map((item, idx) => {
            const plain = stripHtml(item.contentHtml || '');
            const words = countWords(item.contentHtml || '');
            const prevLabel =
              item.previousStatus === 'published'
                ? '原已发布'
                : item.previousStatus === 'archived'
                  ? '原已归档'
                  : '原草稿';
            return `
              <div class="vault-item is-trashed">
                <div class="vault-item-head">
                  <span class="vault-item-title">${escapeHtml(item.title || '无标题草稿')}</span>
                  <span class="pill pill-gray" style="font-size:11px;">删除于 ${formatExactTime(item.deletedAt)} · ${prevLabel}</span>
                </div>
                <div class="vault-item-meta">
                  <span>约 ${words} 字</span>
                  <span>上次编辑 ${formatRelativeDate(item.updatedAt)}</span>
                </div>
                <div class="vault-item-excerpt">${escapeHtml(plain.slice(0, 140) || '（仅有标题或图片）')}</div>
                <div class="vault-item-actions">
                  <button type="button" class="btn btn-primary btn-sm" data-trash-restore-draft="${idx}">恢复为草稿</button>
                  <button type="button" class="btn btn-sm" data-trash-restore-archive="${idx}">恢复到归档</button>
                  <button type="button" class="btn btn-sm" data-trash-download="${idx}">下载 .md</button>
                  <button type="button" class="btn btn-sm btn-danger" data-trash-purge="${idx}">彻底删除</button>
                </div>
              </div>
            `;
          })
          .join('')}</div>`;

        const handleTrashRestore = async (idx, targetStatus) => {
          const item = trashArticles[idx];
          if (!item?.id) return;
          try {
            const restored = await restoreTrashArticle(item.id, targetStatus);
            trashArticles = trashArticles.filter((t) => t.id !== item.id);
            const existingIdx = articles.findIndex((a) => a.id === restored.id);
            if (existingIdx >= 0) articles[existingIdx] = restored;
            else articles.unshift(restored);
            loadArticleIntoEditor(restored, { syncUrl: true });
            renderVaultModal();
            $('vaultModal').hidden = true;
            showToast(
              targetStatus === 'archived'
                ? `已将《${restored.title || '无标题'}》恢复到「归档」`
                : `已将《${restored.title || '无标题'}》恢复为草稿并打开`,
              'success',
              2400
            );
          } catch (err) {
            showToast(err.message || '恢复失败，请检查网络后重试', 'error');
          }
        };

        trashPane.querySelectorAll('[data-trash-restore-draft]').forEach((btn) => {
          btn.addEventListener('click', () => handleTrashRestore(Number(btn.dataset.trashRestoreDraft), 'draft'));
        });
        trashPane.querySelectorAll('[data-trash-restore-archive]').forEach((btn) => {
          btn.addEventListener('click', () => handleTrashRestore(Number(btn.dataset.trashRestoreArchive), 'archived'));
        });
        trashPane.querySelectorAll('[data-trash-download]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const item = trashArticles[Number(btn.dataset.trashDownload)];
            if (!item) return;
            const md = htmlToMarkdown(item);
            const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `${(item.title || 'trash-backup').replace(/[\\/:*?"<>|]/g, '_')}.md`;
            a.click();
            URL.revokeObjectURL(a.href);
          });
        });
        trashPane.querySelectorAll('[data-trash-purge]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const item = trashArticles[Number(btn.dataset.trashPurge)];
            if (!item?.id) return;
            if (!confirm(`确定彻底永久删除《${item.title || '无标题草稿'}》吗？彻底删除后将无法再恢复。`)) return;
            try {
              await purgeTrashArticle(item.id);
              trashArticles = trashArticles.filter((t) => t.id !== item.id);
              renderVaultModal();
              showToast('已从回收站彻底删除', 'info', 1800);
            } catch (err) {
              showToast(err.message || '彻底删除失败', 'error');
            }
          });
        });
      }
    }
  };

  const openVaultModal = async (tab = 'articles') => {
    $('moreActionsMenu').hidden = true;
    activeVaultTab = tab;
    $('vaultTabs').querySelectorAll('.vault-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.vaultTab === activeVaultTab);
    });
    trashArticles = getCachedTrashArticles();
    renderVaultModal();
    $('vaultModal').hidden = false;
    // 后台同步云端最新回收站列表
    try {
      trashArticles = await fetchTrashArticles();
      if (!$('vaultModal').hidden) renderVaultModal();
    } catch {}
  };

  $('openVaultBtn')?.addEventListener('click', () => openVaultModal('articles'));
  $('menuVaultBtn')?.addEventListener('click', () => openVaultModal('articles'));
  $('closeVaultModal')?.addEventListener('click', () => ($('vaultModal').hidden = true));
  $('doneVaultModalBtn')?.addEventListener('click', () => ($('vaultModal').hidden = true));
  $('vaultTabs')?.querySelectorAll('.vault-tab').forEach((btn) => {
    btn.addEventListener('click', async () => {
      activeVaultTab = btn.dataset.vaultTab;
      $('vaultTabs').querySelectorAll('.vault-tab').forEach((b) => b.classList.toggle('active', b === btn));
      renderVaultModal();
      if (activeVaultTab === 'trash') {
        try {
          trashArticles = await fetchTrashArticles();
          renderVaultModal();
        } catch {}
      }
    });
  });
  $('vaultEmptyTrashBtn')?.addEventListener('click', async () => {
    if (!trashArticles.length) return;
    if (!confirm(`确定永久清空回收站里的全部 ${trashArticles.length} 篇文章吗？此操作无法撤销。`)) return;
    try {
      await emptyTrashArticles();
      trashArticles = [];
      renderVaultModal();
      showToast('回收站已清空', 'info', 1800);
    } catch (err) {
      showToast(err.message || '清空回收站失败', 'error');
    }
  });
  $('vaultSyncNowBtn')?.addEventListener('click', async () => {
    if (isDirty && hasAnyEditorContent()) {
      await persistCurrentArticle({ silent: true });
    }
    const res = await flushPendingSync({ silent: false }).catch(() => null);
    if (res?.needsAuth) {
      $('vaultModal').hidden = true;
      openLoginModal();
      return;
    }
    const list = await fetchArticles({ scope: 'all' }).catch(() => null);
    if (Array.isArray(list)) {
      articles = list;
      renderSidebarList();
    }
    renderVaultModal();
    if (res && res.syncedArticles === 0 && res.pendingCount === 0) {
      showToast('所有本地草稿均已与云端保持一致', 'success', 2000);
    }
  });

  // 专栏设置
  $('openSettingsBtn').addEventListener('click', openSettingsModal);
  $('closeSettingsModal').addEventListener('click', () => ($('settingsModal').hidden = true));
  $('cancelSettingsBtn').addEventListener('click', () => ($('settingsModal').hidden = true));
  $('uploadAvatarBtn').addEventListener('click', () => $('avatarImageInput').click());
  $('clearAvatarBtn').addEventListener('click', () => {
    tempAvatarUrl = '';
    showToast('已恢复默认三棱镜 Logo，点击保存生效', 'info', 1600);
  });
  $('avatarImageInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { dataUrl } = await compressImageFile(file, 256, 0.85);
    tempAvatarUrl = await uploadImage(dataUrl, 'avatar.jpg');
    showToast('头像图片已就绪，点击保存生效', 'success', 1600);
  });

  $('saveSettingsBtn').addEventListener('click', async () => {
    try {
      siteSettings = await saveSettings({
        siteName: $('setSiteName').value.trim() || '三棱镜',
        authorName: $('setAuthorName').value.trim() || 'ANYING',
        bio: $('setBio').value.trim(),
        avatarText: $('setAvatarText').value.trim().slice(0, 1) || '△',
        avatarColor: $('setAvatarColor').value || '#7d5233',
        avatarUrl: tempAvatarUrl,
        collections: [],
        footerNote: $('setFooterNote').value.trim(),
      });
      updateCoverPreview();
      $('settingsModal').hidden = true;
      showToast('专栏设置已保存', 'success');
    } catch (err) {
      if (err.status === 401) openLoginModal();
      else showToast(err.message || '保存失败', 'error');
    }
  });

  // 登录 / 登出
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('loginErrorMsg').textContent = '';
    try {
      await loginAdmin($('loginPasswordInput').value);
      $('loginModal').hidden = true;
      $('logoutBtn').hidden = false;
      showToast('登录成功，欢迎回来', 'success');
      if (isDirty && currentArticle) {
        await persistCurrentArticle({ silent: false });
      }
      await loadStudioData();
    } catch (err) {
      $('loginErrorMsg').textContent = err.message || '密码不正确';
    }
  });

  $('logoutBtn').addEventListener('click', async () => {
    await logoutAdmin();
    showToast('已退出登录', 'info');
    openLoginModal();
  });
}

async function loadStudioData() {
  // 0ms 秒开本地缓存与本机保险箱（绝不丢任何未上云草稿）
  const cSettings = getCachedSettings();
  const cArticles = getCachedArticles('all');
  const vaultEntries = getVaultEntries();
  const params = new URLSearchParams(window.location.search);
  const targetId = params.get('id');
  const activeDraftId = getActiveDraftId();

  if (cSettings) {
    siteSettings = cSettings;
    document.title = `创作后台 · ${siteSettings.siteName}`;
  }

  // 把保险箱里尚未上云的本地草稿与缓存合并，保证 0ms 第一眼就能看到
  const initialMap = new Map();
  for (const a of Array.isArray(cArticles) ? cArticles : []) {
    if (a && a.id) initialMap.set(a.id, a);
  }
  for (const entry of vaultEntries) {
    if (!entry?.article?.id) continue;
    const prev = initialMap.get(entry.article.id);
    if (!prev || entry.dirty) {
      initialMap.set(entry.article.id, { ...entry.article, _pendingSync: Boolean(entry.dirty) });
    }
  }
  articles = [...initialMap.values()];

  const pickInitialArticle = (list) => {
    if (targetId) {
      return list.find((a) => a.id === targetId) || null;
    }
    // 若刚才正在写一篇未发布草稿（被记住在 ACTIVE_DRAFT_KEY），重开/刷新后自动续写，绝不跳空白页吓人（已归档的不自动弹出）
    if (activeDraftId) {
      const resumed = list.find((a) => a.id === activeDraftId && a.status === 'draft');
      if (resumed) return resumed;
    }
    // 若保险箱里有尚未同步到云端的本地草稿，优先打开它以便立即确认和同步
    const pendingDraft = list.find((a) => a._pendingSync && a.status === 'draft');
    if (pendingDraft) return pendingDraft;
    return null;
  };

  if (articles.length) {
    const initial = pickInitialArticle(articles);
    if (initial) loadArticleIntoEditor(initial);
    else if (!currentArticle) createFreshDraft({ focus: true });
  } else if (!targetId && !currentArticle) {
    createFreshDraft({ focus: true });
  }

  // 先自动把任何断网暂存 / 本机保险箱滞留的文章补传到云端
  await flushPendingSync({ silent: false }).catch(() => null);

  const [settings, list] = await Promise.all([
    fetchSettings(),
    fetchArticles({ scope: 'all' }),
  ]);
  siteSettings = settings;
  articles = list;
  document.title = `创作后台 · ${siteSettings.siteName}`;

  const info = getServerInfo();
  $('logoutBtn').hidden = !(info.authRequired && info.authenticated);

  // 若拉取过程中又抢救出之前缓存里未上云的草稿，立刻自动补传一次
  if (articles.some((a) => a._pendingSync)) {
    flushPendingSync({ silent: false })
      .then((res) => {
        if (res?.syncedArticles > 0) {
          fetchArticles({ scope: 'all' })
            .then((refreshed) => {
              articles = refreshed;
              renderSidebarList();
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }

  // 若用户在后台同步期间已经开始打字，绝不覆盖正在输入的内容
  if (isDirty && currentArticle) {
    const idx = articles.findIndex((a) => a.id === currentArticle.id);
    if (idx < 0 && hasAnyEditorContent()) {
      articles.unshift({ ...collectArticlePayload(), updatedAt: new Date().toISOString(), _pendingSync: true });
    }
    renderSidebarList();
    return;
  }

  if (targetId) {
    const found = articles.find((a) => a.id === targetId);
    if (found) {
      loadArticleIntoEditor(found);
      const urlQ = params.get('q');
      const urlHit = Number(params.get('hit')) || 0;
      if (urlQ) {
        requestAnimationFrame(() => applyStudioSearchHighlight(urlQ, urlHit));
      }
    } else createFreshDraft();
  } else {
    const resumed = pickInitialArticle(articles);
    if (resumed) {
      if (!currentArticle || currentArticle.id !== resumed.id || currentArticle._isUnsaved) {
        loadArticleIntoEditor(resumed);
      } else {
        renderSidebarList();
      }
    } else if (!currentArticle || !currentArticle._isUnsaved) {
      createFreshDraft({ focus: true });
    } else {
      if (!authorInput.value && siteSettings?.authorName) {
        authorInput.value = siteSettings.authorName;
        currentArticle.author = siteSettings.authorName;
      }
      renderSidebarList();
    }
  }
}

async function refreshStudioFromCloud({ manual = false } = {}) {
  if (!$('loginModal').hidden) return;
  const genBefore = editorSessionGen;
  const seqBefore = editSeq;
  await flushPendingSync({ silent: false }).catch(() => null);
  const list = await fetchArticles({ scope: 'all' });
  articles = list;
  renderSidebarList();
  // 严格校验：只有当前完全无未保存输入、会话未切换、且云端版本严格更新（>1秒）时才同步到编辑器
  let updatedCurrent = false;
  if (
    !isDirty &&
    !currentArticle?._pendingSync &&
    editorSessionGen === genBefore &&
    editSeq === seqBefore &&
    currentArticle?.id
  ) {
    const cloudVersion = articles.find((a) => a.id === currentArticle.id);
    const cloudTs = cloudVersion?.updatedAt ? new Date(cloudVersion.updatedAt).getTime() : 0;
    const curTs = currentArticle?.updatedAt ? new Date(currentArticle.updatedAt).getTime() : 0;
    if (cloudVersion && cloudTs > curTs + 1000) {
      loadArticleIntoEditor(cloudVersion);
      setSaveStatus('已同步其他设备最新修改', false);
      updatedCurrent = true;
    }
  }
  if (manual) {
    const draftCount = articles.filter((a) => a.status === 'draft').length;
    const archCount = articles.filter((a) => a.status === 'archived').length;
    const extra = archCount ? `，${archCount} 篇归档` : '';
    showToast(
      updatedCurrent
        ? `已刷新并更新当前文章（共 ${articles.length} 篇：${draftCount} 篇草稿${extra}）`
        : `已从云端刷新最新列表（共 ${articles.length} 篇：${draftCount} 篇草稿${extra}）`,
      'success',
      2000
    );
  }
}

async function boot() {
  initFontZoom();
  window.addEventListener('inkpress:fontscale', () => {
    autoGrowTitle();
    selectionBubble.hidden = true;
    closeSlashMenu();
  });
  // 默认隐藏左侧栏以提供最宽写作画布（同时记住用户手动切换偏好）
  let startCollapsed = true;
  try {
    const savedCol = localStorage.getItem('inkpress_sidebar_collapsed');
    if (savedCol === '0' && window.innerWidth > 960) startCollapsed = false;
  } catch {}
  $('studioSidebar').classList.toggle('collapsed', startCollapsed);
  const lbl = $('toggleSidebarLabel');
  if (lbl) lbl.textContent = startCollapsed ? '展开列表' : '隐藏左侧';
  bindEvents();
  subscribeLiveSync(() => refreshStudioFromCloud(), { intervalMs: 0, cooldownMs: 10000 });
  siteSettings = await fetchSettings();
  const info = getServerInfo();
  if (info.authRequired && !info.authenticated && !info.offline) {
    openLoginModal();
    return;
  }
  await loadStudioData();
}

boot();
