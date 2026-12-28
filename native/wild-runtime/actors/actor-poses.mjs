// CPU-only projection of workerPose / animalPose. Inputs are supplied by caller.
export function createPoseResolver({workers, animals, recoveries, speeds, exitSeconds}) {
  return {
    worker(worker, task, elapsed) {
      const library = workers[worker.profile],
        speed = speeds[worker.profile] ?? 1;
      let name = 'Idle',
        time = elapsed;
      if (['idle', 'waiting'].includes(worker.status) && worker.idleState) {
        name = {rest: 'Idle', watch: 'Alert', walk: 'Walk_Skip'}[worker.idleState.mode] ?? 'Idle';
        time = worker.idleState.mode === 'walk' ? (worker.walkPhase ?? 0) : worker.idleState.elapsed;
      }
      if (worker.recovery) {
        name = 'Worker_GetUp';
        time = worker.recovery.elapsed;
      } else if (worker.fallRemaining > 0) {
        name = 'Fall';
        time = Math.max(0, library.actions.Fall.duration - worker.fallRemaining);
      } else if (worker.status === 'fleeing' || (worker.incapacitated && worker.status !== 'home')) {
        name = worker.running === false ? 'Idle' : 'Run';
        time = name === 'Run' ? (worker.runPhase ?? elapsed * (worker.incapacitated ? 0.35 : 1)) : elapsed;
      } else if (worker.status === 'carrying') {
        name = 'Carry_Crate';
        time = worker.carryPhase ?? elapsed;
      } else if (['walking', 'arriving', 'returning'].includes(worker.status)) {
        name = worker.running ? 'Run' : 'Walk_Skip';
        time = worker.running ? (worker.runPhase ?? elapsed) : (worker.walkPhase ?? elapsed);
      } else if (worker.status === 'acting' && task) {
        if (task.kind === 'initial') {
          const progress = Math.max(0, 7.2 - worker.actionRemaining * speed);
          name = progress < 3.8 ? 'Plant' : 'Water';
          time = progress < 3.8 ? progress : progress - 3.8;
        } else {
          name = {water: 'Water', harvest: 'Harvest', repair: 'Dig', crate: 'Harvest'}[task.kind] ?? 'Idle';
          const logicalDuration =
            {water: 3.4, harvest: 3.6, repair: 3.8, crate: 1}[task.kind] ?? library.actions[name].duration;
          time =
            (Math.max(0, logicalDuration - worker.actionRemaining * speed) * library.actions[name].duration) /
            logicalDuration;
        }
      }
      // A body can be outside while its first path is still reserved by a
      // colleague. A held path has no advancing walk phase either.
      const waitingForPath = worker.status === 'arriving' &&
        (worker.nativeRouteAdmission === 'pending-farm-arrival-resources' ||
         worker.nativeRouteAdmission === 'native-farm-arrival-held');
      if ((worker.gateWaiting || waitingForPath) && !worker.incapacitated && !worker.fallRemaining && !worker.recovery) {
        name = worker.status === 'carrying' ? 'Carry_Crate' : 'Idle';
        time = worker.status === 'carrying' ? (worker.carryPhase ?? 0) : elapsed;
      }
      const spec =
        name === 'Worker_GetUp'
          ? {duration: recoveries[worker.profile].duration, loop: false}
          : library.actions[name];
      const recoveryExit =
        !worker.recovery && !worker.fallRemaining
          ? Math.min(1, Math.max(0, (worker.recoveryExitRemaining ?? 0) / exitSeconds))
          : 0;
      // Preserve the last phase while a field task is active. Negative
      // remainders are out-of-task seeks and retain the bank's loop.
      const field = (name === 'Plant' || name === 'Water' || name === 'Harvest') &&
        worker.actionRemaining >= 0;
      return {
        name,
        time: spec.loop && !field ? time % spec.duration : Math.min(time, spec.duration),
        loop: spec.loop,
        recoveryExit,
      };
    },
    animal(animal, elapsed, out = {}) {
      const attacking = animal.status === 'attacking';
      const name = attacking
        ? animal.animation
        : ['entering', 'retreating'].includes(animal.status)
          ? 'Running'
          : 'Walking';
      const spec = animals[animal.species].clips[name];
      const time = attacking
        ? Math.max(0, (animal.attackDuration ?? spec.duration) - animal.attackRemaining)
        : animal.status === 'waiting' && !animal.path
          ? 0
          : (animal.motionPhase ?? elapsed);
      out.name = name;
      out.time = attacking ? Math.min(time, spec.duration) : time % spec.duration;
      out.loop = !attacking;
      out.key = attacking ? animal.attackId : name;
      out.recoveryExit = 0;
      return out;
    },
  };
}
