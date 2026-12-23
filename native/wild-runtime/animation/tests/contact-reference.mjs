// Test-only differential fixtures for the native recovery contact solver.
import {writeFileSync} from 'node:fs';
import {createContactResolver} from '../../actors/physics-contact-offset.mjs';

let state = 0x712;
function random() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
}
const scalar = () => Math.floor(random() * 33 - 16) / 8;
const point = (x, y, z) => ({x, y, z});
const box = (x, y, z, w, h, d, active = true) => ({
  min: point(x, y, z),
  max: point(x + w, y + h, z + d),
  active,
});
const obstacle = () =>
  box(scalar(), scalar(), scalar(), random() + .25, random() + .5, random() + .25, random() > .15);
const asOriginal = ({min, max, active}) => ({min, max, active: () => active});
const sequences = [];
for (let i = 0; i < 256; ++i) {
  const reference = point(scalar(), 0, scalar());
  const solver = createContactResolver(reference);
  const solids = Array.from({length: i % 9}, obstacle);
  const samples = [];
  for (let tick = 0; tick < 6; ++tick) {
    const bounds = box(-.6 + tick / 12, -.125, -.4, 1.1, 1.25, .85);
    const peers = tick === 2 ? null : Array.from({length: (i + tick) % 5}, obstacle);
    const result = solver.resolve(bounds, solids.map(asOriginal), peers?.map(asOriginal) ?? null);
    samples.push({bounds, peers, ...result});
  }
  sequences.push({reference, solids, samples});
}
writeFileSync(process.argv[2], JSON.stringify(sequences));
