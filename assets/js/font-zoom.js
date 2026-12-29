// 全局文字缩放 + 页面整体缩放控制（支持触控板捏合、双指缩放、快捷键与常驻「缩放」按钮面板）

const FONT_STORAGE_KEY = 'inkpress_font_scale_v1';
const PAGE_STORAGE_KEY = 'inkpress_page_zoom_v1';
const MODE_STORAGE_KEY = 'inkpress_zoom_mode_v1'; // 'font' | 'page'

const MIN_FONT = 0.75;
const MAX_FONT = 1.85;
const MIN_PAGE = 0.7;
const MAX_PAGE = 1.5;

let currentFontScale = 1;
let currentPageZoom = 1;
let zoomMode = 'font'; // 'font'（仅文字）| 'page'（整个页面）

let hudEl = null;
let hudTimer = null;
let widgetEl = null;
let panelEl = null;
let saveTimer = null;
let initialized = false;

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function roundScale(val) {
  return Math.round(val * 100) / 100;
}

function isNativeViewportZoomed() {
  return Boolean(window.visualViewport && window.visualViewport.scale > 1.03);
}

function resetNativeViewportZoom() {
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  const orig = meta.getAttribute('content') || 'width=device-width, initial-scale=1.0, viewport-fit=cover';
  // 临时锁定 maximum-scale=1 让 Safari / iOS 立即把误放大的原生视口弹回 100%，随后恢复原配置
  meta.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover');
  setTimeout(() => {
    meta.setAttribute('content', orig);
    updateWidgetUi();
  }, 180);
}

function schedulePersist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(FONT_STORAGE_KEY, String(currentFontScale));
      localStorage.setItem(PAGE_STORAGE_KEY, String(currentPageZoom));
      localStorage.setItem(MODE_STORAGE_KEY, zoomMode);
    } catch {}
  }, 150);
}

function applyFontScale(scale, { showHud = false, persist = true } = {}) {
  const next = roundScale(clamp(scale, MIN_FONT, MAX_FONT));
  if (next === currentFontScale && !showHud) return;
  currentFontScale = next;
  document.documentElement.style.setProperty('--font-scale', String(currentFontScale));
  window.dispatchEvent(new CustomEvent('inkpress:fontscale', { detail: { scale: currentFontScale } }));
  if (persist) schedulePersist();
  updateWidgetUi();
  if (showHud) renderHud('font');
}

function applyPageZoom(zoom, { showHud = false, persist = true } = {}) {
  const next = roundScale(clamp(zoom, MIN_PAGE, MAX_PAGE));
  if (next === currentPageZoom && !showHud) return;
  currentPageZoom = next;
  if (Math.abs(currentPageZoom - 1) < 0.005) {
    currentPageZoom = 1;
    document.documentElement.style.removeProperty('zoom');
  } else {
    document.documentElement.style.zoom = String(currentPageZoom);
  }
  window.dispatchEvent(new CustomEvent('inkpress:pagezoom', { detail: { zoom: currentPageZoom } }));
  if (persist) schedulePersist();
  updateWidgetUi();
  if (showHud) renderHud('page');
}

function setZoomMode(nextMode, { showHud = false } = {}) {
  zoomMode = nextMode === 'page' ? 'page' : 'font';
  schedulePersist();
  updateWidgetUi();
  if (showHud) renderHud(zoomMode);
}

function applyActiveScale(deltaOrTarget, { isAbsolute = false, showHud = true } = {}) {
  if (zoomMode === 'page') {
    const next = isAbsolute ? deltaOrTarget : currentPageZoom + deltaOrTarget;
    applyPageZoom(next, { showHud });
  } else {
    const next = isAbsolute ? deltaOrTarget : currentFontScale + deltaOrTarget;
    applyFontScale(next, { showHud });
  }
}

