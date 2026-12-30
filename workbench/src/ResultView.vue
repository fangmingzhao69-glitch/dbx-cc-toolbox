<script setup lang="ts">
import {computed,ref,shallowRef,onMounted,onBeforeUnmount,watch} from 'vue'
import {parseDocument} from '../../ui/js/json-document.js'
import {host} from './host'

type Cell={kind:string,key?:string,start:number,end:number,value?:unknown,children:Cell[]}
type Snapshot={columns:string[],rows:unknown[][],truncated:boolean}
const data=shallowRef<Snapshot>({columns:[],rows:[],truncated:false})
const col=ref(0),row=ref(0),raw=ref(false),feedback=ref('')
const stack=shallowRef<{cell:Cell,label:string}[]>([])
const page=ref(0),columnPage=ref(0)
const box=ref<HTMLElement>()
const pageSize=100
function stringValue(value:unknown):string{
  if(typeof value==='string')return value
  try{return JSON.stringify(value)??''}catch{return ''}
}
function receive(ctx:unknown){
  const c=ctx as {result?:Snapshot,values?:{result?:Snapshot}}|undefined
  const r=c?.result??c?.values?.result
  const columns=Array.isArray(r?.columns)?r.columns.map((v:any,i)=>String(v?.name??v??('列 '+(i+1)))):[]
  const rows=Array.isArray(r?.rows)?r.rows.slice(0,500).filter(Array.isArray):[]
  data.value={columns,rows,truncated:!!r?.truncated||Number(r?.rows?.length)>500}
  col.value=row.value=0
  // DBX sends column names, not database types. Prefer the first real object or array.
  let score=0
  for(const [i,values] of rows.entries()){
    for(let j=0;j<Math.min(columns.length,values.length);j++){
      const v=values[j]
      if(v==null)continue
      const text=stringValue(v).trim()
      const structured=text.startsWith('[')||text.startsWith('{')
      const named=/jsonb?/i.test(columns[j])
      if(!structured&&!named)continue
      let s=named?2:1
      try{JSON.parse(text);s+=structured?4:1}catch{/* The original text is still available. */}
      if(s>score){col.value=j;row.value=i;score=s}
      if(score===6)break
    }
    if(score===6)break
  }
  reset()
}
const current=computed(()=>data.value.rows[row.value]?.[col.value])
const text=computed(()=>stringValue(current.value))
const doc=computed(()=>parseDocument(text.value))
const node=computed<Cell|undefined>(()=>stack.value.at(-1)?.cell??doc.value.root as Cell|undefined)
const children=computed(()=>node.value?.children??[])
const entries=computed(()=>children.value.slice(page.value*pageSize,(page.value+1)*pageSize))
const objects=computed(()=>node.value?.kind==='array'&&entries.value.length>0&&entries.value.every(n=>n.kind==='object'&&n.children.length&&new Set(n.children.map(c=>c.key)).size===n.children.length))
const keys=computed(()=>objects.value?[...new Set(entries.value.flatMap(n=>n.children.map(c=>c.key!)))]:[])
const fields=computed(()=>keys.value.slice(columnPage.value*30,(columnPage.value+1)*30))
const lines=computed(()=>entries.value.map((entry,i)=>{
  const map=objects.value?new Map(entry.children.map(child=>[child.key,child])):null
  return {index:page.value*pageSize+i+1,label:entry.key,cells:map?fields.value.map(k=>map.get(k)):[entry]}
}))
function reset(){raw.value=false;feedback.value='';stack.value=[];page.value=columnPage.value=0}
function move(offset:number){row.value=Math.max(0,Math.min(data.value.rows.length-1,row.value+offset));reset()}
function drill(cell:Cell,label:string){
  stack.value=[...stack.value,{cell,label}]
  page.value=columnPage.value=0
}
function back(length:number){stack.value=stack.value.slice(0,length);page.value=columnPage.value=0}
function next(offset:number){page.value+=offset;columnPage.value=0}
function scalar(cell:Cell){return cell.kind==='string'?String(cell.value):text.value.slice(cell.start,cell.end)}
async function copy(){
  try{if(!host?.copy)throw Error();await host.copy(text.value);feedback.value='已复制原文'}
  catch{feedback.value='复制失败，请切换到原文手动复制'}
}
watch([data,col,row,stack,page,columnPage,raw],()=>box.value?.scrollTo(0,0),{flush:'post'})
let off:(()=>void)|void
onMounted(()=>{
  receive(host?.context)
  off=host?.onContext?.(receive)
})
onBeforeUnmount(()=>off?.())
</script>

