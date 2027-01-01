import {
  fetchSettings,
  fetchArticles,
  fetchNotes,
  fetchBoards,
  saveBoards,
  getCachedBoards,
  loginAdmin,
  getServerInfo,
  getArticleUrl,
  showToast,
} from './api.js?v=20261229i';
import {
  escapeHtml,
  formatDate,
  formatRelativeDate,
  stripHtml,
  extractParagraphSummary,
  formatSummaryHtml,
  highlightKeywordHtml,
  findMatchingSnippets,
  highlightAndScrollInContainer,
  countWords,
  sanitizeArticleHtml,
} from './themes.js?v=20270101b';

const $ = (id) => document.getElementById(id);

const TINT_OPTIONS = [
  { id: 'sand', name: '米纸', swatch: '#c9b394' },
  { id: 'amber', name: '琥珀', swatch: '#d29b4d' },
  { id: 'sage', name: '松烟', swatch: '#6a9b75' },
  { id: 'ocean', name: '靛蓝', swatch: '#5e87ad' },
  { id: 'terra', name: '赤陶', swatch: '#c46f50' },
  { id: 'plum', name: '绛紫', swatch: '#8c72a6' },
];

const TEXT_INK_OPTIONS = [
  { id: '#332418', name: '深棕墨' },
  { id: '#7d5233', name: '琥珀棕' },
  { id: '#2e6f49', name: '松烟绿' },
  { id: '#355c85', name: '靛蓝' },
  { id: '#a64928', name: '赤陶' },
  { id: '#6b5387', name: '绛紫' },
];

const TEXT_SIZE_OPTIONS = [
  { label: '小', px: 18 },
  { label: '中', px: 22 },
  { label: '大', px: 26 },
  { label: '超大', px: 34 },
  { label: '巨幅', px: 44 },
];

let allArticles = [];
let allNotes = [];
let boardsState = { activeBoardId: '', boards: [] };
let activeLibTab = 'articles';
let libSearch = '';
let activeTool = 'select'; // 'select' | 'pan'
let spaceHeld = false;

let selectedNodeIds = new Set();
let selectedSectionId = null;
let selectedEdgeId = null;

let undoStack = [];
let saveTimer = null;
let isDirty = false;

const viewportEl = $('boardViewport');
const worldEl = $('boardWorld');
const sectionsLayer = $('sectionsLayer');
const edgesGroup = $('edgesGroup');
const draftEdgePath = $('draftEdgePath');
const edgeLabelsLayer = $('edgeLabelsLayer');
const nodesLayer = $('nodesLayer');
const marqueeEl = $('boardMarquee');
const contextBar = $('boardContextBar');

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getActiveBoard() {
  if (!boardsState.boards.length) return null;
  return boardsState.boards.find((b) => b.id === boardsState.activeBoardId) || boardsState.boards[0];
}

function getArticleById(id) {
  return allArticles.find((a) => a.id === id) || null;
}

function getNoteById(id) {
  return allNotes.find((n) => n.id === id) || null;
}

function getArticleSummaryText(art) {
  if (!art) return '';
  const manual = String(art.summary || '').replace(/\r\n?/g, '\n').trim();
  if (manual) return manual;
  const plain = extractParagraphSummary(art.contentHtml || '', 160);
  return plain || '暂无正文摘要';
}

function pushUndoSnapshot() {
  const board = getActiveBoard();
  if (!board) return;
  undoStack.push(JSON.stringify({ sections: board.sections, nodes: board.nodes, edges: board.edges }));
  if (undoStack.length > 40) undoStack.shift();
}

function undoBoard() {
  const board = getActiveBoard();
  if (!board || !undoStack.length) {
    showToast('没有可撤销的操作', 'info', 1300);
    return;
  }
  const snap = JSON.parse(undoStack.pop());
  board.sections = snap.sections || [];
  board.nodes = snap.nodes || [];
  board.edges = snap.edges || [];
  clearSelection();
  renderAll();
  scheduleSave();
  showToast('已撤销上一步', 'info', 1200);
}

function setSaveBadge(text) {
  const el = $('boardSaveStatus');
  if (el) el.textContent = text;
}

function scheduleSave() {
  isDirty = true;
  setSaveBadge('保存中…');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await saveBoards(boardsState);
      isDirty = false;
      const info = getServerInfo();
      const t = new Date();
      const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      setSaveBadge(info.storageMode === 'cloud' ? `云端已保存 ${hhmm}` : `本地已保存 ${hhmm}`);
    } catch (err) {
      if (err.status === 401) {
        setSaveBadge('需登录以保存');
        $('boardLoginModal').hidden = false;
      } else {
        setSaveBadge('已暂存本机');
      }
    }
  }, 500);
}

// ===== 坐标转换（屏幕 <-> 世界无限画布） =====
function screenToWorld(clientX, clientY) {
  const board = getActiveBoard();
  const rect = viewportEl.getBoundingClientRect();
  const vp = board?.viewport || { x: 0, y: 0, zoom: 1 };
  return {
    x: (clientX - rect.left - vp.x) / vp.zoom,
    y: (clientY - rect.top - vp.y) / vp.zoom,
  };
}

function applyViewportTransform() {
  const board = getActiveBoard();
  if (!board) return;
  const { x, y, zoom } = board.viewport;
  worldEl.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
  const dotStep = Math.max(12, 24 * zoom);
  viewportEl.style.backgroundSize = `${dotStep}px ${dotStep}px`;
  viewportEl.style.backgroundPosition = `${x}px ${y}px`;
  $('boardZoomResetBtn').textContent = `${Math.round(zoom * 100)}%`;
}

function zoomAtPoint(nextZoom, clientX, clientY) {
  const board = getActiveBoard();
  if (!board) return;
  const clamped = Math.min(1.85, Math.max(0.3, Math.round(nextZoom * 100) / 100));
  const rect = viewportEl.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const wx = (sx - board.viewport.x) / board.viewport.zoom;
  const wy = (sy - board.viewport.y) / board.viewport.zoom;
  board.viewport.zoom = clamped;
  board.viewport.x = sx - wx * clamped;
  board.viewport.y = sy - wy * clamped;
  applyViewportTransform();
  scheduleSave();
}

function fitBoardToView() {
  const board = getActiveBoard();
  if (!board) return;
  const items = [];
  board.sections.forEach((s) => items.push({ x: s.x, y: s.y, w: s.w, h: s.h }));
  board.nodes.forEach((n) => {
    const el = nodesLayer.querySelector(`[data-node-id="${CSS.escape(n.id)}"]`);
    const h = el ? el.offsetHeight : 190;
    items.push({ x: n.x, y: n.y, w: n.w || 290, h });
  });
  const rect = viewportEl.getBoundingClientRect();
  if (!items.length) {
    board.viewport = { x: rect.width / 2 - 200, y: 120, zoom: 1 };
    applyViewportTransform();
    return;
  }
  const minX = Math.min(...items.map((i) => i.x));
  const minY = Math.min(...items.map((i) => i.y));
  const maxX = Math.max(...items.map((i) => i.x + i.w));
  const maxY = Math.max(...items.map((i) => i.y + i.h));
  const pad = 80;
  const contentW = Math.max(300, maxX - minX + pad * 2);
  const contentH = Math.max(240, maxY - minY + pad * 2);
  const zoom = Math.min(1.08, Math.max(0.38, Math.min(rect.width / contentW, rect.height / contentH)));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  board.viewport = {
    zoom: Math.round(zoom * 100) / 100,
    x: Math.round(rect.width / 2 - cx * zoom),
    y: Math.round(rect.height / 2 - cy * zoom),
  };
  applyViewportTransform();
}

// ===== 默认初始化空白白板（不自动铺文章，由用户主动逐张放上去整理） =====
function createStarterBoard() {
  return {
    id: 'board-main',
    name: '思想关系白板',
    viewport: { x: 80, y: 60, zoom: 1 },
    sections: [],
    nodes: [],
    edges: [],
  };
}

