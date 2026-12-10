export default function mountJsonEditor(ctx, panel) {
  const document = panel.ownerDocument;
  const host = document.createElement('div');
  host.className = 'cc-json-workbench';
  panel.appendChild(host);
  const status = document.createElement('p');
  status.className = 'tool-empty';
  status.setAttribute('role', 'status');
  host.appendChild(status);
  let instance;
  let pending;
  let disposed = false;

  async function load() {
    status.textContent = '正在加载 JSON 网格编辑…';
    try {
      const { mountJsonWorkbench } = await import('./bundle/json-workbench.js');
      if (disposed) return;
      const surface = document.createElement('div');
      surface.className = 'cc-json-workbench-surface';
      host.appendChild(surface);
      try {
        instance = mountJsonWorkbench(surface, {
          isActive: () => !panel.hidden && !disposed,
          useToolboxTheme: () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
          openInParser: ctx.openJsonInParser,
        });
      } catch (error) {
        surface.remove();
        throw error;
      }
      status.remove();
      if (pending) {
        instance.receive(pending);
        pending = undefined;
      }
    } catch (error) {
      if (disposed) return;
      status.textContent = 'JSON 网格编辑加载失败：' + error.message + ' ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '重试';
      retry.addEventListener('click', load, { once: true });
      status.appendChild(retry);
    }
  }

  void load();
  return {
    receive(file) {
      if (instance) instance.receive(file);
      else pending = file;
    },
    dispose() {
      disposed = true;
      instance?.dispose();
      host.remove();
    },
  };
}
