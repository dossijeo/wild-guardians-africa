import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync } from 'node:fs';
import { storedPreviewPath } from '../src/rendering/character-preview-package.js';
import { openCharacterPreviewStream } from '../src/rendering/character-preview-stream.js';

const hash = data => createHash('sha256').update(data).digest('hex');

for (const [family, prefix] of [['character-preview', ''], ['structure-preview', 'center-']])
test(`checked-out ${family} metadata matches both variants of every published package`, () => {
  const root = new URL(`../public/content/${family}/`, import.meta.url);
  const packages = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory() && entry.name.startsWith(prefix));
  assert.ok(packages.length > 0);
  for (const { name } of packages) {
    const dir = new URL(`${name}/`, root);
    const manifest = JSON.parse(readFileSync(new URL('package.json', dir), 'utf8'));
    for (const variant of ['webp', 'bc7']) {
      for (const metadata of ['mapping.json', 'materials.gltf']) {
        const path = `${variant}/${metadata}`;
        const file = manifest.variants[variant].files.find(file => file.path === path);
        assert.ok(file, `${name}/${path} missing from manifest`);
        const bytes = readFileSync(new URL(path, dir));
        assert.equal(bytes.length, file.bytes, `${name}/${path} byte length`);
        assert.equal(hash(bytes), file.sha256, `${name}/${path} SHA-256`);
      }
    }
  }
});
function fixture() {
  const source = 'a'.repeat(64), files = new Map(), callLog = [];
  const add = (path, body) => { const bytes = Buffer.from(body); files.set(path, bytes); return { path, bytes: bytes.length, sha256: hash(bytes) }; };
  const preview = add('preview.glb', 'geometry');
  const variant = name => {
    const uri = name === 'bc7' ? 'tex.ktx2' : 'tex.webp';
    const materials = JSON.stringify({ asset: { version: '2.0', extras: { wgVertexPreviewSourceSha256: source } }, images: [{ uri }] });
    const mapping = JSON.stringify({ id: 'buffalo', sourceSha256: source, primitives: [] });
    return { requires: name === 'bc7' ? ['texture-compression-bc'] : [], files: [add(`${name}/materials.gltf`, materials), add(`${name}/mapping.json`, mapping), add(`${name}/${uri}`, 'texture')] };
  };
  const manifest = { schemaVersion: 1, id: 'buffalo', sourceModel: `assets/web/${source}.glb`, preview, variants: { webp: variant('webp'), bc7: variant('bc7') } };
  files.set('package.json', Buffer.from(JSON.stringify(manifest)));
  async function fetchImpl(url, { signal }) {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    const path = new URL(url).pathname.replace(/^\/pkg\//, ''); callLog.push(path);
    return files.has(path) ? new Response(files.get(path)) : new Response('', { status: 404 });
  }
  return { files, manifest, callLog, fetchImpl };
}
const open = (x, options = {}) => openCharacterPreviewStream('https://example.test/pkg/package.json', { fetchImpl: x.fetchImpl, subtle: webcrypto.subtle, ...options });

test('loads geometry and metadata first; fetches only the selected textures on demand', async () => {
  const x = fixture(), stream = await open(x, { features: ['texture-compression-bc'] });
  assert.equal(stream.variant, 'bc7');
  assert.equal(Buffer.from(await stream.loadPreview()).toString(), 'geometry');
  const metadata = await stream.loadMetadata();
  assert.equal(x.callLog.some(path => /\.(webp|ktx2)$/.test(path)), false);
  const textures = await stream.loadTextures(metadata);
  assert.deepEqual([...textures.keys()], ['bc7/tex.ktx2']);
  assert.equal(Buffer.from(textures.get('bc7/tex.ktx2')).toString(), 'texture');
  stream.close(); await assert.rejects(stream.loadPreview(), { name: 'AbortError' });
});

test('rejects changed content before returning any textures', async () => {
  const x = fixture(), stream = await open(x), metadata = await stream.loadMetadata();
  x.files.set('webp/tex.webp', Buffer.from('corrupt'));
  await assert.rejects(stream.loadTextures(metadata), /hash mismatch/);
  await assert.rejects(stream.loadTextures({ texturePaths: ['webp/tex.webp'] }), /Invalid character texture request/);
  stream.close();
});

test('closing aborts in-flight fetch and prevents late publication', async () => {
  const x = fixture(), originalFetch = x.fetchImpl;
  x.fetchImpl = (url, options) => new URL(url).pathname.endsWith('preview.glb')
    ? new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }))
    : originalFetch(url, options);
  const stream = await open(x), pending = stream.loadPreview(); stream.close();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('rejects an image outside the declared package', async () => {
  const x = fixture(), name = 'webp/materials.gltf';
  const material = JSON.parse(x.files.get(name)); material.images[0].uri = '../escape.webp';
  const bytes = Buffer.from(JSON.stringify(material)); x.files.set(name, bytes);
  Object.assign(x.manifest.variants.webp.files.find(file => file.path === name), { bytes: bytes.length, sha256: hash(bytes) });
  x.files.set('package.json', Buffer.from(JSON.stringify(x.manifest)));
  const stream = await open(x); await assert.rejects(stream.loadMetadata(), /Invalid character texture URI/); stream.close();
});

