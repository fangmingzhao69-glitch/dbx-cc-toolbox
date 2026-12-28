<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, shallowRef, ref, watchEffect } from 'vue'
import { nativePrinting } from '@/utils/host'
import { A4_W_PRINT_PX, A4_H_PRINT_PX, ID_PRESETS } from '@/units'
import type { LayoutPage } from '@/types'
import dayjs from 'dayjs'
import { useFilesStore } from '@/stores/files'
import { useLayoutStore } from '@/stores/layout'
import { useUiStore } from '@/stores/ui'
import { useSettingsStore } from '@/stores/settings'
import { downloadBlob, exportPdf } from '@/utils/pdf-export'
import { layoutId, layoutInvoice, layoutTicket, buildWatermarkCanvas } from '@/utils/canvas-helpers'
import { confirm, toast } from '@/utils/canvas-helpers'
import { printDocument, isDbxPlugin, isEmbedded, isPrintPanelActive } from '@/utils/host'
import TopMenu from './components/TopMenu.vue'
import TabBar from './components/TabBar.vue'
import LeftPanel from './components/LeftPanel.vue'
import PreviewCanvas from './components/PreviewCanvas.vue'
import SettingsPage from './components/SettingsPage.vue'
import AboutPage from './components/AboutPage.vue'

const ui = useUiStore()
const files = useFilesStore()
const layout = useLayoutStore()
const settings = useSettingsStore()

const hasFiles = computed(() => {
  if (ui.activeTab === 'id') return files.id.some((s) => s.page !== null)
  return files[ui.activeTab as 'invoice' | 'ticket'].length > 0
})

const native=nativePrinting()
const pending=ref(false)
const exporting=ref(false)
const nativePages=shallowRef<LayoutPage[]>([])
const materials=computed(()=>{
  const tab=ui.activeTab
  if(tab==='id')return files.id.filter(s=>s.page!==null).map(s=>{
    const size=s.sizePreset==='custom'?{w:s.customW,h:s.customH}:ID_PRESETS[s.sizePreset]
    return {bitmap:s.page!.bitmap,width:size.w,height:size.h,slot:s.slot,rotation:s.page!.rotation}
  })
  return files[tab].map(p=>({bitmap:p.bitmap,width:p.widthMM,height:p.heightMM,rotation:p.rotation,slot:undefined}))
})
const spec=computed(()=>({tab:ui.activeTab,mode:layout[ui.activeTab],orientation:ui.orientation,
  items:materials.value.map(({width,height,rotation})=>({width,height,rotation}))}))
if(native)watchEffect(onCleanup=>{
  const request=spec.value
  const sources=materials.value
  let stale=false
  onCleanup(()=>{stale=true})
  nativePages.value=[]
  pending.value=sources.length>0
  if(!sources.length)return
  native.layout(request).then(result=>{
    if(stale)return
    nativePages.value=result.pages.map(p=>({index:p.index,items:p.items.map(item=>{
      const source=sources[item.pageIndex]
      return {...item,bitmap:source.bitmap,slot:source.slot,wMM:source.width,hMM:source.height}
    })}))
  }).catch(error=>{if(!stale)toast(String(error),'error')}).finally(()=>{if(!stale)pending.value=false})
})
const currentLayouts = computed<LayoutPage[]>(() => {
  if(native)return nativePages.value.length?nativePages.value:[{index:0,items:[]}]
  if (ui.activeTab === 'invoice') return layoutInvoice(files.invoice, layout.invoice, ui.orientation)
  if (ui.activeTab === 'ticket') return layoutTicket(files.ticket, layout.ticket, ui.orientation)
  return layoutId(files.id, layout.id, ui.orientation)
})
provide('cc-layout-pages',currentLayouts)

/** 实际有内容的页数（空页不计入） */
const pageCount = computed(() => currentLayouts.value.filter((p) => p.items.length > 0).length)

/** 当前 Tab 的水印参数（无则 undefined） */
const pdfWatermark = computed(() => {
  if (!settings.shouldDraw(ui.activeTab)) return undefined
  const wm = settings.watermark
  return {
    text: wm.text,
    fontSizeRatio: wm.fontSizeRatio,
    opacity: wm.opacity,
    color: wm.color
  }
})

async function handlePrint() {
  if(pending.value||exporting.value)return
  if (!hasFiles.value || currentLayouts.value.every((p) => p.items.length === 0)) {
    await confirm('请先添加文件', '提示')
    return
  }
  // DBX 插件沙箱：iframe 仅 allow-scripts（无 allow-modals），Chromium 会静默忽略
  // 原生打印调用，且 Host API 没有打印能力 → 直接走「另存 PDF」（原生保存对话框可用），
  // 保存后从系统打开 PDF 打印。
  if (isDbxPlugin() || isEmbedded()) {
    toast('请保存排版 PDF，再用系统的 PDF 阅读器打印', 'info')
    await handleExportPdf(ui.copies)
    return
  }
  // 打印份数（Web 浏览器环境）
  for (let i = 0; i < ui.copies; i++) {
    const ok = printDocument()
    if (!ok) {
      toast('当前环境不支持直接打印，请改用「另存 PDF」后打印', 'warning')
      break
    }
  }
}

