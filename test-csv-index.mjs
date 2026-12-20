import assert from 'node:assert/strict';
import { csvTable, indexCsv, readCsvFile } from './ui/shared/csv.js';

let passed = 0;
const tests = [];
const test = (name, fn) => { tests.push([name, fn]); };

function sameAsTable(text, separator = ',') {
  let table, error;
  try { table = csvTable(text, separator); } catch (cause) { error = cause.message; }
  let indexed, indexedError;
  try { indexed = indexCsv(text, separator); } catch (cause) { indexedError = cause.message; }
  if (error || indexedError) { assert.equal(indexedError, error); return; }
  assert.deepEqual(indexed.columns, table.columns);
  assert.equal(indexed.rowCount, table.rows.length);
  for (let i = 0; i < table.rows.length; i += 1) assert.deepEqual(indexed.row(i), table.rows[i]);
}

test('indexCsv reads columns, rows on demand and search results', () => {
  const doc = indexCsv('id,name,note\n1,Alpha,"hello, world"\n2,Beta,x\n3,gamma,ALPHA');
  assert.deepEqual(doc.columns, ['id', 'name', 'note']);
  assert.equal(doc.rowCount, 3);
  assert.deepEqual(doc.row(0), ['1', 'Alpha', 'hello, world']);
  assert.deepEqual(doc.row(2), ['3', 'gamma', 'ALPHA']);
  assert.equal(doc.row(3), null);
  assert.equal(doc.row(-1), null);
  assert.equal(doc.rowText(1), '2,Beta,x');
  assert.deepEqual(doc.matches(''), [0, 1, 2]);
  assert.deepEqual(doc.matches('alpha'), [0, 2]);
  assert.deepEqual(doc.matches('hello, world'), [0]);
  assert.deepEqual(doc.matches('nothing-here'), []);
});

test('indexCsv matches csvTable for quoting, CRLF, CR, trailing newlines and BOM', () => {
  const cases = [
    'a,b\n1,2\n3,4\n',
    'a,b\r\n1,"x\r\ny"\r\n,\r\n',
    'id,note\r1,"a\r\nb"\r,\r',
    '\uFEFFa,b\n1,2',
    'only\n',
    'a,b\n\n1,2\n   \n3,4\n',
    '"quoted header",b\n"say ""hi""",2\n',
    'a,b\n1,"x""y"\n',
  ];
  for (const text of cases) sameAsTable(text);
  sameAsTable('id\tname\n1\t中文\n', '\t');
});

test('indexCsv keeps csvTable error messages', () => {
  sameAsTable('id,id\n1,2\n');
  sameAsTable('id\n"broken');
  sameAsTable('a,b\n1\n');
  sameAsTable('');
  sameAsTable('a,b\n1,"x"y\n');
  sameAsTable('a,b\n1,2\n3,4,5\n');
});

test('indexCsv agrees with csvTable on generated CSV strings', () => {
  let seed = 123456789;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pick = list => list[Math.floor(rnd() * list.length)];
  const alphabet = ['a', 'b', ' ', '\t', ',', '"', '\r', '\n'];
  for (let i = 0; i < 8000; i += 1) {
    const length = Math.floor(rnd() * 40);
    let text = '';
    for (let j = 0; j < length; j += 1) text += pick(alphabet);
    sameAsTable(text);
  }
});

test('readCsvFile keeps 128 MiB default and accepts an explicit preview limit', async () => {
  const bytes = new TextEncoder().encode('id,name\n1,demo\n2,test\n');
  const file = { size: 129 * 1024 * 1024, name: 'big.csv', async arrayBuffer() { return bytes.buffer; } };
  await assert.rejects(readCsvFile(file), /超过 128 MiB/);
  const loaded = await readCsvFile(file, { maxBytes: 256 * 1024 * 1024 });
  assert.equal(loaded.encoding, 'UTF-8');
  assert.equal(loaded.text, 'id,name\n1,demo\n2,test\n');
});

for (const [name, fn] of tests) { await fn(); passed += 1; console.log('PASS ' + name); }
console.log('CSV index: ' + passed + ' groups OK');
