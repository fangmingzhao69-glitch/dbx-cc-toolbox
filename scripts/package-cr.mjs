import AdmZip from 'adm-zip'
import {readFileSync as read, mkdirSync,readdirSync,existsSync,copyFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {createHash} from 'node:crypto'
import {prepareDrawScript} from '../vendor/dbx-draw/src/prepare-draw-script.js'
const base=JSON.parse(read('manifest.json'))
// v0.6.22 advertises host API 1.3.0. v0.6.23 is the first compatible version.
const compat=process.argv.includes('--compat')
base.engines.dbx=compat?'>=0.6.23':'>=0.6.54'
if(compat)base.permissions=base.permissions.filter(p=>p!=='host.connections:read')
const framed=process.argv.includes('--framed')
if(framed)base.entrypoints.backend.transport='stdio-framed'
const id=base.id+'.preview'
const version=read('native/Cargo.toml','utf8').match(/^version = "(.+)"$/m)[1]
const label='CC 工具箱 · C-R 预览'
const workbench=id+'.workbench'
const manifest={
  manifest_version:1,id,version,name:label,icon:base.icon,publisher:base.publisher,
  description:'20 项工具独立预览，支持 JSON、CSV、DBF、XML、格式转换、Markdown、离线绘图、发票与票据排版。',
  permissions:base.permissions,engines:base.engines,
  entrypoints:{...base.entrypoints,backend:{...base.entrypoints.backend,executable:'bin/win-x64/cc-toolbox.exe'}},
  contributions:[
    {type:'workbench',id:workbench,label,icon:base.icon},
    {type:'command',id:id+'.open',label,icon:base.icon,action:{type:'open-workbench',workbench}},
    {type:'menus',id:id+'.menus',items:[{location:'commandPalette',command:id+'.open',group:'primary',order:121}]},
    {...base.contributions.find(c=>c.type==='connection-provider'),id:id+'.dbf',workbench,database_type:'cc-dbf-preview',label:'DBF 数据文件（C-R 预览）'}
  ]
}
const zip=new AdmZip()
const files={}
function put(name,data){
  files[name]=createHash('sha256').update(data).digest('hex')
  zip.addFile(name,data)
}
put('manifest.json',Buffer.from(JSON.stringify(manifest,null,2)))
put(base.icon,read(base.icon))
put('LICENSE',read('LICENSE'))
put('licenses/dbx-plugin-sdk.txt',read('native/vendor/dbx-plugin-sdk/LICENSE'))
put('licenses/vue.txt',read('workbench/node_modules/vue/LICENSE'))
for(const license of ['rquickjs','quickjs','lodash','cargo'])put('licenses/'+license+'.txt',read('native/licenses/'+license+'.txt'))
function collect(path){
  for(const f of readdirSync(path,{withFileTypes:true})){
    const item=path+'/'+f.name
    if(item.startsWith('ui/tools/diagrams/runtime/drawio/')&&/\.js\.part-\d{4}$/.test(item))continue
    if(item==='ui/tools/diagrams/runtime/toolbox-host.js'){
      put(item,Buffer.concat([Buffer.from("document.documentElement.setAttribute('data-cc-static-bundles','');\n"),read(item)]))
      continue
    }
    if(f.isDirectory())collect(item)
    else if(f.isFile()&&!/\.map$/i.test(item)&&(!/\.md$/i.test(item)||/license|notice/i.test(item)))put(item,read(item))
  }
}
const chunks=JSON.parse(read('vendor/dbx-draw/src/drawio-bundles.json'))
for(const [name,count] of Object.entries(chunks)){
  const path='ui/tools/diagrams/runtime/drawio/'+name
  const bytes=Buffer.concat(Array.from({length:count},(_,i)=>read(path+'.part-'+String(i).padStart(4,'0'))))
  if(!bytes.length||bytes.length>32*1024*1024)throw Error('Invalid DBX script size: '+name)
  if(name==='js/app.min.js'){
    const source=prepareDrawScript(bytes.toString('utf8'))
    if(!source.includes('window.__dbxUi=new App('))throw Error('Unexpected diagram release')
    put(path,Buffer.from(source))
  }else put(path,bytes)
}
const tools=['jsonworkbench','xml','dbfstudio','jsondiff','csvcompare','escape','dataconvert','home','import','quicksheet','validation','settings','markdown','drawboard','diagrams','invoice','printtools']
let css=read('ui/styles.css','utf8')
for(const tool of tools){
  const path='ui/tools/'+tool
  collect(path)
  if(existsSync(path+'/style.css'))css+='\n'+read(path+'/style.css','utf8')
}
collect('ui/shared')
for(const file of ['js/json-document.js','js/json-grid.js','js/json-view.js','js/host-adapter.js','assets/xlsx.full.min.js']){
  put('ui/'+file,read('ui/'+file))
}
put('ui/tools/styles.js',Buffer.from('export default '+JSON.stringify(css.replaceAll(":root[data-theme='dark']",":host([data-theme='dark'])").replaceAll(':root',':host'))))
put('ui/tools/printtools/print-style.js',Buffer.from('export default '+JSON.stringify(read('ui/tools/printtools/bundle/print-tools.css','utf8'))))
const dllDir=existsSync('bin/win-x64/pdfium.dll')?'bin/win-x64':homedir()+'/.nuget/packages/docnet.core/2.6.0/runtimes/win-x64/native'
const dll=read(dllDir+'/pdfium.dll')
if(createHash('sha256').update(dll).digest('hex')!=='bca96944d731dd72877116d3472083c847fe307fc58ca39bce16cbe998c478f1')throw Error('Unexpected PDFium version')
put('bin/win-x64/pdfium.dll',dll)
put('licenses/pdfium.txt',read(dllDir+'/LICENSE'))
const target=(framed?'dist/cr-framed':'native/target')+'/release'
copyFileSync(dllDir+'/pdfium.dll',target+'/pdfium.dll')
put(manifest.entrypoints.backend.executable,read((framed?'dist/cr-framed':'native/target')+'/release/cc-toolbox.exe'))
const html=read('workbench/dist/index.html','utf8')
for(const [,asset] of html.matchAll(/(?:src|href)="\.\/(assets\/[\w.-]+)"/g))put('ui/'+asset,read('workbench/dist/'+asset))
put('ui/index.html',Buffer.from(html))
put('checksums.json',Buffer.from(JSON.stringify({algorithm:'sha256',files})))
mkdirSync('dist',{recursive:true})
zip.writeZip('dist/cc-cr-'+(framed?'framed':'preview')+(compat?'-compat':'')+'.dbxp')
console.log('Unsigned test build',id,version)
