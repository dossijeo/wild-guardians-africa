// Resource ownership belongs to this instance, never to the simulation.
export function createActorResidency(view, load) {
  if (
    !view ||
    typeof view.frame !== 'function' ||
    typeof view.install !== 'function' ||
    typeof view.release !== 'function' ||
    typeof load !== 'function'
  )
    throw TypeError('Invalid actor residency');
  const entries = new Map();
  let disposed = false;
  const discard = (value) => {
    try {
      value?.dispose?.();
    } catch {
      /* cleanup cannot revive a resource */
    }
  };
  function request(id) {
    if (disposed || entries.has(id)) return;
    const entry = {status: 'loading', controller: new AbortController(), value: null, error: null};
    entries.set(id, entry);
    Promise.resolve()
      .then(() => (entry.controller.signal.aborted ? undefined : load(id, {signal: entry.controller.signal})))
      .then(
        (value) => {
          if (disposed || entries.get(id) !== entry || entry.controller.signal.aborted) {
            discard(value);
            return;
          }
          try {
            if (!value || value.model?.id !== id) throw Error('Loaded model identity mismatch');
            view.install(value.model, {rig: value.rig, repair: value.repair, hoe: value.hoe});
            entry.value = value;
            entry.status = 'ready';
          } catch (error) {
            view.release(id);
            discard(value);
            entry.status = 'failed';
            entry.error = error;
          }
        },
        (error) => {
          if (!disposed && entries.get(id) === entry) {
            entry.status = 'failed';
            entry.error = error;
          }
        },
      );
  }
  function release(id) {
    const entry = entries.get(id);
    if (!entry) return false;
    entries.delete(id);
    entry.controller.abort();
    if (entry.status === 'ready') {
      view.release(id);
      discard(entry.value);
    }
    return true;
  }
  return {
    frame(state, reply) {
      if (disposed) throw Error('Actor residency disposed');
      const result = view.frame(state, reply);
      const pending = result.pending.map((item) => {
        const id = item.species;
        if (typeof id !== 'string' || !id)
          return {...item, status: 'failed', error: 'Missing resource identity'};
        request(id);
        const e = entries.get(id);
        if (e.status === 'failed')
          return {...item, status: 'failed', error: String(e.error?.message ?? e.error)};
        if (e.status === 'ready')
          return {
            ...item,
            status: 'unavailable',
            error: 'Installed bundle does not provide required resource',
          };
        return {...item, status: 'loading'};
      });
      return {draws: result.draws, pending};
    },
    release,
    retry(id) {
      if (disposed) throw Error('Actor residency disposed');
      const entry = entries.get(id);
      if (!entry || entry.status !== 'failed') return false;
      entries.delete(id);
      request(id);
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const id of [...entries.keys()]) release(id);
    },
  };
}
