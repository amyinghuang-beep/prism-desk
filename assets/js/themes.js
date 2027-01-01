// 6 套公众号风排版主题配置 + 通用工具函数

export const ARTICLE_THEMES = [
  {
    id: 'warm-paper',
    name: '米纸棕墨',
    desc: '默认温润米纸与咖啡棕，久读不累',
    accent: '#7d5233',
    swatch: 'linear-gradient(135deg, #7d5233, #b27d52)',
  },
  {
    id: 'ink-serif',
    name: '墨韵宋体',
    desc: '报刊书卷气，适合长文随笔与思考',
    accent: '#5c402c',
    swatch: 'linear-gradient(135deg, #433224, #7a5c45)',
  },
  {
    id: 'wechat-classic',
    name: '松烟青绿',
    desc: '清爽克制，经典公众号阅读感',
    accent: '#2e7d52',
    swatch: 'linear-gradient(135deg, #2e7d52, #4d9e70)',
  },
  {
    id: 'ocean-blue',
    name: '靛蓝静思',
    desc: '理性干练，适合科技、商业与方法论',
    accent: '#365f8c',
    swatch: 'linear-gradient(135deg, #365f8c, #5a82ad)',
  },
  {
    id: 'terracotta',
    name: '赤陶人文',
    desc: '温暖有张力，适合人物访谈与观点评论',
    accent: '#a64928',
    swatch: 'linear-gradient(135deg, #a64928, #cf6d47)',
  },
  {
    id: 'editorial-gold',
    name: '鎏金刊物',
    desc: '杂志刊物感，适合深度专题与精选合集',
    accent: '#946f2c',
    swatch: 'linear-gradient(135deg, #523e27, #a68038)',
  },
];

