import './platform/install';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import AboutModal from './components/About/AboutModal';
import ShortcutsModal from './components/Help/ShortcutsModal';
import { SettingsModal } from './components/Settings/SettingsModal';
import { APP_NAME } from './utils/appInfo';
import './styles/index.css';
import './styles/ui.css';
import { flushSessionNow, useAppStore } from './stores/appStore';

if (document.documentElement.hasAttribute('data-cc-markdown-theme')) {
  const store = useAppStore.getState();
  store.applyAppearance(store.appearanceMode);
  window.addEventListener('cc-markdown-theme', () => {
    const state = useAppStore.getState();
    state.applyAppearance(state.appearanceMode);
  });
  window.addEventListener('cc-markdown-flush', (event) => {
    const done = (event as CustomEvent<() => void>).detail;
    void Promise.resolve(flushSessionNow()).then(done, done);
  });
}

const windowParam = new URLSearchParams(window.location.search).get('window');

// 每个独立窗口用自己的标题：否则 Dock 右键菜单 / 调度中心里会出现好几个同名的窗口
const WINDOW_TITLES: Record<string, string> = {
  about: '关于',
  shortcuts: '快捷键',
  settings: '设置',
};
if (windowParam && WINDOW_TITLES[windowParam]) document.title = `${WINDOW_TITLES[windowParam]} — ${APP_NAME}`;

/** 独立窗口（?window=xxx）各自渲染一个组件；主窗口渲染 App */
function renderWindow(): React.ReactNode {
  switch (windowParam) {
    case 'about': return <AboutModal isOpen onClose={() => window.close()} />;
    case 'shortcuts': return <ShortcutsModal isOpen onClose={() => window.close()} />;
    case 'settings': return <SettingsModal />;
    default: return null;
  }
}

const standalone = renderWindow();

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
window.addEventListener('pagehide',event=>{ if (!event.persisted) root.unmount(); });
root.render(
  <React.StrictMode>
    {standalone ? <div className="standalone-root">{standalone}</div> : <App />}
  </React.StrictMode>
);
