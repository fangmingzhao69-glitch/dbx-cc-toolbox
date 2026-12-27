import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {startSidecar} from './scripts/json-test-support.mjs'
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const side=await startSidecar()
let rev=0
const invoke=(method,params)=>side.invoke('cr/'+method,params)
async function check(text,code){
 const result=await invoke('checkpoint',{name:'json',id:rev+1,rev,text})
 rev=result.rev
 const target='json_'+String(rev).padStart(16,'0')
 await invoke('filter',{name:'json',target,rev,code})
 const raw=await invoke('read',{name:target,rev:1,offset:0})
 return Buffer.from(raw,'base64').toString()
}
try{
 await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
 assert.equal(await check('[{"id":1},{"id":2}]','return _.filter(data, x=>x.id===2)'), '[{"id":2}]')
 for(const text of ['null','0.1','false','{"a":1}'])assert.equal(await check(text,'return data'),text)
 assert.equal(await check('1e-7','return data'),'1e-7')
 for(const text of ['9007199254740993','1e400','1e-400','0.1234567890123456789','{"a":1,"\\u0061":2}'])await assert.rejects(check(text,'return data'),/保真|重复/)
 for(const code of ['return undefined','return [()=>0]','return NaN','return Infinity','throw Error("用户错误")','const x={};x.x=x;return x','return Promise.resolve(1)'])await assert.rejects(check('{}',code))
 await assert.rejects(check('[]','while(true){}'),/超时/)
 assert.equal(await check('[]','return [typeof process,typeof fetch,typeof require,typeof System]'),'["undefined","undefined","undefined","undefined"]')
 assert.equal(await check('[2,3]','return _.sum(data)'), '5')
 await assert.rejects(invoke('filter',{name:'json',rev:rev-1,code:'return data',target:'json_1111111111111111'}))
 console.log('PASS filter worker: lodash, duplicate keys, number precision, exceptions, isolated globals, timeout, next call and stale revision')
}finally{await side.close()}