// ===== 渲染多白板下拉与左侧文章库 =====
function renderBoardSelect() {
  const sel = $('boardSelect');
  sel.innerHTML = boardsState.boards
    .map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)}</option>`)
    .join('');
  sel.value = boardsState.activeBoardId;
  $('deleteBoardBtn').disabled = boardsState.boards.length <= 1;
}

function renderLibrary() {
  const board = getActiveBoard();
  const placedArticleIds = new Set(
    (board?.nodes || []).filter((n) => n.kind === 'article').map((n) => n.refId)
  );
  const placedNoteIds = new Set(
    (board?.nodes || []).filter((n) => n.kind === 'note').map((n) => n.refId)
  );

  $('libArticlesCount').textContent = allArticles.length;
  $('libNotesCount').textContent = allNotes.length;
  $('placeAllArticlesBtn').hidden = activeLibTab !== 'articles';

  const q = libSearch.trim().toLowerCase();
  const listEl = $('libraryList');

  if (activeLibTab === 'articles') {
    const items = allArticles.filter((a) => {
      if (!q) return true;
      return `${a.title || ''} ${a.summary || ''} ${(a.tags || []).join(' ')} ${stripHtml(a.contentHtml || '')}`
        .toLowerCase()
        .includes(q);
    });
    if (!items.length) {
      listEl.innerHTML = `<div class="library-empty">${q ? '没有匹配的长文' : '还没有文章，去写长文吧'}</div>`;
      return;
    }
    const rawQ = libSearch.trim();
    listEl.innerHTML = items
      .map((a) => {
        const onBoard = placedArticleIds.has(a.id);
        const summary = getArticleSummaryText(a);
        const hits = rawQ ? findMatchingSnippets(a, rawQ, 1) : [];
        const titleHtml = rawQ ? highlightKeywordHtml(a.title || '无标题文章', rawQ) : escapeHtml(a.title || '无标题文章');
        const bodyHtml = rawQ && hits.length
          ? `<div class="doc-item-hit-snippet" style="margin-top:5px;">${hits[0].html}</div>`
          : `<div class="lib-card-summary">${formatSummaryHtml(summary)}</div>`;
        const badgeLabel = a.status === 'published' ? '长文' : a.status === 'archived' ? '归档' : '草稿';
        return `
          <div class="lib-card ${onBoard ? 'on-board' : ''}" draggable="true" data-lib-kind="article" data-lib-id="${escapeHtml(a.id)}">
            <div class="lib-card-top">
              <span class="wb-node-type ${a.status === 'published' ? '' : 'is-draft'}">${badgeLabel}</span>
              <button type="button" class="lib-add-btn" data-place-kind="article" data-place-id="${escapeHtml(a.id)}">${onBoard ? '定位' : '+ 放入'}</button>
            </div>
            <div class="lib-card-title">${titleHtml}</div>
            ${bodyHtml}
            <div class="lib-card-foot">
              <span>${formatDate(a.publishedAt || a.updatedAt)}</span>
              <span>${countWords(a.contentHtml)} 字</span>
            </div>
          </div>
        `;
      })
      .join('');
  } else {
    const items = allNotes.filter((n) => {
      if (!q) return true;
      return `${n.content || ''} ${n.tag || ''}`.toLowerCase().includes(q);
    });
    if (!items.length) {
      listEl.innerHTML = `<div class="library-empty">${q ? '没有匹配的碎念' : '还没有碎念'}</div>`;
      return;
    }
    listEl.innerHTML = items
      .map((n) => {
        const onBoard = placedNoteIds.has(n.id);
        return `
          <div class="lib-card ${onBoard ? 'on-board' : ''}" draggable="true" data-lib-kind="note" data-lib-id="${escapeHtml(n.id)}">
            <div class="lib-card-top">
              <span class="wb-node-type is-note">${n.tag ? `# ${escapeHtml(n.tag)}` : '碎念'}</span>
              <button type="button" class="lib-add-btn" data-place-kind="note" data-place-id="${escapeHtml(n.id)}">${onBoard ? '定位' : '+ 放入'}</button>
            </div>
            <div class="lib-card-summary" style="-webkit-line-clamp:3;color:var(--text-primary);">${formatSummaryHtml(n.content)}</div>
            <div class="lib-card-foot">
              <span>${formatRelativeDate(n.createdAt)}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  listEl.querySelectorAll('.lib-card').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData(
        'application/x-prism-card',
        JSON.stringify({ kind: card.dataset.libKind, refId: card.dataset.libId })
      );
      e.dataTransfer.effectAllowed = 'copy';
    });
  });

  listEl.querySelectorAll('[data-place-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      placeOrFocusCard(btn.dataset.placeKind, btn.dataset.placeId);
    });
  });
}

function focusWorldPoint(wx, wy) {
  const board = getActiveBoard();
  if (!board) return;
  const rect = viewportEl.getBoundingClientRect();
  board.viewport.x = Math.round(rect.width / 2 - wx * board.viewport.zoom);
  board.viewport.y = Math.round(rect.height / 2 - wy * board.viewport.zoom);
  applyViewportTransform();
}

function placeOrFocusCard(kind, refId, dropPos = null) {
  const board = getActiveBoard();
  if (!board) return;
  const existing = board.nodes.find((n) => n.kind === kind && n.refId === refId);
  if (existing && !dropPos) {
    clearSelection();
    selectedNodeIds.add(existing.id);
    focusWorldPoint(existing.x + (existing.w || 290) / 2, existing.y + 95);
    renderAll();
    showToast('已定位到画布上的这张卡片', 'info', 1400);
    return;
  }
  pushUndoSnapshot();
  const rect = viewportEl.getBoundingClientRect();
  const center = dropPos || screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const offset = (board.nodes.length % 5) * 24;
  const node = {
    id: uid('node'),
    kind,
    refId,
    x: Math.round(center.x - 145 + (dropPos ? 0 : offset)),
    y: Math.round(center.y - 80 + (dropPos ? 0 : offset)),
    w: kind === 'note' ? 260 : 300,
    tint: kind === 'note' ? 'amber' : 'sand',
    collapsed: false,
  };
  board.nodes.push(node);
  clearSelection();
  selectedNodeIds.add(node.id);
  renderAll();
  scheduleSave();
}

// ===== 渲染分组框（Section） =====
function getNodesInsideSection(board, sec) {
  return board.nodes.filter((n) => {
    const el = nodesLayer.querySelector(`[data-node-id="${CSS.escape(n.id)}"]`);
    const nw = n.w || 290;
    const nh = el ? el.offsetHeight : 180;
    const cx = n.x + nw / 2;
    const cy = n.y + nh / 2;
    return cx >= sec.x && cx <= sec.x + sec.w && cy >= sec.y && cy <= sec.y + sec.h;
  });
}

function renderSections() {
  const board = getActiveBoard();
  if (!board) return;
  sectionsLayer.innerHTML = board.sections
    .map((sec) => {
      const selected = selectedSectionId === sec.id;
      const count = getNodesInsideSection(board, sec).length;
      return `
        <div class="wb-section wb-sec-${escapeHtml(sec.tint || 'sand')} ${selected ? 'is-selected' : ''}"
          data-section-id="${escapeHtml(sec.id)}"
          style="left:${sec.x}px;top:${sec.y}px;width:${sec.w}px;height:${sec.h}px;">
          <div class="wb-section-head">
            <div class="wb-section-title" contenteditable="true" spellcheck="false" data-sec-title="${escapeHtml(sec.id)}">${escapeHtml(sec.title || '未命名分组')}</div>
            <span class="wb-section-count">${count} 张</span>
          </div>
          <div class="wb-port wb-port-top" data-port="top" data-owner-id="${escapeHtml(sec.id)}"></div>
          <div class="wb-port wb-port-right" data-port="right" data-owner-id="${escapeHtml(sec.id)}"></div>
          <div class="wb-port wb-port-bottom" data-port="bottom" data-owner-id="${escapeHtml(sec.id)}"></div>
          <div class="wb-port wb-port-left" data-port="left" data-owner-id="${escapeHtml(sec.id)}"></div>
          <div class="wb-resize-corner" data-sec-resize="${escapeHtml(sec.id)}" title="拖动调整分组框大小"></div>
        </div>
      `;
    })
    .join('');

  sectionsLayer.querySelectorAll('.wb-section').forEach((secEl) => {
    const secId = secEl.dataset.sectionId;
    const titleEl = secEl.querySelector('.wb-section-title');

    titleEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    titleEl.addEventListener('blur', () => {
      const sec = board.sections.find((s) => s.id === secId);
      if (sec) {
        const next = titleEl.textContent.trim() || '未命名分组';
        if (sec.title !== next) {
          sec.title = next;
          scheduleSave();
        }
      }
    });
    titleEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        titleEl.blur();
      }
    });

    // 拖动分组框（连同框内所有卡片一起平稳移动！）
    secEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.wb-port, .wb-resize-corner, .wb-section-title')) return;
      if (activeTool === 'pan' || spaceHeld) return;
      e.stopPropagation();
      clearSelection();
      selectedSectionId = secId;
      renderSelectionState();
      renderContextBar();

      const sec = board.sections.find((s) => s.id === secId);
      if (!sec) return;
      const enclosed = getNodesInsideSection(board, sec);
      const startWorld = screenToWorld(e.clientX, e.clientY);
      const origSec = { x: sec.x, y: sec.y };
      const origNodes = enclosed.map((n) => ({ node: n, x: n.x, y: n.y }));
      let moved = false;

      const onMove = (ev) => {
        const cur = screenToWorld(ev.clientX, ev.clientY);
        const dx = Math.round(cur.x - startWorld.x);
        const dy = Math.round(cur.y - startWorld.y);
        if (!moved && Math.hypot(dx, dy) > 2) {
          pushUndoSnapshot();
          moved = true;
        }
        if (!moved) return;
        sec.x = origSec.x + dx;
        sec.y = origSec.y + dy;
        secEl.style.left = `${sec.x}px`;
        secEl.style.top = `${sec.y}px`;
        origNodes.forEach(({ node, x, y }) => {
          node.x = x + dx;
          node.y = y + dy;
          const nEl = nodesLayer.querySelector(`[data-node-id="${CSS.escape(node.id)}"]`);
          if (nEl) {
            nEl.style.left = `${node.x}px`;
            nEl.style.top = `${node.y}px`;
          }
        });
        renderEdges();
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (moved) {
          renderSections();
          scheduleSave();
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    // 调整分组框尺寸
    const resizeEl = secEl.querySelector('.wb-resize-corner');
    resizeEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const sec = board.sections.find((s) => s.id === secId);
      if (!sec) return;
      pushUndoSnapshot();
      const startW = screenToWorld(e.clientX, e.clientY);
      const orig = { w: sec.w, h: sec.h };

      const onMove = (ev) => {
        const cur = screenToWorld(ev.clientX, ev.clientY);
        sec.w = Math.max(260, Math.round(orig.w + (cur.x - startW.x)));
        sec.h = Math.max(180, Math.round(orig.h + (cur.y - startW.y)));
        secEl.style.width = `${sec.w}px`;
        secEl.style.height = `${sec.h}px`;
        renderEdges();
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        renderSections();
        scheduleSave();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    bindPortHandlers(secEl);
  });
}

