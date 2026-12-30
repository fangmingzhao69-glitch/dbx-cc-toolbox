<script setup lang="ts">
import UnifiedGrid from './UnifiedGrid.vue'
import {computed,ref,reactive,onMounted,onBeforeUnmount,onDeactivated,shallowRef,nextTick} from 'vue'
import {host,rpc as invoke,restore,upload,type Name} from './host'
import {download,exportCsv} from './export'
const props=defineProps<{tool:'json'|'split'|'csv',tab:string,title:string}>()
const emit=defineEmits<{removed:[],idle:[],result:[name:string]}>()
const filterVisible=ref(false)
const filterCode=ref('return _.filter(data, row => row != null)')
async function filterJson(){
  if(dirty.size)await flush()
  await run(async()=>{
    if(!rev.json)throw Error('请先输入 JSON')
    const target='json_'+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('')
    status.value='正在筛选…'
    await rpc('filter','json',{target,rev:rev.json,code:filterCode.value})
    status.value='已生成独立结果'
    emit('result',target)
  })
}
function csvFromJson(){
  return run(async()=>{
    const {parseDocument,csvDocument}=await import(/* @vite-ignore */new URL(/* @vite-ignore */'../js/json-document.js',import.meta.url).href)
    const text=browse.value?(await restore(key('json'))).text:docs.json
    const output=new Blob(['\uFEFF',csvDocument(parseDocument(text))])
    const ok=await download('JSON.csv','text/csv',output.size,async off=>new Uint8Array(await output.slice(off,off+65536).arrayBuffer()),controller!.signal,n=>progress.value=n)
    status.value=ok?'已导出 CSV':'已取消'
  })
}
const active=ref(props.tool)
const suffix=props.tab.slice(props.tool.length)
const key=(name:Name)=>name+suffix
const rpc=(method:string,name:Name,args:object)=>invoke(method,key(name),args)
const editor=ref<HTMLTextAreaElement>()
const scroller=ref<HTMLElement>()
const panel=ref<HTMLElement>()
const anchors=new Map<number,[number,number]>()
const browse=ref(false)
const excerpt=ref('')
const clearDialog=ref<HTMLDialogElement>()
function clearPaged(){
  if(busy.value||!ready.has('json'))return
  if(browse.value||docs.json.length>16000000){clearDialog.value?.showModal();return}
  if(!docs.json.length)return
  checkpoint()
  docs.json=''
  anchors.clear()
  path.value=[{node:0,key:'根节点',offset:0}]
  change('json')
  editor.value?.focus()
}
async function clearLarge(){
  clearDialog.value?.close()
  // Commit the empty draft before releasing the large preview. Never load the full file just to clear it.
  await run(async()=>{
    const result=await upload(key('json'),new Blob([]),rev.json,controller!.signal,()=>{},{raw:true})
    rev.json=result.rev
    clearTimeout(timer)
    dirty.delete('json')
    docs.json=excerpt.value=''
    pages.json={rows:[],total:0,offset:0}
    anchors.clear()
    path.value=[{node:0,key:'根节点',offset:0}]
    undoStack.length=redoStack.length=0
    browse.value=paged.value=false
    status.value='已清空当前页签'
  })
}
async function openSource(){
  if(!browse.value)return
  const draft=await restore(key('json'))
  if(draft.rev!==rev.json)throw Error('版本变化，请重新打开')
  docs.json=draft.text
  browse.value=false
  await nextTick()
}
async function compactSource(){
  const first=await rpc('read','json',{rev:rev.json,offset:0})
  const bytes=Uint8Array.from(atob(first).slice(0,8192),c=>c.charCodeAt(0))
  excerpt.value=new TextDecoder().decode(bytes,{stream:true})
  paged.value=true
  browse.value=true
  docs.json=''
}
const applied=ref('')
const column=ref(0)
const mirror=ref(false)
const confirming=ref(false)
const streaming=ref(false)
const undoStack:string[]=[]
const redoStack:string[]=[]
let timer:ReturnType<typeof setTimeout>|undefined
let closing=false
const docs=reactive({json:'',left:'',right:'',csv:''})
const rev=reactive({json:0,left:0,right:0,csv:0})
const ready=reactive(new Set<Name>())
const dirty=reactive(new Set<Name>())
const status=ref('正在连接工作台')
const busy=ref(true)
const progress=ref(0)
const query=ref('')
const hits=shallowRef<Uint32Array>()
const scrollSync=ref(false)
function sync(event:Event){
  if(!scrollSync.value)return
  const source=event.target as HTMLTextAreaElement
  const target=Array.from(source.parentElement!.querySelectorAll('textarea')).find(t=>t!==source)
  if(!target)return
  const top=source.scrollTop/Math.max(1,source.scrollHeight-source.clientHeight)*(target.scrollHeight-target.clientHeight)
  if(Math.abs(target.scrollTop-top)>1)target.scrollTop=top
}
const ratio=reactive({json:45,split:50})
type Row=(string|number)[]
type Page={rows:Row[],total:number,offset:number,columns?:number,encoding?:string,grid?:{headers:string[],body:([string,number,number]|null)[][]}}
const showGrid=ref(true)
const pages=reactive<Record<'json'|'csv',Page>>({json:{rows:[],total:0,offset:0},csv:{rows:[],total:0,offset:0}})
const path=ref([{node:0,key:'根节点',offset:0}])
let controller:AbortController|undefined
let operation:Promise<void>|undefined
const writing=new Map<Name,Promise<void>>()
function checkpointDraft(name:Name){
  if(writing.has(name)||!ready.has(name)||name==='csv')return
  const saveLatest=async()=>{
    while(dirty.has(name)&&!closing){
      const text=docs[name]
      if(text.length>65536||new Blob([text]).size>65536)return
      const id=crypto.getRandomValues(new Uint32Array(1))[0]
      const result=await rpc('checkpoint',name,{id,rev:rev[name],text})
      rev[name]=result.rev
      if(text===docs[name]){
        dirty.delete(name)
        if(!dirty.size)status.value='草稿已保存'
      }
    }
  }
  writing.set(name,saveLatest().catch(e=>{status.value='草稿保存失败：'+String(e)}).finally(()=>writing.delete(name)))
}
async function waitForWrites(){await Promise.all([...writing.values()])}
function cancel(){controller?.abort()}
function checkpoint(value=docs.json){
  if(undoStack.at(-1)!==value)undoStack.push(value)
  while(undoStack.length>15||undoStack.length>1&&undoStack.reduce((n,s)=>s.length+n,0)>16000000)undoStack.shift()
  redoStack.length=0
}
async function history(redo=false){
  if(busy.value)return
  if(browse.value)await run(openSource)
  if(browse.value)return
  const from=redo?redoStack:undoStack
  if(!from.length)return
  const to=redo?undoStack:redoStack
  to.push(docs.json)
  docs.json=from.pop()!
  change('json')
  if(docs.json.trim())void submit()
}
function capture(e:InputEvent){
  if(!busy.value&&(!e.isComposing||e.inputType==='insertFromPaste'))checkpoint()
}
async function locate(id:number,edit=false){
  await run(async()=>{
    await openSource()
    const pos=await rpc('locate','json',{rev:rev.json,node:id})
    await nextTick()
    editor.value?.focus()
    editor.value?.setSelectionRange(pos.start,pos.end)
    if(edit)status.value='已选中原文，输入新值后按 Ctrl+S'
  })
}
function current(){return active.value==='split'?'left':active.value}
async function run(fn:()=>Promise<void>){
  if(busy.value)return
  busy.value=true
  controller=new AbortController()
  progress.value=0
  operation=writing.size?waitForWrites().then(fn):fn()
  try{await operation}catch(e){status.value=controller.signal.aborted?'已取消':String(e)}
  finally{controller=undefined;operation=undefined;busy.value=false;emit('idle')}
}
const names:Name[]=props.tool==='split'?['left','right']:[props.tool]
async function rememberView(){
  const fields=Array.from(panel.value?.querySelectorAll('textarea')??[],el=>[el.selectionStart,el.selectionEnd,el.scrollTop,el.scrollLeft])
  const position=[scroller.value?.scrollLeft??0,scroller.value?.scrollTop??0]
  const trail=path.value.length<=32?path.value.map(v=>({...v,key:v.key.slice(0,80)})):undefined
  const data={rev,fields,position,trail,grid:showGrid.value,sync:scrollSync.value,offset:pages.csv.offset,column:column.value,browse:browse.value}
  await host?.storage?.set('cr-view-'+props.tab,JSON.stringify(data)).catch(()=>{})
}
onDeactivated(()=>{void rememberView()})
async function restoreView(){
  const data=JSON.parse(String(await host?.storage?.get('cr-view-'+props.tab)||'null'))
  if(!data&&props.tool==='json'&&rev.json===1){
    const old=await rpc('legacyView','json',{})
    if(old&&editor.value){
      if(typeof old.code==='string')filterCode.value=old.code
      if(Array.isArray(old.selection))editor.value.setSelectionRange(old.selection[0],old.selection[1])
      editor.value.scrollTop=Number(old.top)||0
      scroller.value?.scrollTo(old.gridLeft||0,old.gridTop||0)
    }
  }
  if(!data&&props.tab==='split'){
    const imported=JSON.parse(String(await host?.storage?.get('cr-split-import')||'null'))
    scrollSync.value=imported?.sync===true
    mirror.value=imported?.mirror===true&&docs.left===docs.right
  }
  if(!data||!names.every(k=>data.rev[k]===rev[k]))return
  if(!unified.value&&props.tool==='json'&&rev.json&&data.trail?.length>0){
    showGrid.value=data.grid!==false
    const last=data.trail.at(-1)
    if(last.node||last.offset)await load('json',last.offset,data.trail)
  }
  if(props.tool==='csv'&&data.offset<pages.csv.total&&(data.offset||data.column))await load('csv',data.offset,[],data.column||0)
  scrollSync.value=!!data.sync
  await nextTick()
  scroller.value?.scrollTo(data.position[0],data.position[1])
  if(data.browse!==browse.value)return
  panel.value?.querySelectorAll('textarea').forEach((el,i)=>{
    const saved=data.fields?.[i]
    if(saved){el.setSelectionRange(saved[0],saved[1]);el.scrollTo(saved[3],saved[2])}
  })
}
onMounted(async()=>{
  busy.value=false
  await run(async()=>{
    const stored=host?.storage?.get('cr-ratio-'+props.tab).catch(()=>null)
    await Promise.all(names.map(async name=>{
      const info=await rpc('info',name,{})
      if(name==='csv')rev.csv=info.rev
      else if(name==='json'&&info.size>1024*1024){
        rev.json=info.rev
        await compactSource()
      }
      else{
        const draft=await restore(key(name),info)
        rev[name]=draft.rev
        docs[name]=draft.text
      }
      ready.add(name)
    }))
    const n=Number(await stored)
    if(props.tool!=='csv'&&n>=20&&n<=80)ratio[props.tool]=n
    status.value=''
    if(props.tool!=='split'&&rev[props.tool]&&!unified.value){
      await rpc('reopen',props.tool,{rev:rev[props.tool]})
      await load(props.tool,0)
      status.value=browse.value?'大文件浏览 · 仅展示开头，完整数据可在右侧查看':'已恢复'
    }
    await restoreView().catch(()=>{})
  })
})
onBeforeUnmount(()=>{
  clearTimeout(timer)
  closing=true
  for(const n of names)void invoke('release',key(n)).catch(()=>{})
  emit('removed')
})
function change(name:Name){
  dirty.add(name)
  if(name==='json'){pages.json={rows:[],total:0,offset:0};path.value.length=1;path.value[0].offset=0}
  if(mirror.value&&name!=='json'&&name!=='csv'){
    const other=name==='left'?'right':'left'
    docs[other]=docs[name]
    dirty.add(other)
  }
  status.value='尚未保存'
  for(const n of dirty)checkpointDraft(n)
  clearTimeout(timer)
  timer=setTimeout(()=>{if(!closing)void flush().catch(e=>status.value=String(e))},1200)
}
async function load(name:'json'|'csv',offset:number,trail=path.value,col=column.value){
  const selection=name==='csv'?hits.value:undefined
  const indices=selection?Array.from(selection.subarray(offset,offset+100)):undefined
  const result=await rpc('page',name,{rev:rev[name],node:trail.at(-1)?.node??0,offset,indices,column:col})
  if(name==='csv')column.value=col
  if(selection)result.total=selection.length
  pages[name]={...result,offset}
  if(name==='json'){trail.at(-1)!.offset=offset;path.value=trail}
}
function search(){
  return run(async()=>{
    let offset=0
    const parts:Uint32Array[]=[]
    let count=0
    if(query.value){
      while(true){
        const result=await rpc('page','csv',{query:query.value,offset,rev:rev.csv})
        controller!.signal.throwIfAborted()
        parts.push(Uint32Array.from(result.hits))
        count+=result.hits.length
        offset=result.next
        progress.value=Math.floor(offset*100/Math.max(1,result.total))
        if(offset>=result.total)break
      }
    }
    const next=query.value?new Uint32Array(count):undefined
    let pos=0
    for(const part of parts){next?.set(part,pos);pos+=part.length}
    applied.value=query.value
    hits.value=next
    await load('csv',0)
    status.value=next?'匹配 '+count+' 行':'显示全部记录'
  })
}
function go(level:number,row?:Row){
  const parent=path.value.at(-1)!.node
  if(scroller.value)anchors.set(parent,[scroller.value.scrollLeft,scroller.value.scrollTop])
  const trail=path.value.slice(0,level+1)
  if(row)trail.push({node:Number(row[2]),key:String(row[0]),offset:0})
  return run(async()=>{
    const target=trail.at(-1)!
    await load('json',target.offset,trail)
    await nextTick()
    const [x,y]=anchors.get(target.node)??[0,0]
    scroller.value?.scrollTo(x,y)
  })
}
async function save(name:Name,file?:File,options:{raw?:boolean,pretty?:boolean}={}){
  if(!ready.has(name))throw Error('未加载，请重新打开工具')
  const original=docs[name]
  status.value='提交中'
  const previous=pages.csv
  let result
  try{
    result=await upload(key(name),file??new Blob([original]),rev[name],controller!.signal,n=>progress.value=n,options,name==='csv'?page=>{
      streaming.value=true
      pages.csv=page
      status.value='正在建立索引 · 首批记录'
    }:undefined)
  }catch(e){
    if(streaming.value)pages.csv=previous
    if(!file&&dirty.has(name)&&!controller!.signal.aborted){
      const now=await rpc('info',name,{}).catch(()=>null)
      if(now&&now.rev!==rev[name]){
        const copy=name+'_'+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('')
        await upload(copy,new Blob([original]),0,controller!.signal,()=>{},{raw:true})
        dirty.delete(name)
        throw Error('原文已被其他窗口修改，当前内容已另存。请从恢复草稿打开 '+copy.slice(-6))
      }
    }
    throw e
  }
  finally{streaming.value=false}
  rev[name]=result.rev
  if(name==='csv'){hits.value=undefined;query.value='';applied.value='';column.value=0}
  if(result.formatted||file&&name!=='csv'){
    if(name==='json')checkpoint(original)
    const info=await rpc('info',name,{})
    if(info.rev!==result.rev)throw Error('草稿已在其他窗口更改')
    if(name==='json'&&info.size>1024*1024)await compactSource()
    else {browse.value=false;docs[name]=(await restore(key(name),info)).text}
  }
  dirty.delete(name)
  if(name==='json'&&!options.raw){anchors.clear();path.value=[{node:0,key:'根节点',offset:0}];await load(name,0)}
  if(name==='csv')await load(name,0)
  status.value=name==='csv'?'索引完成 · 长字段显示摘要，导出全部保留原编码，匹配结果为 UTF-8':dirty.size?'仍有未保存的修改':'草稿已保存'
}
async function flush(){
  clearTimeout(timer)
  if(operation)await operation.catch(()=>{})
  await waitForWrites()
  if(dirty.size)await run(async()=>{
    for(const k of names)if(dirty.has(k))await save(k,undefined,{raw:true})
  })
  if(dirty.size)throw Error(status.value)
  await rememberView()
}
function submit(pretty=false){
  clearTimeout(timer)
  if(props.tool==='csv')return
  if(unified.value&&!pretty)return flush()
  return run(async()=>{
    if(props.tool==='split'){for(const k of names)if(dirty.has(k))await save(k)}
    else {
      await openSource()
      try{await save('json',undefined,{pretty})}
      catch(e){
        if(dirty.has('json')&&String(e).includes('JSON 格式错误'))await save('json',undefined,{raw:true})
        throw e
      }
    }
  })
}
function paste(){
  setTimeout(()=>{
    if(!closing&&!busy.value)void submit(true)
  },0)
}
function exportData(filtered=false){
  return run(async()=>{
    const update=(n:number)=>progress.value=n
    const signal=controller!.signal
    let ok:boolean
    if(props.tool==='csv')ok=await exportCsv(key('csv'),rev.csv,filtered?applied.value:'',pages.csv.total,signal,update)
    else if(browse.value){
      const info=await rpc('info','json',{})
      if(info.rev!==rev.json)throw Error('版本变化，请重新打开')
      ok=await download('原文.json','application/json',info.size,async offset=>{
        const raw=await rpc('read','json',{rev:rev.json,offset})
        return Uint8Array.from(atob(raw),c=>c.charCodeAt(0))
      },signal,update)
    }
    else{
      const name=props.tool==='json'?'json':filtered?'right':'left'
      const blob=new Blob([docs[name]])
      ok=await download(name+(name==='json'?'.json':'.txt'),'text/plain',blob.size,
        async offset=>new Uint8Array(await blob.slice(offset,offset+65536).arrayBuffer()),signal,update)
    }
    status.value=ok?'已导出':'已取消'
  })
}
function enableMirror(){
  if(mirror.value){mirror.value=false;return}
  if(docs.right!==docs.left&&!confirming.value){confirming.value=true;return}
  confirming.value=false
  mirror.value=true
  change('left')
}
const paged=ref(false)
const unified=computed(()=>active.value==='json'&&!browse.value&&!paged.value)
function gridChange(text:string){
  if(!paged.value&&text!==docs.json){docs.json=text;change('json')}
}
function gridRatio(n:number){
  ratio.json=n
  void host?.storage?.set('cr-ratio-'+props.tab,String(n)).catch(()=>{status.value='布局保存失败'})
}
function toPaged(text=docs.json){
  if(busy.value)return
  if(text===docs.json){toggleView();return}
  checkpoint()
  docs.json=text
  paged.value=true
  change('json')
  if(text.trim())void submit(true)
}
function pageWheel(e:WheelEvent){
  if((e.isTrusted&&!e.cancelable)||e.ctrlKey||e.metaKey||active.value!=='json'||!scroller.value)return
  const dx=e.deltaX||(e.shiftKey?e.deltaY:0)
  if(!dx||scroller.value.scrollWidth<=scroller.value.clientWidth)return
  e.preventDefault()
  scroller.value.scrollLeft+=dx*(e.deltaMode===1?36:e.deltaMode===2?scroller.value.clientWidth:1)
}
function toggleView(){
  if(!unified.value){paged.value=false;return}
  paged.value=true
  if(docs.json.trim())void submit()
}
defineExpose({busy,dirty,flush,submit})
function pick(e:Event,name:Name='csv'){
  const input=e.target as HTMLInputElement
  const file=input.files?.[0]
  input.value=''
  if(!file)return
  if(dirty.has(name)){status.value='请先保存当前修改，或新建页签打开文件';return}
  if(name!=='csv'&&mirror.value){status.value='请先解除镜像';return}
  void run(()=>save(name,file))
}
function drag(e:PointerEvent){
  const tool=active.value
  if(tool==='csv')return
  const el=e.currentTarget as HTMLElement
  const box=el.parentElement!.getBoundingClientRect()
  el.setPointerCapture(e.pointerId)
  el.onpointermove=(p)=>ratio[tool]=Math.max(20,Math.min(80,Math.round((p.clientX-box.left)*100/box.width)))
  el.onlostpointercapture=()=>{
    el.onpointermove=null
    void host?.storage?.set('cr-ratio-'+props.tab,String(ratio[tool])).catch(()=>{status.value='布局保存失败'})
  }
}
</script>

