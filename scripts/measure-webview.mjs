// Isolated DBX only. Begin on Plugin Center > Installed, with CC selected and no open workbench.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
const [version,profile,pidFile,mode,label]=process.argv.slice(2)
assert.ok(['connected','detached','no-network-inspector'].includes(mode))
for(const s of [version,profile,pidFile,label])assert.ok(typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(s))
assert.ok(profile.startsWith('webview-')&&pidFile.startsWith('pid-'))
const dir=resolve('dist/cr-desktop',version)
const file=join(dir,label+'-'+mode+'.json')
assert.ok(!fs.existsSync(file))
const pid=Number(fs.readFileSync(join(dir,pidFile),'utf8'))
const sample=()=>JSON.parse(execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-File','scripts/sample-webview.ps1',String(pid),dir],{encoding:'utf8',windowsHide:true}))
assert.ok(sample().length>1)
const [port,endpoint]=fs.readFileSync(join(dir,profile,'EBWebView','DevToolsActivePort'),'utf8').trim().split(/\r?\n/)
assert.ok(/^\/devtools\/browser\/[a-z0-9-]+$/i.test(endpoint))
let browser
const rounds=[]
try{
 for(let i=1;i<=10;i++){
   browser??=await puppeteer.connect({browserWSEndpoint:'ws://127.0.0.1:'+Number(port)+endpoint,networkEnabled:mode!=='no-network-inspector',defaultViewport:null})
   const page=(await browser.pages()).find(p=>/^https?:\/\/tauri\.localhost\//.test(p.url()))
   page.setDefaultTimeout(22000)
   await page.waitForFunction(()=>document.body.innerText.includes('com.cctoolbox.jsongrid')&&document.body.innerText.includes('已安装'))
   assert.equal(page.frames().length,1)
   await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='打开').click())
   await page.waitForSelector('iframe')
   const f=await (await page.$('iframe')).contentFrame()
   await f.waitForSelector('section[aria-busy=false]')
   const show=id=>f.$eval('[data-tool="'+id+'"]',e=>e.click())
   await show('markdown')
   const md=await (await f.waitForSelector('#data-tools >>> #tool-markdown iframe')).contentFrame()
   await md.waitForSelector('.ProseMirror, .cm-editor')
   await show('drawboard')
   await f.waitForSelector('#data-tools >>> #draw-canvas')
   await show('diagrams')
   const dg=await (await f.waitForSelector('#data-tools >>> #tool-diagrams iframe')).contentFrame()
   await dg.waitForSelector('.mini-bar')
   const tab=await page.waitForSelector('[data-tab-title-base]')
   assert.match(await tab.evaluate(el=>el.textContent),/CC 工具箱/)
   await tab.click({button:'middle'})
   await page.waitForFunction(()=>!document.querySelector('iframe'))
   if(mode==='detached'){browser.disconnect();browser=undefined}
   if(i===1||i===10)await sleep(30000)
   const procs=sample()
   const bytes=procs.reduce((sum,p)=>sum+p.bytes,0)
   rounds.push({i,bytes,procs})
   fs.writeFileSync(file,JSON.stringify({mode,version,rounds},null,2))
   console.log(mode,i,(bytes/1048576).toFixed(1),'MiB',procs.length)
 }
 console.log('growth',((rounds[9].bytes/rounds[0].bytes-1)*100).toFixed(2)+'%')
}finally{browser?.disconnect()}
