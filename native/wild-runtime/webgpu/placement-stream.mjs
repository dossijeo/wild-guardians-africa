// WGP1 sends flat rows. Expanded campaigns also supply their building layout.
// Keep only the most recent view, never a campaign reply or its pose buffer.
function sameRows(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const left = a[i], right = b[i];
    for (const k in left)
      if (left[k] !== right[k]) return false;
    for (const k in right)
      if (!(k in left)) return false;
  }
  return true;
}
export function placementStream(module, refresh, request = fetch) {
  const encoder = new TextEncoder(), cancel = new AbortController();
  let closed = false, initialized = false, active = null, latest = null, previous = null, failure = null;
  let pages = 0, bytes = 0, count = 0;
  function stage(view, villages) {
    if (!Array.isArray(view.structures) || !Array.isArray(view.plants)) throw Error('Invalid placement view');
    const text = JSON.stringify({villages, villageLayout: view.villageLayout, structures: view.structures, plants: view.plants});
    const capacity = Math.min(8 * 1024 * 1024, 3 * text.length);
    const ptr = module._wildPlacementBuffer(capacity);
    if (!ptr) throw Error('Placement staging unavailable');
    const {read, written} = encoder.encodeInto(text, module.HEAPU8.subarray(ptr, ptr + capacity));
    if (read !== text.length) throw Error('Placement exceeds staging limit');
    count = module._wildPlace(written);
    if (count < 0) throw Error('Invalid placement');
  }
  function commit(view) {
    if (!module._wildCommitPlacement()) throw Error('Placement upload failed');
    previous = view;
  }
  async function fetchPages(view, villages, onPage) {
    for (;;) {
      const id = module._wildPage();
      if (id < 0) break;
      const response =
          await request(new URL('./placed' + id + '.wgl', import.meta.url), {signal: cancel.signal});
      if (closed) return;
      if (!response.ok) throw Error('Placement HTTP ' + response.status);
      if (Number(response.headers.get('Content-Length')) > 48 * 1024 * 1024)
        throw Error('Oversized placement page');
      const data = await response.arrayBuffer();
      if (closed) return;
      const ptr = module._wildReserve(data.byteLength);
      if (!ptr) throw Error('Placement page staging unavailable');
      module.HEAPU8.set(new Uint8Array(data), ptr);
      if (!module._wildLoadPage(id)) throw Error('Invalid placement page ' + id);
      bytes += data.byteLength;
      ++pages;
      onPage?.(pages);
      // The new page has no visible instances until all pages for a view are ready.
      if (latest) {
        view = latest;
        latest = null;
        stage(view, villages);
      }
    }
    commit(view);
    refresh();
  }
  function begin(view, villages, onPage) {
    if (previous && sameRows(view.villageLayout ?? [], previous.villageLayout ?? []) &&
        sameRows(view.structures, previous.structures) && sameRows(view.plants, previous.plants))
      return;
    stage(view, villages);
    if (module._wildPage() < 0) {
      commit(view);
      return;
    }
    active = fetchPages(view, villages, onPage)
                 .catch(error => {
                   if (!closed) failure = error;
                 })
                 .finally(() => {
                   active = null;
                   if (!closed && (failure || latest)) refresh();
                 });
  }
  function present() {
    if (failure) throw failure;
    if (!closed && !active && latest) {
      const view = latest;
      latest = null;
      begin(view);
    }
  }
  // Awaited by the initial preview and QA only. Ordinary publication and
  // drawing never wait for the network, the simulation, or the GPU.
  async function settle() {
    while (!closed) {
      present();
      if (!active) return {count, pages, bytes};
      await active;
    }
    return false;
  }
  return {
    load({villages}, view, onPage) {
      if (initialized || closed || !Array.isArray(villages)) throw Error('Invalid placement session');
      initialized = true;
      begin(view, villages, onPage);
      return settle();
    },
    publish(view) {
      if (initialized && !closed && view) latest = view;
    },
    present,
    settle,
    close() {
      closed = true;
      cancel.abort();
      latest = previous = null;
    }
  };
}
