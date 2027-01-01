import {test} from 'node:test';
import assert from 'node:assert/strict';
import {campaignSession} from './campaign-session.mjs';
class Target {
  events = new Map();
  addEventListener(n, f) {
    this.events.set(n, f)
  }
  removeEventListener(n) {
    this.events.delete(n)
  }
  emit(n, e = {}) {
    this.events.get(n)?.(e)
  }
}
const document = new Target();
document.hidden = true;
globalThis.document = document;
class FakeWorker {
  static last;
  constructor() {
    FakeWorker.last = this;
    this.sent = [];
    this.stopped = 0
  }
  postMessage(m) {
    this.sent.push(structuredClone(m))
  }
  terminate() {
    this.stopped++
  }
  reply(state, bytes = [1], ground) {
    let j = new TextEncoder().encode(JSON.stringify(state)),
        buf = new ArrayBuffer(12 + j.length + bytes.length), v = new DataView(buf);
    v.setUint32(0, 0x57475031, false);
    v.setUint32(4, j.length, true);
    v.setUint32(8, bytes.length, true);
    new Uint8Array(buf, 12, j.length).set(j);
    new Uint8Array(buf, 12 + j.length).set(bytes);
    this.onmessage?.({data: {id: this.sent.length, frame: buf, ground}});
    return buf
  }
}
globalThis.Worker = FakeWorker;
const ground = {
  tiles: new Float32Array([1])
},
      base = {
        pauses: [],
        hiring: false,
        result: null,
        placed: {plants: []},
        day: 2,
        center: false
      };
