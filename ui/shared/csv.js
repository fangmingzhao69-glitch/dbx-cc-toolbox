export function parseCsv(text, separator = ',') {
  const rows = [];
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  let row = [], field = '', quoted = false, closed = false, started = false;
  function finishField() {
    row.push(field);
    field = '';
    closed = false;
  }
  function finishRecord() {
    if (started || field.trim()) {
      finishField();
      rows.push(row);
    }
    row = [];
    field = '';
    started = closed = false;
  }
  const syntaxError = message => new Error('CSV 第 ' + (rows.length + 1) + ' 条记录：' + message);

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else field += ch;
    } else if (ch === separator) {
      started = true;
      finishField();
    } else if (ch === '\n' || ch === '\r') {
      finishRecord();
      if (ch === '\r' && source[i + 1] === '\n') i++;
    } else if (ch === '"' && !closed && field === '') {
      quoted = started = true;
    } else {
      if (closed || ch === '"') throw syntaxError('引号位置不正确');
      field += ch;
    }
  }
  if (quoted) throw syntaxError('带引号的字段没有闭合');
  finishRecord();
  return rows;
}

export function csvTable(text, separator = ',') {
  const [header, ...rows] = parseCsv(text, separator);
  if (!header) throw new Error('文件没有表头');
  const columns = header.map((name, index) => name.trim() || 'col_' + (index + 1));
  if (new Set(columns).size !== columns.length) throw new Error('CSV 表头有重复列名，请先修正');
  const bad = rows.findIndex(row => row.length !== columns.length);
  if (bad >= 0) throw new Error('第 ' + (bad + 1) + ' 条数据有 ' + rows[bad].length + ' 列，表头有 ' + columns.length + ' 列');
  return { columns, rows };
}

export async function readCsvFile(file, options = {}) {
  const maxBytes = options.maxBytes ?? 128 * 1024 * 1024;
  if (file.size > maxBytes) throw new Error('文件超过 ' + Math.round(maxBytes / 1024 / 1024) + ' MiB，请拆分后再导入');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const separator = /\.tsv$/i.test(file.name) ? '\t' : ',';
  const utf16 = bytes[0] === 0xFF && bytes[1] === 0xFE ? 'utf-16le'
    : bytes[0] === 0xFE && bytes[1] === 0xFF ? 'utf-16be' : null;
  try { return { text: new TextDecoder(utf16 || 'utf-8', { fatal: true }).decode(bytes), separator, encoding: utf16 || 'UTF-8' }; }
  catch {
    if (utf16 || (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF))
      throw new Error('文件的 Unicode 编码不完整');
    try { return { text: new TextDecoder('gb18030', { fatal: true }).decode(bytes), separator, encoding: 'GB18030' }; }
    catch { throw new Error('无法读取文件编码，请另存为 UTF-8'); }
  }
}

// 大文件预览用的索引式 CSV：只保存每条记录的起止偏移，按需解析可见行。
// 校验与错误文案与 csvTable 保持一致，避免大文件换一套行为。
export function indexCsv(text, separator = ',') {
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  const starts = [];
  const ends = [];
  let recordStart = 0;
  let fieldCount = 1;
  let started = false;
  let closed = false;
  let quoted = false;
  let fieldIsEmpty = true;
  let fieldHasNonSpace = false;
  let headerFieldCount = -1;
  let badRow = -1;
  let badCount = 0;
  const syntaxError = message => new Error('CSV 第 ' + (starts.length + 1) + ' 条记录：' + message);
  const pushRecord = end => {
    const index = starts.length;
    starts.push(recordStart);
    ends.push(end);
    if (index === 0) headerFieldCount = fieldCount;
    else if (fieldCount !== headerFieldCount && badRow < 0) { badRow = index - 1; badCount = fieldCount; }
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { fieldIsEmpty = false; fieldHasNonSpace = true; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else { fieldIsEmpty = false; if (/\S/.test(ch)) fieldHasNonSpace = true; }
    } else if (ch === separator) {
      started = true;
      fieldCount++;
      closed = false;
      fieldIsEmpty = true;
      fieldHasNonSpace = false;
    } else if (ch === '\n' || ch === '\r') {
      if (started || fieldHasNonSpace) pushRecord(i);
      if (ch === '\r' && source[i + 1] === '\n') i++;
      recordStart = i + 1;
      fieldCount = 1;
      started = closed = quoted = false;
      fieldIsEmpty = true;
      fieldHasNonSpace = false;
    } else if (ch === '"' && !closed && fieldIsEmpty) {
      quoted = true;
      started = true;
    } else {
      if (closed || ch === '"') throw syntaxError('引号位置不正确');
      fieldIsEmpty = false;
      if (/\S/.test(ch)) fieldHasNonSpace = true;
    }
  }
  if (quoted) throw syntaxError('带引号的字段没有闭合');
  if (started || fieldHasNonSpace) pushRecord(source.length);
  if (!starts.length) throw new Error('文件没有表头');
  const header = parseCsv(source.slice(starts[0], ends[0]), separator)[0] || [];
  const columns = header.map((name, index) => name.trim() || 'col_' + (index + 1));
  if (new Set(columns).size !== columns.length) throw new Error('CSV 表头有重复列名，请先修正');
  if (badRow >= 0) throw new Error('第 ' + (badRow + 1) + ' 条数据有 ' + badCount + ' 列，表头有 ' + columns.length + ' 列');
  const rowCount = starts.length - 1;
  const parseRow = index => {
    if (!Number.isInteger(index) || index < 0 || index >= rowCount) return null;
    return parseCsv(source.slice(starts[index + 1], ends[index + 1]), separator)[0] || [];
  };
  return {
    columns,
    rowCount,
    row: parseRow,
    rowText(index) {
      if (!Number.isInteger(index) || index < 0 || index >= rowCount) return '';
      return source.slice(starts[index + 1], ends[index + 1]);
    },
    matches(queryLower) {
      const query = String(queryLower || '').toLowerCase();
      const found = [];
      for (let index = 0; index < rowCount; index++) {
        if (!query) { found.push(index); continue; }
        // 先用原始行文本快速过滤，再按解析后的字段确认，避免大文件搜索时逐行建数组。
        if (!source.slice(starts[index + 1], ends[index + 1]).toLowerCase().includes(query)) continue;
        if (parseRow(index).some(value => value.toLowerCase().includes(query))) found.push(index);
      }
      return found;
    },
    matchAt(index, queryLower) {
      const query = String(queryLower || '').toLowerCase();
      return !query || source.slice(starts[index + 1], ends[index + 1]).toLowerCase().includes(query)
        && parseRow(index).some(value => value.toLowerCase().includes(query));
    },
  };
}

export function rowsToCsvText(rows) {
  return rows.map(row => Array.from(row, cell => {
    const value = cell == null ? '' : String(cell);
    return /[",\r\n]/.test(value) || (value === '' && row.length === 1)
      ? '"' + value.replace(/"/g, '""') + '"' : value;
  }).join(',')).join('\r\n');
}
