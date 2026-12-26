import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import AdmZip from 'adm-zip'
import {openTestBrowser} from './scripts/browser-test-support.mjs'
import {startSidecar} from './scripts/json-test-support.mjs'
const archive=new AdmZip('dist/cc-cr-preview.dbxp')
const read=name=>archive.readFile(name)
const manifest=JSON.parse(read('manifest.json'))
const files=JSON.parse(read('checksums.json')).files
for(const [name,hash] of Object.entries(files))assert.equal(createHash('sha256').update(read(name)).digest('hex'),hash)
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const side=await startSidecar()
const rpc=(action,args)=>side.invoke('cr/'+action,args)
let browser
try{
  const init=await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
  assert.deepEqual(init.plugin,{id:manifest.id,version:manifest.version})
  assert.ok(init.capabilities.includes('cr/commit'))
  const args={name:'left',id:1,rev:0,size:3}
  await rpc('begin',args)
  const data=Buffer.from('林').toString('base64')
  await assert.rejects(rpc('commit',args),/未传完/)
  await assert.rejects(rpc('chunk',{...args,data,offset:1}))
  for(let i=0;i<2;i++)assert.equal(await rpc('chunk',{...args,data,offset:0}),3)
  await assert.rejects(rpc('chunk',{...args,data:'YWJj',offset:0}),/冲突/)
  await rpc('commit',args)
  await assert.rejects(rpc('begin',args),/更新/)
  await rpc('begin',{...args,rev:1})
  await rpc('cancel',args)
  await assert.rejects(rpc('commit',{...args,rev:1}))
  assert.equal(await rpc('read',{...args,rev:1,offset:0}),data)
  console.log('Handshake, checksums, duplicate, conflict and cancel passed')
  browser=await openTestBrowser()
  const page=await browser.newPage()
  const calls=[],errors=[]
  const settings=new Map([['cr-tool','split']])
  page.on('pageerror',e=>errors.push(e.message))
  await page.exposeFunction('callHost',async(m,p)=>{
    calls.push([m,p.name])
    assert.ok(Buffer.byteLength(JSON.stringify(p))<2*1024**2)
    const result=await side.invoke(m,p)
    assert.ok(Buffer.byteLength(JSON.stringify(result))<2*1024**2)
    return result
  })
  await page.exposeFunction('setting',(key,val)=>{if(val!==undefined)settings.set(key,val);return settings.get(key)})
  const boot='<script>window.dbxPlugin={ready:Promise.resolve(),invoke:callHost,storage:{get:k=>setting(k),set:(k,v)=>setting(k,v)}}</script>'
  const csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' http://127.0.0.1:5199; style-src \'unsafe-inline\' http://127.0.0.1:5199; connect-src \'none\'">'
  await page.setRequestInterception(true)
  page.on('request',r=>{
    const name=new URL(r.url()).pathname.slice(1)
    if(!name.startsWith('ui/'))return r.abort()
    const body=name.endsWith('html')?read(name).toString().replace('<head>','<head>'+csp+boot):read(name)
    return r.respond({body,headers:{'Access-Control-Allow-Origin':'*'},contentType:(name.endsWith('html')?'text/html':name.endsWith('css')?'text/css':'application/javascript')+'; charset=utf-8'})
  })
  await page.setContent('<iframe width="1000" height="650" sandbox="allow-scripts" src="http://127.0.0.1:5199/ui/index.html"></iframe>')
  const frame=page.frames()[1]
  page.setDefaultTimeout(6000)
  const idle=()=>frame.waitForSelector('header button:not(:disabled)')
  const tab=async i=>{await frame.click('header button:nth-of-type('+i+')');await idle()}
  await idle()
  assert.equal(await frame.$eval('textarea',e=>e.value),'林')
  assert.ok(!calls.some(([,name])=>name==='json'))
  await tab(1)
  await frame.$eval('textarea',el=>{
    el.value='{"金额":12345678901234567890,"金额":[[2,3]]}'
    el.dispatchEvent(new Event('input'))
    el.dispatchEvent(new Event('paste'))
  })
  await frame.waitForSelector('td button')
  assert.match(await frame.$eval('textarea',el=>el.value),/\n  "金额": 12345678901234567890/)
  await frame.click('td button');await idle()
  await frame.click('th button');await idle()
  assert.deepEqual(await frame.$$eval('td',els=>els.map(el=>el.textContent)),['2','3'])
  await tab(2)
  await frame.$eval('input',el=>{
    const dt=new DataTransfer()
    dt.items.add(new File(['a,b\n'+'测试,1\n'.repeat(12000)+'末,2'], 'sample.csv'))
    el.files=dt.files
    el.dispatchEvent(new Event('change'))
  })
  await frame.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('12002'))
  await frame.click('footer button:last-child');await idle()
  assert.equal(await frame.$eval('th',el=>el.textContent),'101')
  await frame.type('input[type=search]','末')
  await page.keyboard.press('Enter')
  await frame.waitForFunction(()=>document.querySelector('th')?.textContent==='12002')
  await tab(3)
  await frame.type('textarea[aria-label="右侧正文"]','右侧独立')
  await frame.click('.primary');await idle()
  assert.equal(Buffer.from(await rpc('read',{name:'right',rev:1,offset:0}),'base64').toString(),'右侧独立')
  assert.deepEqual(errors,[])
  console.log('Sandbox, lazy restore, paste, nested arrays and CSV paging passed')
}finally{
  await browser?.close()
  await side.close()
}
