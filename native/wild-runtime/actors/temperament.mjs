// Three independent presentation channels (low byte first): sociability, curiosity,
// energy. Use the person, never the temporary work contract or simulation RNG.
export function temperament(worker) {
  const id = worker.personId ?? worker.id;
  let h = 0x4f1bbcdc;
  for (let i = 0; i < id.length; ++i) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) & 0xffffff;
}
