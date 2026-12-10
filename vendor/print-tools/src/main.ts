import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import { ArrowDown, Check, Close, Delete, Download, Document, Files, FullScreen, Plus, RefreshLeft, UploadFilled, ZoomIn, ZoomOut } from '@element-plus/icons-vue'
import App from './App.vue'
import './styles/index.scss'
import { useLayoutStore } from './stores/layout'
import { usePerspectiveStore } from './stores/perspective'
import { useUiStore } from './stores/ui'
import { initHost, type HostIntegration } from './utils/host'

// 从持久化存储加载状态（各 store 的 state 默认值已通过 storageGet 读取，
// 这里显式调用以触发 Pinia 注册 + 保留后续版本迁移空间）
function hydrateStores() {
  useUiStore()
  useLayoutStore().hydrate()
  usePerspectiveStore()
}

export async function mountPrintTools(element: HTMLElement, integration: HostIntegration) {
  // DBX 插件沙箱：等待 Host ready 并把 Host storage 预载到内存缓存；
  // 普通浏览器环境立即返回，行为与历史版本完全一致。
  await initHost(integration)

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)
  app.use(ElementPlus)
  for (const [name, icon] of Object.entries({ ArrowDown, Check, Close, Delete, Download, Document, Files, FullScreen, Plus, RefreshLeft, UploadFilled, ZoomIn, ZoomOut })) {
    app.component(name, icon)
  }
  hydrateStores()
  if (!element.isConnected) return () => {}
  app.mount(element)
  return () => app.unmount()
}
