import createApp from './app.js';
import installColumns from './columns-cn.js';
import installCore from './dbf-core.js';
import installDictionary from './dict.js';
import installGbk from './gbk-table.js';
import installLocale from './i18n.js';
import installSamples from './samples.js';
import { markup, styles } from './template.js';
import createViews from './views.js';

export function isDbfConnection(context) {
  return typeof context?.connectionId === 'string' && !!context.connectionId &&
    (context.providerId === 'com.cctoolbox.jsongrid.dbf' || context.connectionType === 'cc-dbf');
}

export default function mountDbfStudio(ctx, panel) {
  const host = panel.ownerDocument.createElement('div');
  host.className = 'dbf-studio-host';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = panel.ownerDocument.createElement('style');
  style.textContent = styles;
  const stage = panel.ownerDocument.createElement('div');
  stage.className = 'stage';
  stage.dataset.dbxTheme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  stage.innerHTML = markup;
  shadow.append(style, stage);
  panel.appendChild(host);

  const listeners = new AbortController();
  const runtime = { dbxPlugin: window.dbxPlugin, navigator: window.navigator };
  installGbk(runtime);
  installCore(runtime);
  installLocale(runtime);
  installColumns(runtime);
  installDictionary(runtime);
  installSamples(runtime);
  createApp(runtime, stage, shadow, listeners);
  createViews(runtime);

  const app = runtime.App;
  const ready = app.init().catch(error => {
    ctx.toast('DBF 工作台启动失败：' + error.message, 'error');
    return false;
  });
  let pending = ready;
  return {
    receive(context) {
      pending = pending.then(async () => {
        if (listeners.signal.aborted || !app.ready || app.state.conn?.id === context.connectionId) return;
        if (!await app.confirmReplace()) return;
        await app.openConnection(context);
      }).catch(error => ctx.toast('DBF 工作台：' + error.message, 'error'));
    },
    hide() {
      if (app.ready) app.closeMenu();
    },
    dispose() {
      listeners.abort();
      if (app.ready) return app.flushPrefs();
    },
  };
}
