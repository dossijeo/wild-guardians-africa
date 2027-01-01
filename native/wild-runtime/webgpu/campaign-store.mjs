// Imports and new slots are insert-only. A running game may update just its loaded revision.
import {campaignChannel} from './campaign-channel.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function idKey(id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new TypeError('Invalid slot UUID');
  return id.toLowerCase();
}
function inspect(text, native, module) {
  if (typeof text !== 'string' || !text) throw new TypeError('Invalid campaign text');
  const j = JSON.parse(text);
  if (!j || typeof j !== 'object' || Array.isArray(j) || j.saveVersion !== 1 ||
      !Number.isInteger(j.day) || j.day < 1 ||
      j.day > 2147483647 || !Number.isInteger(j.completedNights) || j.completedNights < 0 ||
      j.completedNights > j.day || typeof j.biome !== 'string' || !j.biome || typeof j.culture !== 'string' ||
      !j.culture)
    throw new TypeError('Invalid campaign summary');
  // Match the slot family before publishing a row. The session itself
  // validates the world and reconstructs its spatial reservations on load.
  if (native) {
    if (j.wildSession !== 1) throw new TypeError('Expected native campaign');
    // Keep the fill and check synchronous. C++ consumes and frees the buffer.
    const bytes = new TextEncoder().encode(text);
    const ptr = module._wildNativeSlotBuffer(bytes.length);
    if (!ptr) throw new RangeError('Invalid native campaign size');
    module.HEAPU8.set(bytes, ptr);
    if (!module._wildNativeSlot()) throw new TypeError('Expected native campaign');
  } else if (!j.workerNativeAuthorityCheckpoint || typeof j.workerNativeAuthorityCheckpoint !== 'object' ||
             Array.isArray(j.workerNativeAuthorityCheckpoint) || 'wildSession' in j) {
    throw new TypeError('Invalid campaign summary');
  }
  const {n, d} = j.ledger?.balance ?? {};
  if (!/^-?\d{1,20}$/.test(n) || !/^\d{1,20}$/.test(d) || BigInt(d) === 0n ||
      BigInt(n) % BigInt(d) !== 0n)
    throw new TypeError('Invalid balance');
  const money = Number(BigInt(n) / BigInt(d));
  if (money < -2147483648 || money > 2147483647) throw new RangeError('Balance out of range');
  return {
    key: idKey(j.slotId),
    row: {
      id: j.slotId,
      // An imported UUID identifies the snapshot, not this insertion. Even
      // two imports of the same bytes in one millisecond must be distinct.
      revision: crypto.randomUUID(),
      updated: Date.now(),
      day: j.day,
      money,
      nights: j.completedNights,
      biome: j.biome,
      culture: j.culture
    }
  };
}
export function campaignStore({native = false, module} = {}) {
  if (native && (!module?._wildNativeSlotBuffer || !module._wildNativeSlot))
    throw new TypeError('Missing native campaign validator');
  const databaseName = native ? 'wild-runtime-native-campaigns' : 'wild-runtime-campaigns';
  let closed = false, db, opening;
  const active = new Set();
  const imports = new Set();
  function open() {
    if (closed) return Promise.reject(Error('Campaign store closed'));
    if (opening) return opening;
    const attempt = new Promise((resolve, reject) => {
      let settled = false, req;
      try {
        req = indexedDB.open(databaseName, 1);
      } catch (e) {
        reject(e);
        return
      }
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('rows', {keyPath: 'key'});
        d.createObjectStore('saves', {keyPath: 'key'});
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          reject(req.error || Error('Cannot open campaign store'))
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          reject(Error('Campaign database upgrade blocked'))
        }
      };
      req.onsuccess = () => {
        const d = req.result;
        if (settled || closed) {
          d.close();
          if (!settled) {
            settled = true;
            reject(Error('Campaign store closed'))
          }
          return
        }
        db = d;
        db.onversionchange = () => close();
        db.onclose = () => {
          if (db === d) db = opening = undefined;
        };
        settled = true;
        resolve(db)
      };
    });
    // Share an in-flight open, including its failure, but let the next
    // user action retry after a synchronous exception or an upgrade abort.
    opening = attempt;
    attempt.catch(() => {
      if (opening === attempt) opening = undefined;
    });
    return attempt;
  }
  async function transact(mode, build) {
    const d = await open();
    if (closed) throw Error('Campaign store closed');
    return new Promise((resolve, reject) => {
      let tx, result, problem;
      try {
        tx = d.transaction(['rows', 'saves'], mode);
        active.add(tx);
        tx.oncomplete = () => {
          active.delete(tx);
          if (closed)
            reject(Error('Campaign store closed'));
          else
            resolve(result)
        };
        tx.onabort = () => {
          active.delete(tx);
          reject(problem || tx.error || Error('Campaign transaction aborted'))
        };
        tx.onerror = () => {};
        build(tx, value => {result = value}, error => {
          problem = error;
          try {
            tx.abort()
          } catch {
          }
        });
      } catch (e) {
        if (tx) {
          active.delete(tx);
          try {
            tx.abort()
          } catch {
          }
        }
        reject(e)
      }
    });
  }
  function close() {
    if (closed) return;
    closed = true;
    for (const channel of imports) channel.terminate();
    for (const tx of active) try {
        tx.abort()
      } catch {
      }
    active.clear();
    db?.close();
    db = undefined;
  }
  function insert(text, {key, row}, preview, previous) {
    return transact('readwrite', (tx, done, fail) => {
      const rows = tx.objectStore('rows'), saves = tx.objectStore('saves');
      if (!previous) {
        rows.add({key, row, preview});
        saves.add({key, text});
        done(row);
        return;
      }
      const current = rows.get(key);
      current.onsuccess = () => {
        const old = current.result?.row;
        if (!old || old.id !== previous.id || old.revision !== previous.revision ||
            old.updated !== previous.updated) return fail(new Error('Campaign changed in another tab'));
        rows.put({key, row, preview});
        saves.put({key, text});
        done(row);
      };
    });
  }
  return {
    native,
    async importSlot(text, signal) {
      if (closed) throw Error('Campaign store closed');
      signal?.throwIfAborted();
      const slot = inspect(text, native, module);
      if (native) {
        // Only external files need a trial restore. Never advance the clock
        // or forward the trial frame to the renderer or the audio mixer.
        const channel = campaignChannel({initialTerrain: false});
        imports.add(channel);
        signal?.addEventListener('abort', channel.terminate);
        try {
          const {state} = await channel.send({action: 'start', snapshot: text});
          if (state.note) throw Error(state.note);
          await channel.send({action: 'close'});
        } finally {
          signal?.removeEventListener('abort', channel.terminate);
          imports.delete(channel);
          channel.terminate();
        }
      }
      signal?.throwIfAborted();
      return insert(text, slot);
    },
    async openSlot(id) {
      const key = idKey(id);
      return transact('readonly', (tx, done, fail) => {
        const meta = tx.objectStore('rows').get(key);
        const data = tx.objectStore('saves').get(key);
        data.onsuccess = () => meta.result && data.result ?
            done({row:meta.result.row, text:data.result.text}) : fail(Error('Campaign slot not found'));
      });
    },
    async save(text, photo, previous) {
      const slot = inspect(text, native, module);
      const preview = await Promise.resolve(photo).catch(() => null);
      if (preview instanceof Blob && preview.type === 'image/png' && preview.size <= 256 * 144 * 5) {
        try { return await insert(text, slot, preview, previous); } catch (e) {
          if (e.name === 'ConstraintError' || closed) throw e;
          // Retry the atomic save without optional artwork on storage pressure.
        }
      }
      return insert(text, slot, undefined, previous);
    },
    photo(id) {
      const key = idKey(id);
      return transact('readonly', (tx, done) => {
        const r = tx.objectStore('rows').get(key);
        r.onsuccess = () => done(r.result?.preview);
      });
    },
    list() {
      return transact('readonly', (tx, done) => {
        const r = tx.objectStore('rows').getAll();
        r.onsuccess = () =>
            done(r.result.map(x => x.row).sort((a, b) => b.updated - a.updated || a.id.localeCompare(b.id)));
      });
    },
    async load(id) {
      const key = idKey(id);
      return transact('readonly', (tx, done, fail) => {
        const r = tx.objectStore('saves').get(key);
        r.onsuccess = () => r.result ? done(r.result.text) : fail(Error('Campaign slot not found'));
      });
    },
    async erase({id, revision, updated}) {
      const key = idKey(id);
      if (!Number.isFinite(updated)) throw new TypeError('Expected observed campaign row');
      return transact('readwrite', (tx, done) => {
        const rows = tx.objectStore('rows');
        const read = rows.get(key);
        read.onsuccess = () => {
          const current = read.result?.row;
          // Legacy rows lack a revision. A fresh insertion always has one.
          if (!current || current.revision !== revision || current.updated !== updated)
            return done(false);
          rows.delete(key);
          tx.objectStore('saves').delete(key);
          done(true);
        };
      });
    },
    close
  };
}
