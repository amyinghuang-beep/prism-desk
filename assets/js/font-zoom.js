// 全局双指捏合 / 触控板缩放 / 键盘快捷键 字体自适应缩放（保持版面重排，不产生横向溢出）

const STORAGE_KEY = 'inkpress_font_scale_v1';
const MIN_SCALE = 0.75;
const MAX_SCALE = 1.85;

let currentScale = 1;
let hudEl = null;
let hudTimer = null;
let saveTimer = null;
let initialized = false;

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function roundScale(val) {
  return Math.round(val * 100) / 100;
}

function applyScale(scale, { showHud = false, persist = true } = {}) {
  currentScale = roundScale(clamp(scale, MIN_SCALE, MAX_SCALE));
  document.documentElement.style.setProperty('--font-scale', String(currentScale));
  window.dispatchEvent(new CustomEvent('inkpress:fontscale', { detail: { scale: currentScale } }));

  if (persist) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, String(currentScale));
      } catch {}
    }, 150);
  }

  if (showHud) renderHud();
}

function ensureHud() {
  if (hudEl) return hudEl;
  hudEl = document.createElement('div');
  hudEl.className = 'font-zoom-hud';
  hudEl.setAttribute('role', 'status');
  hudEl.setAttribute('aria-live', 'polite');
  hudEl.hidden = true;
  hudEl.innerHTML = `
    <button type="button" class="font-zoom-btn" data-zoom-step="-0.1" title="缩小字体">A-</button>
    <button type="button" class="font-zoom-val" data-zoom-reset="1" title="点击恢复默认 100%">100%</button>
    <button type="button" class="font-zoom-btn" data-zoom-step="0.1" title="放大字体">A+</button>
  `;
  hudEl.addEventListener('click', (e) => {
    const stepBtn = e.target.closest('[data-zoom-step]');
    const resetBtn = e.target.closest('[data-zoom-reset]');
    if (stepBtn) {
      applyScale(currentScale + Number(stepBtn.dataset.zoomStep), { showHud: true });
    } else if (resetBtn) {
      applyScale(1, { showHud: true });
    }
  });
  document.body.appendChild(hudEl);
  return hudEl;
}

function renderHud() {
  const el = ensureHud();
  const valBtn = el.querySelector('.font-zoom-val');
  if (valBtn) valBtn.textContent = `字号 ${Math.round(currentScale * 100)}%`;
  el.hidden = false;
  el.classList.add('visible');
  if (hudTimer) clearTimeout(hudTimer);
  hudTimer = setTimeout(() => {
    el.classList.remove('visible');
    setTimeout(() => {
      if (!el.classList.contains('visible')) el.hidden = true;
    }, 220);
  }, 1900);
}

export function getFontScale() {
  return currentScale;
}

export function setFontScale(scale, showHud = true) {
  applyScale(scale, { showHud });
}

export function stepFontScale(delta, showHud = true) {
  applyScale(currentScale + delta, { showHud });
}

export function initFontZoom() {
  if (initialized) return;
  initialized = true;

  // 恢复上次记忆的字号比例
  try {
    const saved = parseFloat(localStorage.getItem(STORAGE_KEY) || '1');
    if (Number.isFinite(saved)) {
      applyScale(saved, { showHud: false, persist: false });
    }
  } catch {}

  let gestureActive = false;
  let gestureStartScale = 1;

  // 1. Mac 触控板双指捏合（Chrome / Edge / Electron / WebView 触发 ctrlKey + wheel）
  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      // 触控板捏合 deltaY 较小且平滑，放大因子让手势跟手自然
      const delta = -e.deltaY * 0.0075;
      applyScale(currentScale + delta, { showHud: true });
    },
    { passive: false }
  );

  // 2. Safari（macOS 触控板 & iOS 屏幕双指）原生手势事件
  window.addEventListener(
    'gesturestart',
    (e) => {
      e.preventDefault();
      gestureActive = true;
      gestureStartScale = currentScale;
    },
    { passive: false }
  );

  window.addEventListener(
    'gesturechange',
    (e) => {
      if (!gestureActive) return;
      e.preventDefault();
      applyScale(gestureStartScale * (e.scale || 1), { showHud: true });
    },
    { passive: false }
  );

  window.addEventListener('gestureend', () => {
    gestureActive = false;
  });

  // 3. 手机 / 平板触摸屏双指捏合（Android / iOS 通用 Touch Events）
  let touchStartDist = 0;
  let touchStartScale = 1;

  const getTouchDist = (touches) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  window.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) {
        touchStartDist = getTouchDist(e.touches);
        touchStartScale = currentScale;
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      if (gestureActive) return;
      if (e.touches.length === 2 && touchStartDist > 12) {
        e.preventDefault();
        const dist = getTouchDist(e.touches);
        const ratio = dist / touchStartDist;
        applyScale(touchStartScale * ratio, { showHud: true });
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

  // 4. 键盘快捷键：Cmd/Ctrl + (+ / - / 0) 放大/缩小/重置字体
  window.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === '=' || e.key === '+') {
      e.preventDefault();
      applyScale(currentScale + 0.1, { showHud: true });
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      applyScale(currentScale - 0.1, { showHud: true });
    } else if (e.key === '0') {
      e.preventDefault();
      applyScale(1, { showHud: true });
    }
  });
}
