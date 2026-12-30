import { toolboxTheme } from '../../shared/workbench-theme.js';

const runtime = new URL('./runtime/', import.meta.url);
const runtimePath = 'tools/diagrams/runtime/';

function validAsset(path) {
  return typeof path === 'string' && path.startsWith('drawio/') && !/[\\%?#\u0000-\u001f:]/.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..');
}

export default function mountDiagrams(ctx, panel) {
  const document = panel.ownerDocument;
  const window = document.defaultView;
  let current;
  let disposed = false;

  function destroy(session) {
    session.abort.abort();
    session.themeWatch?.disconnect();
    if (session.port) { session.port.onmessage = null; session.port.close(); }
    session.frame?.remove();
    session.frame?.removeAttribute("srcdoc");
    session.status.remove();
    if (current === session) current = undefined;
  }

  async function start() {
    if (current || disposed) return;
    const status = document.createElement('p');
    status.className = 'tool-empty';
    status.setAttribute('role', 'status');
    status.textContent = '正在加载流程图编辑器…';
    const session = current = { abort: new AbortController(), status };
    panel.appendChild(status);
    try {
      const { default: page } = await import('./bundle/frame-content.js');
      if (session.abort.signal.aborted) return;
      const frame = session.frame = document.createElement('iframe');
      frame.className = 'cc-workbench-frame';
      frame.title = '流程图与架构图';
      frame.setAttribute('sandbox', 'allow-scripts');
      let guard = false;
      let pendingClose = null;
      let sequence = 0;
      const visible = () => !panel.hidden && !session.abort.signal.aborted;
      const exit = () => {
        if (visible()) ctx.showTool('drawboard');
        destroy(session);
      };
      const makeTheme = () => toolboxTheme(document);
      const locale = ctx.bridge?.locale || 'zh-CN';
      const methods = Object.assign(Object.create(null), {
        async asset(path) {
          if (!validAsset(path)) throw new Error('流程图资源路径无效');
          if (ctx.bridge) {
            if (typeof ctx.bridge.readAsset !== 'function') throw new Error('当前宿主不支持读取本地插件资源');
            return ctx.bridge.readAsset(runtimePath + path);
          }
          const response = await fetch(new URL(path, runtime));
          if (!response.ok) throw new Error('找不到流程图资源');
          return { bytes: await response.arrayBuffer(), contentType: response.headers.get('content-type') };
        },
        async save(options, bytes) {
          if (!visible() || !(bytes instanceof ArrayBuffer)) throw new Error('当前流程图编辑器不可用');
          const name = String(options?.fileName || 'diagram.drawio').split(/[\\/]/).at(-1);
          const written = await ctx.saveFile(name, options?.contentType || 'application/octet-stream', new Uint8Array(bytes));
          return written ? { saved: true } : null;
        },
        async copy(text) {
          if (!visible() || typeof text !== 'string') throw new Error('当前流程图编辑器不可用');
          if (ctx.bridge?.copy) await ctx.bridge.copy(text);
          else await window.navigator.clipboard.writeText(text);
          return { success: true };
        },
        setGuard(enabled) { guard = enabled === true; },
        searchTools() { if (visible()) document.getElementById('tool-search')?.focus(); },
      });
      async function request({ data }) {
        if (!data || !Number.isSafeInteger(data.id) || !Array.isArray(data.args)) return;
        try {
          if (!Object.hasOwn(methods, data.method)) throw new Error('流程图宿主操作不可用');
          const result = await methods[data.method](...data.args);
          if (!session.abort.signal.aborted) {
            const transfer = data.method === 'asset' && result?.bytes instanceof ArrayBuffer ? [result.bytes] : [];
            session.port.postMessage({ id: data.id, result }, transfer);
          }
        } catch (error) {
          if (!session.abort.signal.aborted) session.port.postMessage({ id: data.id, error: String(error.message || error) });
        }
      }
      function incoming(event) {
        if (event.source !== frame.contentWindow) return;
        const message = event.data;
        if (message === 'cc-diagram-connect' && !session.port) {
          const channel = new MessageChannel();
          session.port = channel.port1;
          session.port.onmessage = request;
          frame.contentWindow.postMessage({ type: 'cc-diagram-connected', theme: makeTheme(), locale }, '*', [channel.port2]);
        }
        if (message?.source !== 'dbx-plugin' || message.version !== 1) return;
        if (message.type === 'shortcut' && message.shortcut === 'closeTab' && visible() && pendingClose === null) {
          if (!guard) { exit(); return; }
          pendingClose = 'cc-diagram-close-' + (++sequence);
          frame.contentWindow.postMessage({ source: 'dbx-host', version: 1, type: 'before-close', id: pendingClose }, '*');
        } else if (message.type === 'close-response' && pendingClose !== null && message.id === pendingClose) {
          pendingClose = null;
          if (message.allowed === true) exit();
        }
      }
      window.addEventListener('message', incoming, { signal: session.abort.signal });
      session.themeWatch = new MutationObserver(() => session.port?.postMessage({ type: 'theme', theme: makeTheme() }));
      session.themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      const boot = JSON.stringify({ theme: makeTheme(), locale }).replaceAll('<', '\\u003c');
      // Draw.io writes url("null") on iconless toolbar links. Keep these text
      // buttons from requesting a nonexistent file from the DBX asset host.
      const emptyIcon = `<style>a.geButton[style*='url("null")']{background-image:none!important}</style>`;
      frame.srcdoc = page.replace('<head>', '<head>' + emptyIcon + '<base href="' + new URL('drawio/', runtime).href +
        '"><script>window.__ccDiagramBoot=' + boot + ';</script><script src="../toolbox-host.js"></script>');
      panel.replaceChildren(frame);
    } catch (error) {
      if (session.abort.signal.aborted) return;
      status.textContent = '流程图编辑器加载失败：' + error.message + ' ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '重试';
      retry.addEventListener('click', () => { destroy(session); void start(); }, { once: true });
      status.appendChild(retry);
    }
  }
  return {
    show() { void start(); },
    dispose() { disposed = true; if (current) destroy(current); },
  };
}
