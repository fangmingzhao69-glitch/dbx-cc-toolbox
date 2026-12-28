import {host} from './host'
import {download} from './export'
type Params=Record<string,any>
const call=(method:string,params:Params={})=>{
  if(!host)throw Error('打印功能需要 DBX Windows 宿主')
  return host.invoke('invoice/'+method,params,{timeoutMs:120000})
}
const decode=(data:string)=>Uint8Array.from(atob(data),c=>c.charCodeAt(0))
async function output(workspaceId:string,result:Params,consume:(size:number,read:(offset:number)=>Promise<Uint8Array>)=>Promise<any>){
  const outputId=result.outputId
  if(!outputId)throw Error('未生成排版文件')
  try{
    return await consume(result.size,async offset=>decode(await call('output/read',{workspaceId,outputId,offset})))
  }finally{await call('output/close',{workspaceId,outputId}).catch(()=>{})}
}
async function image(workspaceId:string,result:Params):Promise<Blob>{
  if(result.png)return new Blob([decode(result.png)],{type:'image/png'})
  return output(workspaceId,result,async(size,read)=>{
    const data=new Uint8Array(size)
    for(let i=0;i<size;i+=65536){
      const part=await read(i)
      if(part.length!==Math.min(65536,size-i))throw Error('图像未传输完整')
      data.set(part,i)
    }
    return new Blob([data],{type:'image/png'})
  })
}
async function canvas(workspaceId:string,result:Params){
  const bitmap=await createImageBitmap(await image(workspaceId,result))
  try{
    const c=document.createElement('canvas')
    c.width=bitmap.width;c.height=bitmap.height
    c.getContext('2d')!.drawImage(bitmap,0,0)
    return c
  }finally{bitmap.close()}
}
async function withBatch<T>(fn:(id:string)=>Promise<T>){
  const {id}=await call('workspace/open',{kind:'ticket'})
  try{return await fn(id)}
  finally{await call('workspace/close',{workspaceId:id}).catch(()=>{})}
}
async function upload(workspaceId:string,source:Blob|HTMLCanvasElement){
  const blob=source instanceof Blob?source:await new Promise<Blob>((resolve,reject)=>source.toBlob(b=>b?resolve(b):reject(Error('图片编码失败')),'image/png'))
  const {id:fileId}=await call('files/open',{workspaceId,length:blob.size})
  for(let offset=0;offset<blob.size;offset+=393216){
    const bytes=new Uint8Array(await blob.slice(offset,offset+393216).arrayBuffer())
    let binary=''
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
    const r=await call('files/write',{workspaceId,fileId,offset,data:btoa(binary)})
    if(r.written!==bytes.length)throw Error('上传内容不完整')
  }
  const info=await call('files/finish',{workspaceId,fileId})
  return {fileId,...info}
}
async function save(workspaceId:string,p:Params,name:string){
  const result=await call('export',{...p,workspaceId})
  return output(workspaceId,result,(size,read)=>download(name,'application/pdf',size,read,new AbortController().signal,()=>{}))
}
export const printing={
  layout:(spec:Params)=>call('layout',spec),
  save,
  async preview(method:string,p:Params){
    const result=await call(method,{...p,chunked:true})
    if(!result.png){
      const blob=await image(p.workspaceId,result)
      result.png=await new Promise<string>((ok,fail)=>{
        const reader=new FileReader()
        reader.onload=()=>ok(String(reader.result).split(',')[1])
        reader.onerror=()=>fail(reader.error)
        reader.readAsDataURL(blob)
      })
    }
    return result
  },
  parse:(file:File)=>withBatch(async id=>{
    const {fileId,pdf,sizes}=await upload(id,file)
    const area=sizes.reduce((sum:number,[w,h]:number[])=>sum+w*h,0)
    const pages=[]
    for(let i=0;i<sizes.length;i++){
      const [w,h]=sizes[i]
      const scale=pdf?Math.min(300/72,Math.sqrt(96e6/area),Math.sqrt(12e6/(w*h))):Math.min(1,Math.sqrt(24e6/(w*h)))
      const edge=Math.min(8192,Math.max(1,Math.floor(Math.max(w,h)*scale)))
      const result=await call('raster',{workspaceId:id,fileId,page:i+1,edge,chunked:true})
      const bitmap=await canvas(id,result)
      pages.push({id:crypto.getRandomValues(new Uint32Array(4)).join('-'),name:file.name+(pdf?'#'+(i+1):''),size:file.size,
        bitmap,width:bitmap.width,height:bitmap.height,widthMM:w*25.4/(pdf?72:300),heightMM:h*25.4/(pdf?72:300),
        mime:pdf?'pdf':file.type==='image/png'?'png':'jpg',rotation:0})
    }
    return pages
  }),
  warp:(src:HTMLCanvasElement,corners:{x:number,y:number}[])=>withBatch(async id=>{
    const {fileId}=await upload(id,src)
    const result=await call('warp',{workspaceId:id,fileId,page:1,edge:Math.max(src.width,src.height),corners,chunked:true})
    return canvas(id,result)
  }),
  exportPdf:(spec:Params,sources:HTMLCanvasElement[],watermark:HTMLCanvasElement|undefined,fileName:string)=>withBatch(async id=>{
    const items=[]
    for(const [index,src] of sources.entries()){
      const {fileId}=await upload(id,src)
      items.push({...spec.items[index],fileId})
    }
    const mark=watermark?{fileId:(await upload(id,watermark)).fileId}:undefined
    return save(id,{...spec,items,watermark:mark},fileName)
  })
}
