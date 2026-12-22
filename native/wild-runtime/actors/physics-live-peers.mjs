import {createPeerBounds} from './physics-contact-peer.mjs';

export function createLivePeers(solver) {
  if (!solver || !(solver.actors instanceof Map)) throw TypeError('Invalid peer solver');
  const bindings = new Map(),
    prior = [],
    compute = createPeerBounds();
  let refreshing = false;
  function remove(id) {
    const e = bindings.get(id);
    if (!e) return false;
    bindings.delete(id);
    e.contacts.peers.length = 0;
    return true;
  }
  return {
    bind(id, contacts) {
      if (refreshing) throw Error('Peer refresh in progress');
      const actor = solver.actors.get(id);
      if (
        typeof id !== 'string' ||
        !id ||
        !actor ||
        bindings.has(id) ||
        !contacts ||
        !Array.isArray(contacts.peers)
      )
        throw TypeError('Invalid peer binding');
      for (const e of bindings.values())
        if (e.contacts.peers === contacts.peers) throw Error('Peer arrays must be independent');
      contacts.peers.length = 0;
      bindings.set(id, {actor, contacts, box: {min: {x: 0, y: 0, z: 0}, max: {x: 0, y: 0, z: 0}}});
    },
    refresh() {
      if (refreshing) throw Error('Peer refresh reentry');
      refreshing = true;
      try {
        for (const [id, e] of bindings) if (solver.actors.get(id) !== e.actor) remove(id);
        // The last actor has no later neighbor to read its bounds.
        for (const [id, actor] of solver.actors) {
          const e = bindings.get(id);
          if (!e || e.actor !== actor) continue;
          const peers = e.contacts.peers;
          peers.length = 0;
          for (const box of prior) peers.push(box);
          if (prior.length + 1 < bindings.size) {
            compute(solver, actor, e.box);
            prior.push(e.box);
          }
        }
      } finally {
        prior.length = 0;
        refreshing = false;
      }
    },
    remove(id) {
      if (refreshing) throw Error('Peer refresh in progress');
      return remove(id);
    },
    clear() {
      if (refreshing) throw Error('Peer refresh in progress');
      for (const id of bindings.keys()) remove(id);
    },
  };
}