// ===== 渲染文章卡片 / 碎念卡片 / 便签卡片 =====
function renderNodes() {
  const board = getActiveBoard();
  if (!board) return;

  nodesLayer.innerHTML = board.nodes
    .map((node) => {
      const selected = selectedNodeIds.has(node.id);
      const tint = node.tint || 'sand';
      const w = node.w || 300;

      if (node.kind === 'text') {
        const fontSize = Number(node.fontSize) || 26;
        const color = node.color || '#332418';
        const bold = node.bold !== false;
        const tw = node.w || 360;
        return `
          <div class="wb-node wb-text-node ${selected ? 'is-selected' : ''}"
            data-node-id="${escapeHtml(node.id)}"
            style="left:${node.x}px;top:${node.y}px;width:${tw}px;">
            <div class="wb-text-drag-bar">
              <span class="wb-text-drag-grip">⋮⋮ 拖动文字</span>
              <button type="button" class="wb-mini-btn" data-remove-node="${escapeHtml(node.id)}" title="删除文字">✕</button>
            </div>
            <textarea class="wb-text-input" data-text-input="${escapeHtml(node.id)}" rows="1"
              style="font-size:${fontSize}px;color:${escapeHtml(color)};font-weight:${bold ? 700 : 500};"
              placeholder="输入标题或草稿文字…">${escapeHtml(node.text || '')}</textarea>
            <div class="wb-port wb-port-top" data-port="top" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-right" data-port="right" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-bottom" data-port="bottom" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-left" data-port="left" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-resize-corner" data-node-resize="${escapeHtml(node.id)}" title="拖动调整文字宽度"></div>
          </div>
        `;
      }

      if (node.kind === 'sticky') {
        return `
          <div class="wb-node wb-sticky wb-tint-${escapeHtml(tint)} ${selected ? 'is-selected' : ''}"
            data-node-id="${escapeHtml(node.id)}"
            style="left:${node.x}px;top:${node.y}px;width:${w}px;">
            <div class="wb-node-bar"></div>
            <div class="wb-node-inner">
              <div class="wb-node-meta-top">
                <span class="wb-node-type is-note">便签</span>
                <div class="wb-node-quick">
                  <button type="button" class="wb-mini-btn" data-remove-node="${escapeHtml(node.id)}" title="移除">✕</button>
                </div>
              </div>
              <textarea class="wb-sticky-textarea" data-sticky-input="${escapeHtml(node.id)}" placeholder="写下想法、问题或卡片间的推导关系…">${escapeHtml(node.text || '')}</textarea>
            </div>
            <div class="wb-port wb-port-top" data-port="top" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-right" data-port="right" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-bottom" data-port="bottom" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-left" data-port="left" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-resize-corner" data-node-resize="${escapeHtml(node.id)}" title="拖动调整卡片宽度"></div>
          </div>
        `;
      }

      if (node.kind === 'note') {
        const note = getNoteById(node.refId);
        const content = note ? note.content : '（该碎念已被删除）';
        const tag = note?.tag || '';
        return `
          <div class="wb-node wb-tint-${escapeHtml(tint)} ${selected ? 'is-selected' : ''}"
            data-node-id="${escapeHtml(node.id)}"
            style="left:${node.x}px;top:${node.y}px;width:${w}px;">
            <div class="wb-node-bar"></div>
            <div class="wb-node-inner">
              <div class="wb-node-meta-top">
                <div class="wb-node-badges">
                  <span class="wb-node-type is-note">碎念</span>
                  ${tag ? `<span class="wb-node-tag"># ${escapeHtml(tag)}</span>` : ''}
                </div>
                <div class="wb-node-quick">
                  <button type="button" class="wb-mini-btn" data-remove-node="${escapeHtml(node.id)}" title="移出白板">✕</button>
                </div>
              </div>
              <div class="wb-node-summary is-note-body">${formatSummaryHtml(content)}</div>
              <div class="wb-node-foot">
                <span>${note ? formatRelativeDate(note.createdAt) : ''}</span>
                <span>碎念卡片</span>
              </div>
            </div>
            <div class="wb-port wb-port-top" data-port="top" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-right" data-port="right" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-bottom" data-port="bottom" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-port wb-port-left" data-port="left" data-owner-id="${escapeHtml(node.id)}"></div>
            <div class="wb-resize-corner" data-node-resize="${escapeHtml(node.id)}" title="拖动调整卡片宽度"></div>
          </div>
        `;
      }

      // 文章卡片：可展开（标题 + 摘要） / 可收起（只剩标题）
      const art = getArticleById(node.refId);
      const title = art ? art.title || '无标题文章' : '（文章不存在或已删除）';
      const summary = art ? getArticleSummaryText(art) : '点击右上角 × 可移出白板';
      const tags = (art?.tags || []).slice(0, 2);
      const isPub = art?.status === 'published';
      const isArchived = art?.status === 'archived';
      const statusBadgeText = isPub ? '长文' : isArchived ? '归档' : '草稿';
      const collapsed = Boolean(node.collapsed);
      return `
        <article class="wb-node wb-tint-${escapeHtml(tint)} ${selected ? 'is-selected' : ''} ${collapsed ? 'is-collapsed' : ''}"
          data-node-id="${escapeHtml(node.id)}"
          style="left:${node.x}px;top:${node.y}px;width:${w}px;">
          <div class="wb-node-bar"></div>
          <div class="wb-node-inner">
            <div class="wb-node-meta-top">
              <div class="wb-node-badges">
                <span class="wb-node-type ${isPub ? '' : 'is-draft'}">${statusBadgeText}</span>
                ${tags.map((t) => `<span class="wb-node-tag">#${escapeHtml(t)}</span>`).join('')}
              </div>
              <div class="wb-node-quick">
                ${art ? `<button type="button" class="wb-mini-btn" data-preview-art="${escapeHtml(art.id)}" title="快速预览全文">👁</button>` : ''}
                ${art ? `<a class="wb-mini-btn" href="/studio.html?id=${encodeURIComponent(art.id)}" target="_blank" title="去编辑文章">✎</a>` : ''}
                <button type="button" class="wb-mini-btn" data-remove-node="${escapeHtml(node.id)}" title="移出白板（不删原文）">✕</button>
              </div>
            </div>
            <div class="wb-node-title-row">
              <h3 class="wb-node-title">${escapeHtml(title)}</h3>
              <button type="button" class="wb-collapse-btn" data-toggle-collapse="${escapeHtml(node.id)}" title="${collapsed ? '展开显示摘要' : '收起仅保留标题'}">
                ${collapsed ? '▸ 展开' : '▾ 收起'}
              </button>
            </div>
            <div class="wb-node-summary">${formatSummaryHtml(summary)}</div>
            <div class="wb-node-foot">
              <span>${art ? formatDate(art.publishedAt || art.updatedAt) : ''}</span>
              <span>${art ? `${countWords(art.contentHtml)} 字 · 双击快览` : ''}</span>
            </div>
          </div>
          <div class="wb-port wb-port-top" data-port="top" data-owner-id="${escapeHtml(node.id)}"></div>
          <div class="wb-port wb-port-right" data-port="right" data-owner-id="${escapeHtml(node.id)}"></div>
          <div class="wb-port wb-port-bottom" data-port="bottom" data-owner-id="${escapeHtml(node.id)}"></div>
          <div class="wb-port wb-port-left" data-port="left" data-owner-id="${escapeHtml(node.id)}"></div>
          <div class="wb-resize-corner" data-node-resize="${escapeHtml(node.id)}" title="拖动调整卡片宽度"></div>
        </article>
      `;
    })
    .join('');

  // 绑定卡片拖动、双击预览、便签编辑、调整宽度与连线锚点
  nodesLayer.querySelectorAll('.wb-node').forEach((nodeEl) => {
    const nodeId = nodeEl.dataset.nodeId;
    const nodeData = board.nodes.find((n) => n.id === nodeId);

    // 纯文字大标题 / 草稿输入（自动撑高 + 选中时显示字号/颜色条）
    const textTa = nodeEl.querySelector('.wb-text-input');
    if (textTa) {
      const autoResizeText = () => {
        textTa.style.height = 'auto';
        textTa.style.height = `${Math.max(44, textTa.scrollHeight)}px`;
      };
      autoResizeText();
      textTa.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (!selectedNodeIds.has(nodeId)) {
          clearSelection();
          selectedNodeIds.add(nodeId);
          renderSelectionState();
          renderContextBar();
        }
      });
      textTa.addEventListener('input', () => {
        if (nodeData) {
          nodeData.text = textTa.value;
          autoResizeText();
          renderEdges();
          scheduleSave();
        }
      });
    }

    // 展开 / 收起文章摘要切换
    nodeEl.querySelector('[data-toggle-collapse]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!nodeData) return;
      pushUndoSnapshot();
      nodeData.collapsed = !nodeData.collapsed;
      renderNodes();
      renderSections();
      renderEdges();
      renderContextBar();
      scheduleSave();
    });

    // 便签输入
    const ta = nodeEl.querySelector('.wb-sticky-textarea');
    if (ta) {
      ta.addEventListener('pointerdown', (e) => e.stopPropagation());
      ta.addEventListener('input', () => {
        if (nodeData) {
          nodeData.text = ta.value;
          ta.style.height = 'auto';
          ta.style.height = `${Math.max(86, ta.scrollHeight)}px`;
          renderEdges();
          scheduleSave();
        }
      });
    }

    // 快捷按钮
    nodeEl.querySelector('[data-remove-node]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      removeNodesByIds([nodeId]);
    });
    nodeEl.querySelector('[data-preview-art]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openArticlePreview(e.currentTarget.dataset.previewArt);
    });

    // 双击文章卡片打开全文快览
    nodeEl.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, a, textarea')) return;
      if (nodeData?.kind === 'article' && nodeData.refId) {
        openArticlePreview(nodeData.refId);
      }
    });

    // 拖动单张或多选卡片
    nodeEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.wb-port, .wb-resize-corner, button, a, textarea')) return;
      if (activeTool === 'pan' || spaceHeld) return;
      e.stopPropagation();

      if (e.shiftKey) {
        if (selectedNodeIds.has(nodeId)) selectedNodeIds.delete(nodeId);
        else selectedNodeIds.add(nodeId);
        selectedSectionId = null;
        selectedEdgeId = null;
      } else if (!selectedNodeIds.has(nodeId)) {
        clearSelection();
        selectedNodeIds.add(nodeId);
      }
      renderSelectionState();
      renderContextBar();

      const movingIds = selectedNodeIds.size ? [...selectedNodeIds] : [nodeId];
      const movingNodes = movingIds
        .map((id) => board.nodes.find((n) => n.id === id))
        .filter(Boolean);
      const startW = screenToWorld(e.clientX, e.clientY);
      const origPos = movingNodes.map((n) => ({ node: n, x: n.x, y: n.y }));
      let moved = false;

      const onMove = (ev) => {
        const cur = screenToWorld(ev.clientX, ev.clientY);
        const dx = Math.round(cur.x - startW.x);
        const dy = Math.round(cur.y - startW.y);
        if (!moved && Math.hypot(dx, dy) > 2) {
          pushUndoSnapshot();
          moved = true;
          movingIds.forEach((id) => {
            nodesLayer.querySelector(`[data-node-id="${CSS.escape(id)}"]`)?.classList.add('is-dragging');
          });
        }
        if (!moved) return;
        origPos.forEach(({ node, x, y }) => {
          node.x = x + dx;
          node.y = y + dy;
          const el = nodesLayer.querySelector(`[data-node-id="${CSS.escape(node.id)}"]`);
          if (el) {
            el.style.left = `${node.x}px`;
            el.style.top = `${node.y}px`;
          }
        });
        renderEdges();
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        movingIds.forEach((id) => {
          nodesLayer.querySelector(`[data-node-id="${CSS.escape(id)}"]`)?.classList.remove('is-dragging');
        });
        if (moved) {
          renderSections();
          scheduleSave();
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    // 调整卡片宽度
    const resizeEl = nodeEl.querySelector('.wb-resize-corner');
    resizeEl?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!nodeData) return;
      pushUndoSnapshot();
      const startW = screenToWorld(e.clientX, e.clientY);
      const origW = nodeData.w || 300;
      const onMove = (ev) => {
        const cur = screenToWorld(ev.clientX, ev.clientY);
        nodeData.w = Math.min(540, Math.max(220, Math.round(origW + (cur.x - startW.x))));
        nodeEl.style.width = `${nodeData.w}px`;
        renderEdges();
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        scheduleSave();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    bindPortHandlers(nodeEl);
  });
}

// ===== 锚点位置 & 丝滑贝塞尔曲线连线 =====
function getOwnerBox(ownerId) {
  const board = getActiveBoard();
  if (!board) return null;
  const node = board.nodes.find((n) => n.id === ownerId);
  if (node) {
    const el = nodesLayer.querySelector(`[data-node-id="${CSS.escape(node.id)}"]`);
    return { x: node.x, y: node.y, w: node.w || 300, h: el ? el.offsetHeight : 185 };
  }
  const sec = board.sections.find((s) => s.id === ownerId);
  if (sec) {
    return { x: sec.x, y: sec.y, w: sec.w, h: sec.h };
  }
  return null;
}

function getPortCoords(box, port) {
  if (port === 'top') return { x: box.x + box.w / 2, y: box.y };
  if (port === 'right') return { x: box.x + box.w, y: box.y + box.h / 2 };
  if (port === 'bottom') return { x: box.x + box.w / 2, y: box.y + box.h };
  return { x: box.x, y: box.y + box.h / 2 };
}

function portOffset(port, dist) {
  if (port === 'top') return { dx: 0, dy: -dist };
  if (port === 'right') return { dx: dist, dy: 0 };
  if (port === 'bottom') return { dx: 0, dy: dist };
  return { dx: -dist, dy: 0 };
}

function buildCurvePath(p1, port1, p2, port2) {
  const dist = Math.min(140, Math.max(46, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.36));
  const o1 = portOffset(port1, dist);
  const o2 = portOffset(port2, dist);
  const c1x = p1.x + o1.dx;
  const c1y = p1.y + o1.dy;
  const c2x = p2.x + o2.dx;
  const c2y = p2.y + o2.dy;
  const d = `M ${p1.x} ${p1.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  // 贝塞尔中点 t = 0.5
  const midX = 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x;
  const midY = 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y;
  return { d, midX, midY };
}

function bindPortHandlers(containerEl) {
  containerEl.querySelectorAll(':scope > .wb-port').forEach((portEl) => {
    portEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const board = getActiveBoard();
      if (!board) return;
      const fromId = portEl.dataset.ownerId;
      const fromPort = portEl.dataset.port;
      const fromBox = getOwnerBox(fromId);
      if (!fromBox) return;
      const p1 = getPortCoords(fromBox, fromPort);

      viewportEl.classList.add('is-connecting');
      draftEdgePath.hidden = false;

      const onMove = (ev) => {
        const cur = screenToWorld(ev.clientX, ev.clientY);
        const opp = fromPort === 'left' ? 'right' : fromPort === 'right' ? 'left' : fromPort === 'top' ? 'bottom' : 'top';
        const { d } = buildCurvePath(p1, fromPort, cur, opp);
        draftEdgePath.setAttribute('d', d);
      };

      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        viewportEl.classList.remove('is-connecting');
        draftEdgePath.hidden = true;
        draftEdgePath.setAttribute('d', '');

        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        const targetPortEl = hit?.closest?.('.wb-port');
        const targetNodeEl = hit?.closest?.('.wb-node, .wb-section');

        let toId = null;
        let toPort = 'left';
        if (targetPortEl) {
          toId = targetPortEl.dataset.ownerId;
          toPort = targetPortEl.dataset.port;
        } else if (targetNodeEl) {
          toId = targetNodeEl.dataset.nodeId || targetNodeEl.dataset.sectionId;
          const toBox = getOwnerBox(toId);
          if (toBox) {
            const cur = screenToWorld(ev.clientX, ev.clientY);
            const ports = ['top', 'right', 'bottom', 'left'];
            toPort = ports.reduce((best, p) => {
              const dBest = Math.hypot(getPortCoords(toBox, best).x - cur.x, getPortCoords(toBox, best).y - cur.y);
              const dCur = Math.hypot(getPortCoords(toBox, p).x - cur.x, getPortCoords(toBox, p).y - cur.y);
              return dCur < dBest ? p : best;
            }, 'left');
          }
        }

        if (toId && toId !== fromId) {
          pushUndoSnapshot();
          const newEdge = {
            id: uid('edge'),
            from: fromId,
            fromPort,
            to: toId,
            toPort,
            label: '',
            dashed: false,
          };
          board.edges.push(newEdge);
          clearSelection();
          selectedEdgeId = newEdge.id;
          renderEdges();
          renderContextBar();
          scheduleSave();
          showToast('关系连线已建立（双击连线可添加关系说明）', 'success', 2000);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });
}

function renderEdges() {
  const board = getActiveBoard();
  if (!board) return;
  const svgParts = [];
  const labelParts = [];

  board.edges.forEach((edge) => {
    const b1 = getOwnerBox(edge.from);
    const b2 = getOwnerBox(edge.to);
    if (!b1 || !b2) return;
    const p1 = getPortCoords(b1, edge.fromPort || 'right');
    const p2 = getPortCoords(b2, edge.toPort || 'left');
    const { d, midX, midY } = buildCurvePath(p1, edge.fromPort || 'right', p2, edge.toPort || 'left');
    const isSel = selectedEdgeId === edge.id;
    svgParts.push(`
      <g data-edge-id="${escapeHtml(edge.id)}">
        <path class="wb-edge-hit" d="${d}" data-edge-hit="${escapeHtml(edge.id)}"></path>
        <path class="wb-edge-path ${edge.dashed ? 'is-dashed' : ''} ${isSel ? 'is-selected' : ''}"
          d="${d}"
          marker-end="url(#${isSel ? 'prism-arrow-active' : 'prism-arrow'})"></path>
      </g>
    `);
    if (edge.label) {
      labelParts.push(`
        <div class="wb-edge-label ${isSel ? 'is-selected' : ''}"
          data-edge-label="${escapeHtml(edge.id)}"
          style="left:${midX}px;top:${midY}px;">${escapeHtml(edge.label)}</div>
      `);
    }
  });

  edgesGroup.innerHTML = svgParts.join('');
  edgeLabelsLayer.innerHTML = labelParts.join('');

  edgesGroup.querySelectorAll('[data-edge-hit]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      clearSelection();
      selectedEdgeId = el.dataset.edgeHit;
      renderEdges();
      renderContextBar();
    });
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      editEdgeLabel(el.dataset.edgeHit);
    });
  });

  edgeLabelsLayer.querySelectorAll('[data-edge-label]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      clearSelection();
      selectedEdgeId = el.dataset.edgeLabel;
      renderEdges();
      renderContextBar();
    });
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      editEdgeLabel(el.dataset.edgeLabel);
    });
  });
}

