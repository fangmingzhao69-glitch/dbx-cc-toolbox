<script setup lang="ts">
import {onMounted,ref,shallowReactive} from 'vue'
import Workspace from './Workspace.vue'
import {createDataTools,dataTools,type ToolId} from './data-tools'
import {host,rpc,upload,contextText} from './host'

const tools={json:'JSON 解析',csv:'CSV 预览',split:'拆分编辑器'}
type Tool=keyof typeof tools
type Tab={tool:Tool,id:string,title:string}
const tabs=ref<Tab[]>([])
const active=ref('')
const current=ref<Tool>('json')
const surface=ref<HTMLElement>()
const extra=ref<ToolId>()
const picker=ref<HTMLDetailsElement>()
const search=ref('')
let suite:ReturnType<typeof createDataTools>|undefined
let activeGridSource=''
async function openTool(id:string,payload?:unknown){
  if(picker.value)picker.value.open=false
  search.value=''
  if(id==='json'||id==='csv'||id==='split'){select(id);return}
  if(!Object.hasOwn(dataTools,id)||!surface.value)return
  const tool=id as ToolId
  if(tool==='jsonworkbench'&&payload)activeGridSource=active.value
  extra.value=tool
  note.value=''
  suite??=createDataTools(surface.value,msg=>note.value=msg,openTool,file=>{
    const source=panels.get(activeGridSource)
    if(source&&source.canApplyGrid()){
      const tab=tabs.value.find(t=>t.id===activeGridSource)
      if(tab){focus(tab);void source.applyGrid(file.text);return}
    }
    receive({json:file.text},true)
  })
  try{await suite.open(tool,payload)}
  catch(e){note.value='打开工具失败：'+String(e)}
}
const mounted=ref<string[]>([])
const archived=ref<Tab[]>([])
const deletion=ref<{id:string,title:string,parts:{name:string,rev:number}[]}>()
async function confirmDelete(t:Tab){
  try{
    if(tabs.value.some(v=>v.id===t.id))throw Error('请先关闭页签')
    const names=t.tool==='split'?['left','right'].map(k=>k+t.id.slice(5)):[t.id]
    const parts=await Promise.all(names.map(async name=>({name,rev:(await rpc('info',name)).rev})))
    deletion.value={id:t.id,title:t.title,parts:parts.filter(p=>p.rev>0)}
  }catch(e){note.value=String(e)}
}
async function deleteDraft(){
  const choice=deletion.value
  deletion.value=undefined
  if(!choice||tabs.value.some(t=>t.id===choice.id))return
  try{
    for(const p of choice.parts)await rpc('delete',p.name,{rev:p.rev,confirm:p.name})
    archived.value=archived.value.filter(t=>t.id!==choice.id)
    note.value='已删除所选草稿，外部文件未改动'
    await Promise.all(['cr-view-','cr-ratio-'].map(k=>host?.storage?.delete(k+choice.id)))
  }catch(e){note.value=String(e)}
}
const panels=shallowReactive(new Map<string,InstanceType<typeof Workspace>>())
const note=ref('')
const started=ref(false)
function valid(v:Tab){
  return v && ['json','csv','split'].includes(v.tool)&&typeof v.id==='string'&&
    (v.id===v.tool||new RegExp('^'+v.tool+'_[0-9a-f]{16}$').test(v.id))&&typeof v.title==='string'
}
function remember(){
  const value=JSON.stringify({tabs:tabs.value,active:active.value})
  const tool=current.value
  writes=writes.then(async()=>{
    await host?.storage?.set('cr-tabs',value)
    await host?.storage?.set('cr-tool',tool)
  }).catch(()=>{note.value='页签清单保存失败，草稿可从恢复菜单取回'})
}
let writes=Promise.resolve()
function focus(tab:Tab){
  deletion.value=undefined
  suite?.hide()
  extra.value=undefined
  note.value=''
  active.value=tab.id
  current.value=tab.tool
  mounted.value=[...mounted.value.filter(id=>id!==tab.id),tab.id]
  trim()
  remember()
}
function trim(){
  for(const id of [...mounted.value]){
    if(mounted.value.length<=4)break
    const panel=panels.get(id)
    if(id!==active.value&&panel&&!panel.busy&&!panel.dirty.size)mounted.value=mounted.value.filter(k=>k!==id)
  }
}
function makeId(tool:Tool){
  return tool+'_'+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('')
}
function add(tool:Tool,restored?:Tab){
  if(tabs.value.length>=50){note.value='最多打开 50 个页签，请先关闭一项';return}
  const id=makeId(tool)
  let n=1
  while(tabs.value.some(t=>t.title===tools[tool]+' '+n))n++
  const tab=restored??{tool,id,title:tools[tool]+' '+n}
  if(!tabs.value.some(t=>t.id===tab.id))tabs.value.push(tab)
  focus(tab)
}
function select(tool:Tool){
  const last=mounted.value.slice().reverse().map(id=>tabs.value.find(t=>t.id===id)).find(t=>t?.tool===tool)
  const existing=last??tabs.value.find(t=>t.tool===tool)
  if(existing)focus(existing)
  else add(tool,{tool,id:tool,title:tools[tool]+' 1'})
}
async function close(tab:Tab){
  const panel=panels.get(tab.id)
  if(panel?.busy){note.value='任务进行中，请先取消或等待完成';return}
  try{await panel?.flush()}catch(e){note.value='无法关闭，'+String(e);return}
  const i=tabs.value.findIndex(t=>t.id===tab.id)
  if(i<0)return
  tabs.value.splice(i,1)
  mounted.value=mounted.value.filter(id=>id!==tab.id)
  if(!tabs.value.length)add(tab.tool)
  else if(active.value===tab.id)focus(tabs.value[Math.min(i,tabs.value.length-1)])
  else remember()
}
async function recover(){
  try{
    const ids=new Set<string>()
    for(const name of await rpc('list','json') as string[])ids.add(name.replace(/^(left|right)/,'split'))
    archived.value=Array.from(ids).filter(id=>!tabs.value.some(t=>t.id===id)).map(id=>{
      const tool=id.split('_')[0] as Tool
      return {tool,id,title:tools[tool]+' · '+id.slice(-6)}
    }).filter(valid)
    note.value=archived.value.length?'选择要恢复的草稿':'没有已关闭的草稿'
  }catch(e){note.value=String(e)}
}
let pendingContext=Promise.resolve()
let previous:string|undefined
function receive(data:unknown,initial=false){
  if(data&&typeof data==='object'&&'connectionId' in data&&(
    ('providerId' in data&&data.providerId==='com.cctoolbox.jsongrid.dbf')||
    ('connectionType' in data&&data.connectionType==='cc-dbf')
  )){
    void openTool('dbfstudio',data)
    return
  }
  const currentId=active.value
  pendingContext=pendingContext.then(async()=>{
    const text=contextText(data)
    if(text===undefined||previous===text)return
    if(tabs.value.length>=50)throw Error('页签已满，请关闭后重新发送')
    const id=makeId('json')
    await upload(id,new Blob([text]),0,new AbortController().signal,()=>{})
    await rpc('release',id)
    previous=text
    if(tabs.value.length>=50)throw Error('页签已满，已存入恢复草稿')
    const tab:Tab={tool:'json',id,title:'DBX 上下文 '+id.slice(-4)}
    tabs.value.push(tab)
    if(initial&&active.value===currentId)focus(tab)
    else {note.value='已收到 DBX 数据，保存在独立页签';remember()}
  }).catch(e=>note.value=String(e)).then(()=>{})
}
async function flushAll(){
  await pendingContext
  await Promise.all([...panels.values()].map(p=>p.flush()))
  await suite?.dispose()
  await writes
}
onMounted(async()=>{
  let old:unknown
  let migration:any
  try{
    await host?.ready
    void Promise.all([host?.storage?.get('cc-toolbox-theme'),host?.storage?.get('cc-toolbox-zoom')]).then(([theme,zoom])=>{
      document.documentElement.dataset.theme=theme==='dark'?'dark':'light'
      if(Number(zoom)>=.85&&Number(zoom)<=1.35)document.body.style.zoom=String(zoom)
    }).catch(()=>{})
    const [list,tool]=await Promise.all([host?.storage?.get('cr-tabs'),host?.storage?.get('cr-tool')])
    old=tool
    if(!list){
      migration=await rpc('migration','workspace')
      for(const t of migration?.tabs??[]){
        if(!valid(t))continue
        const ratio=Number('ratio' in t?t.ratio:0)
        if(ratio>=20&&ratio<=80)await host?.storage?.set('cr-ratio-'+t.id,String(ratio)).catch(()=>{})
        if(t.tool==='split'&&'sync' in t&&'mirror' in t)await host?.storage?.set('cr-split-import',JSON.stringify({sync:t.sync,mirror:t.mirror})).catch(()=>{})
      }
      old=old??migration?.tool
    }
    const session=list?JSON.parse(String(list)):migration??{}
    if(Array.isArray(session.tabs)){
      for(const tab of session.tabs)if(valid(tab)&&tabs.value.length<50&&!tabs.value.some(t=>t.id===tab.id))tabs.value.push(tab)
    }
    active.value=session.active
  }catch{note.value='偏好无法读取'}
  started.value=true
  const first=tabs.value.find(t=>t.id===active.value)
  if(first)focus(first)
  else select(old==='csvviewer'?'csv':old==='spliteditor'?'split':old==='csv'||old==='split'?old:'json')
  if(typeof old==='string'&&Object.hasOwn(dataTools,old))void openTool(old)
  if(migration?.warnings?.length)note.value=migration.warnings.join('；')
  receive(host?.context,true)
  host?.onContext?.(ctx=>receive(ctx))
  host?.workbench?.onClose(flushAll)
  window.addEventListener('pagehide',()=>{void flushAll().catch(()=>{})})
  window.addEventListener('keydown',e=>{
    if(!e.ctrlKey||e.altKey)return
    if(e.shiftKey&&e.key.toLowerCase()==='k'&&picker.value){e.preventDefault();picker.value.open=true;document.getElementById('tool-search')?.focus();return}
    if(extra.value)return
    if(e.key.toLowerCase()==='s'){e.preventDefault();void panels.get(active.value)?.submit()}
  })
})
</script>
<template>
<main :class="{extended:extra}">
<header><strong>CC 工具箱</strong><small>v0.3.0</small>
  <button v-for="(title,key) in tools" :key="key" :disabled="!started" :class="{chosen:!extra&&key===current}" @click="select(key)">{{title}}</button>
  <details ref="picker" @keydown.esc="picker!.open=false">
    <summary>{{extra?dataTools[extra]:'更多工具'}} ▾</summary>
    <div class="tool-list">
      <input id="tool-search" v-model="search" placeholder="查找工具　Ctrl+Shift+K" @keydown.esc="picker!.open=false">
      <button v-for="(title,id) in dataTools" :key="id" :data-tool="id" v-show="(title+id).toLowerCase().includes(search.trim().toLowerCase())" :class="{chosen:extra===id}" @click="openTool(id)">{{title}}</button>
    </div>
  </details>
