const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sandbox=fs.mkdtempDisposableSync(path.join(process.env.WG_BETA_TMP||require('node:os').tmpdir(),'wild-relay-'));
const root=sandbox.path;
const run=require('./relay.cjs'),dir=path.join(root,'.coordination','native');
const invoke=(args,t=1000)=>run(dir,args.split(' '),t);
function put(f,s){const abs=path.join(root,'.coordination',f);fs.mkdirSync(path.dirname(abs),{recursive:true});fs.writeFileSync(abs,s);}
fs.mkdirSync(dir,{recursive:true});
put('beta3/TEAM.json',JSON.stringify({astra:'A',team:[{role:'ux',threadId:'B'},{role:'visual',threadId:'C'}]}));
assert.equal(invoke('status'),'INACTIVE');
assert.throws(()=>invoke('start ../tmp ux'));
invoke('start n11 ux visual');
assert.throws(()=>invoke('start n12 ux'));
assert.throws(()=>invoke('finish bad ux'));
assert.throws(()=>invoke('finish n11 ux'));
put('work/ux/beta3/n11/REPORT.md','PASS');
put('work/visual/beta3/n11/REPORT.md','BLOCKED');
assert.equal(invoke('finish n11 ux'),'RECORDED');
assert.equal(invoke('finish n11 visual'),'WAKE n11 A');
assert.equal(invoke('finish n11 visual'),'WAIT');
assert.equal(invoke('claim n11 luna'),'WAIT');
assert.equal(JSON.parse(invoke('status',120999)).cooldown,true);
assert.equal(JSON.parse(invoke('status',121000)).cooldown,false);
assert.equal(invoke('finish n11 ux',121000),'RECORDED');
put('GPU-LOCK.json','busy');
assert.equal(invoke('claim n11 luna',121000),'WAIT');
fs.unlinkSync(path.join(root,'.coordination','GPU-LOCK.json'));
assert.equal(invoke('claim n11 luna',121000),'WAKE n11 A');
assert.equal(invoke('claim n11 luna',241000),'WAIT');
assert.equal(invoke('claim n11 luna',5521000),'WAKE n11 A');
invoke('ack n11');invoke('start n12 ux');
put('GPU-LOCK.json','busy');
assert.equal(invoke('claim n12 luna'),'WAIT');
fs.unlinkSync(path.join(root,'.coordination','GPU-LOCK.json'));
assert.equal(invoke('claim n12 luna'),'WAKE n12 A');
invoke('pause n12');assert.equal(invoke('claim n12 luna'),'PAUSED');
invoke('resume n12');invoke('close n12');assert.equal(invoke('status'),'CLOSED');
const child=require('node:child_process');
async function race(){
  invoke('start n13 ux visual');
  const results=await Promise.all(['ux','visual'].map(role=>{
    put('work/'+role+'/beta3/n13/REPORT.md','PASS');
    return new Promise((resolve,reject)=>child.execFile(process.execPath,[path.join(__dirname,'relay.cjs'),'finish','n13',role],
        {cwd:root,windowsHide:true},(e,out)=>e?reject(e):resolve(out.trim())));
  }));
  assert.equal(results.filter(s=>s==='WAKE n13 A').length,1);
  const wake=JSON.parse(fs.readFileSync(path.join(dir,'n13','wake-000001.json'),'utf8'));
  invoke('ack n13',wake.time+1000);
  assert.equal(invoke('claim n13 luna',wake.time+120000),'WAIT');
  assert.equal(invoke('claim n13 luna',wake.time+5400000),'WAKE n13 A');
  invoke('ack n13');
  for(const n of [0,1,2]){
    const id='idle'+n;
    invoke('start '+id+' ux visual');
    for(const role of ['ux','visual'].slice(0,n)){
      put('work/'+role+'/beta3/'+id+'/REPORT.md','PASS');
      invoke('finish '+id+' '+role);
    }
    const t=121000;
    const plan=JSON.parse(invoke('watch',t));
    assert.deepEqual(plan.threads,['A','B','C']);
    assert.equal('missing' in plan,false);
    const prefix='watch '+id+' '+plan.revision+' ';
    for(const states of ['A=active B=idle C=idle','A=idle B=active C=idle','A=idle B=idle C=unknown',
                         'A=idle B=idle','A=idle B=idle B=idle']){
      assert.equal(invoke(prefix+states,t),'WAIT');
    }
    const attempt=prefix+'A=idle B=notLoaded C=interrupted';
    put('GPU-LOCK.json','busy');
    assert.equal(invoke(attempt,t),'WAIT');
    fs.unlinkSync(path.join(root,'.coordination','GPU-LOCK.json'));
    assert.equal(invoke(attempt,t),'WAKE '+id+' A');
    assert.equal(invoke(attempt,t+1),'WAIT');
    assert.equal(invoke(attempt,t+900000),'WAIT'); // obsolete revision
    assert.equal(JSON.parse(invoke('status',t)).missing.length,2-n);
    const prior=JSON.parse(invoke('watch',t+900000));
    invoke('ack '+id,t+900001);
    assert.equal(invoke('watch '+id+' '+prior.revision+' A=idle B=idle C=idle',t+900002),'WAIT');
    const fresh=JSON.parse(invoke('watch',t+900003));
    assert.equal(invoke('watch '+id+' '+fresh.revision+' A=idle B=idle C=idle',t+900004),'WAKE '+id+' A');
  }
  assert.equal(invoke('watch idle1 wrong A=idle B=idle C=idle'),'WAIT');
  invoke('pause idle2');assert.equal(invoke('watch'),'PAUSED');
  invoke('resume idle2');invoke('close idle2');assert.equal(invoke('watch'),'CLOSED');
  console.log('PASS idle monitoring with zero, partial and complete handoffs');
  console.log('PASS assignment, report, stale id, retry, GPU, stop and concurrent completion');
}
race().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>sandbox.remove());
