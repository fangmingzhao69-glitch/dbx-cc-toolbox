export default function mount({ saveFile, printing }, panel) {
  const host = panel.ownerDocument.createElement('div');
  host.className = 'cc-print-tools cc-tool-theme';
  panel.replaceChildren(host);
  let disposed = false;
  let cleanup;

  async function load() {
    const status = panel.ownerDocument.createElement('p');
    status.className = 'tool-empty';
    status.setAttribute('role', 'status');
    status.textContent = '正在加载票据排版工具…';
    host.replaceChildren(status);
    try {
      const { mountPrintTools } = await import('./bundle/print-tools.js');
      if (disposed) return;
      const entry = panel.ownerDocument.createElement('div');
      entry.className = 'cc-print-tools-app';
      host.appendChild(entry);
      cleanup = await mountPrintTools(entry, { root: host, saveFile, printing });
      if (disposed) cleanup();
      else status.remove();
    } catch (error) {
      if (disposed) return;
      status.textContent = '票据排版加载失败：' + error.message + ' ';
      const retry = panel.ownerDocument.createElement('button');
      retry.type = 'button';
      retry.textContent = '重试';
      retry.addEventListener('click', load, { once: true });
      status.append(retry);
      host.replaceChildren(status);
    }
  }

  void load();
  return { dispose() { disposed = true; cleanup?.(); host.remove(); } };
}