function editEdgeLabel(edgeId) {
  const board = getActiveBoard();
  const edge = board?.edges.find((e) => e.id === edgeId);
  if (!edge) return;
  const next = prompt('输入这两张卡片之间的关系词（如：推导、前置、对立、演化、落地）：', edge.label || '');
  if (next === null) return;
  pushUndoSnapshot();
  edge.label = next.trim().slice(0, 20);
  renderEdges();
  scheduleSave();
}

// ===== 选中态与顶部悬浮上下文操作条 =====
function clearSelection() {
  selectedNodeIds.clear();
  selectedSectionId = null;
  selectedEdgeId = null;
}

function renderSelectionState() {
  nodesLayer.querySelectorAll('.wb-node').forEach((el) => {
    el.classList.toggle('is-selected', selectedNodeIds.has(el.dataset.nodeId));
  });
  sectionsLayer.querySelectorAll('.wb-section').forEach((el) => {
    el.classList.toggle('is-selected', el.dataset.sectionId === selectedSectionId);
  });
  renderEdges();
}

function renderContextBar() {
  const board = getActiveBoard();
  if (!board) {
    contextBar.hidden = true;
    return;
  }

  // 1. 选中连线
  if (selectedEdgeId) {
    const edge = board.edges.find((e) => e.id === selectedEdgeId);
    if (!edge) {
      contextBar.hidden = true;
      return;
    }
    contextBar.hidden = false;
    contextBar.innerHTML = `
      <button type="button" class="bcb-btn" id="ctxEdgeLabel">✎ ${edge.label ? '改关系词' : '加关系词'}</button>
      <button type="button" class="bcb-btn" id="ctxEdgeDash">${edge.dashed ? '切换实线' : '切换虚线'}</button>
      <button type="button" class="bcb-btn" id="ctxEdgeReverse">⇄ 调转方向</button>
      <span class="bcb-sep"></span>
      <button type="button" class="bcb-btn danger" id="ctxEdgeDelete">删除连线</button>
    `;
    $('ctxEdgeLabel').addEventListener('click', () => editEdgeLabel(edge.id));
    $('ctxEdgeDash').addEventListener('click', () => {
      pushUndoSnapshot();
      edge.dashed = !edge.dashed;
      renderEdges();
      renderContextBar();
      scheduleSave();
    });
    $('ctxEdgeReverse').addEventListener('click', () => {
      pushUndoSnapshot();
      [edge.from, edge.to] = [edge.to, edge.from];
      [edge.fromPort, edge.toPort] = [edge.toPort, edge.fromPort];
      renderEdges();
      scheduleSave();
    });
    $('ctxEdgeDelete').addEventListener('click', () => {
      pushUndoSnapshot();
      board.edges = board.edges.filter((e) => e.id !== edge.id);
      selectedEdgeId = null;
      renderEdges();
      renderContextBar();
      scheduleSave();
    });
    return;
  }

  // 2. 选中分组框
  if (selectedSectionId) {
    const sec = board.sections.find((s) => s.id === selectedSectionId);
    if (!sec) {
      contextBar.hidden = true;
      return;
    }
    contextBar.hidden = false;
    contextBar.innerHTML = `
      <span style="padding:0 6px;opacity:.8;">分组色</span>
      ${TINT_OPTIONS.map(
        (t) => `<button type="button" class="bcb-dot ${sec.tint === t.id ? 'active' : ''}" data-sec-tint="${t.id}" style="background:${t.swatch};" title="${t.name}"></button>`
      ).join('')}
      <span class="bcb-sep"></span>
      <button type="button" class="bcb-btn danger" id="ctxDelSec">删除分组框</button>
    `;
    contextBar.querySelectorAll('[data-sec-tint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pushUndoSnapshot();
        sec.tint = btn.dataset.secTint;
        renderSections();
        renderContextBar();
        scheduleSave();
      });
    });
    $('ctxDelSec').addEventListener('click', () => {
      pushUndoSnapshot();
      board.sections = board.sections.filter((s) => s.id !== sec.id);
      board.edges = board.edges.filter((e) => e.from !== sec.id && e.to !== sec.id);
      selectedSectionId = null;
      renderAll();
      scheduleSave();
    });
    return;
  }

  // 3. 选中 1 张或多张卡片（区分纯文字节点 vs 文章/便签卡片）
  if (selectedNodeIds.size > 0) {
    const ids = [...selectedNodeIds];
    const nodes = ids.map((id) => board.nodes.find((n) => n.id === id)).filter(Boolean);

    // 单独选中纯文字大标题节点：展示专属字号、加粗与文字颜色条
    if (nodes.length === 1 && nodes[0].kind === 'text') {
      const tn = nodes[0];
      const curSize = Number(tn.fontSize) || 26;
      const curColor = tn.color || '#332418';
      const isBold = tn.bold !== false;
      contextBar.hidden = false;
      contextBar.innerHTML = `
        <span style="padding:0 5px;opacity:.8;">字号</span>
        ${TEXT_SIZE_OPTIONS.map(
          (s) => `<button type="button" class="bcb-btn ${curSize === s.px ? 'active' : ''}" data-txt-size="${s.px}" style="${curSize === s.px ? 'background:#8f5f3b;' : ''}">${s.label}</button>`
        ).join('')}
        <button type="button" class="bcb-btn" id="ctxTxtBold" style="${isBold ? 'background:#8f5f3b;' : ''}"><strong>B</strong></button>
        <span class="bcb-sep"></span>
        ${TEXT_INK_OPTIONS.map(
          (c) => `<button type="button" class="bcb-dot ${curColor === c.id ? 'active' : ''}" data-txt-color="${c.id}" style="background:${c.id};" title="${c.name}"></button>`
        ).join('')}
        <span class="bcb-sep"></span>
        <button type="button" class="bcb-btn danger" id="ctxRemoveNodes">删除文字</button>
      `;
      contextBar.querySelectorAll('[data-txt-size]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pushUndoSnapshot();
          tn.fontSize = Number(btn.dataset.txtSize);
          renderNodes();
          renderEdges();
          renderContextBar();
          scheduleSave();
        });
      });
      $('ctxTxtBold').addEventListener('click', () => {
        pushUndoSnapshot();
        tn.bold = tn.bold === false;
        renderNodes();
        renderContextBar();
        scheduleSave();
      });
      contextBar.querySelectorAll('[data-txt-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pushUndoSnapshot();
          tn.color = btn.dataset.txtColor;
          renderNodes();
          renderContextBar();
          scheduleSave();
        });
      });
      $('ctxRemoveNodes').addEventListener('click', () => removeNodesByIds(ids));
      return;
    }

    const curTint = nodes.length === 1 ? nodes[0].tint || 'sand' : '';
    const articleNodes = nodes.filter((n) => n.kind === 'article');
    const allCollapsed = articleNodes.length > 0 && articleNodes.every((n) => n.collapsed);
    contextBar.hidden = false;
    contextBar.innerHTML = `
      <span style="padding:0 6px;opacity:.8;">${nodes.length > 1 ? `已选 ${nodes.length} 张` : '卡片色'}</span>
      ${TINT_OPTIONS.map(
        (t) => `<button type="button" class="bcb-dot ${curTint === t.id ? 'active' : ''}" data-node-tint="${t.id}" style="background:${t.swatch};" title="${t.name}"></button>`
      ).join('')}
      <span class="bcb-sep"></span>
      ${articleNodes.length > 0 ? `<button type="button" class="bcb-btn" id="ctxToggleCollapse">${allCollapsed ? '▸ 展开摘要' : '▾ 仅显标题'}</button>` : ''}
      ${nodes.length >= 2 ? '<button type="button" class="bcb-btn" id="ctxGroupSelected">合成一个分组</button>' : ''}
      ${nodes.length >= 2 ? '<button type="button" class="bcb-btn" id="ctxAlignRow">横向排齐</button>' : ''}
      ${nodes.length >= 2 ? '<button type="button" class="bcb-btn" id="ctxAlignCol">纵向排齐</button>' : ''}
      ${nodes.length === 1 && nodes[0].kind === 'article' ? '<button type="button" class="bcb-btn" id="ctxPreviewCard">快览全文</button>' : ''}
      <button type="button" class="bcb-btn danger" id="ctxRemoveNodes">移出白板</button>
    `;
    contextBar.querySelectorAll('[data-node-tint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pushUndoSnapshot();
        nodes.forEach((n) => (n.tint = btn.dataset.nodeTint));
        renderNodes();
        renderContextBar();
        scheduleSave();
      });
    });
    $('ctxToggleCollapse')?.addEventListener('click', () => {
      pushUndoSnapshot();
      const nextState = !allCollapsed;
      articleNodes.forEach((n) => (n.collapsed = nextState));
      renderNodes();
      renderSections();
      renderEdges();
      renderContextBar();
      scheduleSave();
    });
    $('ctxGroupSelected')?.addEventListener('click', () => groupSelectedNodes());
    $('ctxAlignRow')?.addEventListener('click', () => alignSelectedNodes('row'));
    $('ctxAlignCol')?.addEventListener('click', () => alignSelectedNodes('col'));
    $('ctxPreviewCard')?.addEventListener('click', () => openArticlePreview(nodes[0].refId));
    $('ctxRemoveNodes')?.addEventListener('click', () => removeNodesByIds(ids));
    return;
  }

  contextBar.hidden = true;
}

