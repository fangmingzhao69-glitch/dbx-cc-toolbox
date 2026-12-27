import {host} from './host'

// Keep DBX's JSON messages bounded even for a Markdown session with many tabs.
export async function markdownInvoke(method:string,params:Record<string,unknown>={},options?:object){
  if(!host||!method.startsWith('markdown/'))throw Error('不支持的编辑器请求')
  if(method==='markdown/clipboard/readImage'){
    const result=await host.clipboard?.readImage?.()
    return result?.dataBase64?{ok:true,base64:result.dataBase64,mime:result.contentType}:{ok:false}
  }
  const bytes=new TextEncoder().encode(JSON.stringify(params))
  const name=method.slice(9)
  if(bytes.length<65536&&!['fs/read','fs/list','fs/readDir','fs/readImage'].includes(name)){
    return host.invoke(method,params,options)
  }
  if(bytes.length>40*1024*1024)throw Error('编辑器传输超过 40 MiB')
  const id=crypto.getRandomValues(new Uint32Array(1))[0]
  const call=(op:string,rest:object={})=>host!.invoke('markdown/stream',{id,op,...rest},options)
  await call('begin')
  try{
    for(let at=0;at<bytes.length;at+=65536){
      const part=bytes.subarray(at,at+65536)
      let raw=''
      for(let i=0;i<part.length;i+=8192)raw+=String.fromCharCode(...part.subarray(i,i+8192))
      if(await call('push',{offset:at,data:btoa(raw)})!==at+part.length)throw Error('传输块不完整')
    }
    const size=await call('commit',{method:name,offset:bytes.length})
    if(!Number.isSafeInteger(size)||size<=0||size>40*1024*1024)throw Error('响应长度异常')
    const data=new Uint8Array(size)
    for(let at=0;at<size;at+=65536){
      const raw=atob(await call('read',{offset:at}))
      if(raw.length!==Math.min(size-at,65536))throw Error('读取块不完整')
      for(let i=0;i<raw.length;i++)data[at+i]=raw.charCodeAt(i)
    }
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))
  }finally{await call('release').catch(()=>{})}
}
