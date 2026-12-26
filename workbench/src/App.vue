<script setup lang="ts">
import {ref,reactive,onMounted,shallowRef} from 'vue'
import {host,rpc,restore,upload,type Name} from './host'
import {parseDocument,serializeNode} from '../../ui/js/json-document.js'

const tools={json:'JSON 解析',csv:'CSV 预览',split:'拆分编辑器'}
type Tool=keyof typeof tools
const active=ref<Tool>('json')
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
type Page={rows:Row[],total:number,offset:number,grid?:{headers:string[],body:([string,number,number]|null)[][]}}
const showGrid=ref(true)
const pages=reactive<Record<'json'|'csv',Page>>({json:{rows:[],total:0,offset:0},csv:{rows:[],total:0,offset:0}})
const path=ref([{node:0,key:'根节点',offset:0}])
let controller:AbortController|undefined
function current(){return active.value==='split'?'left':active.value}
async function run(fn:()=>Promise<void>){
  if(busy.value)return
  busy.value=true
  controller=new AbortController()
  progress.value=0
  try{await fn()}catch(e){status.value=controller.signal.aborted?'已取消':String(e)}
  finally{controller=undefined;busy.value=false}
}
async function open(tool:Tool){
  await run(async()=>{
    active.value=tool
    const names:Name[]=tool==='split'?['left','right']:[tool]
    for(const name of names){
      if(ready.has(name))continue
      if(name==='csv') rev.csv=(await rpc('info',name)).rev
      else {
        const draft=await restore(name)
        docs[name]=draft.text
        rev[name]=draft.rev
      }
      ready.add(name)
    }
    status.value=dirty.size?'有未保存的修改':rev[current()]?'已恢复草稿，可重新解析':'就绪'
    if(tool==='csv')status.value='选择 UTF-8 文件 · 预览前 50 列，长字段显示摘要'
    await host?.storage?.set('cr-tool',tool)
  })
}
onMounted(async()=>{
  let tool:Tool='json'
  try{
    await host?.ready
    const old=await host?.storage?.get('cr-tool')
    if(old==='split'||old==='csv')tool=old
    for(const k of ['split','json'] as const){
      const n=Number(await host?.storage?.get('cr-ratio-'+k))
      if(n>=20&&n<=80)ratio[k]=n
    }
  }catch{ /* 偏好不可用时仍可打开文档 */ }
  busy.value=false
  await open(tool)
})
function change(name:Name){
  dirty.add(name)
  if(name==='json'){pages.json={rows:[],total:0,offset:0};path.value.length=1;path.value[0].offset=0}
  status.value='尚未保存'
}
async function load(name:'json'|'csv',offset:number,trail=path.value){
  const selection=name==='csv'?hits.value:undefined
  const indices=selection?Array.from(selection.subarray(offset,offset+100)):undefined
  const result=await rpc('page',name,{rev:rev[name],node:trail.at(-1)!.node,offset,indices})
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
    hits.value=next
    await load('csv',0)
    status.value=next?'匹配 '+count+' 行':'显示全部记录'
  })
}
function go(level:number,row?:Row){
  const trail=path.value.slice(0,level+1)
  if(row)trail.push({node:Number(row[2]),key:String(row[0]),offset:0})
  return run(()=>load('json',trail.at(-1)!.offset,trail))
}
async function save(name:Name,file?:File){
  if(!ready.has(name))throw Error('未加载，请重新打开工具')
  status.value='提交中'
  const result=await upload(name,file??new Blob([docs[name]]),rev[name],controller!.signal,n=>progress.value=n)
  rev[name]=result.rev
  if(name==='csv'){hits.value=undefined;query.value=''}
  dirty.delete(name)
  if(name==='json'){path.value=[{node:0,key:'根节点',offset:0}];await load(name,0)}
  if(name==='csv')await load(name,0)
  status.value=name==='csv'?'索引完成 · 仅显示前 50 列和字段摘要':dirty.size?'仍有未保存的修改':'草稿已保存'
}
function submit(){
  return run(async()=>{
    if(active.value==='split'){for(const k of ['left','right'] as const)if(dirty.has(k))await save(k)}
    else await save('json')
  })
}
function paste(){
  setTimeout(()=>{
    if(busy.value||active.value!=='json')return
    try{
      if(docs.json.length<=256*1024){
        const parsed=parseDocument(docs.json)
        if(!parsed.ok)throw Error(parsed.error?.message??'格式错误')
        docs.json=serializeNode(parsed.root,true)
      }
    }catch(e){status.value=String(e);return}
    void submit()
  },0)
}
function pick(e:Event){
  const input=e.target as HTMLInputElement
  const file=input.files?.[0]
  input.value=''
  if(file)void run(()=>save('csv',file))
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
    void host?.storage?.set('cr-ratio-'+tool,String(ratio[tool])).catch(()=>{status.value='布局保存失败'})
  }
}
</script>

