const types = {
  'background': 'bg', 'card': 'surface', 'foreground': 'text',
  'muted-foreground': 'muted', 'muted': 'raised', 'border': 'border-strong',
  'primary': 'accent', 'primary-foreground': 'accent-ink',
  'destructive': 'danger',
};
const storageKeys = new Set(['navLayout', 'navCustom', 'lastFeature', 'datasqlSqlHeight', 'datasqlDraft']);

function environment() {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const read = name => css.getPropertyValue('--cc-tool-' + name).trim();
  const tokens = Object.fromEntries(Object.entries(types).map(([name, source]) => ['--color-' + name, read(source)]));
  Object.assign(tokens, { '--font-sans': read('font'), '--font-mono': read('mono'),
    '--radius-md': read('radius'), '--radius-lg': '8px' });
  return { appearance: root.dataset.theme === 'dark' ? 'dark' : 'light', tokens };
}

export default function mountDataConverter(ctx, panel) {
  const frame = panel.ownerDocument.createElement('iframe');
  frame.className = 'cc-dataconvert-frame';
  frame.title = '数据格式转换';
  frame.setAttribute('sandbox', 'allow-scripts');
  const listeners = new AbortController();
  const sdk = window.dbxPlugin;
  const ft = sdk?.fileTransfer;
  const handles = new Map();
  let port;
  const active = () => !panel.hidden && !listeners.signal.aborted;

  function requireHandle(id, type) {
    if (!handles.has(id) || (type && handles.get(id) !== type)) throw new Error('文件句柄不可用');
  }

  const methods = Object.assign(Object.create(null), {
    'storage.get': key => sdk.storage.get(checkKey(key)),
    'storage.set': (key, value) => sdk.storage.set(checkKey(key), value),
    copy: text => sdk.copy(text),
    'clipboard.readText': () => sdk.clipboard.readText(),
    'clipboard.readImage': () => sdk.clipboard.readImage(),
    async 'file.beginSave'(options) {
      const name = String(options?.name || 'export.txt').split(/[\\/]/).at(-1);
      const result = await ft.beginSave({ name, contentType: options?.contentType, size: options?.size });
      if (result?.handleId) {
        if (listeners.signal.aborted) await ft.cancel(result.handleId);
        else handles.set(result.handleId, 'save');
      }
      return result;
    },
    'file.read'(id, offset, length) {
      requireHandle(id, 'read');
      return ft.read(id, offset, length);
    },
    'file.write'(id, offset, chunk) {
      requireHandle(id, 'save');
      return ft.write(id, offset, chunk);
    },
    async 'file.finish'(id) {
      requireHandle(id, 'save');
      const result = await ft.finish(id);
      handles.delete(id);
      return result;
    },
    async 'file.cancel'(id) {
      requireHandle(id);
      handles.delete(id);
      return ft.cancel(id);
    },
    searchTools() { panel.ownerDocument.getElementById('tool-search')?.focus(); },
  });

  function checkKey(key) {
    if (!storageKeys.has(key)) throw new Error('存储键不可用');
    return 'cc-toolbox-converter.' + key;
  }

  function connect(event) {
    if (event.source !== frame.contentWindow || event.data !== 'cc-converter-connect' || port) return;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = async ({ data }) => {
      if (!data || !Array.isArray(data.args) || !Number.isSafeInteger(data.id)) return;
      try {
        if (!Object.hasOwn(methods, data.method)) throw new Error('宿主操作不可用');
        if (['copy', 'clipboard.readText', 'clipboard.readImage', 'file.beginSave', 'searchTools'].includes(data.method) && !active()) {
          throw new Error('请先打开数据格式转换面板');
        }
        const result = await methods[data.method](...data.args);
        if (!listeners.signal.aborted) port.postMessage({ id: data.id, result });
      } catch (error) {
        if (!listeners.signal.aborted) port.postMessage({ id: data.id, error: String(error.message || error) });
      }
    };
    const caps = sdk?.capabilities || {};
    const capabilities = {
      storage: !!(caps.storage && sdk.storage),
      clipboardWrite: !!(sdk?.copy && caps.clipboardWrite !== false),
      clipboardRead: !!(caps.clipboardRead && sdk.clipboard?.readText),
      clipboardImageRead: !!(caps.clipboardImageRead && sdk.clipboard?.readImage),
      fileTransfer: {
        beginSave: !!(caps.fileTransfer?.beginSave && ft?.beginSave && ft.write && ft.finish && ft.cancel),
        read: !!(caps.fileTransfer?.read && ft?.read && ft.cancel),
        drop: !!(caps.fileTransfer?.drop && caps.fileTransfer?.read && ft?.onDrop && ft.read && ft.cancel),
      },
    };
    frame.contentWindow.postMessage({
      type: 'cc-converter-connected', capabilities, theme: environment(), locale: sdk?.locale || 'zh-CN',
    }, '*', [channel.port2]);
  }

  const updateTheme = () => port?.postMessage({ type: 'theme', theme: environment() });
  const observer = new MutationObserver(updateTheme);
  observer.observe(panel.ownerDocument.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.addEventListener('message', connect, { signal: listeners.signal });
  const stopDrop = ft?.onDrop?.((files, detail) => {
    if (!active() || !port) return;
    for (const file of files) if (file?.handleId) handles.set(file.handleId, 'read');
    port.postMessage({ type: 'drop', files, detail });
  });
  const stopDrag = ft?.onDragState?.(dragging => {
    if (active()) port?.postMessage({ type: 'drag', dragging });
  });
  const status = panel.ownerDocument.createElement('p');
  status.className = 'tool-empty';
  status.setAttribute('role', 'status');
  panel.appendChild(status);
  async function load() {
    status.textContent = '正在加载数据格式转换…';
    try {
      const { default: page } = await import('./frame-content.js');
      if (listeners.signal.aborted) return;
      const initialTheme = JSON.stringify(environment()).replaceAll('<', '\\u003c');
      frame.srcdoc = page.replace('<head>', '<head><base href="' + new URL('./runtime/', import.meta.url).href +
        '"><script>window.__ccConverterTheme=' + initialTheme + ';</script><script src="toolbox-host.js"></script>');
      panel.replaceChildren(frame);
    } catch (error) {
      if (listeners.signal.aborted) return;
      status.textContent = '数据格式转换加载失败：' + error.message + ' ';
      const button = panel.ownerDocument.createElement('button');
      button.type = 'button';
      button.textContent = '重试';
      button.addEventListener('click', load, { once: true });
      status.appendChild(button);
      ctx.toast(error.message, 'error');
    }
  }
  void load();
  return {
    hide() { port?.postMessage({ type: 'drag', dragging: false }); },
    async dispose() {
      listeners.abort();
      observer.disconnect();
      stopDrop?.();
      stopDrag?.();
      port?.close();
      frame.remove();
      status.remove();
      await Promise.allSettled([...handles.keys()].map(id => ft.cancel(id)));
      handles.clear();
    },
  };
}
