// Pure projection of confirmed state. Resource requests never reach the clock.
import {openPhysicsSource} from './physics-source.mjs';
import {readPhysicsSkeleton} from './physics-skeleton.mjs';
import {readPhysicsMeshes} from './physics-meshes.mjs';
import {readPhysicsClips} from './physics-clips.mjs';
import {createPoseResolver} from './actor-poses.mjs';
import {temperament} from './temperament.mjs';
import {createAnimalRig} from './actor-rig.mjs';
import {readAnimalRigData} from './actor-glb.mjs';
export {openActorModel} from './actor-model.mjs';
export {samplePalette} from './actor-sampler.mjs';
export {skinPoint} from './actor-skin.mjs';
export {createPoseResolver};

const workerNames = new Map(
  Object.entries({
    Idle: 'idle',
    Walk_Skip: 'walk',
    Run: 'run',
    Plant: 'plant',
    Water: 'water',
    Harvest: 'harvest',
    Carry_Crate: 'carry',
    Alert: 'alert',
    Fall: 'fall',
    Worker_GetUp: 'getup',
  }),
);

// Same rows as the live protocol. No model or skeleton needs to be resident.
export function createActorProjection(config) {
  const resolve = createPoseResolver(config);
  return function project({tasks, workers, raid, elapsed}) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const rows = [];
    for (const w of workers) {
      if (w.status === 'home' || w.status === 'gone') continue;
      const pose = resolve.worker(w, byId.get(w.taskId), elapsed);
      const yaw =
        w.downHeading != null && (w.fallRemaining > 0 || w.recovery) ? w.downHeading : w.heading || 0;
      rows.push([
        w.id,
        w.profile,
        workerNames.get(pose.name) ?? pose.name,
        w.x,
        w.z,
        yaw,
        pose.time,
        pose.recoveryExit,
        w.personId ?? w.id,
        temperament(w),
      ]);
    }
    for (const a of raid?.animals ?? []) {
      if (a.status === 'gone') continue;
      const pose = resolve.animal(a, elapsed);
      const clip = pose.name === 'Walking' ? 'walk' : pose.name === 'Running' ? 'run' : pose.name;
      rows.push([a.id, a.species, clip, a.x, a.z, a.heading || 0, pose.time]);
    }
    return rows;
  };
}

// A visual owner may retain one compact rig per resident species. Each call
// writes to the caller's own pose buffer, even for two animals of one species.
export async function openPhysicalRig(previewBytes, decoder) {
  const data = await readAnimalRigData(previewBytes, decoder);
  return createAnimalRig(data);
}

export {createPhysicsProjection} from './actor-physics.mjs';
export {openRepair} from './actor-repair.mjs';
export {openGuardianFace} from './actor-face.mjs';
export {createGuardianPlayer} from './guardian-player.mjs';
export {guardianHand} from './actor-point.mjs';

export {createActorView} from './actor-view.mjs';
export {readHoe} from './actor-hoe.mjs';
export {sampleFaceVertex} from './actor-surface.mjs';
export {createActorResidency} from './actor-residency.mjs';

export {samplePhysicsTrack} from './physics-clips.mjs';

// Share immutable source data across animals of the same species. Mutable
// poses belong to consumers. Do not retain the GLB or the accessor cache.
export async function openPhysicsAsset(bytes, decoder) {
  const source = await openPhysicsSource(bytes, decoder);
  const skeleton = readPhysicsSkeleton(source);
  const meshes = readPhysicsMeshes(source);
  const clips = readPhysicsClips(source);
  const active = new Set(skeleton.order);
  for (const mesh of meshes)
    if (!active.has(mesh.node)) throw Error('Physics mesh outside scene');
  for (const clip of clips)
    for (const track of clip.tracks)
      if (!active.has(track.node) || !skeleton.nodes[track.node].rest)
        throw Error('Invalid physics track node');
  if (!meshes.length || !clips.length) throw Error('Incomplete animal physics asset');
  return {skeleton, meshes, clips};
}

export {createPhysicsPlayer} from './physics-player.mjs';
export {createPhysicsPalette} from './physics-palette.mjs';
export {samplePhysicsPoint, scanPhysicsPoints} from './physics-points.mjs';
export {buildContactMask} from './physics-contact-mask.mjs';
export {buildContactIndices} from './physics-contact-indices.mjs';
export {createContactBounds} from './physics-contact-bounds.mjs';
export {buildSupportSamples} from './physics-support-samples.mjs';
export {buildFootSamples} from './physics-support-feet.mjs';
export {createTerrainSupport} from './physics-support-lift.mjs';
export {buildGroundSamples} from './physics-ground-samples.mjs';
export {createGroundRows} from './physics-ground-rows.mjs';
export {createGrounding} from './physics-ground-lift.mjs';
export {createWalkPlayer} from './physics-walk-player.mjs';
export {prepareAnimalBase} from './physics-base-source.mjs';
export {createAnimalBase} from './physics-base-player.mjs';
export {createRagdollCapture} from './physics-ragdoll-capture.mjs';
export {createColliderFit} from './physics-collider-fit.mjs';
export {createBodySnapshot} from './physics-body-snapshot.mjs';
export {createBodyBinding} from './physics-body-binding.mjs';
export {createAnimalFall} from './physics-fall-player.mjs';
export {decodeAnimalRecoveries} from './physics-recovery-bank.mjs';
export {createAnimalRecovery} from './physics-recovery-player.mjs';
export {createGroundedRecovery} from './physics-recovery-ground.mjs';
export {recoveryRollTarget} from './physics-recovery-roll.mjs';
export {createRecoveryFollow} from './physics-recovery-follow.mjs';
export {beginAnimalRoll} from './physics-roll-session.mjs';
export {yawRecoveryRoot} from './physics-roll-root.mjs';
export {createAnimalRescue} from './physics-rescue-player.mjs';
export {beginRecoveryCycle} from './physics-cycle-player.mjs';
export {createRecoveryExit} from './physics-exit-player.mjs';
export {createCycleWorld} from './physics-cycle-world.mjs';
export {createFixedStep} from './physics-fixed-step.mjs';
export {clearContactOffset, createContactResolver} from './physics-contact-offset.mjs';
export {createContactEnvelope} from './physics-contact-envelope.mjs';
export {createPeerBounds, priorityPeers} from './physics-contact-peer.mjs';
export {createSolidRecovery} from './physics-contact-driver.mjs';
export {createSolidEnvelope} from './physics-solid-envelope.mjs';
export {createHipTranslation} from './physics-contact-translate.mjs';
export {createCycleExit} from './physics-cycle-exit.mjs';
export {createLivePeers} from './physics-live-peers.mjs';
