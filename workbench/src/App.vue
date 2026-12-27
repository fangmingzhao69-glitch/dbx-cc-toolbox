<script setup lang="ts">
import {onMounted,ref,shallowReactive} from 'vue'
import Workspace from './Workspace.vue'
import {host,rpc,upload,contextText} from './host'

const tools={json:'JSON 解析',csv:'CSV 预览',split:'拆分编辑器'}
type Tool=keyof typeof tools
type Tab={tool:Tool,id:string,title:string}
const tabs=ref<Tab[]>([])
const active=ref('')
const current=ref<Tool>('json')
const mounted=ref<string[]>([])
const archived=ref<Tab[]>([])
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
  await writes
}
onMounted(async()=>{
  let old:unknown
  try{
    await host?.ready
    const [list,tool]=await Promise.all([host?.storage?.get('cr-tabs'),host?.storage?.get('cr-tool')])
    old=tool
    const session=JSON.parse(String(list||'{}'))
    if(Array.isArray(session.tabs)){
      for(const tab of session.tabs)if(valid(tab)&&tabs.value.length<50&&!tabs.value.some(t=>t.id===tab.id))tabs.value.push(tab)
    }
    active.value=session.active
  }catch{note.value='偏好无法读取'}
  started.value=true
  const first=tabs.value.find(t=>t.id===active.value)
  if(first)focus(first)
  else select(old==='csv'||old==='split'?old:'json')
  receive(host?.context,true)
  host?.onContext?.(ctx=>receive(ctx))
  host?.workbench?.onClose(flushAll)
  window.addEventListener('pagehide',()=>{void flushAll().catch(()=>{})})
  window.addEventListener('keydown',e=>{
    if(!e.ctrlKey||e.altKey)return
    if(e.key.toLowerCase()==='s'){e.preventDefault();void panels.get(active.value)?.submit()}
  })
})
</script>
<template>
<main>
<header><strong>CC 工具箱</strong><small>C-R 预览</small>
  <button v-for="(title,key) in tools" :key="key" :disabled="!started" :class="{chosen:key===current}" @click="select(key)">{{title}}</button>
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
  <button v-for="t in archived" :key="t.id" @click="add(t.tool,t);archived=[]">{{t.title}}</button>
</div>
<template v-for="t in tabs" :key="t.id">
  <KeepAlive v-if="mounted.includes(t.id)">
    <Workspace v-if="t.id===active" :key="t.id" :tool="t.tool" :tab="t.id"
      :ref="p=>{if(p)panels.set(t.id,p as InstanceType<typeof Workspace>)}"
      @removed="panels.delete(t.id)" @idle="trim" />
  </KeepAlive>
</template>
</main>
</template>
<style>
.tabs,.tab{display:flex;align-items:center;gap:4px;white-space:nowrap}
.tabs{overflow:auto;flex-shrink:0;padding-bottom:3px}
.tab{gap:0}.tab button{border-radius:0}.tabs .new{margin-left:auto}
[role=alert]{max-height:100px;overflow:auto}
</style>
