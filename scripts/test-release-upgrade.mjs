// DBX's own LocalSigned installer / rollback, with an isolated test profile.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {join,resolve} from 'node:path'
import {startSidecar} from './json-test-support.mjs'
const id='com.cctoolbox.jsongrid'
const root=resolve('dist/cr-desktop/0.6.84/c5-rollback')
const testDirectory=join(root,'plugin-data',id)
const old='0.2.19',current='0.3.0'
const snapshot=()=>['ui-storage.json','json-workbench/session.json','markdown-editor/session.json','markdown-editor/settings.json','markdown-editor/chosen-paths.json','dbf-connections.json','demo.dbf'].map(p=>fs.readFileSync(join(testDirectory,p)))
const before=snapshot()
const install=(cmd,expected)=>{
 const output=execFileSync(resolve('dist/cr-runtime/target/debug/rehearse.exe'),['c5-rollback',cmd],{encoding:'utf8',windowsHide:true})
 assert.ok(output.includes('active '+expected))
 if(cmd==='upgrade')assert.match(output,/Trusted/)
 console.log(output.trim())
}
async function run(version,fn){
 const folder=join(root,'plugins',id,'versions',version)
 const manifest=JSON.parse(fs.readFileSync(join(folder,'manifest.json')))
 process.env.CC_JSON_SIDECAR_EXE=join(folder,manifest.entrypoints.backend.executable)
 process.env.CC_CR_NO_SPOOL='1'
 const side=await startSidecar({testDirectory})
 try{
   const init=await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
   assert.deepEqual([init.plugin.id,init.plugin.version],[id,version])
   await fn(side.invoke)
 }finally{await side.close()}
}
const original=JSON.parse(before[1]).tabs[1].text
const oldCheck=async rpc=>assert.equal((await rpc('json/session/load')).tabs[1].text,original)
install('inspect',old)
await run(old,oldCheck)
install('upgrade',current)
let name
await run(current,async rpc=>{
  const m=await rpc('cr/migration')
  assert.equal(m.tabs.length,3);name=m.active
  assert.equal(Buffer.from(await rpc('cr/read',{name,rev:1,offset:0}),'base64').toString(),original)
  await rpc('cr/checkpoint',{name,id:17,rev:1,text:'{"updated":true}'})
})
install('rollback',old)
await run(old,oldCheck)
install('upgrade',current)
await run(current,async rpc=>{
  assert.equal((await rpc('cr/info',{name})).rev,2)
  assert.equal(Buffer.from(await rpc('cr/read',{name,rev:2,offset:0}),'base64').toString(),'{"updated":true}')
})
assert.deepEqual(snapshot(),before)
console.log('PASS old -> signed upgrade -> rollback -> signed upgrade; both revisions and original data retained')