export const COVER_PRESETS = [
  { name: '胡桃暖棕', from: '#5c3d28', to: '#8c5e3c', text: '#fbf8f1' },
  { name: '秋日赤陶', from: '#7a3520', to: '#b55d3c', text: '#fdf7f0' },
  { name: '松烟墨绿', from: '#244a3d', to: '#3d705c', text: '#f6f5ee' },
  { name: '深焙咖啡', from: '#36271d', to: '#5e4636', text: '#fbf7f0' },
  { name: '静谧靛蓝', from: '#273d57', to: '#456487', text: '#f5f6f7' },
  { name: '古铜鎏金', from: '#594524', to: '#8f703c', text: '#fcf8ef' },
];

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripHtml(html = '') {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

export function countWords(html = '') {
  const text = stripHtml(html);
  if (!text) return 0;
  // 统计中文字数 + 英文单词数
  const cjk = (text.match(/[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const nonCjk = text
    .replace(/[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return cjk + nonCjk;
}

export function estimateReadMinutes(words) {
  return Math.max(1, Math.ceil((words || 0) / 350));
}

export function formatDate(iso, withTime = false) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (!withTime) return `${y}年${m}月${day}日`;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function formatRelativeDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (Number.isNaN(diff)) return '';
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} 天前`;
  return formatDate(iso);
}

export function normalizeMediaUrl(url = '') {
  const s = String(url || '').trim();
  if (!s) return s;
  if (s.startsWith('/api/media?') && !/[?&]v=2\b/.test(s)) {
    return `${s}&v=2`;
  }
  return s;
}

/**
 * 从文章 HTML 提取保留段落换行的纯文本摘要
 */
export function extractParagraphSummary(html = '', maxChars = 140) {
  if (!html) return '';
  const withBreaks = String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n');
  const tmp = document.createElement('div');
  tmp.innerHTML = withBreaks;
  const raw = (tmp.textContent || tmp.innerText || '').replace(/\r\n?/g, '\n');
  const lines = raw
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);
  const joined = lines.join('\n');
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars).trimEnd()}…`;
}

/**
 * 将带换行的摘要安全渲染为清晰的分段 HTML（用于首页与白板画布）
 */
export function formatSummaryHtml(text = '') {
  const normalized = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';
  const rawLines = normalized.split('\n');
  const parts = [];
  let pendingGap = false;
  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) {
      if (parts.length) pendingGap = true;
      continue;
    }
    const cls = pendingGap ? 'summary-para has-gap' : 'summary-para';
    parts.push(`<span class="${cls}">${escapeHtml(line)}</span>`);
    pendingGap = false;
  }
  return parts.join('');
}

function escapeRegExp(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getSearchTokens(query = '') {
  const q = String(query || '').trim();
  if (!q) return [];
  const parts = q.split(/\s+/).filter(Boolean);
  return parts.length > 1 ? [q, ...parts.filter((p) => p.length >= 1)] : [q];
}

/**
 * 将文本中命中的搜索关键词标红高亮（安全转义 HTML）
 */
export function highlightKeywordHtml(text = '', query = '') {
  const raw = String(text || '');
  const tokens = getSearchTokens(query);
  if (!tokens.length || !raw) return escapeHtml(raw);
  const unique = [...new Set(tokens)].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${unique.map(escapeRegExp).join('|')})`, 'gi');
  const parts = raw.split(re);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? `<mark class="search-hit-mark">${escapeHtml(part)}</mark>` : escapeHtml(part)))
    .join('');
}

/**
 * 从文章正文/摘要中提取包含搜索词的相关文段（带前后语境与红色高亮 HTML）
 */
export function findMatchingSnippets(art, query = '', maxSnippets = 2) {
  const q = String(query || '').trim();
  if (!art || !q) return [];
  const lowerTokens = getSearchTokens(q).map((t) => t.toLowerCase());
  const matchAny = (str) => {
    const low = str.toLowerCase();
    return lowerTokens.some((t) => low.includes(t));
  };
  const firstMatchPos = (str) => {
    const low = str.toLowerCase();
    let best = -1;
    for (const t of lowerTokens) {
      const idx = low.indexOf(t);
      if (idx >= 0 && (best < 0 || idx < best)) best = idx;
    }
    return best;
  };
  const cropAroundHit = (para, maxLen = 110) => {
    if (para.length <= maxLen) return para;
    const pos = firstMatchPos(para);
    if (pos < 0) return `${para.slice(0, maxLen)}…`;
    const start = Math.max(0, pos - 34);
    const end = Math.min(para.length, start + maxLen);
    return `${start > 0 ? '…' : ''}${para.slice(start, end)}${end < para.length ? '…' : ''}`;
  };

  // 按正文段落拆解，逐段查找命中并记录全局命中序号以便精准跳转
  const withBreaks = String(art.contentHtml || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n');
  const tmp = document.createElement('div');
  tmp.innerHTML = withBreaks;
  const rawLines = (tmp.textContent || tmp.innerText || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  const primaryRe = new RegExp(escapeRegExp(q), 'gi');
  const results = [];
  let runningHitIndex = 0;

  for (const para of rawLines) {
    const directMatches = para.match(primaryRe);
    if (matchAny(para)) {
      if (results.length < maxSnippets) {
        const cropped = cropAroundHit(para, 118);
        results.push({
          text: cropped,
          html: highlightKeywordHtml(cropped, q),
          hitIndex: runningHitIndex,
          source: 'body',
        });
      }
      runningHitIndex += directMatches ? directMatches.length : 1;
    }
  }

  if (!results.length && art.summary && matchAny(art.summary)) {
    const cropped = cropAroundHit(String(art.summary).replace(/\s+/g, ' ').trim(), 118);
    results.push({
      text: cropped,
      html: highlightKeywordHtml(cropped, q),
      hitIndex: 0,
      source: 'summary',
    });
  }

  return results;
}

/**
 * 清除容器内临时搜索高亮标记，完全还原纯文本节点
 */
export function clearSearchHighlights(container) {
  if (!container) return;
  container.querySelectorAll('.is-search-target-block').forEach((el) => el.classList.remove('is-search-target-block'));
  const marks = Array.from(container.querySelectorAll('mark.search-hit-mark'));
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    mark.remove();
    parent.normalize();
  });
}

/**
 * 在文章容器内将所有命中词标红并自动滚动到目标文段
 */
export function highlightAndScrollInContainer(container, query = '', { hitIndex = 0, temporary = false } = {}) {
  clearSearchHighlights(container);
  const q = String(query || '').trim();
  if (!container || !q) return { marks: [], activeIndex: -1 };

  const tokens = getSearchTokens(q);
  const unique = [...new Set(tokens)].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${unique.map(escapeRegExp).join('|')})`, 'gi');

  const textNodes = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('script, style, .wx-img-upload-pill, .wx-img-size-badge, .wx-img-resize-handle')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let cur;
  while ((cur = walker.nextNode())) {
    re.lastIndex = 0;
    if (re.test(cur.nodeValue)) textNodes.push(cur);
  }

  const marks = [];
  for (const node of textNodes) {
    const val = node.nodeValue;
    re.lastIndex = 0;
    const parts = val.split(re);
    if (parts.length <= 1) continue;
    const frag = document.createDocumentFragment();
    parts.forEach((part, idx) => {
      if (!part) return;
      if (idx % 2 === 1) {
        const mark = document.createElement('mark');
        mark.className = 'search-hit-mark';
        if (temporary) mark.setAttribute('data-search-temp', '1');
        mark.textContent = part;
        frag.appendChild(mark);
        marks.push(mark);
      } else {
        frag.appendChild(document.createTextNode(part));
      }
    });
    node.parentNode?.replaceChild(frag, node);
  }

  if (!marks.length) return { marks: [], activeIndex: -1 };
  const safeIdx = Math.min(marks.length - 1, Math.max(0, Number(hitIndex) || 0));
  focusSearchMark(marks, safeIdx);
  return { marks, activeIndex: safeIdx };
}

export function focusSearchMark(marks = [], index = 0) {
  if (!marks.length) return -1;
  const safeIdx = ((index % marks.length) + marks.length) % marks.length;
  marks.forEach((m, i) => m.classList.toggle('is-active-hit', i === safeIdx));
  const target = marks[safeIdx];
  const block = target.closest('p, h1, h2, h3, h4, li, blockquote, pre, td, th, div');
  if (block) {
    block.classList.remove('is-search-target-block');
    // 强制重排以重新触发脉动聚焦动画
    void block.offsetWidth;
    block.classList.add('is-search-target-block');
  }
  requestAnimationFrame(() => {
    target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  });
  return safeIdx;
}

/**
 * 安全净化文章 HTML（去除 script/iframe/危险事件属性，保留排版标签与样式）
 */
export function sanitizeArticleHtml(dirty = '') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(dirty, 'text/html');
  const forbiddenTags = new Set(['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'link', 'meta', 'style']);

  const walk = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = child.tagName.toLowerCase();
        if (forbiddenTags.has(tag)) {
          child.remove();
          continue;
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          if (name.startsWith('on')) {
            child.removeAttribute(attr.name);
          } else if ((name === 'href' || name === 'src') && /^javascript:/i.test(val)) {
            child.removeAttribute(attr.name);
          }
        }
        if (tag === 'a') {
          child.setAttribute('target', '_blank');
          child.setAttribute('rel', 'noopener noreferrer');
        }
        if (tag === 'img') {
          const src = child.getAttribute('src');
          if (src) child.setAttribute('src', normalizeMediaUrl(src));
        }
        walk(child);
      }
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}

/**
 * 优雅地生成公众号风格封面图（支持 2.35:1 头条宽图与 1.55:1 列表缩略图，纯本地 Canvas 无需外网）
 */
export function generateCoverDataUrl(title, subtitle, presetIndex = 0, variant = 'wide') {
  const preset = COVER_PRESETS[presetIndex % COVER_PRESETS.length];
  const isThumb = variant === 'thumb';
  const canvas = document.createElement('canvas');
  canvas.width = isThumb ? 480 : 940;
  canvas.height = isThumb ? 310 : 400;
  const ctx = canvas.getContext('2d');

  // 渐变背景
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, preset.from);
  grad.addColorStop(1, preset.to);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 柔和几何光晕装饰
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(isThumb ? 420 : 810, isThumb ? 45 : 70, isThumb ? 105 : 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(isThumb ? 60 : 130, isThumb ? 290 : 370, isThumb ? 85 : 140, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const padX = isThumb ? 38 : 68;
  // 装饰细线
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.fillRect(padX, isThumb ? 42 : 72, isThumb ? 34 : 48, isThumb ? 3.5 : 4);

  // 专栏小标
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `500 ${isThumb ? 18 : 22}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.fillText(subtitle || '三棱镜', padX, isThumb ? 82 : 120);

  // 主标题自动换行
  const cleanTitle = (title || '未命名文章').trim();
  const titleFontSize = isThumb ? 30 : 44;
  ctx.fillStyle = preset.text;
  ctx.font = `700 ${titleFontSize}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  const maxWidth = canvas.width - padX * 2;
  const maxLines = isThumb ? 3 : 2;
  const lines = [];
  let line = '';
  for (const ch of cleanTitle) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && cleanTitle.length > lines.join('').length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
  }

  const lineGap = isThumb ? 44 : 62;
  let y = isThumb ? (lines.length === 1 ? 178 : lines.length === 2 ? 156 : 140) : (lines.length === 1 ? 225 : 196);
  for (const l of lines) {
    ctx.fillText(l, padX, y);
    y += lineGap;
  }

  // 底部柔光水纹线
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, canvas.height - (isThumb ? 34 : 64));
  ctx.lineTo(canvas.width - padX, canvas.height - (isThumb ? 34 : 64));
  ctx.stroke();

  return canvas.toDataURL('image/jpeg', 0.86);
}

