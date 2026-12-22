// Pure presentation controller. All times are seconds; no audio polling or rendering.
// bank is gestures.json {clips:{name:duration},records:[{id,language,duration,gestures}]}.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x) => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a + (b - a) * t;

export function createGuardianController(bank) {
  if (!bank || !bank.clips || !Array.isArray(bank.records))
    throw new TypeError('Invalid guardian gesture bank');
  for (const name of ['Idle', 'Float', 'Mantle_Breeze', 'Explain', 'Warning', 'Enthusiasm'])
    if (!Number.isFinite(bank.clips[name]) || bank.clips[name] <= 0)
      throw new RangeError(`Missing guardian clip ${name}`);
  let sequence = null,
    age = 0;
  return {
    // Reset on explicit interruption or new session. Voice identity is owned by host.
    interrupt() {
      sequence = null;
      age = 0;
    },
    // target null means hidden/cancelled; a changed sequence starts a new flight.
    // voice: {voiceId,language,generation,activeGeneration,status,playedSeconds,audible}.
    // camera: {x,y,z,yaw,pitch,distance}; portrait: {x,y,w,h}; heightAt(x,z).
    update({
      target = null,
      camera,
      portrait,
      width,
      height,
      heightAt,
      dt = 0,
      visualTime = 0,
      reduced = false,
      paused = false,
      voice = null,
    } = {}) {
      if (!Number.isFinite(visualTime) || visualTime < 0 || !Number.isFinite(dt) || dt < 0)
        throw new RangeError('Invalid guardian time');
      const t = reduced ? 0 : visualTime;
      const pose = {name: 'Tutorial_Idle', time: t, loop: true, recoveryExit: 0};
      let gesture = null;
      if (
        !reduced &&
        !paused &&
        voice?.audible &&
        voice.status === 'playing' &&
        voice.generation != null &&
        voice.generation === voice.activeGeneration &&
        typeof voice.voiceId === 'string' &&
        voice.voiceId &&
        Number.isFinite(voice.playedSeconds) &&
        voice.playedSeconds >= 0
      ) {
        const record = bank.records.find((r) => r.id === voice.voiceId && r.language === voice.language);
        if (record) {
          gesture = {
            clip: 'Idle',
            idleTime: t % bank.clips.Idle,
            floatTime: t % bank.clips.Float,
            mantleTime: t % bank.clips.Mantle_Breeze,
            idleWeight: 1,
            floatWeight: 1,
            mantleWeight: 1,
            gestureTime: 0,
            gestureWeight: 0,
            requiresUnbakedGesture: false,
          };
          for (const event of record.gestures) {
            if (voice.playedSeconds >= event.start && voice.playedSeconds < event.end) {
              const duration = bank.clips[event.clip];
              if (!Number.isFinite(duration) || duration <= 0 || !(event.end > event.start))
                throw new RangeError('Invalid guardian gesture');
              const weight = Math.min(
                1,
                (voice.playedSeconds - event.start) / 0.35,
                (event.end - voice.playedSeconds) / 0.45,
              );
              gesture.clip = event.clip;
              gesture.gestureWeight = weight;
              gesture.idleWeight = 1 - weight;
              gesture.gestureTime = Math.min(
                duration,
                ((voice.playedSeconds - event.start) / (event.end - event.start)) * duration,
              );
              gesture.requiresUnbakedGesture = true;
              break;
            }
          }
        }
      }
      if (!target) {
        sequence = null;
        age = 0;
        return {pose, gesture, flight: null};
      }
      if (
        target.sequence == null ||
        ![target.x, target.y, target.z].every(Number.isFinite) ||
        !camera ||
        ![camera.x, camera.y, camera.z, camera.yaw, camera.pitch, camera.distance].every(Number.isFinite) ||
        camera.distance <= 0 ||
        !portrait ||
        ![portrait.x, portrait.y, portrait.w, portrait.h, width, height].every(Number.isFinite) ||
        width <= 0 ||
        height <= 0 ||
        portrait.w < 0 ||
        portrait.h < 0 ||
        typeof heightAt !== 'function'
      )
        throw new TypeError('Invalid guardian flight');
      if (sequence !== target.sequence) {
        sequence = target.sequence;
        age = 0;
      }
      if (!paused) age += clamp(dt, 0, 0.06);
      const pitch = clamp(camera.pitch, 0.08, 1.48),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch),
        sy = Math.sin(camera.yaw),
        cy = Math.cos(camera.yaw),
        ex = camera.x + camera.distance * cp * sy,
        ey = camera.y + camera.distance * sp,
        ez = camera.z + camera.distance * cp * cy,
        angle = Math.atan2(ex - target.x, ez - target.z),
        endX = target.x - 2.55 * Math.cos(angle),
        endZ = target.z + 2.55 * Math.sin(angle),
        ground = heightAt(endX, endZ);
      if (!Number.isFinite(ground)) throw new RangeError('Invalid flight terrain');
      const endY = Math.max(target.y, ground) + 2.54,
        u = reduced ? 1 : smooth(age / 0.85),
        depth = Math.min(camera.distance * 0.42, 9),
        pixel = (2 * depth * Math.tan(0.34906585)) / Math.max(1, height),
        side = (portrait.x + 0.5 * portrait.w - 0.5 * width) * pixel,
        up = (0.5 * height - portrait.y - 0.5 * portrait.h) * pixel,
        startX = ex - depth * sy * cp + side * cy - up * sy * sp,
        startY = ey - depth * sp + up * cp,
        startZ = ez - depth * cy * cp - side * sy - up * cy * sp,
        x = mix(startX, endX, u),
        y = mix(startY, endY, u) + 1.65 * 4 * u * (1 - u),
        z = mix(startZ, endZ, u),
        yaw = Math.atan2(ex - x, ez - z),
        scale = ((portrait.h * pixel) / 1.12) * (1 - u) + 4.08 * u,
        weight = reduced ? 1 : smooth((age - 0.3) / 0.6),
        c = Math.cos(yaw),
        s = Math.sin(yaw),
        dx = target.x - x,
        dz = target.z - z;
      const aim =
        scale > 0
          ? {x: (dx * c - dz * s) / scale, y: (target.y - y) / scale, z: (dx * s + dz * c) / scale}
          : null;
      return {
        pose,
        gesture,
        flight: {
          x,
          y,
          z,
          yaw,
          scale,
          time: t,
          weight,
          phase: u,
          aim,
          target: {x: target.x, y: target.y, z: target.z},
        },
      };
    },
  };
}
