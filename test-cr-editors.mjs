import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {startSidecar} from './scripts/json-test-support.mjs'
import AdmZip from 'adm-zip'
import {openTestBrowser} from './scripts/browser-test-support.mjs'
import {extname} from 'node:path'
import {tmpdir} from 'node:os'
const archive=new AdmZip('dist/cc-cr-preview.dbxp')
const browser=await openTestBrowser()
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const testDirectory=await fs.mkdtemp(join(tmpdir(),'cc-cr-editor-'))
const init=await startSidecar({testDirectory});const {dir}=await init.invoke('markdown/app/dataDir');await init.close()
const markdownPath=join(testDirectory,'demo.md')

await fs.writeFile(join(dir,'session.json'),JSON.stringify({
  activeTabId:'new-recovered.md',
  tabs:[{id:'new-recovered.md',title:'恢复样本',mode:'word',isDirty:true,content:'# 恢复样本'}]
}))
await fs.writeFile(markdownPath,'# 集成示例\r\n\r\n| A | B |\r\n|---|---|\r\n| 1 | 2 |\r\n')
const exportsByType=Object.fromEntries(['html','pdf','docx','png'].map(ext=>[ext,join(testDirectory,'sample.'+ext)]))
await fs.writeFile(join(dir,'chosen-paths.json'),JSON.stringify({[markdownPath]:'document',
  ...Object.fromEntries(Object.values(exportsByType).map(p=>[p,'export']))}))
