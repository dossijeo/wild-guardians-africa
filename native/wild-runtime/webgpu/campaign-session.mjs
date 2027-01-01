import {chapterSession} from './chapter-session.mjs';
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
  generateVillage = false,
  english = false,
  chapter,
  sound = false,
  store,
  slotId,
  tutorial,
  seen = [],
  width = canvas.width,
  height = canvas.height,
  save,
  onSaved,
  onSaveError = console.error,
  back,
  onState,
  onGardenTime,
  onLoad,
  setOptions,
  enterWorld,
  beforeResume,
  firstSubmitted,
  onError = console.error
}) {
  const restoring = slotId !== undefined;
  const saveInPlace = !save && store?.native && !!store.openSlot;
  let previousSlot;
  if (restoring && (!store || snapshot !== undefined || generateVillage)) throw TypeError('Expected store and slot only');
  if ((!restoring && (typeof snapshot !== 'string' || !snapshot)) || typeof back !== 'function')
    throw TypeError('Expected campaign snapshot and exit handler');
  const channel = campaignChannel();
  hud.wallSource?.(probe => channel.previewWall(probe));
  hud.cameraSource?.((cx, cz) => channel.camera(cx, cz));
  let controls, playback, closed = false, latest, command, binary, publishedBinary;
  function close() {
    if (closed) return;
    closed = true;
    chapters?.close();
    hud.cameraSource?.(null);
    channel.terminate();
    controls?.close();
    playback?.close();
    hud.clearEffects?.();
    latest = binary = command = publishedBinary = snapshot = undefined;
  }
  function fail(error) {
    if (closed) return;
    close();
    onError(error);
  }
  function checkOpen() {
    if (closed) throw new DOMException('Campaign closed', 'AbortError');
  }
  // Defer the hiring voice until the player finishes sowing.
  function visibleLesson(state) {
    if (!state.explainingHire && state.initialPreparation && !state.hiring && state.tutorial?.presentation?.id === 'basic.hiring')
      return {...state, tutorial: {...state.tutorial, presentation: null}};
    return state;
  }
  async function send(input) {
    if (saveInPlace && input.action === 'save') input = {...input,currentSlot:true};
    const packet = await channel.send(input);
    checkOpen();
    if (packet.ground) {
      if (!await hud.replaceLandscape(packet.ground, packet.state.placed))
        throw Error('Settlement terrain unavailable');
      checkOpen();
    }
    // Each accepted reply is consumed once, even when two replies feed one view.
    // Never replay effects on restore, resize or a redraw of the same snapshot.
    const replaced = hud.acceptMusic?.(packet.state);
    const cues = packet.state.cues;
    if (cues?.length) {
      const over = packet.state.result != null || packet.state.music?.facts.some(row => row[0] === 'Dawn');
      hud.acceptEffects?.(replaced || over ? cues.filter(id =>
        id !== replaced && !(over && id === 'game_attack_over')) : cues);
    }
    if (input.action === 'wall' && packet.state.note === 'rejected') hud.wallRejected?.(packet.state.wallIssue);
    hud.acceptField?.(packet.state);
    if (packet.state.hudFeedback) hud.acceptFeedback?.(packet.state.hudFeedback);
    command = input;
    binary = packet.binary.length ? packet.binary : undefined;
    return visibleLesson(packet.state);
  }
  function publish(state) {
    if (closed) return;
    try {
      controls?.publish(state);
      latest = state;
      if (state.save) {
        latest = {...state};
        delete latest.save;
      }
      publishedBinary = binary;
      hud.publish(latest, width, height, english, publishedBinary);
      onState?.(state, command, binary);
      command = binary = undefined;
      chapters?.observe(state);
    } catch (error) {
      fail(error);
    }
  }
  async function guide(input) {
    try {
      const dismiss = input.action === 'tutorialDismiss';
      if (playback.liveLesson && (dismiss || input.action === 'tutorialSkip')) {
        // Serialize both receipts behind any outstanding tick. The follow-up
        // belongs to the same click and must finish before the next advance.
        return await playback.issue(input, async () => {
          let state = await send({...input, narrating: null});
          if (dismiss && state.tutorial?.value === true && !state.tutorial.presentation && !state.note) {
            state = await send({action:'tutorialUpdate', narrating:null});
            command = input;
          }
          return state;
        });
      }
      let state = await send(dismiss ? {...input, narrating: null} : input);
      // A native guide query returns the placement hint without re-running
      // the lesson. Its absence is not a dismissal or a clock resume.
      if (input.action === 'tutorialGuide' && !state.tutorial && latest?.tutorial)
        state = {...state, tutorial: {presentation: latest.tutorial.presentation, profileRecords: []}};
      if (dismiss && state.tutorial?.value === true && !state.tutorial.presentation && !state.note) {
        state = await send({action: 'tutorialUpdate', narrating: null});
        command = input;
      }
      // The pan can advance while awaiting the worker. Hold its last orbit
      // now, while the old site's sequence still owns the drawn frame.
      if (!state.note && ['center', 'recommended', 'plant'].includes(input.action))
        hud.camera?.(7);
      playback.update(state);
      publish(state);
    } catch (error) {
      fail(error);
    }
  }
  async function saveProgress(text, photo) {
    let row;
    try {
      row = await (save ? save(text, photo) : store.save(text, photo, previousSlot));
      if (saveInPlace) previousSlot = row;
    } catch (error) {
      // A refused storage transaction must leave the campaign playable.
      if (!closed) {
        hud.saveNotice?.(false);
        onSaveError(error);
      }
      return;
    }
    if (!closed) {
      hud.saveNotice?.(true);
      onSaved?.(row);
    }
  }
  function attachInput() {
    controls = tutorialInput(canvas, hud, guide, playback, {
      sowingTimeout: module._wildSowingTimeout?.(),
      save: save || store ? saveProgress : undefined,
      setOptions,
      back() {
        close();
        back();
      }
    });
  }
  const chapters = chapter && chapterSession({
    play: chapter, send, fail, english, sound,
    hold() {
      controls.close();
      controls = undefined;
    },
    release(state) {
      if (closed) return;
      attachInput();
      playback.update(state);
      publish(state);
      if (!closed && controls) canvas.focus?.({preventScroll:true});
    }
  });
  async function start() {
    if (restoring) {
      if (saveInPlace) {
        const slot = await store.openSlot(slotId);
        previousSlot = slot.row;
        snapshot = slot.text;
      } else snapshot = await store.load(slotId);
      checkOpen();
    }
    // Match LiveWorld::open for native slots. Don't start an introduction
    // in a saved campaign that was played without a guide.
    let openingModels;
    if (tutorial === undefined) {
      tutorial = !restoring;
      if (restoring && store.native) {
        const {tutorial: t, time, nightPlan, raid, workers} = JSON.parse(snapshot);
        // Hints only. The worker must accept the save before load starts.
        // The renderer resolves catalog IDs and clears demand on the next state.
        const models = new Set();
        if (Array.isArray(workers)) {
          for (const w of workers)
            if (w?.status === 'arriving' && typeof w.profile === 'string') models.add(w.profile);
        }
        // A 150 ms advance may start combat. Allow rounding to whole microseconds.
        const until = nightPlan?.at - time;
        const imminent = nightPlan?.done === false && Number.isFinite(nightPlan.at) &&
            Number.isFinite(time) && until >= -.000001 && until <= .150001;
        if (imminent && Array.isArray(nightPlan.group)) {
          for (const model of nightPlan.group)
            if (typeof model === 'string') models.add(model);
        }
        if (raid || imminent) models.add('guardian');
        if (models.size) openingModels = [...models];
        tutorial = !!(t?.reading || t?.pending?.length || t?.seen?.length ||
                      (t?.step && t.step !== 'intro' && t.step !== 'done'));
      }
    }
    const input = {action: 'start', snapshot};
    if (hud.acceptMusic) input.musicEvents = 1;
    if (generateVillage) input.generateVillage = true;
    if (tutorial) input.tutorial = {enabled: true, seen, language: english ? 'en' : 'es'};
    const pending = channel.send(input);
    // postMessage clones synchronously; do not retain a potentially large save.
    snapshot = undefined;
    delete input.snapshot;
    const packet = await pending;
    checkOpen();
    let first = visibleLesson(packet.state);
    onGardenTime?.({day:first.day,time:first.time});
    command = {action: 'start'};
    binary = packet.binary.length ? packet.binary : undefined;
    if (first.note) throw Error(first.note);
    if (tutorial && !Array.isArray(first.tutorial?.profileRecords))
      throw Error('Missing tutorial projection');
    const ground = packet.ground;
    if (!ground) throw Error('Terrain unavailable');
    // Weighted milestones, including work already completed behind the opening.
    // Page and model counts vary by save, so only completing the stage releases its full weight.
    onLoad?.(.15);
    let loaded = await hud.loadTerrain(ground);
    checkOpen();
    if (!loaded) throw Error('Terrain unavailable');
    onLoad?.(.23);
    loaded = await hud.loadProps(ground);
    checkOpen();
    if (!loaded) throw Error('Props unavailable');
    onLoad?.(.37);
    loaded = await hud.loadPlacement(ground, first.placed, pages => onLoad?.(.37 + Math.min(pages, 4) * .055));
    checkOpen();
    if (!loaded) throw Error('Placement unavailable');
    onLoad?.(.61);
    const modelLoaded = count => onLoad?.(.61 + Math.min(count, 5) * .065);
    hud.lightScene();
    hud.startActors();
    if (!restoring && hud.prepareActors) {
      // Install bodies and speech under the garden. Keep the lesson hidden
      // until the camera arrives and tutorialPresent confirms the reading.
      await hud.prepareActors({...first, tutorial: undefined}, binary, english, undefined, modelLoaded);
      onLoad?.(.95);
      checkOpen();
      if (sound && first.tutorial?.presentation && hud.prepareSpeech) await hud.prepareSpeech();
      checkOpen();
      if (firstSubmitted) await firstSubmitted();
      checkOpen();
    }
    if (!restoring && enterWorld) {
      await enterWorld(first);
      checkOpen();
    }
    // A resumed task may start a new voice, never replay historical one-shots.
    hud.pauseField?.(true);
    hud.acceptMusic?.(first);
    hud.acceptField?.(first);
    if (first.tutorial?.presentation) {
      first = await send({action: 'tutorialPresent', narrating: null});
      checkOpen();
      if (first.note) throw Error(first.note);
    }
    if (restoring && hud.prepareActors) {
      await hud.prepareActors(first, binary, english, openingModels, modelLoaded);
      onLoad?.(.95);
      checkOpen();
    }
    // Install curves only after the guardian has registered its speech bones.
    if (restoring && sound && first.tutorial?.presentation && hud.prepareSpeech) {
      await hud.prepareSpeech();
      checkOpen();
    }
    if (restoring && beforeResume) {
      await beforeResume();
      checkOpen();
    }
    // A cold GPU can still be compiling the first view when draw returns.
    // Charge no simulation time until that submission has actually finished.
    const afterDraw = restoring && hud.afterNextFieldDraw ? notify => hud.afterNextFieldDraw(() => {
      if (!firstSubmitted) return notify();
      firstSubmitted().then(() => { if (!closed) notify(); }, fail);
    }) : undefined;
    playback = campaignPlayback(module, send, publish, fail, hud.player, hud.pauseField,
                                afterDraw);
    attachInput();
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
      if (latest) hud.publish(latest, width, height, english, publishedBinary);
    },
    close
  };
}
