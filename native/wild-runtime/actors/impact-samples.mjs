import {prepareAnimalBase, createAnimalBase} from './index.mjs';

// Offline reference samples for the native impact path. Inputs are never changed.
export function impactSamples(asset, species, config, ref) {
  if (
    !asset ||
    typeof species !== 'string' ||
    !config?.animals?.[species] ||
    !ref?.ACTOR_CONTACT_MASKS ||
    !ref?.ATTACK?.profiles?.[species]
  )
    throw TypeError('Invalid impact sample inputs');
  const surface = (x, z) => 1.4 + 0.025 * x - 0.035 * z,
    prepared = prepareAnimalBase(asset, species, config.animals, ref.ACTOR_CONTACT_MASKS);
  const sequence = [
    [10, null],
    [10.1, 0],
    [10.17, 0],
    [10.26, 0],
    [10.5, 0],
    [11.21, 0],
    [11.4, 1],
    [11.5, 1],
    [11.57, 1],
    [12.61, 1],
  ];
  function impact(which) {
    if (which === 0)
      return {
        at: 10.1,
        impactAt: 10.1,
        point: {x: 4.38, y: 2.05, z: -2.76},
        direction: {x: 0.7, y: -0.25, z: 0.4},
        origin: {x: 0, y: 3, z: -5},
        ground: 1.55,
        intensity: 1.3,
      };
    return {
      at: 11.35,
      impactAt: 11.5,
      point: {x: 4.38, y: 2.05, z: -2.76},
      direction: {x: -0.4, y: -0.3, z: 0.8},
      origin: {x: 0, y: 3, z: -5},
      ground: 1.55,
      intensity: 1.3,
    };
  }
  const rows = [];
  for (const mode of [
    {id: 1, status: 'walking'},
    {id: 2, status: 'entering'},
  ]) {
    const player = createAnimalBase(prepared, {profiles: ref.ATTACK.profiles});
    for (const [elapsed, hit] of sequence) {
      const animal = {
        id: mode.id,
        species,
        status: mode.status,
        x: 4,
        z: -3,
        heading: 0.63,
        radius: 0.8,
        motionPhase: (elapsed - 10) * 0.7,
      };
      if (hit !== null) animal.magicImpact = impact(hit);
      const result = player.sample(animal, elapsed, surface),
        palette = result?.palettes?.[0];
      if (!(palette instanceof Float64Array) || !palette.length) throw Error('Missing impact palette');
      const world = Array.from(palette);
      if (world.some((v) => !Number.isFinite(v))) throw Error('Nonfinite impact palette');
      rows.push({animal, elapsed, world});
    }
  }
  return rows;
}
