import {createVoicePose} from './actor-voice.mjs';
import {createGuardianController} from './actor-guardian.mjs';
import {pointGuardian} from './actor-point.mjs';
import {samplePalette} from './actor-sampler.mjs';

// One player per visible guide. Buffers belong to this player until the next sample.
// A retired voice cannot drive a new gesture or leave a stale expression behind.
export function createGuardianPlayer({model, face, tracks, gestures}) {
  const clip = model.clips.get('Tutorial_Idle');
  if (model.id !== 'guardian' || !clip || !face.identityVerified)
    throw Error('Verified guardian assets required');
  const controller = createGuardianController(gestures);
  const skeleton = createVoicePose(tracks, clip.bones);
  const palette = new Float32Array(clip.bones.length * 16);
  const frame = {visemes: new Float32Array(9), blink: 0, expression: '', expressionWeight: 0};
  const weights = new Map();
  for (const [name, mesh] of face.meshes) weights.set(name, new Float32Array(mesh.targets.length));
  return {
    interrupt() {
      controller.interrupt();
    },
    sample(params) {
      const state = controller.update(params);
      if (state.gesture) skeleton.sample(state.gesture, palette);
      else samplePalette(model, state.pose, palette, true);
      if (state.flight?.aim) pointGuardian(clip, state.flight, palette);

      const v = params.voice;
      const current =
        v?.generation != null &&
        v.generation === v.activeGeneration &&
        v.audible &&
        (v.status === 'playing' || v.status === 'paused');
      const valid =
        current &&
        face.sample(
          v.voiceId,
          v.language,
          v.playedSeconds,
          state.pose.time,
          true,
          false,
          params.paused || v.status === 'paused',
          params.reduced,
          frame,
        );
      for (const [name, out] of weights) {
        if (valid) face.weights(name, frame, out);
        else out.fill(0);
      }
      return {...state, palette, weights};
    },
  };
}
