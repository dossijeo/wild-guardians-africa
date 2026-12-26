// Test-only differential against the web project with live terrain and navigation.
// This test is intentionally outside the host bundle.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {tmpdir} = require('node:os');

function reference(root) {
  const esbuild = require(path.join(root, 'node_modules/esbuild'));
  const opening = path.join(root, 'tools/experiments/spatial-campaign-opening.mjs');
  const folder = fs.mkdtempSync(path.join(tmpdir(), 'wild-camera-'));
  const outfile = path.join(folder, 'fixture.cjs');
  try {
    esbuild.buildSync({
      stdin: {
        resolveDir: __dirname,
        contents: `
                export * as T from 'three';
                export {createSpatialCampaignOpening} from 'game/tools/experiments/spatial-campaign-opening.mjs';
                export * as reference from 'game/src/simulation/guardian-origin-query.js';
                export {tutorialHandTarget} from 'game/src/tutorial/tutorial-hand-target.js';
                export * as candidate from './guardian-origin.mjs';
                export {bindCamera} from './camera.mjs';
            `
      },
      absWorkingDir: root,
      alias: {game: root},
      nodePaths: [path.join(root, 'node_modules')],
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      bundle: true,
      outfile,
      define: {
        'import.meta.url': JSON.stringify(pathToFileURL(opening).href),
        'import.meta.env': '{"DEV":false}'
      },
      loader: {'.wasm': 'empty'}
    });
    return require(outfile);
  } finally {
    if (fs.existsSync(outfile)) fs.unlinkSync(outfile);
    fs.rmdirSync(folder);
  }
}

async function test(web, build) {
  const root = fs.realpathSync(web);
  const {default: createPhysics} =
      await import(pathToFileURL(path.resolve(build, 'wild-campaign-physics.mjs')));
  const {T, reference: control, candidate, createSpatialCampaignOpening, tutorialHandTarget, bindCamera} =
      reference(root);
  const read = name => JSON.parse(fs.readFileSync(path.join(root, 'public/content', name), 'utf8'));
  const assets = read('biome-savanna.json').assets, cropHeights = read('crop-stage-heights.json').heights;
  const opening = await createSpatialCampaignOpening(
      {seed: 712, biome: 'sabana', culture: 'suajili', slotId: 'test-origin'});
  const release = bindCamera(await createPhysics());
  try {
    const {state, nav} = opening;
    const center = state.structures.find(s => s.kind === 'center');
    const target = tutorialHandTarget(state, nav, 'plant');
    assert.equal(target?.target, 'plant-site');
    const before = JSON.stringify(state);
    // Unequal scales, authored pivot offset, yaw and terrain height.
    function record(id, kind, b) {
      const matrix = new T.Matrix4().compose(
          new T.Vector3(b.x, nav.field.surface(b.x, b.z), b.z),
          new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), b.yaw ?? .24),
          new T.Vector3(1.3, 1, .85));
      return {id, kind, min: [-1.6, 0, -1.7], max: [1.2, 3, 1.4], matrix: matrix.toArray()};
    }
    const records =
        state.villages.flatMap(v => v.buildings.map((b, i) => record('v:' + v.id + ':' + i, 'village', b)));
    records.push(record('s:' + center.id + ':center', 'center', center));
    const publication = {epoch: 'opening', sequence: 1, revision: 1, complete: true, records};
    const metadata =
        {state, nav, sequence: 1, epoch: 'opening', publication, assets, cropHeights, targetId: center.id};
    const exclusions = [{minX: -.95, maxX: .69, minY: -1, maxY: -.65}];
    let count = 0, maxError = 0;
    function compare(expected, actual) {
      const distance = Math.hypot(expected.x - actual.x, expected.y - actual.y, expected.z - actual.z);
      assert(distance < .001, 'Different guardian position: ' + distance);
      maxError = Math.max(maxError, distance);
      ++count;
    }
    for (const aspect of [16 / 9, 390 / 844])
      for (const yaw of [.5, 2.1, 3.8, 5.6]) {
        const y = nav.field.surface(center.x, center.z);
        const view = new T.PerspectiveCamera(42, aspect, .1, 500);
        view.position.set(center.x + Math.sin(yaw) * 19, y + 13, center.z + Math.cos(yaw) * 19);
        view.lookAt(center.x, y, center.z);
        view.updateMatrixWorld(true);
        const camera = {
          position: view.position.toArray(),
          quaternion: view.quaternion.toArray(),
          projection: view.projectionMatrix.toArray(),
          near: view.near,
          far: view.far
        };
        const options = {...metadata, camera, exclusions};
        assert.throws(() => candidate.queryGuardianOrigin({...options, sequence: 2}), /stale/);
        const invalid = structuredClone(publication);
        invalid.records[0].matrix[1] = .25;
        assert.throws(() => candidate.queryGuardianOrigin({...options, publication: invalid}), /volume/);
        compare(control.queryGuardianOrigin(options), candidate.queryGuardianOrigin(options));
        compare(
            control.queryGuardianTutorialOrigin(options, target),
            candidate.queryGuardianTutorialOrigin(options, target));
      }
    assert.equal(JSON.stringify(state), before);
    console.log({cameraQueries: count, maxDistance: maxError, buildings: records.length});
  } finally {
    release();
    opening.dispose();
  }
}
test(...process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
