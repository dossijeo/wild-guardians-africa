import {campaignChannel} from './campaign-channel.mjs';
import {campaignPlayback} from './campaign-playback.mjs';
import {tutorialInput} from './tutorial-input.mjs';

// The shell owns the canvas, renderer, audio gesture and persistence. A session
// owns one authority worker, a clock and input listeners. No GPU wait in send.
export function campaignSession({
  module,
  canvas,
  hud,
  snapshot,
  english = false,
  tutorial = true,
  seen = [],
  width = canvas.width,
  height = canvas.height,
  save,
  back,
  onState,
  onError = console.error
}) {
  if (typeof snapshot !== 'string' || !snapshot || typeof back !== 'function')
    throw TypeError('Expected campaign snapshot and exit handler');
  const channel = campaignChannel();
  let controls, playback, closed = false, latest, command, binary;
  function close() {
    if (closed) return;
    closed = true;
    channel.terminate();
    controls?.close();
    playback?.close();
    latest = binary = command = undefined;
  }
  function fail(error) {
    if (closed) return;
    close();
    onError(error);
  }
  function checkOpen() {
    if (closed) throw new DOMException('Campaign closed', 'AbortError');
  }
  async function send(input) {
    const packet = await channel.send(input);
    checkOpen();
    command = input;
    binary = packet.binary.length ? packet.binary : undefined;
    return packet.state;
  }
  function publish(state) {
    if (closed) return;
    try {
      controls.publish(state);
      latest = state;
      if (state.save) {
        latest = {...state};
        delete latest.save;
      }
      hud.publish(latest, width, height, english, binary);
      onState?.(state, command, binary);
    } catch (error) {
      fail(error);
    }
  }
  async function guide(input) {
    try {
      const dismiss = input.action === 'tutorialDismiss';
      let state = await send(dismiss ? {...input, narrating: null} : input);
      if (dismiss && state.tutorial?.value === true && !state.tutorial.presentation && !state.note) {
        state = await send({action: 'tutorialUpdate', narrating: null});
        command = input;
      }
      playback.update(state);
      publish(state);
    } catch (error) {
      fail(error);
    }
  }
  async function start() {
    const input = {action: 'start', snapshot};
    if (tutorial) input.tutorial = {enabled: true, seen, language: english ? 'en' : 'es'};
    const packet = await channel.send(input);
    checkOpen();
    let first = packet.state;
    command = {action: 'start'};
    binary = packet.binary.length ? packet.binary : undefined;
    if (first.note) throw Error(first.note);
    if (tutorial && !Array.isArray(first.tutorial?.profileRecords))
      throw Error('Missing tutorial projection');
    if (first.tutorial?.presentation) {
      first = await send({action: 'tutorialPresent', narrating: null});
      if (first.note) throw Error(first.note);
    }
    const ground = packet.ground;
    if (!ground || !await hud.loadTerrain(ground)) throw Error('Terrain unavailable');
    checkOpen();
    if (!await hud.loadProps(ground)) throw Error('Props unavailable');
    checkOpen();
    if (!await hud.loadPlacement(ground, first.placed)) throw Error('Placement unavailable');
    checkOpen();
    hud.lightScene();
    hud.startActors();
    playback = campaignPlayback(module, send, publish, fail, hud.player);
    controls = tutorialInput(canvas, hud, guide, playback, {
      save,
      back() {
        close();
        back();
      }
    });
    playback.update(first);
    publish(first);
    checkOpen();
    return first;
  }
  return {
    ready: start().catch(error => {
      close();
      throw error;
    }),
    get playback() {
      return playback;
    },
    get count() {
      return channel.count;
    },
    resize(w, h) {
      if (closed) return;
      width = w;
      height = h;
      if (latest) hud.publish(latest, width, height, english, binary);
    },
    close
  };
}
