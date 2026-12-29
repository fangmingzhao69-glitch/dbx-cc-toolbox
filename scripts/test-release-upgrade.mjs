// DBX's own LocalSigned installer / rollback, with an isolated test profile.
// After verify-cr.ps1 -WithRuntime (0.6.84 Beta last) and local signing:
// New-Item -ItemType Directory -Force dist/cr-runtime/examples
// Copy-Item scripts/rehearse-release.rs dist/cr-runtime/examples/rehearse.rs
// cargo build --manifest-path dist/cr-runtime/Cargo.toml --example rehearse
// node scripts/test-release-upgrade.mjs 0.3.5
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {join,resolve} from 'node:path'
import {startSidecar} from './json-test-support.mjs'
const id='com.cctoolbox.jsongrid'
const profile='c5-rollback-'+Date.now()
const root=resolve('dist/cr-desktop/0.6.84',profile)
const testDirectory=join(root,'plugin-data',id)
const old=process.argv[2]||'0.3.5',current=JSON.parse(fs.readFileSync('manifest.json')).version
assert.notEqual(old,current)
assert.match(old,/^\d+\.\d+\.\d+$/)
const snapshot=()=>['ui-storage.json','json-workbench/session.json','markdown-editor/session.json','markdown-editor/settings.json','markdown-editor/chosen-paths.json','dbf-connections.json','demo.dbf'].map(p=>fs.readFileSync(join(testDirectory,p)))

const install=(cmd,expected)=>{
 const output=execFileSync(resolve('dist/cr-runtime/target/debug/examples/rehearse.exe'),[profile,cmd,expected],{encoding:'utf8',windowsHide:true})
 assert.ok(output.includes('active '+expected))
 if(cmd==='upgrade'||cmd==='init')assert.match(output,/Trusted/)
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
install('init',old)
execFileSync(process.execPath,['test-c5-migration.mjs','seed',profile],{windowsHide:true})
const before=snapshot()
const original=JSON.parse(before[1]).tabs[1].text
const oldCheck=async (rpc,rev=1)=>{
  if(old.startsWith('0.2.'))return assert.equal((await rpc('json/session/load')).tabs[1].text,original)
  const {active:name}=await rpc('cr/migration')
  assert.equal((await rpc('cr/info',{name})).rev,rev)
  const read=async rev=>Buffer.from(await rpc('cr/read',{name,rev,offset:0}),'base64').toString()
  assert.equal(await read(1),original)
  if(rev===2)assert.equal(await read(2),'{"updated":true}')
}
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
await run(old,rpc=>oldCheck(rpc,2))
install('upgrade',current)
await run(current,async rpc=>{
  assert.equal((await rpc('cr/info',{name})).rev,2)
  assert.equal(Buffer.from(await rpc('cr/read',{name,rev:2,offset:0}),'base64').toString(),'{"updated":true}')
})
assert.deepEqual(snapshot(),before)
console.log('PASS old -> signed upgrade -> rollback -> signed upgrade; both revisions and original data retained')
