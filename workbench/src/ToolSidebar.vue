<script setup lang="ts">
import {computed,nextTick,onMounted,onUnmounted,ref,watch} from 'vue'
import {dataTools} from './data-tools'
import {host} from './host'

const props=defineProps<{active:string,ready:boolean}>()
const emit=defineEmits<{select:[id:string],error:[message:string]}>()
const labels={json:'JSON 解析与编辑',csv:'CSV 预览',split:'拆分编辑器',...dataTools}
type Id=keyof typeof labels
const icons:Record<Id,string>={
  json:'M9 3H7a2 2 0 0 0-2 2v4l-3 3 3 3v4a2 2 0 0 0 2 2h2M15 3h2a2 2 0 0 1 2 2v4l3 3-3 3v4a2 2 0 0 1-2 2h-2',
  csv:'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11M15 9v11',
  split:'M3 4h18v16H3zM12 4v16M6 8h3m6 0h3M6 12h3m6 0h3',
  xml:'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
  dbfstudio:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  jsondiff:'M4 3h10v5M4 3v13h5M10 8h10v13H10zM13 14h4m-2-2v4',
  csvcompare:'M2 4h8v16H2zM14 4h8v16h-8zM2 9h8m4 0h8M2 14h8m4 0h8',
  escape:'M20 5H9l-7 7 7 7h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2M12 9l6 6m0-6-6 6',
  dataconvert:'M3 7h17l-4-4M21 17H4l4 4',
  home:'M3 11l9-8 9 8M5 10v11h14V10M10 21v-7h4v7',
  import:'M3 12v8h18v-8M12 3v12m-5-5 5 5 5-5',
  quicksheet:'M20 10V4H3v16h8M3 9h17M9 9v11m5-3h8m-4-4v8',
  validation:'M12 3l8 3v6q0 6-8 10-8-4-8-10V6zM8 12l3 3 5-6',
  drawboard:'M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4M13 21h8',
  diagrams:'M8 3h8v5H8zM2 16h8v5H2zM14 16h8v5h-8zM12 8v4m-6 4v-4h12v4',
  markdown:'M2 5h20v14H2zM5 15V9l3 4 3-4v6m6-6v6m-2-2 2 2 2-2',
  invoice:'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1',
  printtools:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM14 6v2m0 3v2m0 3v2',
  settings:'M3 7h4m6 0h8M3 17h8m6 0h4M7 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M11 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0'
}
const categories:{title:string,ids:Id[]}[]=[
  {title:'数据查看',ids:['json','csv','xml','dbfstudio']},
  {title:'比对与转换',ids:['jsondiff','csvcompare','dataconvert','escape']},
  {title:'建表与校验',ids:['import','quicksheet','validation']},
  {title:'编辑与绘图',ids:['split','markdown','drawboard','diagrams']},
  {title:'打印与排版',ids:['invoice','printtools']},
  {title:'系统',ids:['home','settings']}
]
const pinned=ref<Id[]>(['json','csv','split'])
const folded=ref(false)
const narrow=ref(false)
const overlay=ref(false)
const compact=computed(()=>!overlay.value&&(narrow.value||folded.value))
const query=ref('')
const keyword=computed(()=>query.value.trim().toLowerCase())
const groups=computed(()=>{
  const pins=new Set(pinned.value)
  return [{title:'已固定',ids:pinned.value},...categories].map((g,i)=>({
    title:g.title,
    ids:g.ids.filter(id=>(!i||!pins.has(id))&&(labels[id]+id+g.title).toLowerCase().includes(keyword.value))
  })).filter(g=>g.ids.length)
})
const bar=ref<HTMLElement>()
const search=ref<HTMLInputElement>()
const toggleButton=ref<HTMLButtonElement>()
const prefKey='cr-tool-sidebar'
let writes=Promise.resolve()
let edited=false
function save(){
  edited=true
  const value=JSON.stringify({pinned:pinned.value,folded:folded.value})
  writes=writes.then(()=>host?.storage?.set(prefKey,value)).catch(()=>emit('error','菜单偏好保存失败，下次打开时可能恢复默认设置'))
}
async function pin(id:Id){
  pinned.value=pinned.value.includes(id)?pinned.value.filter(k=>k!==id):[...pinned.value,id]
  save()
  await nextTick()
  const moved=bar.value?.querySelector<HTMLButtonElement>('[data-pin="'+id+'"]')
  if(moved)moved.focus()
  else search.value?.focus()
}
function dismiss(){
  query.value=''
  overlay.value=false
}
function toggle(){
  if(overlay.value){dismiss();return}
  if(narrow.value){
    overlay.value=true
  }else{
    folded.value=!compact.value
    dismiss()
    save()
  }
}
async function find(){
  if(compact.value)overlay.value=true
  await nextTick()
  search.value?.focus()
  search.value?.select()
}
function choose(id:Id){
  if(!props.ready)return
  dismiss()
  void nextTick(reveal)
  emit('select',id)
}
function keydown(e:KeyboardEvent){
  if(e.isComposing)return
  if(e.key==='Escape'){
    e.preventDefault()
    if(query.value){query.value='';search.value?.focus()}
    else{dismiss();toggleButton.value?.focus()}
    return
  }
  const items=Array.from(bar.value!.querySelectorAll<HTMLButtonElement>('[data-tool]'))
  if(e.target===search.value&&e.key==='Enter'){
    e.preventDefault()
    items[0]?.click()
  }
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    const pos=items.indexOf(e.target as HTMLButtonElement)
    const idx=pos<0?(e.key==='ArrowDown'?0:items.length-1):pos+(e.key==='ArrowDown'?1:-1)
    const target=items[idx]??search.value
    target?.focus()
  }
}
function outside(e:Event){
  if((overlay.value||query.value)&&!bar.value?.contains(e.target as Node))dismiss()
}
function reveal(){
  bar.value?.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest'})
}
watch([()=>props.active,compact],reveal,{flush:'post'})
let resize:ResizeObserver
onMounted(async()=>{
  resize=new ResizeObserver(([entry])=>{
    const small=entry.contentRect.width<920
    if(small!==narrow.value){narrow.value=small;dismiss()}
  })
  resize.observe(bar.value!.closest('.workbench')!)
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('focusin',outside,true)
  try{
    await host?.ready
    const raw=await host?.storage?.get(prefKey)
    if(!edited&&typeof raw==='string'&&raw){
      const pref=JSON.parse(raw)
      if(Array.isArray(pref?.pinned))pinned.value=Array.from(new Set<Id>(pref.pinned.filter((id:unknown)=>typeof id==='string'&&Object.hasOwn(labels,id))))
      folded.value=pref?.folded===true
    }
  }catch{emit('error','菜单偏好读取失败，已使用默认菜单')}
})
onUnmounted(()=>{
  resize.disconnect()
  document.removeEventListener('pointerdown',outside,true)
  document.removeEventListener('focusin',outside,true)
})
defineExpose({find,flush:()=>writes})
</script>
<template>
<div class="sidebar-slot" :class="{rail:compact||overlay}">
  <nav class="sidebar" ref="bar" aria-label="工具导航" :class="{compact,overlay}" @keydown="keydown">
    <div class="brand">
      <strong v-if="!compact">CC 工具箱</strong>
      <button ref="toggleButton" class="toggle" :aria-expanded="!compact" :aria-label="compact?'展开工具栏':'收起工具栏'" :title="compact?'展开工具栏':'收起工具栏'" @click="toggle">
        <svg viewBox="0 0 24 24"><path d="M3 4h18v16H3zM9 4v16"/><path :d="compact?'M13 9l3 3-3 3':'M17 9l-3 3 3 3'"/></svg>
      </button>
    </div>
    <div class="search-box" title="查找工具 (Ctrl+Shift+K)">
      <svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>
      <button v-if="compact" aria-label="查找工具" @click="find"></button>
      <input v-else id="tool-search" ref="search" v-model="query" placeholder="查找工具" aria-label="查找工具" aria-keyshortcuts="Control+Shift+K">
      <button v-if="query" aria-label="清空搜索" @click="query='';search?.focus()"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
    </div>
    <div class="tool-groups">
      <div v-for="group in groups" :key="group.title" class="tool-group" role="group" :aria-label="group.title">
        <div v-if="!compact" class="group-title">{{group.title}}</div>
        <div v-for="id in group.ids" :key="id" class="tool-row" :class="{current:id===active}">
          <button class="tool" :data-tool="id" :aria-label="labels[id]" :aria-current="active===id?'page':undefined" :title="labels[id]" :disabled="!ready" @click="choose(id)">
            <svg viewBox="0 0 24 24"><path :d="icons[id]"/></svg>
            <template v-if="!compact">{{labels[id]}}</template>
          </button>
          <button v-if="!compact" class="pin" :data-pin="id" :aria-label="(pinned.includes(id)?'取消固定':'固定')+labels[id]" :title="pinned.includes(id)?'取消固定':'固定到顶部'" :aria-pressed="pinned.includes(id)" @click="pin(id)">
            <svg viewBox="0 0 24 24"><path d="M8 3h8l-1 7 4 4v1H5v-1l4-4zM12 15v6"/></svg>
          </button>
        </div>
      </div>
      <div v-if="!groups.length" class="empty" aria-live="polite">未找到匹配的工具</div>
    </div>
    <div v-if="!compact" class="meta"><small>v0.3.6</small><kbd>Ctrl + Shift + K</kbd></div>
  </nav>