<template>
<main>
  <header><strong>CC 工具箱</strong><small>C-R 预览</small>
    <button v-for="(title,key) in tools" :key="key" :disabled="busy" :class="{chosen:key===active}" @click="open(key)">{{title}}</button>
  </header>
  <section>
    <input v-if="active==='csv'" type="file" accept=".csv,text/csv" :disabled="busy" @change="pick">
    <button v-else class="primary" :disabled="busy||!ready.has(current())" @click="submit">{{active==='json'?'解析并保存草稿':'保存两侧草稿'}}</button>
    <template v-if="active==='csv'">
      <input type="search" placeholder="搜索全部列" v-model="query" :disabled="busy||!pages.csv.total&&!hits" @keydown.enter="search">
      <button :disabled="busy||!pages.csv.total&&!hits" @click="search">{{query?'搜索':'显示全部'}}</button>
    </template>
    <label v-if="active==='split'"><input type="checkbox" v-model="scrollSync">同步滚动</label>
    <button v-if="busy" @click="controller?.abort()">取消 {{progress}}%</button>
    <span role="status">{{status}}</span>
  </section>
  <article :style="{gridTemplateColumns:active==='csv'?'1fr':ratio[active]+'% 8px minmax(0,1fr)'}">
    <textarea v-if="active==='json'" aria-label="JSON 源码" v-model="docs.json" :readonly="busy" @paste="paste" @input="change('json')" placeholder="粘贴 JSON，查看嵌套数据" spellcheck="false"/>
    <textarea v-if="active==='split'" aria-label="左侧正文" v-model="docs.left" :readonly="busy" @input="change('left')" @scroll="sync" placeholder="左侧正文"/>
    <div v-if="active!=='csv'" class="divider" @pointerdown="drag"></div>
    <textarea v-if="active==='split'" aria-label="右侧正文" v-model="docs.right" :readonly="busy" @input="change('right')" @scroll="sync" placeholder="右侧正文"/>
    <aside v-else>
      <nav v-if="active==='json'">
        <button v-for="(item,i) in path" :key="i" :disabled="busy||!pages.json.rows.length" @click="go(i)">{{item.key}}</button>
        <button v-if="pages.json.grid" @click="showGrid=!showGrid">{{showGrid?'列表':'表格'}}</button>
      </nav>
      <div class="scroll"><table>
        <template v-if="active==='json'&&pages.json.grid&&showGrid">
          <thead><tr><th>下标</th><th v-for="key in pages.json.grid.headers" :key="key">{{key}}</th></tr></thead>
          <tbody><tr v-for="(line,i) in pages.json.grid.body" :key="i">
            <th><button :disabled="busy" @click="go(path.length-1,pages.json.rows[i])">{{pages.json.offset+i}}</button></th>
            <td v-for="(cell,j) in line" :key="j">
              <small v-if="!cell">缺失</small>
              <button v-else-if="cell[2]" :disabled="busy" @click="go(path.length-1,['['+(pages.json.offset+i)+'] '+pages.json.grid!.headers[j],'',cell[1]])">{{cell[0]}} ›</button>
              <template v-else>{{cell[0]}}</template>
            </td>
          </tr></tbody>
        </template>
        <tbody v-else-if="active==='json'"><tr v-for="row in pages.json.rows" :key="row[2]"><th>{{row[0]}}</th>
          <td><button v-if="row[3]" :disabled="busy" @click="go(path.length-1,row)">{{row[1]}} ›</button><template v-else>{{row[1]}}</template></td>
        </tr></tbody>
        <tbody v-else><tr v-for="(row,i) in pages.csv.rows" :key="i"><th>{{(hits?.[pages.csv.offset+i]??(pages.csv.offset+i))+1}}</th><td v-for="(val,j) in row" :key="j">{{val}}</td></tr></tbody>
      </table></div>
      <footer v-for="name in ([active] as const)" :key="name">
        <button :disabled="busy||pages[name].offset===0" @click="run(()=>load(name,pages[name].offset-100))">上一页</button>
        {{pages[name].offset+(pages[name].total?1:0)}} / {{pages[name].total}}
        <button :disabled="busy||pages[name].offset+100>=pages[name].total" @click="run(()=>load(name,pages[name].offset+100))">下一页</button>
      </footer>
    </aside>
  </article>
</main>
</template>
<style>
:root{color-scheme:light dark;font:14px system-ui;--line:light-dark(#d6e3de,#394642);--green:light-dark(#206b58,#83ceb7)}
*{box-sizing:border-box}body{margin:0}main{padding:12px;display:flex;flex-direction:column;height:100vh;gap:10px}
header,section,nav,footer{display:flex;align-items:center;gap:8px;overflow:auto;flex-shrink:0}
header{border-bottom:1px solid var(--line);padding-bottom:10px}small,span{opacity:.74}
button{font:inherit;color:var(--green);background:transparent;border:1px solid var(--line);padding:6px 10px;border-radius:5px;cursor:pointer;white-space:nowrap}
.chosen,.primary{color:white;background:#246c58}button:disabled{opacity:.52;cursor:default}
article{display:grid;flex:1;min-height:0;grid-template-rows:100%}
textarea,aside{border:1px solid var(--line);border-radius:6px;padding:10px;min-width:0;resize:none}
textarea{font:14px/1.6 Consolas,monospace}
.divider{cursor:col-resize;touch-action:none}.divider:hover{background:var(--line)}
aside{display:flex;flex-direction:column;gap:8px}.scroll{overflow:auto;flex:1}table{border-collapse:collapse;width:100%}
td,th{text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;min-width:75px;border-bottom:1px solid var(--line);padding:6px}
th{color:var(--green);font-weight:500}tr:hover{background:color-mix(in srgb,var(--green) 7%,transparent)}
thead th{position:sticky;top:0;background:Canvas;z-index:1}
</style>
