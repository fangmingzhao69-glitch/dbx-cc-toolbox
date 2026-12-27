import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,rm} from 'node:fs/promises'
import {startSidecar} from './scripts/json-test-support.mjs'
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const dir=await mkdtemp(join(tmpdir(),'cc-cr-restart-'))
const sessions=new Set()
async function open(){
  const side=await startSidecar({testDirectory:dir})
  sessions.add(side)
  await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
  return side
}
async function kill(s){await s.terminateForTest();sessions.delete(s)}
let seq=0
async function stage(side,name,rev,source){
  const data=Buffer.from(source)
  const p={name,rev,size:data.length,id:++seq}
  await side.invoke('cr/begin',p)
  for(let offset=0;offset<data.length;offset+=65536)
    await side.invoke('cr/chunk',{...p,offset,data:data.subarray(offset,offset+65536).toString('base64')})
  return p
}
async function verify(s,name,text){
  const {size,rev}=await s.invoke('cr/info',{name})
  const bytes=Buffer.from(text)
  assert.equal(size,bytes.length)
  for(let offset=0;offset<size;offset+=65536){
    const b=await s.invoke('cr/read',{name,rev,offset})
    assert.ok(Buffer.from(b,'base64').equals(bytes.subarray(offset,offset+65536)))
  }
  return rev
}
try{
  let a=await open()
  const sample=i=>JSON.stringify({i,内容:'成绩😀',rows:[{id:123}]})
  const key=i=>'json_'+i.toString(16).padStart(16,'0')
  for(let i=0;i<50;i++){
    await a.invoke('cr/commit',await stage(a,key(i),0,sample(i)))
    await a.invoke('cr/release',{name:key(i)})
  }
  assert.equal((await a.invoke('cr/list')).length,50)
  for(const name of ['json_../file','json_','..','left_12345678901234zz'])
    await assert.rejects(a.invoke('cr/info',{name}))
  await assert.rejects(a.invoke('cr/begin',{name:'left',id:17,size:64*1024**2+1,rev:0}))
  for(const bytes of [21*1024**2,64*1024**2]){
    const text='"'+'a'.repeat(65533)+'😀'+'中'.repeat(Math.floor((bytes-65539)/3))+'x'.repeat((bytes-65539)%3)+'"'
    assert.equal(Buffer.byteLength(text),bytes)
    await stage(a,key(0),1,text)
    await kill(a)
    a=await open()
    assert.equal(await verify(a,key(0),sample(0)),1)
    const name=key(bytes===21*1024**2?1:2)
    await a.invoke('cr/commit',await stage(a,name,1,text))
    await kill(a)
    a=await open()
    assert.equal(await verify(a,name,text),2)
  }
  for(let i=3;i<50;i++)assert.equal(await verify(a,key(i),sample(i)),1)
  const b=await open()
  const first=await stage(a,key(4),1,sample(51))
  const second=await stage(b,key(4),1,sample(52))
  const writes=await Promise.allSettled([a.invoke('cr/commit',first),b.invoke('cr/commit',second)])
  assert.equal(writes.filter(t=>t.status==='fulfilled').length,1)
  const winner=writes[0].status==='fulfilled'?51:52
  await verify(a,key(4),sample(winner))
  await verify(b,key(4),sample(winner))
  await a.invoke('cr/release',{name:key(4)})
  const removal={name:key(4),rev:2,confirm:key(4)}
  await assert.rejects(a.invoke('cr/delete',{...removal,confirm:'wrong'}))
  await assert.rejects(a.invoke('cr/delete',{...removal,rev:1}))
  await verify(a,key(4),sample(winner))
  await a.invoke('cr/delete',removal)
  assert.equal((await a.invoke('cr/info',{name:key(4)})).rev,0)
  await verify(a,key(5),sample(5))
  console.log('PASS: 50 drafts, 21/64 MiB interrupted commits, UTF-8 chunk boundaries, two-process collision and invalid names')
}finally{
  await Promise.all([...sessions].map(s=>s.close()))
  await rm(dir,{recursive:true,force:true})
}
