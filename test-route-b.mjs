import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openTestBrowser } from './scripts/browser-test-support.mjs';
import { samplePrintPdf } from './scripts/print-test-fixtures.mjs';
import installDbfSamples from './ui/tools/dbfstudio/samples.js';

const root = path.resolve('ui');
const base = 'http://dbx-plugin.localhost/com.cctoolbox.jsongrid/';
const policy = "default-src 'none'; script-src 'unsafe-inline' blob: http://dbx-plugin.localhost; style-src 'unsafe-inline' blob:; img-src data: blob: http://dbx-plugin.localhost; font-src data: blob: http://dbx-plugin.localhost; connect-src 'none'; media-src data: blob: http://dbx-plugin.localhost;";
const browser = await openTestBrowser();

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 950 });
  const errors = [], violations = [], saved = [], queries = [], copied = [];
  const dbfRuntime = {};
  installDbfSamples(dbfRuntime);
  const fixture = dbfRuntime.DBF_SAMPLES['req.dbf'].b64;
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.text().includes('Content Security Policy')) violations.push(message.text());
  });
  await page.exposeFunction('testSave', (options, data) => {
    saved.push({ ...options, data: Buffer.from(data) });
    return { saved: true };
  });
  await page.exposeFunction('testQuery', request => {
    queries.push(request);
    return { rows: [[7]], columns: [{ name: 'count' }], elapsedMs: 1 };
  });
  await page.exposeFunction('testCopy', text => { copied.push(text); });
  const markdownPath = 'C:/fixtures/demo.md';
  const markdownFiles = new Map([[markdownPath, '# 集成示例\r\n\r\n| A | B |\r\n|---|---|\r\n| 1 | 2 |\r\n']]);
  const markdownCalls = [];
  await page.exposeFunction('testMarkdown', (method, params) => {
    markdownCalls.push({ method, params });
    switch (method) {
      case 'app/dataDir': return { dir: 'C:/drafts/markdown-editor' };
      case 'fs/pickFile': return { path: markdownPath };
      case 'fs/pickSaveFile': return { path: 'C:/fixtures/' + String(params.name).split(/[\\/]/).at(-1) };
      case 'fs/read':
        if (!markdownFiles.has(params.path)) throw new Error('missing fixture');
        return { content: markdownFiles.get(params.path), mtime: 1000 };
      case 'fs/write': markdownFiles.set(params.path, params.content); return { mtime: 1001 };
      case 'fs/stat': return { exists: markdownFiles.has(params.path), mtime: 1000 };
      case 'export/pdf': return { success: true, path: params.target };
      default: throw new Error('unexpected Markdown request: ' + method);
    }
  });
  await page.exposeFunction('testDrawAsset', async asset => {
    const directory = path.join(root, 'tools', 'diagrams', 'runtime', 'drawio');
    const file = path.resolve(root, asset);
    assert.ok(file.startsWith(directory + path.sep), asset);
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.xml': 'text/xml' };
    const data = await fs.readFile(file);
    return { contentType: types[path.extname(file)], dataBase64: data.toString('base64') };
  });
  await page.setRequestInterception(true);
  page.on('request', async request => {
    if (!request.url().startsWith(base)) return request.continue();
    try {
      const file = path.resolve(root, decodeURIComponent(new URL(request.url()).pathname.slice('/com.cctoolbox.jsongrid/'.length)));
      assert.ok(file.startsWith(root + path.sep));
      const body = await fs.readFile(file);
      const types = { '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.css': 'text/css' };
      await request.respond({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': types[path.extname(file)] }, body });
    } catch { await request.respond({ status: 404, body: 'missing plugin asset' }); }
  });
  const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)];
  const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)" \/>/g)];
  let source = html;
  // DBX inlines HTML-declared local styles and legacy scripts. Packaged ES modules keep their asset URL.
  for (const [tag, file] of styles) {
    const css = await fs.readFile(path.join(root, file), 'utf8');
    source = source.replace(tag, () => '<style>' + css + '</style>');
  }
  for (const [tag, file] of scripts) {
    const script = await fs.readFile(path.join(root, file), 'utf8');
    source = source.replace(tag, () => '<script>' + script.replace(/<\/script/gi, '<\\/script') + '</script>');
  }
  source = source.replace('src="js/app.js"', 'src="' + base + 'js/app.js"');
  const sdk = '<script>const prefs=new Map();let connectionListener, saving;window.dbxPlugin={ready:Promise.resolve(),' +
    'locale:"zh-CN",capabilities:{storage:true,connectionsApi:true,dataApi:true,clipboardRead:true,clipboardWrite:true,fileTransfer:{beginSave:true}},' +
    'storage:{get:key=>Promise.resolve(prefs.get(key)??null),set:(key,value)=>Promise.resolve(prefs.set(key,value)),delete:key=>Promise.resolve(prefs.delete(key))},' +
    'getConnections:()=>Promise.resolve([{id:"c1",name:"Test",dialect:"postgres",connected:true}]),queryData:request=>testQuery(request),' +
    'saveFile:(info,bytes)=>testSave(info,Array.from(bytes)),readAsset:file=>testDrawAsset(file),copy:text=>testCopy(text),clipboard:{readText:async()=>JSON.stringify({clipboardValue:true})},workbench:{onClose:()=>{}},' +
    'fileTransfer:{beginSave:async opts=>{saving={opts,bytes:[]};return {handleId:"file",chunkBytes:1024};},cancel:async()=>{},' +
    'write:async(_id,offset,data)=>{const bytes=typeof data==="string"?Array.from(atob(data), c=>c.charCodeAt(0)):Array.from(data);saving.bytes.push(...bytes);return {written:bytes.length,nextOffset:offset+bytes.length};},finish:async()=>testSave(saving.opts,saving.bytes)},' +
    'onContext:listener=>{connectionListener=listener;},' +
    'invoke:async (m,p)=>m.startsWith("markdown/")?testMarkdown(m.slice(9),p):m==="dbf/info"?{source:"file",path:"req.dbf",encoding:"auto",allowWrite:false,tables:[{name:"req.dbf",size:' + Buffer.from(fixture, 'base64').length + '}]}:' +
    'm==="dbf/read"?{dataBase64:"' + fixture + '",eof:true}:' +
    'm.endsWith("/open")?{id:"1"}:m.endsWith("/execute")?{length:4}:m.endsWith("/read")?{data:"bnVsbA==",length:4}:null};' +
    'window.emitTestContext=value=>connectionListener(value);</script>';
  source = source.replace('<head>', () => '<head><base href="' + base + '"><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + sdk);
  await page.setContent('<iframe sandbox="allow-scripts" style="width:1480px;height:920px"></iframe>');
  await page.$eval('iframe', (frame, html) => { frame.srcdoc = html; }, source);
  const frame = await (await page.$('iframe')).contentFrame();
  await frame.waitForSelector('.side-item[data-tool=xml]');
  const show = id => frame.click('[data-tool="' + id + '"]');
  assert.equal(await frame.$$eval('.side-item', items => items.length), 20);
  await frame.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', {
    code: 'KeyK', key: 'K', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true,
  })));
  assert.equal(await frame.evaluate(() => document.activeElement.id), 'tool-search');
  await frame.type('#tool-search', 'CSV');
  assert.equal(await frame.$$eval('.side-item:not([hidden])', items => items.length), 2);
  await page.keyboard.press('Enter');
  assert.equal(await frame.$eval('#tool-csvviewer', el => el.hidden), false);
  await frame.evaluate(() => {
    const csv = ['id,名称', ...Array.from({ length: 240 }, (_, i) => (i + 1) + ',第' + (i + 1) + '项'), '241,独有终点'].join('\n');
    const transfer = new DataTransfer();
    transfer.items.add(new File([csv], 'preview.csv'));
    const input = document.querySelector('#csv-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  });
  await frame.waitForFunction(() => document.querySelector('#csv-range').textContent.includes('241 行'));
  await frame.click('#csv-next');
  assert.match(await frame.$eval('#csv-range', el => el.textContent), /101–200/);
  await frame.type('#csv-search', '独有终点');
  await frame.waitForFunction(() => document.querySelector('#csv-table tr.row')?.textContent.includes('独有终点'));
  assert.equal(await frame.$eval('#csv-table .row .rownum', el => el.textContent), '241');
  console.log('PASS sidebar shortcut, keyboard search, whole-file CSV search and paging');

  await show('dbfstudio');
  const dbf = '#tool-dbfstudio .dbf-studio-host >>> ';
  await frame.waitForSelector(dbf + '.stage.is-ready');
  assert.equal(await frame.$eval(dbf + '.app', node => getComputedStyle(node).display), 'grid');
  await frame.click(dbf + '#sampleRow button');
  await frame.waitForSelector(dbf + '#gridBody tr[data-row]');
  assert.match(await frame.$eval(dbf + '#gridHead', node => node.textContent), /SBBH/);
  await show('json');
  assert.equal(await frame.$eval('#tool-dbfstudio', node => node.hidden), true);
  await show('dbfstudio');
  assert.match(await frame.$eval(dbf + '#fileName', node => node.textContent), /S68.DBF/);
  await frame.evaluate(() => window.emitTestContext({
    connectionId: 'other', providerId: 'different-provider', connectionType: 'different-provider',
  }));
  assert.match(await frame.$eval(dbf + '#fileName', node => node.textContent), /S68.DBF/);
  await show('json');
  await frame.evaluate(() => window.emitTestContext({
    connectionId: 'dbf-1', providerId: 'com.cctoolbox.jsongrid.dbf', connectionType: 'cc-dbf',
  }));
  await frame.waitForFunction(() => document.querySelector('.dbf-studio-host')?.shadowRoot
    .querySelector('#fileName')?.textContent === 'req.dbf');
  assert.equal(await frame.$eval('#tool-dbfstudio', node => node.hidden), false);
  await frame.click(dbf + '#gridBody tr[data-row] td[data-col="0"]');
  await page.keyboard.press('F2');
  await frame.waitForSelector(dbf + 'td.editing input');
  await page.keyboard.type('NEW');
  await page.keyboard.press('Enter');
  assert.equal(await frame.$eval(dbf + '#gridBody tr[data-row] td[data-col="0"]', node => node.textContent), 'NEW');
  await frame.click(dbf + '#saveBtn');
  await frame.waitForFunction(() => document.querySelector('.dbf-studio-host').shadowRoot
    .querySelector('#toasts').textContent.includes('已保存 req.dbf'));
  const dbfFile = saved.find(file => file.name === 'req.dbf');
  assert.equal(dbfFile.data.readUInt32LE(4), 1);
  assert.equal(dbfFile.data.toString('ascii', dbfFile.data.readUInt16LE(8) + 1, dbfFile.data.readUInt16LE(8) + 4), 'NEW');
  assert.ok(dbfFile.data.length > 512);
  saved.splice(saved.indexOf(dbfFile), 1);
  await frame.evaluate(sample => {
    const original = window.dbxPlugin.invoke;
    window.dbxPlugin.invoke = (method, params) => {
      if (method === 'dbf/info') return Promise.resolve({
        source: 'file', path: 'other/T1600001.DBF', encoding: 'auto', allowWrite: false,
        tables: [{ name: 'T1600001.DBF', size: atob(sample).length }],
      });
      if (method === 'dbf/read') return Promise.resolve({ dataBase64: sample, eof: true });
      return original(method, params);
    };
    window.emitTestContext({ connectionId: 'dbf-1', providerId: 'com.cctoolbox.jsongrid.dbf' });
  }, dbfRuntime.DBF_SAMPLES['T1600001.DBF'].b64);
  await frame.waitForFunction(() => document.querySelector('.dbf-studio-host').shadowRoot
    .querySelector('#fileName').textContent === 'T1600001.DBF');

  await frame.click(dbf + '#columnsBtn');
  await frame.evaluate(() => {
    const shadow = document.querySelector('.dbf-studio-host').shadowRoot;
    [...shadow.querySelectorAll('#menuRoot .menu-item')].find(item => item.firstElementChild.textContent === 'SJLX').click();
  });
  await frame.type(dbf + '#filterInput', 'no-matching-dbf-row');
  await frame.waitForFunction(() => document.querySelector('.dbf-studio-host').shadowRoot
    .querySelectorAll('#gridBody tr[data-row]').length === 0);
  await frame.click(dbf + '#exportBtn');
  await frame.select(dbf + '#modalRoot .form-grid:first-child .form-row:nth-child(2) select', 'all');
  await frame.click(dbf + '#modalRoot .modal-foot button.primary');
  await frame.waitForFunction(() => document.querySelector('.dbf-studio-host').shadowRoot
    .querySelector('#toasts').textContent.includes('已导出'));
  const [header, first, ...remaining] = saved.pop().data.toString('utf8').trim().split(/\r?\n/);
  assert.match(header, /^XH,/);
  assert.match(first, /^00000001,/);
  assert.equal(remaining.length, 2);
  await frame.evaluate(packs => {
    const transfer = new DataTransfer();
    for (const name of ['T1600001.DBF', 'S68.DBF']) {
      transfer.items.add(new File([Uint8Array.from(atob(packs[name].b64), char => char.charCodeAt(0))], name));
    }
    document.querySelector('.dbf-studio-host').shadowRoot.querySelector('.stage')
      .dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: transfer }));
  }, dbfRuntime.DBF_SAMPLES);
  await frame.waitForFunction(() => document.querySelector('.dbf-studio-host').shadowRoot
    .querySelector('#stTrace')?.textContent.includes('本地文件'));
  await frame.click(dbf + '#fileChip');
  await frame.evaluate(() => {
    const shadow = document.querySelector('.dbf-studio-host').shadowRoot;
    [...shadow.querySelectorAll('#menuRoot .menu-item')]
      .find(item => item.firstElementChild.textContent === 'S68.DBF').click();
  });
  await frame.waitForFunction(() => document.querySelector('.dbf-studio-host').shadowRoot
    .querySelector('#fileName').textContent === 'S68.DBF');
  const term = await frame.$eval(dbf + '#gridBody tr[data-row] td[data-col="1"]', cell => cell.textContent);
  await frame.focus(dbf + '#gridScroll');
  await page.keyboard.down('Control');
  await page.keyboard.down('Shift');
  await page.keyboard.press('F');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await frame.waitForSelector(dbf + '.ws-input');
  await frame.type(dbf + '.ws-input', term);
  await frame.waitForSelector(dbf + '.ws-item');
  await frame.click(dbf + '.ws-item');
  assert.equal(await frame.$eval(dbf + '#modalRoot', modal => modal.hidden), true);
  await page.$eval('iframe', iframe => { iframe.style.width = '1250px'; });
  await frame.click(dbf + '#panelToggle');
  assert.equal(await frame.$eval(dbf + '.detail', panel => getComputedStyle(panel).display), 'flex');
  await frame.click(dbf + '#detailClose');
  assert.equal(await frame.$eval(dbf + '.detail', panel => getComputedStyle(panel).display), 'none');
  await page.$eval('iframe', iframe => { iframe.style.width = '1480px'; });
  console.log('PASS DBF offline samples, editing, Save As, same-ID connection refresh, all rows, hidden columns and local table switch');

  // Exercise the actual CodeMirror and nested grid in the DBX-style sandbox.
  await show('json');
  const sourceJson = '{"a.b":[{"name":"Before","id":9007199254740993}],"missing":null}';
  await frame.$eval('#editor', (editor, text) => {
    editor.value = text;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }, sourceJson);
  const tabCount = await frame.$$eval('#tabs .tab', tabs => tabs.length);
  await frame.click('#open-json-grid');
  const jsonGrid = '#tool-jsonworkbench .cc-json-workbench-surface >>> ';
  await frame.waitForFunction(text => document.querySelector('.cc-json-workbench-surface')?.shadowRoot
    ?.querySelector('.cm-content')?.textContent === text, {}, sourceJson);
  await frame.waitForSelector(jsonGrid + '[data-grid-path=\'["a.b"]\']');
  const before = await frame.evaluateHandle(() => {
    const root = document.querySelector('.cc-json-workbench-surface').shadowRoot;
    return [...root.querySelectorAll('.jg-value')].find(element => element.textContent === '"Before"');
  });
  await before.asElement().focus();
  await page.keyboard.press('F2');
  await before.dispose();
  await frame.waitForSelector(jsonGrid + '.jg-inline-editor input');
  await frame.$eval(jsonGrid + '.jg-inline-editor input', input => input.select());
  await page.keyboard.type('After');
  await page.keyboard.press('Enter');
  const edited = await frame.$eval(jsonGrid + '.cm-content', node => node.textContent);
  assert.match(edited, /After/);
  assert.match(edited, /9007199254740993/);
  await frame.click(jsonGrid + 'button[aria-label="撤销"]');
  assert.match(await frame.$eval(jsonGrid + '.cm-content', node => node.textContent), /Before/);
  await frame.click(jsonGrid + 'button[aria-label="重做"]');
  await frame.click(jsonGrid + '#tree-tab');
  const search = await frame.waitForSelector(jsonGrid + 'input[aria-label="搜索键和值…"]');
  await search.type('After');
  await frame.waitForFunction(() => document.querySelector('.cc-json-workbench-surface').shadowRoot
    .querySelector('.selection-bar code').textContent === '$["a.b"][0].name');
  await frame.click(jsonGrid + 'button[aria-label="复制 JSONPath"]');
  assert.equal(copied.pop(), '$["a.b"][0].name');
  await frame.click(jsonGrid + '.file-actions .primary-button');
  await frame.waitForFunction(() => document.querySelector('.cc-json-workbench-surface').shadowRoot
    .querySelector('.toast')?.textContent.includes('已导出'));
  assert.match(saved.pop().data.toString(), /9007199254740993/);
  await frame.evaluate(() => {
    const root = document.querySelector('.cc-json-workbench-surface').shadowRoot;
    [...root.querySelectorAll('button')].find(button => button.textContent.trim() === '送到 JSON 解析').click();
  });
  assert.equal(await frame.$$eval('#tabs .tab', tabs => tabs.length), tabCount + 1);
  assert.match(await frame.$eval('#editor', editor => editor.value), /After/);
  assert.equal(await frame.$eval('#tool-jsonworkbench', panel => panel.hidden), true);
  await show('jsonworkbench');
  assert.match(await frame.$eval(jsonGrid + '.cm-content', node => node.textContent), /After/);
  assert.equal(await frame.evaluate(() => document.documentElement.dataset.appearance), undefined);
  await frame.evaluate(() => {
    const root = document.querySelector('.cc-json-workbench-surface').shadowRoot;
    [...root.querySelectorAll('.file-actions button')].find(button => button.textContent.trim() === '粘贴').click();
  });
  await frame.waitForFunction(() => document.querySelector('.cc-json-workbench-surface').shadowRoot
    .querySelector('.cm-content').textContent.includes('clipboardValue'));
  // The sidebar now fits its longest title (~147px) instead of a fixed 190px, so the
  // workbench needs a slightly narrower iframe to cross its 640px stacked-layout breakpoint.
  await page.$eval('iframe', iframe => { iframe.style.width = '760px'; });
  const narrow = await frame.$eval(jsonGrid + '.workbench', pane => {
    const handle = pane.querySelector('.resize-handle');
    return { columns: getComputedStyle(pane).gridTemplateColumns, cursor: getComputedStyle(handle).cursor };
  });
  assert.equal(narrow.columns.trim().split(/\s+/).length, 1);
  assert.equal(narrow.cursor, 'row-resize');
  await page.$eval('iframe', iframe => { iframe.style.width = '1480px'; });
  console.log('PASS JSON workbench lossless edit, undo/redo, tree search and JSONPath, host paste/save and round-trip to classic tabs');

  await show('jsondiff');
  await frame.evaluate(() => {
    const left = document.querySelector('#diff-left'), right = document.querySelector('#diff-right');
    left.value = '{"id":9007199254740992}';
    right.value = '{"id":9007199254740993}';
    right.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
  });
  assert.match(await frame.$eval('#diff-hint', el => el.textContent), /修改 1/);
  await frame.type('#diff-right', 'x');
  assert.match(await frame.$eval('#diff-result', el => el.textContent), /开始比对/);
  console.log('PASS JSON diff detects large-number changes and removes stale results after edits');

  await show('import');
  await frame.$eval('#import-source', input => { input.value = 'id,serial\n9007199254740993123,0007'; });
  await frame.click('#import-run');
  assert.match(await frame.$eval('#import-sql', el => el.value), /\(9007199254740993123, '0007'\)/);
  await frame.type('#import-source', 'x');
  assert.equal(await frame.$eval('#import-sql', el => el.value), '');
  assert.equal(await frame.$eval('#import-copy', el => el.disabled), true);
  await show('quicksheet');
  await frame.click('#sheet-columns .sheet-col:nth-child(2) .col-pk');
  await frame.click('#sheet-run');
  assert.match(await frame.$eval('#sheet-sql', el => el.value), /PRIMARY KEY \("id", "name"\)/);
  console.log('PASS SQL preserves exact input, clears obsolete output, and emits one composite key');

  await show('xml');
  assert.equal(await frame.$eval('.xml-split', el => getComputedStyle(el).display), 'grid');
  const unchanged = await frame.evaluate(() => {
    document.querySelector('#xml-sample').click();
    const editor = document.querySelector('#xml-editor');
    editor.value = '<p>前 <b>加粗</b> 后</p>';
    editor.dispatchEvent(new Event('input'));
    document.querySelector('#xml-format').click();
    return editor.value;
  });
  assert.equal(unchanged, '<p>前 <b>加粗</b> 后</p>');
  await show('json');
  await show('xml');
  assert.equal(await frame.$eval('#xml-editor', editor => editor.value), unchanged);
  await frame.click('#xml-export');
  await frame.waitForFunction(() => document.querySelector('#status').textContent === '已导出 CSV');
  assert.match(saved.at(-1).data.toString(), /加粗/);
  console.log('PASS DBX CSP loads XML CSS, preserves current mixed content and exports through host');

  await frame.evaluate(() => {
    const file = document.querySelector('#xml-file');
    const source = '<?xml version="1.0" encoding="UTF-16"?><r><a>中文</a><b/></r>';
    const bytes = new Uint8Array(2 + 2 * source.length);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, 0xFEFF, true);
    for (let i = 0; i < source.length; i++) view.setUint16(2 + i * 2, source.charCodeAt(i), true);
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'input.xml', { type: 'application/xml' }));
    file.files = transfer.files;
    file.dispatchEvent(new Event('change'));
  });
  await frame.waitForFunction(() => document.querySelector('#xml-editor').value.includes('<a>中文</a>'));
  await frame.select('#xml-indent', 'tab');
  await frame.click('#xml-format');
  assert.match(await frame.$eval('#xml-editor', el => el.value), /\n\t<a>中文<\/a>\n\t<b\/>/);
  await frame.click('#xml-compress');
  const compressed = '<?xml version="1.0" encoding="UTF-16"?><r><a>中文</a><b/></r>';
  assert.equal(await frame.$eval('#xml-editor', el => el.value), compressed);
  await frame.click('#xml-copy');
  await frame.waitForFunction(() => document.querySelector('#status').textContent === '已复制到剪贴板');
  assert.equal(copied.at(-1), compressed);
  console.log('PASS XML imports UTF-16 files, formats with chosen indentation, compresses and copies');

  await show('escape');
  assert.equal(await frame.$eval('.escape-workspace', el => getComputedStyle(el).display), 'grid');
  await frame.$eval('#escape-input', el => { el.value = '中😀 é +%'; });
  await frame.click('#escape-encode');
  assert.equal(await frame.$eval('#escape-output', el => el.value), '%u4E2D%uD83D%uDE00%20%E9%20+%25');
  await frame.click('#escape-reuse');
  await frame.click('#escape-decode');
  assert.equal(await frame.$eval('#escape-output', el => el.value), '中😀 é +%');
  await frame.click('#escape-copy');
  await frame.waitForFunction(() => document.querySelector('#status').textContent === '已复制到剪贴板');
  assert.equal(copied.at(-1), '中😀 é +%');
  await show('json');
  await show('escape');
  assert.equal(await frame.$eval('#escape-output', el => el.value), '中😀 é +%');
  await frame.click('#escape-clear');
  assert.ok(await frame.$eval('#escape-copy', el => el.disabled));
  console.log('PASS Escape tools round-trip and copy Unicode text in the DBX sandbox');

  await show('drawboard');
  await frame.$eval('#draw-canvas', canvas => {
    const pixels = canvas.getContext('2d');
    pixels.fillStyle = 'red'; pixels.fillRect(0, 0, 5, 5);
  });
  await show('json');
  await show('drawboard');
  assert.deepEqual(await frame.$eval('#draw-canvas', canvas => Array.from(canvas.getContext('2d').getImageData(1, 1, 1, 1).data)), [255, 0, 0, 255]);
  await frame.click('#draw-save');
  await frame.waitForFunction(() => document.querySelector('#status').textContent === '已导出 PNG');
  assert.equal(saved.at(-1).data.subarray(1, 4).toString(), 'PNG');
  console.log('PASS drawing state survives panel switches and uses binary host export');

  await show('csvcompare');
  await frame.evaluate(() => {
    for (const [side, text] of Object.entries({ a: 'id,name\n1,old\n1,keep', b: 'id,name\n1,keep' })) {
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], side + '.csv'));
      const input = document.querySelector('#cmp-file-' + side);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
    }
  });
  await frame.waitForFunction(() => /a\.csv.*b\.csv/.test(document.querySelector('#cmp-hint').textContent));
  await show('json');
  await show('csvcompare');
  await frame.type('#cmp-keys', 'id');
  await frame.click('#cmp-run');
  assert.match(await frame.$eval('#cmp-summary', e => e.textContent), /A 文件存在重复主键/);
  console.log('PASS CSV uploads persist across switches and duplicate keys cannot report a match');
  await frame.evaluate(() => {
    for (const [side, text] of Object.entries({ a: 'id,old\n1,a', b: 'id,new\n1,b' })) {
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], side + '-fresh.csv'));
      const input = document.querySelector('#cmp-file-' + side);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
    }
  });
  await frame.waitForFunction(() => !document.querySelector('#cmp-run').disabled);
  await frame.click('#cmp-run');
  assert.match(await frame.$eval('#cmp-result', el => el.textContent), /新增列.*new.*删除列.*old/);
  await frame.type('#cmp-keys', 'x');
  assert.equal(await frame.$eval('#cmp-export', el => el.disabled), true);
  console.log('PASS CSV schema differences are visible and changed keys invalidate exports');

  await show('validation');
  await frame.evaluate(() => {
    const get = id => document.getElementById('val-' + id);
    for (const rule of ['null', 'dup', 'len']) get(rule).checked = false;
    get('enum').checked = true;
    get('enum-values').value = 'approved';
    get('regex').value = '^approved$';
    get('rule-fields').value = 'status';
    get('source').value = 'status,id\nrejected,1\nwrong,2';
    get('offline-run').click();
  });
  assert.match(await frame.$eval('#val-offline-result .diff-summary', e => e.textContent), /发现问题 4 处/);
  await frame.type('#val-source', 'x');
  assert.equal(await frame.$eval('#val-offline-export', el => el.disabled), true);
  await frame.waitForFunction(() => !!document.querySelector('#val-connection option[value=c1]'));
  await frame.select('#val-connection', 'c1');
  await frame.evaluate(() => {
    document.querySelector('#val-table').value = 'public.order details';
    document.querySelector('#val-columns').value = 'order';
    document.querySelector('#val-enum').checked = false;
    document.querySelector('#val-null').checked = true;
  });
  await frame.click('#val-run');
  await frame.waitForFunction(() => document.querySelector('#val-result').textContent.includes('空值检查'));
  assert.equal(queries.at(-1).sql, 'SELECT COUNT(*) AS null_count FROM "public"."order details" WHERE "order" IS NULL');
  await show('home');
  await frame.click('#home-refresh');
  await frame.waitForSelector('.home-test');
  await frame.click('.home-test');
  await frame.waitForFunction(() => document.querySelector('.home-count').textContent.includes('7'));
  assert.equal(queries.at(-1).connectionId, 'c1');
  await frame.click('.home-link[data-goto=json]');
  assert.equal(await frame.$eval('#tool-json', el => el.hidden), false);
  console.log('PASS offline checks report wholly invalid columns and home uses DBX and registry navigation');

  await show('printtools');
  await frame.waitForSelector('.cc-print-tools .app-main');
  assert.equal(await frame.$$eval('.cc-print-tools .tab-item', tabs => tabs.map(tab => tab.textContent.trim()).join(',')), '发票,车票,证件');
  await frame.evaluate(encoded => {
    const input = document.querySelector('.cc-print-tools input[type=file]');
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(encoded), char => char.charCodeAt(0))], 'sample.pdf', { type: 'application/pdf' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }, samplePrintPdf().toString('base64'));
  await frame.waitForFunction(() => document.querySelector('.cc-print-tools .app-footer .status-info')?.textContent.includes('2 张'));
  await frame.click('.cc-print-tools .app-footer .lp-btn-outline-blue');
  await frame.waitForFunction(() => document.querySelector('.cc-print-tools .el-message')?.textContent.includes('已导出'));
  assert.equal(saved.at(-1).data.subarray(0, 5).toString(), '%PDF-');
  assert.ok(saved.at(-1).fileName.endsWith('.pdf'));
  await frame.click('.cc-print-tools .tab-item:nth-child(2)');
  assert.match(await frame.$eval('.cc-print-tools .status-info', el => el.textContent), /0 张/);
  await frame.click('.cc-print-tools .tab-item:nth-child(3)');
  await frame.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1a389c';
    ctx.fillRect(0, 0, 320, 160);
    const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([image], 'sample-card.png', { type: 'image/png' }));
    const input = document.querySelector('.cc-print-tools input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  });
  await frame.waitForSelector('.cc-print-tools .pe-confirm');
  await frame.click('.cc-print-tools .pe-confirm');
  await frame.waitForSelector('.cc-print-tools .tag-edited');
  await show('json');
  assert.equal(await frame.$eval('#tool-printtools', el => el.hidden), true);
  await show('printtools');
  await frame.click('.cc-print-tools .tab-item:nth-child(1)');
  assert.match(await frame.$eval('.cc-print-tools .status-info', el => el.textContent), /2 张/);
  console.log('PASS merged print workspace renders local PDF, exports PDF, isolates categories and corrects card images');

  const setPrintColor = color => frame.evaluate(text => {
    [...document.querySelectorAll('.cc-print-tools .el-radio-button')]
      .find(label => label.textContent.trim() === text).click();
  }, color);
  await setPrintColor('黑白');
  await frame.evaluate(() => {
    const rows = [...document.querySelectorAll('.cc-print-tools .setting-row')];
    const input = rows.find(row => row.querySelector('.sr-label')?.textContent === '份数').querySelector('input');
    input.focus();
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();
  });
  await frame.waitForFunction(() => /2\s*份/.test(document.querySelector('.cc-print-tools .status-info').textContent));
  const exportsBefore = saved.length;
  await frame.click('.cc-print-tools .app-footer .lp-btn-seal');
  for (let retry = 0; saved.length === exportsBefore && retry < 100; retry++) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(saved.length, exportsBefore + 1);
  const printPdf = saved.at(-1).data;
  assert.equal(printPdf.subarray(0, 5).toString(), '%PDF-');
  await setPrintColor('彩色');
  await frame.click('.cc-print-tools .tab-item:nth-child(2)');
  const importPrintPdf = (filename, bytes) => frame.evaluate((name, encoded) => {
    const transfer = new DataTransfer();
    const data = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    transfer.items.add(new File([data], name, { type: 'application/pdf' }));
    const input = document.querySelector('.cc-print-tools input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }, filename, bytes.toString('base64'));
  await importPrintPdf('copies.pdf', printPdf);
  await frame.waitForFunction(() => document.querySelector('.cc-print-tools .status-info')?.textContent.includes('4 张'));
  await frame.waitForFunction(() => {
    const canvas = document.querySelector('.cc-print-tools .page-wrapper:not(.page-off) canvas');
    if (!canvas || canvas.width <= 1) return false;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = false;
    for (let at = 0; at < pixels.length; at += 4) {
      if (pixels[at] !== pixels[at + 1] || pixels[at + 1] !== pixels[at + 2]) return false;
      if (pixels[at] < 220 && pixels[at + 3] > 250) painted = true;
    }
    return painted;
  });
  await importPrintPdf('large.pdf', samplePrintPdf(61));
  await frame.waitForFunction(() => document.querySelector('.cc-print-tools .status-info')?.textContent.includes('65 张'));
  assert.equal(await frame.$$eval('.cc-print-tools .page-canvas', canvases => canvases.filter(canvas => canvas.width > 1).length), 1);
  console.log('PASS black-and-white saved PDF, two complete copies, 61-page import and lazy preview');

  await show('dataconvert');
  const converterFrame = await frame.waitForSelector('.cc-dataconvert-frame');
  const converter = await converterFrame.contentFrame();
  await converter.waitForFunction(() => window.dbxPlugin?.capabilities?.storage && document.querySelector('#inputText + .CodeMirror')?.CodeMirror);
  await converter.evaluate(() => {
    enterConvertPair(null, 'json', 'yaml');
    inputEditor.setValue('{"team":"CC","count":3}');
    document.querySelector('#convertBtn').click();
  });
  await converter.waitForFunction(() => outputEditor.getValue().includes('team: CC'));
  assert.match(await converter.evaluate(() => outputEditor.getValue()), /count: 3/);
  await converter.click('#copyBtn');
  for (let retry = 0; !copied.at(-1)?.includes('team: CC') && retry < 40; retry++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.match(copied.at(-1), /team: CC/);
  const pages = await converter.$$eval('#navLinks > a', items => items.map(item => item.id));
  for (const id of ['navCsv','navDataSql','navQuery','navTime','navBytes','navQr','navChart','navUrl','navJson']) {
    assert.ok(pages.includes(id) || await converter.$('#' + id), id);
  }
  await converter.evaluate(() => {
    document.querySelector('#navCsv').click();
    csvSrcEditor.setValue('name,count\nalpha,3\nbeta,5');
    document.querySelector('#csvParse').click();
  });
  await converter.waitForFunction(() => document.querySelector('#csvGridWrap').textContent.includes('beta'));
  await converter.evaluate(() => document.querySelector('#navChart').click());
  await converter.click('#chartSample');
  await converter.waitForFunction(() => !!chartResult && !!document.querySelector('#chartCanvas canvas, #chartCanvas svg'));
  const beforeChartExport = saved.length;
  await converter.click('#chartExportSvg');
  for (let retry = 0; saved.length === beforeChartExport && retry < 60; retry++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.equal(saved.length, beforeChartExport + 1);
  assert.match(saved.at(-1).data.toString('utf8'), /<svg\b/);
  await converter.evaluate(() => document.querySelector('#navQr').click());
  await converter.evaluate(() => {
    const input = document.querySelector('#qrInput');
    if (input.nextElementSibling?.CodeMirror) input.nextElementSibling.CodeMirror.setValue('CC converter smoke');
    else { input.value = 'CC converter smoke'; input.dispatchEvent(new Event('input', { bubbles: true })); }
    document.querySelector('#qrGenBtn').click();
  });
  await converter.waitForFunction(() => !!document.querySelector('#qrWorkspace .qr-card-media svg'));
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await converter.waitForFunction(() => document.documentElement.dataset.dbxTheme === 'dark');
  const convertPalette = await converter.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-background').trim());
  assert.equal(convertPalette, '#0f1f14');
  await frame.waitForFunction(() => {
    const dbf = document.querySelector('.dbf-studio-host').shadowRoot.querySelector('.stage');
    const json = document.querySelector('.cc-json-workbench-surface');
    return dbf.dataset.dbxTheme === 'dark' && json.dataset.appearance === 'dark';
  });
  const palette = await frame.evaluate(() => {
    const dbf = document.querySelector('.dbf-studio-host').shadowRoot.querySelector('.stage');
    const json = document.querySelector('.cc-json-workbench-surface');
    const print = document.querySelector('.cc-print-tools');
    return [getComputedStyle(dbf).getPropertyValue('--bg').trim(),
      getComputedStyle(json).getPropertyValue('--jg-bg').trim(),
      getComputedStyle(print).getPropertyValue('--app-bg').trim(),
      getComputedStyle(print).getPropertyValue('--paper-a4').trim()];
  });
  assert.deepEqual(palette, ['#0f1f14', '#0f1f14', '#0f1f14', '#fff']);
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await converter.waitForFunction(() => document.documentElement.dataset.dbxTheme === 'light');
  console.log('PASS Data Converter sandbox, JSON/YAML, clipboard, offline chart and QR, and shared light/dark themes');

  await show('diagrams');
  const drawingFrame = await frame.waitForSelector('#tool-diagrams iframe');
  const diagram = await drawingFrame.contentFrame();
  await diagram.waitForSelector('.mini-bar', { visible: true, timeout: 25000 });
  const fixtureXml = '<mxfile><diagram id="smoke" name="Example"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
    '<mxCell id="2" value="CC start" style="rounded=1;whiteSpace=wrap;html=1" vertex="1" parent="1">' +
    '<mxGeometry x="30" y="30" width="120" height="50" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>';
  await diagram.evaluate(xml => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([xml], 'cc-smoke.drawio', { type: 'application/xml' }));
    const input = document.querySelector('input[type=file].hidden-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }, fixtureXml);
  await diagram.waitForFunction(() => window.__dbxDraw?.hasContent() && document.body.textContent.includes('CC start'));
  const nextOutput = async selector => {
    const previous = saved.length;
    await diagram.click(selector);
    for (let tries = 0; saved.length === previous && tries < 150; tries++) {
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.equal(saved.length, previous + 1, selector);
    return saved.at(-1);
  };
  const xmlFile = await nextOutput('.mini-bar .chip.primary');
  assert.equal(xmlFile.fileName, 'cc-smoke.drawio');
  assert.match(xmlFile.data.toString(), /<(mxfile|mxGraphModel)\b/);
  const png = await nextOutput('.mini-bar button[data-export="png"]');
  assert.equal(png.data.subarray(0, 4).toString('hex'), '89504e47');
  const svg = await nextOutput('.mini-bar button[data-export="svg"]');
  assert.match(svg.data.toString(), /<svg\b/);
  assert.equal(await diagram.evaluate(() => window.__dbxDraw.isDirty()), false);
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await diagram.waitForFunction(() => document.documentElement.dataset.dbxTheme === 'dark');
  assert.equal(await diagram.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-background').trim()), '#0f1f14');
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await show('json');
  await show('diagrams');
  assert.ok(await diagram.evaluate(() => document.body.textContent.includes('CC start')));
  await diagram.evaluate(() => {
    const ui = window.__dbxUi;
    ui.setMathEnabled(true);
    const graph = ui.editor.graph;
    const model = graph.getModel();
    model.setValue(model.getCell('2'), '\\(x^2\\)');
    graph.refresh();
  });
  await diagram.waitForFunction(() => document.querySelector('.geDiagramContainer mjx-container svg'), { timeout: 20000 });
  await diagram.evaluate(() => window.__dbxUi.actions.get('exit').funct());
  await diagram.waitForSelector('[role=alertdialog]', { visible: true });
  await diagram.click('[role=alertdialog] button:first-of-type');
  await diagram.waitForSelector('[role=alertdialog]', { hidden: true });
  assert.equal(await frame.$eval('#tool-diagrams', panel => panel.hidden), false);
  await diagram.evaluate(() => window.__dbxUi.actions.get('exit').funct());
  await diagram.waitForSelector('[role=alertdialog]', { visible: true });
  await diagram.click('[role=alertdialog] button:nth-of-type(2)');
  await frame.waitForFunction(() => !document.querySelector('#tool-diagrams iframe'));
  assert.equal(await frame.$eval('#tool-drawboard', panel => panel.hidden), false);
  console.log('PASS draw.io boots offline, imports editable XML, saves .drawio, exports PNG and SVG, and follows toolbox theme');
  console.log('PASS offline TeX rendering and exit confirmation in the drawing editor');

  await show('markdown');
  const markdownHost = await frame.waitForSelector('#tool-markdown iframe');
  const markdown = await markdownHost.contentFrame();
  await markdown.waitForSelector('.titlebar .menu-trigger');
  await markdown.evaluate(() => document.querySelector('.titlebar .menu-trigger').click());
  await markdown.evaluate(() => [...document.querySelectorAll('.dropdown-menu button')]
    .find(button => button.textContent.includes('打开文件…')).click());
  await markdown.waitForFunction(() => document.querySelector('.ProseMirror h1')?.textContent === '集成示例');
  const enterEdit = await markdown.$('.ProseMirror h1');
  await enterEdit.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' updated');
  await page.keyboard.down('Control');
  await page.keyboard.press('s');
  await page.keyboard.up('Control');
  for (let count = 0; !markdownFiles.get(markdownPath).includes('updated') && count < 100; count++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  const editedMarkdown = markdownFiles.get(markdownPath);
  assert.match(editedMarkdown, /示例 updated/);
  assert.ok(editedMarkdown.includes('| A | B |\r\n|---|---|\r\n| 1 | 2 |'));
  await markdown.click('.mode-indicator');
  await markdown.waitForFunction(() => document.querySelector('.cm-content')?.textContent.includes('updated'));
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await markdown.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await markdown.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-page').trim()), '#0f1f14');
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await show('json');
  await show('markdown');
  assert.match(await markdown.$eval('.cm-content', content => content.textContent), /updated/);
  assert.ok(markdownCalls.some(item => item.method === 'fs/read' && item.params.path === markdownPath));
  console.log('PASS Markdown rich text, literal Markdown preservation, source mode, native routing and shared theme');

  await show('spliteditor');
  await frame.waitForFunction(() => document.querySelector('#se-hint')?.textContent.startsWith('左右并排'));
  await frame.type('#se-text-left', 'CSP left');
  await frame.type('#se-text-right', 'CSP right');
  assert.equal(await frame.$eval('#se-text-right', el => el.value), 'CSP right');
  assert.equal(await frame.$eval('#se-text-left', el => getComputedStyle(el).whiteSpace), 'pre-wrap');
  await frame.click('#se-wrap');
  assert.equal(await frame.$eval('#se-text-left', el => getComputedStyle(el).whiteSpace), 'pre');
  await frame.click('#se-wrap');
  const beforeSplitSave = saved.length;
  await frame.click('#se-save-left');
  for (let tries = 0; saved.length === beforeSplitSave && tries < 100; tries++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.equal(saved.length, beforeSplitSave + 1);
  assert.equal(saved.at(-1).fileName, '未命名-左.txt');
  assert.equal(saved.at(-1).data.toString('utf8'), 'CSP left');
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  assert.equal(await frame.$eval('#se-text-left', el => getComputedStyle(el).color), 'rgb(215, 234, 217)');
  assert.equal(await frame.$eval('#se-text-left', el => getComputedStyle(el).backgroundColor), 'rgb(15, 31, 20)');
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await frame.type('#tool-search', 'Split Editor');
  assert.deepEqual(await frame.$$eval('.side-item:not([hidden])', items => items.map(item => item.dataset.tool)), ['spliteditor']);
  await frame.$eval('#tool-search', el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await show('json');
  console.log('PASS Split Editor dual panes, wrap, save, alias search and shared theme in the strict-CSP sandbox');

  const lifecycle = await frame.evaluate(async assetBase => {
    const { createToolShell } = await import(assetBase + 'js/registry.js');
    const controls = Object.fromEntries(['sidebar', 'main', 'title', 'actions'].map(key => [key, document.createElement('div')]));
    document.body.append(...Object.values(controls));
    let failures = 0, healthyMounts = 0, disposeCalls = 0;
    const shell = createToolShell({ ...controls, groups: [{ label: 'Test', tools: [
      { id: 'badprobe', title: 'Broken', mount() { if (!failures++) throw Error('first attempt'); } },
      { id: 'goodprobe', title: 'Healthy', mount(ctx, panel) {
        healthyMounts++;
        panel.textContent = 'keep me';
        return { dispose() { disposeCalls++; } };
      } },
    ] }], context: { toast() {}, settings: { get() {}, set() {} } } });
    const broken = controls.main.querySelector('#tool-badprobe');
    const initialFailure = broken.textContent.includes('first attempt');
    controls.sidebar.querySelector('[data-tool=goodprobe]').click();
    const healthy = controls.main.querySelector('#tool-goodprobe').textContent;
    controls.sidebar.querySelector('[data-tool=badprobe]').click();
    controls.sidebar.querySelector('[data-tool=goodprobe]').click();
    await Promise.all([shell.dispose(), shell.dispose()]);
    return { initialFailure, healthy, failures, healthyMounts, disposeCalls };
  }, base);
  assert.deepEqual(lifecycle, { initialFailure: true, healthy: 'keep me', failures: 2, healthyMounts: 1, disposeCalls: 1 });
  assert.deepEqual(errors, []);
  assert.deepEqual(violations, []);
  console.log('PASS tool mounting failures are isolated, retry works and disposal is idempotent');
} finally { await browser.close(); }
