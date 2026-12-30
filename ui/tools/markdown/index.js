import { toolboxTheme } from '../../shared/workbench-theme.js';

const methods = new Set([
  'fs/read', 'fs/write', 'fs/stat', 'fs/list', 'fs/readImage', 'fs/readDir',
  'fs/mkdir', 'fs/rename', 'fs/copy', 'fs/delete', 'fs/writeBytes',
  'fs/pickFile', 'fs/pickSaveFile', 'fs/pickDir', 'app/dataDir', 'clipboard/readImage', 'export/pdf',
]);
const foreground = new Set(['fs/pickFile', 'fs/pickSaveFile', 'fs/pickDir', 'clipboard/readImage', 'export/pdf']);

export default function mountMarkdown(ctx, panel) {
  const document = panel.ownerDocument;
  const window = document.defaultView;
  const frame = document.createElement('iframe');
  frame.className = 'cc-workbench-frame';
  frame.title = 'Markdown 编辑器';
  frame.setAttribute('sandbox', 'allow-scripts');
  const status = document.createElement('p');
  status.className = 'tool-empty';
  status.setAttribute('role', 'status');
  panel.appendChild(status);
  const lifetime = new AbortController();
  let port;
  let flushWaiter;
  const active = () => !panel.hidden && !lifetime.signal.aborted;

  async function handleMessage({ data }) {
    if (data?.type === 'flushed') {
      flushWaiter?.();
      return;
    }
    if (!Number.isSafeInteger(data?.id)) return;
    try {
      let result;
      if (data.method === 'toolSearch') {
        if (active()) document.getElementById('tool-search')?.focus();
      } else if (data.method === 'toolCopy') {
        if (!active() || typeof data.params?.text !== 'string' || !ctx.bridge?.copy) throw new Error('无法复制到系统剪贴板');
        await ctx.bridge.copy(data.params.text);
      } else {
        if (!methods.has(data.method) || !ctx.bridge?.invoke) throw new Error('当前宿主不支持该 Markdown 操作');
        if (!active() && foreground.has(data.method)) throw new Error('请先打开 Markdown 编辑器面板');
        result = await ctx.bridge.invoke('markdown/' + data.method, data.params || {}, {
          timeoutMs: Math.min(120000, Math.max(1000, Number(data.timeoutMs) || 30000)),
        });
      }
      if (!lifetime.signal.aborted) port.postMessage({ id: data.id, result });
    } catch (error) {
      if (!lifetime.signal.aborted) port.postMessage({ id: data.id, error: String(error.message || error) });
    }
  }

  window.addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.data !== 'cc-markdown-connect' || port) return;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = handleMessage;
    frame.contentWindow.postMessage({ type: 'cc-markdown-connected', theme: toolboxTheme(document) }, '*', [channel.port2]);
  }, { signal: lifetime.signal });
  const watcher = new MutationObserver(() => port?.postMessage({ type: 'theme', theme: toolboxTheme(document) }));
  watcher.observe(document.documentElement, { attributeFilter: ['data-theme'] });

  async function load() {
    status.textContent = '正在加载 Markdown 编辑器…';
    try {
      const { default: html } = await import('./bundle/frame-content.js');
      if (lifetime.signal.aborted) return;
      const settings = JSON.stringify({ theme: toolboxTheme(document), native: !!ctx.bridge?.invoke }).replaceAll('<', '\\u003c');
      frame.srcdoc = html.replace('<head>', '<head><base href="' + new URL('./', import.meta.url).href +
        '"><script>window.__ccMarkdownBoot=' + settings + ';</script><script src="./toolbox-host.js"></script>');
      panel.replaceChildren(frame);
    } catch (error) {
      if (lifetime.signal.aborted) return;
      status.textContent = 'Markdown 编辑器加载失败：' + error.message + ' ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '重试';
      retry.addEventListener('click', load, { once: true });
      status.appendChild(retry);
    }
  }

  void load();
  return {
    hide() { port?.postMessage({ type: 'flush' }); },
    async dispose() {
      if (port) {
        await new Promise(resolve => {
          const timer = setTimeout(resolve, 3500);
          flushWaiter = () => { clearTimeout(timer); resolve(); };
          port.postMessage({ type: 'flush-and-ack' });
        });
      }
      watcher.disconnect();
      lifetime.abort();
      if (port) { port.onmessage = null; port.close(); }
      port = flushWaiter = undefined;
      frame.remove();
      frame.removeAttribute("srcdoc");
      status.remove();
    },
  };
}