<template>
<div class="result-view">
  <div class="controls" v-if="data.columns.length&&data.rows.length">
    <select aria-label="结果列" v-model="col" @change="reset">
      <option v-for="(name,i) in data.columns" :key="i" :value="i">{{i+1}} · {{name}}</option>
    </select>
    <button :disabled="row===0" @click="move(-1)">上一行</button>
    <select aria-label="结果行" v-model="row" @change="reset">
      <option v-for="(_,i) in data.rows" :value="i" :key="i">第 {{i+1}} 行</option>
    </select>
    <button :disabled="row+1>=data.rows.length" @click="move(1)">下一行</button>
    <button :aria-pressed="raw" @click="raw=!raw">{{raw?'返回网格':'查看原文'}}</button>
    <button @click="copy" :disabled="current==null">复制原文</button>
    <small>{{feedback}}</small>
  </div>
  <div class="notice" v-if="data.truncated">DBX 仅传入前 {{data.rows.length}} 行。请在原查询中缩小范围后重新打开。</div>
  <div class="crumbs" v-if="!raw&&stack.length">
    <button @click="back(0)">根节点</button>
    <button v-for="(s,i) in stack" :key="i" :title="s.label" @click="back(i+1)">{{s.label}}</button>
  </div>
  <div class="viewport" ref="box">
    <p v-if="!data.columns.length||!data.rows.length">没有可显示的行。请从 DBX 查询结果工具栏打开 JSON 网格。</p>
    <p v-else-if="current==null">当前单元格为 SQL NULL 或缺失值。</p>
    <p v-else-if="!text.trim()">当前单元格为空文本。</p>
    <pre v-else-if="raw">{{text}}</pre>
    <template v-else-if="!doc.ok">
      <p>当前值无法解析为 JSON，{{doc.error?.message}}。可选择其他列或行。</p><pre>{{text}}</pre>
    </template>
    <template v-else-if="node">
      <p v-if="doc.duplicates?.length" class="notice">存在重复字段，已按原顺序保留。</p>
      <table v-if="lines.length">
        <thead><tr><th>#</th><th v-if="node.kind==='object'">键</th>
          <template v-if="objects"><th v-for="k in fields" :key="k">{{k}}</th></template><th v-else>值</th>
        </tr></thead>
        <tbody><tr v-for="line in lines" :key="line.index">
          <td>{{line.index}}</td><td v-if="node.kind==='object'">{{line.label}}</td>
          <td v-for="(cell,j) in line.cells" :key="j" :class="cell?.kind">
            <small v-if="!cell">缺失</small>
            <button v-else-if="cell.kind==='object'||cell.kind==='array'" @click="drill(cell,[line.index,cell.key].join(' '))">{{cell.kind==='array'?'数组':'对象'}} · {{cell.children.length}} 项 ›</button>
            <template v-else>{{scalar(cell)}}</template>
          </td>
        </tr></tbody>
      </table>
      <pre v-else>{{scalar(node)}}</pre>
    </template>
  </div>
  <div class="bottom">
    <small>只读 · {{data.rows.length}} 行</small>
    <template v-if="!raw&&children.length>pageSize">
      <button @click="next(-1)" :disabled="!page">上一页</button>{{page+1}} / {{Math.ceil(children.length/pageSize)}}<button @click="next(1)" :disabled="(page+1)*pageSize>=children.length">下一页</button>
    </template>
    <template v-if="!raw&&keys.length>30">
      <button @click="columnPage--" :disabled="!columnPage">前 30 列</button>{{columnPage*30+1}}–{{columnPage*30+fields.length}} / {{keys.length}}<button @click="columnPage++" :disabled="(columnPage+1)*30>=keys.length">后 30 列</button>
    </template>
  </div>
</div>
</template>
<style scoped>
.result-view{position:fixed;inset:0;display:flex;flex-direction:column;padding:12px;gap:8px;font-size:13px;background:Canvas;color:CanvasText}
.controls,.bottom,.crumbs{display:flex;gap:6px;align-items:center;flex:none;overflow:auto;white-space:nowrap}
.controls select{max-width:32%;min-width:84px;padding:5px;color:inherit;background:Canvas;border:1px solid var(--line);border-radius:5px;font:inherit}
.crumbs button{max-width:180px;overflow:hidden;text-overflow:ellipsis;flex:none}
.viewport{min-height:0;flex:1;overflow:auto;border:1px solid var(--line);border-radius:6px}
pre,p{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;margin:0}
.notice{background:light-dark(#fff3d9,#452e12);color:light-dark(#784617,#ffd797);padding:6px 10px}
td,th{padding:7px 10px;max-width:560px;overflow-wrap:anywhere}
th{background:light-dark(#e4f2ec,#20382f);position:sticky;top:0}
td:first-child,th:first-child{width:52px;min-width:36px;color:var(--green)}
.number,.boolean{color:light-dark(#164caa,#a0c1ff)}
.null{opacity:.72}
button:hover:not(:disabled),button[aria-pressed=true]{background:var(--line)}
</style>
