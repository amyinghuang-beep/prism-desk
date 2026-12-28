import {
  fetchSettings,
  fetchNotes,
  flushPendingSync,
  getPendingSyncSummary,
  subscribeLiveSync,
  getCachedSettings,
  getCachedNotes,
  addNote,
  updateNoteContent,
  togglePinNote,
  deleteNote,
  loginAdmin,
  logoutAdmin,
  getServerInfo,
  showToast,
} from './api.js?v=20261228';
import { escapeHtml, formatDate, formatRelativeDate } from './themes.js';
import { initFontZoom } from './font-zoom.js';

const $ = (id) => document.getElementById(id);

let allNotes = [];
let editingNoteId = null;
let searchQuery = '';

function renderQuickTags() {
  const existing = [...new Set(allNotes.map((n) => n.tag).filter(Boolean))];
  const defaults = ['闪念', '观察', '阅读', '摘录'];
  const merged = [...new Set([...existing, ...defaults])].slice(0, 6);
  const box = $('quickTagChips');
  box.innerHTML = merged
    .map((t) => `<button type="button" class="quick-tag-btn" data-qtag="${escapeHtml(t)}"># ${escapeHtml(t)}</button>`)
    .join('');
  box.querySelectorAll('.quick-tag-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('studioNoteTag').value = btn.dataset.qtag;
      $('studioNoteContent').focus();
    });
  });
}

function setEditMode(note = null) {
  if (note) {
    editingNoteId = note.id;
    $('composeModeTitle').textContent = '编辑碎念';
    $('submitStudioNoteBtn').textContent = '保存修改';
    $('cancelEditNoteBtn').hidden = false;
    $('studioNoteContent').value = note.content || '';
    $('studioNoteTag').value = note.tag || '';
    $('noteCharCount').textContent = `${$('studioNoteContent').value.length} / 1000`;
    $('studioNoteContent').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    editingNoteId = null;
    $('composeModeTitle').textContent = '写一条新碎念';
    $('submitStudioNoteBtn').textContent = '发布碎念';
    $('cancelEditNoteBtn').hidden = true;
    $('studioNoteContent').value = '';
    $('studioNoteTag').value = '';
    $('noteCharCount').textContent = '0 / 1000';
  }
  renderArchiveList();
}

