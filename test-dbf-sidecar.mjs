import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSidecar } from './scripts/json-test-support.mjs';
import installSamples from './ui/tools/dbfstudio/samples.js';

process.env.CC_JSON_SIDECAR_EXE ??= fileURLToPath(new URL('./bin/win-x64/cc-invoice-sidecar.exe', import.meta.url));
const sidecar = await startSidecar();
try {
  const { invoke, directory } = sidecar;
  const init = await invoke('plugin/initialize',{host:{protocolVersions:[1]}});
  assert.ok(init.capabilities.includes('dbf/info'));
  if(init.plugin.id==='com.cctoolbox.jsongrid.preview'){
    assert.ok(init.capabilities.includes('cr/page'));
  }else{
    assert.ok(init.capabilities.includes('invoice/preview'));
    assert.equal((await invoke('invoice/version')).version, init.plugin.version);
  }
  const runtime = {};
  installSamples(runtime);
  const sample = Buffer.from(runtime.DBF_SAMPLES['S68.DBF'].b64, 'base64');
  const other = Buffer.from(runtime.DBF_SAMPLES['req.dbf'].b64, 'base64');
  const name = '示例.DBF';
  const file = path.join(directory, name);
  const memo = Buffer.from('synthetic memo');
  await fs.writeFile(file, sample);
  await fs.writeFile(path.join(directory, '示例.DBT'), memo);
  await fs.writeFile(path.join(directory, '示例.MDX'), Buffer.from('synthetic index marker'));
  await fs.writeFile(path.join(directory, 'req.dbf'), other);

  const connectionId = 'dbf-test';
  const connect = config => ({
    provider: { id: init.plugin.id+'.dbf', database_type: init.plugin.id.endsWith('.preview')?'cc-dbf-preview':'cc-dbf' },
    connection: { id: connectionId, external_config: config },
  });
  const single = connect({ source: 'file', file });
  assert.equal((await invoke('connection/test', single)).success, true);
  assert.equal((await invoke('connection/connect', single)).success, true);
  const info = await invoke('dbf/info', { connectionId });
  assert.equal(info.allowWrite, false);
  assert.equal(info.tables[0].name, name);
  assert.equal(info.tables[0].records, 1);
  assert.match(info.tables[0].indexes[0], /^示例\.mdx$/i);
  assert.deepEqual(Buffer.from((await invoke('dbf/read', { connectionId, name, offset: 0, length: 32 })).dataBase64, 'base64'), sample.subarray(0, 32));
  const memoResult = await invoke('dbf/read', { connectionId, name: '示例.DBT', length: 32 });
  assert.deepEqual(Buffer.from(memoResult.dataBase64, 'base64'), memo);
  await assert.rejects(invoke('dbf/read', { connectionId, name: 'req.dbf' }), /单个文件/);
  await assert.rejects(invoke('dbf/write-begin', { connectionId, name, size: sample.length }), /只读/);

  const folder = connect({ source: 'folder', folder: directory, allow_write: true });
  assert.equal((await invoke('connection/connect', folder)).success, true);
  const folderInfo = await invoke('dbf/info', { connectionId });
  assert.equal(folderInfo.tables.length, 2);
  const bound = folderInfo.tables.find(table => table.name === name);
  const expected = { expectedPath: folderInfo.path, expectedSize: bound.size, expectedModified: bound.modified };
  await assert.rejects(invoke('dbf/write-begin', { connectionId, name, size: other.length, ...expected, expectedPath: file }), /路径已改变/);
  await assert.rejects(invoke('dbf/write-begin', { connectionId, name, size: other.length, ...expected, expectedSize: 0 }), /原文件已修改/);
  await assert.rejects(invoke('dbf/read', { connectionId, name: '../req.dbf' }), /非法/);
  const begin = () => invoke('dbf/write-begin', { connectionId, name, size: other.length });
  const chunk = (token, data = other) => invoke('dbf/write-chunk', { token, offset: 0, dataBase64: data.toString('base64') });
  const incomplete = await begin();
  await chunk(incomplete.token, other.subarray(0, 32));
  await assert.rejects(invoke('dbf/write-commit', { token: incomplete.token }), /完整/);
  assert.deepEqual(await fs.readFile(file), sample);
  const pending = await invoke('dbf/write-begin', { connectionId, name, size: other.length, ...expected });
  await assert.rejects(begin(), /已有写入/);
  await chunk(pending.token);
  assert.equal((await invoke('dbf/write-commit', { token: pending.token })).success, true);
  assert.deepEqual(await fs.readFile(file), other);
  assert.deepEqual(await fs.readFile(file + '.bak'), sample);
  const update = await begin();
  await chunk(update.token);
  assert.equal((await invoke('dbf/write-commit', { token: update.token })).success, true);
  assert.deepEqual(await fs.readFile(file + '.bak'), other);
  const discarded = await begin();
  await invoke('connection/connect',single);
  assert.equal((await invoke('dbf/info',{connectionId})).allowWrite,false);
  await assert.rejects(invoke('dbf/write-commit',{token:discarded.token}),/会话/);
  await invoke('connection/connect',folder);
  const disconnection = await begin();
  await invoke('connection/disconnect', folder);
  await assert.rejects(invoke('dbf/write-commit', { token: disconnection.token }), /会话/);
  await assert.rejects(invoke('dbf/info', { connectionId }), /重新打开/);
  assert.equal((await fs.readdir(directory)).filter(entry => entry.endsWith('.tmp')).length, 0);
  console.log('PASS DBF sidecar single file, memo, folder, read-only, complete writes, backup replacement and disconnect');
} finally {
  await sidecar.close();
}
