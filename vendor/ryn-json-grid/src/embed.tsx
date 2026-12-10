import { createRoot } from 'react-dom/client';
import { App, type ToolboxDocument, type ToolboxIntegration } from './App';
import css from './styles.css?inline';
import viewsCss from './components/views.css?inline';

type Options = Omit<ToolboxIntegration, 'shadow'>;

export function mountJsonWorkbench(host: HTMLElement, options: Options) {
  const shadow = host.attachShadow({ mode: 'open' });
  const style = host.ownerDocument.createElement('style');
  style.textContent = css
    .replaceAll(':root[data-appearance=dark]', ':host([data-appearance=dark])')
    .replaceAll(':root', ':host')
    .replace('html,body,#root', '.jg-tool-root')
    .replace('body{color:', '.jg-tool-root{color:')
    .replaceAll(/@media(?=\s*\((?:max-width\s*:|width\s*<=))/g, '@container') +
    viewsCss + `
      :host { display: block; flex: 1; min-width: 0; min-height: 0; position: relative; container-type: inline-size; }
      .jg-tool-root { position: relative; }
      .app { height: 100%; min-width: 0; }
      .app-header { min-width: 0; height: 46px; padding-inline: 14px; }
      .app-header .brand span, .app-header .privacy-label { display: none; }
      .jg-tool-root .boot-overlay,
      .jg-tool-root .modal-backdrop, .jg-tool-root .toast { position: absolute; }
      @container (max-width: 640px) {
        .app-header .header-actions { flex-shrink: 0; }
      }
    `;
  const mount = host.ownerDocument.createElement('div');
  mount.className = 'jg-tool-root';
  shadow.append(style, mount);
  const root = createRoot(mount);
  const integration = { ...options, shadow };
  let incoming: ToolboxDocument | undefined;
  let attempt = 0;
  const render = () => root.render(<App key={attempt} integration={integration} incoming={incoming} retry={() => { attempt++; render(); }} />);
  render();
  return {
    receive(file: ToolboxDocument) { incoming = file; render(); },
    dispose() { root.unmount(); },
  };
}
