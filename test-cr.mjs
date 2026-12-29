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
  await page.setViewport({width:1060,height:720})
  const calls=[],errors=[]
  const downloads=[]
  await page.exposeFunction('saveResult',(meta,bytes)=>{downloads.push(Buffer.from(bytes));return true})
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
  const boot='<script>window.dbxPlugin={ready:Promise.resolve(),invoke:callHost,onContext:cb=>window.receive=cb,workbench:{onClose:cb=>window.flush=cb},saveFile:(m,d)=>saveResult(m,Array.from(d)),storage:{get:k=>setting(k),set:(k,v)=>setting(k,v)}}</script>'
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
  const idle=()=>frame.waitForSelector('section[aria-busy="false"]')
  const tab=async i=>{await frame.click('[data-tool='+['json','csv','split'][i-1]+']');await idle()}
  const noIdleRow=async()=>assert.equal(await frame.evaluate(()=>document.querySelector('main > [role=status]')===null),true)
  await idle()
  await noIdleRow()
  assert.equal(await frame.$eval('textarea',e=>e.value),'林')
  assert.ok(!calls.some(([,name])=>name==='json'))
  await tab(1)
  await noIdleRow()
  await frame.click('.toggle-view');await idle()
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
  await noIdleRow()
  console.log('PASS no idle status row in split, JSON and CSV')
  await frame.$eval('input[type=file]',el=>{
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
  await frame.click('.filtered');await idle()
  assert.equal(downloads.at(-1).toString(),'末,2\n')
  await frame.click('.download');await idle()
  assert.equal(downloads.at(-1).toString(),'a,b\n'+'测试,1\n'.repeat(12000)+'末,2')
  await frame.evaluate(()=>{
    window.dbxPlugin.saveFile=undefined
    window.dbxPlugin.fileTransfer={
      beginSave:async()=>{window.output=[];return {handleId:'test',chunkBytes:4093}},
      write:async(_,offset,data)=>{
        if(!(data instanceof ArrayBuffer)||window.output.length!==offset)throw Error('Expected independent ArrayBuffer')
        const bytes=new Uint8Array(structuredClone(data,{transfer:[data]}))
        window.output.push(...bytes)
        return {written:bytes.length}
      },
      finish:async()=>{window.finished=true},cancel:async()=>{window.finished=false}
    }
  })
  await frame.click('.download');await idle()
  assert.equal(await frame.evaluate(()=>window.finished),true)
  assert.equal(await frame.evaluate(()=>new TextDecoder().decode(new Uint8Array(window.output))),downloads.at(-1).toString())
  await tab(3)
  await frame.type('textarea[aria-label="右侧正文"]','右侧独立')
  await frame.click('.primary');await idle()
  const rightRev=(await rpc('info',{name:'right'})).rev
  assert.equal(Buffer.from(await rpc('read',{name:'right',rev:rightRev,offset:0}),'base64').toString(),'右侧独立')
  assert.ok(calls.some(([m])=>m==='cr/checkpoint'))
  const before=calls.filter(([k])=>k==='cr/commit').length
  const divider=await frame.$('.divider')
  const box=await divider.boundingBox()
  await page.mouse.move(box.x+2,box.y+10)
  await page.mouse.down()
  await page.mouse.move(box.x+130,box.y+10,{steps:5})
  await page.mouse.up()
  await frame.waitForFunction(()=>parseFloat(document.querySelector('article').style.gridTemplateColumns)>55)
  const ratio=()=>frame.$eval('article',el=>el.style.gridTemplateColumns)
  const first=await ratio()
  await frame.click('.new');await idle()
  assert.notEqual(first,await ratio())
  await frame.click('.tab:nth-child(1) button');await idle()
  assert.equal(await ratio(),first)
  assert.equal(calls.filter(([k])=>k==='cr/commit').length,before)
  await tab(1)
  assert.deepEqual(await frame.$$eval('td',els=>els.map(el=>el.textContent)),['2','3'])
  await frame.click('.value',{count:2});await frame.waitForFunction(()=>document.querySelector('textarea').selectionStart!==document.querySelector('textarea').selectionEnd);await idle()
  const selected=await frame.$eval('textarea',el=>el.value.slice(el.selectionStart,el.selectionEnd))
  assert.equal(selected,'2')
  await page.keyboard.type('7')
  await frame.click('.primary');await idle()
  assert.match(await frame.$eval('textarea',e=>e.value),/7,\s+3/)
  await frame.click('section button:nth-of-type(3)');await idle()
  assert.match(await frame.$eval('textarea',e=>e.value),/2,\s+3/)
  const activeBefore=await frame.$eval('textarea',e=>e.value)
  await frame.evaluate(()=>window.receive({connectionId:'source',values:{json:'{"id":1234567890123456789}'}}))
  await frame.waitForFunction(()=>document.querySelector('.tabs').textContent.includes('DBX 上下文'))
  assert.equal(await frame.$eval('textarea',e=>e.value),activeBefore)
  await frame.click('.tab:last-of-type button');await idle()
  await frame.waitForSelector('.unified-grid >>> .cm-content')
  assert.match(await frame.$eval('.unified-grid >>> .cm-content',e=>e.textContent),/1234567890123456789/)
  await tab(3)
  await frame.type('textarea[aria-label="右侧正文"]','关闭保存')
  await frame.evaluate(()=>window.flush())
  assert.equal(await frame.$eval('[role=status]',el=>el.innerText),'草稿已保存')
  const originalText=await frame.$eval('textarea[aria-label="右侧正文"]',el=>el.value)
  for(let n=await frame.$$eval('.tab',items=>items.length);n<50;n++){
    await frame.$eval('.new',b=>b.click())
    await idle()
  }
  assert.equal(await frame.$$eval('.tab',items=>items.length),50)
  assert.ok(await frame.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    return rect('.tab .chosen').right<=rect('.tab-strip').right+1&&rect('.tabs>button:last-child').right<=innerWidth
  }))
  await frame.$eval('.new',b=>b.click())
  assert.match(await frame.$eval('[role=alert]',e=>e.textContent),/50/)
  await frame.$eval('.tab:first-child button',el=>el.click());await idle()
  assert.equal(await frame.$eval('textarea[aria-label="右侧正文"]',el=>el.value),originalText)
  await frame.evaluate(()=>window.flush())
  assert.equal(JSON.parse(settings.get('cr-tabs')).tabs.length,50)
  console.log('PASS: 50 open tabs, eviction, independent layout, close hook and context isolation')
  assert.deepEqual(errors,[])
  console.log('Sandbox, lazy restore, paste, nested arrays and CSV paging passed')
}finally{
  await browser?.close()
  await side.close()
}
