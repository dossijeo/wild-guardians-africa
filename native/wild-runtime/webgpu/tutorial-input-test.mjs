import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guidedTool, tutorialInput} from './tutorial-input.mjs';
class Surface {
  constructor() {
    this.handlers = new Map();
  }
  addEventListener(n, f) {
    this.handlers.set(n, f)
  }
  removeEventListener(n) {
    this.handlers.delete(n)
  }
  emit(n, e = {}) {
    e.preventDefault ??= () => {
      e.prevented = true
    };
    this.handlers.get(n)?.(e);
    return e;
  }
}
function fixture() {
  const win = new Surface(), canvas = new Surface();
  canvas.ownerDocument = {defaultView: win};
  canvas.width = 800;
  canvas.height = 400;
  canvas.getBoundingClientRect = () => ({left: 10, top: 20, width: 400, height: 200});
  canvas.setPointerCapture = () => {};
  let local = false, interrupt = 0;
  const hit = [];
  const hud = {
    guideHit(x, y) {
      hit.push([x, y]);
      return x < 400 ? 1 : 2
    },
    nextGuidePage() {
      const v = local;
      local = false;
      return v
    },
    interruptGuide() {
      interrupt++
    }
  };
  let sends = [], resolve, reject;
  const input = tutorialInput(canvas, hud, c => {
    sends.push(c);
    return new Promise((a, b) => {
      resolve = a;
      reject = b
    })
  });
  return {
    input,
    win,
    hud,
    canvas,
    hit,
    sends,
    get interrupt() {
      return interrupt
    },
    setLocal() {
      local = true
    },
    resolve: () => resolve({}),
    reject: () => reject(Error('fail'))
  };
}
const state = (id = 'one', variant = 'v', hiring = false) => ({
  hiring,
  tutorial: {
    presentation: {id, variant, text: 'hello', canSkip: true},
    hiringNarration: {id: 'hire', text: 'hire', canSkip: false}
  }
});
const tick = () => new Promise(r => setTimeout(r, 0));
test('keyboard page, repeat and pending with rejection/retry', async () => {
  const f = fixture();
  f.input.publish(state());
  f.setLocal();
  f.win.emit('keydown', {key: 'Enter'});
  assert.equal(f.sends.length, 0);
  assert.equal(f.interrupt, 0);
  f.win.emit('keydown', {key: ' ', repeat: true});
  assert.equal(f.sends.length, 0);
  f.win.emit('keydown', {key: 'Enter'});
  assert.deepEqual(f.sends, [{action: 'tutorialDismiss', messageId: 'one', variant: 'v', automatic: false}]);
  f.win.emit('keydown', {key: 'S'});
  assert.equal(f.sends.length, 1);
  f.reject();
  await tick();
  f.win.emit('keydown', {key: 'S'});
  assert.deepEqual(f.sends[1], {action: 'tutorialSkip'});
  f.resolve();
  await tick();
  f.input.close();
});
test('pointer scaled, same target and identity required', () => {
  const f = fixture();
  f.input.publish(state());
  f.canvas.emit('pointerdown', {button: 0, pointerId: 3, clientX: 60, clientY: 45});
  f.canvas.emit('pointerup', {pointerId: 3, clientX: 260, clientY: 45});
  assert.equal(f.sends.length, 0);
  assert.deepEqual(f.hit[0], [100, 50]);
  f.canvas.emit('pointerdown', {button: 0, pointerId: 3, clientX: 60, clientY: 45});
  f.input.publish(state('two'));
  f.canvas.emit('pointerup', {pointerId: 3, clientX: 60, clientY: 45});
  assert.equal(f.sends.length, 0);
  f.canvas.emit('pointerdown', {button: 0, pointerId: 4, clientX: 260, clientY: 45});
  f.canvas.emit('pointerup', {pointerId: 4, clientX: 260, clientY: 45});
  assert.deepEqual(f.sends, [{action: 'tutorialSkip'}]);
  f.input.close();
});
test('hiring, editable target, cancellation and close', () => {
  const f = fixture();
  f.input.publish(state('one', 'v', true));
  f.win.emit('keydown', {key: 's'});
  assert.equal(f.sends.length, 0);
  f.win.emit('keydown', {key: 'Enter', target: {tagName: 'INPUT'}});
  assert.equal(f.sends.length, 0);
  f.canvas.emit('pointerdown', {button: 0, pointerId: 1, clientX: 60, clientY: 45});
  f.canvas.emit('pointercancel', {pointerId: 1});
  f.canvas.emit('pointerup', {pointerId: 1, clientX: 60, clientY: 45});
  assert.equal(f.sends.length, 0);
  f.input.close();
  f.win.emit('keydown', {key: 'Enter'});
  assert.equal(f.sends.length, 0);
});
test('missing publication clears view and prevents further actions', () => {
  const f = fixture();
  f.input.publish(state());
  f.win.emit('keydown', {key: 'Enter'});
  assert.equal(f.sends.length, 1);
  f.input.publish({hiring: false});
  f.win.emit('keydown', {key: 'Enter'});
  assert.equal(f.sends.length, 1);
  f.input.close();
});
test('synchronous send exception permits retry', () => {
  const win = new Surface(), canvas = new Surface();
  canvas.ownerDocument = {defaultView: win};
  let calls = 0;
  const hud = {guideHit: () => 1, nextGuidePage: () => false, interruptGuide: () => {}};
  const input = tutorialInput(canvas, hud, () => {
    calls++;
    throw Error('offline')
  });
  input.publish(state());
  win.emit('keydown', {key: 'Enter'});
  win.emit('keydown', {key: 'Enter'});
  assert.equal(calls, 2);
  input.close();
});