function removeNodesByIds(ids) {
  const board = getActiveBoard();
  if (!board || !ids.length) return;
  const delSet = new Set(ids);
  pushUndoSnapshot();
  board.nodes = board.nodes.filter((n) => !delSet.has(n.id));
  board.edges = board.edges.filter((e) => !delSet.has(e.from) && !delSet.has(e.to));
  ids.forEach((id) => selectedNodeIds.delete(id));
  renderAll();
  scheduleSave();
}

function groupSelectedNodes() {
  const board = getActiveBoard();
  if (!board || selectedNodeIds.size < 2) return;
  const nodes = [...selectedNodeIds].map((id) => board.nodes.find((n) => n.id === id)).filter(Boolean);
  const title = prompt('给这个文章分组起个名字（如：三棱镜思考、五的结构、待深挖）：', '新建分组');
  if (title === null) return;
  pushUndoSnapshot();
  const minX = Math.min(...nodes.map((n) => n.x)) - 30;
  const minY = Math.min(...nodes.map((n) => n.y)) - 54;
  const maxX = Math.max(...nodes.map((n) => n.x + (n.w || 300))) + 30;
  const maxY = Math.max(
    ...nodes.map((n) => {
      const el = nodesLayer.querySelector(`[data-node-id="${CSS.escape(n.id)}"]`);
      return n.y + (el ? el.offsetHeight : 190);
    })
  ) + 32;
  const sec = {
    id: uid('sec'),
    title: title.trim() || '新建分组',
    x: Math.round(minX),
    y: Math.round(minY),
    w: Math.round(maxX - minX),
    h: Math.round(maxY - minY),
    tint: 'sand',
  };
  board.sections.push(sec);
  clearSelection();
  selectedSectionId = sec.id;
  renderAll();
  scheduleSave();
  showToast('已将选中卡片合为一个分组，拖动标题即可整组移动', 'success', 2200);
}

