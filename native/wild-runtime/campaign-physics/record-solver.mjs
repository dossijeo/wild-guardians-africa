// Offline-only wrapper. Sink receives immutable JSON-compatible event arrays.
export function recordSolver(solver, emit) {
  if (!solver || typeof emit !== 'function') throw TypeError('Invalid recorder');
  const ids = new Map();
  let next = 1, pending = null;
  const clone = v => JSON.parse(JSON.stringify(v));
  function flush() {
    if (pending) {
      const p = pending;
      pending = null;
      emit(['tile', p.id, p.x, p.z, Array.from(p.data)]);
    }
  }
  function id(h) {
    const n = ids.get(h);
    if (!n) throw Error('Unknown solver handle');
    return n;
  }
  const wrapper = {};
  for (const name of ['bindCamera', 'bindPoses', 'captureExit', 'pairStats'])
    if (typeof solver[name] === 'function')
      wrapper[name] = (...args) => {
        flush();
        return solver[name](...args);
      };
  wrapper.create = species => {
    flush();
    const h = solver.create(species);
    if (h) {
      if (ids.has(h)) throw Error('Duplicate solver handle');
      const n = next++;
      ids.set(h, n);
      emit(['create', n, species]);
    }
    return h;
  };
  wrapper.tile = (h, x, z) => {
    flush();
    const n = id(h), data = solver.tile(h, x, z);
    if (!data || data.length !== 2401) throw Error('Invalid terrain tile');
    pending = {id: n, x, z, data};
    return data;
  };
  wrapper.clearBoxes = h => {
    flush();
    const n = id(h), r = solver.clearBoxes(h);
    emit(['clearBoxes', n]);
    return r;
  };
  wrapper.box = (h, ...p) => {
    flush();
    const n = id(h), r = solver.box(h, ...p);
    if (r) emit(['box', n, ...p]);
    return r;
  };
  wrapper.start = (h, row, sample, now) => {
    flush();
    const n = id(h), saved = clone(row), r = solver.start(h, row, sample, now);
    if (r) emit(['start', n, saved, sample, now]);
    return r;
  };
  wrapper.strike = (h, row, heading, now) => {
    flush();
    const n = id(h), saved = clone(row), r = solver.strike(h, row, heading, now);
    if (r) emit(['strike', n, saved, heading, now]);
    return r;
  };
  wrapper.group = (rows, count, now) => {
    flush();
    const logical = rows.slice(0, count).map(r => id(r.handle)), r = solver.group(rows, count, now);
    emit(['group', logical, now, Array.from(r.slice(0, count * 4))]);
    return r;
  };
  wrapper.retains = (h, dt) => {
    flush();
    const n = id(h), r = solver.retains(h, dt);
    emit(['retains', n, dt, r]);
    return r;
  };
  wrapper.reset = h => {
    flush();
    const n = id(h), r = solver.reset(h);
    emit(['reset', n]);
    return r;
  };
  wrapper.release = h => {
    flush();
    const n = id(h), r = solver.release(h);
    emit(['release', n]);
    ids.delete(h);
    return r;
  };
  wrapper.flush = flush;
  return wrapper;
}