</div>
</template>
<style scoped>
.sidebar-slot{width:196px;flex:none;position:relative;min-height:0;--muted:light-dark(#50675e,#acc3ba);--hover:light-dark(#e6efeb,#293934)}
.sidebar-slot.rail{width:48px}
.sidebar{display:flex;flex-direction:column;align-items:stretch;overflow:hidden;height:100%;gap:0;background:light-dark(#f6f9f8,#18221f);border-right:1px solid var(--line);color:light-dark(#243a32,#e0eee8);font-size:13px}
.sidebar.overlay{position:absolute;inset:0 auto 0 0;width:196px;z-index:100;box-shadow:5px 4px 18px #0002;border:0}
.sidebar button{border:0;padding:0;display:flex;align-items:center;justify-content:center;color:inherit;min-width:28px;height:32px}
.sidebar svg{width:17px;height:17px;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.7;fill:none;flex:none;pointer-events:none}
.sidebar button:focus-visible,.search-box:focus-within{outline:2px solid var(--green);outline-offset:-2px}
.brand,.meta,.search-box,.tool-row{display:flex;align-items:center}
.brand,.meta{justify-content:space-between;flex:none}
.brand{height:48px;padding:0 8px 0 16px;font-size:15px}
.brand button,.search-box button{width:32px;color:var(--muted)}
.brand button:hover,.search-box button:hover,.tool-row:hover{background:var(--hover)}
.search-box{margin:0 10px 8px;padding-left:8px;gap:6px;border:1px solid var(--line);border-radius:6px;background:Canvas;color:var(--muted);height:32px;flex:none}
.search-box input{background:transparent;color:CanvasText;min-width:0;flex:1;border:0;outline:none;font:inherit;caret-color:var(--green)}
.search-box input::placeholder{color:var(--muted)}
.tool-groups{overflow:auto;flex:1;scrollbar-width:thin;scrollbar-color:var(--line) transparent;padding:0 6px 8px}
.tool-group+.tool-group{margin-top:12px}
.group-title{color:var(--muted);font-size:12px;line-height:28px;padding-left:10px}
.tool-row{border-radius:6px;margin-bottom:2px}
.tool-row .tool{flex:1;min-width:0;justify-content:start;gap:8px;padding-left:10px}
.tool svg{color:var(--muted)}
.tool-row.current{background:var(--green);color:Canvas;font-weight:600}
.current svg{color:inherit}
.pin{opacity:.42}
.current .pin{opacity:.75}
.pin[aria-pressed=true],.pin:focus-visible,.tool-row:hover .pin{opacity:1}
.pin[aria-pressed=true] svg{fill:currentColor}
.pin[aria-pressed=false]:not(:hover) svg{transform:none}
.pin svg{width:14px;height:14px;transform:rotate(35deg)}
.pin:hover{background:color-mix(in srgb,currentColor 12%,transparent)}
.empty{padding:20px 0;text-align:center;color:var(--muted)}
.meta{padding:10px 14px;border-top:1px solid var(--line);color:var(--muted)}
.meta small,.meta kbd{font:12px system-ui;opacity:1}
.compact .brand,.compact .tool{justify-content:center;padding:0}
.compact .search-box{position:relative;margin:0 auto 8px;padding:0;border:0;background:transparent}
.compact .search-box svg{position:absolute;left:8px}
.compact .tool-groups{padding:0 4px 8px;scrollbar-width:none}
.compact .tool-group+.tool-group{margin-top:6px;padding-top:6px;border-top:1px solid var(--line)}
@media(hover:none){.pin{opacity:1}}
</style>
