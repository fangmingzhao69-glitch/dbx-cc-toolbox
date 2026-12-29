import {openTestBrowser} from './scripts/browser-test-support.mjs'
import {startSidecar} from './scripts/json-test-support.mjs'
import {resolve} from 'node:path'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import AdmZip from 'adm-zip'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

const old=process.argv.includes('--baseline')
const zip=new AdmZip(old?'repo/dist/plugins/com.cctoolbox.jsongrid/0.2.19/com.cctoolbox.jsongrid-0.2.19-windows-x64.signed.dbxp':'dist/cc-cr-preview.dbxp')
const assets=Object.fromEntries(zip.getEntries().filter(e=>e.entryName.startsWith('ui/')).map(e=>[e.entryName,e.getData()]))
const bytes=Object.entries(assets).filter(([name])=>old||name==='ui/index.html'||/^ui\/assets\/index-/.test(name)).reduce((s,[,a])=>s+a.length,0)
process.env.CC_JSON_SIDECAR_EXE=resolve(old?'bin/win-x64/cc-invoice-sidecar.exe':'native/target/release/cc-toolbox.exe')
const side=await startSidecar()
const empty=await startSidecar()
let target=side
const rpc=(k,p)=>side.invoke('cr/'+k,p)
const report={bytes,cold:[],warm:[],interaction:[],resources:[],failures:[]}
const dense='['+'{"id":1234567,"name":"alpha","done":true},'.repeat(100000).slice(0,-1)+']'
const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' http://127.0.0.1:5199; style-src \'unsafe-inline\' http://127.0.0.1:5199; connect-src \'none\';worker-src \'none\'">'
const boot='<script>window.dbxPlugin={ready:Promise.resolve(),invoke:callHost,capabilities:{storage:true},onContext:()=>{},workbench:{onClose:()=>{}},storage:{get:async k=>k==="cr-tool"?"split":k==="cc-toolbox-tool"?"spliteditor":null,set:async()=>{}}}</script>'
let browser,page,frame
const calls=[]
async function setup(){
  browser=await openTestBrowser()
  page=await browser.newPage()
  report.browser=await browser.version()
  await page.setViewport({width:1450,height:880,deviceScaleFactor:1})
  await page.exposeFunction('callHost',(m,p)=>{calls.push(m+':'+p.name);return target.invoke(m,p)})
  page.on('pageerror',e=>report.failures.push(e.message))
  await page.setRequestInterception(true)
  page.on('request',r=>{
    const asset=new URL(r.url()).pathname.slice(1)
    if(!assets[asset])return r.abort()
    const html=asset.endsWith('.html')
    const body=html?assets[asset].toString().replace('<head>','<head>'+policy+boot):assets[asset]
    return r.respond({body,headers:{'Access-Control-Allow-Origin':'*'},contentType:(html?'text/html':asset.endsWith('css')?'text/css':asset.endsWith('.svg')?'image/svg+xml':'application/javascript')+'; charset=utf-8'})
  })
}
async function mount(){
  calls.length=0
  const start=performance.now()
  await page.setContent('<iframe width="1400" height="820" sandbox="allow-scripts" src="http://127.0.0.1:5199/ui/index.html"></iframe>')
  frame=page.frames()[1]
  await frame.waitForSelector(old?'.side-item[data-tool=spliteditor]':'[data-tool=json]:not([disabled])',{timeout:8000})
  const menu=performance.now()-start
  await frame.waitForSelector(old?'#se-divider':'section[aria-busy=false]',{timeout:8000})
  const editor=performance.now()-start
  if(!old)assert(!calls.some(x=>x.endsWith(':json')))
  return {menu,editor}
}
async function sample(){
  const cdp=await browser.target().createCDPSession()
  const {processInfo}=await cdp.send('SystemInfo.getProcessInfo')
  await cdp.detach()
  const ids=[...new Set([...processInfo.map(p=>p.id),side.pid])].filter(n=>Number.isSafeInteger(n)&&n>0)
  const cmd='$p=Get-Process -Id '+ids.join(',')+' -ErrorAction SilentlyContinue; @{bytes=($p|Measure-Object PrivateMemorySize64 -Sum).Sum; handles=($p|Measure-Object Handles -Sum).Sum; nativeHandles=(Get-Process -Id '+side.pid+').Handles; count=$p.Count} | ConvertTo-Json -Compress'
  const stats=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{windowsHide:true,encoding:'utf8'}))
  return {...stats,heap:(await page.metrics()).JSHeapUsedSize}
}
function distribution(values){
  const sorted=values.slice().sort((a,b)=>a-b)
  const q=p=>Math.round(sorted[Math.ceil(p*sorted.length)-1]*10)/10
  return {n:sorted.length,median:q(.5),p95:q(.95),max:q(1)}
}
try{
  for(const s of [side,empty])await s.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
  if(old){
    const folder=resolve(side.directory,'json-workbench')
    fs.mkdirSync(folder,{recursive:true})
    fs.writeFileSync(resolve(folder,'session.json'),JSON.stringify({activeId:'tab-1',tabs:[{id:'tab-1',title:'sample',text:dense}]}))
  }else fs.writeFileSync(resolve(side.directory,'cr/v1/json-1.txt'),dense)
  for(let i=0;i<40;i++){
    target=i%2?side:empty
    await setup()
    report.cold.push(await mount())
    if(i!==39)await browser.close()
  }
  for(let i=0;i<20;i++)report.warm.push(await mount())
  for(const key of ['cold','warm'])report[key+'Stats']={menu:distribution(report[key].map(t=>t.menu)),editor:distribution(report[key].map(t=>t.editor))}
  const p95=(group)=>distribution(report.cold.filter((_,i)=>i%2===group).map(t=>t.editor)).p95
  report.emptyP95=p95(0)
  report.denseP95=p95(1)
  report.hiddenDelta=p95(1)-p95(0)
  console.log('Startup',report.coldStats,report.warmStats,report.hiddenDelta)
  if(old){
    await frame.waitForFunction(()=>document.querySelector('#editor')?.readOnly===false)
    report.hiddenLoaded=await sample()
  }else{
  const idle=()=>frame.waitForSelector('section[aria-busy=false]')
  const click=i=>frame.click('[data-tool='+['json','csv','split'][i-1]+']')
  report.before=await sample()
  const begin=performance.now()
  await click(1);await frame.waitForSelector('tbody tr');await idle()
  report.firstJsonMs=performance.now()-begin
  report.loaded=await sample()
  report.privateDeltaMiB=(report.loaded.bytes-report.before.bytes)/1048576
  await click(2);await idle()
  const start=performance.now()
  await frame.$eval('input[type=file]',el=>{
    const dt=new DataTransfer()
    dt.items.add(new File(['id,name,city,valid\n'+'100023,example,hangzhou,false\n'.repeat(1000000)],'million.csv'))
    el.files=dt.files
    el.dispatchEvent(new Event('change'))
  })
  await frame.waitForSelector('tbody tr')
  report.firstCsvMs=performance.now()-start
  await frame.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('1000001'))
  report.readyCsvMs=performance.now()-start
  await frame.type('input[type=search]','hangzhou')
  for(let i=0;i<20;i++){
    await frame.click('section button')
    await frame.waitForSelector('section[aria-busy=true]')
    const t=performance.now()
    await click(3)
    await frame.waitForSelector('textarea[aria-label="左侧正文"]')
    report.interaction.push(performance.now()-t)
    await click(2);await idle()
  }
  report.response=distribution(report.interaction)
  await frame.click('section button')
  await frame.waitForSelector('section[aria-busy=true]')
  const cancelAt=performance.now()
  await frame.evaluate(()=>Array.from(document.querySelectorAll('section button')).find(b=>b.innerText.includes('取消'))?.click())
  await idle()
  report.cancelMs=performance.now()-cancelAt
  assert.match(await frame.$eval('[role=status]',el=>el.textContent),/取消/)
  await click(3);await idle()
  for(let i=0;i<10;i++){
    await click(3);await idle()
    await frame.click('.new');await idle()
    await frame.type('textarea','release')
    await frame.click('.primary');await idle()
    await frame.click('.tab:last-of-type button:last-child')
    await frame.waitForFunction(()=>document.querySelectorAll('.tab').length===3)
    if(i===0||i===9)await delay(30000)
    report.resources.push(await sample())
  }
  const [first]=report.resources
  report.growth=report.resources.at(-1).bytes/first.bytes-1
  assert.equal(report.failures.length,0)
  console.log({privateDeltaMiB:report.privateDeltaMiB,response:report.response,cancelMs:report.cancelMs,growth:report.growth,first,last:report.resources.at(-1)})
  }
}finally{
  fs.writeFileSync(old?'dist/cr-perf-old.json':'dist/cr-perf.json',JSON.stringify(report,null,2))
  await browser?.close();await side.close();await empty.close()
}
