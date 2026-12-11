import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const bin = new URL('../bin/win-x64/', import.meta.url);
mkdirSync(bin, { recursive: true });
const result = spawnSync(process.env.CC_MARKDOWN_GO || process.env.CC_DBF_GO || 'go', [
  'build', '-trimpath', '-ldflags=-s -w', '-o', fileURLToPath(new URL('cc-markdown-sidecar.exe', bin)), '.',
], {
  cwd: fileURLToPath(new URL('../vendor/markdown-editor/backend/', import.meta.url)),
  env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' },
  stdio: 'inherit',
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