function context(options = {}) {
  let keyboard = new Target(), canvas = new Target();
  canvas.width = 1280;
  canvas.height = 720;
  canvas.style = {};
  canvas.ownerDocument = {defaultView: keyboard};
  canvas.getBoundingClientRect = () => ({left: 0, top: 0, width: 1280, height: 720});
  let pubs = [], hud = {
    publish: (...a) => pubs.push(a),
    loadTerrain: async () => true,
    loadProps: async () => true,
    loadPlacement: async () => true,
    lightScene() {},
    startActors() {},
    player() {},
    guideHit: () => 1,
    interruptGuide() {},
    nextGuidePage: () => false,
    hireInput: () => [1, 0, 0, 0],
    ...options.hud
  };
  let clock = {_wildClockOpen: () => 1, _wildClockFrame() {}, _wildClockResume() {}, _wildClockClose() {}, ...options.clock};
  let errors = [];
  const session = campaignSession({
    module: clock,
    canvas,
    hud,
    snapshot: options.slotId ? undefined : 'large-snapshot',
    slotId: options.slotId,
    store: options.store,
    onSaveError: options.onSaveError,
    onSaved: options.onSaved,
    onLoad: options.onLoad,
    back() {},
    onError: e => errors.push(e),
    tutorial: options.slotId ? options.tutorial : options.tutorial ?? false,
    enterWorld: options.enterWorld,
    sound: options.sound,
    firstSubmitted: options.firstSubmitted,
    onState: options.onState
  });
  return {
    session, canvas, hud, pubs, worker: FakeWorker.last, errors
  }
}
const tick = () => new Promise(r => setTimeout(r, 0));
function click(c) {
  c.canvas.emit('pointerdown', {clientX: 5, clientY: 5, pointerId: 1, button: 0, preventDefault() {}});
  c.canvas.emit('pointerup', {clientX: 5, clientY: 5, pointerId: 1, button: 0, preventDefault() {}})
}
test('a restored field waits for its first draw without charging the opening time', async () => {
  let drawn, reads = 0;
  const frames = [];
  const c = context({
    slotId: 'field', store: {native:true, async load() {return '{}';}},
    hud: {afterNextFieldDraw(callback) { drawn = callback; }},
    clock: {
      _wildClockFrame: (_, dt, paused) => frames.push({dt, paused}),
      _wildClockTake: () => .05, _wildClockConfirm() {},
      _wildFieldObservation: () => ++reads === 1 ? 1 : 0,
      UTF8ToString: () => JSON.stringify({visible:['plant-3']})
    }
  });
  const state = {...base, raid:false, actors:[], idleField:true, holdFastForward:false};
  try {
    await tick();
    document.hidden = false;
    c.worker.reply(state, [], ground);
    await c.session.ready;
    assert.equal(c.session.playback.speed, 5);
    await tick();
    assert.equal(c.worker.sent.length, 1);
    assert.equal(reads, 0);
    assert.ok(frames.every(f => f.paused && f.dt === 0));
    drawn();
    assert.deepEqual(frames.at(-1), {dt:0, paused:0});
    await tick();
    const first = c.worker.sent[1].command;
    assert.equal(first.action, 'advance');
    assert.deepEqual(first.microView.visible, ['plant-3']);
    c.worker.reply({...state, advanceAck:{requestId:first.requestId, inputSecondsConsumed:.05}});
    await tick();
    await tick();
    assert.equal(c.worker.sent[2].command.action, 'advance');
    assert.equal(c.worker.sent[2].command.microView, undefined);
  } finally {
    document.hidden = true;
    c.session.close();
  }
  assert.deepEqual(c.errors, []);
});
for (const outcome of ['resume', 'paused', 'closed', 'failed']) {
  test('restoring waits for first GPU completion before timing the field — ' + outcome, async () => {
    let draw, resolve, reject, submissions = 0;
    const frames = [];
    const c = context({
      slotId: 'field', store: {native:true, async load() {return '{}';}},
      firstSubmitted() {
        ++submissions;
        return new Promise((ok, bad) => {resolve = ok; reject = bad;});
      },
      hud: {afterNextFieldDraw(callback) { draw = callback; }},
      clock: {
        _wildClockFrame: (_, dt, paused) => frames.push({dt, paused}),
        _wildClockTake: () => .05
      }
    });
    try {
      await tick();
      document.hidden = false;
      c.worker.reply({...base, raid:false, actors:[], idleField:true, holdFastForward:false}, [], ground);
      await c.session.ready;
      assert.equal(submissions, 0);
      draw();
      await tick();
      assert.equal(submissions, 1);
      assert.equal(c.worker.sent.length, 1);
      assert.ok(frames.every(f => f.paused && f.dt === 0));
      if (outcome === 'closed') c.session.close();
      if (outcome === 'paused') assert.ok(c.session.playback.control(11));
      const before = frames.length;
      const failure = new Error('device lost during first submission');
      if (outcome === 'failed') reject(failure);
      else resolve();
      await tick();
      await tick();
      assert.deepEqual(c.errors, outcome === 'failed' ? [failure] : []);
      assert.equal(c.worker.sent.length, outcome === 'resume' ? 2 : 1);
      if (outcome === 'resume') {
        assert.deepEqual(frames[before], {dt:0, paused:0});
        assert.equal(c.worker.sent[1].command.action, 'advance');
      }
      if (outcome === 'closed') assert.equal(frames.length, before);
      if (outcome === 'paused') assert.ok(c.session.playback.paused);
      if (outcome === 'failed') assert.equal(c.worker.stopped, 1);
    } finally {
      document.hidden = true;
      c.session.close();
    }
  });
}
for (const sound of [false, true]) {
  test('restored guide prepares models before speech and the first publication, sound=' + sound, async () => {
    const order = [];
    let release, primed;
    const c = context({
      slotId: 'guide', sound, store: {native:true, async load() {return '{}';}},
      hud: {
        startActors() { order.push('start'); },
        async prepareActors(state, bytes) {
          primed = state;
          assert.equal(bytes[0], 8);
          await new Promise(resolve => { release = resolve; });
          order.push('models');
        },
        async prepareSpeech() { order.push('speech'); }
      }
    });
    try {
      const state = {...base, tutorial: {profileRecords: [], presentation: {id:'intro'}}};
      await tick();
      c.worker.reply(state, [7], ground);
      await tick();
      assert.equal(c.worker.sent[1].command.action, 'tutorialPresent');
      c.worker.reply(state, [8]);
      await tick();
      assert.deepEqual(order, ['start']);
      assert.equal(c.pubs.length, 0);
      assert.equal(c.session.playback, undefined);
      release();
      await c.session.ready;
      assert.deepEqual(order, sound ? ['start','models','speech'] : ['start','models']);
      assert.equal(c.pubs.length, 1);
      assert.equal(c.pubs[0][0], primed);
      assert.equal(c.worker.sent.length, 2);
      assert.deepEqual(c.errors, []);
    } finally { c.session.close(); }
  });
}
for (const state of ['paused', 'closed']) {
  test('a delayed first draw respects a ' + state + ' session', async () => {
    let drawn;
    const c = context({
      slotId: 'field', store: {native: true, async load() { return '{}'; }},
      hud: {afterNextFieldDraw(callback) { drawn = callback; }},
      clock: {_wildClockTake: () => .05}
    });
    try {
      await tick();
      document.hidden = false;
      c.worker.reply(base, [], ground);
      await c.session.ready;
      if (state === 'closed') c.session.close();
      else assert.ok(c.session.playback.control(11));
      drawn();
      await tick();
      assert.equal(c.worker.sent.length, 1);
      if (state === 'paused') assert.ok(c.session.playback.paused);
      assert.deepEqual(c.errors, []);
    } finally {
      document.hidden = true;
      c.session.close();
    }
  });
}
test('a confirmed WGP1 field reaches the clock and HUD once, without an extra worker request', async () => {
  const updates = [];
  const c = context({tutorial:false,hud:{player:(active,paused,speed)=>updates.push([active,paused,speed])}});
  try {
    c.worker.reply({...base,elapsed:420,raid:false,actors:[],idleField:true,holdFastForward:false},[],ground);
    await c.session.ready;
    assert.equal(c.session.playback.speed,1);
    document.hidden=false;
    document.emit('visibilitychange');
    assert.equal(c.session.playback.speed,5);
    assert.deepEqual(updates.at(-1),[true,false,5]);
    assert.equal(c.worker.sent.length,1);
  } finally {
    document.hidden=true;
    c.session.close();
  }
});
test('a native guide query keeps the placement tool and clock stopped until planting', async () => {
  const c = context({tutorial: true});
  const site = {...base, workers: 0, day: 1, center: true};
  c.worker.reply({...site, tutorial: {profileRecords: [], presentation: null}}, [], ground);
  await c.session.ready;
  try {
    const key = key => c.canvas.ownerDocument.defaultView.emit('keydown', {key, preventDefault() {}});
    key('c');
    await tick();
    assert.equal(c.worker.sent.at(-1).command.action, 'tutorialGuide');
    c.worker.reply({...site, guide: {toolKind: 'plant', target: {target: 'plant-site', position: [10, 3, 5]}}});
    await tick();
    assert.equal(c.session.playback.active, false);
    key('Enter');
    await tick();
    assert.deepEqual(c.worker.sent.at(-1).command, {action: 'plant', x: 10, z: 5, crop: 0});
    assert.deepEqual(c.errors, []);
  } finally {
    c.session.close();
  }
});
test('a confirmed guide placement keeps the last orbit before publishing the tool change', async () => {
  for (const tool of ['center', 'plant']) for (const reject of [false, true]) {
    const events = [];
    let orbit = 60;
    const c = context({tutorial: true, hud: {
      camera(action) { events.push([action, orbit]); return true; },
      publish() { events.push('publish'); }
    }});
    const site = {...base, workers: 0, day: 1, center: tool === 'plant'};
    const tutorial = {profileRecords: [], presentation: null};
    c.worker.reply({...site, tutorial}, [], ground);
    await c.session.ready;
    try {
      const key = key => c.canvas.ownerDocument.defaultView.emit('keydown', {key, preventDefault() {}});
      key(tool === 'center' ? 'b' : 'c');
      await tick();
      c.worker.reply({...site, guide: {toolKind: tool, sequence: 4,
                                      target: {target: tool + '-site', position: [83, 7, 0]}}});
      await tick();
      events.length = 0;
      orbit = 71;
      key('Enter');
      key('Enter');
      await tick();
      assert.equal(c.worker.sent.length, 3);
      assert.equal(c.worker.sent.at(-1).command.action, tool);
      assert.deepEqual(events, []);
      orbit = 83;
      const accepted = tool === 'center' ? {center: true} : {placed: {plants: [{x: 83, z: 0}]}};
      c.worker.reply({...site, tutorial, ...(reject ? {note: 'blocked'} : accepted)});
      await tick();
      c.session.resize(960, 540);
      assert.deepEqual(events, reject ? ['publish', 'publish'] : [[7, 83], 'publish', 'publish']);
      assert.deepEqual(c.errors, []);
    } finally {
      c.session.close();
    }
  }
});
test('effects follow replies once, never the initial snapshot, resize or teardown', async () => {
  const audio = [];
  const c = context({hud: {guideHit: () => 80, acceptEffects: ids => audio.push(...ids),
                           clearEffects: () => audio.push('clear')}});
  c.worker.reply({...base, hiring: true, cues: ['old']}, [], ground);
  await c.session.ready;
  click(c);
  await tick();
  c.worker.reply({...base, cues: ['npc_hit', 'npc_fall']});
  await tick();
  c.session.resize(640, 360);
  c.session.resize(1280, 720);
  c.session.close();
  c.session.close();
  assert.deepEqual(audio, ['npc_hit', 'npc_fall', 'clear']);
});
test('music opt-in, restored baseline, immediate effect fallback and dawn suppression', async () => {
  const heard = [], consumed = [];
  const c = context({hud: {
    acceptMusic({music}) {
      consumed.push(music.sequence);
      if (music.sequence === 3) return 'game_attack_alert';
    },
    acceptEffects(ids) { heard.push(...ids); }
  }});
  assert.equal(c.worker.sent[0].command.musicEvents, 1);
  c.worker.reply({...base, music: {sequence: 1, starting: true, facts: []}}, [], ground);
  await c.session.ready;
  for (const [sequence, id, type] of [[2,'alert','RaidSpawned'], [3,'alert','RaidSpawned'], [4,'over','Dawn']]) {
    const reply = c.session.playback.issue({action:'test'});
    await tick();
    c.worker.reply({...base, music: {sequence, facts: [[type]]}, cues: ['game_attack_' + id, 'npc_hit']});
    await reply;
  }
  c.session.resize(640, 360);
  c.session.close();
  assert.deepEqual(consumed, [1,2,3,4]);
  assert.deepEqual(heard, ['game_attack_alert', 'npc_hit', 'npc_hit', 'npc_hit']);
});
test('no tutorial reopens and hires', async () => {
  let c = context({hud: {guideHit: () => 80}});
  assert.equal(c.worker.sent[0].command.snapshot, 'large-snapshot');
  assert.equal(c.worker.sent[0].command.tutorial, undefined);
  c.worker.reply({...base, hiring: true}, [7], ground);
  await c.session.ready;
  click(c);
  await tick();
  assert.equal(c.worker.sent[1].command.action, 'hire');
  c.worker.reply({...base, hiring: false}, [9]);
  await tick();
  assert.equal(c.pubs.at(-1)[0].hiring, false);
  c.session.close()
});
test('world prepares under the opening without publishing a reading or advancing the clock', async () => {
  let enter, prepared = false;
  const gate = new Promise(resolve => {enter = resolve;});
  const order = [], progress = [];
  const c = context({tutorial: true, sound: true, onLoad: n => progress.push(Math.round(1000*n)), hud: {
    lightScene() {prepared = true;},
    loadPlacement(ground, view, page) { page(1); page(5); return true; },
    prepareActors(state, binary, english, models, installed) {
      assert.equal(state.tutorial, undefined);
      installed(1); installed(6);
      order.push('crew');
    },
    prepareSpeech() {order.push('speech');}
  }, firstSubmitted() {order.push('gpu');}, enterWorld() {order.push('world'); return gate;}});
  const state = {...base, tutorial: {profileRecords: [], presentation: {id: 'intro'}}};
  c.worker.reply(state,[7],ground);
  await tick();
  assert(prepared);
  assert.deepEqual(order,['crew','speech','gpu','world']);
  assert.deepEqual(progress,[150,230,370,425,590,610,675,935,950]);
  assert.equal(c.pubs.length, 0);
  assert.equal(c.session.playback, undefined);
  assert.equal(c.worker.sent.length, 1);
  enter();
  await tick();
  assert.equal(c.worker.sent[1].command.action, 'tutorialPresent');
  c.worker.reply(state,[8]);
  await c.session.ready;
  assert.equal(c.pubs.length,1);
  assert.equal(c.pubs[0][4][0],8);
  c.session.close();
});
test('close during start and channel failure', async () => {
  let c = context();
  let ready = c.session.ready;
  c.session.close();
  await assert.rejects(ready);
  assert.equal(c.pubs.length, 0);
  assert.equal(c.worker.stopped, 1);
  c = context();
  ready = c.session.ready;
  c.worker.onerror({message: 'bad'});
  await assert.rejects(ready, /bad/);
  assert.equal(c.pubs.length, 0)
});
test('resize pairs published state with its bytes while a follow-up is pending', async () => {
  const events = [], pauses = [];
  let c = context({tutorial: true, hud: {
    acceptField: state => events.push(...(state.waterAudio ?? [])),
    acceptFeedback: facts => events.push(...facts.payments, facts.spell),
    pauseField: value => pauses.push(value)
  }});
  let s = {...base, tutorial: {value: true, profileRecords: [], presentation: null}};
  c.worker.reply(s, [1], ground);
  await c.session.ready;
  const next = {...s, tutorial: {...s.tutorial, presentation: {id: 'hi', text: 'Hi'}}};
  let promise = c.session.playback.issue({action: 'test'});
  await tick();
  c.worker.reply(next, [2]);
  await promise;
  click(c);
  await tick();
  assert.equal(c.worker.sent.at(-1).command.action, 'tutorialDismiss');
  c.worker.reply({...s, waterAudio: ['can-start'], hudFeedback: {payments:['14'], spell:'growth'}}, [3]);
  await tick();
  assert.equal(c.worker.sent.at(-1).command.action, 'tutorialUpdate');
  c.session.resize(640, 360);
  assert.equal(c.pubs.at(-1)[4][0], 2);
  c.worker.reply({...s, waterAudio: ['can-stop'], hudFeedback: {payments:['-5'], spell:'shield'}}, [4]);
  await tick();
  assert.equal(c.pubs.at(-1)[4][0], 4);
  c.session.resize(640, 360);
  assert.deepEqual(events, ['can-start', '14', 'growth', 'can-stop', '-5', 'shield']);
  assert.deepEqual(pauses, [true, true]); // Hidden throughout, no pause/resume on reading.
  try {
    document.hidden = false;
    document.emit('visibilitychange');
    c.session.playback.setPanel(true);
    c.session.playback.setPanel(false);
    c.session.playback.control(11);
    assert.deepEqual(pauses.slice(-4), [false, true, false, true]);
  } finally {
    document.hidden = true;
    c.session.close();
  }
});
test('close during async loading prevents publication', async () => {
  let release;
  let gate = new Promise(r => release = r);
  let c = context({hud: {loadTerrain: () => gate}});
  c.worker.reply(base, [1], ground);
  await tick();
  c.session.close();
  release(true);
  await assert.rejects(c.session.ready, e => e.name === 'AbortError');
  assert.equal(c.pubs.length, 0)
});
test('save delivered once but omitted from resize publication', async () => {
  let observed = [];
  let c = context({onState: s => observed.push(s)});
  c.worker.reply({...base, save: 'large-save'}, [8], ground);
  await c.session.ready;
  assert.equal(observed[0].save, 'large-save');
  assert.equal(c.pubs[0][0].save, undefined);
  c.session.resize(600, 400);
  assert.equal(c.pubs.at(-1)[0].save, undefined);
  c.session.close()
});