function renderArchiveList() {
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? allNotes.filter((n) => `${n.content || ''} ${n.tag || ''}`.toLowerCase().includes(q))
    : allNotes;

  $('archiveNoteCount').textContent = allNotes.length;
  const listEl = $('notesArchiveList');
  if (!filtered.length) {
    listEl.innerHTML = `<div class="notes-empty">${q ? '没有找到匹配的碎念。' : '还没有碎念，在上方写下第一条吧。'}</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(
      (n) => `
      <article class="archive-note-item ${n.pinned ? 'pinned' : ''} ${editingNoteId === n.id ? 'editing' : ''}">
        <div class="archive-note-top">
          <div class="archive-note-meta">
            ${n._pendingSync ? '<span class="pill pill-amber">待同步</span>' : ''}
            ${n.pinned ? '<span class="pill pill-green">置顶</span>' : ''}
            ${n.tag ? `<span class="note-tag-pill"># ${escapeHtml(n.tag)}</span>` : ''}
            <span title="${formatDate(n.createdAt, true)}">${formatRelativeDate(n.createdAt)}</span>
          </div>
          <div class="archive-note-actions">
            <button type="button" class="btn btn-sm btn-ghost" data-edit-note="${escapeHtml(n.id)}">编辑</button>
            <button type="button" class="btn btn-sm btn-ghost" data-pin-note="${escapeHtml(n.id)}">${n.pinned ? '取消置顶' : '置顶'}</button>
            <button type="button" class="btn btn-sm btn-danger" data-del-note="${escapeHtml(n.id)}">删除</button>
          </div>
        </div>
        <div class="archive-note-body">${escapeHtml(n.content)}</div>
      </article>
    `
    )
    .join('');

  listEl.querySelectorAll('[data-edit-note]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = allNotes.find((n) => n.id === btn.dataset.editNote);
      if (target) setEditMode(target);
    });
  });

  listEl.querySelectorAll('[data-pin-note]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        allNotes = await togglePinNote(btn.dataset.pinNote);
        renderArchiveList();
        showToast('已更新置顶状态', 'success', 1400);
      } catch (err) {
        if (err.status === 401) openLoginModal();
        else showToast(err.message || '操作失败', 'error');
      }
    });
  });

  listEl.querySelectorAll('[data-del-note]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('确定删除这条碎念吗？')) return;
      try {
        const id = btn.dataset.delNote;
        allNotes = await deleteNote(id);
        if (editingNoteId === id) setEditMode(null);
        renderQuickTags();
        renderArchiveList();
        showToast('碎念已删除', 'success', 1400);
      } catch (err) {
        if (err.status === 401) openLoginModal();
        else showToast(err.message || '删除失败', 'error');
      }
    });
  });
}

function openLoginModal() {
  $('notesLoginError').textContent = '';
  $('notesLoginPassword').value = '';
  $('notesLoginModal').hidden = false;
  setTimeout(() => $('notesLoginPassword').focus(), 60);
}

function updateNotesSyncBadge() {
  const badge = $('notesSyncStatus');
  if (!badge) return;
  const info = getServerInfo();
  const pending = getPendingSyncSummary();
  if (pending.notes > 0) {
    badge.textContent = info.offline
      ? `本机暂存 ${pending.notes} 条，连网后自动同步`
      : `正在补传 ${pending.notes} 条本机碎念…`;
    badge.className = 'pill pill-amber';
  } else if (info.offline) {
    badge.textContent = '网络波动 · 点击重试';
    badge.className = 'pill pill-amber';
  } else if (info.storageMode === 'cloud') {
    badge.textContent = info.storageLabel ? `${info.storageLabel} 已同步` : '云端已同步';
    badge.className = 'pill pill-green';
  } else {
    badge.textContent = '本地预览';
    badge.className = 'pill pill-gray';
  }
}

async function loadData({ manual = false, skipCache = false } = {}) {
  // 0ms 秒开缓存
  if (!skipCache) {
    const cSettings = getCachedSettings();
    const cNotes = getCachedNotes();
    if (cNotes) {
      if (cSettings) {
        document.title = `写碎念 · ${cSettings.siteName}`;
        $('notesSiteName').textContent = cSettings.siteName;
      }
      allNotes = cNotes;
      renderQuickTags();
      renderArchiveList();
      updateNotesSyncBadge();
    }
  }

  // 先自动把任何本机未上传/旧版弱网暂存的碎念无损合并到腾讯云 COS
  await flushPendingSync({ silent: false }).catch(() => null);
  const [settings, notes] = await Promise.all([fetchSettings(), fetchNotes()]);
  document.title = `写碎念 · ${settings.siteName}`;
  $('notesSiteName').textContent = settings.siteName;
  allNotes = notes;
  const info = getServerInfo();
  $('notesLogoutBtn').hidden = !(info.authRequired && info.authenticated);
  renderQuickTags();
  renderArchiveList();
  updateNotesSyncBadge();
  if (manual) showToast('已同步云端最新碎念', 'success', 1500);
}

function bindEvents() {
  const textarea = $('studioNoteContent');
  textarea.addEventListener('input', () => {
    $('noteCharCount').textContent = `${textarea.value.length} / 1000`;
  });

  const submitForm = async () => {
    const content = textarea.value.trim();
    const tag = $('studioNoteTag').value.trim();
    if (!content) return;
    try {
      if (editingNoteId) {
        allNotes = await updateNoteContent(editingNoteId, { content, tag });
        showToast('碎念修改已同步到云端', 'success', 1600);
      } else {
        const nextNotes = await addNote({ content, tag });
        allNotes = nextNotes;
        if (nextNotes._offlineQueued) {
          showToast('网络波动，已暂存本机，连网后会自动同步到云端', 'info', 3400);
        } else {
          showToast('碎念已实时同步到云端与首页', 'success', 1800);
        }
      }
      setEditMode(null);
      renderQuickTags();
      renderArchiveList();
      updateNotesSyncBadge();
    } catch (err) {
      if (err.status === 401) openLoginModal();
      else showToast(err.message || '保存失败', 'error');
    }
  };

  $('noteStudioForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitForm();
  });

  textarea.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitForm();
    }
  });

  $('cancelEditNoteBtn').addEventListener('click', () => setEditMode(null));

  $('notesArchiveSearch').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderArchiveList();
  });

  $('notesLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('notesLoginError').textContent = '';
    try {
      await loginAdmin($('notesLoginPassword').value);
      $('notesLoginModal').hidden = true;
      $('notesLogoutBtn').hidden = false;
      showToast('登录成功', 'success');
      await loadData();
      textarea.focus();
    } catch (err) {
      $('notesLoginError').textContent = err.message || '密码不正确';
    }
  });

  $('notesSyncStatus')?.addEventListener('click', () => {
    loadData({ manual: true, skipCache: true });
  });

  $('notesLogoutBtn').addEventListener('click', async () => {
    await logoutAdmin();
    showToast('已退出登录', 'info');
    openLoginModal();
  });
}

async function boot() {
  initFontZoom();
  bindEvents();
  subscribeLiveSync(() => {
    if (!$('notesLoginModal').hidden) return;
    return loadData({ manual: false, skipCache: true });
  }, { intervalMs: 25000 });
  await fetchSettings();
  const info = getServerInfo();
  if (info.authRequired && !info.authenticated && !info.offline) {
    openLoginModal();
    return;
  }
  await loadData();
  $('studioNoteContent').focus();
}

boot();