test('placement uses only the current tool and a confirmed site', async () => {
  const f = fixture();
  const base = {day: 1, center: true, hiring: false, placed: {plants: []}, tutorial: {presentation: null}};
  const guide = {toolKind: 'plant', target: {target: 'plant-site', position: [10, 3, 5]}};
  const key = key => f.win.emit('keydown', {key});
  f.input.publish(base);
  key('b');
  key('Enter');
  key('c');
  key('c');
  assert.deepEqual(f.sends, [{action: 'tutorialGuide', toolKind: 'plant'}]);
  f.resolve();
  await tick();
  f.input.publish({...base, guide: {...guide, toolKind: 'center'}});
  key('Enter');
  f.input.publish({...base, guide});
  f.input.publish(base);
  key('Enter');
  assert.equal(f.sends.length, 1);
  f.input.publish({...base, guide});
  key('Enter');
  key('Enter');
  assert.equal(f.sends.length, 2);
  assert.deepEqual(f.sends[1], {action: 'plant', crop: 0, x: 10, z: 5});
  f.input.close();
});

test('a second placement shortcut keeps an in-flight guide on the same confirmed site', async () => {
  for (const [tool, key] of [['center', 'b'], ['plant', 'c']]) {
    const f = fixture();
    const base = {day: 1, center: tool === 'plant', hiring: false, placed: {plants: []},
                  tutorial: {presentation: null}};
    const guide = {toolKind: tool, sequence: 10,
                   target: {target: tool + '-site', position: [10, 3, 5]}};
    const press = k => f.win.emit('keydown', {key: k});
    let weight = -1;
    f.hud.guideFlight = () => weight;
    f.input.publish(base);
    press(key);
    f.input.publish({...base, guide});
    f.resolve();
    await tick();
    for (weight of [0, 500, 999]) {
      press(key);
      assert.equal(f.sends.length, 1);
      assert.equal(f.interrupt, 1);
    }
    weight = 1000;
    press(key);
    assert.equal(f.sends.length, 2);
    f.resolve();
    await tick();
    weight = 500;
    press('Escape');
    press(key);
    assert.equal(f.sends.length, 3);
    f.resolve();
    await tick();
    f.input.close();
  }
});

test('manual voice dismissal allows terrain input without a guardian target', async () => {
  const f = fixture();
  const base = {day: 1, center: true, hiring: false, placed: {plants: []}, tutorial: {presentation: null}};
  const guide = {toolKind: 'plant', target: null};
  let active;
  f.hud.placement = (_, enabled) => { active = enabled; };
  f.hud.guideHit = x => active ? (x < 100 ? 5 : 6) : 3;
  f.hud.groundPick = (x, y, w, h) => {
    assert.deepEqual([x, y, w, h], [440, 160, 800, 400]);
    return {x: 17.875, z: -6};
  };
  const emit = (event, x = 230, pointerId = 1) =>
      f.canvas.emit(event, {button: 0, pointerId, clientX: x, clientY: 100});
  f.input.publish(base);
  emit('pointerdown');
  emit('pointerup');
  assert.deepEqual(f.sends, [{action: 'tutorialGuide', toolKind: 'plant'}]);
  f.input.publish({...base, guide});
  f.resolve();
  await tick();
  f.win.emit('keydown', {key: 'Enter'});
  emit('pointerdown', 130);
  emit('pointerup');
  emit('pointerdown');
  emit('pointercancel');
  emit('pointerup');
  emit('pointerdown');
  f.input.publish(state());
  emit('pointerup');
  assert.equal(f.sends.length, 1);
  f.input.publish({...base, guide});
  emit('pointerdown');
  emit('pointerup', 230, 2);
  assert.equal(f.sends.length, 1);
  emit('pointerup');
  assert.deepEqual(f.sends[1], {action: 'plant', crop: 0, x: 17.875, z: -6});
  f.input.publish({...base, note: 'blocked'});
  f.resolve();
  await tick();
  assert.equal(active, true);
  emit('pointerdown', 24);
  emit('pointerup', 24);
  assert.equal(active, false);
  f.input.close();
});

test('Escape holds the guide orbit before clearing the site and leaves reset available', () => {
  for (const tool of ['center', 'plant']) for (const suggested of [false, true]) {
    const f = fixture();
    const events = [];
    f.hud.camera = action => { events.push(action); return true; };
    f.hud.placement = (_, active) => events.push(active ? 'start' : 'clear');
    const target = suggested ? {target: tool + '-site', position: [10, 3, 5]} : null;
    f.input.publish({day: 1, center: tool === 'plant', hiring: false, placed: {plants: []},
                     tutorial: {presentation: null}, guide: {toolKind: tool, sequence: 10, target}});
    f.win.emit('keydown', {key: 'Escape'});
    f.win.emit('keydown', {key: 'Escape'});
    f.win.emit('keydown', {key: 'r'});
    assert.deepEqual(events, suggested ? ['start', 7, 'clear', 0] : ['start', 'clear', 0]);
    assert.deepEqual(f.sends, []);
    f.input.close();
  }
});