/**
 * 极速离主线程压缩为二进制 Blob（免 FileReader Base64 编码与同步 toDataURL 卡顿）
 */
export async function compressImageToBlob(file, maxWidth = 1280, quality = 0.82) {
  // 小体积 JPEG / WebP 直接快通，省去画布重编码耗时
  const isFastMime = file.type === 'image/jpeg' || file.type === 'image/webp';
  const isGif = file.type === 'image/gif';
  if (isGif && file.size <= 4 * 1024 * 1024) {
    return { blob: file, width: 0, height: 0, mime: 'image/gif' };
  }

  let bitmap = null;
  let imgEl = null;
  let revokeUrl = '';
  try {
    let width = 0;
    let height = 0;
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
    } else {
      revokeUrl = URL.createObjectURL(file);
      imgEl = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('图片解析失败'));
        im.src = revokeUrl;
      });
      width = imgEl.naturalWidth || imgEl.width;
      height = imgEl.naturalHeight || imgEl.height;
    }

    if (isFastMime && width <= maxWidth && file.size <= 260 * 1024) {
      return { blob: file, width, height, mime: file.type };
    }

    if (width > maxWidth) {
      height = Math.round((height * maxWidth) / width);
      width = maxWidth;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap || imgEl, 0, 0, width, height);

    const mime = file.type === 'image/png' && file.size < 160 * 1024 ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片压缩失败'))), mime, quality);
    });
    return { blob, width, height, mime };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      try {
        bitmap.close();
      } catch {}
    }
    if (revokeUrl) URL.revokeObjectURL(revokeUrl);
  }
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 压缩上传的图片，兼顾高清阅读与快速加载（兼容旧调用）
 */