function ensureHud() {
  if (hudEl) return hudEl;
  hudEl = document.createElement('div');
  hudEl.className = 'font-zoom-hud';
  hudEl.setAttribute('role', 'status');
  hudEl.setAttribute('aria-live', 'polite');
  hudEl.hidden = true;
  hudEl.innerHTML = `
    <button type="button" class="font-zoom-btn" data-hud-step="-0.1" title="缩小">−</button>
    <button type="button" class="font-zoom-val" data-hud-reset="1" title="点击恢复 100%">文字 100%</button>
    <button type="button" class="font-zoom-btn" data-hud-step="0.1" title="放大">+</button>
    <span class="font-zoom-sep"></span>
    <button type="button" class="font-zoom-mode-btn" data-hud-toggle-mode="1" title="切换缩放对象（文字 / 整个页面）">切到页面</button>
  `;
  hudEl.addEventListener('mousedown', (e) => e.preventDefault());
  hudEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') e.preventDefault();
  });
  hudEl.addEventListener('click', (e) => {
    const stepBtn = e.target.closest('[data-hud-step]');
    const resetBtn = e.target.closest('[data-hud-reset]');
    const modeBtn = e.target.closest('[data-hud-toggle-mode]');
    if (stepBtn) {
      applyActiveScale(Number(stepBtn.dataset.hudStep), { isAbsolute: false, showHud: true });
    } else if (resetBtn) {
      if (zoomMode === 'page') {
        applyPageZoom(1, { showHud: true });
        resetNativeViewportZoom();
      } else {
        applyFontScale(1, { showHud: true });
      }
    } else if (modeBtn) {
      setZoomMode(zoomMode === 'font' ? 'page' : 'font', { showHud: true });
    }
  });
  document.body.appendChild(hudEl);
  return hudEl;
}

function renderHud(target = zoomMode) {
  const el = ensureHud();
  const valBtn = el.querySelector('.font-zoom-val');
  const modeBtn = el.querySelector('.font-zoom-mode-btn');
  if (valBtn) {
    valBtn.textContent =
      target === 'page'
        ? `页面 ${Math.round(currentPageZoom * 100)}%`
        : `文字 ${Math.round(currentFontScale * 100)}%`;
  }
  if (modeBtn) {
    modeBtn.textContent = zoomMode === 'page' ? '切到文字' : '切到页面';
  }
  el.hidden = false;
  el.classList.add('visible');
  if (hudTimer) clearTimeout(hudTimer);
  hudTimer = setTimeout(() => {
    el.classList.remove('visible');
    setTimeout(() => {
      if (!el.classList.contains('visible')) el.hidden = true;
    }, 220);
  }, 2200);
}

