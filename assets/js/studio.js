import {
  fetchSettings,
  saveSettings,
  fetchArticles,
  saveArticle,
  deleteArticle,
  interactArticle,
  uploadImage,
  loginAdmin,
  logoutAdmin,
  getServerInfo,
  resolveCoverUrl,
  getArticleUrl,
  showToast,
} from './api.js';
import {
  ARTICLE_THEMES,
  COVER_PRESETS,
  escapeHtml,
  countWords,
  estimateReadMinutes,
  formatDate,
  formatRelativeDate,
  stripHtml,
  sanitizeArticleHtml,
  compressImageFile,
  buildInlineStyledHtml,
  htmlToMarkdown,
} from './themes.js';
import { initFontZoom } from './font-zoom.js';

const TEXT_COLORS = [
  '#433224', '#6b5542', '#927c68', '#7d5233', '#a64928', '#946f2c',
  '#2e7d52', '#365f8c', '#5b4b8a', '#b8443a', '#332418', '#b46924',
];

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
];

let siteSettings = null;
let articles = [];
let currentArticle = null;
let sidebarFilter = 'all';
let sidebarSearch = '';
let isDirty = false;
let autosaveTimer = null;
let savedSelectionRange = null;
let slashActiveIndex = 0;
let slashTriggerNode = null;
let tempAvatarUrl = '';

const $ = (id) => document.getElementById(id);

// ===== DOM 引用 =====
const editorCanvas = $('editorCanvas');
const titleInput = $('articleTitleInput');
const authorInput = $('articleAuthorInput');
const collectionSelect = $('articleCollectionSelect');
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

function markDirty() {
  isDirty = true;
  setSaveStatus('有未保存更改…', true);
  updateWordCount();
  updateEmptyPlaceholder();
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    persistCurrentArticle({ silent: true });
  }, 2200);
}

