import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {startSidecar} from './scripts/json-test-support.mjs'
import AdmZip from 'adm-zip'
import {openTestBrowser} from './scripts/browser-test-support.mjs'
import {samplePrintPdf} from './scripts/print-test-fixtures.mjs'
const archive=new AdmZip('dist/cc-cr-preview.dbxp')
const browser=await openTestBrowser()
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
process.env.CC_CR_NO_SPOOL='1'
const saved=[],calls=[]
const side=await startSidecar()
const errors=[]
try{
 const page=await browser.newPage()
 await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
 await page.exposeFunction('save',async (meta,data)=>{saved.push({...meta,data:Buffer.from(data,'base64')});return {saved:true}})
 await page.exposeFunction('invoke',async(m,p)=>{
   calls.push(m)
   if(m==='invoice/printers')return {printers:[{name:'TEST_READY',isDefault:true}]}
   if(m==='invoice/print')assert.equal(p.settings.printer,'TEST_READY')
   return side.invoke(m,p)
 })
 page.setDefaultTimeout(18000)
 await page.setViewport({width:1480,height:950})
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,120))})
 const origin='http://dbx-plugin.localhost'
 const csp=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' http://dbx-plugin.localhost; style-src 'unsafe-inline' http://dbx-plugin.localhost; img-src data: blob: http://dbx-plugin.localhost; font-src data: http://dbx-plugin.localhost; connect-src 'none'; worker-src 'none'">`
 const boot=`<script>
 const store=new Map()
 window.saved=[]
 window.dbxPlugin={saveFile:(meta,b)=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return window.save(meta,btoa(s))},locale:'zh-CN',ready:Promise.resolve(),capabilities:{storage:true,connectionsApi:true,dataApi:true,fileTransfer:{beginSave:true}},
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

 const frame=f
 async function show(id){
   await f.$eval('[data-tool="'+id+'"]',e=>e.click())
   await f.waitForSelector('#data-tools >>> #tool-'+id+':not([hidden])')
 }
 const click=id=>f.click('#data-tools >>> #inv-'+id)
 const waitFor=(id,part)=>f.waitForFunction((id,part)=>document.querySelector('#data-tools').shadowRoot.querySelector('#inv-'+id)?.textContent.includes(part),{},id,part)
 await show('invoice')
 await waitFor('printer','TEST_READY')
 await f.$eval('#data-tools >>> #inv-files',(el,data)=>{
   const dt=new DataTransfer()
   dt.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'invoice.pdf',{type:'application/pdf'}))
   el.files=dt.files
   el.dispatchEvent(new Event('change'))
 },samplePrintPdf(3).toString('base64'))
 await waitFor('count','共 1 个')
 await click('preview')
 await f.waitForFunction(()=>document.querySelector('#data-tools').shadowRoot.querySelector('#inv-preview-area img')?.naturalWidth>0)
 await click('export')
 await waitFor('hint','已导出')
 assert.equal(saved.at(-1).data.subarray(0,5).toString(),'%PDF-')
 await click('print')
 assert.ok(!calls.includes('invoice/print'))
 await click('back')
 await click('print')
 await click('submit')
 await waitFor('job-message','模拟输出完成')
 assert.equal(calls.filter(m=>m==='invoice/print').length,1)
 console.log('PASS invoice preview PDF, confirmation and simulated queue')
 await show('printtools')
 await frame.waitForSelector('#data-tools >>> .cc-print-tools .tab-item')
  assert.equal(await frame.$$eval('#data-tools >>> .cc-print-tools .tab-item', tabs => tabs.map(tab => tab.textContent.trim()).join(',')), '发票,车票,证件');
  await frame.evaluate(encoded => {
    const input = document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools input[type=file]');
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(encoded), char => char.charCodeAt(0))], 'sample.pdf', { type: 'application/pdf' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }, samplePrintPdf().toString('base64'));
  await frame.waitForFunction(() => document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools .app-footer .status-info')?.textContent.includes('2 张'));
  assert.equal(await frame.$eval('#data-tools >>> .cc-print-tools .fi-status',el=>el.textContent.trim()),'可拖动排序');
  await frame.click('#data-tools >>> .cc-print-tools .app-footer .lp-btn-outline-blue');
  await frame.waitForFunction(() => document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools .el-message')?.textContent.includes('已导出'));
  assert.equal(saved.at(-1).data.subarray(0, 5).toString(), '%PDF-');
  assert.ok(saved.at(-1).fileName.endsWith('.pdf'));
  await frame.click('#data-tools >>> .cc-print-tools .tab-item:nth-child(2)');
  assert.match(await frame.$eval('#data-tools >>> .cc-print-tools .status-info', el => el.textContent), /0 张/);
  await frame.click('#data-tools >>> .cc-print-tools .tab-item:nth-child(3)');
  await frame.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1a389c';
    ctx.fillRect(0, 0, 320, 160);
    const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([image], 'sample-card.png', { type: 'image/png' }));
    const input = document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  });
  await frame.waitForSelector('#data-tools >>> .cc-print-tools .pe-confirm');
  await frame.click('#data-tools >>> .cc-print-tools .pe-confirm');
  await frame.waitForSelector('#data-tools >>> .cc-print-tools .tag-edited');
  await f.click('[data-tool=json]');
  assert.equal(await frame.$eval('#data-tools >>> #tool-printtools', el => el.hidden), true);
  await show('printtools');
  await frame.click('#data-tools >>> .cc-print-tools .tab-item:nth-child(1)');
  assert.match(await frame.$eval('#data-tools >>> .cc-print-tools .status-info', el => el.textContent), /2 张/);
  console.log('PASS merged print workspace renders local PDF, exports PDF, isolates categories and corrects card images');

  const setPrintColor = color => frame.evaluate(text => {
    [...document.querySelector('#data-tools').shadowRoot.querySelectorAll('.cc-print-tools .el-radio-button')]
      .find(label => label.textContent.trim() === text).click();
  }, color);
  await setPrintColor('黑白');
  await frame.evaluate(() => {
    const rows = [...document.querySelector('#data-tools').shadowRoot.querySelectorAll('.cc-print-tools .setting-row')];
    const input = rows.find(row => row.querySelector('.sr-label')?.textContent === '份数').querySelector('input');
    input.focus();
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();
  });
  await frame.waitForFunction(() => /2\s*份/.test(document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools .status-info').textContent));
  const exportsBefore = saved.length;
  await frame.click('#data-tools >>> .cc-print-tools .app-footer .lp-btn-seal');
  for (let retry = 0; saved.length === exportsBefore && retry < 100; retry++) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(saved.length, exportsBefore + 1);
  const printPdf = saved.at(-1).data;
  assert.equal(printPdf.subarray(0, 5).toString(), '%PDF-');
  await setPrintColor('彩色');
  await frame.click('#data-tools >>> .cc-print-tools .tab-item:nth-child(2)');
  const importPrintPdf = (filename, bytes) => frame.evaluate((name, encoded) => {
    const transfer = new DataTransfer();
    const data = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    transfer.items.add(new File([data], name, { type: 'application/pdf' }));
    const input = document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }, filename, bytes.toString('base64'));
  await importPrintPdf('copies.pdf', printPdf);
  await frame.waitForFunction(() => document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools .status-info')?.textContent.includes('4 张'));
  await frame.waitForFunction(() => {
    const canvas = document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools .page-wrapper:not(.page-off) canvas');
    if (!canvas || canvas.width <= 1) return false;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = false;
    for (let at = 0; at < pixels.length; at += 4) {
      if (pixels[at] !== pixels[at + 1] || pixels[at + 1] !== pixels[at + 2]) return false;
      if (pixels[at] < 220 && pixels[at + 3] > 250) painted = true;
    }
    return painted;
  });
  await importPrintPdf('large.pdf', samplePrintPdf(61));
  await frame.waitForFunction(() => document.querySelector('#data-tools').shadowRoot.querySelector('.cc-print-tools .status-info')?.textContent.includes('65 张'));
  assert.equal(await frame.$$eval('#data-tools >>> .cc-print-tools .page-canvas', canvases => canvases.filter(canvas => canvas.width > 1).length), 1);
 assert.ok(calls.includes('invoice/warp')&&calls.includes('invoice/layout')&&calls.includes('invoice/raster'))
 assert.ok(calls.filter(m=>m==='invoice/export').length>=3)
 assert.deepEqual(errors,[])
 console.log('PASS native ticket calls, BW re-import, multi-copy PDF and 61-page preview')
 await frame.evaluate(()=>window.flush())
}finally{await browser.close();await side.close()}