<template>

  <UnifiedGrid :enabled="unified&&ready.has('json')" :name="title" :text="docs.json" :ratio="ratio.json" @change="gridChange" @resize="gridRatio" @paged="toPaged" @failed="msg=>{paged=true;status=msg}">
  <section slot="workspace-tools" :aria-busy="busy">
    <input v-if="active==='csv'" type="file" accept=".csv,text/csv" :disabled="busy" @change="pick($event)">
    <button v-else-if="browse" class="primary" :disabled="busy" @click="run(openSource)">加载全文编辑</button>
    <button v-else-if="!unified" class="primary" :disabled="busy||!ready.has(current())" @click="submit()">{{active==='json'?'解析并保存草稿':'保存两侧草稿'}}</button>
    <template v-if="active==='csv'">
      <input type="search" placeholder="搜索全部列" v-model="query" :disabled="busy||!pages.csv.total&&!hits" @keydown.enter="search">
      <button :disabled="busy||!pages.csv.total&&!hits" @click="search">{{query?'搜索':'显示全部'}}</button>
    </template>
    <template v-if="active!=='csv'&&!unified">
      <label v-for="n in names" :key="n" class="open-file">{{n==='json'?'打开 JSON':n==='left'?'打开左侧':'打开右侧'}}
        <input type="file" :disabled="busy||!ready.has(n)" @change="pick($event,n)">
      </label>
    </template>
    <button v-if="active==='json'&&!unified" :disabled="busy" @click="submit(true)">格式化</button>
    <template v-if="active==='json'">
      <button v-if="!unified" :disabled="busy" @click="history()">撤销</button>
      <button v-if="!unified" :disabled="busy" @click="history(true)">重做</button>
      <button v-if="!unified" class="clear-document" :disabled="busy||!ready.has('json')||(!browse&&!docs.json.length)" title="清空文档" @click="clearPaged">清空</button>
      <button v-if="!browse" class="toggle-view" :disabled="busy" :title="unified?'分页查看':'返回网格'" :aria-label="unified?'分页查看':'返回网格'" @click="toggleView">
        <svg v-if="unified" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H4zM4 9h16M4 20h4m3 0h2m3 0h4"/></svg>
        <span>{{unified?'分页查看':'返回网格'}}</span>
      </button>
      <button class="show-filter" title="高级筛选" aria-label="高级筛选" :aria-expanded="filterVisible" @click="filterVisible=!filterVisible">
        <svg v-if="unified" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18l-7 9v6l-4 2v-8z"/></svg>
        <span>高级筛选</span>
      </button>
      <button class="json-csv" title="导出 CSV" aria-label="导出 CSV" :disabled="busy" @click="csvFromJson">
        <svg v-if="unified" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v6H3zM3 7h18M9 4v6m6-6v6m-3 3v8m-4-4 4 4 4-4"/></svg>
        <span>导出 CSV</span>
      </button>
    </template>
    <button class="download" :title="unified?'导出原文':undefined" :aria-label="unified?'导出原文':undefined" :disabled="busy||(active==='csv'&&!rev.csv)" @click="exportData()">
      <svg v-if="unified" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v6M6 3v18h5M9 8h4m-4 4h3m5 2v7m-3-3 3 3 3-3"/></svg>
      <span>{{active==='csv'?'导出全部':active==='split'?'导出左侧':'导出原文'}}</span>
    </button>
    <button v-if="active==='split'||(active==='csv'&&hits)" class="filtered" :disabled="busy" @click="exportData(true)">{{active==='split'?'导出右侧':'导出匹配'}}</button>
    <button v-if="active==='split'" :disabled="busy" @click="enableMirror">{{mirror?'解除镜像':confirming?'确认用左侧覆盖右侧':'开启镜像'}}</button>
    <button v-if="confirming" @click="confirming=false">保留两侧</button>
    <label v-if="active==='split'"><input type="checkbox" v-model="scrollSync">同步滚动</label>
    <button v-if="busy" class="cancel" @click="cancel">取消 {{progress}}%</button>
  </section>
  <section v-if="filterVisible" slot="workspace-panel" class="filter-bar">
    <textarea aria-label="JavaScript 筛选脚本" spellcheck="false" v-model="filterCode" rows="2"/>
    <button :disabled="busy" class="run-filter" @click="filterJson">在新页签显示结果</button>
  </section>
  <span v-if="status" :slot="status.length<=12?'workspace-status':'workspace-panel'" role="status">{{status}}</span>
  </UnifiedGrid>
  <dialog v-if="active==='json'&&!unified" ref="clearDialog" class="clear-preview" aria-label="清空文档">
    <p>文档较大，清空后无法撤销。只清空当前页签，保留磁盘原文件。</p>
    <button @click="clearDialog?.close()">取消</button>
    <button class="confirm-clear" @click="clearLarge">确认清空</button>
  </dialog>
  <article v-if="!unified" ref="panel" :style="{gridTemplateColumns:active==='csv'?'1fr':ratio[active]+'% 8px minmax(0,1fr)'}">
    <textarea v-if="browse" aria-label="JSON 开头预览" readonly :value="excerpt"/>
    <textarea v-else-if="active==='json'" ref="editor" aria-label="JSON 源码" @beforeinput="capture" @keydown.ctrl.z.prevent="history()" @keydown.ctrl.y.prevent="history(true)" v-model="docs.json" :readonly="busy||!ready.has('json')" @paste="paste" @input="change('json')" placeholder="粘贴 JSON，查看嵌套数据" spellcheck="false"/>
    <textarea v-if="active==='split'" aria-label="左侧正文" v-model="docs.left" :readonly="busy" @input="change('left')" @scroll="sync" placeholder="左侧正文"/>
    <div v-if="active!=='csv'" class="divider" @pointerdown="drag"></div>
    <textarea v-if="active==='split'" aria-label="右侧正文" v-model="docs.right" :readonly="busy" @input="change('right')" @scroll="sync" placeholder="右侧正文"/>
    <aside v-else>
      <nav v-if="active==='json'">
        <button v-for="(item,i) in path" :key="i" :disabled="busy||!pages.json.rows.length" @click="go(i)">{{item.key}}</button>
        <button v-if="pages.json.grid" @click="showGrid=!showGrid">{{showGrid?'列表':'表格'}}</button>
      </nav>
      <div ref="scroller" class="scroll" @wheel="pageWheel"><table>
        <template v-if="active==='json'&&pages.json.grid&&showGrid">
          <thead><tr><th>下标</th><th v-for="key in pages.json.grid.headers" :key="key">{{key}}</th></tr></thead>
          <tbody><tr v-for="(line,i) in pages.json.grid.body" :key="i">
            <th><button :disabled="busy" @click="go(path.length-1,pages.json.rows[i])">{{pages.json.offset+i}}</button></th>
            <td v-for="(cell,j) in line" :key="j">
              <small v-if="!cell">缺失</small>
              <button v-else-if="cell[2]" :disabled="busy" @click="go(path.length-1,['['+(pages.json.offset+i)+'] '+pages.json.grid!.headers[j],'',cell[1]])">{{cell[0]}} ›</button>
              <template v-else><span class="value" @dblclick="locate(cell[1],true)">{{cell[0]}}</span></template>
            </td>
          </tr></tbody>
        </template>
        <tbody v-else-if="active==='json'"><tr v-for="row in pages.json.rows" :key="row[2]"><th>{{row[0]}}</th>
          <td><button v-if="row[3]" :disabled="busy" @click="go(path.length-1,row)">{{row[1]}} ›</button><template v-else><span class="value" @dblclick="locate(Number(row[2]),true)">{{row[1]}}</span></template></td>
        </tr></tbody>
        <tbody v-else><tr v-for="(row,i) in pages.csv.rows" :key="i"><th>{{streaming?i+1:(hits?.[pages.csv.offset+i]??(pages.csv.offset+i))+1}}</th><td v-for="(val,j) in row" :key="j">{{val}}</td></tr></tbody>
      </table></div>
      <footer v-for="name in ([active] as const)" :key="name">
        <template v-if="name==='csv'&&pages.csv.columns">
          {{pages.csv.encoding}}
          <button v-if="pages.csv.columns>50" :disabled="busy||!column" @click="run(()=>load('csv',pages.csv.offset,[],column-50))">前 50 列</button>
          {{column+1}}–{{Math.min(column+50,pages.csv.columns)}} / {{pages.csv.columns}} 列
          <button v-if="pages.csv.columns>50" :disabled="busy||column+50>=pages.csv.columns" @click="run(()=>load('csv',pages.csv.offset,[],column+50))">后 50 列</button>
        </template>
        <button :disabled="busy||pages[name].offset===0" @click="run(()=>load(name,pages[name].offset-100))">上一页</button>
        {{pages[name].offset+(pages[name].total?1:0)}} / {{pages[name].total}}
        <button :disabled="busy||pages[name].offset+100>=pages[name].total" @click="run(()=>load(name,pages[name].offset+100))">下一页</button>
      </footer>
    </aside>
  </article>