test('camera moves never place a building, including a return to the start', () => {
  const f = fixture();
  const moves = [];
  f.hud.camera = (...args) => { moves.push(args); return true; };
  f.hud.guideHit = () => 6;
  f.hud.groundPick = () => ({x: 4, z: 5});
  const base = {day: 1, center: false, hiring: false, placed: {plants: []},
                tutorial: {presentation: null}, guide: {toolKind: 'center', target: null}};
  f.input.publish(base);
  const emit = (event, x, button = 0, pointerId = 1, pointerType = 'mouse') =>
    f.canvas.emit(event, {button, pointerId, clientX: x, clientY: 105, pointerType});
  emit('pointerdown', 210);
  emit('pointermove', 260);
  emit('pointermove', 210);
  emit('pointerup', 210);
  emit('pointerdown', 210, 2);
  emit('pointermove', 260, 2);
  emit('pointerup', 260, 2);
  emit('pointerdown', 180, 0, 1, 'touch');
  emit('pointermove', 220, 0, 1, 'touch');
  emit('pointerup', 220, 0, 1, 'touch');
  emit('pointerdown', 160, 0, 1, 'touch');
  emit('pointerdown', 260, 0, 2, 'touch');
  emit('pointermove', 300, 0, 2, 'touch');
  emit('pointerup', 300, 0, 2, 'touch');
  emit('pointerup', 160, 0, 1, 'touch');
  f.canvas.emit('wheel', {deltaY: -100});
  f.win.emit('keydown', {key: 'r'});
  assert.deepEqual(moves, [[1,100,0],[1,-100,0],[2,100,0],[6,80,0],[4,280,0,200,0,300,170],[3,1],[0,1]]);
  assert.deepEqual(f.sends, []);
  f.input.publish(state());
  f.canvas.emit('wheel', {deltaY: -100});
  f.win.emit('keydown', {key: 'r'});
  f.input.close();
  f.canvas.emit('wheel', {deltaY: -100});
  assert.deepEqual(moves.slice(7), [[3,1],[0,1]], 'the camera remains free during narration');
  assert.deepEqual(f.sends, []);
});

test('auto speed follows confirmed field intervals, not repeated views, panel changes or elapsed hours', async () => {
  const {campaignPlayback} = await import('./campaign-playback.mjs');
  const previous = globalThis.document;
  const doc = globalThis.document = new Surface();
  doc.hidden = false;
  const frames = [], hud = [], requests = [];
  let resumes = 0;
  const module = {
    _wildClockOpen:()=>1, _wildClockFrame:(_, dt, pause, speed)=>frames.push([pause,speed]),
    _wildClockResume:()=>resumes++, _wildClockClose(){}, _wildClockTake:()=>0
  };
  const open = () => campaignPlayback(module, command => requests.push(command), () => {},
    assert.fail, (active, paused, speed) => hud.push([active,paused,speed]));
  const clear = {elapsed:42,raid:false,actors:[],hiring:false,result:null,pauses:[],idleField:true,holdFastForward:false};
  let player = open();
  const expect = (speed, paused=false, suspended=paused, active=true) => {
    assert.equal(player.speed,speed);
    assert.deepEqual(frames.at(-1),[+suspended,speed]);
    assert.deepEqual(hud.at(-1),[active,paused,speed]);
  };
  try {
    player.update({...clear,initialPreparation:true,holdFastForward:true});
    expect(1);
    player.update(clear);
    expect(5);
    const calls = hud.length;
    player.update({...clear,elapsed:100});
    assert.equal(hud.length,calls);
    for (const actor of [['worker-1','young','run'],{species:'lion',status:'retreating'}]) {
      player.update({...clear,actors:[actor]});
      expect(1);
      player.update(clear);
      expect(5);
    }
    player.update({...clear,raid:true});
    expect(1);
    player.update(clear);
    expect(5);
    player.update({...clear,microevent:{id:'micro:8'},holdFastForward:true});
    expect(1);
    player.update(clear);
    expect(5);
    assert.equal(resumes,1);
    assert.equal(player.control(12),true);
    expect(1);
    player.update(clear);
    player.setPanel(true);
    player.setPanel(false);
    player.update({...clear,holdFastForward:true});
    player.update(clear);
    expect(1);
    player.update({...clear,idleField:false});
    player.control(12);
    expect(2);
    player.update({...clear,idleField:false});
    expect(2);
    player.control(11);
    player.update(clear);
    expect(1,true);
    player.control(11);
    expect(5);
    player.update({...clear,idleField:false,raid:true});
    expect(1);
    player.setPanel(true);
    player.update(clear);
    expect(1,false,true);
    player.setPanel(false);
    expect(5);
    player.update({...clear,hiring:true,holdFastForward:true});
    expect(1,false,true,false);
    player.update({...clear,tutorial:{presentation:{id:'basic.work'}},holdFastForward:true});
    expect(1,false,false,false);
    player.update(clear);
    expect(5);
    player.control(12);
    player.close();
    player = open();
    doc.hidden = true;
    player.update({...clear,elapsed:420});
    expect(1,false,true);
    doc.hidden = false;
    doc.emit('visibilitychange');
    expect(5);
    assert.deepEqual(requests,[]);
  } finally {
    player.close();
    globalThis.document = previous;
  }
});

for (const gate of ['waitingForCenter','waitingForFirstHire'])
test(gate+' stops advances but keeps commands available and cannot be bypassed by pause', async () => {
  const {campaignPlayback} = await import('./campaign-playback.mjs');
  const previous = globalThis.document;
  const doc = globalThis.document = new Surface();
  doc.hidden = false;
  const requests = [], hud = [], errors = [];
  let discarded=0, builds=0, tick;
  const once = new Promise(resolve => { tick=resolve; });
  const initial={elapsed:0,raid:false,actors:[],hiring:false,result:null,pauses:[],[gate]:true};
  const module={
    _wildClockOpen:()=>1, _wildClockFrame(){}, _wildClockClose(){}, _wildClockResume(){},
    _wildClockDiscard:()=>++discarded, _wildClockTake:()=>.05, _wildClockConfirm(){}
  };
  const player=campaignPlayback(module,async req=>{
    requests.push(req.action);
    if(req.action==='recommended') return {...initial, [gate]:++builds===1};
    return {...initial,advanceAck:{requestId:req.requestId,inputSecondsConsumed:0,inputMicrosConsumed:0}};
  },s=>{ if(s.advanceAck) tick(); },e=>{errors.push(e);tick();},(enabled,paused)=>hud.push([enabled,paused]));
  try {
    player.update(initial);
    assert.ok(player.active);
    await player.issue({action:'recommended'});
    const manual = gate !== 'waitingForFirstHire';
    assert.equal(player.control(11),manual);
    assert.equal(player.control(11),manual);
    assert.deepEqual(requests,['recommended']);
    await player.issue({action:'recommended'});
    assert.deepEqual(hud.at(-1),[true,false]);
    assert.deepEqual(requests,['recommended','recommended']);
    await once;
    await new Promise(resolve=>setTimeout(resolve,20));
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,['recommended','recommended','advance']);
    assert.equal(discarded,2);
  } finally { player.close(); globalThis.document=previous; }
});

