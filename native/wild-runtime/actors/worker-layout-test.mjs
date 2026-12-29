// Run with node worker-layout-test.mjs <staged actors directory>.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verifyWorkerBank, hasPackedRepair} from './verify-worker-bank.mjs';
import {openActorModel} from './actor-model.mjs';

const dir = process.argv[2];
assert.ok(dir, 'supply a staged actors directory');
for (const id of ['youngMale', 'olderMale', 'youngFemale', 'olderFemale']) {
  const bytes = readFileSync(join(dir, id + '.wga'));
  verifyWorkerBank(id, bytes);
  const end = 16 + bytes.readUInt32LE(8);
  const original = bytes.toString('utf8', 16, end);
  function altered(edit) {
    const meta = JSON.parse(original);
    for (const clip of meta.clips) edit(clip);
    const header = Buffer.from(JSON.stringify(meta));
    assert.equal(header.length, end - 16);
    const copy = Buffer.from(bytes);
    header.copy(copy, 16);
    return copy;
  }
  for (const [a, b] of [[10, 11], [17, 12], [20, 25], [8, 13]]) {
    const swapped = altered(({bones}) => {
      [bones[a], bones[b]] = [bones[b], bones[a]];
    });
    assert.ok(hasPackedRepair(openActorModel(swapped)));
    assert.throws(() => verifyWorkerBank(id, swapped), /Unexpected worker bone/);
  }
  for (const action of ['Water', 'Plant', 'Walk_Skip', 'Worker_GetUp', 'Carry_Crate', 'Alert']) {
    const renamed = altered(clip => {
      if (clip.name === action) clip.name = 'X' + action.slice(1);
    });
    assert.throws(() => verifyWorkerBank(id, renamed), /Missing worker clip/);
  }
  for (const [action, slot] of [['Water', 2], ['Carry_Crate', 0]]) {
    const swapped = altered(({name, attachments}) => {
      if (name === action)
        [attachments[slot], attachments[slot + 1]] = [attachments[slot + 1], attachments[slot]];
    });
    assert.throws(() => verifyWorkerBank(id, swapped), /Unexpected worker tool layout/);
    const missing = altered(({name, attachments}) => {
      if (name === action) attachments[slot + 1].name = 'X' + attachments[slot + 1].name.slice(1);
    });
    assert.throws(() => verifyWorkerBank(id, missing), /Unexpected worker tool layout/);
  }
  console.log(id, 'original accepted, 4 reordered rigs, 6 missing actions and 4 tool errors rejected');
}
