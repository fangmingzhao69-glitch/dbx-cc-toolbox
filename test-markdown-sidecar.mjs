import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSidecar } from './scripts/json-test-support.mjs';

process.env.CC_JSON_SIDECAR_EXE ??= fileURLToPath(new URL('./bin/win-x64/cc-invoice-sidecar.exe', import.meta.url));
const native = await startSidecar();
try {
  const version = await native.invoke('plugin/initialize',{host:{protocolVersions:[1]}});
  assert.ok(version.capabilities.includes('markdown/fs/read'));
  const preview=version.capabilities.includes('cr/info');
  assert.ok(version.capabilities.includes(preview?'markdown/stream':'invoice/version'));
  const { dir } = await native.invoke('markdown/app/dataDir');
  assert.equal(dir, path.join(native.directory,preview?'cr/v1':'','markdown-editor'));
  const filepath = path.join(dir, 'session.json');
  const content = '{"tabs":[{"name":"示例","text":"# 内容"}]}';
  await native.invoke('markdown/fs/write', { path: filepath, content });
  assert.equal((await native.invoke('markdown/fs/read', { path: filepath })).content, content);
  assert.equal(await fs.readFile(filepath, 'utf8'), content);
  await assert.rejects(native.invoke('markdown/fs/write', { path: path.join(native.directory, 'unselected.md'), content }), /请先/);
  if(!preview)assert.equal((await native.invoke('invoice/version')).version, version.plugin.version);
  console.log('PASS Markdown sessions, file scope, and shared sidecar routing');
} finally {
  await native.close();
}