function updateEmptyPlaceholder() {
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

function populateCollectionSelect(selected = '') {
  const all = new Set([...(siteSettings.collections || []), selected].filter(Boolean));
  collectionSelect.innerHTML = `<option value="">未选择合集</option>` +
    [...all].map((c) => `<option value="${escapeHtml(c)}" ${c === selected ? 'selected' : ''}># ${escapeHtml(c)}</option>`).join('');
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

function updateCoverPreview() {
  if (!currentArticle) return;
  const preview = resolveCoverUrl(
    {
      ...currentArticle,
      title: titleInput.value.trim() || '未命名文章',
      collection: collectionSelect.value || siteSettings.siteName,
    },
    siteSettings.siteName
  );
  $('coverPreviewImg').src = preview;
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

function renderSidebarList() {
  const q = sidebarSearch.trim().toLowerCase();
  const filtered = articles.filter((a) => {
    if (sidebarFilter !== 'all' && a.status !== sidebarFilter) return false;
    if (!q) return true;
    return `${a.title || ''} ${a.collection || ''} ${(a.tags || []).join(' ')}`.toLowerCase().includes(q);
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
      return `
        <div class="doc-item ${active ? 'active' : ''}" data-doc-id="${escapeHtml(a.id)}">
          <div class="doc-item-title">${escapeHtml(a.title || '无标题草稿')}</div>
          <div class="doc-item-meta">
            <span>
              <span class="pill ${isPub ? 'pill-green' : 'pill-gray'}" style="padding:1px 6px;font-size:11px;">${isPub ? '已发布' : '草稿'}</span>
              <span style="margin-left:5px;">${formatRelativeDate(a.updatedAt)}</span>
            </span>
            <span class="doc-item-actions">
              ${isPub ? `<a href="${getArticleUrl(a.id)}" target="_blank" class="mini-icon-btn" title="查看公开页" onclick="event.stopPropagation()">↗</a>` : ''}
              <button type="button" class="mini-icon-btn danger" data-delete-id="${escapeHtml(a.id)}" title="删除文章">✕</button>
            </span>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('.doc-item').forEach((item) => {
    item.addEventListener('click', async () => {
      if (isDirty) await persistCurrentArticle({ silent: true });
      const found = articles.find((x) => x.id === item.dataset.docId);
      if (found) loadArticleIntoEditor(found);
      if (window.innerWidth <= 960) $('studioSidebar').classList.add('collapsed');
    });
  });

  listEl.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.deleteId;
      const target = articles.find((x) => x.id === id);
      if (!confirm(`确定永久删除《${target?.title || '无标题草稿'}》吗？此操作无法撤销。`)) return;
      try {
        await deleteArticle(id);
        articles = articles.filter((x) => x.id !== id);
        if (currentArticle?.id === id) {
          if (articles.length) loadArticleIntoEditor(articles[0]);
          else createFreshDraft();
        }
        renderSidebarList();
        showToast('文章已删除', 'success');
      } catch (err) {
        showToast(err.message || '删除失败', 'error');
      }
    });
  });
}

function loadArticleIntoEditor(article) {
  currentArticle = { ...article };
  titleInput.value = article.title || '';
  autoGrowTitle();
  authorInput.value = article.author || siteSettings.authorName || '';
  populateCollectionSelect(article.collection || '');
  tagsInput.value = (article.tags || []).join(', ');
  originalCheck.checked = article.isOriginal !== false;
  summaryInput.value = article.summary || '';
  $('summaryCounter').textContent = `${summaryInput.value.length}/140`;
  pinnedCheck.checked = Boolean(article.pinned);
  commentsCheck.checked = article.allowComments !== false;

  editorCanvas.innerHTML = article.contentHtml || '<p><br></p>';
  editorCanvas.setAttribute('data-theme', article.theme || siteSettings.defaultTheme || 'warm-paper');

  const isPub = article.status === 'published';
  $('publishBtn').textContent = isPub ? '更新发布' : '发布文章';
  $('articleStatePill').textContent = isPub ? '已发布' : '草稿';
  $('articleStatePill').className = `pill ${isPub ? 'pill-green' : 'pill-gray'}`;

  renderThemePicker();
  updateCoverPreview();
  updateWordCount();
  updateEmptyPlaceholder();
  renderStudioComments();
  renderSidebarList();

  isDirty = false;
  setSaveStatus(article.updatedAt ? `上次保存 ${formatRelativeDate(article.updatedAt)}` : '新建草稿', false);

  const url = new URL(window.location.href);
  if (article.id) {
    url.searchParams.set('id', article.id);
    window.history.replaceState({}, '', url);
  }
}

function createFreshDraft() {
  const now = new Date().toISOString();
  const draft = {
    id: `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    summary: '',
    author: siteSettings.authorName || '',
    collection: siteSettings.collections?.[0] || '',
    tags: [],
    coverUrl: '',
    coverPreset: Math.floor(Math.random() * COVER_PRESETS.length),
    theme: siteSettings.defaultTheme || 'warm-paper',
    status: 'draft',
    isOriginal: true,
    pinned: false,
    allowComments: true,
    contentHtml: '<p><br></p>',
    views: 0,
    likes: 0,
    comments: [],
    createdAt: now,
    updatedAt: now,
  };
  articles.unshift(draft);
  loadArticleIntoEditor(draft);
  titleInput.focus();
}

function collectArticlePayload(overrideStatus = null) {
  const tags = tagsInput.value
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  const contentHtml = sanitizeArticleHtml(editorCanvas.innerHTML);
  const nextStatus = overrideStatus || currentArticle.status || 'draft';

  return {
    ...currentArticle,
    title: titleInput.value.trim(),
    author: authorInput.value.trim() || siteSettings.authorName,
    collection: collectionSelect.value,
    tags,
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
  const payload = collectArticlePayload(status);
  if (status === 'published' && !payload.title) {
    showToast('请先输入文章标题再发布', 'error');
    titleInput.focus();
    return null;
  }

  setSaveStatus('正在保存…', true);
  try {
    const saved = await saveArticle(payload);
    currentArticle = saved;
    const idx = articles.findIndex((a) => a.id === saved.id);
    if (idx >= 0) articles[idx] = saved;
    else articles.unshift(saved);

    isDirty = false;
    const isPub = saved.status === 'published';
    $('publishBtn').textContent = isPub ? '更新发布' : '发布文章';
    $('articleStatePill').textContent = isPub ? '已发布' : '草稿';
    $('articleStatePill').className = `pill ${isPub ? 'pill-green' : 'pill-gray'}`;

    const nowTime = new Date();
    const hhmm = `${String(nowTime.getHours()).padStart(2, '0')}:${String(nowTime.getMinutes()).padStart(2, '0')}`;
    setSaveStatus(`已自动保存 ${hhmm}`, false);
    renderSidebarList();

    if (!silent) {
      if (status === 'published') {
        showToast('发布成功！文章已上线', 'success');
      } else {
        showToast('草稿已保存', 'success', 1800);
      }
    }
    return saved;
  } catch (err) {
    if (err.status === 401) {
      openLoginModal();
    } else {
      showToast(err.message || '保存失败', 'error');
    }
    setSaveStatus('保存失败', true);
    return null;
  }
}

// ===== 编辑器排版动作 =====
function execEditorAction(action) {
  restoreSelection();
  switch (action) {
    case 'h1':
      document.execCommand('formatBlock', false, '<h1>');
      break;
    case 'h2':
      document.execCommand('formatBlock', false, '<h2>');
      break;
    case 'h3':
      document.execCommand('formatBlock', false, '<h3>');
      break;
    case 'p':
      document.execCommand('formatBlock', false, '<p>');
      break;
    case 'ul':
      document.execCommand('insertUnorderedList');
      break;
    case 'ol':
      document.execCommand('insertOrderedList');
      break;
    case 'highlight': {
      const sel = window.getSelection();
      const text = sel ? sel.toString() : '';
      if (text) {
        insertHtmlAtCaret(`<mark>${escapeHtml(text)}</mark>`);
      } else {
        insertHtmlAtCaret(`<mark>重点内容</mark>&nbsp;`);
      }
      return;
    }
    case 'blockquote': {
      const selText = window.getSelection()?.toString()?.trim();
      insertHtmlAtCaret(`<blockquote><p>${escapeHtml(selText || '在这里输入引用内容或金句…')}</p></blockquote><p><br></p>`);
      return;
    }
    case 'formula':
      insertHtmlAtCaret(
        `<div class="wx-formula-card"><div class="wx-formula-label">认知公式 · FORMULA</div><div class="wx-formula-expr">结果 = 清晰度 × 杠杆 ÷ 噪音</div></div><p><br></p>`
      );
      return;
    case 'poem':
      insertHtmlAtCaret(
        `<div class="wx-poem-block"><p>不追风起处，</p><p>只立潮未生；</p><p>落子无声时，</p><p>山河已分明。</p></div><p><br></p>`
      );
      return;
    case 'protocol':
      insertHtmlAtCaret(
        `<div class="wx-protocol-card"><div class="wx-protocol-title">执行协议 · PROTOCOL</div><ol><li>触发条件：当……发生时立即启动</li><li>标准动作：在 15 分钟内完成最小闭环</li><li>验收格式：记录输出并归档复盘</li></ol></div><p><br></p>`
      );
      return;
    case 'callout':
      insertHtmlAtCaret(
        `<div class="wx-callout"><div class="wx-callout-title">重点提示</div><p>在这里补充要点、背景说明或行动清单…</p></div><p><br></p>`
      );
      return;
    case 'badge':
      insertHtmlAtCaret(`<div class="wx-section-badge">01 · 在这里输入小节标题</div><p><br></p>`);
      return;
    case 'codeblock':
      insertHtmlAtCaret(`<pre><code>// 在这里输入代码或结构化文本</code></pre><p><br></p>`);
      return;
    case 'hr':
      insertHtmlAtCaret(`<hr /><p><br></p>`);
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

async function handleInsertImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  showToast('正在优化并插入图片…', 'info', 1400);
  try {
    const { dataUrl } = await compressImageFile(file, 1360, 0.84);
    const finalUrl = await uploadImage(dataUrl, file.name || 'image.jpg');
    insertHtmlAtCaret(
      `<figure class="wx-figure" contenteditable="false"><img src="${finalUrl}" alt="${escapeHtml(file.name || '配图')}" /><figcaption contenteditable="true"></figcaption></figure><p><br></p>`
    );
    showToast('图片已插入', 'success', 1600);
  } catch (err) {
    showToast(err.message || '图片处理失败', 'error');
  }
}

/**
 * 一键排版美化：中英文/数字间自动加空格、清理多余空行与杂乱粘贴样式
 */
function runAutoFormat() {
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
      // 清除粘贴带入的杂乱 font-family / font-size / background-color
      if (node.hasAttribute('style')) {
        node.style.fontFamily = '';
        node.style.fontSize = '';
        node.style.lineHeight = '';
        node.style.backgroundColor = '';
        if (!node.getAttribute('style')?.trim()) node.removeAttribute('style');
      }
      Array.from(node.childNodes).forEach(walk);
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
    return;
  }
  const text = sel.toString().trim();
  if (!text) {
    selectionBubble.hidden = true;
    return;
  }
  saveSelection();
  const rect = sel.getRangeAt(0).getBoundingClientRect();
  selectionBubble.hidden = false;
  const bw = selectionBubble.offsetWidth || 210;
  selectionBubble.style.left = `${Math.max(12, Math.min(window.innerWidth - bw - 12, rect.left + rect.width / 2 - bw / 2))}px`;
  selectionBubble.style.top = `${Math.max(10, rect.top - 44)}px`;
}

// ===== 手机预览器 =====
function openPhonePreview() {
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
  $('setCollections').value = (siteSettings.collections || []).join(', ');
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
  // 侧边栏折叠
  $('toggleSidebarBtn').addEventListener('click', () => {
    $('studioSidebar').classList.toggle('collapsed');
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

  // 保存 / 发布
  $('saveDraftBtn').addEventListener('click', () => persistCurrentArticle({ status: 'draft' }));
  $('publishBtn').addEventListener('click', () => persistCurrentArticle({ status: 'published' }));

  // 快捷键 Cmd/Ctrl + S 保存
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      persistCurrentArticle({ silent: false });
    }
  });

  // 新建图文 & 搜索筛选
  $('newArticleBtn').addEventListener('click', async () => {
    if (isDirty) await persistCurrentArticle({ silent: true });
    createFreshDraft();
  });

  $('sidebarSearch').addEventListener('input', (e) => {
    sidebarSearch = e.target.value;
    renderSidebarList();
  });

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
  [authorInput, collectionSelect, tagsInput, originalCheck, pinnedCheck, commentsCheck].forEach((el) => {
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
    $('summaryCounter').textContent = `${summaryInput.value.length}/140`;
    markDirty();
  });

  $('extractSummaryBtn').addEventListener('click', () => {
    const plain = stripHtml(editorCanvas.innerHTML).slice(0, 120);
    summaryInput.value = plain;
    $('summaryCounter').textContent = `${summaryInput.value.length}/140`;
    markDirty();
    showToast('已从正文自动提取摘要', 'success', 1500);
  });

  // 封面管理
  $('genCoverBtn').addEventListener('click', () => {
    if (!currentArticle) return;
    currentArticle.coverUrl = '';
    currentArticle.coverPreset = ((currentArticle.coverPreset || 0) + 1) % COVER_PRESETS.length;
    updateCoverPreview();
    markDirty();
  });
  $('clearCoverBtn').addEventListener('click', () => {
    if (!currentArticle) return;
    currentArticle.coverUrl = '';
    updateCoverPreview();
    markDirty();
  });
  $('uploadCoverBtn').addEventListener('click', () => $('coverImageInput').click());
  $('coverImageInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { dataUrl } = await compressImageFile(file, 1200, 0.85);
      currentArticle.coverUrl = await uploadImage(dataUrl, file.name);
      updateCoverPreview();
      markDirty();
      showToast('封面图已更新', 'success', 1600);
    } catch (err) {
      showToast(err.message || '封面上传失败', 'error');
    }
  });

  // 格式化工具栏
  $('blockFormatSelect').addEventListener('change', (e) => {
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

  // 颜色选择器
  const colorPopover = $('colorPopover');
  $('colorGrid').innerHTML = TEXT_COLORS.map(
    (c) => `<button type="button" class="color-swatch" style="background:${c};" data-color="${c}" title="${c}"></button>`
  ).join('');
  $('textColorBtn').addEventListener('mousedown', (e) => {
    e.preventDefault();
    saveSelection();
    colorPopover.hidden = !colorPopover.hidden;
  });
  $('colorGrid').querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('mousedown', (e) => {
      e.preventDefault();
      restoreSelection();
      document.execCommand('foreColor', false, sw.dataset.color);
      colorPopover.hidden = true;
      markDirty();
    });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.color-picker-wrap')) colorPopover.hidden = true;
    if (!e.target.closest('.dropdown-wrap')) $('moreActionsMenu').hidden = true;
  });

  // 内联图片上传
  $('inlineImageInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) handleInsertImageFile(file);
  });

  // 编辑器内容交互（输入、Slash 菜单、Markdown 快捷键、粘贴图片、拖拽图片）
  editorCanvas.addEventListener('input', (e) => {
    markDirty();
    saveSelection();
    if (e.data === '/') {
      openSlashMenu();
    } else if (e.data === ' ') {
      closeSlashMenu();
      tryMarkdownShortcut();
    } else if (!slashMenu.hidden) {
      closeSlashMenu();
    }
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
    }
  });

  editorCanvas.addEventListener('mouseup', () => {
    saveSelection();
    setTimeout(updateSelectionBubble, 10);
  });
  editorCanvas.addEventListener('keyup', () => {
    saveSelection();
    updateSelectionBubble();
  });
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#selectionBubble') && !e.target.closest('#editorCanvas')) {
      selectionBubble.hidden = true;
    }
    if (!e.target.closest('#slashMenu')) closeSlashMenu();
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

  // 粘贴图片直接插入
  editorCanvas.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      saveSelection();
      handleInsertImageFile(imgItem.getAsFile());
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
    if (isDirty) await persistCurrentArticle({ silent: true });
    if (currentArticle?.id) {
      window.open(getArticleUrl(currentArticle.id), '_blank');
    }
  });

  // 手机预览
  $('phonePreviewBtn').addEventListener('click', openPhonePreview);
  $('closePhonePreviewBtn').addEventListener('click', () => ($('phonePreviewModal').hidden = true));
  $('phonePreviewModal').addEventListener('click', (e) => {
    if (e.target === $('phonePreviewModal')) $('phonePreviewModal').hidden = true;
  });
  $('previewToggleDarkBtn').addEventListener('click', () => {
    const frame = $('phoneFrame');
    const isDark = frame.getAttribute('data-reader-mode') === 'dark';
    frame.setAttribute('data-reader-mode', isDark ? 'light' : 'dark');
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
    const nextCollections = $('setCollections')
      .value.split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      siteSettings = await saveSettings({
        siteName: $('setSiteName').value.trim() || '三棱镜',
        authorName: $('setAuthorName').value.trim() || 'ANYING',
        bio: $('setBio').value.trim(),
        avatarText: $('setAvatarText').value.trim().slice(0, 1) || '△',
        avatarColor: $('setAvatarColor').value || '#7d5233',
        avatarUrl: tempAvatarUrl,
        collections: nextCollections.length ? nextCollections : ['认知公式化', '决策诗歌化', '执行格式化'],
        footerNote: $('setFooterNote').value.trim(),
      });
      populateCollectionSelect(collectionSelect.value);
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
  const [settings, list] = await Promise.all([
    fetchSettings(),
    fetchArticles({ scope: 'all' }),
  ]);
  siteSettings = settings;
  articles = list;
  document.title = `创作后台 · ${siteSettings.siteName}`;

  const info = getServerInfo();
  $('logoutBtn').hidden = !(info.authRequired && info.authenticated);

  const params = new URLSearchParams(window.location.search);
  const targetId = params.get('id');
  const found = targetId ? articles.find((a) => a.id === targetId) : articles[0];
  if (found) loadArticleIntoEditor(found);
  else createFreshDraft();
}

async function boot() {
  initFontZoom();
  window.addEventListener('inkpress:fontscale', autoGrowTitle);
  if (window.innerWidth <= 960) {
    $('studioSidebar').classList.add('collapsed');
  }
  bindEvents();
  siteSettings = await fetchSettings();
  const info = getServerInfo();
  if (info.authRequired && !info.authenticated) {
    openLoginModal();
    return;
  }
  await loadStudioData();
}

boot();
