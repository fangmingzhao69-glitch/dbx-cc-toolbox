import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {startSidecar} from './scripts/json-test-support.mjs'
import installSamples from './ui/tools/dbfstudio/samples.js'
process.env.CC_JSON_SIDECAR_EXE=resolve('native/target/release/cc-toolbox.exe')
const sample='{"金额":9007199254740993,"金额":1.200,"客户":"张三😀"}'
const profile=process.argv[3]||'c5-rollback'
assert.match(profile,/^c5-[a-zA-Z0-9-]+$/)
const root=process.argv[2]==='seed'?resolve('dist/cr-desktop/0.6.84',profile,'plugin-data/com.cctoolbox.jsongrid'):await fs.mkdtemp(join(tmpdir(),'cc-cr-migrate-'))
const save=async(name,value)=>{const path=join(root,name);await fs.mkdir(join(path,'..'),{recursive:true});await fs.writeFile(path,JSON.stringify(value),{flag:'wx'})}
const data={};installSamples(data)
await save('json-workbench/session.json',{activeId:'tab-2',tabs:[{id:'tab-1',title:'订单一',text:'[1,2,3]',splitRatio:38},{id:'tab-2',title:'旧版订单',text:sample,splitRatio:63,editorSelection:[1,4],filterCode:'return data;'}]})
await save('ui-storage.json',{'cc-toolbox-theme':'dark','cc-toolbox-tool':'json','cc-toolbox-invoice-templates':[{name:'旧模板',fields:{layout:4}}],'cc-toolbox-spliteditor':{version:1,left:{text:'左栏'},right:{text:'右栏'},ratio:58,sync:true}})
await save('markdown-editor/session.json',{tabs:[{id:'new-test.md',title:'旧笔记',content:'# 旧笔记',isDirty:true}],activeTabId:'new-test.md'})
await save('markdown-editor/settings.json',{startupBehavior:'restore'})
const file=join(root,'demo.dbf')
await fs.writeFile(file,Buffer.from(data.DBF_SAMPLES['S68.DBF'].b64,'base64'),{flag:'wx'})
await save('dbf-connections.json',{demo:{source:'file',file,encoding:'gbk',allow_write:true}})
await save('markdown-editor/chosen-paths.json',{[join(root,'demo.md')]:'document',[join(root,'old.pdf')]:'export'})
if(process.argv[2]==='seed'){console.log('Test profile seeded');process.exit(0)}
const open=()=>startSidecar({testDirectory:root})
let proc
try{
  const originals=await Promise.all(['json-workbench/session.json','ui-storage.json','markdown-editor/session.json','markdown-editor/settings.json','markdown-editor/chosen-paths.json','dbf-connections.json'].map(async name=>[name,await fs.readFile(join(root,name))]))
  await fs.mkdir(join(root,'cr/import-incomplete'),{recursive:true})
  proc=await open()
  const m=await proc.invoke('cr/migration')
  assert.equal(m.active,'json_0000000000000001')
  assert.deepEqual(m.tabs.map(t=>t.ratio),[38,63,58])
  assert.equal((await proc.invoke('cr/legacyView',{name:m.active})).code,'return data;')
  const read=async(name,rev=1)=>Buffer.from(await proc.invoke('cr/read',{name,rev,offset:0}),'base64').toString()
  assert.equal(await read(m.active),sample)
  assert.equal(await read('left'),'左栏')
  assert.equal(await read('right'),'右栏')
  const db=await proc.invoke('dbf/info',{connectionId:'demo'})
  assert.equal(db.allowWrite,false);assert.equal(db.encoding,'gbk')
  const md=(await proc.invoke('markdown/app/dataDir')).dir
  assert.ok((await proc.invoke('markdown/fs/read',{path:join(md,'session.json')})).content.includes('旧笔记'))
  assert.deepEqual(JSON.parse(await fs.readFile(join(md,'chosen-paths.json'))),{[join(root,'demo.md')]:'document'})
  await proc.invoke('cr/checkpoint',{name:m.active,rev:1,id:7,text:'{"changed":true}'})
  await proc.close();proc=await open()
  assert.equal(await read(m.active,2),'{"changed":true}')
  for(const [name,bytes] of originals)assert.ok((await fs.readFile(join(root,name))).equals(bytes))
  console.log('PASS C5 migration, restart, read-only DBF, grants, Markdown, original files unchanged')
}finally{await proc?.close();await fs.rm(root,{recursive:true,force:true})}
