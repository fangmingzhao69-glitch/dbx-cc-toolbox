// Pure helpers for the Split Editor module. Kept DOM-free so they run under Node tests.
export const DEFAULT_RATIO = 50;
export const RATIO_MIN = 20;
export const RATIO_MAX = 80;

export const DEFAULT_NAMES = Object.freeze({ left: '未命名-左.txt', right: '未命名-右.txt' });

export function clampRatio(value, fallback = DEFAULT_RATIO) {
  const number = typeof value === 'number' ? value
    : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.round(Math.min(RATIO_MAX, Math.max(RATIO_MIN, number)) * 100) / 100;
}

export function normalizeText(value) {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : '';
}

export function textStats(text) {
  const value = typeof text === 'string' ? text : '';
  let lines = 1;
  for (let i = 0; i < value.length; i += 1) if (value.charCodeAt(i) === 10) lines += 1;
  return { lines, chars: value.length };
}

// 1-based (line, column) for a UTF-16 offset inside a textarea value.
export function lineColumnAt(text, offset) {
  const value = typeof text === 'string' ? text : '';
  const raw = Number.isFinite(offset) ? Math.floor(offset) : 0;
  const position = Math.min(value.length, Math.max(0, raw));
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < position; i += 1) {
    if (value.charCodeAt(i) === 10) { line += 1; lineStart = i + 1; }
  }
  return { line, column: position - lineStart + 1 };
}

// Maps an offset of oldText to the equivalent offset of newText. One contiguous edit is
// assumed (a textarea input event is always one edit), which is enough for mirror editing.
export function mapOffset(oldText, newText, offset) {
  const oldValue = typeof oldText === 'string' ? oldText : '';
  const newValue = typeof newText === 'string' ? newText : '';
  const position = Math.min(oldValue.length, Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0));
  const shared = Math.min(oldValue.length, newValue.length);
  let prefix = 0;
  while (prefix < shared && oldValue.charCodeAt(prefix) === newValue.charCodeAt(prefix)) prefix += 1;
  let suffix = 0;
  while (suffix < oldValue.length - prefix && suffix < newValue.length - prefix
      && oldValue.charCodeAt(oldValue.length - 1 - suffix) === newValue.charCodeAt(newValue.length - 1 - suffix)) suffix += 1;
  let mapped;
  if (position < prefix) mapped = position;
  else if (position >= oldValue.length - suffix) mapped = position + (newValue.length - oldValue.length);
  else mapped = newValue.length - suffix;
  return Math.max(0, Math.min(newValue.length, mapped));
}

// Line-number gutter rows. Wrapped continuation rows are empty strings so the visible
// numbers stay aligned with the soft-wrapped logical lines.
export function gutterRows(text, measure, available) {
  const value = typeof text === 'string' ? text : '';
  const lines = value.split('\n');
  const wrap = typeof measure === 'function' && Number.isFinite(available) && available > 0;
  const rows = [];
  for (let i = 0; i < lines.length; i += 1) {
    rows.push(String(i + 1));
    if (!wrap) continue;
    const width = Number(measure(lines[i] || ' ')) || 0;
    const count = Math.max(1, Math.ceil((width - 0.01) / available));
    for (let row = 1; row < count; row += 1) rows.push('');
  }
  return rows;
}

export function mapScroll(value, sourceMax, targetMax) {
  if (!(sourceMax > 0) || !(targetMax > 0)) return 0;
  const ratio = Math.min(1, Math.max(0, (Number.isFinite(value) ? value : 0) / sourceMax));
  return Math.round(ratio * targetMax);
}

export function safeFileName(value, fallback = '未命名.txt') {
  let name = (typeof value === 'string' ? value : '')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 120);
  if (!name) name = fallback;
  if (!/\.[a-z0-9]{1,12}$/i.test(name)) name += '.txt';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) name = '_' + name;
  return name;
}

// Validates a value read back from preferences. Returns null when the value is unusable and
// otherwise a fully populated, bounded session object.
export function sanitizeSession(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const doc = (source, fallback) => {
    const text = normalizeText(typeof source?.text === 'string' ? source.text : '');
    return {
      name: typeof source?.name === 'string' && source.name.trim() ? source.name.slice(0, 160) : fallback,
      text,
      saved: typeof source?.saved === 'string' ? normalizeText(source.saved) : text,
    };
  };
  const left = doc(raw.left, DEFAULT_NAMES.left);
  const right = doc(raw.right, DEFAULT_NAMES.right);
  return {
    docs: { left, right },
    ratio: clampRatio(raw.ratio),
    wrap: raw.wrap !== false,
    sync: raw.sync !== false,
    mirror: raw.mirror === true && left.text === right.text,
  };
}

export function buildSession(state) {
  return {
    version: 1,
    ratio: clampRatio(state.ratio),
    wrap: state.wrap !== false,
    sync: state.sync !== false,
    mirror: state.mirror === true,
    left: { name: state.docs.left.name, text: state.docs.left.text, saved: state.docs.left.saved },
    right: { name: state.docs.right.name, text: state.docs.right.text, saved: state.docs.right.saved },
  };
}