test('a failed texture cancels its concurrent downloads without closing the stream', async () => {
  const x = fixture(), name = 'webp/materials.gltf';
  const material = JSON.parse(x.files.get(name)); material.images.push({ uri: 'pending.webp' });
  const bytes = Buffer.from(JSON.stringify(material)); x.files.set(name, bytes);
  Object.assign(x.manifest.variants.webp.files.find(file => file.path === name), { bytes: bytes.length, sha256: hash(bytes) });
  const pendingBytes = Buffer.from('pending'); x.files.set('webp/pending.webp', pendingBytes);
  x.manifest.variants.webp.files.push({ path: 'webp/pending.webp', bytes: pendingBytes.length, sha256: hash(pendingBytes) });
  x.files.set('package.json', Buffer.from(JSON.stringify(x.manifest)));
  const originalFetch = x.fetchImpl; let cancelled = false;
  x.fetchImpl = (url, options) => new URL(url).pathname.endsWith('pending.webp')
    ? new Promise((resolve, reject) => options.signal.addEventListener('abort', () => { cancelled = true; reject(new DOMException('aborted', 'AbortError')); }, { once: true }))
    : originalFetch(url, options);
  const stream = await open(x), metadata = await stream.loadMetadata();
  x.files.set('webp/tex.webp', Buffer.from('corrupt'));
  await assert.rejects(stream.loadTextures(metadata), /hash mismatch/);
  assert.equal(cancelled, true);
  assert.equal(Buffer.from(await stream.loadPreview()).toString(), 'geometry');
  stream.close();
});

function packedFixture() {
  const x = fixture();
  const replace = (file, bytes) => {
    x.files.set(file.path, bytes);
    Object.assign(file, { bytes: bytes.length, sha256: hash(bytes) });
  };
  const preview = x.manifest.preview;
  replace(preview, Buffer.alloc(300, 17));
  const encoded = gzipSync(x.files.get(preview.path));
  x.files.delete(preview.path);
  preview.stored = { path: 'preview.glb.gz', bytes: encoded.length, encoding: 'gzip' };
  x.files.set(preview.stored.path, encoded);

  for (const [name, variant] of Object.entries(x.manifest.variants)) {
    const [material,, texture] = variant.files;
    replace(texture, Buffer.alloc(100, 1));
    const other = { path: texture.path.replace('tex.', 'other.') };
    replace(other, Buffer.alloc(200, 2));
    variant.files.push(other);

    const gltf = JSON.parse(x.files.get(material.path));
    gltf.images.unshift({ uri: other.path.split('/').at(-1) });
    replace(material, Buffer.from(JSON.stringify(gltf)));

    const raw = Buffer.concat([x.files.get(texture.path), x.files.get(other.path)]);
    const encoding = name === 'bc7' ? 'gzip' : 'identity';
    const data = encoding === 'gzip' ? gzipSync(raw) : raw;
    variant.textureBank = { path: `${name}/textures.bin`, bytes: data.length, encoding };
    x.files.set(variant.textureBank.path, data);
    x.files.delete(texture.path);
    x.files.delete(other.path);
  }
  x.files.set('package.json', Buffer.from(JSON.stringify(x.manifest)));
  return x;
}