</header>
<div class="tabs">
  <div v-for="tab in tabs" :key="tab.id" class="tab">
    <button :class="{chosen:tab.id===active}" @click="focus(tab)">{{tab.title}}{{panels.get(tab.id)?.dirty.size?' *':''}}{{panels.get(tab.id)?.busy?' …':''}}</button>
    <button :aria-label="'关闭 '+tab.title" @click="close(tab)">×</button>
  </div>
  <button class="new" @click="add(current)" :disabled="!started">＋ 新建</button>
  <button @click="archived.length?archived=[]:recover()">恢复草稿</button>
</div>
<div v-if="note||archived.length" role="alert">{{note}}
  <div v-if="deletion">
    确认永久删除「{{deletion.title}}」及其历史草稿？{{deletion.id.startsWith('split')?'包含左右两侧。':''}}
    <button @click="deletion=undefined">取消</button>
    <button class="remove-confirm" @click="deleteDraft">确认删除</button>
  </div>
  <template v-else>
    <div v-for="t in archived" :key="t.id" class="draft">
      <button @click="add(t.tool,t);archived=[]">{{t.title}}</button>
      <button class="remove-draft" @click="confirmDelete(t)">删除草稿</button>
    </div>
  </template>
</div>
<template v-for="t in tabs" :key="t.id">
  <KeepAlive v-if="mounted.includes(t.id)">
    <Workspace v-if="t.id===active" :key="t.id" :tool="t.tool" :tab="t.id"
      :ref="p=>{if(p)panels.set(t.id,p as InstanceType<typeof Workspace>)}"
      @grid="file=>openTool('jsonworkbench',file)" @result="id=>add('json',{id,tool:'json',title:'筛选结果 '+id.slice(-4)})" @removed="panels.delete(t.id)" @idle="trim" />
  </KeepAlive>
</template>
<div ref="surface" id="data-tools" v-show="!!extra"></div>
</main>
</template>
<style>
.tabs,.tab{display:flex;align-items:center;gap:4px;white-space:nowrap}
.tabs{overflow:auto;flex-shrink:0;padding-bottom:3px}
.tab{gap:0}.tab button{border-radius:0}.tabs .new{margin-left:auto}
[role=alert]{max-height:100px;overflow:auto}
.draft{display:inline-flex;margin:4px}
.remove-draft,.remove-confirm{color:light-dark(#aa2525,#ff9696)}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
#data-tools{flex:1;display:flex;min-height:0;min-width:0}
.extended>section,.extended>article,.extended>span[role=status]{display:none}
summary{cursor:pointer;color:var(--green);list-style:none;white-space:nowrap;padding:6px 10px}
.tool-list{position:fixed;z-index:50;left:clamp(12px,calc(100vw - 338px),365px);top:54px;max-width:calc(100vw - 24px);max-height:75vh;overflow:auto;display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:12px;border-radius:8px;border:1px solid var(--line);background:Canvas;box-shadow:0 5px 22px #0002}
#tool-search{grid-column:1/-1;padding:8px;border:1px solid var(--line);border-radius:5px}
</style>
