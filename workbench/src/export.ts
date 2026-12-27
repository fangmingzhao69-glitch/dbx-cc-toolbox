import {host,rpc} from './host'
type Read=(offset:number)=>Promise<Uint8Array>
export async function download(name:string,type:string,size:number,read:Read,signal:AbortSignal,progress:(n:number)=>void){
  if(!host)throw Error('需要 DBX 文件保存接口')
  signal.throwIfAborted()
  const transfer=host.fileTransfer
  const small=size<=4*1024*1024&&host.saveFile
  if(!small&&!transfer)throw Error('宿主缺少分块文件保存接口')
  const handle=small?null:await transfer!.beginSave({name,contentType:type,size})
  if(!small&&!handle)return false
  try{
    const bytes=small?new Uint8Array(size):null
    const step=Math.max(1,Math.min(65536,handle?.chunkBytes||65536))
    for(let offset=0;offset<size;){
      signal.throwIfAborted()
      const chunk=await read(offset)
      if(!chunk.length||offset+chunk.length>size)throw Error('导出源文件长度已变化')
      if(bytes)bytes.set(chunk,offset)
      else for(let i=0;i<chunk.length;i+=step){
        signal.throwIfAborted()
        // DBX 0.6.23 transfers the argument itself. Send a standalone buffer
        // and capture its size before postMessage detaches it.
        const data=chunk.slice(i,i+step).buffer
        const length=data.byteLength
        const result=await transfer!.write(handle!.handleId,offset+i,data)
        if(result.written!==length)throw Error('未完整写入')
      }
      offset+=chunk.length
      progress(Math.floor(offset*100/size))
    }
    signal.throwIfAborted()
    if(bytes)return (await host.saveFile!({fileName:name,contentType:type},bytes))!=null
    await transfer!.finish(handle!.handleId)
    return true
  }catch(err){
    if(handle)await transfer!.cancel(handle.handleId).catch(()=>{})
    throw err
  }
}
export async function exportCsv(name:string,rev:number,query:string,count:number,signal:AbortSignal,progress:(n:number)=>void){
  const id=crypto.getRandomValues(new Uint32Array(1))[0]
  const cancel=()=>rpc('cancel',name,{id}).catch(()=>{})
  if(query)signal.addEventListener('abort',cancel)
  try{
    const info=query?await rpc('export',name,{rev,query,id}):await rpc('info',name)
    if(query?info.count!==count:info.rev!==rev)throw Error('导出版本已经变化，请重新打开')
    return await download(query?'匹配记录.csv':'全部记录.csv','text/csv',info.size,async offset=>{
      const raw=await rpc('read',name,{rev,offset,exportId:query?id:undefined})
      return Uint8Array.from(atob(raw),ch=>ch.charCodeAt(0))
    },signal,progress)
  }finally{signal.removeEventListener('abort',cancel);if(query)await cancel()}
}
