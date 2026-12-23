import {createPhysicsPlayer} from './physics-player.mjs';
import {createRagdollCapture} from './physics-ragdoll-capture.mjs';
import {prepareAnimalBase} from './physics-base-source.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {createColliderFit} from './physics-collider-fit.mjs';

// The solver itself computes all physics parameters; the injected double only records calls.
export function launchSamples(asset, ref) {
  if (
    !Array.isArray(asset?.clips) ||
    !Array.isArray(ref?.RAGDOLL_LINKS) ||
    typeof ref?.BeastRagdollSolver !== 'function'
  )
    throw TypeError('Invalid launch reference');
  const clips = asset.clips.filter((c) => c.name === 'Walking');
  if (clips.length !== 1) throw Error('Missing Walking');
  const player = createPhysicsPlayer(asset),
    rest = player.sample(null, 0).map((m) => m.slice()),
    root = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 2, -4, 1]);
  const capture = createRagdollCapture(asset, ref.RAGDOLL_LINKS, rest),
    pose = capture.capture(player.sample(clips[0], 0.1, root)).pose;
  return recordLaunch(pose, ref, null, false);
}
function recordLaunch(pose, ref, fits, fitted) {
  const bodies = [],
    colliders = [],
    hinges = [];
  const xyz = (v) => [v.x, v.y, v.z],
    xyzw = (q) => [q.x, q.y, q.z, q.w];
  function bodyDescriptor() {
    return {
      setTranslation(x, y, z) {
        this.center = [x, y, z];
        return this;
      },
      setRotation(q) {
        this.rotation = xyzw(q);
        return this;
      },
      setLinearDamping(v) {
        this.linearDamping = v;
        return this;
      },
      setAngularDamping(v) {
        this.angularDamping = v;
        return this;
      },
      setCcdEnabled() {
        return this;
      },
    };
  }
  function colliderDescriptor(halfHeight, radius) {
    return {
      halfHeight,
      radius,
      setTranslation() {
        return this;
      },
      setContactSkin() {
        return this;
      },
      setMass(v) {
        this.mass = v;
        return this;
      },
      setFriction() {
        return this;
      },
      setRestitution() {
        return this;
      },
      setCollisionGroups() {
        return this;
      },
    };
  }
  class World {
    constructor() {
      this.bodies = bodies;
    }
    createRigidBody(d) {
      const body = {
        index: bodies.length,
        descriptor: d,
        velocity: null,
        torque: null,
        translation() {
          return {x: d.center[0], y: d.center[1], z: d.center[2]};
        },
        rotation() {
          return {x: d.rotation[0], y: d.rotation[1], z: d.rotation[2], w: d.rotation[3]};
        },
        setLinvel(v) {
          this.velocity = xyz(v);
        },
        applyTorqueImpulse(v) {
          this.torque = xyz(v);
        },
      };
      bodies.push(body);
      return body;
    }
    createCollider(c, b) {
      colliders[b.index] = c;
      return c;
    }
    createImpulseJoint(data, parent, child) {
      const item = {
        parent: parent.index,
        child: child.index,
        setLocalFrame1(a, q) {
          this.a1 = xyz(a);
          this.f1 = xyzw(q);
        },
        setLocalFrame2(a, q) {
          this.a2 = xyz(a);
          this.f2 = xyzw(q);
        },
        setLimits(low, high) {
          this.low = low;
          this.high = high;
        },
        setContactsEnabled() {},
        configureMotorVelocity() {},
      };
      hinges.push(item);
      return item;
    }
    free() {}
  }
  const R = {
    World,
    RigidBodyDesc: {dynamic: bodyDescriptor},
    ColliderDesc: {
      capsule: colliderDescriptor,
      convexHull(vertices) {
        if (!fitted) return null;
        const descriptor = colliderDescriptor(undefined, undefined);
        descriptor.hull = Array.from(vertices);
        return descriptor;
      },
    },
    JointData: {
      revoluteWithAxes() {
        return {};
      },
    },
  };
  const solver = new ref.BeastRagdollSolver(R, {capacity: 1});
  try {
    const actor = solver.add('launch', {
      pose,
      colliders: fits,
      direction: {x: 0.6, y: 0.2, z: -0.8},
      velocity: {x: -1.4, y: 0.5, z: 0.4},
      intensity: 1.3,
      mass: 2.25,
      scale: 1.15,
      heading: 0.7,
    });
    if (!actor || bodies.length !== 14 || colliders.length !== 14 || hinges.length !== 13)
      throw Error('Incomplete launch capture');
    if (
      bodies.some(
        (b, i) =>
          !b.velocity || b.velocity.some((v, k) => v !== bodies[0].velocity[k]) || (i > 0 && b.torque),
      )
    )
      throw Error('Unexpected impulse distribution');
    const parts = bodies.map((b, i) => ({
      center: b.descriptor.center.slice(),
      orientation: b.descriptor.rotation.slice(),
      radius: fitted ? actor.parts[i].radius : colliders[i].radius,
      halfHeight: fitted && colliders[i].hull ? null : colliders[i].halfHeight,
      ...(fitted ? {hull: colliders[i].hull ?? null} : {}),
      mass: colliders[i].mass,
      angularDamping: b.descriptor.angularDamping,
    }));
    return {
      parts,
      hinges: hinges.map((h) => ({
        parent: h.parent,
        a1: h.a1.slice(),
        a2: h.a2.slice(),
        f1: h.f1.slice(),
        f2: h.f2.slice(),
        low: h.low,
        high: h.high,
      })),
      velocity: bodies[0].velocity.slice(),
      torque: bodies[0].torque.slice(),
    };
  } finally {
    solver.dispose();
  }
}

// Moving fit reuses support indices selected in standing rest pose.
export function fittedLaunchSamples(asset, species, config, ref) {
  if (
    !asset ||
    !config?.animals?.[species] ||
    !ref?.ACTOR_CONTACT_MASKS ||
    !Array.isArray(ref.RAGDOLL_LINKS) ||
    typeof ref.BeastRagdollSolver !== 'function'
  )
    throw TypeError('Invalid fitted launch input');
  const prepared = prepareAnimalBase(asset, species, config.animals, ref.ACTOR_CONTACT_MASKS);
  const player = createPhysicsPlayer(asset),
    palette = createPhysicsPalette(asset);
  const rest = player.sample(null, 0).map((m) => m.slice());
  const fitter = createColliderFit(prepared, ref.RAGDOLL_LINKS, rest);
  fitter.fit(rest, palette.update(rest));
  const clips = asset.clips.filter((c) => c.name === 'Running');
  if (clips.length !== 1) throw Error('Missing unique Running clip');
  const root = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 2, -4, 1]);
  const world = player.sample(clips[0], 0.23, root);
  const fits = fitter.fit(world, palette.update(world), {refit: false});
  const pose = createRagdollCapture(asset, ref.RAGDOLL_LINKS, rest).capture(world).pose;
  return recordLaunch(pose, ref, fits, true);
}
