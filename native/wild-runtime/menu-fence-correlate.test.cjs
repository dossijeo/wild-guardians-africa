const {test}=require('node:test'),assert=require('node:assert/strict');
const {correlate}=require('./menu-fence-correlate.cjs');
test('joins menu and preserves missing evidence',()=>{
 const frames=[{end_ns:'200000000',frame_ns:'80000000',scene:'0',submit_ns:'10000000',prepare_ns:'20000000',acquire_ns:'70000000'}, {end_ns:'300000000',frame_ns:'80000000',scene:'0',submit_ns:'1',prepare_ns:'2',acquire_ns:'3'}];
 const a=[{end_ns:'200000000',scene:'0',command_ns:'10000000',swapchain_wait_ns:'60000000',journey_moving:'1',journey_departing:'0'}];
 const f=[{submit_begin_ns:'70000000',submit_return_ns:'90000000',observed_ns:'130000000',frame:'1'}, {submit_begin_ns:'1000000',submit_return_ns:'2000000',observed_ns:'3000000',frame:'0'}];
 const result=correlate(frames,a,f);assert.equal(result[0].wait_ms,60);assert.equal(result[0].unobserved_at_wait_start,1);assert.equal(result[0].unobserved_at_wait_end,0);assert.equal(result[1].error,'missing acquisition sample');
});
test('rejects inconsistent splits',()=>{assert.throws(()=>correlate([{end_ns:'200000000',frame_ns:'80000000',scene:'0',submit_ns:'10000000',prepare_ns:'20000000',acquire_ns:'70000000'}],[{end_ns:'200000000',scene:'0',command_ns:'1',swapchain_wait_ns:'2'}],[]),/inconsistent/)});
test('rejects observation before submit returns',()=>{
  const invalid={submit_begin_ns:'1',submit_return_ns:'3',observed_ns:'2',frame:'1'};
  assert.throws(()=>correlate([],[],[invalid]),/invalid fence clock/);
});