</template>
<style>
:root{color-scheme:light dark;font:14px system-ui;--line:light-dark(#d6e3de,#394642);--green:light-dark(#206b58,#83ceb7)}
*{box-sizing:border-box}body{margin:0}main{padding:12px;display:flex;flex-direction:column;height:100vh;gap:10px}
header,section,nav,footer{display:flex;align-items:center;gap:8px;overflow:auto;flex-shrink:0}
header{border-bottom:1px solid var(--line);padding-bottom:10px}small,span{opacity:.74}
button{font:inherit;color:var(--green);background:transparent;border:1px solid var(--line);padding:6px 10px;border-radius:5px;cursor:pointer;white-space:nowrap}section>*{flex-shrink:0}.value{cursor:text}.value:hover{background:var(--line)}
.chosen,.primary{color:white;background:#246c58}button:disabled{opacity:.52;cursor:default}
article{display:grid;flex:1;min-height:0;grid-template-rows:100%}
textarea,aside{border:1px solid var(--line);border-radius:6px;padding:10px;min-width:0;resize:none}
textarea{font:14px/1.6 Consolas,monospace}
.divider{cursor:col-resize;touch-action:none}.divider:hover{background:var(--line)}
aside{display:flex;flex-direction:column;gap:8px}.scroll{overflow:auto;flex:1}table{border-collapse:collapse;width:100%}
td,th{text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;min-width:75px;border-bottom:1px solid var(--line);padding:6px}
th{color:var(--green);font-weight:500}tr:hover{background:color-mix(in srgb,var(--green) 7%,transparent)}
thead th{position:sticky;top:0;background:Canvas;z-index:1}
.cancel{order:-1;position:sticky;left:0;background:Canvas}
.filter-bar textarea{flex:1}
.open-file{position:relative;color:var(--green);padding:6px;border:1px solid var(--line);border-radius:5px;overflow:hidden}
.open-file input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.open-file:focus-within{outline:2px solid var(--green)}
[role=status]{overflow-wrap:anywhere;font-size:13px}
.clear-preview{max-width:min(360px,90%);border:1px solid var(--line);border-radius:8px}
.clear-preview::backdrop{background:#0005}
.clear-preview p{margin:0 0 14px;line-height:1.6}
.clear-preview .confirm-clear{margin-left:8px;color:light-dark(#aa2525,#ff9696)}
[slot=workspace-tools] button span{opacity:1}
.unified-grid>[slot=workspace-tools]{gap:5px;min-width:0;flex-shrink:1;scrollbar-width:thin}
.unified-grid>[slot=workspace-tools] button{display:inline-flex;align-items:center;justify-content:center;height:30px;padding:0 8px;font:12px var(--cc-tool-font);color:var(--cc-tool-text);background:var(--cc-tool-surface);border-radius:6px}
.unified-grid>[slot=workspace-tools] button:hover{border-color:var(--cc-tool-muted)}
.unified-grid>[slot=workspace-tools] button[aria-expanded=true]{background:var(--cc-tool-header);color:var(--cc-tool-accent)}
.unified-grid>[slot=workspace-tools] svg{display:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.unified-grid>[slot=workspace-tools][aria-busy=true] button:not(.cancel){display:none}
.unified-grid>[slot=workspace-panel]{margin-block:4px 8px;max-height:30%;overflow:auto}
.unified-grid>[slot=workspace-status]{font-size:12px;opacity:1;white-space:nowrap}
@container (max-width: 560px){
  .unified-grid>[slot=workspace-tools]{gap:2px}
  .unified-grid>[slot=workspace-tools] button:not(.cancel){width:30px;padding:0}
  .unified-grid>[slot=workspace-tools] button span{display:none}
  .unified-grid>[slot=workspace-tools] svg{display:block}
}
@container (max-width: 410px){
  .unified-grid>[slot=workspace-tools] button:not(.cancel){width:24px}
}
@container (max-width: 320px){
  .unified-grid>[slot=workspace-tools] button:not(.cancel){width:22px}
}
</style>
