import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fieldAudio} from './field-audio.mjs';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
function setup() {
  let ops, release, time = 0;
  const starts = [], stops = [], loads = [], commands = [];
  const context = Object.assign(new EventTarget(), {
    state: 'running',
    decodeAudioData(data) {
      return new Promise(resolve => { release = () => resolve({length:16, numberOfChannels:1}); });
    },
    createGain() {return {gain:{}, connect(){}, disconnect(){}};},
    createBufferSource() {
      return {connect(g) {this.g = g;}, disconnect(){}, start(){starts.push(this.g.gain.value);},
              stop(){stops.push(this.g.gain.value);}};
    }
  });
  const module = {
    HEAPU8: new Uint8Array(4096),
    _wildPlacementBuffer() {return 1024;},
    _wildFieldAudio(action) {
      commands.push(action);
      const view = new DataView(this.HEAPU8.buffer, 4);
      view.setUint32(0, ops.length, true);
      let pos = 4;
      for (const [group, index, level] of ops) {
        view.setUint32(pos, group, true);
        view.setInt32(pos+4, index, true);
        view.setFloat32(pos+8, level, true);
        pos += 12;
      }
      ops = [];
      return 4;
    }
  };
  const sink = fieldAudio(module, context, ['can','soil'], {
    now:()=>time,
    async load(url) {
      loads.push(url.pathname.split('/').pop());
      return {ok:true, headers:new Headers(), arrayBuffer:async()=>({byteLength:32})};
    }
  });
  return {sink, starts, stops, loads, commands, context, finish:()=>release(), step:ms=>time+=ms,
          emit(...rows){ops=rows;sink.accept({waterAudio:[{}]});}};
}
test('field groups share one decode, replacements stop independently and contacts expire',async()=>{
  const f=setup();
  f.emit([1,0,.25],[2,0,.5]);
  await flush();
  f.emit([1,-1,0]);
  f.finish();
  await flush();
  assert.deepEqual(f.starts,[.5]);
  assert.deepEqual(f.loads,['can.opus']);
  f.emit([2,1,.125]);
  await flush();
  f.step(251);
  f.finish();
  await flush();
  assert.deepEqual(f.starts,[.5]);
  f.emit([2,-1,0]);
  assert.deepEqual(f.stops,[.5]);
  f.sink.close();
});
test('pause during decode and close retire pending voices without playback',async()=>{
  const f=setup();
  f.emit([1,0,.25]);
  await flush();
  f.sink.pause(true);
  f.finish();
  await flush();
  f.sink.pause(false);
  f.emit([2,1,.5]);
  await flush();
  f.sink.close();
  f.finish();
  await flush();
  assert.deepEqual(f.starts,[]);
  assert.deepEqual(f.commands,[0,1,2,0,3]);
});
