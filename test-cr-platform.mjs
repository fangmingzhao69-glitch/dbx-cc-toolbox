import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import AdmZip from 'adm-zip'
import {samplePrintPdf} from './scripts/print-test-fixtures.mjs'
import {startSidecar} from './scripts/json-test-support.mjs'
import {createHash} from 'node:crypto'
const program=name=>join(process.env.USERPROFILE,'.cargo','bin',name+'.exe')
const options={windowsHide:true,encoding:'utf8'}
const sample=samplePrintPdf()
fs.writeFileSync('dist/cr-print-fixture.pdf',sample)
execFileSync(fs.existsSync(program('rustc'))?program('rustc'):'rustc',['--edition','2024','scripts/cr-print-probe.rs','-o','dist/cr-print-probe.exe'],options)
const native=execFileSync(resolve('dist/cr-print-probe.exe'),[],{...options,env:{...process.env,Path:resolve('bin/win-x64')+';'+(process.env.Path||'')}}).trim()
console.log(native)
process.env.CC_JSON_SIDECAR_EXE=resolve('bin/win-x64/cc-invoice-sidecar.exe')
const side=await startSidecar()
try{
  const {id:workspaceId}=await side.invoke('invoice/workspace/open')
  const call=(op,p)=>side.invoke('invoice/'+op,{workspaceId,...p})
  const {id:fileId}=await call('files/open',{length:sample.length})
  await call('files/write',{fileId,offset:0,data:sample.toString('base64')})
  const pdf=await call('files/finish',{fileId})
  assert.equal(pdf.pages,2)
  const img=await call('file/preview',{fileId,page:1,rotation:0})
  assert.ok(Math.abs(img.width/img.height-150/70)<0.02)
  await call('workspace/close',{})
  const filter=code=>side.invoke('json/filter',{text:'[{"v":2},{"v":3}]',code})
  assert.equal((await filter('return _.sumBy(data,"v")')).text,'5')
  await assert.rejects(filter('throw Error("expected-test-error")'))
  await assert.rejects(filter('while(true){}'))
  assert.equal((await filter('return data.length')).text,'2')
  console.log('PASS: same PDF page count and ratio, Jint/lodash, thrown exception, timeout and recovery')
}finally{await side.close()}
const path='repo/dist/plugins/com.cctoolbox.jsongrid/0.2.19/com.cctoolbox.jsongrid-0.2.19-windows-x64.signed.dbxp'
const result={sampleHash:createHash('sha256').update(sample).digest('hex'),native}
for(const [key,src] of Object.entries({preview:'dist/cc-cr-preview.dbxp',baseline:path})){
  if(!fs.existsSync(src))continue
  const groups={}
  for(const e of new AdmZip(src).getEntries()){
    const group=e.entryName.startsWith('bin/')?e.entryName:e.entryName.split('/').slice(0,3).join('/')
    groups[group]=(groups[group]||0)+e.header.compressedSize
  }
  result[key]={bytes:fs.statSync(src).size,groups}
}
// Measurement only. Keep both sets of assets to model the migration peak.
// This ZIP has no installable manifest, signature or reference to user data.
if(result.baseline){
  const bundle=new AdmZip()
  for(const [sub,src] of [['old',path],['preview','dist/cc-cr-preview.dbxp']]){
    for(const entry of new AdmZip(src).getEntries()){
      if(entry.isDirectory||! /^(ui|bin|assets|licenses)\//.test(entry.entryName))continue
      bundle.addFile(sub+'/'+entry.entryName,entry.getData())
    }
  }
  result.combinedCompressedBytes=bundle.toBuffer().length
}
fs.writeFileSync('dist/cr-platform.json',JSON.stringify(result,null,2))
console.log('Package sizes (bytes)',result.preview.bytes,result.baseline?.bytes)