export async function compressImageFile(file, maxWidth = 1400, quality = 0.84) {
  const { blob, width, height, mime } = await compressImageToBlob(file, maxWidth, quality);
  const dataUrl = await blobToDataUrl(blob);
  return { dataUrl, blob, width, height, mime };
}

/**
 * 将文章 HTML 转为带内联样式的纯 HTML（可直接粘贴到微信公众号/知乎/邮件，保留排版）
 */
export function buildInlineStyledHtml(articleHtml, themeId = 'wechat-classic') {
  const theme = ARTICLE_THEMES.find((t) => t.id === themeId) || ARTICLE_THEMES[0];
  const accent = theme.accent;
  const doc = new DOMParser().parseFromString(`<div>${articleHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  root.setAttribute(
    'style',
    `font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;font-size:16px;line-height:1.85;letter-spacing:0.03em;color:#333333;`
  );

  root.querySelectorAll('p').forEach((el) => {
    el.setAttribute('style', 'margin:0 0 18px;line-height:1.85;color:#333333;');
  });
  root.querySelectorAll('h1').forEach((el) => {
    el.setAttribute('style', `font-size:22px;font-weight:700;color:#191919;margin:28px 0 14px;padding-bottom:6px;border-bottom:2px solid ${accent}22;`);
  });
  root.querySelectorAll('h2').forEach((el) => {
    el.setAttribute('style', `font-size:19px;font-weight:700;color:#191919;margin:26px 0 12px;padding-left:10px;border-left:3.5px solid ${accent};`);
  });
  root.querySelectorAll('h3').forEach((el) => {
    el.setAttribute('style', 'font-size:17px;font-weight:700;color:#191919;margin:22px 0 10px;');
  });
  root.querySelectorAll('blockquote').forEach((el) => {
    el.setAttribute('style', `margin:20px 0;padding:12px 16px;background:#f7f8fa;border-left:3.5px solid ${accent};border-radius:0 6px 6px 0;color:#555555;font-size:15px;`);
  });
  root.querySelectorAll('.wx-callout').forEach((el) => {
    el.setAttribute('style', `margin:20px 0;padding:14px 16px;background:#f3ecdf;border:1px solid ${accent}44;border-radius:8px;font-size:15px;color:#433224;`);
  });
  root.querySelectorAll('.wx-formula-card').forEach((el) => {
    el.setAttribute('style', `margin:24px 0;padding:18px 20px;background:#f3ecdf;border:1px solid #dfd1bc;border-radius:10px;text-align:center;color:#332418;`);
  });
  root.querySelectorAll('.wx-poem-block').forEach((el) => {
    el.setAttribute('style', `margin:24px 0;padding:16px 22px;border-left:2px solid ${accent};background:#f1eadc;font-family:Georgia,serif;line-height:2;letter-spacing:0.08em;color:#332418;`);
  });
  root.querySelectorAll('.wx-protocol-card').forEach((el) => {
    el.setAttribute('style', `margin:24px 0;padding:16px 20px;background:#f1eadc;border:1px solid #dfd1bc;border-top:3px solid ${accent};border-radius:8px;color:#433224;`);
  });
  root.querySelectorAll('.wx-table-wrap').forEach((wrap) => {
    wrap.setAttribute('style', 'margin:20px 0;width:100%;overflow-x:auto;border:1px solid #dfd1bc;border-radius:8px;');
  });
  root.querySelectorAll('table').forEach((tbl) => {
    tbl.setAttribute('style', 'width:100%;border-collapse:collapse;font-size:14.5px;line-height:1.6;color:#433224;');
    tbl.querySelectorAll('th').forEach((th) => {
      th.setAttribute('style', 'padding:9px 12px;border:1px solid #dfd1bc;background:#f3ecdf;color:#332418;font-weight:700;text-align:left;');
    });
    tbl.querySelectorAll('td').forEach((td) => {
      td.setAttribute('style', 'padding:9px 12px;border:1px solid #dfd1bc;text-align:left;vertical-align:top;');
    });
  });
  root.querySelectorAll('figure.wx-figure').forEach((el) => {
    const w = Number(el.getAttribute('data-width'));
    const widthStyle = w && w < 100 ? `width:${w}%;` : '';
    el.setAttribute('style', `margin:20px auto;text-align:center;${widthStyle}max-width:100%;`);
    const img = el.querySelector('img');
    if (img) img.setAttribute('style', 'width:100%;max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto;');
  });
  root.querySelectorAll('.wx-img-row').forEach((row) => {
    const w = Number(row.getAttribute('data-width'));
    const widthStyle = w && w < 100 ? `width:${w}%;` : 'width:100%;';
    const isEqual = row.classList.contains('wx-img-row-equal');
    row.setAttribute('style', `display:flex;gap:12px;margin:20px auto;${widthStyle}max-width:100%;align-items:flex-start;`);
    row.querySelectorAll('figure.wx-figure').forEach((fig) => {
      fig.setAttribute('style', 'flex:1;min-width:0;margin:0;text-align:center;');
      const img = fig.querySelector('img');
      if (img) {
        img.setAttribute(
          'style',
          isEqual
            ? 'width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;display:block;'
            : 'width:100%;height:auto;border-radius:8px;display:block;'
        );
      }
    });
  });
  root.querySelectorAll('img').forEach((el) => {
    el.setAttribute('style', 'max-width:100%;height:auto;border-radius:6px;display:block;margin:16px auto;');
  });
  root.querySelectorAll('span[data-font-size]').forEach((el) => {
    const px = Number(el.getAttribute('data-font-size'));
    if (Number.isFinite(px) && px >= 10 && px <= 64) {
      el.style.fontSize = `${px}px`;
    }
  });
  root.querySelectorAll('mark').forEach((el) => {
    const bg = el.style.backgroundColor || '#f5df9d';
    el.setAttribute('style', `background-color:${bg};padding:1px 4px;border-radius:3px;`);
  });
  root.querySelectorAll('hr').forEach((el) => {
    el.setAttribute('style', 'border:none;border-top:1px solid #e5e7eb;margin:28px 0;');
  });
  return root.outerHTML;
}