// ===== 常驻左下角「页面缩放 / 文字缩放」小按钮与弹出面板 =====
function ensureZoomWidget() {
  if (widgetEl) return widgetEl;
  widgetEl = document.createElement('div');
  widgetEl.className = 'page-zoom-widget';
  widgetEl.innerHTML = `
    <button type="button" class="page-zoom-fab" id="pageZoomFab" title="页面缩放与文字缩放控制">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        <line x1="11" y1="8" x2="11" y2="14"></line>
        <line x1="8" y1="11" x2="14" y2="11"></line>
      </svg>
      <span id="pageZoomFabLabel">缩放</span>
    </button>
    <div class="page-zoom-panel" id="pageZoomPanel" hidden>
      <div class="pzp-header">
        <span class="pzp-title">页面与文字缩放</span>
        <button type="button" class="pzp-reset-all" data-pzp-reset-all="1">全部复原</button>
      </div>

      <div class="pzp-row">
        <span class="pzp-label">整个页面</span>
        <div class="pzp-stepper">
          <button type="button" class="pzp-btn" data-pzp-page="-0.1" title="缩小整个页面">−</button>
          <button type="button" class="pzp-val" id="pzpPageVal" data-pzp-page-reset="1" title="点击复原页面 100%">100%</button>
          <button type="button" class="pzp-btn" data-pzp-page="0.1" title="放大整个页面">+</button>
        </div>
      </div>

      <div class="pzp-row">
        <span class="pzp-label">仅文字大小</span>
        <div class="pzp-stepper">
          <button type="button" class="pzp-btn" data-pzp-font="-0.1" title="缩小文字">A-</button>
          <button type="button" class="pzp-val" id="pzpFontVal" data-pzp-font-reset="1" title="点击复原文字 100%">100%</button>
          <button type="button" class="pzp-btn" data-pzp-font="0.1" title="放大文字">A+</button>
        </div>
      </div>

      <div class="pzp-mode-row">
        <span class="pzp-mode-label">双指 / ⌘± 缩放</span>
        <div class="pzp-mode-switch" role="radiogroup" aria-label="默认缩放对象">
          <button type="button" class="pzp-mode-opt" data-pzp-mode="font">文字</button>
          <button type="button" class="pzp-mode-opt" data-pzp-mode="page">整个页面</button>
        </div>
      </div>
    </div>
  `;

  // 防止点击缩放控制面板时打断编辑器输入焦点
  widgetEl.addEventListener('mousedown', (e) => e.preventDefault());

  const fab = widgetEl.querySelector('#pageZoomFab');
  panelEl = widgetEl.querySelector('#pageZoomPanel');

  fab.addEventListener('click', (e) => {
    e.stopPropagation();
    panelEl.hidden = !panelEl.hidden;
    updateWidgetUi();
  });

  panelEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const pageStep = e.target.closest('[data-pzp-page]');
    const pageReset = e.target.closest('[data-pzp-page-reset]');
    const fontStep = e.target.closest('[data-pzp-font]');
    const fontReset = e.target.closest('[data-pzp-font-reset]');
    const resetAll = e.target.closest('[data-pzp-reset-all]');
    const modeBtn = e.target.closest('[data-pzp-mode]');

    if (pageStep) {
      applyPageZoom(currentPageZoom + Number(pageStep.dataset.pzpPage), { showHud: false });
    } else if (pageReset) {
      applyPageZoom(1, { showHud: false });
      resetNativeViewportZoom();
    } else if (fontStep) {
      applyFontScale(currentFontScale + Number(fontStep.dataset.pzpFont), { showHud: false });
    } else if (fontReset) {
      applyFontScale(1, { showHud: false });
    } else if (resetAll) {
      applyPageZoom(1, { showHud: false });
      applyFontScale(1, { showHud: false });
      resetNativeViewportZoom();
    } else if (modeBtn) {
      setZoomMode(modeBtn.dataset.pzpMode, { showHud: false });
    }
  });

  document.addEventListener('click', (e) => {
    if (panelEl && !panelEl.hidden && !e.target.closest('.page-zoom-widget')) {
      panelEl.hidden = true;
    }
  });

  document.body.appendChild(widgetEl);
  updateWidgetUi();
  return widgetEl;
}

function updateWidgetUi() {
  if (!widgetEl) return;
  const fabLabel = widgetEl.querySelector('#pageZoomFabLabel');
  const fab = widgetEl.querySelector('#pageZoomFab');
  const pageVal = widgetEl.querySelector('#pzpPageVal');
  const fontVal = widgetEl.querySelector('#pzpFontVal');

  const pagePct = Math.round(currentPageZoom * 100);
  const fontPct = Math.round(currentFontScale * 100);
  const nativeZoomed = isNativeViewportZoomed();

  if (pageVal) pageVal.textContent = nativeZoomed ? '已放大(复原)' : `${pagePct}%`;
  if (fontVal) fontVal.textContent = `${fontPct}%`;

  if (fabLabel) {
    if (nativeZoomed) {
      fabLabel.textContent = '复原页面';
    } else if (pagePct !== 100) {
      fabLabel.textContent = `页面 ${pagePct}%`;
    } else if (fontPct !== 100) {
      fabLabel.textContent = `字 ${fontPct}%`;
    } else {
      fabLabel.textContent = '缩放';
    }
  }
  if (fab) {
    fab.classList.toggle('is-zoomed', nativeZoomed || pagePct !== 100 || fontPct !== 100);
  }
  widgetEl.querySelectorAll('[data-pzp-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.pzpMode === zoomMode);
  });
}

export function getFontScale() {
  return currentFontScale;
}

export function setFontScale(scale, showHud = true) {
  applyFontScale(scale, { showHud });
}

export function stepFontScale(delta, showHud = true) {
  applyFontScale(currentFontScale + delta, { showHud });
}

export function getPageZoom() {
  return currentPageZoom;
}

export function setPageZoom(zoom, showHud = true) {
  applyPageZoom(zoom, { showHud });
}

