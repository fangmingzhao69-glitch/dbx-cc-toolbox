type Host = {
  ready: Promise<void>
  invoke(method:string, params:unknown):Promise<any>
  storage?:{get(k:string):Promise<unknown>,set(k:string,v:string):Promise<void>}
}
export const host = (window as Window & {dbxPlugin?:Host}).dbxPlugin
export type Name = 'json'|'csv'|'left'|'right'
export async function rpc(method:string,name:Name,args:object={}) {
  if(!host) throw Error('请在 DBX 预览工作台中打开')
  await host.ready
  return host.invoke('cr/'+method,{name,...args})
}
const chunkSize=65536
export async function restore(name:Name){
  const {rev,size}=await rpc('info',name)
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
export async function upload(name:Name,source:Blob,rev:number,signal:AbortSignal,progress:(n:number)=>void){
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
      progress(Math.floor(100*offset/source.size))
    }
    signal.throwIfAborted()
    return await rpc('commit',name,{id,rev})
  } catch(e){await cancel();throw e}
  finally{signal.removeEventListener('abort',cancel)}
}
