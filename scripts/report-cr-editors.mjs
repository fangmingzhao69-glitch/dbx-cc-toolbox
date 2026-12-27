// Summarize the isolated desktop profiles. Do not overwrite the initial series
// with later warm runs, or use manual garbage collection in these samples.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const results={version:'0.3.0-alpha.5',idleSeconds:30,hosts:[]}
for(const release of ['0.6.23','0.6.84']){
  const folder=join('dist','cr-desktop',release)
  const series={}
  for(const [stage,name] of Object.entries({
    original:'c3-before-binary',binary:'c3-after-binary',
    packaged:'c3-static-initial',continuation:'c3-resource',disconnected:'unattached'
  })){
    const rounds=stage==='disconnected'
      ?readFileSync(join(folder,name+'.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse)
      :JSON.parse(readFileSync(join(folder,name+'.json'),'utf8'))
    assert.equal(rounds.length,10)
    rounds.forEach((r,i)=>{
      assert.equal(r.label,'round'+(i+1))
      assert(r.bytes>0 && r.count>=3 && r.native>0)
    })
    const first=rounds[0],last=rounds.at(-1)
    const change=(last.bytes-first.bytes)/first.bytes
    series[stage]={change,withinMemoryGoal:change<=0.15,rounds}
    console.log(release,stage,[first,last].map(r=>(r.bytes/1048576).toFixed(1)),(100*change).toFixed(2)+'%',first.native,last.native)
  }
  results.hosts.push({release,series})
}
writeFileSync('docs/route-cr-c3-memory.json',JSON.stringify(results,null,2)+'\n')
