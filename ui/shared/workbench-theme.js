const colors = {
  background: 'bg', card: 'surface', foreground: 'text', 'card-foreground': 'text',
  popover: 'surface', 'popover-foreground': 'text', 'muted-foreground': 'muted', muted: 'raised',
  secondary: 'raised', 'secondary-foreground': 'text', accent: 'header', 'accent-foreground': 'text',
  border: 'border-strong', input: 'border', ring: 'accent', primary: 'accent',
  'primary-foreground': 'accent-ink', destructive: 'danger',
};

export function toolboxTheme(document) {
  const root = document.documentElement;
  const css = document.defaultView.getComputedStyle(root);
  const read = name => css.getPropertyValue('--cc-tool-' + name).trim();
  const tokens = Object.fromEntries(Object.entries(colors).map(([name, value]) => ['--color-' + name, read(value)]));
  Object.assign(tokens, { '--font-sans': read('font'), '--font-mono': read('mono'),
    '--radius-md': read('radius'), '--radius-lg': '8px' });
  return { appearance: root.dataset.theme === 'dark' ? 'dark' : 'light', tokens };
}
