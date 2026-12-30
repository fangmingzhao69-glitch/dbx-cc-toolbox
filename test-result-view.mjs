import assert from 'node:assert/strict'
import AdmZip from 'adm-zip'
import {openTestBrowser} from './scripts/browser-test-support.mjs'
const z=new AdmZip('dist/cc-cr-preview.dbxp')
const id=JSON.parse(z.readFile('manifest.json')).contributions.find(c=>c.type==='result-view').id
const browser=await openTestBrowser()
try{
 const p=await browser.newPage()
 await p.setRequestInterception(true)
 p.on('request',r=>{
  const path='ui'+new URL(r.url()).pathname
  let body=z.readFile(path)
  if(!body)return r.abort()
  if(path.endsWith('.html'))body=body.toString().replace('<head>','<head><script>window.dbxPlugin={ready:Promise.resolve(),contributionId:'+JSON.stringify(id)+',onContext:f=>window.receive=f,copy:t=>window.copied=t}</script>')
  return r.respond({body,contentType:path.endsWith('html')?'text/html':path.endsWith('css')?'text/css':'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})
 })
 await p.goto('http://dbx-plugin.localhost/index.html')
 await p.waitForSelector('.result-view')
 const raw='[{"id":9007199254740993,"data":[1,2]}]'
 await p.evaluate(raw=>window.receive({result:{columns:['id','payload'],rows:[[1,raw],[2,'{"a":1,"a":2}'],[3,null],[4,'{bad']],truncated:true}}),raw)
 assert.match(await p.$eval('tbody',e=>e.innerText),/9007199254740993/)
 await p.click('td button')
 assert.equal(await p.$$eval('tbody tr',els=>els.length),2)
 await p.click('.controls button:last-of-type')
 assert.equal(await p.evaluate(()=>window.copied),raw)
 for(const [row,re] of [['1',/重复/],['2',/NULL/],['3',/无法解析/]]){
  await p.select('[aria-label=结果行]',row)
  assert.match(await p.$eval('.viewport',e=>e.innerText),re)
 }
 await p.evaluate(()=>window.receive({result:{columns:[],rows:[]}}))
 assert.equal(await p.$('table'),null)
 console.log('PASS result view, nested data, precision, duplicate, NULL, invalid and refresh')
}finally{await browser.close()}