test('a restored empty night enters a raid once, before the next packet and without an extra command', async () => {
  const {campaignPlayback} = await import('./campaign-playback.mjs');
  const previous = globalThis.document;
  const doc = globalThis.document = new Surface();
  doc.hidden = false;
  const frames = [], hud = [], requests = [], confirmed = [];
  let resumes=0, finish;
  const finished = new Promise(resolve => { finish=resolve; });
  const module = {
    _wildClockOpen:()=>1, _wildClockFrame:(_, dt, pause, speed)=>frames.push(speed),
    _wildClockResume:()=>resumes++, _wildClockClose(){}, _wildClockTake:()=>.05,
    _wildClockConfirm:(_, seconds)=>confirmed.push(seconds),
    _wildFieldObservation:()=>1,
    UTF8ToString:()=>JSON.stringify({speed:1,blocked:false,moving:false,visible:[]})
  };
  const initial={elapsed:420,raid:false,actors:[],hiring:false,result:null,pauses:[],idleField:true,holdFastForward:false};
  const player=campaignPlayback(module, async request => {
    requests.push(request);
    return {...initial,raid:true,idleField:false,advanceAck:{requestId:request.requestId,
      inputMicrosConsumed:0,inputSecondsConsumed:0,inputStopReason:'raid-entry'}};
  },()=>finish(null),finish,(_,__,speed)=>hud.push(speed));
  try {
    player.update(initial);
    assert.equal(await finished,null);
    assert.deepEqual(confirmed,[0]);
    assert.equal(resumes,2);
    assert.deepEqual(hud,[5,1]);
    assert.equal(frames.at(-1),1);
    assert.equal(requests.length,1);
    assert.equal(requests[0].action,'advance');
    assert.equal(requests[0].microView.speed,5);
  } finally {
    player.close();
    globalThis.document=previous;
  }
});

