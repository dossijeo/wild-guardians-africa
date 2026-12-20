// Choose one payload before fetching images. Older packages may only have BC7.
export const isNativeTexture = name => name === 'bc7' || name === 'astc';
export function nativeTextureFeatures(renderer) {
  if (renderer.hasFeature('texture-compression-bc')) return ['texture-compression-bc'];
  return renderer.hasFeature('texture-compression-astc') ? ['texture-compression-astc', 'decode-bc7'] : ['decode-bc7'];
}
const SHA256 = /^[a-f0-9]{64}$/;
export const CHARACTER_FILE_LIMIT = 256 * 1024 * 1024;
function safePath(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9._/-]+$/.test(value) && !value.startsWith('/') && value.split('/').every(part => part && part !== '.' && part !== '..');
}
function validateFile(file, prefix = '') {
  if (!file || !safePath(file.path) || (prefix && !file.path.startsWith(`${prefix}/`)) || !validSize(file.bytes) || !SHA256.test(file.sha256 ?? '')) throw Error('Invalid character package file');
}
const validSize = bytes => Number.isSafeInteger(bytes) && bytes > 0 && bytes <= CHARACTER_FILE_LIMIT;
function validateStored(stored, path) {
  if (!stored || stored.path !== path || !validSize(stored.bytes) || !['gzip', 'identity'].includes(stored.encoding)) {
    throw Error('Invalid character storage record');
  }
}

// The Worker owns decompression. A .gz suffix makes some HTTP servers
// advertise Content-Encoding: gzip and browsers inflate the body first.
export const storedPreviewPath = path => path + '.bin';

export function selectCharacterPreviewVariant(manifest, features) {
  if (manifest?.schemaVersion !== 1 || !/^[A-Za-z][A-Za-z0-9]*$/.test(manifest.id ?? '') || !safePath(manifest.sourceModel)) throw Error('Invalid character package manifest');
  validateFile(manifest.preview);
  if (!manifest.preview.path.endsWith('.glb')) throw Error('Invalid character preview');
  if (Object.hasOwn(manifest.preview, 'stored')) {
    const {stored, path} = manifest.preview;
    const legacy = path + '.gz';
    validateStored(stored, stored?.path === legacy ? legacy : storedPreviewPath(path));
    if (manifest.preview.stored.encoding !== 'gzip' || manifest.preview.stored.bytes >= manifest.preview.bytes) throw Error('Invalid stored character preview');
  }
  const available = new Set(features ?? []), variants = manifest.variants;
  if (!variants || typeof variants !== 'object') throw Error('Missing character package variants');
  function compatible(name) {
    const variant = variants[name]; if (!variant) return false;
    if (!Array.isArray(variant.requires) || !Array.isArray(variant.files) || !variant.files.length) throw Error(`Invalid ${name} variant`);
    const paths = new Set();
    for (const file of variant.files) { validateFile(file, name); if (paths.has(file.path)) throw Error(`Duplicate ${name} file`); paths.add(file.path); }
    if (!paths.has(`${name}/materials.gltf`) || !paths.has(`${name}/mapping.json`)) throw Error(`Incomplete ${name} variant`);
    const textures = variant.files.filter(file => file.path.endsWith(isNativeTexture(name) ? '.ktx2' : '.webp'));
    if (!textures.length) throw Error(`Missing ${name} textures`);
    if (Object.hasOwn(variant, 'textureBank')) {
      validateStored(variant.textureBank, `${name}/textures.bin`);
      const total = textures.reduce((sum, file) => sum + file.bytes, 0);
      if (textures.length > 16 || paths.has(variant.textureBank.path) || !validSize(total) ||
          (variant.textureBank.encoding === 'identity' ? variant.textureBank.bytes !== total : variant.textureBank.bytes >= total)) {
        throw Error(`Invalid ${name} texture bank`);
      }
    }
    if (!variant.requires.every(feature => typeof feature === 'string' && feature.length > 0)) throw Error(`Invalid ${name} requirements`);
    if (name === 'bc7' && !variant.requires.includes('texture-compression-bc')) throw Error('BC7 capability requirement missing');
    if (name === 'astc' && !variant.requires.includes('texture-compression-astc')) throw Error('ASTC capability requirement missing');
    return variant.requires.every(feature => available.has(feature) ||
      (name === 'bc7' && feature === 'texture-compression-bc' && (available.has('decode-bc7') || !variants.webp)));
  }
  const webp = compatible('webp'), bc7 = compatible('bc7'), astc = compatible('astc');
  // A native ASTC bank takes priority over software BC7 expansion.
  const nativeBc = bc7 && available.has('texture-compression-bc');
  const name = nativeBc ? 'bc7' : astc ? 'astc' : bc7 ? 'bc7' : webp ? 'webp' : null;
  if (name) return { ...variants[name], name, preview: manifest.preview };
  throw Error('No compatible character package variant');
}
