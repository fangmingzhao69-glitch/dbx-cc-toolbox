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
      :host([data-appearance]) {
        font-family: var(--cc-tool-font);
        font-size: 14px;
        --font-mono: var(--cc-tool-mono);
        --jg-bg: var(--cc-tool-bg);
        --jg-panel: var(--cc-tool-surface);
        --jg-table-header: var(--cc-tool-header);
        --jg-fg: var(--cc-tool-text);
        --jg-muted: var(--cc-tool-muted);
        --jg-border: var(--cc-tool-border);
        --jg-hover: var(--cc-tool-raised);
        --jg-accent: var(--cc-tool-accent);
        --jg-accent-soft: var(--cc-tool-header);
        --jg-danger: var(--cc-tool-danger);
        --jg-shadow: var(--cc-tool-shadow);
      }
      .jg-tool-root { position: relative; }
      .app { height: 100%; min-width: 0; }
      .app[data-unified] .document-toolbar { height: 40px; gap: 6px; padding-inline: 0; }
      .app[data-unified] .workbench { margin-inline: 0; }
      .app[data-unified] .app-footer { height: 24px; padding-inline: 6px; }
      .app[data-unified] .file-actions { flex-shrink: 0; }
      .app[data-unified] .source-file { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .app[data-unified] .clear-dialog { margin: auto; max-width: min(360px, 90%); padding: 16px; border: 1px solid var(--jg-border); border-radius: 8px; color: var(--jg-fg); background: var(--jg-panel); }
      .clear-dialog p { margin: 0 0 14px; line-height: 1.6; }
      .clear-dialog::backdrop { background: #0005; }
      @container (max-width: 840px) {
        .app[data-unified] .file-actions { gap: 3px; }
        .app[data-unified] .file-actions .toolbar-divider { margin-inline: 2px; }
        .app[data-unified] .file-actions :is(.text-button,.primary-button) { padding-inline: 6px; gap: 4px; }
      }
      @container (max-width: 750px) {
        .app[data-unified] .file-actions .text-button > span,
        .app[data-unified] .file-actions .primary-button > span { display: none; }
        .app[data-unified] .file-actions { gap: 2px; }
        .app[data-unified] .file-actions .toolbar-divider { margin-inline: 2px; }
        .app[data-unified] .file-actions :is(.text-button,.primary-button) { padding: 0; width: 30px; }
      }
      @container (max-width: 410px) {
        .app[data-unified] .toolbar-divider { display: none; }
        .app[data-unified] :is(.file-actions, .menu-anchor) > button { max-width: 24px; }
      }
      @container (max-width: 320px) {
        .app[data-unified] .file-actions { gap: 1px; }
        .app[data-unified] :is(.file-actions, .menu-anchor) > button { max-width: 20px; }
      }
      .app-header { min-width: 0; height: 46px; padding-inline: 14px; }
      .app-header .brand span, .app-header .privacy-label { display: none; }
      .app .primary-button { background: var(--cc-tool-accent); color: var(--cc-tool-accent-ink); }
      .app :is(.text-button, .icon-button, .primary-button) {
        min-height: var(--cc-tool-control); border-radius: var(--cc-tool-radius);
      }
      .app .jg-string { color: var(--cc-tool-accent); }
      .app .jg-number { color: var(--cc-tool-number); }
      .app .jg-boolean { color: var(--cc-tool-boolean); }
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