test('campaign receipts preserve pauses and resume only certified fractional remainders', async () => {
  const {campaignPlayback} = await import('./campaign-playback.mjs');
  const previous = globalThis.document;
  globalThis.document = new Surface();
  const running = {hiring:false, result:null, raid:false, pauses:[]};
  const residue = {inputSecondsConsumed:.05 - 5e-10, inputStopReason:'loop-residue'};
  async function check(ack, state = running, fails = false, initial = running) {
    const confirmed = [];
    let done, resumes = 0, request;
    const finished = new Promise(resolve => { done = resolve; });
    const module = {
      _wildClockOpen:()=>1, _wildClockFrame(){}, _wildClockClose(){},
      _wildClockConfirm:(_, seconds)=>confirmed.push(seconds),
      _wildClockResume:()=>++resumes, _wildClockTake:()=>.05
    };
    const player = campaignPlayback(module, async command => {
      request = command;
      return {...state, advanceAck:{requestId:command.requestId,...ack}};
    }, () => done(null), error => done(error), ()=>{});
    try {
      player.update(initial);
      const error = await finished;
      assert.deepEqual(request,{action:'advance',requestId:1,seconds:.05,micros:50000});
      if (fails) {
        assert.match(error?.message ?? '', /Invalid advance receipt/);
        assert.deepEqual(confirmed,[]);
        assert.equal(resumes,1);
      } else {
        assert.equal(error,null);
        assert.deepEqual(confirmed,[ack.inputSecondsConsumed]);
        assert.equal(resumes,ack.inputStopReason ? 2 : 1);
        if (state.hiring) {
          assert.equal(player.active,false);
          player.update(running);
          assert.equal(resumes,2);
        }
      }
    } finally { player.close(); }
  }
  try {
    await check({inputSecondsConsumed:.05,inputMicrosConsumed:50000});
    await check({inputSecondsConsumed:.03125,inputMicrosConsumed:31250},{...running,hiring:true});
    const raid = {...running,raid:true,elapsed:42};
    const peace = {...running,elapsed:42};
    const entry = {inputSecondsConsumed:0,inputMicrosConsumed:0,inputStopReason:'raid-entry'};
    const transition = {inputSecondsConsumed:.03,inputMicrosConsumed:30000,inputStopReason:'raid-transition'};
    await check(entry,raid,false,peace);
    await check(entry,raid,true,raid);
    await check(entry,raid,true,{...peace,elapsed:41.999999});
    await check(entry,raid,true);
    await check(transition,raid);
    await check(transition,peace,false,raid);
    await check(transition,peace,true);
    await check(transition,{...raid,hiring:true},true);
    await check({...transition,inputMicrosConsumed:undefined},raid,true);
    await check(residue);
    await check(residue,{...running,raid:true},true);
    await check({inputSecondsConsumed:.05,inputMicrosConsumed:49999},running,true);
    await check({inputSecondsConsumed:.05,inputMicrosConsumed:50000.1},running,true);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test('a gesture accompanies one advance without replacing the clock receipt', async () => {
  const {campaignPlayback} = await import('./campaign-playback.mjs');
  const previous = globalThis.document;
  globalThis.document = new Surface();
  const running = {hiring:false,result:null,raid:false,pauses:[]};
  const calls = [], confirmed = [];
  const observation = {visible:['plant-3'],moving:false,blocked:false,speed:1,completed:'micro:8'};
  let finish, fail, pointer = 123;
  const done = new Promise((resolve,reject) => { finish = resolve; fail = reject; });
  const module = {
    _wildClockOpen:()=>1, _wildClockFrame(){}, _wildClockClose(){}, _wildClockResume(){},
    _wildClockConfirm:(_,seconds)=>confirmed.push(seconds), _wildClockTake:()=>.05,
    _wildFieldObservation(seconds) {
      assert.equal(seconds,.05);
      const current = pointer;
      pointer = 0;
      return current;
    },
    UTF8ToString(address) {
      assert.equal(address,123);
      return JSON.stringify(observation);
    }
  };
  const player = campaignPlayback(module, async command => {
    calls.push(command);
    return {...running, advanceAck:{requestId:command.requestId,inputSecondsConsumed:.05,inputMicrosConsumed:50000}};
  }, () => { if (calls.length === 2) finish(); }, fail, ()=>{});
  try {
    player.update(running);
    await done;
    assert.deepEqual(calls,[
      {action:'advance',requestId:1,seconds:.05,micros:50000,microView:observation},
      {action:'advance',requestId:2,seconds:.05,micros:50000}
    ]);
    assert.deepEqual(confirmed,[.05,.05]);
  } finally { player.close(); globalThis.document = previous; }
});

test('campaign panels pause the clock and a queued command follows exactly one outstanding advance', async () => {
  const {campaignPlayback} = await import('./campaign-playback.mjs');
  const previous = globalThis.document;
  globalThis.document = new Surface();
  const playing = {hiring:false, result:null, pauses:[]};
  const calls = [], replies = [], errors = [];
  let entered, finish;
  const started = new Promise(resolve => { entered=resolve; });
  const module = {
    _wildClockOpen:()=>1, _wildClockFrame(){}, _wildClockClose(){}, _wildClockConfirm(){},
    _wildClockResume(){}, _wildClockTake:()=>.05
  };
  const player = campaignPlayback(module, command => {
    calls.push(command.action);
    if(command.action !== 'advance') return Promise.resolve({...playing, saved:true});
    entered();
    return new Promise(resolve => { finish=()=>resolve({...playing,advanceAck:{
      requestId:command.requestId,inputSecondsConsumed:command.seconds
    }}); });
  }, state=>replies.push(state), error=>errors.push(error), ()=>{});
  try {
    player.update(playing);
    await started;
    player.setPanel(true);
    assert.equal(player.control(11),false);
    const save = player.issue({action:'save'});
    assert.equal(await player.issue({action:'plant'}),undefined);
    assert.deepEqual(calls,['advance']);
    finish();
    assert.equal((await save).saved,true);
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.deepEqual(calls,['advance','save']);
    assert.equal(replies.length,2);
    assert.deepEqual(errors,[]);
    player.setPanel(false);
    assert.equal(player.control(11),true);
  } finally {
    player.close();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test('guided placement owns input only before the first planting and hiring', () => {
  const opening = {tutorial: {}, day: 1, center: false, placed: {plants: []}, workers: 0, hiring: false};
  assert.equal(guidedTool(opening), 'center');
  const center = {...opening, center: true};
  assert.equal(guidedTool(center), 'plant');
  for (const change of [{day: 2}, {workers: 4}, {hiring: true}, {tutorial: null},
                        {tutorial: {presentation: {}}}, {placed: {plants: [{}]}}])
    assert.equal(guidedTool({...center, ...change}), null);
});

test('unguided campaigns can hire without a tutorial projection', async () => {
  const f = fixture();
  f.hud.hireInput = () => [1, 0, 0, 0];
  f.input.publish({hiring: true});
  f.win.emit('keydown', {key: 'Enter'});
  assert.deepEqual(f.sends, [{action: 'hire', crew: [1, 0, 0, 0]}]);
  f.resolve();
  await tick();
  f.input.close();
});

test('a held campaign pointer blocks only the current alert until it is released', () => {
  const {input, win, canvas, hud} = fixture();
  input.close();
  const events = [];
  let hit = 0, active = true;
  hud.guideHit = () => hit;
  hud.raidHold = on => events.push(on);
  hud.panelHold = id => events.push('hold' + id);
  hud.panelInput = id => { events.push('button' + id); };
  hud.panelOpen = () => false;
  hud.camera = action => { events.push('move' + action); return true; };
  const play = {get active() { return active; }, setPanel() {}};
  const session = tutorialInput(canvas, hud, assert.fail, play, {back: assert.fail});
  const pointer = (kind, x = 120, button = 2, id = 1, type = 'mouse') =>
    canvas.emit(kind, {pointerId: id, button, clientX: x, clientY: 110, pointerType: type});
  const publish = waveIndex => session.publish({day: 2, center: true, hiring: false, raid: waveIndex >= 0,
                                               defense: {waveIndex}});
  const expect = (...calls) => assert.deepEqual(events.splice(0), calls);
  publish(-1);
  pointer('pointerdown', 120, 0);
  pointer('pointerup', 120, 0);
  expect(true, false); // No orbit change and no permanent manual ownership.
  publish(0);
  pointer('pointerdown');
  pointer('pointermove', 130);
  publish(1);
  pointer('pointercancel', 120, 2, 9);
  expect(true);
  pointer('pointerup');
  publish(2);
  expect(false);
  for (const end of ['pointercancel', 'lostpointercapture', 'blur']) {
    pointer('pointerdown');
    if (end === 'blur') win.emit(end);
    else pointer(end);
    pointer('pointerup');
    expect(true, false);
  }
  pointer('pointerdown');
  pointer('pointermove', 131);
  pointer('pointerup', 131);
  expect(true, 'move2', false);
  pointer('pointerdown', 120, 0, 1, 'touch');
  pointer('pointerdown', 150, 0, 2, 'touch');
  pointer('lostpointercapture', 150, 0, 2, 'touch');
  pointer('pointerup', 120, 0, 1, 'touch');
  expect(true, false);
  pointer('pointerdown', 120, 0);
  hit = 22;
  pointer('pointerup', 120, 0);
  expect(true, false); // A button appearing under a press is not a click.
  pointer('pointerdown');
  expect(); // Right click on a HUD button is ignored.
  pointer('pointerdown', 120, 0);
  pointer('pointerup', 120, 0);
  expect(true, false, 'button22');
  hit = 23;
  pointer('pointerdown', 120, 0);
  win.emit('blur');
  expect(true, 'hold23', false, 'hold-1');
  hit = 0;
  active = false;
  pointer('pointerdown');
  pointer('pointerup');
  expect();
  active = true;
  pointer('pointerdown');
  active = false;
  session.close();
  expect(true, false);
});

test('campaign keys honor HUD focus, camera centre and exclusive pointer ownership', () => {
  const {input, win, canvas, hud} = fixture();
  input.close();
  const keys = [], clicks = [], controls = [];
  let active = true;
  hud.panelOpen = () => false;
  hud.panelKey = key => { keys.push(key); return [-1, -2, -2, 6, 11][key]; };
  hud.panelInput = (...args) => { clicks.push(args); };
  const play = {get active() { return active; }, control(id) { controls.push(id); }, setPanel() {}};
  const session = tutorialInput(canvas, hud, assert.fail, play, {back: assert.fail});
  const press = (key, options = {}) => win.emit('keydown', {key, ...options});
  assert(press('Tab').prevented);
  assert(press('Tab', {shiftKey:true}).prevented);
  press('Tab', {ctrlKey:true});
  press('Enter', {target:{tagName:'INPUT'}});
  press('Enter', {repeat:true});
  canvas.emit('pointerdown', {button:0, pointerId:3, clientX:20, clientY:30});
  press('Enter');
  canvas.emit('pointercancel', {pointerId:3});
  assert(press('Enter').prevented);
  assert(press(' ').prevented);
  active = false;
  assert(!press('Tab').prevented);
  assert.deepEqual(keys,[1,2,3,4]);
  assert.deepEqual(clicks,[[6,400,200]]);
  assert.deepEqual(controls,[11]);
  session.close();
});

test('hiring exit is local, blocks changes under confirmation and defaults to cancel', () => {
  const {input, win, canvas, hud} = fixture();
  input.close();
  const ids = [], calls = [];
  let leaving = false;
  hud.hireLeaving = () => leaving;
  hud.hireInput = id => {
    ids.push(id);
    if (id === 83 && leaving) return 'back';
    leaving = id === 84;
  };
  hud.guideHit = () => leaving ? 83 : 84;
  const session = tutorialInput(canvas, hud, assert.fail, {close() { calls.push('close'); }},
                                {back() { calls.push('back'); }});
  session.publish({hiring:true});
  for (const key of ['4','Escape','3','PageDown','Enter']) win.emit('keydown',{key});
  assert.deepEqual(ids,[73,84,82]);
  assert.deepEqual(calls,[]);
  for(let i=0;i<2;++i)for(const type of ['pointerdown','pointerup'])
    canvas.emit(type,{pointerId:1,button:0,clientX:60,clientY:100});
  assert.deepEqual(ids,[73,84,82,84,83]);
  assert.deepEqual(calls,['close','back']);
  session.close();
});

test('holding awakening gives feedback without committing on lost capture, blur or close', () => {
  const {input, win, canvas, hud} = fixture();
  input.close();
  const states = [], clicks = [];
  hud.guideHit = () => 23;
  hud.panelHold = id => states.push(id);
  hud.panelInput = id => { clicks.push(id); };
  hud.panelOpen = () => false;
  const session = tutorialInput(canvas, hud, assert.fail, {active:true, setPanel() {}}, {back:assert.fail});
  const pointer = {button:0, pointerType:'touch', pointerId:7, clientX:180, clientY:30};
  for (const end of ['pointercancel','lostpointercapture','blur','pointerup','close']) {
    canvas.emit('pointerdown', {...pointer});
    assert.equal(states.at(-1),23);
    canvas.emit('pointerup', {...pointer,pointerId:8});
    assert.equal(states.at(-1),23);
    if (end==='blur') win.emit(end,{});
    else if (end==='close') session.close();
    else canvas.emit(end,{...pointer});
    assert.equal(states.at(-1),-1);
  }
  assert.deepEqual(clicks,[23]);
});

test('field gestures forward one captured pointer, cancel without a menu or camera gesture', () => {
  const {input, win, canvas, hud} = fixture();
  input.close();
  const phases = [];
  hud.guideHit = () => 180;
  hud.fieldPointer = (...args) => phases.push(args);
  hud.panelInput = assert.fail;
  hud.camera = assert.fail;
  hud.panelOpen = () => false;
  const session = tutorialInput(canvas, hud, assert.fail, {active:true, setPanel() {}}, {back:assert.fail});
  const pointer = {button:0, pointerType:'touch', pointerId:7, clientX:180, clientY:100};
  for (const end of ['pointercancel','lostpointercapture','blur','pointerup','close']) {
    phases.length=0;
    canvas.emit('pointerdown', {...pointer});
    canvas.emit('pointermove', {...pointer,pointerId:8});
    canvas.emit('pointermove', {...pointer,clientX:160});
    if (end==='blur') win.emit(end,{});
    else if (end==='close') session.close();
    else canvas.emit(end,{...pointer});
    assert.deepEqual(phases,[[1,340,160],[2,300,160],[end==='pointerup'?0:3,0,0]]);
  }
});

test('field switches to pinch and accepts a keyboard hold without sending panel actions', () => {
  const {input,win,canvas,hud}=fixture();
  input.close();
  const phases=[], confirm=[], moves=[];
  hud.guideHit=()=>180;
  hud.fieldPointer=(phase)=>phases.push(phase);
  hud.fieldConfirm=down=>{confirm.push(down);return true};
  hud.panelInput=assert.fail;
  hud.panelOpen=()=>false;
  hud.camera=phase=>moves.push(phase);
  const session=tutorialInput(canvas,hud,assert.fail,{active:true,setPanel(){}},{back:assert.fail});
  const p={button:0,pointerType:'touch',pointerId:1,clientX:180,clientY:100}, q={...p,pointerId:2,clientX:210};
  canvas.emit('pointerdown',p);
  canvas.emit('pointerdown',q);
  canvas.emit('pointermove',{...q,clientX:260});
  canvas.emit('pointerup',q);
  canvas.emit('pointerup',p);
  assert.deepEqual(phases,[1,3]);
  assert.deepEqual(moves,[4]);
  win.emit('keydown',{key:'Enter'});win.emit('keyup',{key:'Enter'});
  win.emit('keydown',{key:' '});win.emit('blur',{type:'blur'});
  assert.deepEqual(confirm,[true,false,true,false]);
  session.close();
});

test('charge only the automatic wait at real time on raid entry', async () => {
  const {campaignPlayback} = await import('./campaign-playback.mjs');
  const previous = globalThis.document, time = globalThis.performance;
  let now = 0;
  try {
    const doc = globalThis.document = new Surface();
    globalThis.performance = {now:()=>now};
    for (const used of [0,25469,150000]) for (const manual of [false,true])
    for (const hide of [false,true]) for (const change of [false,true])
    for (const raid of [false,true]) {
      if (!raid && used < 150000) continue;
      doc.hidden = false;
      let paused=true, rate=1, debt=0, calls=0, complete, fail;
      const done = new Promise((ok,bad)=>{ complete=ok; fail=bad; });
      const module={
        _wildClockOpen:()=>1, _wildClockClose(){}, _wildClockResume(){},
        _wildClockFrame(_,dt,p,s) {
          if (!paused) debt+=Math.round(dt*1e6*rate);
          paused=!!p; rate=s;
        },
        _wildClockTake() {
          assert.equal(debt,205000);
          debt-=150000;
          return .15;
        },
        _wildClockConfirm(_,s) { debt+=150000-Math.round(s*1e6); }
      };
      const initial={elapsed:420,raid:false,actors:[],hiring:false,result:null,pauses:[],
                     idleField:true,holdFastForward:false};
      const player=campaignPlayback(module,async req=>{
        ++calls;
        now+=120;
        if (hide) {
          doc.hidden=true; doc.emit('visibilitychange');
          now+=1000;
          doc.hidden=false; doc.emit('visibilitychange');
        }
        if (change) {
          player.control(12);
          player.control(12);
        }
        now+=10;
        const ack={requestId:req.requestId,inputMicrosConsumed:used,inputSecondsConsumed:used/1e6};
        if (used<150000) ack.inputStopReason=used?'raid-transition':'raid-entry';
        return {...initial,raid,idleField:!raid,advanceAck:ack};
      },()=>complete(),fail,()=>{});
      try {
        player.update(initial);
        if (manual) for(let i=0;i<3;i++) player.control(12);
        now+=41;
        await done;
        // Flush the interval even if the speed did not change.
        player.setPanel(true);
        const speed=raid&&!manual?1:5;
        assert.equal(debt,205000-used+120000*speed+10000*(change?2:speed),
          JSON.stringify({used,manual,hide,change,raid}));
        assert.equal(calls,1);
      } finally { player.close(); }
    }
  } finally { globalThis.document=previous; globalThis.performance=time; }
});

test('guided sowing waits for seed selection and repeats the chosen species until done', async () => {
  const f = fixture(), key = key => f.win.emit('keydown', {key}), picker = [];
  f.hud.seedPicker = command => { picker.push(command); return command; };
  const base = {day: 1, center: true, hiring: false, initialPreparation: true, placed: {plants: []},
                tutorial: {presentation: null}};
  const guide = {toolKind: 'plant', target: {target: 'plant-site', position:[10,0,5]}};
  f.input.publish(base);
  key('c');
  key('Escape');
  assert.deepEqual(picker, [1,0]);
  assert.deepEqual(f.sends, []);
  key('c');
  key('6');
  assert.deepEqual(f.sends, [{action:'tutorialGuide',toolKind:'plant'}]);
  f.resolve();
  await tick();
  f.input.publish({...base, guide});
  key('Enter');
  assert.deepEqual(f.sends[1], {action:'plant',crop:5,x:10,z:5,keepPlanting:true});
  f.resolve();
  await tick();
  f.input.publish({...base,placed:{plants:[{}]}});
  f.hud.guideHit = () => 6;
  f.hud.groundPick = () => ({x:14,z:5});
  const pointer = {pointerId:1,button:0,clientX:150,clientY:120,isPrimary:true};
  f.canvas.emit('pointerdown',pointer);
  f.canvas.emit('pointerup',pointer);
  assert.deepEqual(f.sends[2], {action:'plant',crop:5,x:14,z:5,keepPlanting:true});
  f.resolve();
  await tick();
  f.input.publish({...base,placed:{plants:[{},{}]}});
  key('Escape');
  assert.deepEqual(f.sends[3], {action:'openInitialHiring'});
  f.input.close();
});

test('a spell remains armed after casting until inactivity or explicit cancel', async () => {
  const canvas = new Surface(), orders=[];
  canvas.ownerDocument={defaultView:new Surface()};
  canvas.width=800; canvas.height=400;
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:400,height:200});
  let armed=false;
  const hud={aim(){},panelOpen:()=>false, targeting:()=>armed, panelInput(id) {
    if (id===111) armed=true;
    if (id===19) armed=false;
    if (id===6 && armed) return {action:'growth'};
  }, guideHit:x=>x<100?111:x>700?19:6};
  const player={active:true,setPanel(){},issue:async c=>{orders.push(c);return {};}};
  const input=tutorialInput(canvas,hud,assert.fail,player,{back(){},sowingTimeout:25});
  const tap=x=>{
    for(const ev of ['pointerdown','pointerup'])
      canvas.emit(ev,{pointerId:1,button:0,clientX:x,clientY:100});
  };
  try {
    tap(20);tap(100);await new Promise(r=>setTimeout(r,0));
    tap(150);await new Promise(r=>setTimeout(r,0));
    assert.deepEqual(orders,[{action:'growth'},{action:'growth'}]);
    assert(armed);
    await new Promise(r=>setTimeout(r,55));
    assert(!armed);
    tap(20);assert(armed);tap(380);assert(!armed);
  } finally {input.close();}
});

test('one finger draws a wall, two fingers discard it before moving the camera', async () => {
  const canvas = new Surface(), calls=[], sent=[], camera=[];
  canvas.ownerDocument={defaultView:new Surface()};
  canvas.width=800; canvas.height=400;
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:400,height:200});
  const player={active:true,setPanel(){},issue:async c=>{sent.push(c);}};
  const hud={guideHit:()=>6,wallMode:()=>true,panelOpen:()=>false,camera:(...p)=>camera.push(p),
    panelInput(id,x,y){calls.push([id,x,y]);return id===302 ? {action:'wall'} : null;}};
  const input=tutorialInput(canvas,hud,assert.fail,player,{back(){}});
  const touch=(type,x,y,pointerId=1)=>canvas.emit('pointer'+type,
    {pointerType:'touch',pointerId,clientX:x,clientY:y,button:0});
  try {
    touch('down',50,70); touch('move',100,90); touch('up',120,110);
    assert.deepEqual(calls,[[300,100,140],[301,200,180],[302,240,220]]);
    assert.deepEqual(sent,[{action:'wall'}]);
    assert.equal(camera.length,0);
    await new Promise(resolve=>setTimeout(resolve,0));
    touch('down',50,70); touch('move',70,70); touch('down',160,70,2);
    touch('move',200,70,2); touch('up',200,70,2); touch('up',70,70);
    assert.equal(calls.at(-1)[0],303);
    assert.ok(camera.length);
    assert.equal(sent.length,1);
  } finally { input.close(); }
});

test('a live lesson allows ticks after hiring and at night, without losing the reading', async () => {
  const {campaignPlayback}=await import('./campaign-playback.mjs');
  const previous=globalThis.document, doc=globalThis.document=new Surface();
  doc.hidden=false;
  try {
    for (const [time,workers,id] of [[0,1,'basic.work'],[500,0,'mechanic.first-raid']]) {
      const reading={time,workers,elapsed:time,raid:!workers,actors:[],hiring:false,result:null,pauses:[],
        tutorial:{presentation:{id}},waitingForFirstHire:false};
      const module={_wildClockOpen:()=>1,_wildClockFrame(){},_wildClockResume(){},_wildClockClose(){},
        _wildClockTake:()=>.05,_wildClockConfirm(){}};
      const request=await new Promise((resolve,reject)=>{
        let req;
        const player=campaignPlayback(module,async input=>{
          req=input;
          return {...reading,advanceAck:{requestId:input.requestId,inputSecondsConsumed:.05,inputMicrosConsumed:50000}};
        },()=>{player.close();resolve(req);},reject,()=>{});
        player.update(reading);
      });
      assert.equal(request.action,'advance');
      assert.equal(request.narrating,id);
    }
  } finally {globalThis.document=previous;}
});

for (const tool of ['center','plant']) {
  test('pointed ' + tool + ' dismisses a multi-page lesson and opens once on confirmation', async () => {
    const f = fixture(), picker = [];
    f.hud.guideHit = () => 3;
    f.hud.seedPicker = v => picker.push(v);
    f.input.publish(state('basic.' + tool));
    f.setLocal();
    for (let i=0;i<2;++i) {
      const touch = {button:0,pointerId:i,clientX:60,clientY:45};
      f.canvas.emit('pointerdown', touch);
      f.canvas.emit('pointerup', touch);
    }
    assert.deepEqual(f.sends, [{action:'tutorialDismiss', messageId:'basic.' + tool, variant:'v', automatic:false}]);
    f.input.publish({tutorial:{presentation:null},day:1,center:tool==='plant',workers:0,hiring:false,
                     placed:{plants:[]},initialPreparation:true});
    assert.deepEqual(picker, []);
    f.resolve();
    await tick();
    assert.deepEqual(picker,tool==='plant'?[1]:[]);
    assert.deepEqual(f.sends.slice(1),tool==='center'?[{action:'tutorialGuide',toolKind:'center'}]:[]);
    f.input.close();
  });
}
test('a later lesson cannot trigger a stale shortcut', async () => {
  const f=fixture(), touch={button:0,pointerId:4,clientX:60,clientY:45};
  f.hud.guideHit=()=>3;
  f.input.publish(state('basic.center'));
  f.canvas.emit('pointerdown',touch);
  f.canvas.emit('pointerup',touch);
  f.input.publish(state('basic.introduction'));
  f.resolve();
  await tick();
  f.canvas.emit('pointerdown',touch);
  f.canvas.emit('pointerup',touch);
  assert.equal(f.sends.length,1);
  f.input.close();
});
