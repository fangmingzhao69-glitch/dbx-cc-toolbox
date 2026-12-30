type Host = {
  ready: Promise<void>
  invoke(method:string, params:unknown,options?:object):Promise<any>
  clipboard?:{readImage?:()=>Promise<{dataBase64:string,contentType:string}>}
  workbench?:{onClose(callback:()=>Promise<void>):void}
  contributionId?:string
  copy?:(text:string)=>Promise<void>
  context?:unknown
  onContext?:(callback:(ctx:unknown)=>void)=>(()=>void)|void
  saveFile?:(meta:{fileName:string,contentType:string},data:Uint8Array)=>Promise<unknown>
  fileTransfer?:{
    beginSave(meta:{name:string,contentType:string,size:number}):Promise<{handleId:string,chunkBytes:number}|null>
    write(id:string,offset:number,bytes:ArrayBuffer):Promise<{written:number}>
    finish(id:string):Promise<unknown>
    cancel(id:string):Promise<void>
  }
  storage?:{delete(k:string):Promise<void>;get(k:string):Promise<unknown>,set(k:string,v:string):Promise<void>}
}
export const host = (window as Window & {dbxPlugin?:Host}).dbxPlugin
export type Name = 'json'|'csv'|'left'|'right'
export function contextText(payload:unknown):string|undefined {
  if(Array.isArray(payload))return JSON.stringify(payload)
  if(!payload||typeof payload!=='object')return
  const record=payload as Record<string,unknown>
  for(const k of ['json','data','rows','result','text','payload']){
    const value=record[k]
    if(value===undefined)continue
    if(typeof value!=='string')return JSON.stringify(value)
    // Validation only. Preserve the original numeric lexemes and duplicate keys.
    try{JSON.parse(value);return value}catch{continue}
  }
  if(record.values&&record.values!==record)return contextText(record.values)
}
export async function rpc(method:string,name:string,args:object={}) {
  if(!host) throw Error('请在 DBX 预览工作台中打开')
  await host.ready
  return host.invoke('cr/'+method,{name,...args})
}
const chunkSize=65536
export async function restore(name:string,info?:{rev:number,size:number}){
  const {rev,size}=info??await rpc('info',name)
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
  const parts:string[]=[]
  for(let offset=0;offset<size;offset+=chunkSize){
    const bytes=Uint8Array.from(atob(await rpc('read',name,{rev,offset})),c=>c.charCodeAt(0))
    if(bytes.length!==Math.min(size-offset,chunkSize)) throw Error('恢复失败，草稿长度不符')
    parts.push(decoder.decode(bytes,{stream:true}))
  }
  parts.push(decoder.decode())
  return {rev,text:parts.join('')}
}
export async function upload(name:string,source:Blob,rev:number,signal:AbortSignal,progress:(n:number)=>void,options:object={},preview?:(data:any)=>void){
  const id=crypto.getRandomValues(new Uint32Array(1))[0]
  const cancel=()=>rpc('cancel',name,{id}).catch(()=>{})
  await rpc('begin',name,{id,rev,size:source.size})
  signal.addEventListener('abort',cancel)
  try{
    let offset=0
    while(offset<source.size){
      signal.throwIfAborted()
      const bytes=new Uint8Array(await source.slice(offset,offset+chunkSize).arrayBuffer())
      let raw=''
      for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192))
      const next=await rpc('chunk',name,{id,offset,data:btoa(raw)})
      if(next!==offset+bytes.length) throw Error('数据块确认失败')
      offset=next
      if(preview&&offset===chunkSize&&source.size>offset)preview(await rpc('preview',name,{id}))
      progress(Math.floor(100*offset/source.size))
    }
    signal.throwIfAborted()
    return await rpc('commit',name,{id,rev,...options})
  } catch(e){await cancel();throw e}
  finally{signal.removeEventListener('abort',cancel)}
}
