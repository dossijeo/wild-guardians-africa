import {createPoseResolver} from './actor-poses.mjs';
import {buildGroundSamples} from './physics-ground-samples.mjs';
import {buildContactMask} from './physics-contact-mask.mjs';
import {buildContactIndices} from './physics-contact-indices.mjs';
import {buildSupportSamples} from './physics-support-samples.mjs';
import {buildFootSamples} from './physics-support-feet.mjs';

export function prepareAnimalBase(asset, species, animals, masks) {
  if (
    !asset ||
    !Array.isArray(asset.clips) ||
    !Array.isArray(asset.meshes) ||
    typeof species !== 'string' ||
    !animals?.[species] ||
    !masks
  )
    throw TypeError('Invalid animal base');
  if (animals[species].presentation?.scale !== 1) throw Error('Animal base requires presentation scale 1');
  const clips = new Map();
  for (const clip of asset.clips) {
    if (!clip || typeof clip.name !== 'string' || !clip.name || clips.has(clip.name))
      throw Error('Invalid or duplicate animal clip');
    clips.set(clip.name, clip);
  }
  const resolve = createPoseResolver({animals}).animal;
  const ground = buildGroundSamples(asset);
  const contacts = asset.meshes.map((mesh) =>
    buildContactIndices(mesh, buildContactMask(asset, mesh, masks)),
  );
  const samples = buildSupportSamples(asset, contacts),
    feet = buildFootSamples(asset, samples);
  return {asset, species, resolve, clips, ground, feet, contacts, samples};
}