test('storage failure keeps the campaign open and permits retry after the transaction', async () => {
  const events = [];
  let resolveSave;
  const photo = Promise.resolve(new Blob(['picture'], {type: 'image/png'}));
  const c = context({
    store: {
      async save(text, image) {
        assert.equal(image, photo);
        assert.equal(text, 'checkpoint');
        if (!events.length) throw Error('Storage unavailable');
        return new Promise(resolve => { resolveSave = resolve; });
      }
    },
    onSaved: row => events.push(row.id),
    onSaveError: error => events.push(error.message),
    hud: {
      capture: () => photo,
      panelInput: () => ({action: 'save'}),
      panelOpen: () => false,
      saveNotice: ok => events.push(ok)
    }
  });
  c.worker.reply(base, [], ground);
  await c.session.ready;
  click(c);
  c.worker.reply({...base, save: 'checkpoint'});
  await tick();
  assert.deepEqual(events, [false, 'Storage unavailable']);
  assert(c.session.playback.active);
  click(c);
  c.worker.reply({...base, save: 'checkpoint'});
  await tick();
  click(c);
  assert.equal(c.worker.sent.length, 3);
  assert.equal(events.length, 2);
  resolveSave({id: 'slot'});
  await tick();
  assert.deepEqual(events, [false, 'Storage unavailable', true, 'slot']);
  assert.deepEqual(c.errors, []);
  c.session.close();
});

