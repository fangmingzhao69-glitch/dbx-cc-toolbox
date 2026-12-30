import {host} from './host'
import {download} from './export'
import {markdownInvoke} from './markdown-host'
import {printing} from './printing'

export const dataTools={
  xml:'XML 数据解析',dbfstudio:'DBF 文件工作台',
  jsondiff:'JSON 内容比对',csvcompare:'CSV 内容比对',escape:'Escape 编解码',
  dataconvert:'数据格式转换',home:'首页数据概览',import:'临时数据建表',
  quicksheet:'快速建数据表',validation:'数据验证排查',drawboard:'自由画板',
  diagrams:'流程图与架构图',markdown:'Markdown 编辑器',invoice:'发票打印操作',printtools:'票据与证件排版',settings:'系统参数配置'
} as const
export type ToolId=keyof typeof dataTools
type Instance={receive?:(payload:any)=>void;hide?:()=>void;show?:()=>void;dispose?:()=>Promise<void>|void}
type Entry={panel:HTMLDivElement,instance:Promise<Instance>}
const root=new URL(/* @vite-ignore */'../',import.meta.url)
const asset=(path:string)=>new URL(path,root).href
const load=(path:string)=>import(/* @vite-ignore */asset(path))
let spreadsheet:Promise<void>|undefined
function loadSpreadsheet(){
  if(!spreadsheet)spreadsheet=new Promise<void>((ok,fail)=>{
    const script=document.createElement('script')
    script.src=asset('assets/xlsx.full.min.js')
    script.onload=()=>ok()
    script.onerror=()=>{spreadsheet=undefined;fail(Error('无法加载 Excel 读取组件'))}
    document.head.append(script)
  })
  return spreadsheet
}
export function createDataTools(container:HTMLElement,notify:(s:string)=>void,navigate:(id:string)=>void){
  const surface=container.attachShadow({mode:'open'})
  const entries=new Map<ToolId,Entry>()
  let active:ToolId|undefined
  let sequence=0
  let palette:MutationObserver|undefined
  const shared=Promise.all([load('tools/styles.js'),load('shared/bridge.js'),load('js/host-adapter.js')]).then(async ([styles,api,adapter])=>{
    const style=document.createElement('style')
    style.textContent=styles.default+'\n:host{color:var(--text);background:var(--bg);min-height:0;min-width:0;overflow:hidden}.tool-pane[hidden]{display:none!important}.tool-pane{height:100%;overflow:auto}.dbf-studio-host,.cc-json-workbench-surface{height:100%;width:100%;min-height:0;flex:1}.cc-dataconvert-frame{height:100%}'
    surface.append(style)
    function syncPalette(){
      container.dataset.theme=document.documentElement.dataset.theme||'light'
      const css=getComputedStyle(container)
      for(const name of css){
        if(name.startsWith('--cc-tool-'))document.documentElement.style.setProperty(name,css.getPropertyValue(name))
      }
    }
    syncPalette()
    palette=new MutationObserver(syncPalette)
    palette.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
    const settings=await adapter.createHostAdapter(notify)
    const wrapped={
      get:settings.get,
      set(k:string,v:string){
        settings.set(k,v)
        if(k==='cc-toolbox-theme'){
          syncPalette()
          const dbf=surface.querySelector('.dbf-studio-host')?.shadowRoot?.querySelector<HTMLElement>('.stage')
          if(dbf)dbf.dataset.dbxTheme=v
        }
      },
      async clear(){
        wrapped.set('cc-toolbox-theme','light')
        wrapped.set('cc-toolbox-zoom','1')
        wrapped.set('cc-toolbox-batch','100')
        document.documentElement.dataset.theme='light'
        document.body.style.zoom='1'
        await settings.flush()
      }
    }
    return {toast:notify,bridge:host,settings:wrapped,host:api.createToolHost(host),printing,
      showTool:(id:string)=>navigate(id==='csvviewer'?'csv':id),flush:settings.flush,
      async saveFile(name:string,type:string,data:Blob|Uint8Array|string){
        const blob=data instanceof Blob?data:new Blob([typeof data==='string'?data:data.slice()])
        return download(name,type,blob.size,async offset=>new Uint8Array(await blob.slice(offset,offset+65536).arrayBuffer()),new AbortController().signal,()=>{})
      }}
  })
  function mount(id:ToolId){
    const panel=document.createElement('div')
    panel.id='tool-'+id
    panel.className='tool-pane active'
    panel.hidden=true
    surface.append(panel)
    const instance=Promise.all([shared,load('tools/'+id+'/index.js'),id==='import'?loadSpreadsheet():id==='invoice'?load('shared/storage.js'):id==='printtools'?load('tools/printtools/print-style.js'):null]).then(([ctx,module,addon])=>{
      if(id==='printtools'&&!surface.querySelector('#print-style')){
        const style=document.createElement('style')
        style.id='print-style'
        style.textContent=addon.default
        surface.prepend(style)
      }
      const options=id==='markdown'?{...ctx,bridge:{...host,invoke:markdownInvoke}}:
        id==='invoice'?{...ctx,preferences:addon.createPreferences(host)}:ctx
      const result=module.default(options,panel)
      if(id==='settings'){
        const revoke=document.createElement('button')
        revoke.textContent='撤销 Markdown 文件授权'
        revoke.id='revoke-markdown'
        revoke.onclick=async()=>{
          if(!revoke.dataset.confirm){revoke.dataset.confirm='1';revoke.textContent='确认撤销授权（请先保存工作）';return}
          try{
            await markdownInvoke('markdown/revoke')
            notify('已撤销授权，外部文档需重新选择后才能读写')
          }catch(e){notify(String(e))}
          delete revoke.dataset.confirm
          revoke.textContent='撤销 Markdown 文件授权'
        }
        panel.querySelector('.settings-list')?.append(revoke)
        const clear=panel.querySelector<HTMLButtonElement>('#set-clear')
        if(clear){
          const reset=document.createElement('button')
          reset.textContent='恢复界面和批量设置（保留草稿）'
          reset.id='set-clear';clear.replaceWith(reset)
          reset.onclick=async()=>{
            if(!reset.dataset.confirm){
              reset.dataset.confirm='1'
              reset.textContent='再点一次确认恢复'
              return
            }
            await ctx.settings.clear()
            const batch=panel.querySelector<HTMLInputElement>('#set-batch')
            if(batch)batch.value='100'
            delete reset.dataset.confirm
            reset.textContent='恢复界面和批量设置（保留草稿）'
            notify('已恢复设置，保留全部草稿')
          }
        }
      }
      return (result||{}) as Instance
    }).catch(error=>{entries.delete(id);panel.remove();throw error})
    const entry={panel,instance}
    entries.set(id,entry)
    return entry
  }
  function hide(){
    sequence++
    if(!active)return
    const old=entries.get(active)
    active=undefined
    if(old){
      old.panel.hidden=true
      old.instance.then(i=>{if(old.panel.hidden)i.hide?.()}).catch(()=>{})
    }
  }
  async function open(id:ToolId,payload?:unknown){
    if(closing)return
    if(!Object.hasOwn(dataTools,id))throw Error('工具不存在')
    hide()
    const token=sequence
    active=id
    container.dataset.theme=document.documentElement.dataset.theme||'light'
    const entry=entries.get(id)??mount(id)
    entry.panel.hidden=false
    const instance=await entry.instance
    if(token!==sequence)return
    instance.show?.()
    if(payload!==undefined)instance.receive?.(payload)
  }
  let closing:Promise<void>|undefined
  function dispose(){
    if(closing)return closing
    sequence++
    active=undefined
    const mounted=[...entries.values()]
    entries.clear()
    closing=(async()=>{
      await Promise.allSettled(mounted.map(async e=>{
        e.panel.hidden=true
        try{await (await e.instance).dispose?.()}finally{e.panel.remove()}
      }))
      palette?.disconnect()
      await (await shared).flush()
      surface.replaceChildren()
    })()
    return closing
  }
  return {open,hide,dispose}
}
