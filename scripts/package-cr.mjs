import AdmZip from 'adm-zip'
import {readFileSync as read, mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const base=JSON.parse(read('manifest.json'))
// v0.6.22 advertises host API 1.3.0. v0.6.23 is the first compatible version.
base.engines.dbx='>=0.6.23'
const framed=process.argv.includes('--framed')
if(framed)base.entrypoints.backend.transport='stdio-framed'
const id=base.id+'.preview'
const version=read('native/Cargo.toml','utf8').match(/^version = "(.+)"$/m)[1]
const label='CC 工具箱 · C-R 预览'
const workbench=id+'.workbench'
const manifest={
  manifest_version:1,id,version,name:label,icon:base.icon,publisher:base.publisher,
  description:'隔离样机，支持 JSON、CSV 与双栏文本，使用独立草稿。',
  permissions:['host.storage','host.filesystem'],engines:base.engines,
  entrypoints:{...base.entrypoints,backend:{...base.entrypoints.backend,executable:'bin/win-x64/cc-toolbox.exe'}},
  contributions:[
    {type:'workbench',id:workbench,label,icon:base.icon},
    {type:'command',id:id+'.open',label,icon:base.icon,action:{type:'open-workbench',workbench}},
    {type:'menus',id:id+'.menus',items:[{location:'commandPalette',command:id+'.open',group:'primary',order:121}]}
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
put(manifest.entrypoints.backend.executable,read((framed?'dist/cr-framed':'native/target')+'/release/cc-toolbox.exe'))
const html=read('workbench/dist/index.html','utf8')
for(const [,asset] of html.matchAll(/(?:src|href)="\.\/(assets\/[\w.-]+)"/g))put('ui/'+asset,read('workbench/dist/'+asset))
put('ui/index.html',Buffer.from(html))
put('checksums.json',Buffer.from(JSON.stringify({algorithm:'sha256',files})))
mkdirSync('dist',{recursive:true})
zip.writeZip('dist/cc-cr-'+(framed?'framed':'preview')+'.dbxp')
console.log('Unsigned test build',id,version)
