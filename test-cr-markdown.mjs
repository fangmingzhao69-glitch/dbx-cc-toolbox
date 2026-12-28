import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import fs from 'node:fs/promises'
import {startSidecar} from './scripts/json-test-support.mjs'
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const testDirectory=await fs.mkdtemp(join(tmpdir(),'cc-md-regression-'))
const dir=join(testDirectory,'markdown-editor')
const folder=join(testDirectory,'已选目录')
const outside=join(testDirectory,'outside')
const pdf=join(testDirectory,'test.pdf')
await Promise.all([dir,folder,outside].map(p=>fs.mkdir(p)))
await fs.writeFile(join(dir,'chosen-paths.json'),JSON.stringify({[folder]:'folder'}))
let proc=await startSidecar({testDirectory})
const rpc=(method,params={})=>proc.invoke('markdown/'+method,params)
let requestId=0
async function stream(method,params){
 const id=++requestId
 const bytes=Buffer.from(JSON.stringify(params))
 await rpc('stream',{id,op:'begin'})
 try{
   for(let offset=0;offset<bytes.length;offset+=65536){
     const block=bytes.subarray(offset,offset+65536)
     assert.equal(await rpc('stream',{id,op:'push',offset,data:block.toString('base64')}),offset+block.length)
   }
   const size=await rpc('stream',{id,op:'commit',offset:bytes.length,method})
   const parts=[]
   for(let offset=0;offset<size;offset+=65536)parts.push(Buffer.from(await rpc('stream',{id,op:'read',offset}),'base64'))
   const b=Buffer.concat(parts)
   assert.equal(b.length,size)
   return JSON.parse(b)
 }finally{await rpc('stream',{id,op:'release'})}
}
try{
 const path=join(folder,'笔记.md')
 const content='# 标题\r\n\r\n| A | B |\r\n|---|---|\r\n| 1 | 2 |\r\n'
 await rpc('fs/write',{path,content})
 assert.equal((await rpc('fs/read',{path})).content,content)
 await fs.appendFile(path,'changed')
 await assert.rejects(rpc('fs/write',{path,content}),/外部修改/)
 assert.equal(await fs.readFile(path,'utf8'),content+'changed')
 await rpc('fs/read',{path})
 await rpc('fs/write',{path,content})
 await rpc('fs/mkdir',{path:join(folder,'子目录')})
 const targetPath=join(folder,'子目录','副本.md')
 await rpc('fs/copy',{sourcePath:path,targetPath})
 const newPath=join(folder,'子目录','改名.md')
 await rpc('fs/rename',{path:targetPath,newPath})
 assert.equal((await rpc('fs/list',{dir:folder})).entries.length,2)
 assert.equal((await rpc('fs/readDir',{path:folder})).files[0].isDirectory,true)
 assert.equal((await rpc('fs/stat',{path:newPath})).exists,true)
 await assert.rejects(rpc('fs/delete',{path:join(folder,'子目录')}))
 await rpc('fs/delete',{path:newPath})
 await rpc('fs/delete',{path:join(folder,'子目录')})
 await assert.rejects(rpc('fs/delete',{path:folder}))
 await assert.rejects(rpc('fs/read',{path:join(dir,'chosen-paths.json')}))
 await assert.rejects(rpc('fs/write',{path:join(folder,'test.exe'),content}))
 await assert.rejects(rpc('fs/write',{path:folder+'/../outside/test.md',content}))
 await fs.symlink(outside,join(folder,'junction'),'junction')
 await assert.rejects(rpc('fs/write',{path:join(folder,'junction','test.md'),content}))
 const image=join(folder,'icon.svg')
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="4" height="2"/>'
 await rpc('fs/writeBytes',{path:image,base64:Buffer.from(svg).toString('base64')})
 assert.equal((await rpc('fs/readImage',{path:image})).svgText,svg)
 await fs.writeFile(image,Buffer.alloc((2<<20)+1))
 await assert.rejects(rpc('fs/readImage',{path:image}),/超过/)
 const large='中'.repeat(5592405)+'!'
 assert.equal(Buffer.byteLength(large),16<<20)
 await stream('fs/write',{path,content:large})
 assert.equal((await stream('fs/read',{path})).content,large)
 await assert.rejects(stream('fs/write',{path,content:large+'!'}),/16 MiB/)
 assert.equal((await fs.stat(path)).size,16<<20)
 await rpc('revoke')
 await assert.rejects(rpc('fs/read',{path}),/请先/)
 await proc.close()
 proc=await startSidecar({testDirectory})
 await assert.rejects(rpc('fs/read',{path}),/请先/)
 assert.equal((await rpc('app/dataDir')).dir,join(testDirectory,'cr/v1/markdown-editor'))
 console.log('PASS Markdown selected folder, boundaries, images, change conflict, rename/copy/delete, links, revocation and restart')
}finally{
 await proc.close()
 await fs.rm(testDirectory,{recursive:true,force:true})
}
