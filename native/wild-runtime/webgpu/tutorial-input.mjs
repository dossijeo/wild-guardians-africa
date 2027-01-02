// The first two guided tasks keep ownership of clicks between readings.
export function guidedTool(state) {
  return state?.tutorial && !state.workers && !state.tutorial.presentation && state.hiring === false &&
      typeof state.center === 'boolean' && Array.isArray(state.placed?.plants) &&
      (!state.placed.plants.length || state.initialPreparation) && state.day === 1 ? (state.center ? 'plant' : 'center') : null;
}

// send resolves only after the confirmed reply has been presented by the host.
export function tutorialInput(canvas, hud, send, playback = null, host = {}) {
  if (playback && typeof host.back !== 'function') throw Error('A campaign exit handler is required');
  const keyboard = canvas.ownerDocument?.defaultView ?? globalThis;
  const previousTouch = canvas.style?.touchAction;
  if (canvas.style && hud.camera) canvas.style.touchAction = 'none';
  const canMove = () => !closed && !pending && !current?.hiring && !choosing && !hud.panelOpen?.() && !!hud.camera;
  let tool = null, site = null, active = false;
  let crop = null, choosing = false, initial = false, sown = false, sowTimer;
  function stopTimer() {
    clearTimeout(sowTimer);
    sowTimer = undefined;
  }
  function finishSowing() {
    if (closed) return;
    if (held || pending || choosing || current || playback?.paused || playback?.busy ||
        hud.panelOpen?.() || canvas.ownerDocument?.hidden) {
      sowTimer = setTimeout(finishSowing, 250);
      return;
    }
    stopTimer();
    if (tool === 'plant') {
      if (sown) place(5);
    } else if (playback?.active) {
      if (hud.targeting?.()) panel(19);
      else if (initial && sown) panel(19);
    }
  }
  function armTimer() {
    stopTimer();
    sowTimer = setTimeout(finishSowing, host.sowingTimeout ?? 10000);
  }
  function pick(id) {
    if (!choosing || (id !== 81 && !(id >= 40 && id < 48))) return;
    choosing = false;
    hud.seedPicker(0);
    if (id === 81) return;
    crop = id - 40;
    submit({action: 'tutorialGuide', toolKind: 'plant'});
  }
  function showTool(rejected = false) {
    releasePointer();
    hud.placement?.(tool, active, !!site, rejected);
  }
  function place(kind, point) {
    if (!tool || current || pending || closed) return;
    if (kind === 3) {
      // A repeated shortcut gets a new sequence even for the same site.
      // Let the current reach finish before accepting another focus request.
      const weight = active && site ? hud.guideFlight?.() : -1;
      if (weight >= 0 && weight < 1000) return;
      if (tool === 'plant' && hud.seedPicker) {
        releasePointer();
        choosing = !!hud.seedPicker(1);
        return;
      }
      return submit({action: 'tutorialGuide', toolKind: tool});
    }
    if (choosing) return pick(kind);
    if (kind === 5) {
      stopTimer();
      if (initial && sown) return submit({action: 'openInitialHiring'});
      site = null;
      active = false;
      showTool();
      return;
    }
    if (kind === 4 && !site && tool === 'center') return submit({action: 'recommended'});
    if (!active) return;
    if (kind === 4 && site) point = {x: site[0], z: site[2]};
    if (Number.isFinite(point?.x) && Number.isFinite(point?.z))
      submit({action: tool, x: point.x, z: point.z, ...(tool === 'plant' ? {crop: crop ?? 0, ...(initial ? {keepPlanting: true} : {})} : {})});
  }
  let current = null, pending = false, closed = false, held = null;
  function fieldPointer(phase, e) {
    const r = canvas.getBoundingClientRect();
    if (!phase || !(r.width > 0 && r.height > 0)) return hud.fieldPointer?.(0,0,0);
    hud.fieldPointer?.(phase,(e.clientX-r.left)*canvas.width/r.width,
                     (e.clientY-r.top)*canvas.height/r.height);
  }
  function trace(id,e) {
    const r = canvas.getBoundingClientRect();
    hud.panelInput(id,(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height);
  }
  function releasePointer(commit=false) {
    if (held?.wall && !commit) hud.panelInput(303);
    if (held?.kind === 180) hud.fieldPointer?.(commit ? 0 : 3,0,0);
    const button = held?.button;
    if (held?.raidHold) hud.raidHold?.(false);
    held = null;
    if (button) hud.panelHold?.(-1);
  }
  function identity(state) {
    if (!state || typeof state.hiring !== 'boolean' || (!state.tutorial && !state.hiring)) return null;
    if (state.hiring && !state.tutorial?.hiringNarration)
      return {id: '', variant: '', text: '', hiring: true, canSkip: false};
    const p = state.hiring ? state.tutorial.hiringNarration : state.tutorial.presentation;
    if (!p || typeof p.id !== 'string' || !p.id || typeof p.text !== 'string' ||
        (p.variant != null && typeof p.variant !== 'string'))
      return null;
    return {
      id: p.id,
      variant: p.variant ?? '',
      text: p.text,
      hiring: state.hiring,
      canSkip: p.canSkip === true
    };
  }
  function keyOf(v) {
    return v && JSON.stringify([v.id, v.variant, v.text, v.hiring, v.canSkip]);
  }
  function hit(event, pick = false) {
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0 && canvas.width > 0 && canvas.height > 0)) return 0;
    const x = (event.clientX - r.left) * canvas.width / r.width,
          y = (event.clientY - r.top) * canvas.height / r.height;
    if (!(x >= 0 && y >= 0 && x < canvas.width && y < canvas.height)) return 0;
    if (pick) return hud.groundPick?.(x, y, canvas.width, canvas.height);
    const v = hud.guideHit(x, y);
    if (choosing) return v === 81 || (v >= 40 && v < 48) ? v : 0;
    if (!current && playback?.active) return v;
    if (!current) return tool && (active ? v === 4 || v === 5 || v === 6 : v === 3) ? v : 0;
    if (current?.hiring && hud.hireLeaving?.()) return v === 82 || v === 83 ? v : 0;
    if (current?.hiring)
      return v === 84 || (v >= 60 && v < 64) || (v >= 70 && v < 74) || v === 80 || v === 160 || v === 161 ? v : 0;
    if (v === 3 && (current.id === 'basic.center' || current.id === 'basic.plant')) return 3;
    return v === 1 || v === 2 ? v : 0;
  }
  hud.onGuideEnd?.((id, variant, text) => {
    if (current && !current.hiring && current.id === id && (current.variant || 'default') === variant &&
        current.text === text) activate(1, keyOf(current), true);
  });
  function activate(kind, expected, automatic = false) {
    if (closed || pending || !current || keyOf(current) !== expected || (kind === 2 && !current.canSkip))
      return;
    if (current.hiring) {
      const crew = hud.hireInput?.(kind);
      if (crew === 'back') {
        playback?.close();
        host.back();
      } else if (crew) submit({action: 'hire', crew});
      return;
    }
    if (!automatic && kind === 1 && hud.nextGuidePage()) return;
    const view = current;
    const command = kind === 2 ?
        {action: 'tutorialSkip'} :
        {action: 'tutorialDismiss', messageId: view.id, variant: view.variant || null, automatic};
    // A pointed button advances just this message, even on a split caption.
    // Wait for the worker's published state before opening the guided tool.
    submit(command, kind === 3 ? (view.id === 'basic.center' ? 'center' : 'plant') : null);
  }
  function submit(command, follow = null) {
    releasePointer();
    pending = true;
    try {
      hud.interruptGuide();
      Promise.resolve(send(command)).then(() => {
        pending = false;
        if (follow && !closed && !current && tool === follow && !active && !choosing) place(3);
      }, () => { pending = false; });
    } catch (_) {
      pending = false;
    }
  }
  function panel(id, event) {
    releasePointer();
    if (id === 11 || id === 12) return playback.control(id);
    const r = event && canvas.getBoundingClientRect();
    let command = hud.panelInput(id, r ? (event.clientX - r.left) * canvas.width / r.width : canvas.width / 2,
                                    r ? (event.clientY - r.top) * canvas.height / r.height : canvas.height / 2);
    playback.setPanel(hud.panelOpen());
    if (hud.targeting?.()) armTimer();
    if (!command && (id === 19 || id === 0) && !hud.targeting?.() && !hud.panelOpen()) {
      stopTimer();
      if (initial && sown) command = {action: 'openInitialHiring'};
    }
    if (command?.action === 'plant' && initial) command.keepPlanting = true;
    if (!command) return;
    if (command.action === 'options') {
      host.setOptions?.(command);
      return;
    }
    if (command.action === 'back') {
      playback.close();
      host.back();
      return;
    }
    let photo;
    if (command.action === 'save' && host.save) {
      try { photo = hud.capture?.(canvas); } catch { /* Optional artwork. */ }
    }
    pending = true;
    playback.issue(command).then(reply => {
      if (closed || !reply || reply.note) return;
      if (hud.targeting?.()) armTimer();
      if (command.action === 'extra') {
        hud.extraAccepted();
        playback.setPanel(hud.panelOpen());
      }
      if (command.action === 'save' && reply.save) {
        if (host.save) return host.save(reply.save, photo);
        const link = canvas.ownerDocument.createElement('a');
        link.href = URL.createObjectURL(new Blob([reply.save], {type:'application/json'}));
        link.download = 'wild-guardians-day-' + reply.day + '.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      }
    }).finally(() => { pending = false; });
  }
  let fieldKey = '', padHeld = false, gamepadFrame = 0;
  function endKey(e) {
    if (fieldKey && (!e || e.key===fieldKey)) {
      fieldKey = '';
      hud.fieldConfirm?.(false);
    }
  }
  function gamepad() {
    if (closed) return;
    let down = false;
    if (!current && !pending && playback?.active && !document.hidden && document.hasFocus())
      for (const pad of navigator.getGamepads()) if (pad?.buttons[0]?.pressed) {down=true;break;}
    if (down !== padHeld && !fieldKey) hud.fieldConfirm?.(down);
    padHeld=down;
    gamepadFrame=requestAnimationFrame(gamepad);
  }
  function onKey(e) {
    if (closed || e.repeat || e.altKey || e.ctrlKey || e.metaKey || pending) return;
    const target = e.target;
    if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? '')) return;
    const k = e.key.toLowerCase();
    if (canMove() && ['r', '+', '=', '-'].includes(k)) {
      releasePointer();
      if (hud.camera(k === 'r' ? 0 : 3, k === '-' ? -1 : 1)) e.preventDefault();
      return;
    }
    if (!current) {
      if (choosing) {
        e.preventDefault();
        if (k === 'escape') pick(81);
        else if (/^[1-8]$/.test(k)) pick(39 + Number(k));
        else if (k === 'tab' || k === 'enter' || k === ' ')
          pick(hud.seedPicker(k === 'tab' ? (e.shiftKey ? 3 : 2) : 4));
        return;
      }
      if ((k==='enter'||k===' '||k==='spacebar') && playback?.active && !padHeld &&
          !fieldKey && hud.fieldConfirm?.(true)) {
        fieldKey=e.key;
        e.preventDefault();
        return;
      }
      if ((k === 'p' || k === 'x') && playback?.control(k === 'p' ? 11 : 12)) {
        releasePointer();
        e.preventDefault();
        return;
      }
      if (playback?.active && hud.panelInput) {
        // WorldControls owns focus and validates it against the current panel.
        const key = k === 'tab' ? (e.shiftKey ? 2 : 1) : k === 'enter' ? 3 :
            (k === ' ' || k === 'spacebar') ? 4 : 0;
        if (key && hud.panelKey) {
          if (held) return;
          const item = hud.panelKey(key);
          if (item === -1) return;
          e.preventDefault();
          if (item > 0) panel(item);
          return;
        }
        const id = k === 'escape' ? 0 : hud.panelOpen() ? null :
            ({b:13, c:14, m:21, h:15})[k];
        if (id != null) {
          panel(id);
          e.preventDefault();
          return;
        }
      }
      if (tool === 'center' && k === 'n') {
        e.preventDefault();
        submit({action: 'recommended'});
        return;
      }
      const kind = (tool === 'center' && k === 'b') || (tool === 'plant' && k === 'c') ? 3 :
          site && k === 'enter' ? 4 : active && k === 'escape' ? 5 : 0;
      if (kind) {
        e.preventDefault();
        // Hold the guide orbit before placement clears its sequence.
        if (kind === 5 && site) hud.camera?.(7);
        place(kind);
      }
      return;
    }
    if (current.hiring) {
      if (held) return;
      if (hud.hireLeaving?.()) {
        if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') {
          e.preventDefault();
          activate(82, keyOf(current));
        }
        return;
      }
      const digit = /^Digit[1-4]$/.test(e.code) ? e.code.slice(-1) : e.key;
      const kind = e.key === 'Escape' ? 84 : e.key === 'Enter' ? 80 : e.key === 'PageUp' ? 160 : e.key === 'PageDown' ? 161 :
          /^[1-4]$/.test(digit) ? (e.shiftKey ? 60 : 70) + Number(digit) - 1 : 0;
      if (kind) {
        e.preventDefault();
        activate(kind, keyOf(current));
      }
      return;
    }
    const kind = (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') ? 1 :
        (e.key === 's' || e.key === 'S')                                      ? 2 :
                                                                                0;
    if (!kind || (kind === 2 && !current.canSkip)) return;
    e.preventDefault();
    activate(kind, keyOf(current));
  }
  function down(e) {
    if (closed || pending || (e.button !== 0 && e.button !== 2)) return;
    const kind = hit(e);
    const terrain = canMove() && (kind === 6 || !kind);
    if (kind === 6 && !held) aim(e);
    if (held) {
      if (held.kind===180 && held.touch && e.pointerType==='touch' && e.pointerId!==held.pointer) {
        hud.fieldPointer?.(3,0,0);
        held.kind=0; held.terrain=true; held.drag=true;
        held.second={pointer:e.pointerId,x:e.clientX,y:e.clientY};
        try {canvas.setPointerCapture(e.pointerId)} catch {}
        e.preventDefault();
        return;
      }
      if (!terrain || !held.terrain || !held.touch || e.pointerType !== 'touch' ||
          held.second || e.pointerId === held.pointer) return;
      if (held.wall) { hud.panelInput(303); held.wall = false; }
      held.drag = true;
      held.second = {pointer: e.pointerId, x: e.clientX, y: e.clientY};
    } else {
      if (e.isPrimary === false || (!terrain && (!kind || e.button !== 0)) ||
          (kind === 2 && !current?.canSkip)) return;
      held = {pointer: e.pointerId, kind, key: keyOf(current), x: e.clientX, y: e.clientY,
              terrain, raidHold: !current && playback?.active, button: !current && playback?.active && kind === 23,
              touch: e.pointerType === 'touch', orbit: e.button === 2, drag: false};
      if (kind === 6 && terrain && held.touch && hud.wallMode?.()) {
        held.wall = true;
        trace(300,e);
      }
      if (held.raidHold) hud.raidHold?.(true);
      if (held.button) hud.panelHold?.(kind);
      if (kind === 180) fieldPointer(1,e);
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
    }
    e.preventDefault();
  }
  function aim(e) {
    if (closed || pending || !playback?.active || !hud.targeting?.()) return;
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0)
      hud.aim((e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height);
  }
  function leave() {
    if (!closed && hud.targeting?.()) hud.aim(-1, -1);
  }
  function move(e) {
    if (!held && e.pointerType !== 'touch') aim(e);
    if (held?.kind === 180 && e.pointerId === held.pointer) {
      fieldPointer(2,e);
      return;
    }
    if (held?.wall && e.pointerId === held.pointer) {
      trace(301,e);
      held.x=e.clientX; held.y=e.clientY;
      e.preventDefault();
      return;
    }
    if (!held?.terrain || !canMove()) return;
    const primary = held.pointer === e.pointerId;
    if (!primary && held.second?.pointer !== e.pointerId) return;
    const from = primary ? held : held.second;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if ((!dx && !dy) || (!held.drag && Math.hypot(dx, dy) <= 10)) return;
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return;
    held.drag = true;
    const sx = canvas.width / r.width, sy = canvas.height / r.height;
    if (held.second) {
      const other = primary ? held.second : held;
      hud.camera(4, (e.clientX - other.x) * sx, (e.clientY - other.y) * sy,
                 (from.x - other.x) * sx, (from.y - other.y) * sy,
                 (other.x - r.left) * sx, (other.y - r.top) * sy);
    } else {
      hud.camera(held.touch ? 6 : held.orbit ? 2 : 1, dx * sx, dy * sy);
    }
    from.x = e.clientX;
    from.y = e.clientY;
    e.preventDefault();
  }
  function wheel(e) {
    if (!canMove() || e.ctrlKey || !Number.isFinite(e.deltaY) || !e.deltaY) return;
    const delta = -e.deltaY / (e.deltaMode === 1 ? 3 : e.deltaMode === 2 ? 1 : 100);
    if (hud.camera(3, Math.max(-4, Math.min(4, delta)))) {
      releasePointer();
      e.preventDefault();
    }
  }
  function context(e) {
    if (canMove()) e.preventDefault();
  }
  function up(e) {
    if (!held) return;
    if (held.second?.pointer === e.pointerId) return cancel(e);
    if (held.pointer !== e.pointerId) return;
    const previous = held;
    releasePointer(true);
    if (previous.wall) return panel(302,e);
    if (previous.kind === 180) return;
    if (previous.drag || previous.orbit || !previous.kind || pending || hit(e) !== previous.kind) return;
    if (current) return activate(previous.kind, previous.key);
    if (previous.kind === 11 || previous.kind === 12) return playback?.control(previous.kind);
    if (Math.hypot(previous.x - e.clientX, previous.y - e.clientY) > 10) return;
    if (choosing) return pick(previous.kind);
    if (playback?.active && hud.panelInput) return panel(previous.kind, e);
    place(previous.kind, previous.kind === 6 ? hit(e, true) : null);
  }
  function cancel(e) {
    if (e?.type==='blur') endKey();
    if (held?.kind===180 && (e?.pointerId===undefined || e.pointerId===held.pointer)) {
      hud.fieldPointer?.(3,0,0);
      held.kind=0;
    }
    if (!e || !held || e.pointerId === undefined || e.pointerId === held.pointer ||
        e.pointerId === held.second?.pointer) releasePointer();
  }
  if (typeof navigator!=='undefined' && navigator.getGamepads && typeof requestAnimationFrame==='function')
    gamepadFrame=requestAnimationFrame(gamepad);
  keyboard.addEventListener('keyup', endKey);
  keyboard.addEventListener('keydown', onKey);
  keyboard.addEventListener('blur', cancel);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('wheel', wheel, {passive: false});
  canvas.addEventListener('contextmenu', context);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  return {
    publish(state) {
      if (closed) return;
      const next = identity(state);
      if (keyOf(next) !== keyOf(current)) releasePointer();
      current = next;
      const prior = tool;
      initial = state.initialPreparation === true && !state.hiring && !state.explainingHire;
      const prepared = initial && state.placed?.plants?.length > 0;
      if (prepared && (!sown || state.placed.plants.length > sown)) armTimer();
      if (initial && !prepared && sown || state.hiring) stopTimer();
      sown = prepared ? state.placed.plants.length : 0;
      tool = guidedTool(state);
      if (tool !== 'plant') {
        if (choosing) hud.seedPicker(0);
        choosing = false;
        crop = null;
      }
      const goal = state?.guide, p = goal?.target?.position;
      // The authority can request a direct appearance or omit the target entirely.
      const wasActive = active;
      active = !!tool && (goal?.toolKind === tool || (tool === prior && active));
      const hadSite = !!site;
      site = tool && goal?.toolKind === tool && goal.target?.target === tool + '-site' &&
          Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.slice() : null;
      if (prior !== tool || wasActive !== active || hadSite !== !!site || (active && state.note))
        showTool(!!state.note);
      else if (tool && goal) releasePointer();
    },
    close() {
      if (closed) return;
      closed = true;
      hud.onGuideEnd?.(null);
      stopTimer();
      if (choosing) hud.seedPicker(0);
      if (tool) hud.placement?.(null, false, false, false);
      current = null;
      releasePointer();
      if (gamepadFrame) cancelAnimationFrame(gamepadFrame);
      endKey();
      if (padHeld) hud.fieldConfirm?.(false);
      keyboard.removeEventListener('keyup', endKey);
      keyboard.removeEventListener('keydown', onKey);
      keyboard.removeEventListener('blur', cancel);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', context);
      if (canvas.style && hud.camera) canvas.style.touchAction = previousTouch;
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('lostpointercapture', cancel);
    }
  };
}
