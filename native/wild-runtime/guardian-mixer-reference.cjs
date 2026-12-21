'use strict';
const fs = require('node:fs'), path = require('node:path'), {createRequire} = require('node:module'),
      {pathToFileURL} = require('node:url');
(async () => {
  const root = process.cwd(), req = createRequire(path.join(root, 'package.json')),
        T = await import(pathToFileURL(req.resolve('three')).href),
        {actorAsset} = await import(pathToFileURL(path.join(root, 'tests/helpers/actor-geometry.js')).href),
        gltf = await actorAsset(path.join(root, 'public/content/guardian/guardian.glb'));
  const mixer = new T.AnimationMixer(gltf.scene),
        actions = new Map(gltf.animations.map(clip => [clip.name, mixer.clipAction(clip).play()]));
  let mesh;
  gltf.scene.traverse(n => {
    if (n.isSkinnedMesh && !mesh) mesh = n
  });
  const cases = [];
  // Exercise the gesture plateaus and both sides of their blend windows.
  for (const [lang, voiceTime] of [
    ['ES', 2.9], ['EN', 2.4], ['ES', 5.1], ['EN', 6.25], ['ES', 10.3], ['EN', 9.0]
  ]) {
    const data = JSON.parse(
              fs.readFileSync(path.join(root, 'public/content/guardian/lipsync', lang + '_01.json'))),
          event = data.gestures.find(g => voiceTime >= g.start && voiceTime < g.end), visualTime = 3.1,
          weight = Math.min(1, (voiceTime - event.start) / .35, (event.end - voiceTime) / .45),
          gestureTime = Math.min(
              actions.get(event.clip).getClip().duration,
              (voiceTime - event.start) / (event.end - event.start) *
                  actions.get(event.clip).getClip().duration);
    for (const [name, a] of actions) {
      a.enabled = name === 'Float' || name === 'Mantle_Breeze' || name === 'Idle' || name === event.clip;
      a.weight = (name === 'Float' || name === 'Mantle_Breeze') ? 1 : name === 'Idle' ? 1 - weight : weight;
      a.time = (name === 'Float' || name.startsWith('Mantle_') || name === 'Idle') ?
          visualTime % a.getClip().duration :
          name === event.clip ? gestureTime :
                                0;
    }
    mixer.update(0);
    gltf.scene.updateMatrixWorld(true);
    mesh.skeleton.update();
    cases.push({
      voice: lang + '_01',
      visualTime,
      gesture: event.clip,
      gestureTime,
      weight,
      matrix: Array.from(mesh.skeleton.boneMatrices)
    });
  }
  fs.writeFileSync(process.argv[2], JSON.stringify(cases));
})().catch(e => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
