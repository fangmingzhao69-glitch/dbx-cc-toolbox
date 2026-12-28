import {startSidecar} from './scripts/json-test-support.mjs'
import {samplePrintPdf} from './scripts/print-test-fixtures.mjs'
import {resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const {PDFDocument,PDFName}=createRequire(new URL('./vendor/print-tools/package.json',import.meta.url))('pdf-lib')
const {transformSync}=createRequire(new URL('./workbench/package.json',import.meta.url))('esbuild')
const units=fs.readFileSync('vendor/print-tools/src/units.ts','utf8')
const original=fs.readFileSync('vendor/print-tools/src/utils/canvas-helpers.ts','utf8')
const reference=resolve('dist/c4-layout-reference.mjs')
fs.writeFileSync(reference,transformSync(units+'\n'+original.slice(original.indexOf('function usableArea(')),{loader:'ts',format:'esm'}).code)
const old=await import(pathToFileURL(reference))
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
process.env.CC_CR_NO_SPOOL='1'
const client=await startSidecar()
let workspaceId
const rpc=(m,p={})=>client.invoke('invoice/'+m,{workspaceId,...p})
async function upload(bytes){
 const {id:fileId}=await rpc('files/open',{length:bytes.length})
 for(let offset=0;offset<bytes.length;offset+=65536){
  const part=bytes.subarray(offset,offset+65536)
  assert.equal((await rpc('files/write',{fileId,offset,data:part.toString('base64')})).written,part.length)
 }
 return {fileId,...await rpc('files/finish',{fileId})}
}
async function output(info){
 const chunks=[]
 for(let offset=0;offset<info.size;offset+=65536)chunks.push(Buffer.from(await rpc('output/read',{outputId:info.outputId,offset}),'base64'))
 await rpc('output/close',{outputId:info.outputId})
 const data=Buffer.concat(chunks)
 assert.equal(data.length,info.size)
 return data
}
async function status(id){
 for(let i=0;i<250;i++){
  const s=await rpc('job/status',{jobId:id})
  if(s.terminal)return s
  await wait(30)
 }
 throw Error('simulation timed out')
}
try{
 const init=await client.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
 assert.ok(init.capabilities.includes('invoice/job/cancel'))
 assert.ok(Array.isArray((await rpc('printers')).printers))
 const ws=await rpc('workspace/open')
 workspaceId=ws.id
 assert.equal(ws.fileBytes,32*1024*1024)
 await assert.rejects(rpc('files/open',{length:ws.fileBytes+1}))
 const doc=await upload(samplePrintPdf(5))
 assert.equal(doc.pages,5)
 const files=[{fileId:doc.fileId,first:1,last:5,rotation:90}]
 for(const layout of [1,2,4]){
  for(const copies of [1,2,3]){
   const settings={layout,copies,quality:'draft',orientation:'landscape',cutLines:true}
   const count=Math.ceil(5/layout)
   const preview=await rpc('preview',{files,settings,sheet:count})
   assert.deepEqual([preview.widthMm,preview.heightMm,preview.sheets],[297,210,count])
   const raw=await output(await rpc('export',{files,settings}))
   const pdf=await PDFDocument.load(raw)
   assert.equal(pdf.getPageCount(),count*copies)
   const sequence=pdf.getPages().map(page=>page.node.get(PDFName.of('Contents')).toString())
   assert.equal(new Set(sequence.slice(0,count)).size,count)
   for(let n=1;n<copies;n++)assert.deepEqual(sequence.slice(count*n,count*(n+1)),sequence.slice(0,count))
   for(const page of pdf.getPages()){
     assert.ok(Math.abs(page.getWidth()*25.4/72-297)<.001)
     assert.ok(Math.abs(page.getHeight()*25.4/72-210)<.001)
   }
  }
 }
 const small=[{...files[0],last:1}]
 const custom={layout:1,paperWidthMm:240,paperHeightMm:140,orientation:'landscape',quality:'high'}
 const proof=await PDFDocument.load(await output(await rpc('export',{files:small,settings:custom})))
 assert.ok(Math.abs(proof.getPage(0).getWidth()*25.4/72-240)<.001)
 assert.ok(Math.abs(proof.getPage(0).getHeight()*25.4/72-140)<.001)
 for(const settings of [{layout:3},{copies:1.5},{copies:0},{copies:100},{offsetXmm:101},{marginTopMm:298}])await assert.rejects(rpc('preview',{files:small,settings,sheet:1}))
 for(const [printer,state,msg] of [['TEST_PAPER','failed',/缺纸/],['TEST_OFFLINE','failed',/离线/],['TEST_ERROR','failed',/报错/],['TEST_CANCEL','cancelled',/取消/],['TEST_UNKNOWN','unknown',/未知/],['TEST_READY','completed',/完成/]]){
   const req={files:small,requestId:printer,confirmed:true,settings:{printer,copies:3,quality:'draft'}}
   const job=await rpc('print',req)
   const duplicate=await rpc('print',req)
   assert.equal(job.id,duplicate.id)
   if(printer==='TEST_CANCEL')await rpc('job/cancel',{jobId:job.id})
   const end=await status(job.id)
   assert.equal(end.state,state)
   assert.match(end.message,msg)
   assert.equal(end.total,3)
   assert.equal(end.rendered,['completed','unknown'].includes(state)?3:0)
 }
 await rpc('workspace/close')
 console.log('PASS invoice 1/2/4-up, 1/2/3 collated copies, dimensions, validation, cancel, offline, paper, idempotent jobs and unknown status')
 const ticket=await rpc('workspace/open',{kind:'ticket'})
 workspaceId=ticket.id
 assert.equal(ticket.fileBytes,256*1024*1024)
 await assert.rejects(rpc('files/open',{length:ticket.fileBytes+1}))
 const long=await upload(samplePrintPdf(120))
 assert.equal(long.pages,120)
 await assert.rejects(upload(samplePrintPdf(121)),/120/)
 const image=await rpc('raster',{fileId:long.fileId,page:120,edge:320})
 assert.equal(image.width,320)
 // Use a tiny PNG with trailing padding so the boundary check does not depend
 // on an enormous in-memory canvas. Transfer exactly 256 MiB in bounded blocks.
 const boundary=await rpc('files/open',{length:ticket.fileBytes})
 const first=Buffer.alloc(384*1024)
 Buffer.from(image.png,'base64').copy(first)
 const padding=Buffer.alloc(first.length).toString('base64')
 for(let offset=0;offset<ticket.fileBytes;offset+=first.length){
    const length=Math.min(first.length,ticket.fileBytes-offset)
    const data=offset===0?first.toString('base64'):length===first.length?padding:Buffer.alloc(length).toString('base64')
    const written=await rpc('files/write',{fileId:boundary.id,offset,data})
    assert.equal(written.written,length)
 }
 assert.equal((await rpc('files/finish',{fileId:boundary.id})).pages,1)
 await rpc('files/remove',{fileId:boundary.id})
 const original=await upload(Buffer.from(image.png,'base64'))
 const corners=[{x:0,y:0},{x:image.width,y:0},{x:image.width,y:image.height},{x:0,y:image.height}]
 const warped=await rpc('warp',{fileId:original.fileId,page:1,edge:320,corners})
 assert.equal(warped.width,image.width)
 await assert.rejects(rpc('warp',{fileId:original.fileId,page:1,edge:320,corners:corners.slice().reverse()}))
 const modes={invoice:['single','double','merge2','auto'],ticket:['single','top-bottom','left-right','grid2x2'],id:['double-col','double-row','center','auto']}
 for(const [tab,names] of Object.entries(modes)){
   for(const mode of names){
     for(const orientation of ['portrait','landscape']){
       for(const num of tab==='id'?[1,3,4]:[1,3,5,11]){
         const sample=Array.from({length:num},(_,i)=>({width:[89.5,300,84,163][i%4],height:[57.9,284,35,59][i%4],rotation:i%4*90}))
         const values=sample.map(v=>({widthMM:v.width,heightMM:v.height,rotation:v.rotation}))
         const before=tab==='id'?old.layoutId(sample.map((v,i)=>({slot:i,page:values[i],sizePreset:'custom',customW:v.width,customH:v.height})),mode,orientation)
           :tab==='invoice'?old.layoutInvoice(values,mode,orientation):old.layoutTicket(values,mode,orientation)
         const after=(await rpc('layout',{tab,mode,orientation,items:sample})).pages
         assert.equal(after.length,before.length)
         for(const [n,sheet] of before.entries()){
           assert.equal(sheet.items.length,after[n].items.length)
           for(const [j,item] of sheet.items.entries()){
             const position=after[n].items[j]
             assert.equal(position.pageIndex,item.slot??item.pageIndex)
             for(const key of ['xMM','yMM','renderWMM','renderHMM','rotation'])assert.ok(Math.abs(position[key]-item[key])<1e-7,tab+mode+key)
           }
         }
       }
       const items=Array.from({length:4},(_,i)=>({fileId:original.fileId,width:85.6,height:53.98,rotation:i*90}))
       const p={tab,mode,orientation,items,copies:2,colorMode:'bw',watermark:{fileId:original.fileId}}
       const layout=await rpc('layout',p)
       const placed=layout.pages.flatMap(x=>x.items)
       assert.deepEqual(placed.map(it=>it.pageIndex),mode==='double'?[0,0,1,1,2,2,3,3]:[0,1,2,3])
       for(const it of placed){
         assert.ok(it.xMM>=9.999&&it.yMM>=9.999)
         assert.ok(it.xMM+it.renderWMM<=layout.widthMm-9.999&&it.yMM+it.renderHMM<=layout.heightMm-9.999)
         if(tab==='id')assert.ok(Math.abs(it.renderWMM-85.6)<.001)
       }
       const raw=await output(await rpc('export',p))
       const pdf=await PDFDocument.load(raw)
       assert.equal(pdf.getPageCount(),layout.total)
       assert.ok(raw.includes('/DeviceGray')&&!raw.includes('/DeviceRGB'))
     }
   }
 }
 console.log('PASS 12 layouts × 2 directions, 1:1 ID dimensions, perspective, monochrome watermark, 256 MiB and 120-page boundaries')
}finally{await client.close()}
