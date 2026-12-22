export function sampleImpactResponse(animal, elapsed, profiles, out) {
  const hit = animal?.magicImpact;
  if (!hit) return null;
  const at = hit.impactAt ?? hit.at;
  if (!Number.isFinite(elapsed) || !Number.isFinite(at)) throw TypeError('Invalid impact time');
  const age = elapsed - at;
  if (age < 0 || age > 1.1) return null;
  const profile = profiles?.[animal.species],
    p = hit.point,
    d = hit.direction;
  if (
    !profile ||
    !Number.isFinite(profile.mass) ||
    profile.mass <= 0 ||
    !Number.isFinite(profile.reaction) ||
    !p ||
    !d ||
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.y) ||
    !Number.isFinite(p.z) ||
    !Number.isFinite(d.x) ||
    !Number.isFinite(d.y) ||
    !Number.isFinite(d.z) ||
    !Number.isFinite(animal.x) ||
    !Number.isFinite(animal.z) ||
    !Number.isFinite(animal.heading ?? 0) ||
    !Number.isFinite(animal.radius ?? 0.7) ||
    !Number.isFinite(hit.ground ?? p.y) ||
    !Number.isFinite(hit.intensity ?? 1) ||
    !out ||
    typeof out !== 'object'
  )
    throw TypeError('Invalid impact response');
  const frequency = 14 / Math.sqrt(profile.mass),
    damping = 6 / Math.sqrt(profile.mass),
    pulse = Math.sin(age * frequency) * Math.exp(-age * damping);
  const heading = animal.heading ?? 0,
    c = Math.cos(heading),
    s = Math.sin(heading),
    dx = d.x * c - d.z * s,
    dz = d.x * s + d.z * c;
  const lever = Math.max(-1, Math.min(1, (p.x - animal.x) * c - (p.z - animal.z) * s));
  const height = Math.max(
      0.5,
      Math.min(1.4, (p.y - (hit.ground ?? p.y) + 0.5) / Math.max(0.5, animal.radius ?? 0.7)),
    ),
    power = Math.max(0, Math.min(2, hit.intensity ?? 1));
  const longitudinal = ((p.x - animal.x) * s + (p.z - animal.z) * c) / Math.max(0.5, animal.radius ?? 0.7),
    v = Math.min(1, Math.max(0, age / 0.16));
  out.pitch =
    (-dz - Math.min(0, d.y) * 0.45 + Math.max(-1, Math.min(1, longitudinal)) * d.y * 0.2) *
    profile.reaction *
    pulse *
    power *
    height;
  out.roll = (dx + lever * 0.25) * profile.reaction * pulse * power * height;
  out.yaw = (lever * 0.08 * pulse * power) / profile.mass;
  out.blend = v * v * (3 - 2 * v);
  return out;
}
