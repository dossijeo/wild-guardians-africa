// Build-time alias of the platform imported by driver.mjs. One live owner.
let current = null;
export function bindLocalPhysics(factory) {
  if (current || typeof factory !== 'function') throw Error('Local physics already bound or invalid');
  const owner = {factory};
  current = owner;
  return () => {
    if (current === owner) current = null;
  };
}
export async function platform() {
  const owner = current;
  if (!owner) throw Error('Local physics unavailable');
  const value = await owner.factory();
  if (current !== owner) throw Error('Local physics closed during initialization');
  if (!value || value.frames !== true || value.trace !== false ||
      (!value.solver && !(value.module && typeof value.read === 'function')))
    throw Error('Invalid local physics environment');
  if (value.solver && [
        'create', 'release', 'group', 'retains', 'start', 'strike', 'reset', 'tile', 'clearBoxes', 'box',
        'bindCamera', 'bindPoses', 'captureExit'
      ].some(name => typeof value.solver[name] !== 'function'))
    throw Error('Invalid local solver contract');
  return value;
}