function alignSelectedNodes(dir) {
  const board = getActiveBoard();
  if (!board || selectedNodeIds.size < 2) return;
  const nodes = [...selectedNodeIds].map((id) => board.nodes.find((n) => n.id === id)).filter(Boolean);
  pushUndoSnapshot();
  if (dir === 'row') {
    nodes.sort((a, b) => a.x - b.x);
    const y0 = nodes[0].y;
    let curX = nodes[0].x;
    nodes.forEach((n) => {
      n.x = curX;
      n.y = y0;
      curX += (n.w || 300) + 38;
    });
  } else {
    nodes.sort((a, b) => a.y - b.y);
    const x0 = nodes[0].x;
    let curY = nodes[0].y;
    nodes.forEach((n) => {
      const el = nodesLayer.querySelector(`[data-node-id="${CSS.escape(n.id)}"]`);
      const h = el ? el.offsetHeight : 190;
      n.x = x0;
      n.y = curY;
      curY += h + 30;
    });
  }
  renderAll();
  scheduleSave();
}

function openArticlePreview(articleId) {
  const art = getArticleById(articleId);
  if (!art) return;
  $('previewModalTitle').textContent = art.title || '无标题文章';
  $('previewModalMeta').textContent = `${art.author || 'ANYING'} · ${formatDate(art.publishedAt || art.updatedAt)} · ${countWords(art.contentHtml)} 字`;
  $('previewReadBtn').href = getArticleUrl(art.id);
  $('previewEditBtn').href = `/studio.html?id=${encodeURIComponent(art.id)}`;
  const body = $('previewModalBody');
  body.setAttribute('data-theme', art.theme || 'warm-paper');
  body.innerHTML = sanitizeArticleHtml(art.contentHtml || '<p>暂无正文内容。</p>');
  $('cardPreviewModal').hidden = false;
}