export function initFontZoom() {
  if (initialized) return;
  initialized = true;

  // 恢复上次记忆的字号比例、页面缩放比例与默认缩放模式
  try {
    const savedMode = localStorage.getItem(MODE_STORAGE_KEY);
    if (savedMode === 'page' || savedMode === 'font') zoomMode = savedMode;
    const savedFont = parseFloat(localStorage.getItem(FONT_STORAGE_KEY) || '1');
    if (Number.isFinite(savedFont)) {
      applyFontScale(savedFont, { showHud: false, persist: false });
    }
    const savedPage = parseFloat(localStorage.getItem(PAGE_STORAGE_KEY) || '1');
    if (Number.isFinite(savedPage)) {
      applyPageZoom(savedPage, { showHud: false, persist: false });
    }
  } catch {}

  ensureZoomWidget();

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateWidgetUi);
  }

  let gestureActive = false;
  let gestureStartVal = 1;
  let lastGestureTs = 0;

  // 1. Mac 触控板双指捏合 / Ctrl+滚轮
  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      // 如果浏览器原生视口已经被误放大了，且用户正在缩小（deltaY > 0），放行给浏览器原生缩回 100%，绝不卡死！
      if (isNativeViewportZoomed() && e.deltaY > 0) return;
      e.preventDefault();
      if (gestureActive || Date.now() - lastGestureTs < 120) return;
      const rawDelta = -e.deltaY * 0.005;
      const smoothDelta = clamp(rawDelta, -0.08, 0.08);
      if (Math.abs(smoothDelta) < 0.002) return;
      applyActiveScale(smoothDelta, { isAbsolute: false, showHud: true });
    },
    { passive: false }
  );

  // 2. Safari（macOS 触控板 & iOS 屏幕双指）原生手势事件
  window.addEventListener(
    'gesturestart',
    (e) => {
      if (isNativeViewportZoomed()) return;
      e.preventDefault();
      gestureActive = true;
      lastGestureTs = Date.now();
      gestureStartVal = zoomMode === 'page' ? currentPageZoom : currentFontScale;
    },
    { passive: false }
  );

  window.addEventListener(
    'gesturechange',
    (e) => {
      if (!gestureActive) return;
      e.preventDefault();
      lastGestureTs = Date.now();
      applyActiveScale(gestureStartVal * (e.scale || 1), { isAbsolute: true, showHud: true });
    },
    { passive: false }
  );

  window.addEventListener('gestureend', () => {
    gestureActive = false;
    lastGestureTs = Date.now();
  });

  // 3. 手机 / 平板触摸屏双指捏合（若原生视口已放大则放行让用户自然缩回）
  let touchStartDist = 0;
  let touchStartVal = 1;

  const getTouchDist = (touches) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  window.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2 && !isNativeViewportZoomed()) {
        touchStartDist = getTouchDist(e.touches);
        touchStartVal = zoomMode === 'page' ? currentPageZoom : currentFontScale;
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      if (gestureActive || isNativeViewportZoomed()) return;
      if (e.touches.length === 2 && touchStartDist > 16) {
        e.preventDefault();
        const dist = getTouchDist(e.touches);
        const ratio = dist / touchStartDist;
        applyActiveScale(touchStartVal * ratio, { isAbsolute: true, showHud: true });
      }
    },
    { passive: false }
  );

  window.addEventListener(
    'touchend',
    (e) => {
      if (e.touches.length < 2) {
        touchStartDist = 0;
      }
    },
    { passive: true }
  );

  // 4. 键盘快捷键：Cmd/Ctrl + (+ / - / 0) 按当前模式缩放；Cmd/Ctrl + 0 同时复原页面与文字！
  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const code = e.code;
    if (e.key === '=' || e.key === '+' || code === 'Equal' || code === 'NumpadAdd') {
      e.preventDefault();
      applyActiveScale(0.1, { isAbsolute: false, showHud: true });
    } else if (e.key === '-' || e.key === '_' || code === 'Minus' || code === 'NumpadSubtract') {
      e.preventDefault();
      applyActiveScale(-0.1, { isAbsolute: false, showHud: true });
    } else if (e.key === '0' || code === 'Digit0' || code === 'Numpad0') {
      e.preventDefault();
      applyFontScale(1, { showHud: false });
      applyPageZoom(1, { showHud: false });
      resetNativeViewportZoom();
      renderHud(zoomMode);
    }
  });
}
