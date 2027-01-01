import {readFile} from 'node:fs/promises';
import {tutorialVoice} from './tutorial-voice.mjs';
const check = (v, s) => {
  if (!v) throw Error(s)
};
const dir = process.env.WILD_TUTORIAL_DIR;
if (!dir) throw Error('Set WILD_TUTORIAL_DIR to the generated tutorial directory');
const index = JSON.parse(await readFile(dir + '/index.json', 'utf8'));
check(index.version === 1 && index.complete && index.records.length > 0, 'real index');
for (const r of index.records) {
  check(
      typeof r.id === 'string' && typeof r.text === 'string' && ['es', 'en'].includes(r.language) &&
          typeof r.variant === 'string' && typeof r.voiceId === 'string' &&
          /^[a-zA-Z0-9._-]+\.opus$/.test(r.path),
      'real record');
  await readFile(dir + '/' + r.path, {
    flag: 'r'
  }).then(b => check(b.indexOf('OpusHead') >= 0, 'Opus'));
}
const es = index.records.find(r => r.id === 'basic.introduction' && r.language === 'es');
const en = index.records.find(r => r.id === 'basic.introduction' && r.language === 'en');
check(es && en, 'intro languages');
let sources = [], calls = [], warnings = [], release;
let delay = false;
const ctx = {
  state: 'suspended',
  currentTime: 3,
  destination: {},
  async resume() {
    this.state = 'running'
  },
  async close() {
    this.state = 'closed'
  },
  async decodeAudioData(data) {
    return data
  },
  createBufferSource() {
    let s = {
      connect() {},
      disconnect() {},
      start() {
        this.started = true
      },
      stop() {
        this.stopped = true;
        this.onended?.()
      }
    };
    sources.push(s);
    return s
  }
};
const fetch = async (url, {signal}) => {
  calls.push(String(url));
  if (String(url).endsWith('index.json')) return {ok: true, json: async () => index};
  if (delay) await new Promise(r => release = r);
  if (signal.aborted) throw Error('aborted');
  return {
    ok: true, arrayBuffer: async () => new ArrayBuffer(4)
  }
};
let gate, unblock;
const ended=[];
const voice = tutorialVoice({
  fetch, createContext: () => ctx, warn: s => warnings.push(s),
  onEnded: id => ended.push(id),
  beforeStart(signal) {
    if (gate) return new Promise(resolve => {
      unblock = resolve;
      signal.addEventListener('abort', resolve, {once: true});
      gate(signal);
    });
  }
});
const state = r => ({hiring: false, tutorial: {presentation: {id: r.id, variant: r.variant, text: r.text}}});
voice.publish(state(es));
check(calls.length === 0, 'fetch before enable');
let entered = new Promise(resolve => gate = resolve);
check(await voice.enable(), 'enable');
const firstSignal = await entered;
check(!voice.observe() && !sources.length, 'no sound before portrait');
voice.publish(null);
check(firstSignal.aborted, 'dismiss during preparation');
await voice.settle();
check(!sources.length, 'no late playback');
entered = new Promise(resolve => gate = resolve);
voice.publish(state(es));
await entered;
ctx.currentTime += 2;
gate = null;
unblock();
await voice.settle();
check(voice.observe()?.seconds === 0, 'clock starts after preparation');
check(voice.observe()?.voiceId === es.voiceId, 'spanish');
ctx.currentTime += .75;
check(voice.observe().seconds === .75, 'audio clock');
voice.interrupt();
check(!voice.observe() && sources[0].stopped, 'interrupt');
voice.publish(state(es));
await voice.settle();
check(sources.length === 1, 'repeat');
voice.publish(state(en), true);
await voice.settle();
check(voice.observe()?.voiceId === en.voiceId, 'english');
delay = true;
voice.publish(state(es));
await Promise.resolve();
await Promise.resolve();
voice.publish(state(en), true);
if (release) release();
delay = false;
await voice.settle();
check(voice.observe()?.voiceId === en.voiceId, 'late work');
check(!ended.length, 'manual interruption must not auto-dismiss');
sources.at(-1).onended();
sources.at(-1).onended();
check(ended.length === 1 && ended[0] === en.id && !voice.observe(), 'natural end once');
voice.publish(
    {hiring: true, tutorial: {presentation: state(es).tutorial.presentation, hiringNarration: null}});
check(voice.observe() === null, 'hiring');
for (const language of ['es','en']) {
  const hire = index.records.find(r=>r.id==='basic.hiring' && r.language===language);
  check(hire, 'hiring language');
  const overlay = {hiring:true, tutorial:{presentation:null, hiringNarration:state(hire).tutorial.presentation}};
  voice.publish(overlay, language==='en');
  await voice.settle();
  check(voice.observe()?.voiceId===hire.voiceId, 'audio over hiring');
  const count=sources.length;
  voice.publish(overlay, language==='en');
  await voice.settle();
  check(sources.length===count, 'crew selection must not restart narration');
}
voice.publish(null);
const resumed = state(es), fetched = calls.length;
resumed.tutorial.presentation.narrate = false;
voice.publish(resumed);
await voice.settle();
check(calls.length === fetched && !voice.observe(), 'restored text must not restart narration');
voice.publish({tutorial: {presentation: {id: 'missing', text: 'missing'}}});
await voice.settle();
check(warnings.length === 1 && !voice.observe(), 'failure silence');
await voice.close();
voice.publish(state(es));
check(ctx.state === 'closed' && !voice.observe(), 'close');
console.log('tutorial voice tests passed; records', index.records.length);