async function handleExportPdf(copies = 1) {
  if(pending.value||exporting.value)return
  if (!hasFiles.value || currentLayouts.value.every((p) => p.items.length === 0)) {
    await confirm('请先添加文件', '提示')
    return
  }
  try {
    exporting.value=true
    const pages = currentLayouts.value.filter(page => page.items.length > 0)
    if (pages.length * copies > 10000) throw new Error('打印用 PDF 最多 10000 页，请减少份数后分批保存')
    const filename = `print-${dayjs().format('YYYYMMDD-HHmmss')}.pdf`
    if(native){
      const wm=pdfWatermark.value
      const portrait=ui.orientation==='portrait'
      const mark=wm?.text.trim()?buildWatermarkCanvas(portrait?A4_W_PRINT_PX:A4_H_PRINT_PX,portrait?A4_H_PRINT_PX:A4_W_PRINT_PX,wm.text,wm.fontSizeRatio,wm.opacity,wm.color):undefined
      const ok=await native.exportPdf({...spec.value,copies,colorMode:ui.colorMode},materials.value.map(i=>i.bitmap),mark,filename)
      toast(ok?'已导出 '+filename:'已取消保存',ok?'success':'info')
      return
    }
    const blob = await exportPdf(pages, ui.orientation, pdfWatermark.value, { colorMode: ui.colorMode, copies })
    const result = await downloadBlob(blob, filename)
    if (result?.cancelled) {
      toast('已取消保存', 'info')
    } else {
      toast(`已导出 ${filename}`, 'success')
    }
  } catch (e: any) {
    toast(`导出失败：${e?.message || e}`, 'error')
  } finally {
    exporting.value=false
  }
}

/* ---------------- 底部工具栏快捷键 ---------------- */

/** Ctrl/Cmd+P 打印、Ctrl/Cmd+S 另存 PDF（拦截浏览器默认行为；输入框聚焦时不触发） */
function onGlobalKeyDown(e: KeyboardEvent) {
  if (e.repeat || !isPrintPanelActive()) return
  if (!(e.ctrlKey || e.metaKey)) return
  const ae = document.activeElement as HTMLElement | null
  const typing =
    ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)
  if (typing) return
  if (e.key === 'p' || e.key === 'P') {
    e.preventDefault()
    handlePrint()
  } else if (e.key === 's' || e.key === 'S') {
    e.preventDefault()
    handleExportPdf()
  }
}

onMounted(() => window.addEventListener('keydown', onGlobalKeyDown))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKeyDown))
</script>

<template>
  <div class="app-root">
    <TopMenu />
    <TabBar />
    <main class="app-main">
      <LeftPanel />
      <PreviewCanvas />
    </main>
    <footer class="app-footer no-print">
      <el-button class="lp-btn-seal" :disabled="!hasFiles||pending||exporting" title="保存排版 PDF 后打印 (Ctrl+P)" @click="handlePrint">
        打印用 PDF
      </el-button>
      <el-button
        class="lp-btn-outline-blue"
        :disabled="!hasFiles||pending||exporting"
        title="另存 PDF (Ctrl+S)"
        @click="handleExportPdf()"
      >
        另存 PDF
      </el-button>
      <div class="status-info tabular">
        <span v-if="pending||exporting" role="status">{{ exporting ? '正在生成 PDF…' : '正在计算排版…' }}</span>
        <span v-if="ui.activeTab === 'invoice'"><b>{{ files.invoice.length }}</b> 张</span>
        <span v-else-if="ui.activeTab === 'ticket'"><b>{{ files.ticket.length }}</b> 张</span>
        <span v-else><b>{{ files.id.filter((s) => s.page).length }}/4</b> 槽位</span>
        <span class="sep">·</span>
        <span>{{ ui.orientation === 'portrait' ? 'A4 纵向' : 'A4 横向' }}</span>
        <span class="sep">·</span>
        <span>{{ ui.colorMode === 'color' ? '彩色' : '黑白' }}</span>
        <span class="sep">·</span>
        <span><b>{{ ui.copies }}</b> 份</span>
        <span class="sep">·</span>
        <span>共 <b>{{ pageCount }}</b> 页</span>
      </div>
    </footer>

    <!-- 设置 / 关于 弹窗（工作台保持常驻） -->
    <SettingsPage />
    <AboutPage />
  </div>
</template>

<style scoped>
.app-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--app-bg);
}
.app-main {
  flex: 1;
  display: flex;
  min-height: 0;
}
.app-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 52px;
  padding: 0 16px;
  background: var(--paper-panel);
  border-top: 1px solid var(--line-base);
  flex-shrink: 0;
}
.status-info {
  margin-left: auto;
  color: var(--ink-secondary);
  font-size: 11px;
  display: flex;
  gap: 0;
  align-items: center;
}
.status-info b {
  font-weight: 700;
  color: var(--ink-body);
}
.sep {
  color: var(--line-strong);
  padding: 0 4px;
}
@media (max-width: 760px) {
  .app-main { flex-direction: column; }
  .app-main > :first-child { width: 100%; max-height: 38%; overflow: auto; }
  .app-footer { height: auto; flex-wrap: wrap; padding: 6px 10px; }
}
</style>