test('application gzip banks avoid HTTP gzip negotiation and still reject an inflated or redirected preview', async () => {
  const x = packedFixture(), { path, stored } = x.manifest.preview;
  const encoded = x.files.get(stored.path);
  x.files.delete(stored.path);
  stored.path = storedPreviewPath(path);
  assert.equal(stored.path, 'preview.glb.bin');
  x.files.set(stored.path, encoded);
  x.files.set('package.json', Buffer.from(JSON.stringify(x.manifest)));
  const stream = await open(x);
  try {
    assert.deepEqual(await stream.loadPreview(), Uint8Array.from(Buffer.alloc(300, 17)));
    x.files.set(stored.path, Buffer.alloc(300, 17));
    await assert.rejects(stream.loadPreview(), /exceeds limit/);
  } finally { stream.close(); }
  stored.path = 'other.glb.bin';
  x.files.set('package.json', Buffer.from(JSON.stringify(x.manifest)));
  await assert.rejects(open(x), /storage record/);
});

test('packed delivery preserves both texture formats and postpones the selected bank until hydration', async () => {
  for (const features of [[], ['texture-compression-bc']]) {
    const x = packedFixture(), stream = await open(x, { features });
    try {
      assert.deepEqual(await stream.loadPreview(), Uint8Array.from(Buffer.alloc(300, 17)));
      const metadata = await stream.loadMetadata();
      assert.equal(x.callLog.some(path => path.endsWith('textures.bin')), false);
      const textures = await stream.loadTextures(metadata);
      assert.deepEqual([...textures.keys()], metadata.texturePaths);
      const [first, second] = textures.values();
      assert.notEqual(first.buffer, second.buffer);
      assert.deepEqual(first, Uint8Array.from(Buffer.alloc(200, 2)));
      assert.deepEqual(second, Uint8Array.from(Buffer.alloc(100, 1)));
      assert.deepEqual(x.callLog.filter(path => path.endsWith('textures.bin')), [`${stream.variant}/textures.bin`]);
    } finally { stream.close(); }
  }
});

test('packed delivery rejects damaged decoded bytes and malformed records in an unused fallback', async () => {
  const x = packedFixture(), stream = await open(x), metadata = await stream.loadMetadata();
  x.files.get('webp/textures.bin')[4] ^= 1;
  await assert.rejects(stream.loadTextures(metadata), /hash mismatch/);
  stream.close();
  x.manifest.variants.webp.textureBank.path = '../undeclared.bin';
  x.files.set('package.json', Buffer.from(JSON.stringify(x.manifest)));
  await assert.rejects(open(x, { features: ['texture-compression-bc'] }), /storage record/);
});

test('closing cancels a packed texture download before any result can be published', async () => {
  const x = packedFixture(), fetchImpl = x.fetchImpl;
  let start;
  const started = new Promise(resolve => { start = resolve; });
  x.fetchImpl = (url, options) => {
    if (!url.endsWith('textures.bin')) return fetchImpl(url, options);
    start();
    return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
  };
  const stream = await open(x, { features: ['texture-compression-bc'] });
  const pending = stream.loadTextures(await stream.loadMetadata());
  await started;
  stream.close();
  await assert.rejects(pending, { name: 'AbortError' });
});
