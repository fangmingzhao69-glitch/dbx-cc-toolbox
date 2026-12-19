import assert from 'node:assert/strict';
import {
  DEFAULT_RATIO, RATIO_MIN, RATIO_MAX, DEFAULT_NAMES, clampRatio, normalizeText, textStats,
  lineColumnAt, mapOffset, gutterRows, mapScroll, safeFileName, sanitizeSession, buildSession,
} from './ui/tools/spliteditor/core.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log('PASS ' + name); };

test('ratio is clamped to 20..80 and rounded to two decimals', () => {
  assert.equal(DEFAULT_RATIO, 50);
  assert.equal(RATIO_MIN, 20);
  assert.equal(RATIO_MAX, 80);
  assert.equal(clampRatio(50), 50);
  assert.equal(clampRatio(33.333), 33.33);
  assert.equal(clampRatio(5), 20);
  assert.equal(clampRatio(120), 80);
  assert.equal(clampRatio('40'), 40);
  assert.equal(clampRatio(NaN), 50);
  assert.equal(clampRatio(undefined, 70), 70);
  assert.equal(clampRatio(null), 50);
  assert.equal(clampRatio(''), 50);
});

test('text normalization turns CRLF and CR into LF and tolerates non-strings', () => {
  assert.equal(normalizeText('a\r\nb\rc\nd'), 'a\nb\nc\nd');
  assert.equal(normalizeText('keep\nlf'), 'keep\nlf');
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(42), '');
});

test('textStats counts LF lines and UTF-16 characters', () => {
  assert.deepEqual(textStats(''), { lines: 1, chars: 0 });
  assert.deepEqual(textStats('a\nb'), { lines: 2, chars: 3 });
  assert.deepEqual(textStats('a\n'), { lines: 2, chars: 2 });
  assert.deepEqual(textStats('😀\nx'), { lines: 2, chars: 4 });
});

test('lineColumnAt is 1-based and clamps out-of-range offsets', () => {
  assert.deepEqual(lineColumnAt('abc', 0), { line: 1, column: 1 });
  assert.deepEqual(lineColumnAt('abc', 3), { line: 1, column: 4 });
  assert.deepEqual(lineColumnAt('a\nbc', 2), { line: 2, column: 1 });
  assert.deepEqual(lineColumnAt('a\nbc', 4), { line: 2, column: 3 });
  assert.deepEqual(lineColumnAt('a\nbc', 999), { line: 2, column: 3 });
  assert.deepEqual(lineColumnAt('a\nbc', -5), { line: 1, column: 1 });
});

test('gutterRows adds blank rows for soft-wrapped lines', () => {
  assert.deepEqual(gutterRows('ab\ncdef\n', line => line.length * 10, 25), ['1', '2', '', '3']);
  assert.equal(gutterRows('abcdefghij', line => line.length * 10, 25).length, 4);
  assert.deepEqual(gutterRows('x\ny', null, 100), ['1', '2']);
  assert.deepEqual(gutterRows('', line => 0, 100), ['1']);
  assert.deepEqual(gutterRows('a\nb', line => 0, 0), ['1', '2']);
});

test('mapOffset shifts carets around an insertion, deletion or replacement', () => {
  assert.equal(mapOffset('abcdef', 'abcXdef', 0), 0);
  assert.equal(mapOffset('abcdef', 'abcXdef', 2), 2);
  assert.equal(mapOffset('abcdef', 'abcXdef', 3), 4);
  assert.equal(mapOffset('abcdef', 'abcXdef', 6), 7);
  assert.equal(mapOffset('abcXdef', 'abcdef', 3), 3);
  assert.equal(mapOffset('abcXdef', 'abcdef', 4), 3);
  assert.equal(mapOffset('abcXdef', 'abcdef', 5), 4);
  assert.equal(mapOffset('abcxxxdef', 'abcYdef', 5), 4);
  assert.equal(mapOffset('abc', 'abc', 1), 1);
  assert.equal(mapOffset('a😀b', 'a😀!b', 3), 4);
  assert.equal(mapOffset('a\nb', 'a\n\nb', 3), 4);
});

test('mapScroll maps a position between viewports and clamps the ratio', () => {
  assert.equal(mapScroll(50, 100, 200), 100);
  assert.equal(mapScroll(999, 100, 200), 200);
  assert.equal(mapScroll(-10, 100, 200), 0);
  assert.equal(mapScroll(10, 0, 200), 0);
  assert.equal(mapScroll(10, 100, 0), 0);
});

test('safeFileName strips Windows-invalid characters and supplies an extension', () => {
  assert.equal(safeFileName('', '未命名-左.txt'), '未命名-左.txt');
  assert.equal(safeFileName('   ', '未命名-左.txt'), '未命名-左.txt');
  assert.equal(safeFileName('notes'), 'notes.txt');
  assert.equal(safeFileName('a/b:c?.md'), 'a_b_c_.md');
  assert.equal(safeFileName('name.'), 'name.txt');
  assert.equal(safeFileName('..', 'fallback.txt'), 'fallback.txt');
  assert.equal(safeFileName('CON'), '_CON.txt');
  assert.equal(safeFileName('a'.repeat(200)), 'a'.repeat(120) + '.txt');
});

test('sanitizeSession rejects unusable values and fills defaults', () => {
  assert.equal(sanitizeSession(null), null);
  assert.equal(sanitizeSession([]), null);
  assert.equal(sanitizeSession('x'), null);
  const session = sanitizeSession({ ratio: 999, wrap: false, left: { name: '   ', text: 'a\r\nb' }, right: { text: 7 } });
  assert.equal(session.ratio, 80);
  assert.equal(session.wrap, false);
  assert.equal(session.sync, true);
  assert.equal(session.mirror, false);
  assert.equal(session.docs.left.name, DEFAULT_NAMES.left);
  assert.equal(session.docs.left.text, 'a\nb');
  assert.equal(session.docs.left.saved, 'a\nb');
  assert.deepEqual(session.docs.right, { name: DEFAULT_NAMES.right, text: '', saved: '' });
  assert.equal(sanitizeSession({ ratio: 'abc' }).ratio, DEFAULT_RATIO);
  assert.equal(sanitizeSession({ ratio: 55.555, wrap: true, sync: false }).ratio, 55.56);
  assert.equal(sanitizeSession({ sync: false }).sync, false);
});

test('sanitizeSession only restores mirror when both texts are identical', () => {
  assert.equal(sanitizeSession({ mirror: true, left: { text: 'x' }, right: { text: 'x' } }).mirror, true);
  assert.equal(sanitizeSession({ mirror: true, left: { text: 'x' }, right: { text: 'y' } }).mirror, false);
  assert.equal(sanitizeSession({ mirror: 'yes' }).mirror, false);
});

test('buildSession round-trips through sanitizeSession', () => {
  const state = {
    docs: {
      left: { name: 'left.txt', text: 'alpha', saved: 'old' },
      right: { name: 'right.md', text: 'beta\n', saved: 'beta\n' },
    },
    ratio: 62.5, wrap: false, sync: false, mirror: false,
  };
  const payload = JSON.parse(JSON.stringify(buildSession(state)));
  assert.equal(payload.version, 1);
  const restored = sanitizeSession(payload);
  assert.deepEqual(restored.docs, state.docs);
  assert.equal(restored.ratio, 62.5);
  assert.equal(restored.wrap, false);
  assert.equal(restored.sync, false);
  assert.equal(restored.mirror, false);
});

console.log('Split Editor core: ' + passed + ' groups OK');
