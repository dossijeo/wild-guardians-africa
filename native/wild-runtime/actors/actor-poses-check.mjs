import assert from 'node:assert/strict';
import {createPoseResolver} from './actor-poses.mjs';

// config must describe the same original libraries, speeds and durations as
// the reference functions. The caller supplies real web oracles and data.
export function checkPoses(config, reference) {
  assert.equal(typeof reference?.workerPose, 'function');
  assert.equal(typeof reference?.animalPose, 'function');
  assert.ok(Number.isFinite(config.exitSeconds) && config.exitSeconds > 0);
  const resolver = createPoseResolver(config);
  const profiles = Object.keys(config.workers),
    species = Object.keys(config.animals);
  assert.ok(profiles.length && species.length, 'real profiles and species required');
  let checks = 0;
  function compare(actual, expected, label, animal) {
    for (const key of animal ? ['name', 'time', 'loop', 'key'] : ['name', 'time', 'loop']) {
      assert.deepStrictEqual(actual[key], expected[key], `${label}: ${key}`);
    }
    assert.ok(Number.isFinite(actual.time), `${label}: finite time`);
    checks++;
  }
  function worker(w, task, elapsed, label) {
    const before = JSON.stringify([w, task]);
    const actual = resolver.worker(w, task, elapsed);
    const expected = reference.workerPose(w, task, elapsed, config.workers[w.profile]);
    compare(actual, expected, label, false);
    const exit =
      !w.recovery && !w.fallRemaining
        ? Math.min(1, Math.max(0, (w.recoveryExitRemaining ?? 0) / config.exitSeconds))
        : 0;
    assert.equal(actual.recoveryExit, exit, `${label}: recovery exit`);
    assert.equal(JSON.stringify([w, task]), before, `${label}: mutated input`);
    assert.deepStrictEqual(resolver.worker(w, task, elapsed), actual, `${label}: repeat`);
  }
  for (const profile of profiles) {
    for (const nativeRouteAdmission of ['pending-farm-arrival-resources', 'native-farm-arrival-held']) {
      const queued = {profile, status: 'arriving', nativeRouteAdmission, walkPhase: 0.3};
      assert.equal(resolver.worker(queued, null, 2).name, 'Idle');
      assert.equal(resolver.worker({...queued, fallRemaining: 0.2}, null, 2).name, 'Fall');
      assert.equal(resolver.worker({...queued, nativeRouteAdmission: 'native-farm-arrival'}, null, 2).name, 'Walk_Skip');
    }
    const base = {profile, status: 'idle', actionRemaining: 0};
    const speed = config.speeds[profile] ?? 1;
    assert.ok(Number.isFinite(speed) && speed > 0);
    const fall = config.workers[profile].actions.Fall.duration;
    const recovery = config.recoveries[profile].duration;
    const cases = [
      [{status: 'idle'}, null],
      [{status: 'idle', idleState: {mode: 'rest', elapsed: 0.7}}, null],
      [{status: 'waiting', idleState: {mode: 'watch', elapsed: 0.9}}, null],
      [{status: 'idle', idleState: {mode: 'walk', elapsed: 2}, walkPhase: 0.4}, null],
      [{status: 'idle', idleState: {mode: 'other', elapsed: 0.2}}, null],
      [{status: 'walking', walkPhase: 0.6}, null],
      [{status: 'arriving', running: true, runPhase: 0.8}, null],
      [{status: 'returning'}, null],
      [{status: 'carrying', carryPhase: 0.3}, null],
      [{status: 'fleeing', running: false}, null],
      [{status: 'fleeing'}, null],
      [{status: 'walking', incapacitated: true}, null],
      [{status: 'home', incapacitated: true}, null],
      [{status: 'walking', fallRemaining: fall * 0.6}, null],
      [{status: 'fleeing', fallRemaining: fall * 0.6, recovery: {elapsed: recovery * 0.4}}, null],
      [{status: 'walking', gateWaiting: true}, null],
      [{status: 'carrying', gateWaiting: true, carryPhase: 0.5}, null],
      [{status: 'fleeing', gateWaiting: true, incapacitated: true}, null],
      [{status: 'walking', recoveryExitRemaining: config.exitSeconds / 2}, null],
      [{status: 'walking', recoveryExitRemaining: config.exitSeconds * 2}, null],
      [{status: 'walking', fallRemaining: fall / 2, recoveryExitRemaining: config.exitSeconds}, null],
    ];
    for (const progress of [0, 3.799, 3.8, 7.2, 8])
      cases.push([{status: 'acting', actionRemaining: (7.2 - progress) / speed}, {kind: 'initial'}]);
    for (const kind of ['water', 'harvest', 'repair', 'crate', 'unknown'])
      cases.push([{status: 'acting', actionRemaining: 0.4}, {kind}]);
    for (let i = 0; i < cases.length; i++)
      for (const elapsed of [0, 0.6, 12.75]) {
        const [state, task] = cases[i];
        worker({...base, ...state}, task, elapsed, `${profile} case ${i} at ${elapsed}`);
      }
  }
  for (const kind of species) {
    const clips = config.animals[kind].clips;
    const states = [
      {status: 'waiting'},
      {status: 'waiting', path: [1], motionPhase: 0.6},
      {status: 'entering'},
      {status: 'retreating', motionPhase: 0.2},
      {status: 'walking'},
      {status: 'other', motionPhase: 1.2},
    ];
    for (const name of Object.keys(clips).filter((x) => x !== 'Walking' && x !== 'Running')) {
      const duration = clips[name].duration;
      states.push({
        status: 'attacking',
        animation: name,
        attackId: `${kind}/${name}/1`,
        attackRemaining: duration,
      });
      states.push({
        status: 'attacking',
        animation: name,
        attackId: `${kind}/${name}/2`,
        attackRemaining: duration / 2,
      });
      states.push({status: 'attacking', animation: name, attackId: `${kind}/${name}/2`, attackRemaining: 0});
    }
    for (let i = 0; i < states.length; i++)
      for (const elapsed of [0, 0.6, 12.75]) {
        const a = {species: kind, ...states[i]},
          before = JSON.stringify(a);
        const actual = resolver.animal(a, elapsed),
          expected = reference.animalPose(a, elapsed);
        compare(actual, expected, `${kind} case ${i} at ${elapsed}`, true);
        assert.equal(actual.recoveryExit, 0);
        assert.equal(JSON.stringify(a), before, `${kind}: mutated input`);
        assert.deepStrictEqual(resolver.animal(a, elapsed), actual, `${kind}: repeat`);
      }
  }
  return {checks, profiles: profiles.length, species: species.length};
}