test('a failed preview still saves the exact checkpoint and never publishes on rejection', async () => {
  const saved = [];
  let captures = 0;
  const c = context({
    store: {async save(text, photo) { saved.push([text, photo]); }},
    hud: {
      capture() {
        ++captures;
        throw Error('canvas unavailable');
      },
      panelInput: () => ({action: 'save'}),
      panelOpen: () => false
    }
  });
  c.worker.reply(base, [], ground);
  await c.session.ready;
  click(c);
  assert.equal(captures, 1);
  c.worker.reply({...base, note: 'refused'});
  await tick();
  assert.equal(saved.length, 0);
  click(c);
  assert.equal(captures, 2);
  c.worker.reply({...base, save: 'raw checkpoint'});
  await tick();
  assert.deepEqual(saved, [['raw checkpoint', undefined]]);
  assert.deepEqual(c.errors, []);
  c.session.close();
});

test('restoring primes only arrivals and imminent raids after the worker accepts the slot', async () => {
  const active = {time:10, nightPlan:{at:10.15, done:false, group:['hyena','lion','hyena']}};
  for (const [save, expected] of [
    [active, ['hyena','lion','guardian']],
    [{...active, time:9.999}, undefined],
    [{...active, time:10.151}, undefined],
    [{...active, nightPlan:{...active.nightPlan, done:true}}, undefined],
    [{...active, nightPlan:undefined, raid:{}}, ['guardian']],
    [{...active, workers:[
      {status:'arriving',profile:'youngFemale'}, {status:'arriving',profile:'youngFemale'},
      {status:'working',profile:'youngMale'}]}, ['youngFemale','hyena','lion','guardian']]
  ]) {
    const snapshot = JSON.stringify(save), requests = [];
    const c = context({
      slotId:'saved', store:{native:true, async load() {return snapshot;}},
      hud:{prepareActors(state, bytes, en, models) { requests.push(models); }}
    });
    try {
      await tick();
      assert.equal(c.worker.sent[0].command.snapshot, snapshot);
      assert.equal(requests.length, 0);
      c.worker.reply(base, [], ground);
      await c.session.ready;
      assert.deepEqual(requests, [expected]);
      assert.equal(c.worker.sent.length, 1);
      assert.equal(c.pubs[0][0].openingModels, undefined);
    } finally { c.session.close(); }
  }
});
test('native slots restore guide state unless explicitly disabled', async () => {
  const reading = {reading:'magic.growth'};
  for (const [native, tutorial, guide, expected] of [
    [true, undefined, reading, true], [true, false, reading, false], [false, undefined, reading, false],
    [true, undefined, {step:'intro'}, false], [true, undefined, {step:'done'}, false],
    [true, undefined, {step:'observe'}, true], [true, undefined, {seen:['basic.work']}, true],
    [true, undefined, {pending:['magic.growth']}, true]
  ]) {
    const snapshot = JSON.stringify({tutorial:guide});
    const c = context({slotId: 'saved', store: {native, async load() {return snapshot;}}, tutorial});
    await tick();
    const start = c.worker.sent[0].command;
    assert.equal(start.snapshot, snapshot);
    assert.equal(!!start.tutorial?.enabled, expected);
    c.worker.reply({...base, tutorial: {profileRecords: [], presentation: null}}, [], ground);
    await c.session.ready;
    c.session.close();
  }
});

test('closing during a slot read does not send a late start', async () => {
  let load;
  const c = context({slotId: 'pending', store: {
    load: () => new Promise(resolve => { load = resolve; })
  }});
  c.session.close();
  load('unused');
  await assert.rejects(c.session.ready, error => error.name === 'AbortError');
  assert.equal(c.worker.sent.length, 0);
  assert.equal(c.worker.stopped, 1);
});
