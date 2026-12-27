// Validate the capture set from the two isolated DBX desktop profiles.
// No user paths, window content, usernames or connection metadata are exported.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const csv = Buffer.from('id,name,city,valid\n'+'100023,example,hangzhou,false\n'.repeat(1_000_000))
const expectedCSV = digest(csv)
const report = {version:'0.3.0-alpha.3',csvBytes:csv.length,csvSha256:expectedCSV,hosts:[]}

function samples(values) {
  assert.equal(values.length,20)
  assert(values.every(v=>Number.isFinite(v)&&v>=0))
  const sorted=values.slice().sort((a,b)=>a-b)
  return {n:values.length,p95:sorted[18],max:sorted[19],ms:values}
}

for(const [release,version,exeHash] of [
  ['0.6.23','0.6.23','132c43c6e0e439d3094c889a468d9394b7b35707a9442afaad681a23dc3f942f'],
  ['0.6.84','0.6.84-beta.20261221.2','ee672a5c00dd9db795fe91c6caafb0226a10738058decfbe92a214ab3efc3430']
]){
  const dir=join('dist/cr-desktop',release)
  const read=name=>fs.readFileSync(join(dir,name))
  const lines=name=>read(name+'.jsonl').toString().trim().split(/\r?\n/).map(JSON.parse)
  assert.equal(digest(read('DBX.exe')),exeHash)
  assert.equal(digest(read('verified-million.csv')),expectedCSV)
  const {timings,cancel,first}=JSON.parse(read('interaction.json'))
  const {measurements,tabs,ratio}=JSON.parse(read('large.json'))
  assert.deepEqual(measurements.map(v=>v.mib),[21,64])
  assert.equal(tabs,50)
  const runs={}
  for(const type of ['cold','warm']){
    const rows=lines(type)
    runs[type]={menu:samples(rows.map(r=>r[0])),editor:samples(rows.map(r=>r[1]))}
  }
  const resources=lines('resources')
  assert.equal(resources.length,11)
  const begin=resources[1],end=resources.at(-1)
  assert.equal(begin.label,'round1')
  assert.equal(end.label,'round10')
  const growth=end.bytes/begin.bytes-1
  const switching=samples(timings)
  assert(runs.cold.menu.p95<=300 && switching.p95<=100 && cancel<=500)
  assert(growth<=0.15 && end.native<=begin.native && end.count<=begin.count)
  report.hosts.push({release,version,exeHash,...runs,switching,cancelMs:cancel,
    csvFirstMs:first,measurements,tabs,ratio,growth,resources})
  console.log(version,'PASS',runs.cold.menu.p95,runs.warm.menu.p95,switching.p95,cancel,growth)
}
fs.writeFileSync('docs/route-cr-desktop-results.json',JSON.stringify(report,null,2)+'\n')
