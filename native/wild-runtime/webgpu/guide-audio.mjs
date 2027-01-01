import {tutorialVoice} from './tutorial-voice.mjs';
import {eventAudio} from './event-audio.mjs';
import {musicAudio} from './music-audio.mjs';
import {scoreAudio} from './score-audio.mjs';
import {cues, cueGains, fieldClips, musicEnabled, scoreEnabled} from './event-catalog.mjs';
import {fieldAudio} from './field-audio.mjs';

// The audio clock is the only per-frame input. Skeleton and mouth curves
// remain in the renderer; no JS arrays of transforms cross this boundary.
export function guideAudio(module, refresh) {
  let resume, ended, hiring = false;
  let effects, field, music, paused = true;
  let sounds = true, songs = true, effectsBus, musicBus;
  function bus(context, enabled) {
    const node = context.createGain();
    node.gain.value = +enabled;
    node.connect(context.destination);
    return node;
  }
  function mix(sound, music) {
    sounds = sound;
    songs = music;
    if (effectsBus) effectsBus.gain.value = +sound;
    if (musicBus) musicBus.gain.value = +music;
  }
  const voice = tutorialVoice({
    destination: () => effectsBus,
    onEnabled(context) {
      effectsBus ??= bus(context, sounds);
      musicBus ??= bus(context, songs);
      effects ??= eventAudio(context, cues, {gains: cueGains, destination:effectsBus});
      if (musicEnabled)
        music ??= musicAudio(module, context, {destination:musicBus,
          score: scoreEnabled ? scoreAudio(module, context, {destination:musicBus}) : null});
      field ??= fieldAudio(module, context, fieldClips, {destination:effectsBus});
      field.pause(paused);
    },
    onEnded: (id, variant, text) => ended?.(id, variant, text),
    async beforeStart(signal) {
      // Only gate local playback. Campaign replies and input stay independent.
      if (closed || signal.aborted || hiring) return;
      if (!module._wildGuideVisible()) {
        await new Promise(resolve => {
          const wake = () => {
            signal.removeEventListener('abort', wake);
            if (resume === wake) resume = null;
            resolve();
          };
          resume = wake;
          signal.addEventListener('abort', wake, {once: true});
        });
      }
      if (!closed && !signal.aborted) await (preparing ??= install());
    }
  });
  const controller = new AbortController();
  let preparing, ready = false, bound = null, closed = false;
  async function load(name, limit) {
    const url = new URL('./tutorial/' + name, import.meta.url);
    const response = await fetch(url, {signal: controller.signal});
    if (!response.ok || +response.headers.get('Content-Length') > limit) throw Error(name);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > limit) throw Error(name);
    return bytes;
  }
  async function install() {
    try {
      const [tracks, gestures] = await Promise.all(
          [load('guardian-tracks.json', 4 * 1024 * 1024), load('gestures.json', 1024 * 1024)]);
      if (closed) return;
      const p = module._wildPlacementBuffer(tracks.length + gestures.length);
      if (!p) throw Error('Speech staging');
      module.HEAPU8.set(tracks, p);
      module.HEAPU8.set(gestures, p + tracks.length);
      if (!module._wildInstallSpeech(tracks.length, gestures.length)) throw Error('Speech rig');
      ready = true;
      refresh();
    } catch (error) {
      if (!closed) console.warn('Using idle guide', error);
    }
  }
  return {
    prepareSpeech() { return preparing ??= install(); },
    enable: voice.enable,
    mix,
    acceptMusic: musicEnabled ? state => music?.accept(state) : undefined,
    acceptEffects(ids) { effects?.accept(ids); },
    acceptField(state) { field?.accept(state); },
    pauseField(value, suspendMusic = value) {
      paused = value;
      field?.pause(value);
      music?.pause(suspendMusic);
    },
    clearEffects() { music?.clear(); effects?.clear(); field?.clear(); paused = true; },
    onEnd(callback) { ended = callback; },
    interrupt: voice.interrupt,
    publish(state, en) { hiring = !!state.hiring; voice.publish(sounds ? state : {}, en); },
    observe: voice.observe,
    tick() {
      if (closed) return -1;
      if (resume && module._wildGuideVisible()) resume();
      const span = voice.observe();
      if (!ready || !span) return -1;
      if (bound !== span.voiceId) {
        const id = new TextEncoder().encode(span.voiceId);
        const p = id.length <= 128 && module._wildPlacementBuffer(id.length);
        if (!p) return -1;
        module.HEAPU8.set(id, p);
        if (!module._wildGuideVoice(id.length, +(span.language === 'en'))) return -1;
        bound = span.voiceId;
      }
      return span.seconds;
    },
    close() {
      closed = true;
      ended = null;
      controller.abort();
      music?.clear();
      field?.close();
      effects?.close();
      void voice.close();
    }
  };
}
