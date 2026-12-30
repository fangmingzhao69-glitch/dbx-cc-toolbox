<script setup lang="ts">
import {ref,watch} from 'vue'
const props=defineProps<{enabled:boolean,text:string,name:string,ratio:number}>()
const emit=defineEmits<{change:[text:string],resize:[value:number],paged:[text:string],failed:[msg:string]}>()
const surface=ref<HTMLElement>()
watch(surface,async(el,_,cleanup)=>{
  if(!el)return
  let disposed=false
  let instance:{dispose:()=>void}|undefined
  const listeners=new AbortController()
  cleanup(()=>{disposed=true;listeners.abort();instance?.dispose()})
  try{
    const url=new URL(/* @vite-ignore */'../tools/jsonworkbench/bundle/json-workbench.js',import.meta.url)
    const api=await import(/* @vite-ignore */url.href)
    if(disposed)return
    instance=api.mountJsonWorkbench(el,{
      isActive:()=>el.isConnected&&!!el.getClientRects().length,
      useToolboxTheme:()=>document.documentElement.dataset.theme==='dark'?'dark':'light',
      unified:{initial:{name:props.name,text:props.text},ratio:props.ratio,
        change:(text:string)=>emit('change',text),resize:(n:number)=>emit('resize',n),paged:(text:string)=>emit('paged',text)}
    })
    el.shadowRoot!.addEventListener('wheel',(event)=>{
      const e=event as WheelEvent
      if((e.isTrusted&&!e.cancelable)||e.ctrlKey||e.metaKey)return
      const dx=e.deltaX||(e.shiftKey?e.deltaY:0)
      if(!dx)return
      const root=e.composedPath().find(node=>node instanceof HTMLElement&&node.matches('.jg-grid-root,.jg-tree-wrap')) as HTMLElement|undefined
      if(!root||root.scrollWidth<=root.clientWidth)return
      e.preventDefault()
      root.scrollLeft+=dx*(e.deltaMode===1?36:e.deltaMode===2?root.clientWidth:1)
    },{passive:false,capture:true,signal:listeners.signal})
  }catch(e){if(!disposed)emit('failed',String(e))}
})
</script>
<template>
  <div v-if="enabled" class="unified-grid" ref="surface"><slot /></div>
  <slot v-else />
</template>
<style>
.unified-grid{flex:1;min-height:0;min-width:0;--cc-tool-font:"Segoe UI","Microsoft YaHei",sans-serif;--cc-tool-mono:Consolas,monospace;--cc-tool-bg:light-dark(#f8fcf8,#0f1f14);--cc-tool-surface:light-dark(#fff,#16281b);--cc-tool-header:light-dark(#e4f2e4,#1f3b28);--cc-tool-text:CanvasText;--cc-tool-muted:light-dark(#546c58,#aec5b5);--cc-tool-border:var(--line);--cc-tool-raised:light-dark(#edf7ed,#1c3323);--cc-tool-accent:var(--green);--cc-tool-danger:light-dark(#aa2525,#ff9696);--cc-tool-number:light-dark(#8a4b08,#ffbc74);--cc-tool-boolean:light-dark(#0d47a1,#a37acd);--cc-tool-accent-ink:Canvas;--cc-tool-control:30px;--cc-tool-radius:6px;--cc-tool-shadow:0 6px 20px #0002}
.extended>.unified-grid{display:none}
</style>