function renderAll() {
  renderBoardSelect();
  renderLibrary();
  renderNodes();
  renderSections();
  renderEdges();
  renderContextBar();
  applyViewportTransform();
  const board = getActiveBoard();
  const emptyHint = $('boardEmptyHint');
  if (emptyHint && board) {
    emptyHint.hidden = board.nodes.length > 0 || board.sections.length > 0;
  }
}

// ===== 画布平移、双指/滚轮缩放、框选与拖拽放入 =====
function bindCanvasEvents() {
  const setTool = (tool) => {
    activeTool = tool;
    $('toolSelectBtn').classList.toggle('active', tool === 'select');
    $('toolPanBtn').classList.toggle('active', tool === 'pan');
    viewportEl.classList.toggle('mode-pan', tool === 'pan' || spaceHeld);
  };
  $('toolSelectBtn').addEventListener('click', () => setTool('select'));
  $('toolPanBtn').addEventListener('click', () => setTool('pan'));

  // 从左侧抽屉拖拽文章放到画布
  viewportEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  viewportEl.addEventListener('drop', (e) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('application/x-prism-card');
    if (!raw) return;
    try {
      const { kind, refId } = JSON.parse(raw);
      const pos = screenToWorld(e.clientX, e.clientY);
      placeOrFocusCard(kind, refId, pos);
    } catch {}
  });

  // 双击画布空白处直接添加一条便签
  viewportEl.addEventListener('dblclick', (e) => {
    if (e.target.closest('.wb-node, .wb-section, .wb-edge-label, .board-context-bar, .board-zoom-hud')) return;
    const pos = screenToWorld(e.clientX, e.clientY);
    addStickyAt(pos);
  });

  // 触控板滚轮平移 + 捏合缩放（ctrlKey）
  viewportEl.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const board = getActiveBoard();
      if (!board) return;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.004);
        zoomAtPoint(board.viewport.zoom * factor, e.clientX, e.clientY);
      } else {
        board.viewport.x -= e.deltaX;
        board.viewport.y -= e.deltaY;
        applyViewportTransform();
      }
    },
    { passive: false }
  );

  // Safari 触控板原生双指缩放
  let gestureStartZoom = 1;
  viewportEl.addEventListener(
    'gesturestart',
    (e) => {
      e.preventDefault();
      gestureStartZoom = getActiveBoard()?.viewport.zoom || 1;
    },
    { passive: false }
  );
  viewportEl.addEventListener(
    'gesturechange',
    (e) => {
      e.preventDefault();
      const rect = viewportEl.getBoundingClientRect();
      zoomAtPoint(gestureStartZoom * (e.scale || 1), rect.left + rect.width / 2, rect.top + rect.height / 2);
    },
    { passive: false }
  );

  // 画布空白处按住：抓手平移 OR 框选多张卡片
  viewportEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.wb-node, .wb-section, .wb-edge-label, .board-context-bar, .board-zoom-hud')) return;
    const board = getActiveBoard();
    if (!board) return;

    const wantPan = activeTool === 'pan' || spaceHeld || e.button === 1;
    if (wantPan) {
      viewportEl.classList.add('is-panning');
      const sx = e.clientX;
      const sy = e.clientY;
      const ox = board.viewport.x;
      const oy = board.viewport.y;
      const onMove = (ev) => {
        board.viewport.x = ox + (ev.clientX - sx);
        board.viewport.y = oy + (ev.clientY - sy);
        applyViewportTransform();
      };
      const onUp = () => {
        viewportEl.classList.remove('is-panning');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        scheduleSave();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // 框选模式
    clearSelection();
    renderSelectionState();
    renderContextBar();

    const rect = viewportEl.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    let dragging = false;

    const onMove = (ev) => {
      const cx = ev.clientX - rect.left;
      const cy = ev.clientY - rect.top;
      if (!dragging && Math.hypot(cx - sx, cy - sy) > 4) {
        dragging = true;
        marqueeEl.hidden = false;
      }
      if (!dragging) return;
      const left = Math.min(sx, cx);
      const top = Math.min(sy, cy);
      const width = Math.abs(cx - sx);
      const height = Math.abs(cy - sy);
      marqueeEl.style.left = `${left}px`;
      marqueeEl.style.top = `${top}px`;
      marqueeEl.style.width = `${width}px`;
      marqueeEl.style.height = `${height}px`;

      const p1 = screenToWorld(rect.left + left, rect.top + top);
      const p2 = screenToWorld(rect.left + left + width, rect.top + top + height);
      selectedNodeIds.clear();
      board.nodes.forEach((n) => {
        const el = nodesLayer.querySelector(`[data-node-id="${CSS.escape(n.id)}"]`);
        const nw = n.w || 300;
        const nh = el ? el.offsetHeight : 185;
        const overlap = n.x < p2.x && n.x + nw > p1.x && n.y < p2.y && n.y + nh > p1.y;
        if (overlap) selectedNodeIds.add(n.id);
      });
      renderSelectionState();
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      marqueeEl.hidden = true;
      renderContextBar();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  // 键盘快捷键（空格抓手、Delete 删除选中、Cmd+Z 撤销、V/H 切工具）
  window.addEventListener('keydown', (e) => {
    const typing = document.activeElement?.closest?.('input, textarea, [contenteditable="true"]');
    if (typing) return;

    if (e.code === 'Space' && !spaceHeld) {
      e.preventDefault();
      spaceHeld = true;
      viewportEl.classList.add('mode-pan');
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoBoard();
    } else if (e.key === 'v' || e.key === 'V') {
      setTool('select');
    } else if (e.key === 'h' || e.key === 'H') {
      setTool('pan');
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      const board = getActiveBoard();
      if (!board) return;
      if (selectedEdgeId) {
        pushUndoSnapshot();
        board.edges = board.edges.filter((ed) => ed.id !== selectedEdgeId);
        selectedEdgeId = null;
        renderEdges();
        renderContextBar();
        scheduleSave();
      } else if (selectedNodeIds.size) {
        removeNodesByIds([...selectedNodeIds]);
      } else if (selectedSectionId) {
        pushUndoSnapshot();
        board.sections = board.sections.filter((s) => s.id !== selectedSectionId);
        board.edges = board.edges.filter((ed) => ed.from !== selectedSectionId && ed.to !== selectedSectionId);
        selectedSectionId = null;
        renderAll();
        scheduleSave();
      }
    } else if (e.key === 'Escape') {
      if (!$('cardPreviewModal').hidden) $('cardPreviewModal').hidden = true;
      else {
        clearSelection();
        renderSelectionState();
        renderContextBar();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceHeld = false;
      viewportEl.classList.toggle('mode-pan', activeTool === 'pan');
    }
  });
}

function addTextAt(pos = null) {
  const board = getActiveBoard();
  if (!board) return;
  pushUndoSnapshot();
  const rect = viewportEl.getBoundingClientRect();
  const p = pos || screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const offset = (board.nodes.filter((n) => n.kind === 'text').length % 5) * 20;
  const node = {
    id: uid('text'),
    kind: 'text',
    x: Math.round(p.x - 160 + (pos ? 0 : offset)),
    y: Math.round(p.y - 28 + (pos ? 0 : offset)),
    w: 360,
    fontSize: 26,
    color: '#332418',
    bold: true,
    text: '',
  };
  board.nodes.push(node);
  clearSelection();
  selectedNodeIds.add(node.id);
  renderAll();
  scheduleSave();
  setTimeout(() => {
    nodesLayer.querySelector(`[data-text-input="${CSS.escape(node.id)}"]`)?.focus();
  }, 30);
}

function addStickyAt(pos = null) {
  const board = getActiveBoard();
  if (!board) return;
  pushUndoSnapshot();
  const rect = viewportEl.getBoundingClientRect();
  const p = pos || screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const node = {
    id: uid('sticky'),
    kind: 'sticky',
    x: Math.round(p.x - 130),
    y: Math.round(p.y - 60),
    w: 260,
    tint: 'amber',
    text: '',
  };
  board.nodes.push(node);
  clearSelection();
  selectedNodeIds.add(node.id);
  renderAll();
  scheduleSave();
  setTimeout(() => {
    nodesLayer.querySelector(`[data-sticky-input="${CSS.escape(node.id)}"]`)?.focus();
  }, 30);
}

function bindTopbarEvents() {
  $('toggleLibraryBtn').addEventListener('click', () => {
    $('boardLibrary').classList.toggle('collapsed');
  });

  document.querySelectorAll('.library-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeLibTab = btn.dataset.libTab;
      document.querySelectorAll('.library-tab').forEach((b) => b.classList.toggle('active', b === btn));
      renderLibrary();
    });
  });

  $('librarySearch').addEventListener('input', (e) => {
    libSearch = e.target.value;
    renderLibrary();
  });

  // 一键将所有未放置的文章平铺到画布
  $('placeAllArticlesBtn').addEventListener('click', () => {
    const board = getActiveBoard();
    if (!board) return;
    const existingIds = new Set(board.nodes.filter((n) => n.kind === 'article').map((n) => n.refId));
    const missing = allArticles.filter((a) => !existingIds.has(a.id));
    if (!missing.length) {
      showToast('全部文章都已经放在当前白板上了', 'info', 1800);
      fitBoardToView();
      return;
    }
    pushUndoSnapshot();
    const baseY = board.nodes.length ? Math.max(...board.nodes.map((n) => n.y)) + 260 : 120;
    const cols = 3;
    missing.forEach((art, idx) => {
      board.nodes.push({
        id: uid('node'),
        kind: 'article',
        refId: art.id,
        x: 100 + (idx % cols) * 350,
        y: baseY + Math.floor(idx / cols) * 250,
        w: 300,
        tint: 'sand',
      });
    });
    renderAll();
    fitBoardToView();
    scheduleSave();
    showToast(`已将 ${missing.length} 篇文章全部铺开到画布`, 'success', 2000);
  });

  $('addSectionBtn').addEventListener('click', () => {
    const board = getActiveBoard();
    if (!board) return;
    pushUndoSnapshot();
    const rect = viewportEl.getBoundingClientRect();
    const center = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const sec = {
      id: uid('sec'),
      title: '新建分组（双击改名）',
      x: Math.round(center.x - 220),
      y: Math.round(center.y - 140),
      w: 440,
      h: 280,
      tint: 'sand',
    };
    board.sections.push(sec);
    clearSelection();
    selectedSectionId = sec.id;
    renderAll();
    scheduleSave();
  });

  $('addTextBtn').addEventListener('click', () => addTextAt());
  $('addStickyBtn').addEventListener('click', () => addStickyAt());

  $('clearBoardBtn').addEventListener('click', () => {
    const board = getActiveBoard();
    if (!board || (!board.nodes.length && !board.sections.length)) {
      showToast('当前白板已经是空白的了', 'info', 1400);
      return;
    }
    if (!confirm('确定清空当前白板上的所有卡片、文字和分组吗？（不会删除任何原文文章）')) return;
    pushUndoSnapshot();
    board.sections = [];
    board.nodes = [];
    board.edges = [];
    clearSelection();
    renderAll();
    scheduleSave();
    showToast('已清空当前白板，现在可以从左侧按需放上文章', 'success', 1800);
  });

  $('autoLayoutBtn').addEventListener('click', () => {
    const board = getActiveBoard();
    if (!board || !board.nodes.length) return;
    pushUndoSnapshot();
    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(board.nodes.length))));
    board.nodes.forEach((n, idx) => {
      n.x = 120 + (idx % cols) * 360;
      n.y = 120 + Math.floor(idx / cols) * 260;
    });
    renderAll();
    fitBoardToView();
    scheduleSave();
    showToast('已按网格自动整理画布卡片', 'success', 1600);
  });

  $('undoBoardBtn').addEventListener('click', undoBoard);

  // 多白板切换、新建、重命名、删除
  $('boardSelect').addEventListener('change', (e) => {
    boardsState.activeBoardId = e.target.value;
    undoStack = [];
    clearSelection();
    renderAll();
    scheduleSave();
  });

  $('newBoardBtn').addEventListener('click', () => {
    const name = prompt('新建白板名称（如：五的结构推演、全年主题地图）：', `白板 ${boardsState.boards.length + 1}`);
    if (!name || !name.trim()) return;
    const b = {
      id: uid('board'),
      name: name.trim().slice(0, 40),
      viewport: { x: 80, y: 60, zoom: 1 },
      sections: [],
      nodes: [],
      edges: [],
    };
    boardsState.boards.push(b);
    boardsState.activeBoardId = b.id;
    undoStack = [];
    clearSelection();
    renderAll();
    scheduleSave();
    showToast(`已创建白板「${b.name}」`, 'success', 1600);
  });

  $('renameBoardBtn').addEventListener('click', () => {
    const b = getActiveBoard();
    if (!b) return;
    const next = prompt('重命名当前白板：', b.name);
    if (!next || !next.trim()) return;
    b.name = next.trim().slice(0, 40);
    renderBoardSelect();
    scheduleSave();
  });

  $('deleteBoardBtn').addEventListener('click', () => {
    if (boardsState.boards.length <= 1) return;
    const b = getActiveBoard();
    if (!b || !confirm(`确定删除白板「${b.name}」吗？（不会删除任何原文文章）`)) return;
    boardsState.boards = boardsState.boards.filter((x) => x.id !== b.id);
    boardsState.activeBoardId = boardsState.boards[0].id;
    undoStack = [];
    clearSelection();
    renderAll();
    scheduleSave();
  });

  // 缩放控制
  $('boardZoomInBtn').addEventListener('click', () => {
    const rect = viewportEl.getBoundingClientRect();
    zoomAtPoint((getActiveBoard()?.viewport.zoom || 1) + 0.12, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  $('boardZoomOutBtn').addEventListener('click', () => {
    const rect = viewportEl.getBoundingClientRect();
    zoomAtPoint((getActiveBoard()?.viewport.zoom || 1) - 0.12, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  $('boardZoomResetBtn').addEventListener('click', () => {
    const rect = viewportEl.getBoundingClientRect();
    zoomAtPoint(1, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });
  $('boardFitBtn').addEventListener('click', fitBoardToView);

  // 预览弹窗关闭
  const previewModal = $('cardPreviewModal');
  $('closePreviewModal').addEventListener('click', () => (previewModal.hidden = true));
  previewModal.addEventListener('click', (e) => {
    if (e.target === previewModal) previewModal.hidden = true;
  });

  // 登录弹窗
  $('closeBoardLogin').addEventListener('click', () => ($('boardLoginModal').hidden = true));
  $('cancelBoardLogin').addEventListener('click', () => ($('boardLoginModal').hidden = true));
  $('boardLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('boardLoginError').textContent = '';
    try {
      await loginAdmin($('boardLoginPassword').value);
      $('boardLoginModal').hidden = true;
      showToast('登录成功，正在保存白板…', 'success');
      scheduleSave();
    } catch (err) {
      $('boardLoginError').textContent = err.message || '密码不正确';
    }
  });
}

async function boot() {
  bindTopbarEvents();
  bindCanvasEvents();

  const settings = await fetchSettings();
  document.title = `关系白板 · ${settings.siteName || '三棱镜'}`;
  const info = getServerInfo();
  setSaveBadge(info.storageMode === 'cloud' ? '云端白板' : '本地预览模式');

  // 管理员已登录时同时加载草稿 + 已发布文章，未登录时加载已发布文章
  const articlesPromise = info.authenticated
    ? fetchArticles({ scope: 'all' }).catch(() => fetchArticles({ scope: 'published' }))
    : fetchArticles({ scope: 'published' });

  const [articles, notes, boardsRes] = await Promise.all([
    articlesPromise,
    fetchNotes().catch(() => []),
    fetchBoards().catch(() => getCachedBoards() || { activeBoardId: '', boards: [] }),
  ]);

  allArticles = articles || [];
  allNotes = notes || [];

  if (boardsRes && Array.isArray(boardsRes.boards) && boardsRes.boards.length) {
    boardsState = {
      activeBoardId: boardsRes.activeBoardId || boardsRes.boards[0].id,
      boards: boardsRes.boards,
    };
  } else {
    const starter = createStarterBoard();
    boardsState = { activeBoardId: starter.id, boards: [starter] };
  }

  renderAll();
  setTimeout(fitBoardToView, 40);
}

boot();
