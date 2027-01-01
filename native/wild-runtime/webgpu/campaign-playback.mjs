import {guidedTool} from './tutorial-input.mjs';

// One session owns the clock and the transport. The presenter receives confirmed
// replies but never decides how much time the campaign has consumed.
export function campaignPlayback(module, send, publish, onError, player, pauseField, afterNextFieldDraw) {
  let clock = module._wildClockOpen();
  if (!clock) throw Error('Campaign clock unavailable');
  let paused = false, speed = 1, blocked = true, busy = false, timer = null, id = 0;
  let musicBlocked = true;
  // A restored offer needs the camera from the first draw. Later observations
  // may legitimately be absent when the visible targets have not changed.
  let opening = !!afterNextFieldDraw;
  // Construction can stop the clock without disabling the placement HUD.
  let waitingForSetup = false, awaitingCrew = false, guided = false, lesson = null;
  // Match wild::FieldSpeed. A save, panel or repeated view is not a new
  // interval in which the player's explicit speed choice can be overwritten.
  let idleField = false, fastForwardAllowed = false, manualSpeed = false;
  function resolveSpeed() {
    if (manualSpeed) return;
    const suspended = blocked || waitingForSetup || paused || panel || document.hidden;
    speed = fastForwardAllowed && (!suspended || speed === 5) ? 5 : 1;
  }
  let panel = false, issuing = false, onIdle;
  let previous = performance.now(), peacefulElapsed, inRaid = false;
  // Start suspended. Only the campaign and explicit pause owners can stop play.
  module._wildClockFrame(clock, 0, 1, speed);

  let autoWait;
  function frame(reset = false) {
    const now = performance.now();
    const suspended = opening || blocked || waitingForSetup || paused || panel || document.hidden;
    let dt = reset || opening ? 0 : (now - previous) / 1000;
    // The rate of an outstanding automatic interval depends on its receipt.
    // The clock applies the previous pause and speed to the elapsed interval.
    if (autoWait) {
      if (autoWait.running) {
        autoWait.elapsed += dt;
        dt = 0;
      }
      autoWait.running = !suspended && !manualSpeed && speed === 5;
    }
    module._wildClockFrame(clock, dt, +suspended, speed);
    previous = now;
    return suspended;
  }
  function schedule(delay = 0) {
    if (clock && !opening && !busy && !issuing && !panel && !blocked && !waitingForSetup && !paused && !document.hidden && timer === null)
      timer = setTimeout(step, delay);
  }
  function changed(notify = false) {
    if (!clock) return;
    const previousSpeed = speed;
    resolveSpeed();
    const suspended = paused || panel || document.hidden;
    pauseField?.(blocked || suspended, musicBlocked || suspended);
    frame();
    clearTimeout(timer);
    timer = null;
    schedule();
    if (notify === true || previousSpeed !== speed) player(!blocked && !lesson && !guided, paused, speed);
  }
  function update(state) {
    if (!clock) return;
    if (busy) throw Error('Concurrent campaign publication');
    if (!Array.isArray(state.pauses) || typeof state.hiring !== 'boolean' || !('result' in state))
      throw Error('Missing campaign pause state');
    // Certify a zero-time entry only across adjacent views of the same tick.
    inRaid = state.raid === true;
    peacefulElapsed = state.raid === false && Number.isFinite(state.elapsed) ? state.elapsed : undefined;
    const wasBlocked = blocked;
    const wasWaiting = waitingForSetup;
    waitingForSetup = state.waitingForCenter === true || state.waitingForFirstHire === true;
    awaitingCrew = state.waitingForFirstHire === true;
    const wasReading = !!lesson || guided;
    guided = !!guidedTool(state);
    lesson = state.tutorial?.presentation?.id || null;
    blocked = state.hiring || state.result !== null || state.pauses.length !== 0;
    const idle = state.idleField === true && state.raid === false &&
                 Array.isArray(state.actors) && state.actors.length === 0;
    if (idle !== idleField) manualSpeed = false;
    idleField = idle;
    fastForwardAllowed = idle && state.holdFastForward === false;
    // Dawn and result phrases can play while the simulation awaits input.
    const wasMuted = musicBlocked;
    musicBlocked = (blocked || (waitingForSetup && (!!lesson || guided))) && !state.hiring && state.result === null;
    if (blocked !== wasBlocked || wasMuted !== musicBlocked || wasWaiting !== waitingForSetup) {
      if (blocked) panel = false;
      else if (!waitingForSetup) module._wildClockResume(clock);
      changed(true);
      if (waitingForSetup) module._wildClockDiscard(clock);
    } else {
      // Do not resume a clock boundary, reset scheduling or resend an input
      // just because a confirmed view changed the speed.
      const previousSpeed = speed;
      resolveSpeed();
      if (speed !== previousSpeed || wasReading !== (!!lesson || guided)) {
        frame();
        player(!blocked && !lesson && !guided, paused, speed);
      }
    }
  }
  async function step() {
    timer = null;
    if (!clock || blocked || waitingForSetup || paused || panel || busy || issuing || document.hidden) return;
    let state;
    try {
      frame();
      const seconds = module._wildClockTake(clock);
      if (!seconds) return schedule(16);
      busy = true;
      if (!manualSpeed && speed === 5) autoWait = {running:true, elapsed:0};
      const requestId = ++id;
      const micros = Math.round(seconds * 1e6);
      if (micros / 1e6 !== seconds) throw Error('Non-integral clock packet');
      const request = {action: 'advance', requestId, seconds, micros};
      if (lesson) request.narrating = lesson;
      const field = module._wildFieldObservation?.(seconds / speed);
      if (field) {
        request.microView = JSON.parse(module.UTF8ToString(field));
        if (!manualSpeed && 'speed' in request.microView) request.microView.speed = speed;
      }
      state = await send(request);
      if (!clock) return;
      const ack = state.advanceAck, applied = ack?.inputSecondsConsumed;
      const reason = ack?.inputStopReason;
      const running = state.hiring === false && state.result === null &&
        Array.isArray(state.pauses) && !state.pauses.length && typeof state.raid === 'boolean';
      const transition = running && applied < seconds && ack?.inputMicrosConsumed !== undefined &&
        ((reason === 'raid-transition' && applied > 0 && (state.raid || inRaid)) ||
         (reason === 'raid-entry' && applied === 0 && state.raid &&
          peacefulElapsed !== undefined && state.elapsed === peacefulElapsed));
      if (state.advanceUnconfirmed || ack?.requestId !== requestId || !Number.isFinite(applied) ||
          applied < 0 || applied > seconds ||
          (ack.inputMicrosConsumed !== undefined && (!Number.isSafeInteger(ack.inputMicrosConsumed) ||
            ack.inputMicrosConsumed / 1e6 !== applied)) ||
          (reason !== undefined && !transition && (reason !== 'loop-residue' ||
            !applied || applied >= seconds || seconds - applied > 1e-9 || state.raid !== false)))
        throw Error('Invalid advance receipt '+JSON.stringify({
          requestId,seconds,ack,unconfirmed:state.advanceUnconfirmed,day:state.day,
          elapsed:state.elapsed,raid:state.raid,pauses:state.pauses,note:state.note
        }));
      if (autoWait) {
        const suspended = frame();
        // Keep the reservation and any earlier remainder. Only the waiting
        // portion of automatic fast-forward becomes real time on raid entry.
        module._wildClockFrame(clock, 0, 0, state.raid === true ? 1 : 5);
        module._wildClockFrame(clock, autoWait.elapsed, +suspended, speed);
        autoWait = undefined;
      }
      module._wildClockConfirm(clock, applied);
      busy = false;
      update(state);
      if (applied < seconds && !blocked && !waitingForSetup) {
        if (!transition && reason !== 'loop-residue')
          throw Error('Unexplained partial advance '+JSON.stringify({
            requestId,seconds,ack,remaining:seconds-applied,day:state.day,
            elapsed:state.elapsed,raid:state.raid,pauses:state.pauses,note:state.note
          }));
        module._wildClockResume(clock);
      }
      schedule();
    } catch (error) {
      if (!clock) return;
      close();
      onError(error);
      return;
    }
    onIdle?.();
    onIdle = null;
    // A view failure is separate from an ambiguous transport result.
    publish(state);
  }
  // One explicit input can follow an outstanding tick. Never replace the worker's
  // reply handler mid-flight or replay a command after the campaign is blocked.
  async function issue(command, dispatch = send) {
    if (!clock || blocked || issuing) return;
    issuing = true;
    try {
      if (busy) await new Promise(resolve => { onIdle = resolve; });
      if (!clock || blocked) return;
      let state;
      try {
        state = await dispatch(command);
        if (!clock) return;
        update(state);
      } catch (error) {
        if (clock) {
          close();
          onError(error);
        }
        return;
      }
      publish(state);
      return state;
    } finally {
      issuing = false;
      schedule();
    }
  }
  function setPanel(open) {
    if (!clock || blocked || panel === open) return;
    panel = open;
    changed();
  }
  function control(kind) {
    if (!clock || blocked || panel || (kind !== 11 && kind !== 12)) return false;
    if (kind === 11 && awaitingCrew) return false;
    if (kind === 11) paused = !paused;
    else {
      manualSpeed = true;
      speed = speed === 1 ? 2 : speed === 2 ? 5 : 1;
    }
    changed(true);
    return true;
  }
  function close() {
    if (!clock) return;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', changed);
    module._wildClockClose(clock);
    clock = 0;
    onIdle?.();
    onIdle = null;
    player(false, paused, speed);
  }
  afterNextFieldDraw?.(() => {
    if (!clock || !opening) return;
    opening = false;
    frame(true);
    schedule();
  });
  document.addEventListener('visibilitychange', changed);
  return {update, control, close, issue, setPanel, get active() { return !!clock && !blocked && !lesson && !guided; },
          get liveLesson() { return !!lesson && !blocked && !waitingForSetup; },
          get busy() { return busy || issuing; },
          get paused() { return paused; }, get speed() { return speed; }};
}
