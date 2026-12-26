// send resolves only after the confirmed reply has been presented by the host.
export function tutorialInput(canvas, hud, send) {
  const keyboard = canvas.ownerDocument?.defaultView ?? globalThis;
  let tool = null, site = null;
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
  function hit(event) {
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0 && canvas.width > 0 && canvas.height > 0)) return 0;
    const x = (event.clientX - r.left) * canvas.width / r.width,
          y = (event.clientY - r.top) * canvas.height / r.height;
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return 0;
    const v = hud.guideHit(x, y);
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
      let command;
      if ((tool === 'center' && k === 'b') || (tool === 'plant' && k === 'c'))
        command = {action: 'tutorialGuide', toolKind: tool};
      else if (tool === 'center' && k === 'n') command = {action: 'recommended'};
      else if (site && k === 'enter')
        command = {action: tool, x: site[0], z: site[2], ...(tool === 'plant' ? {crop: 0} : {})};
      if (command) {
        e.preventDefault();
        submit(command);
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
    if (closed || pending || held || !current || e.button !== 0 || e.isPrimary === false) return;
    const kind = hit(e);
    if (!kind || (kind === 2 && !current.canSkip)) return;
    held = {pointer: e.pointerId, kind, key: keyOf(current)};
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
    if (hit(e) === previous.kind) activate(previous.kind, previous.key);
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
      // Only a confirmed recommendation can be used as a placement coordinate.
      tool = !next && state?.tutorial && state.hiring === false && typeof state.center === 'boolean' &&
              Array.isArray(state.placed?.plants) && !state.placed.plants.length && state.day === 1
          ? (state.center ? 'plant' : 'center') : null;
      const goal = state?.guide, p = goal?.target?.position;
      site = tool && goal?.toolKind === tool && goal.target?.target === tool + '-site' &&
          Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.slice() : null;
    },
    close() {
      if (closed) return;
      closed = true;
      hud.onGuideEnd?.(null);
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
