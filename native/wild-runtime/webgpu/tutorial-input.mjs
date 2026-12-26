// send resolves only after the confirmed reply has been presented by the host.
export function tutorialInput(canvas, hud, send) {
  const keyboard = canvas.ownerDocument?.defaultView ?? globalThis;
  let tool = null, site = null, active = false;
  function showTool(rejected = false) {
    held = null;
    hud.placement?.(tool, active, !!site, rejected);
  }
  function place(kind, point) {
    if (!tool || current || pending || closed) return;
    if (kind === 3) return submit({action: 'tutorialGuide', toolKind: tool});
    if (kind === 5) {
      site = null;
      active = false;
      showTool();
      return;
    }
    if (kind === 4 && !site && tool === 'center') return submit({action: 'recommended'});
    if (!active) return;
    if (kind === 4 && site) point = {x: site[0], z: site[2]};
    if (Number.isFinite(point?.x) && Number.isFinite(point?.z))
      submit({action: tool, x: point.x, z: point.z, ...(tool === 'plant' ? {crop: 0} : {})});
  }
  let current = null, pending = false, closed = false, held = null;
  function identity(state) {
    if (!state || !state.tutorial || typeof state.hiring !== 'boolean') return null;
    if (state.hiring && !state.tutorial.hiringNarration)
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
    if (!current) return tool && (active ? v === 4 || v === 5 || v === 6 : v === 3) ? v : 0;
    if (current?.hiring)
      return (v >= 60 && v < 64) || (v >= 70 && v < 74) || v === 80 || v === 160 || v === 161 ? v : 0;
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
      if (crew) submit({action: 'hire', crew});
      return;
    }
    if (!automatic && kind === 1 && hud.nextGuidePage()) return;
    const view = current;
    const command = kind === 2 ?
        {action: 'tutorialSkip'} :
        {action: 'tutorialDismiss', messageId: view.id, variant: view.variant || null, automatic};
    submit(command);
  }
  function submit(command) {
    held = null;
    pending = true;
    try {
      hud.interruptGuide();
      Promise.resolve(send(command)).catch(() => {}).finally(() => {
        pending = false;
      });
    } catch (_) {
      pending = false;
    }
  }
  function onKey(e) {
    if (closed || e.repeat || e.altKey || e.ctrlKey || e.metaKey || pending) return;
    const target = e.target;
    if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? '')) return;
    if (!current) {
      const k = e.key.toLowerCase();
      if (tool === 'center' && k === 'n') {
        e.preventDefault();
        submit({action: 'recommended'});
        return;
      }
      const kind = (tool === 'center' && k === 'b') || (tool === 'plant' && k === 'c') ? 3 :
          site && k === 'enter' ? 4 : active && k === 'escape' ? 5 : 0;
      if (kind) {
        e.preventDefault();
        place(kind);
      }
      return;
    }
    if (current.hiring) {
      const digit = /^Digit[1-4]$/.test(e.code) ? e.code.slice(-1) : e.key;
      const kind = e.key === 'Enter' ? 80 : e.key === 'PageUp' ? 160 : e.key === 'PageDown' ? 161 :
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
    if (closed || pending || held || (!current && !tool) || e.button !== 0 || e.isPrimary === false) return;
    const kind = hit(e);
    if (!kind || (kind === 2 && !current.canSkip)) return;
    held = {pointer: e.pointerId, kind, key: keyOf(current), x: e.clientX, y: e.clientY};
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
    }
    e.preventDefault();
  }
  function up(e) {
    if (!held || held.pointer !== e.pointerId) return;
    const previous = held;
    held = null;
    if (hit(e) !== previous.kind || pending) return;
    if (current) return activate(previous.kind, previous.key);
    if (Math.hypot(previous.x - e.clientX, previous.y - e.clientY) <= 10)
      place(previous.kind, previous.kind === 6 ? hit(e, true) : null);
  }
  function cancel(e) {
    if (!e || !held || e.pointerId === undefined || e.pointerId === held.pointer) held = null;
  }
  keyboard.addEventListener('keydown', onKey);
  keyboard.addEventListener('blur', cancel);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  return {
    publish(state) {
      if (closed) return;
      const next = identity(state);
      if (keyOf(next) !== keyOf(current)) held = null;
      current = next;
      const prior = tool;
      tool = !next && state?.tutorial && state.hiring === false && typeof state.center === 'boolean' &&
              Array.isArray(state.placed?.plants) && !state.placed.plants.length && state.day === 1
          ? (state.center ? 'plant' : 'center') : null;
      const goal = state?.guide, p = goal?.target?.position;
      // A manual dismissal suppresses the hint, but leaves the tool selectable.
      const wasActive = active;
      active = !!tool && (goal?.toolKind === tool || (tool === prior && active));
      const hadSite = !!site;
      site = tool && goal?.toolKind === tool && goal.target?.target === tool + '-site' &&
          Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.slice() : null;
      if (prior !== tool || wasActive !== active || hadSite !== !!site || (active && state.note))
        showTool(!!state.note);
      else if (tool && goal) held = null;
    },
    close() {
      if (closed) return;
      closed = true;
      hud.onGuideEnd?.(null);
      if (tool) hud.placement?.(null, false, false, false);
      current = null;
      held = null;
      keyboard.removeEventListener('keydown', onKey);
      keyboard.removeEventListener('blur', cancel);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('lostpointercapture', cancel);
    }
  };
}
