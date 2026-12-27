// Coordinates are canvas pixels; the receiver owns hit testing and focus.
export function menuInput(canvas, send) {
  if (!canvas || typeof send !== 'function') throw new TypeError('Expected canvas and input receiver');
  let closed = false, active = null;
  const keys =
      new Set(['Escape', 'Enter', 'Tab', 'Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  function point(e) {
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0 && canvas.width > 0 && canvas.height > 0)) return null;
    const x = (e.clientX - r.left) * canvas.width / r.width,
          y = (e.clientY - r.top) * canvas.height / r.height;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return {x, y, inside: x >= 0 && y >= 0 && x < canvas.width && y < canvas.height};
  }
  function cancel() {
    if (closed) return;
    const p = active;
    active = null;
    if (p) {
      try {
        if (canvas.hasPointerCapture?.(p.id)) canvas.releasePointerCapture(p.id)
      } catch {
      }
    }
    send('cancel');
  }
  function down(e) {
    if (closed) return;
    if (active) {
      if (e.pointerId !== active.id) cancel();
      return;
    }
    if (e.isPrimary === false || e.button !== 0) return;
    const p = point(e);
    if (!p?.inside) return;
    active = {id: e.pointerId, x: e.clientX, y: e.clientY};
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      active = null;
      send('cancel');
      return
    }
    canvas.focus?.({preventScroll: true});
    send('down', p.x, p.y);
  }
  function move(e) {
    if (closed) return;
    if (active) {
      if (e.pointerId !== active.id) return;
      if (Math.hypot(e.clientX - active.x, e.clientY - active.y) > 10) {
        cancel();
        return
      }
    } else if (e.pointerType === 'touch' || e.isPrimary === false)
      return;
    const p = point(e);
    if (p?.inside) send('move', p.x, p.y);
  }
  function up(e) {
    if (closed || !active || e.pointerId !== active.id) return;
    if (e.button !== 0 || Math.hypot(e.clientX - active.x, e.clientY - active.y) > 10) {
      cancel();
      return
    }
    const p = point(e);
    if (!p?.inside) {
      cancel();
      return
    }
    const old = active;
    active = null;
    try {
      if (canvas.hasPointerCapture?.(old.id)) canvas.releasePointerCapture(old.id)
    } catch {
    }
    send('up', p.x, p.y);
  }
  function lost(e) {
    if (active && e.pointerId === active.id) cancel()
  }
  function key(e) {
    if (e.repeat && ['Enter', ' ', 'Escape', 'v', 'V'].includes(e.key)) return;
    if (closed || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const el = e.target, tag = el?.tagName?.toLowerCase();
    if (el?.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select') return;
    let k = e.key;
    if (k === ' ' || k === 'Spacebar')
      k = 'Space';
    else if (k === 'Tab' && e.shiftKey)
      k = 'BackTab';
    else if (k === 'V')
      k = 'v';
    if (k !== 'Space' && k !== 'BackTab' && k !== 'v' && !keys.has(k)) return;
    e.preventDefault();
    send(k);
  }
  const handlers = [
    ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', lost],
    ['lostpointercapture', lost], ['keydown', key]
  ];
  for (const [name, fn] of handlers) canvas.addEventListener(name, fn);
  return {
    cancel,
    close() {
      if (closed) return;
      if (active) cancel();
      closed = true;
      for (const [name, fn] of handlers) canvas.removeEventListener(name, fn)
    }
  };
}
