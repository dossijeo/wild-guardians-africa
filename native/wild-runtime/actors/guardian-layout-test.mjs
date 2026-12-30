// Run with node guardian-layout-test.mjs <staged actors directory>.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {openActorModel} from './actor-model.mjs';
import {verifyGuardianBank} from './verify-release-banks.mjs';

const dir = process.argv[2];
assert.ok(dir, 'supply a staged actors directory');
const bytes = readFileSync(join(dir, 'guardian.wga'));
const end = 16 + bytes.readUInt32LE(8);
const original = bytes.toString('utf8', 16, end);
const names = [...verifyGuardianBank(bytes).clips.keys()];
const idle = clips => clips.find(c => c.name === 'Tutorial_Idle');
const swapHands = ({bones}) => { [bones[16], bones[20]] = [bones[20], bones[16]]; };
let rejected = 0;
function reject(edit, reason) {
  const meta = JSON.parse(original);
  edit(meta.clips);
  const header = Buffer.from(JSON.stringify(meta));
  assert.ok(header.length <= end - 16);
  // Keep the binary payload and all offsets intact, including for shorter headers.
  bytes.fill(32, 16, end);
  header.copy(bytes, 16);
  openActorModel(bytes);
  assert.throws(() => verifyGuardianBank(bytes), reason);
  ++rejected;
}

reject(c => c.pop(), /Spell_Awakening/);
reject(c => c.reverse(), /awakening slot/);
reject(c => delete idle(c).pointing, /pointing chain/);
reject(c => { idle(c).pointing[2].index = 15; }, /pointing chain/);
reject(c => { idle(c).pointing[0].axis = [0, 0, 0]; }, /pointing axis/);
reject(c => c.forEach(swapHands), /guardian arms/);
reject(c => c[0].emit[0].pop(), /emitter coordinates/);
for (const name of names) {
  if (name === 'Tutorial_Idle') continue;
  const spell = clips => clips.find(c => c.name === name);
  reject(c => delete spell(c).emit, /emitters/);
  reject(c => spell(c).emit.pop(), /emitters/);
  reject(c => swapHands(spell(c)), /bones/);
}
console.log('Guardian release validation rejected', rejected, 'reader-compatible variants');
