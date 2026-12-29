import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {startSidecar} from './scripts/json-test-support.mjs'
import AdmZip from 'adm-zip'
import {openTestBrowser} from './scripts/browser-test-support.mjs'
import installGbk from './ui/tools/dbfstudio/gbk-table.js'
import installDbf from './ui/tools/dbfstudio/dbf-core.js'
const archive=new AdmZip('dist/cc-cr-preview.dbxp')
const browser=await openTestBrowser()
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const side=await startSidecar()
const errors=[]
try{
 const page=await browser.newPage()
 await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
 await page.exposeFunction('invoke',side.invoke)
 page.setDefaultTimeout(5000)
 await page.setViewport({width:1480,height:950})
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,120))})
 const origin='http://dbx-plugin.localhost'
 const csp=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' http://dbx-plugin.localhost; style-src 'unsafe-inline' http://dbx-plugin.localhost; img-src data: blob: http://dbx-plugin.localhost; font-src data: http://dbx-plugin.localhost; connect-src 'none'; worker-src 'none'">`
 const boot=`<script>
 const store=new Map()
 window.saved=[]
 window.dbxPlugin={locale:'zh-CN',ready:Promise.resolve(),capabilities:{storage:true,connectionsApi:true,dataApi:true,fileTransfer:{beginSave:true}},
 fileTransfer:{
  beginSave:async meta=>{window.nextSave={...meta,bytes:[]};return {handleId:'fixture',chunkBytes:1024}},
  write:async (_,offset,data)=>{const bytes=typeof data==='string'?Uint8Array.from(atob(data),c=>c.charCodeAt(0)):new Uint8Array(data);if(offset!==window.nextSave.bytes.length)throw Error('offset');window.nextSave.bytes.push(...bytes);return {written:bytes.length}},
  finish:async()=>window.saved.push(window.nextSave),cancel:async()=>{}
 },
 getConnections:async()=>[{name:'只读测试',id:'test',connected:true,readOnly:true,dialect:'postgres'}],
 queryData:async req=>{(window.queries??=[]).push(req);return {columns:[{name:'count'}],rows:[[5]]}},
 copy:async()=>{},onContext:f=>window.receive=f,workbench:{onClose:f=>window.flush=f},
 storage:{get:async k=>store.get(k),set:async(k,v)=>store.set(k,v),delete:async k=>store.delete(k)},
 invoke:window.invoke}
 </script>`
 const requests=[]
 await page.setRequestInterception(true)
 page.on('request',r=>{
   const url=new URL(r.url())
   if(url.origin!==origin)return r.abort()
   const name='ui'+url.pathname
   requests.push(name)
   let data=archive.readFile(name)
   if(!data){console.log('missing',name);return r.abort()}
   if(name==='ui/index.html')data=data.toString().replace('<head>','<head>'+csp+boot)
   return r.respond({headers:{'Access-Control-Allow-Origin':'*'},body:data,contentType:(name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript')+';charset=utf-8'})
 })
 await page.setContent('<iframe sandbox="allow-scripts" width="1440" height="920" src="'+origin+'/index.html"></iframe>')
 const f=page.frames()[1]
 await f.waitForSelector('section[aria-busy=false]')
 assert.ok(!requests.some(n=>(n.includes('tools/')&&!n.includes('jsonworkbench/bundle/'))||n.includes('xlsx')))
 const ids=await f.$$eval('[data-tool]',buttons=>buttons.map(b=>b.dataset.tool).filter(id=>!['json','csv','split'].includes(id)))
 assert.equal(ids.length,16)
 assert.equal(await f.$$eval('[data-tool]',els=>new Set(els.map(e=>e.dataset.tool)).size),19)
 const pins=()=>f.$$eval('[aria-label="已固定"] [data-tool]',els=>els.map(e=>e.dataset.tool))
 assert.deepEqual(await pins(),['json','csv','split'])
 await f.click('[data-pin=xml]')
 assert.deepEqual(await pins(),['json','csv','split','xml'])
 await f.click('.toggle')
 await f.waitForSelector('.sidebar.compact')
 const saved=await f.evaluate(async()=>JSON.parse(await window.dbxPlugin.storage.get('cr-tool-sidebar')))
 assert.deepEqual(saved,{pinned:['json','csv','split','xml'],folded:true})
 await page.keyboard.down('Control');await page.keyboard.down('Shift');await page.keyboard.press('k')
 await page.keyboard.up('Shift');await page.keyboard.up('Control')
 await f.waitForSelector('#tool-search:focus')
 await page.keyboard.type('unknown-tool')
 await f.waitForSelector('.sidebar .empty')
 await page.keyboard.press('Escape')
 await page.keyboard.type('CSV')
 await page.keyboard.press('ArrowDown')
 await page.keyboard.press('Enter')
 await f.waitForSelector('.compact [data-tool=csv][aria-current]')
 await f.click('[data-tool=json]')
 await f.click('.toggle')
 await f.click('[data-pin=xml]')
 assert.deepEqual(await pins(),['json','csv','split'])
 await page.$eval('iframe',el=>el.width=720)
 await f.waitForSelector('.sidebar.compact')
 await f.click('.toggle')
 await f.waitForSelector('.sidebar.overlay')
 await f.click('[data-tool=json]')
 await f.waitForSelector('.sidebar.compact')
 await page.$eval('iframe',el=>el.width=1440)
 await f.waitForSelector('.sidebar:not(.compact):not(.overlay)')
 console.log('PASS sidebar categories, pins, preferences, shortcut, search, keyboard, responsive drawer')
 const gridRoot='.unified-grid >>> '
 await f.waitForSelector(gridRoot+'.cm-content')
 assert.equal(await f.$(gridRoot+'.app-header'),null)
 const metrics=await f.$eval('.unified-grid',el=>{
   const root=el.shadowRoot
   const box=sel=>root.querySelector(sel).getBoundingClientRect()
   return {top:box('.workbench').top-el.getBoundingClientRect().top,
     chrome:el.clientHeight-box('.workbench').height,
     clipped:box('.menu-anchor').right>el.getBoundingClientRect().right}
 })
 assert.ok(metrics.top<=40 && metrics.chrome<=64 && !metrics.clipped,JSON.stringify(metrics))
 await f.click(gridRoot+'.document-toolbar button[aria-label="切换语言"]')
 await f.waitForSelector(gridRoot+'button[aria-label="Switch language"]')
 await f.click(gridRoot+'button[aria-label="Switch language"]')
 await f.waitForSelector(gridRoot+'button[aria-label="切换语言"]')
 const checkRow=async width=>{
   await page.$eval('iframe',(el,w)=>el.width=w,width)
   await f.waitForFunction(w=>innerWidth===w,{},width)
   const row=await f.$eval('.unified-grid',el=>{
     const tools=el.querySelector('[slot=workspace-tools]')
     const controls=[...tools.querySelectorAll('button'),...el.shadowRoot.querySelectorAll('.file-actions button')]
     const boxes=controls.map(b=>b.getBoundingClientRect())
     const top=boxes.map(b=>b.top+b.height/2)
     return {count:boxes.length,spread:Math.max(...top)-Math.min(...top),
       clipped:tools.scrollWidth>tools.clientWidth||boxes.some(r=>r.width===0||r.right>el.getBoundingClientRect().right+1)}
   })
   assert.equal(row.count,12)
   assert.ok(row.spread<=1&&!row.clipped,JSON.stringify({width,row}))
 }
 for(const w of [980,912,808,795,660,620,480,450,350])await checkRow(w)
 await f.click(gridRoot+'.menu-anchor > button')
 assert.ok(await f.$eval(gridRoot+'.tools-menu button',b=>b.clientWidth>180))
 await page.keyboard.press('Escape')
 await f.waitForFunction(()=>!document.querySelector('.unified-grid').shadowRoot.querySelector('.tools-menu'))
 await checkRow(1440)
 await f.click(gridRoot+'button[aria-label="切换语言"]')
 await f.waitForSelector(gridRoot+'button[aria-label="Switch language"]')
 await checkRow(808)
 await checkRow(980)
 await f.click(gridRoot+'button[aria-label="Switch language"]')
 await f.waitForSelector(gridRoot+'button[aria-label="切换语言"]')
 await checkRow(1440)
 console.log('PASS compact JSON layout, single toolbar at ten widths and language toggle')
 const clearGrid=gridRoot+'.file-actions .clear-document'
 const emptyGrid=async()=>f.waitForFunction(()=>{
   const root=document.querySelector('.unified-grid')?.shadowRoot
   return root?.querySelector('.cm-content')?.textContent===''&&root.querySelector('.clear-document')?.disabled&&
     !root.querySelector('.parse-error,.source-file,.jg-value')&&root.querySelector('.search-field input')?.value===''
 })
 await emptyGrid()
 const src='{"a.b":[{"name":"Before","id":9007199254740993}]}'
 assert.ok(!ids.includes('jsonworkbench'))
 const paste=async text=>{
   await f.waitForSelector('.unified-grid >>> .cm-content')
   await f.$eval('.unified-grid >>> .cm-content',(el,text)=>{
     el.focus()
     const dt=new DataTransfer()
     dt.setData('text/plain',text)
     el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))
   },text)
 }
 await paste(src)
 await f.waitForFunction(()=>document.querySelector('.unified-grid')?.shadowRoot.querySelectorAll('.cm-line').length>2)
 const cell=await f.evaluateHandle(()=>[...document.querySelector('.unified-grid').shadowRoot.querySelectorAll('.jg-value')].find(v=>v.textContent==='"Before"'))
 await cell.asElement().focus()
 await page.keyboard.press('F2')
 const inline='.unified-grid >>> .jg-inline-editor input'
 await f.waitForSelector(inline)
 await f.$eval(inline,el=>el.select())
 await page.keyboard.type('After')
 await page.keyboard.press('Enter')
 const gridText=()=>f.$eval('.unified-grid >>> .cm-content',e=>e.textContent)
 await f.waitForFunction(()=>document.querySelector('.unified-grid').shadowRoot.querySelector('.cm-content').textContent.includes('After'))
 assert.match(await gridText(),/9007199254740993/)
 await f.click('.unified-grid >>> button[aria-label="撤销"]')
 assert.match(await gridText(),/Before/)
 await f.type(gridRoot+'.search-field input','Before')
 await f.click(clearGrid)
 await emptyGrid()
 await f.waitForFunction(()=>document.querySelector('.unified-grid [role=status]')?.textContent==='草稿已保存')
 assert.equal((await side.invoke('cr/info',{name:'json'})).size,0)
 await page.keyboard.down('Control');await page.keyboard.press('z');await page.keyboard.up('Control')
 await f.waitForFunction(()=>document.querySelector('.unified-grid').shadowRoot.querySelector('.cm-content').textContent.includes('Before'))
 assert.match(await gridText(),/9007199254740993/)
 console.log('PASS clear pasted JSON, clear selection and search, persist empty draft, undo exact integer')
 await f.click('.new')
 const wide=JSON.stringify([Object.fromEntries(Array.from({length:45},(_,i)=>['column_'+i,i]))])
 await paste(wide)
 await f.waitForFunction(()=>{const root=document.querySelector('.unified-grid')?.shadowRoot.querySelector('.jg-grid-root');return root&&root.scrollWidth>root.clientWidth+150})
 const wheel=delta=>f.$eval('.unified-grid >>> .jg-grid-root',(el,dx)=>{
   el.dispatchEvent(new WheelEvent('wheel',{deltaX:dx,bubbles:true,cancelable:true}))
   return el.scrollLeft
 },delta)
 assert.ok(await wheel(150)>0)
 assert.equal(await wheel(-150),0)
 await f.click('.json-csv')
 await f.waitForFunction(()=>window.saved.length===1)
 const csv=await f.evaluate(()=>new TextDecoder().decode(Uint8Array.from(window.saved[0].bytes)))
 assert.match(csv,/column_0,column_1/)
 await f.click('.download')
 await f.waitForFunction(()=>window.saved.length===2)
 const raw=await f.evaluate(()=>new TextDecoder().decode(Uint8Array.from(window.saved[1].bytes)))
 assert.deepEqual(JSON.parse(raw),JSON.parse(wide))
 await f.evaluate(()=>window.saved.length=0)
 await f.click('.show-filter')
 await f.waitForSelector('.filter-bar textarea',{visible:true})
 await f.click('.run-filter')
 await f.waitForFunction(()=>document.querySelector('.tab .chosen')?.textContent.includes('筛选结果'))
 await f.waitForSelector('.unified-grid >>> .cm-content')
 assert.match(await gridText(),/column_44/)
 await f.click('.toggle-view')
 await f.waitForSelector('article tbody tr')
 await f.waitForSelector('section[aria-busy=false]')
 await f.click('.toggle-view')
 await f.waitForSelector('.unified-grid >>> .cm-content')
 assert.match(await gridText(),/column_44/)
 console.log('PASS merged toolbar CSV, raw export, filter result tab, paging and grid return')
 await f.click('.tab:first-child button')
 assert.match(await gridText(),/Before/)
 await f.click('.new')
 await emptyGrid()
 const openSample=async size=>f.$eval('.unified-grid >>> input[type=file]',(input,n)=>{
   const data=new DataTransfer()
   data.items.add(new File([JSON.stringify({fileContent:'a'.repeat(n)})],'sample.json',{type:'application/json'}))
   input.files=data.files
   input.dispatchEvent(new Event('change',{bubbles:true}))
 },size)
 await openSample(20)
 await f.waitForSelector(gridRoot+'.source-file')
 assert.match(await gridText(),/fileContent/)
 await f.click(clearGrid)
 await emptyGrid()
 await f.click(gridRoot+'button[aria-label="撤销"]')
 assert.match(await gridText(),/fileContent/)
 await f.click('.toggle-view')
 await f.waitForSelector('article tbody tr')
 await f.waitForSelector('section[aria-busy=false]')
 await f.click('section .clear-document')
 assert.equal(await f.$eval('textarea[aria-label="JSON 源码"]',e=>e.value),'')
 assert.equal(await f.$('article tbody tr'),null)
 await f.click('section button[title="返回网格"]')
 await emptyGrid()
 await paste('{"unfinished":')
 await f.waitForSelector(gridRoot+'.parse-error')
 await f.click(clearGrid)
 await emptyGrid()
 await openSample(1024*1024+32)
 await f.waitForSelector('textarea[aria-label="JSON 开头预览"]',{timeout:15000})
 await f.waitForSelector('section[aria-busy=false]')
 await f.click('section .clear-document')
 await f.waitForSelector('.clear-preview[open]')
 await f.click('.clear-preview button:first-of-type')
 assert.ok(await f.$('textarea[aria-label="JSON 开头预览"]'))
 await f.click('section .clear-document')
 await f.click('.confirm-clear')
 await emptyGrid()
 await f.click('.tab:first-child button')
 assert.match(await gridText(),/Before/)
 console.log('PASS clear file, paging, invalid JSON, large preview cancel/confirm and tab isolation')
 console.log('PASS automatic paste formatting, grid edit/undo, independent tabs, both horizontal wheel directions')
 const show=async id=>{
   await f.$eval('[data-tool="'+id+'"]',el=>el.click())
   await f.waitForFunction(id=>document.querySelector('#data-tools').shadowRoot?.querySelector('#tool-'+id+':not([hidden])')?.childElementCount||document.querySelector('[role=alert]')?.innerText.includes('打开工具失败'),{},id)
   const alert=await f.evaluate(()=>document.querySelector('[role=alert]')?.textContent)
   if(alert?.includes('打开工具失败'))throw Error(id+' '+alert)
   console.log('PASS mount',id)
 }
 for(const id of ids.filter(id=>!['markdown','drawboard','diagrams','invoice','printtools'].includes(id)))await show(id)
 const read=selector=>f.evaluate(sel=>{
   const el=document.querySelector('#data-tools').shadowRoot.querySelector(sel)
   return el.value??el.textContent
 },selector)
 const send=(selector,value)=>f.evaluate((sel,value)=>{
   const el=document.querySelector('#data-tools').shadowRoot.querySelector(sel)
   if(value===undefined)el.click()
   else{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))}
 },selector,value)
 await show('xml')
 await send('#xml-sample');await send('#xml-format')
 assert.match(await read('#xml-editor'),/</)
 await show('escape')
 await send('#escape-input','中文😀')
 await send('#escape-encode')
 assert.match(await read('#escape-output'),/%u4E2D/i)
 await send('#escape-reuse');await send('#escape-decode')
 assert.equal(await read('#escape-output'),'中文😀')
 await show('jsondiff')
 await send('#diff-left','{"id":9007199254740992}')
 await send('#diff-right','{"id":9007199254740993}')
 await send('#diff-run')
 assert.match(await read('#diff-result'),/9007199254740993/)
 await show('csvcompare')
 await f.evaluate(()=>{
   const root=document.querySelector('#data-tools').shadowRoot
   for(const side of ['a','b']){
     const el=root.querySelector('#cmp-file-'+side)
     const dt=new DataTransfer()
     dt.items.add(new File(['id,seq,city\n1,2,',side==='a'?'杭州':'上海'],'sample.csv'))
     el.files=dt.files
     el.dispatchEvent(new Event('change'))
   }
 })
 await f.waitForFunction(()=>!document.querySelector('#data-tools').shadowRoot.querySelector('#cmp-run').disabled)
 await send('#cmp-keys','id,seq');await send('#cmp-run')
 assert.match(await read('#cmp-result'),/修改/)
 await show('import')
 await send('#import-source','[{"id":9007199254740993}]');await send('#import-run')
 assert.match(await read('#import-sql'),/9007199254740993/)
 await show('quicksheet')
 await send('#sheet-insert',"INSERT INTO demo(id,name) VALUES (1,'张三')")
 await send('#sheet-parse-insert')
 assert.match(await read('#sheet-sql'),/CREATE TABLE/i)
 await show('validation')
 await send('#val-connection','test')
 await send('#val-table','public.orders')
 await send('#val-columns','id')
 await send('#val-run')
 await f.waitForFunction(()=>document.querySelector('#data-tools').shadowRoot.querySelector('#val-result table'))
 assert.match(await read('#val-result'),/空值检查/)
 await show('home')
 await send('#home-refresh')
 await f.waitForFunction(()=>document.querySelector('#data-tools').shadowRoot.querySelector('.home-test'))
 await send('.home-test')
 assert.match(await read('.home-count'),/5/)
 const queries=await f.evaluate(()=>window.queries)
 assert.ok(queries.length>=2&&queries.every(q=>q.sql.startsWith('SELECT ')&&q.maxRows===500&&q.connectionId==='test'))
 await show('validation')
 await send('#val-source','[{"id":1},{"id":1}]')
 await send('#val-offline-run')
 assert.match(await read('#val-offline-result'),/重复/)
 await show('settings')
 await send('#set-theme')
 assert.equal(await f.evaluate(()=>document.documentElement.dataset.theme),'dark')
 await send('#set-clear');await send('#set-clear')
 assert.equal(await f.evaluate(()=>document.documentElement.dataset.theme),'light')
 await show('dbfstudio')
 await f.waitForSelector('#data-tools >>> #tool-dbfstudio >>> .stage.is-ready')
 await f.click('#data-tools >>> #tool-dbfstudio >>> #sampleRow button')
 await f.waitForSelector('#data-tools >>> #tool-dbfstudio >>> #gridBody tr[data-row]')
 const dbf='#data-tools >>> #tool-dbfstudio >>> '
 const runtime={}
 installGbk(runtime);installDbf(runtime)
 const fields=['FIRST','HIDDEN','LAST'].map(name=>({name,type:'C',length:12}))
 const bytes=runtime.DBF.buildDbf({fields,rows:Array.from({length:5002},(_,i)=>['A'+i,'NO'+i,'Z'+i]),encoding:'gbk',deleted:Array.from({length:5002},(_,i)=>i===1)}).bytes
 for(const file of ['first.dbf','second.dbf']){
   const path=join(side.directory,file)
   await fs.writeFile(path,bytes)
   const connected=await side.invoke('connection/connect',{connection:{id:'same',external_config:{source:'file',file:path}}})
   assert.equal(connected.success,true)
   await f.evaluate(()=>{
     window.receive({connectionId:'same',providerId:'com.cctoolbox.jsongrid.dbf'})
   })
   await f.waitForFunction(name=>document.querySelector('#data-tools').shadowRoot.querySelector('.dbf-studio-host').shadowRoot.querySelector('#fileName').textContent===name,{},file)
 }
 await f.click(dbf+'#columnsBtn')
 await f.evaluate(()=>{
   const root=document.querySelector('#data-tools').shadowRoot.querySelector('.dbf-studio-host').shadowRoot
   Array.from(root.querySelectorAll('#menuRoot .menu-item')).find(el=>el.firstElementChild.textContent==='HIDDEN').click()
 })
 let exported=0
 for(const format of ['csv','json','sql','html','markdown','xlsx','dbf','txt']){
   await f.click(dbf+'#exportBtn')
   await f.select(dbf+'#modalRoot .form-grid:first-child .form-row:first-child select',format)
   await f.click(dbf+'#modalRoot .modal-foot button.primary')
   await f.waitForFunction(n=>window.saved.length===n,{},++exported)
   const saved=await f.evaluate(()=>window.saved.at(-1))
   assert.ok(saved.size>0&&saved.size===saved.bytes.length,format)
   const buffer=Buffer.from(saved.bytes)
   if(format==='dbf'){
     const header=runtime.DBF.parseHeader(buffer)
     assert.equal(header.recordCount,5001)
     assert.deepEqual(header.fields.map(v=>v.name),['FIRST','LAST'])
   }
   assert.ok(buffer.includes('A5001')&&buffer.includes('Z5001'),format+' missing last row')
   assert.ok(!buffer.includes('NO5001'),format+' exported hidden column')
   if(format==='json')assert.equal(JSON.parse(buffer.toString().replace(/^\uFEFF/,'')).length,5001)
   console.log('PASS DBF',format,saved.size)
 }

 await show('dataconvert')
 const converter=await (await f.waitForSelector('#data-tools >>> .cc-dataconvert-frame')).contentFrame()
 await converter.waitForSelector('#navQuery')
 await converter.waitForFunction(()=>!!document.querySelector('#inputText + .CodeMirror')?.CodeMirror)
 await converter.evaluate(()=>{
   enterConvertPair(null,'json','yaml')
   inputEditor.setValue('{"team":"CC","count":3}')
   document.querySelector('#convertBtn').click()
 })
 await converter.waitForFunction(()=>outputEditor.getValue().includes('team: CC'))
 assert.match(await converter.evaluate(()=>outputEditor.getValue()),/count: 3/)
 await converter.evaluate(()=>{
   document.querySelector('#navCsv').click()
   csvSrcEditor.setValue('name,count\nalpha,3\nbeta,5')
   document.querySelector('#csvParse').click()
 })
 await converter.waitForFunction(()=>document.querySelector('#csvGridWrap').textContent.includes('beta'))
 for(const nav of ['navConvert','navCompare','navJson','navSql','navImage','navEscape','navUrl','navBytes','navChart','navTime','navQr','navCodegen','navSheet','navCsv','navStats','navDataSql','navQuery']){
   await converter.$eval('#'+nav,el=>el.click())
 }
 console.log('PASS DBF sample, grid and 17 converter navigation targets')
 await f.evaluate(()=>window.flush())
 assert.deepEqual(errors,[])
}finally{await browser.close();await side.close()}
