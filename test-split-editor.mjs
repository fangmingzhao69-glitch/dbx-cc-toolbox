import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openTestBrowser } from './scripts/browser-test-support.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  results.push((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' :: ' + detail));
  if (!ok) failed += 1;
  console.log(results.at(-1));
};

async function freePort() {
  return await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, ['_serve.cjs', './ui', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('static server did not start')), 5000);
    child.stdout.on('data', chunk => {
      if (String(chunk).includes('listening')) { clearTimeout(timer); resolve(); }
    });
    child.once('exit', code => { clearTimeout(timer); reject(new Error('static server exited: ' + code)); });
  });
  return { child, port };
}

const setValue = (page, selector, value) => page.$eval(selector, (el, next) => {
  el.value = next;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, value);

const server = await startServer();
const browser = await openTestBrowser();
const downloads = await fs.mkdtemp(path.join(os.tmpdir(), 'cc-split-editor-'));
const errors = [];

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 950 });
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(String(error)));
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });

  await page.goto('http://127.0.0.1:' + server.port + '/index.html', { waitUntil: 'networkidle0' });
  await page.waitForSelector('table.jgrid', { timeout: 8000 });

  // --- 别名搜索 ---
  for (const alias of ['split editor', '分栏编辑窗口', '双栏编辑视图']) {
    await page.$eval('#tool-search', el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.type('#tool-search', alias);
    await sleep(80);
    const visible = await page.evaluate(() => [...document.querySelectorAll('.side-item')].filter(b => !b.hidden).map(b => b.dataset.tool));
    check('搜索别名「' + alias + '」可找到拆分编辑器', visible.includes('spliteditor'), JSON.stringify(visible));
  }
  await page.$eval('#tool-search', el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const alias = await page.$eval('[data-tool="spliteditor"]', el => ({ text: el.textContent, title: el.title }));
  check('侧边栏项标题与别名提示', alias.text === '拆分编辑器' && alias.title.includes('Split Editor') && alias.title.includes('双栏编辑视图'), JSON.stringify(alias));

  // --- 打开工具 ---
  await page.evaluate(() => document.querySelector('[data-tool="spliteditor"]').click());
  await page.waitForSelector('#tool-spliteditor.active');
  await page.waitForFunction(() => {
    const text = document.querySelector('#se-hint')?.textContent || '';
    return text.length > 0 && !text.includes('正在准备');
  });
  check('顶栏标题为拆分编辑器', await page.$eval('#tool-title', el => el.textContent) === '拆分编辑器');
  check('JSON 工具专属工具栏隐藏', await page.$eval('#actions', el => el.hidden));
  check('初始两侧为空且文件名就位', await page.evaluate(() => {
    return document.querySelector('#se-text-left').value === '' && document.querySelector('#se-text-right').value === ''
      && document.querySelector('#se-name-left').value === '未命名-左.txt' && document.querySelector('#se-name-right').value === '未命名-右.txt'
      && document.querySelector('#se-dirty-left').hidden && document.querySelector('#se-dirty-right').hidden;
  }));

  // --- 左右并排几何 ---
  const geo = await page.evaluate(() => {
    const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right }; };
    const split = getComputedStyle(document.querySelector('#se-split')).gridTemplateColumns;
    return { left: rect('#se-text-left'), right: rect('#se-text-right'), divider: rect('#se-divider'), split };
  });
  check('两个编辑区左右并排', geo.left.r <= geo.divider.x + 1 && geo.divider.r <= geo.right.x + 1 && Math.abs(geo.left.y - geo.right.y) < 2, JSON.stringify(geo));
  check('初始约 50 / 50 分栏', Math.abs(geo.left.w - geo.right.w) < 10 && geo.left.w > 250 && geo.right.w > 250, JSON.stringify(geo));
  check('分隔条可访问性属性', await page.$eval('#se-divider', el => el.getAttribute('role') === 'separator'
    && el.getAttribute('aria-orientation') === 'vertical' && el.getAttribute('aria-valuenow') === '50'
    && el.getAttribute('aria-valuemin') === '20' && el.getAttribute('aria-valuemax') === '80' && el.tabIndex === 0));

  // --- 独立输入、行号、统计 ---
  await setValue(page, '#se-text-left', 'alpha\nbeta');
  await sleep(80);
  const leftInfo = await page.evaluate(() => ({
    stats: document.querySelector('#se-stats-left').textContent,
    pos: document.querySelector('#se-pos-left').textContent,
    gutter: document.querySelector('#se-gutter-left').textContent,
    dirty: !document.querySelector('#se-dirty-left').hidden,
    right: document.querySelector('#se-text-right').value,
  }));
  check('左侧输入后统计与行号刷新', leftInfo.stats === '2 行 · 10 字符' && leftInfo.gutter === '1\n2' && leftInfo.dirty, JSON.stringify(leftInfo));
  check('左侧光标位置显示行与列', leftInfo.pos.includes('第 2 行') && leftInfo.pos.includes('列'), leftInfo.pos);
  check('左侧输入不影响右侧', leftInfo.right === '' && await page.$eval('#se-dirty-right', el => el.hidden));
  await setValue(page, '#se-text-right', 'right only');
  await sleep(80);
  check('右侧独立输入', await page.$eval('#se-text-left', el => el.value === 'alpha\nbeta') && await page.$eval('#se-text-right', el => el.value === 'right only'));

  // --- 光标位置：selectionchange ---
  await page.evaluate(() => { const el = document.querySelector('#se-text-left'); el.focus(); el.setSelectionRange(0, 0); });
  await sleep(120);
  check('光标在第 1 行第 1 列', (await page.$eval('#se-pos-left', el => el.textContent)).includes('第 1 行，第 1 列'));
  await page.evaluate(() => { const el = document.querySelector('#se-text-left'); el.setSelectionRange(6, 8); });
  await sleep(120);
  check('选区选中字数显示', (await page.$eval('#se-pos-left', el => el.textContent)).includes('已选 2 字符'));

  // --- 自动换行 + 行号补空行 ---
  await setValue(page, '#se-text-left', 'x'.repeat(500));
  await sleep(120);
  const wrapped = await page.evaluate(() => ({
    whiteSpace: getComputedStyle(document.querySelector('#se-text-left')).whiteSpace,
    rows: document.querySelector('#se-gutter-left').textContent.split('\n').length,
    pressed: document.querySelector('#se-wrap').getAttribute('aria-pressed'),
  }));
  check('自动换行开启并补齐折行行号', wrapped.whiteSpace === 'pre-wrap' && wrapped.rows > 1 && wrapped.pressed === 'true', JSON.stringify(wrapped));
  await page.click('#se-wrap');
  await sleep(120);
  const unwrapped = await page.evaluate(() => ({
    whiteSpace: getComputedStyle(document.querySelector('#se-text-left')).whiteSpace,
    rows: document.querySelector('#se-gutter-left').textContent.split('\n').length,
    pressed: document.querySelector('#se-wrap').getAttribute('aria-pressed'),
  }));
  check('关闭自动换行后长行单行单号', unwrapped.whiteSpace === 'pre' && unwrapped.rows === 1 && unwrapped.pressed === 'false', JSON.stringify(unwrapped));
  await page.click('#se-wrap');
  await sleep(60);

  // --- 分隔条拖动、键盘、双击 ---
  const dividerPoint = await page.$eval('#se-divider', el => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(120, r.height / 2) }; });
  const beforeRatio = await page.$eval('#se-divider', el => Number(el.getAttribute('aria-valuenow')));
  await page.mouse.move(dividerPoint.x, dividerPoint.y);
  await page.mouse.down();
  await page.mouse.move(dividerPoint.x + 120, dividerPoint.y, { steps: 6 });
  await page.mouse.up();
  await sleep(120);
  const afterRatio = await page.$eval('#se-divider', el => Number(el.getAttribute('aria-valuenow')));
  const widths = await page.evaluate(() => [document.querySelector('#se-text-left').getBoundingClientRect().width, document.querySelector('#se-text-right').getBoundingClientRect().width]);
  check('拖动分隔条改变分栏比例与宽度', afterRatio > beforeRatio + 3 && widths[0] > widths[1], JSON.stringify({ beforeRatio, afterRatio, widths }));
  await page.focus('#se-divider');
  await page.keyboard.press('ArrowLeft');
  const keyRatio = await page.$eval('#se-divider', el => Number(el.getAttribute('aria-valuenow')));
  check('分隔条方向键调整 2%', Math.abs(keyRatio - (Math.round((afterRatio - 2) * 100) / 100)) < 0.01, String(keyRatio) + ' vs ' + afterRatio);
  await page.keyboard.down('Shift');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
  check('Shift+方向键调整 10%', Math.abs(await page.$eval('#se-divider', el => Number(el.getAttribute('aria-valuenow'))) - (keyRatio + 10)) < 0.01);
  await page.keyboard.press('End');
  check('End 将左侧推到 80%', await page.$eval('#se-divider', el => el.getAttribute('aria-valuenow')) === '80');
  await page.$eval('#se-divider', el => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await sleep(60);
  check('双击分隔条恢复 50 / 50', await page.$eval('#se-divider', el => el.getAttribute('aria-valuenow')) === '50');
  check('分隔条调整后无遗留 body 状态', await page.evaluate(() => !document.body.classList.contains('se-resizing') && !document.querySelector('#se-divider').classList.contains('dragging')));

  // --- 同步滚动 ---
  const lines = Array.from({ length: 240 }, (_, i) => 'line ' + (i + 1)).join('\n');
  await setValue(page, '#se-text-left', lines);
  await setValue(page, '#se-text-right', lines);
  await sleep(120);
  await page.evaluate(() => { document.querySelector('#se-text-left').scrollTop = 500; });
  await page.waitForFunction(() => document.querySelector('#se-text-right').scrollTop > 0, { timeout: 3000 });
  const scroll = await page.evaluate(() => {
    const l = document.querySelector('#se-text-left'), r = document.querySelector('#se-text-right');
    return { l: l.scrollTop, r: r.scrollTop, lm: l.scrollHeight - l.clientHeight, rm: r.scrollHeight - r.clientHeight };
  });
  check('同步滚动按比例带动对侧', scroll.r > 0 && Math.abs(scroll.r / scroll.rm - scroll.l / scroll.lm) < 0.02, JSON.stringify(scroll));
  await page.click('#se-sync');
  const syncOff = await page.$eval('#se-sync', el => el.getAttribute('aria-pressed'));
  const rightBefore = await page.$eval('#se-text-right', el => el.scrollTop);
  await page.evaluate(() => { document.querySelector('#se-text-left').scrollTop = 0; });
  await sleep(150);
  check('关闭同步滚动后对侧不跟随', syncOff === 'false' && await page.$eval('#se-text-right', el => el.scrollTop) === rightBefore);
  await page.click('#se-sync');
  check('同步滚动开关可恢复', await page.$eval('#se-sync', el => el.getAttribute('aria-pressed')) === 'true');

  // --- 交换左右 ---
  await setValue(page, '#se-text-left', 'LEFT-CONTENT');
  await setValue(page, '#se-text-right', 'RIGHT-CONTENT');
  await setValue(page, '#se-name-left', 'left-a.txt');
  await setValue(page, '#se-name-right', 'right-b.txt');
  await page.click('#se-swap');
  await sleep(60);
  const swapped = await page.evaluate(() => ({
    left: document.querySelector('#se-text-left').value, right: document.querySelector('#se-text-right').value,
    leftName: document.querySelector('#se-name-left').value, rightName: document.querySelector('#se-name-right').value,
  }));
  check('交换左右同时交换文本与文件名', swapped.left === 'RIGHT-CONTENT' && swapped.right === 'LEFT-CONTENT'
    && swapped.leftName === 'right-b.txt' && swapped.rightName === 'left-a.txt', JSON.stringify(swapped));

  // --- 示例 / 清空 ---
  await page.click('#se-sample');
  await sleep(80);
  const sampled = await page.evaluate(() => ({
    left: document.querySelector('#se-text-left').value.length, right: document.querySelector('#se-text-right').value.length,
    leftName: document.querySelector('#se-name-left').value, hint: document.querySelector('#se-hint').textContent,
  }));
  check('示例载入两侧不同的文本与文件名', sampled.left > 50 && sampled.right > 50 && sampled.leftName.includes('示例') && sampled.hint.includes('示例'), JSON.stringify(sampled));
  await page.click('#se-clear');
  await sleep(60);
  check('清空两侧后文本为空且文件名保留', await page.evaluate(() => document.querySelector('#se-text-left').value === ''
    && document.querySelector('#se-text-right').value === '' && document.querySelector('#se-name-left').value.includes('示例')));

  // --- 镜像编辑：相同文本直接开启 ---
  await setValue(page, '#se-name-left', '未命名-左.txt');
  await setValue(page, '#se-name-right', '未命名-右.txt');
  await setValue(page, '#se-text-left', 'mirror');
  await setValue(page, '#se-text-right', 'mirror');
  await page.click('#se-mirror');
  await sleep(60);
  check('相同文本可直接开启镜像编辑', await page.$eval('#se-mirror', el => el.getAttribute('aria-pressed')) === 'true');
  await page.evaluate(() => { const el = document.querySelector('#se-text-left'); el.focus(); el.setSelectionRange(0, 0); });
  await page.type('#se-text-left', 'X');
  await sleep(80);
  check('镜像编辑：在左侧输入实时同步右侧', await page.evaluate(() => document.querySelector('#se-text-left').value === 'Xmirror'
    && document.querySelector('#se-text-right').value === 'Xmirror'));
  await page.click('#se-mirror');
  await sleep(50);
  await page.evaluate(() => { const el = document.querySelector('#se-text-left'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
  await page.type('#se-text-left', 'Y');
  await sleep(80);
  check('关闭镜像编辑后两侧不再联动', await page.evaluate(() => document.querySelector('#se-text-left').value === 'XmirrorY'
    && document.querySelector('#se-text-right').value === 'Xmirror'));

  // --- 镜像编辑：不同文本走确认分支 ---
  await setValue(page, '#se-text-left', 'LEFT');
  await setValue(page, '#se-text-right', 'RIGHT');
  await page.click('#se-mirror');
  await sleep(50);
  const notice = await page.evaluate(() => !document.querySelector('#se-notice').hidden);
  check('两侧不同时先显示确认而不覆盖', notice && await page.$eval('#se-text-left', el => el.value) === 'LEFT'
    && await page.$eval('#se-text-right', el => el.value) === 'RIGHT' && await page.$eval('#se-mirror', el => el.getAttribute('aria-pressed')) === 'false');
  await page.click('#se-notice-left');
  await sleep(50);
  check('以左侧为准开启镜像编辑', await page.evaluate(() => document.querySelector('#se-notice').hidden
    && document.querySelector('#se-mirror').getAttribute('aria-pressed') === 'true'
    && document.querySelector('#se-text-right').value === 'LEFT'));
  await page.click('#se-mirror');
  await setValue(page, '#se-text-left', 'L2');
  await setValue(page, '#se-text-right', 'R2');
  await page.click('#se-mirror');
  await page.click('#se-notice-right');
  await sleep(50);
  check('以右侧为准开启镜像编辑', await page.evaluate(() => document.querySelector('#se-text-left').value === 'R2'
    && document.querySelector('#se-mirror').getAttribute('aria-pressed') === 'true'));
  await page.click('#se-mirror');
  await setValue(page, '#se-text-left', 'L3');
  await setValue(page, '#se-text-right', 'R3');
  await page.click('#se-mirror');
  await page.click('#se-notice-cancel');
  await sleep(50);
  check('取消确认保持镜像关闭且不覆盖', await page.evaluate(() => document.querySelector('#se-notice').hidden
    && document.querySelector('#se-mirror').getAttribute('aria-pressed') === 'false'
    && document.querySelector('#se-text-left').value === 'L3' && document.querySelector('#se-text-right').value === 'R3'));

  // --- 文件打开 ---
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['file line 1\r\nfile line 2'], 'draft.txt', { type: 'text/plain' }));
    const input = document.querySelector('#se-file-left');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector('#se-text-left').value.endsWith('file line 2'), { timeout: 3000 });
  const opened = await page.evaluate(() => ({
    value: document.querySelector('#se-text-left').value, name: document.querySelector('#se-name-left').value,
    dirty: !document.querySelector('#se-dirty-left').hidden, hint: document.querySelector('#se-hint').textContent,
    right: document.querySelector('#se-text-right').value,
  }));
  check('打开文件到左侧并统一换行、文件名、清脏', opened.value === 'file line 1\nfile line 2' && opened.name === 'draft.txt'
    && !opened.dirty && opened.hint.includes('draft.txt') && opened.right === 'R3', JSON.stringify(opened));

  // --- 保存（standalone 下载） ---
  await setValue(page, '#se-text-left', 'file line 1\nfile line 2\nmore');
  await sleep(60);
  check('输入后显示未保存', !(await page.$eval('#se-dirty-left', el => el.hidden)));
  await page.click('#se-save-left');
  await page.waitForFunction(() => document.querySelector('#se-dirty-left').hidden, { timeout: 3000 });
  const savedHint = await page.$eval('#se-hint', el => el.textContent);
  let savedText = '';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try { savedText = await fs.readFile(path.join(downloads, 'draft.txt'), 'utf8'); break; } catch { await sleep(100); }
  }
  check('保存把当前栏写入文件并清除未保存状态', savedText === 'file line 1\nfile line 2\nmore' && savedHint.includes('已保存'), JSON.stringify({ savedHint, savedText }));

  // --- 刷新恢复 ---
  await setValue(page, '#se-name-left', 'persist-left.txt');
  await setValue(page, '#se-text-left', 'persist left\nsecond');
  await setValue(page, '#se-name-right', 'persist-right.txt');
  await setValue(page, '#se-text-right', 'persist right');
  await page.click('#se-wrap');
  await page.click('#se-sync');
  await page.focus('#se-divider');
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
  const expected = await page.evaluate(() => ({
    ratio: document.querySelector('#se-divider').getAttribute('aria-valuenow'),
    wrap: document.querySelector('#se-wrap').getAttribute('aria-pressed'),
    sync: document.querySelector('#se-sync').getAttribute('aria-pressed'),
  }));
  check('刷新前选项状态已变化', expected.wrap === 'false' && expected.sync === 'false' && expected.ratio !== '50', JSON.stringify(expected));
  await sleep(700);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('cc-toolbox-spliteditor') || 'null'));
  check('会话已写入 cc-toolbox-spliteditor', Boolean(stored) && stored.left.text === 'persist left\nsecond'
    && stored.right.text === 'persist right' && stored.left.name === 'persist-left.txt' && stored.wrap === false, JSON.stringify(stored && { ratio: stored.ratio, wrap: stored.wrap }));

  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#tool-spliteditor.active', { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector('#se-text-left').value === 'persist left\nsecond', { timeout: 5000 });
  await sleep(150);
  const restored = await page.evaluate(() => ({
    left: document.querySelector('#se-text-left').value, right: document.querySelector('#se-text-right').value,
    leftName: document.querySelector('#se-name-left').value, rightName: document.querySelector('#se-name-right').value,
    ratio: document.querySelector('#se-divider').getAttribute('aria-valuenow'),
    wrap: document.querySelector('#se-wrap').getAttribute('aria-pressed'), sync: document.querySelector('#se-sync').getAttribute('aria-pressed'),
    mirror: document.querySelector('#se-mirror').getAttribute('aria-pressed'),
    dirtyLeft: !document.querySelector('#se-dirty-left').hidden,
    hint: document.querySelector('#se-hint').textContent,
    title: document.querySelector('#tool-title').textContent,
  }));
  check('刷新后恢复工具、文本、文件名与比例', restored.title === '拆分编辑器' && restored.left === 'persist left\nsecond'
    && restored.right === 'persist right' && restored.leftName === 'persist-left.txt' && restored.rightName === 'persist-right.txt'
    && restored.ratio === expected.ratio, JSON.stringify(restored));
  check('刷新后恢复换行、同步与未保存状态', restored.wrap === 'false' && restored.sync === 'false' && restored.mirror === 'false' && restored.dirtyLeft, JSON.stringify(restored));

  // --- 切走工具时立即落盘 ---
  await setValue(page, '#se-text-left', 'hide flush check');
  await page.evaluate(() => document.querySelector('[data-tool="json"]').click());
  await sleep(150);
  const flushed = await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('cc-toolbox-spliteditor') || 'null'); return v && v.left.text; });
  check('切换到其它工具时立即保存最后输入', flushed === 'hide flush check', String(flushed));
  await page.evaluate(() => document.querySelector('[data-tool="spliteditor"]').click());
  await page.waitForSelector('#tool-spliteditor.active');

  check('运行期间没有 console error / pageerror', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log('SPLIT EDITOR UI: ' + results.filter(r => r.startsWith('PASS')).length + ' passed, ' + failed + ' failed');
} finally {
  await browser.close().catch(() => {});
  server.child.kill();
  await fs.rm(downloads, { recursive: true, force: true }).catch(() => {});
}
if (failed > 0) process.exitCode = 1;
