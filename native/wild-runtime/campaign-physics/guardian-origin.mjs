import {guardianGeometryDependencies, guardianManifestRevision} from 'game/src/simulation/guardian-geometry-dependencies.js';
import {CameraVolumeIndex} from 'game/src/rendering/camera-volume-index.js';
import {guardianPropVolumes} from 'game/src/rendering/guardian-prop-volumes.js';
import {wallCollisionBounds} from 'game/src/world/wall-collision-frame.js';
import {authoredCropHeight} from 'game/src/rendering/crop-authored-height.js';
import {cropSpec} from 'game/src/simulation/rules.js';
import {openCamera, cameraVolume} from './camera.mjs';
import {guardianPlacement} from './placement.mjs';

function queryOrigin({
  state,
  nav,
  sequence,
  epoch,
  terrainManifest = null,
  publication,
  camera,
  exclusions = [],
  assets,
  cropHeights,
  targetId = null,
  targetPoint = null,
  bodyScale = 1,
  captureCropHeight = null
}) {
  if (!state || !nav || !Number.isSafeInteger(sequence) || typeof epoch !== 'string' || !epoch ||
      publication?.epoch !== epoch ||
      (!Number.isSafeInteger(publication?.sequence) || publication.sequence < 0 ||
       publication.sequence > sequence) ||
      publication.complete !== true || !Number.isSafeInteger(publication.revision) ||
      !Array.isArray(publication.records) || publication.records.length > 8192 ||
      !(typeof targetId === 'string' && targetId ||
        targetPoint && Number.isFinite(targetPoint.x) && Number.isFinite(targetPoint.z)))
    throw Error('Guardian geometry unavailable or stale');
  if (publication.sequence !== sequence) {
    const revisionAt = guardianManifestRevision(terrainManifest),
          current = revisionAt && guardianGeometryDependencies(state, revisionAt);
    if (!current || terrainManifest?.epoch !== epoch || !publication.dependencies ||
        JSON.stringify(publication.dependencies) !== JSON.stringify(current))
      throw Error('Guardian geometry unavailable or stale');
  }
  if (!camera || ![camera.position, camera.quaternion, camera.projection].every(Array.isArray) ||
      camera.position.length !== 3 || camera.quaternion.length !== 4 || camera.projection.length !== 16 ||
      ![...camera.position, ...camera.quaternion, ...camera.projection, camera.near, camera.far].every(
          Number.isFinite) ||
      camera.near <= 0 || camera.far <= camera.near || !Array.isArray(exclusions) || exclusions.length > 64 ||
      exclusions.some(
          r => !r || ![r.minX, r.maxX, r.minY, r.maxY].every(Number.isFinite) || r.minX > r.maxX ||
              r.minY > r.maxY))
    throw Error('Invalid guardian camera');
  const required = new Map();
  for (const village of state.villages) {
    if (typeof village.id !== 'string' || !Array.isArray(village.buildings))
      throw Error('Invalid guardian village');
    for (let i = 0; i < village.buildings.length; i++) required.set(`v:${village.id}:${i}`, 'village');
  }
  for (const entity of state.structures)
    if (entity.kind === 'center') {
      const id = `s:${entity.id}:center`;
      if (required.has(id)) throw Error('Duplicate guardian structure');
      required.set(id, 'center');
    }
  const view = openCamera(camera, exclusions);
  try {
    const index = new CameraVolumeIndex(), seen = new Set();
    for (const item of publication.records) {
      if (!item || typeof item.id !== 'string' || seen.has(item.id) ||
          !['village', 'center', 'wall'].includes(item.kind))
        throw Error('Invalid guardian structure');
      seen.add(item.id);
      if (item.kind === 'wall') continue;
      if (required.get(item.id) !== item.kind || !Array.isArray(item.min) || item.min.length !== 3 ||
          !Array.isArray(item.max) || item.max.length !== 3 || !Array.isArray(item.matrix) ||
          item.matrix.length !== 16)
        throw Error('Incomplete guardian structures');
      required.delete(item.id);
      index.set(item.id, cameraVolume(view, item));
    }
    if (required.size) throw Error('Incomplete guardian structures');
    if (!Array.isArray(assets) || !cropHeights || typeof cropHeights !== 'object')
      throw Error('Guardian authored metadata unavailable');
    const target = state.raid?.animals.find(a => a.id === targetId) ??
        state.plants.find(p => p.id === targetId && p.alive) ??
        state.structures.find(s => s.id === targetId) ?? targetPoint;
    if (!target) throw Error('Guardian target unavailable');
    const add = (id, min, max) => index.set(id, {min, max});
    for (const wall of state.structures)
      if (wall.kind === 'wall' && wall.status === 'intact' &&
          Math.hypot(wall.x - target.x, wall.z - target.z) < 15) {
        const b = wallCollisionBounds(wall, 0), y = nav.field.surface(wall.x, wall.z);
        add('wall:' + wall.id, [b[0], y, b[1]], [b[2], y + 2.5, b[3]]);
      }
    for (const volume of guardianPropVolumes(nav, assets, target, {strict: true}))
      add(volume.id, volume.min, volume.max);
    const eye = camera.position;
    const origin = guardianPlacement({
      target,
      bodyScale,
      hoverAbove: false,
      screenExclusions: exclusions,
      camera: view,
      nav,
      state,
      occluded: (x, y, z) => !!index.sweep(eye, [x, y, z]),
      occupied: (x, y, z) =>
          !!index.sweep([x, y - bodyScale, z], [x, y + 1.2 * bodyScale, z], 1.2 * bodyScale),
      cropHeight: p => {
        captureCropHeight?.(p.species, p.growth);
        return authoredCropHeight(cropHeights[p.species], p.growth / cropSpec(p.species).growth_seconds);
      }
    });
    if (!origin || ![origin.x, origin.y, origin.z].every(Number.isFinite))
      throw Error('Guardian target unavailable');
    return origin;
  } finally {
    view.close();
  }
}
export function queryGuardianOrigin(options) {
  if (typeof options?.targetId !== 'string' || !options.targetId)
    throw Error('Guardian geometry unavailable or stale');
  return queryOrigin({...options, targetPoint: null, bodyScale: 1});
}
export function queryGuardianTutorialOrigin(options, config, cropHeightInputs = null) {
  if (!config || !Array.isArray(config.position) || config.position.length !== 3 ||
      !config.position.every(Number.isFinite))
    throw Error('Tutorial guardian target unavailable');
  if (cropHeightInputs !== null && !(cropHeightInputs instanceof Map))
    throw TypeError('Invalid tutorial crop height dependencies');
  const captureCropHeight = cropHeightInputs ? (species, growth) => {
    for (const p of options.state.plants)
      if (p.alive && p.species === species && p.growth === growth)
        cropHeightInputs.set(p.id, {id: p.id, species, growth});
  } : null;
  return queryOrigin({
    ...options,
    targetId: null,
    targetPoint: {x: config.position[0], z: config.position[2]},
    bodyScale: 1.7,
    captureCropHeight
  });
}
