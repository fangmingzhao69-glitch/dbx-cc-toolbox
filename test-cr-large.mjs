import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {startSidecar} from './scripts/json-test-support.mjs'
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const side=await startSidecar()
let id=0
const time=()=>Math.round(performance.now())
async function commit(name,rev,data) {
  const p={name,rev,id:++id,size:data.length}
  const start=time()
  await side.invoke('cr/begin',p)
  for(let offset=0;offset<data.length;offset+=65536){
    const b=data.subarray(offset,offset+65536)
    assert.equal(await side.invoke('cr/chunk',{...p,offset,data:b.toString('base64')}),offset+b.length)
  }
  const t=time()
  const v=await side.invoke('cr/commit',p)
  assert.equal(v.rev,rev+1)
  console.log({name,bytes:data.length,uploadMs:t-start,commitMs:time()-t})
  return v.rev
}
try {
  await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
  const json=Buffer.from('['+'{"id":1234567,"name":"alpha","done":true},'.repeat(100000).slice(0,-1)+']')
  await commit('json',0,json)
  const page=await side.invoke('cr/page',{name:'json',rev:1,offset:99900,node:0})
  assert.equal(page.nodes,400001)
  assert.equal(page.rows.at(-1)[0],'99999')
  let rev=1
  for(const mib of [21,64]){
    const data=Buffer.from('"'+ 'x'.repeat(mib*1024*1024-2)+'"')
    rev=await commit('json',rev,data)
    for(let offset=0;offset<data.length;offset+=65536){
      const chunk=await side.invoke('cr/read',{name:'json',rev,offset})
      assert.ok(Buffer.from(chunk,'base64').equals(data.subarray(offset,offset+65536)))
    }
  }
  await assert.rejects(commit('json',rev,Buffer.from('[1,]')),/格式错误/)
  assert.equal((await side.invoke('cr/info',{name:'json'})).rev,rev)
  const csv=Buffer.from('id,name,city,valid\n'+'100023,example,hangzhou,false\n'.repeat(1000000))
  await commit('csv',0,csv)
  const last=await side.invoke('cr/page',{name:'csv',rev:1,offset:1000000})
  assert.equal(last.total,1000001)
  assert.deepEqual(last.rows,[['100023','example','hangzhou','false']])
  const exportJob={name:'csv',rev:1,id:987,query:'hangzhou'}
  const result=await side.invoke('cr/export',exportJob)
  assert.equal(result.count,1000000)
  const source=csv.subarray(csv.indexOf(10)+1)
  assert.equal(result.size,source.length)
  for(let offset=0;offset<result.size;offset+=65536){
    const part=await side.invoke('cr/read',{...exportJob,exportId:987,offset})
    assert.ok(Buffer.from(part,'base64').equals(source.subarray(offset,offset+65536)))
  }
  await side.invoke('cr/cancel',exportJob)
  await assert.rejects(side.invoke('cr/read',{...exportJob,exportId:987,offset:0}))
  for(const [query,expected] of [['hangzhou',1000000],['missing',0]]){
    let offset=0,count=0
    const start=time()
    do {
      const part=await side.invoke('cr/page',{name:'csv',rev:1,offset,query})
      assert.ok(part.next>offset)
      offset=part.next
      count+=part.hits.length
    } while(offset<last.total)
    assert.equal(count,expected)
    console.log({query,count,elapsedMs:time()-start})
  }
  const block=Buffer.alloc(65536,97)
  block[0]=34
  block[2]=10
  block[65531]=34
  block.write(',z\r\n',65532)
  const upload={name:'csv',rev:1,id:988,size:256*1024**2}
  await assert.rejects(side.invoke('cr/begin',{...upload,size:upload.size+1}))
  await side.invoke('cr/begin',upload)
  const data=block.toString('base64')
  for(let offset=0;offset<upload.size;offset+=block.length){
    assert.equal(await side.invoke('cr/chunk',{...upload,offset,data}),offset+block.length)
  }
  const current=await side.invoke('cr/commit',upload)
  const end=await side.invoke('cr/page',{name:'csv',rev:current.rev,offset:4095})
  assert.equal(end.total,4096)
  assert.equal(end.rows[0][1],'z')
  console.log('Dense JSON, 21/64 MiB readback, invalid save, million-row export and 256 MiB CSV passed')
} finally {await side.close()}