const side=await startSidecar({testDirectory})
const saved=[]
const errors=[]
try{
 const page=await browser.newPage()
 await side.invoke('plugin/initialize',{host:{protocolVersions:[1]}})
 await page.exposeFunction('invoke',(m,p)=>{
   if(m==='markdown/fs/pickFile')return {path:markdownPath}
   if(m==='markdown/fs/pickSaveFile')return {path:exportsByType[extname(p.name).slice(1)]}
   return side.invoke(m,p)
 })
 await page.exposeFunction('readAsset',path=>{
   assert.ok(path.startsWith('tools/diagrams/runtime/drawio/'))
   const bytes=archive.readFile('ui/'+path)
   if(!bytes)throw Error('missing '+path)
   const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.xml':'text/xml','.json':'application/json'}
   return {dataBase64:bytes.toString('base64'),contentType:types[extname(path)]}
 })
 await page.exposeFunction('saveResult',(opts,bytes)=>{saved.push({...opts,data:Buffer.from(bytes)});return {saved:true}})
 page.setDefaultTimeout(5000)
 await page.setViewport({width:1480,height:950})
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,120))})
 const origin='http://dbx-plugin.localhost'
 const csp=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob: http://dbx-plugin.localhost; style-src 'unsafe-inline' blob: http://dbx-plugin.localhost; img-src data: blob: http://dbx-plugin.localhost; font-src data: http://dbx-plugin.localhost; connect-src 'none'; worker-src 'none'">`
 const boot=`<script>
 const store=new Map()
 window.saved=[]
 window.dbxPlugin={clipboard:{readImage:async()=>{const c=document.createElement('canvas');c.width=12;c.height=9;return {dataBase64:c.toDataURL().split(',')[1],contentType:'image/png'}}},readAsset:window.readAsset,saveFile:(opts,bytes)=>saveResult(opts,Array.from(bytes)),locale:'zh-CN',ready:Promise.resolve(),capabilities:{storage:true,connectionsApi:true,dataApi:true,fileTransfer:{beginSave:true}},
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
   if(!data){errors.push('missing '+name);return r.abort()}
   if(name==='ui/index.html')data=data.toString().replace('<head>','<head>'+csp+boot)
   return r.respond({headers:{'Access-Control-Allow-Origin':'*'},body:data,contentType:(name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript')+';charset=utf-8'})
 })
 await page.setContent('<iframe sandbox="allow-scripts" width="1440" height="920" src="'+origin+'/index.html"></iframe>')
 const f=page.frames()[1]
 await f.waitForSelector('section[aria-busy=false]')
 assert.ok(!requests.some(n=>(n.includes('tools/')&&!n.includes('jsonworkbench/bundle/'))||n.includes('xlsx')))
 const ids=await f.$$eval('[data-tool]',buttons=>buttons.map(b=>b.dataset.tool).filter(id=>!['json','csv','split'].includes(id)))
 assert.equal(ids.length,16)
 for(const id of ['drawboard','diagrams','markdown','invoice','printtools'])assert.ok(ids.includes(id))
 const show=async id=>{
   await f.$eval('[data-tool="'+id+'"]',el=>el.click())
   await f.waitForFunction(id=>document.querySelector('#data-tools').shadowRoot?.querySelector('#tool-'+id+':not([hidden])')?.childElementCount||document.querySelector('[role=alert]')?.innerText.includes('打开工具失败'),{},id)
   const alert=await f.evaluate(()=>document.querySelector('[role=alert]')?.textContent)
   if(alert?.includes('打开工具失败'))throw Error(id+' '+alert)
   console.log('PASS mount',id)
 }

  const frame=f
  await show('drawboard')
  const canvas=await frame.waitForSelector('#data-tools >>> #draw-canvas')
  const box=await canvas.boundingBox()
  await page.mouse.move(box.x+20,box.y+20)
  await page.mouse.down()
  await page.mouse.move(box.x+100,box.y+75,{steps:8})
  await page.mouse.up()
  await frame.click('#data-tools >>> #draw-save')
  for(let n=0;n<50&&!saved.length;n++)await new Promise(r=>setTimeout(r,50))
  assert.equal(saved[0].data.subarray(0,4).toString('hex'),'89504e47')
  await show('markdown')
  const markdownHost=await frame.waitForSelector('#data-tools >>> #tool-markdown iframe')
  const markdown = await markdownHost.contentFrame();
  await markdown.waitForSelector('.titlebar .menu-trigger');
  await markdown.waitForFunction(()=>document.querySelector('.ProseMirror h1')?.textContent==='恢复样本')
  await markdown.evaluate(() => document.querySelector('.titlebar .menu-trigger').click());
  await markdown.evaluate(() => [...document.querySelectorAll('.dropdown-menu button')]
    .find(button => button.textContent.includes('打开文件…')).click());
  await markdown.waitForFunction(() => document.querySelector('.ProseMirror h1')?.textContent === '集成示例');
  await markdown.click('[title="插入图片"]')
  await markdown.click('.image-dialog__clipboard button')
  await markdown.waitForFunction(()=>document.querySelector('.dropzone__preview')?.naturalWidth===12)
  await markdown.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.innerText==='取消').click())
  console.log('PASS Markdown clipboard image via fixture')
  const enterEdit = await markdown.$('.ProseMirror h1');
  await enterEdit.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' updated');
  await page.keyboard.down('Control');
  await page.keyboard.press('s');
  await page.keyboard.up('Control');
  for (let count = 0; !(await fs.readFile(markdownPath,'utf8')).includes('updated') && count < 100; count++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  const editedMarkdown = (await fs.readFile(markdownPath,'utf8'));
  assert.match(editedMarkdown, /示例 updated/);
  for(const [label,ext] of [['HTML','html'],['Word','docx'],['长图','png'],['PDF','pdf']]){
    await markdown.evaluate(()=>document.querySelector('.titlebar .menu-trigger').click())
    await markdown.evaluate(label=>[...document.querySelectorAll('.dropdown-menu button')].find(b=>b.textContent.includes('导出为'+(label==='长图'?'':' ')+label)).click(),label)
    const out=exportsByType[ext]
    for(let i=0;i<250&&!await fs.stat(out).catch(()=>undefined);i++)await new Promise(resolve=>setTimeout(resolve,50))
    const bytes=await fs.readFile(out)
    if(ext==='html')assert.match(bytes.toString(),/updated/)
    if(ext==='docx')assert.match(new AdmZip(bytes).readAsText('word/document.xml'),/updated/)
    if(ext==='png')assert.equal(bytes.subarray(0,4).toString('hex'),'89504e47')
    if(ext==='pdf')assert.equal(bytes.subarray(0,5).toString(),'%PDF-')
    console.log('PASS Markdown export',ext,bytes.length)
    await new Promise(resolve=>setTimeout(resolve,200))
  }
  assert.ok(editedMarkdown.includes('| A | B |\r\n|---|---|\r\n| 1 | 2 |'));
  await markdown.click('.mode-indicator');
  await markdown.waitForFunction(() => document.querySelector('.cm-content')?.textContent.includes('updated'));
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });

  await show('drawboard')
  await show('markdown')
  assert.match(await markdown.$eval('.cm-content',node=>node.textContent),/updated/)
  console.log('PASS Markdown sample, native save, rich text, source and preserved CRLF table')
  await show('diagrams')
  const drawingFrame=await frame.waitForSelector('#data-tools >>> #tool-diagrams iframe')
  const diagram = await drawingFrame.contentFrame();
  await diagram.waitForSelector('.mini-bar', { visible: true, timeout: 25000 });
  assert.ok(requests.includes('ui/tools/diagrams/runtime/drawio/js/app.min.js'),'Draw.io must use its packaged script URL')
  assert.ok(!requests.some(name=>/\.part-\d+$/.test(name)))
  const fixtureXml = '<mxfile><diagram id="smoke" name="Example"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
    '<mxCell id="2" value="CC start" style="rounded=1;whiteSpace=wrap;html=1" vertex="1" parent="1">' +
    '<mxGeometry x="30" y="30" width="120" height="50" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>';
  await diagram.evaluate(xml => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([xml], 'cc-smoke.drawio', { type: 'application/xml' }));
    const input = document.querySelector('input[type=file].hidden-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }, fixtureXml);
  await diagram.waitForFunction(() => window.__dbxDraw?.hasContent() && document.body.textContent.includes('CC start'));
  const nextOutput = async selector => {
    const previous = saved.length;
    await diagram.click(selector);
    for (let tries = 0; saved.length === previous && tries < 150; tries++) {
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.equal(saved.length, previous + 1, selector);
    return saved.at(-1);
  };
  const xmlFile = await nextOutput('.mini-bar .chip.primary');
  assert.equal(xmlFile.fileName, 'cc-smoke.drawio');
  assert.match(xmlFile.data.toString(), /<(mxfile|mxGraphModel)\b/);
  const png = await nextOutput('.mini-bar button[data-export="png"]');
  assert.equal(png.data.subarray(0, 4).toString('hex'), '89504e47');
  const svg = await nextOutput('.mini-bar button[data-export="svg"]');
  assert.match(svg.data.toString(), /<svg\b/);
  assert.equal(await diagram.evaluate(() => window.__dbxDraw.isDirty()), false);
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await diagram.waitForFunction(() => document.documentElement.dataset.dbxTheme === 'dark');
  assert.equal(await diagram.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-background').trim()), '#0f1f14');
  await frame.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await show('drawboard');
  await show('diagrams');
  assert.ok(await diagram.evaluate(() => document.body.textContent.includes('CC start')));
  await diagram.evaluate(() => {
    const ui = window.__dbxUi;
    ui.setMathEnabled(true);
    const graph = ui.editor.graph;
    const model = graph.getModel();
    model.setValue(model.getCell('2'), '\\(x^2\\)');
    graph.refresh();
  });
  await diagram.waitForFunction(() => document.querySelector('.geDiagramContainer mjx-container svg'), { timeout: 20000 });
  await diagram.evaluate(() => window.__dbxUi.actions.get('exit').funct());
  await diagram.waitForSelector('[role=alertdialog]', { visible: true });
  await diagram.click('[role=alertdialog] button:first-of-type');
  await diagram.waitForSelector('[role=alertdialog]', { hidden: true });
  assert.equal(await frame.$eval('#data-tools >>> #tool-diagrams', panel => panel.hidden), false);
  await diagram.evaluate(() => window.__dbxUi.actions.get('exit').funct());
  await diagram.waitForSelector('[role=alertdialog]', { visible: true });
  await diagram.click('[role=alertdialog] button:nth-of-type(2)');
  await frame.waitForFunction(() => !document.querySelector('#data-tools').shadowRoot.querySelector('#tool-diagrams iframe'));
  assert.equal(await frame.$eval('#data-tools >>> #tool-drawboard', panel => panel.hidden), false);
  console.log('PASS draw.io boots offline, imports editable XML, saves .drawio, exports PNG and SVG, and follows toolbox theme');
  console.log('PASS offline TeX rendering and exit confirmation in the drawing editor');


  await frame.evaluate(()=>window.flush())
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  await side.close()
  await fs.rm(testDirectory,{recursive:true,force:true})
}