/**
 * 将文章 HTML 转为干净的 Markdown 文本（用于备份导出）
 */
export function htmlToMarkdown(article) {
  const doc = new DOMParser().parseFromString(article.contentHtml || '', 'text/html');
  const lines = [];
  lines.push(`# ${article.title || '未命名文章'}`);
  lines.push('');
  const meta = [
    article.author ? `作者：${article.author}` : '',
    article.collection ? `合集：${article.collection}` : '',
    article.publishedAt ? `时间：${formatDate(article.publishedAt)}` : '',
  ].filter(Boolean);
  if (meta.length) {
    lines.push(`> ${meta.join(' · ')}`);
    lines.push('');
  }

  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toLowerCase();
    const inner = Array.from(node.childNodes).map(walk).join('');
    switch (tag) {
      case 'h1': return `# ${inner.trim()}\n\n`;
      case 'h2': return `## ${inner.trim()}\n\n`;
      case 'h3': return `### ${inner.trim()}\n\n`;
      case 'p': return inner.trim() ? `${inner.trim()}\n\n` : '';
      case 'strong':
      case 'b': return `**${inner}**`;
      case 'em':
      case 'i': return `*${inner}*`;
      case 'code': return node.parentElement?.tagName.toLowerCase() === 'pre' ? inner : `\`${inner}\``;
      case 'pre': return `\`\`\`\n${node.textContent.trim()}\n\`\`\`\n\n`;
      case 'blockquote': return `${inner.trim().split('\n').map((l) => `> ${l}`).join('\n')}\n\n`;
      case 'hr': return `---\n\n`;
      case 'br': return '\n';
      case 'a': return `[${inner}](${node.getAttribute('href') || ''})`;
      case 'img': return `![${node.getAttribute('alt') || '图片'}](${node.getAttribute('src') || ''})\n\n`;
      case 'ul': return `${Array.from(node.children).map((li) => `- ${walk(li).trim()}`).join('\n')}\n\n`;
      case 'ol': return `${Array.from(node.children).map((li, i) => `${i + 1}. ${walk(li).trim()}`).join('\n')}\n\n`;
      case 'li': return inner;
      case 'figure': {
        const img = node.querySelector('img');
        const cap = node.querySelector('figcaption')?.textContent?.trim() || '';
        return img ? `![${cap || '图片'}](${img.getAttribute('src') || ''})${cap ? `\n*${cap}*` : ''}\n\n` : '';
      }
      default: return `${inner}\n\n`;
    }
  };

  const bodyMd = Array.from(doc.body.childNodes).map(walk).join('').replace(/\n{3,}/g, '\n\n').trim();
  lines.push(bodyMd);
  return lines.join('\n');
}
