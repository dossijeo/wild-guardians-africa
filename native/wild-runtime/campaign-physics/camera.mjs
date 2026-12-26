// The authority is synchronous. The projection buffer belongs to its Wasm
// instance, never to a renderer, frame, global pool or graphics device.
let module = null, active = null;
export function bindCamera(m) {
  if (module || !m?._wg_camera_data) throw Error('Camera service unavailable');
  module = m;
  return () => {
    if (m !== module) return;
    active?.close();
    module = null;
  };
}

export function openCamera(camera, exclusions = []) {
  if (!module || active) throw Error('Camera query unavailable');
  const m = module;
  const address = m._wg_camera_data();
  const words = new Float64Array(m.HEAPU8.buffer, address, 25 + 64 * 4);
  words.set(camera.position);
  words.set(camera.quaternion, 3);
  words.set(camera.projection, 7);
  words[23] = camera.near;
  words[24] = camera.far;
  let offset = 25;
  for (const zone of exclusions) {
    words[offset++] = zone.minX;
    words[offset++] = zone.maxX;
    words[offset++] = zone.minY;
    words[offset++] = zone.maxY;
  }
  if (!m._wg_camera_open(exclusions.length)) throw Error('Invalid guardian camera');
  const xy = words.subarray(0, 2);
  const view = {
    position: {x: words[0], y: words[1], z: words[2]},
    rightX: m._wg_camera_right_x(),
    rightZ: m._wg_camera_right_z(),
    project(x, y, z) {
      if (active !== view) throw Error('Closed camera');
      m._wg_camera_project(x, y, z);
      return xy;
    },
    framePenalty(x, y, z, scale) {
      if (active !== view) throw Error('Closed camera');
      return m._wg_camera_penalty(x, y, z, scale);
    },
    volume(item) {
      if (active !== view) throw Error('Closed camera');
      for (const list of [item.min, item.max, item.matrix])
        if (!list.every(Number.isFinite)) throw Error('Invalid guardian building volume');
      words.set(item.min);
      words.set(item.max, 3);
      words.set(item.matrix, 6);
      if (!m._wg_camera_volume()) throw Error('Invalid guardian building volume');
      return {
        id: item.id,
        min: [words[0], words[1], words[2]],
        max: [words[3], words[4], words[5]],
        yaw: words[6]
      };
    },
    close() {
      if (active === view) active = null;
    }
  };
  active = view;
  return view;
}
export function cameraVolume(view, item) {
  return view.volume(item);
}
