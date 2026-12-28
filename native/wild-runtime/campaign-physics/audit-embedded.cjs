'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {resources: names} = require('./web-resources.cjs');
const mandatory = [
  'wild-campaign-app.exe', 'mini_racer.dll', 'engine/icudtl.dat', 'engine/wild-rules.js',
  'engine/wild-embedded.js', 'engine/wild-campaign-physics.js', 'engine/wild-campaign-physics.wasm',
  'engine/spatial-savanna.wasm', 'engine/spatial-simd.wasm', 'engine/content/destruction.json',
  'engine/content/worker-center-templates.json', 'licenses/mini-racer.txt',
  ...names.map(n => 'motion-packs/' + n)
];
function peImports(buffer) {
  const b = buffer, need = (o, n) => {
    if (!Number.isSafeInteger(o) || o < 0 || o + n > b.length) throw Error('truncated PE');
  };
  const u16 = o => {
    need(o, 2);
    return b.readUInt16LE(o);
  }, u32 = o => {
    need(o, 4);
    return b.readUInt32LE(o);
  };
  if (u16(0) !== 0x5a4d) throw Error('not PE');
  const pe = u32(0x3c);
  if (u32(pe) !== 0x4550) throw Error('bad PE signature');
  const machine = u16(pe + 4), sections = u16(pe + 6), optional = u16(pe + 20), opt = pe + 24,
        magic = u16(opt);
  if (machine !== 0x8664 || magic !== 0x20b || sections > 96 || optional < 112)
    throw Error('unsupported PE architecture');
  need(opt, optional);
  const count = u32(opt + 108);
  if (count > Math.floor((optional - 112) / 8)) throw Error('truncated PE data directories');
  const table = opt + optional;
  need(table, sections * 40);
  const rva = (address, n = 1) => {
    for (let i = 0; i < sections; i++) {
      const o = table + i * 40, va = u32(o + 12), size = u32(o + 16), raw = u32(o + 20);
      if (address >= va && address - va < size && n <= size - (address - va)) {
        need(raw + address - va, n);
        return raw + address - va;
      }
    }
    throw Error('unmapped PE RVA');
  };
  const namesAt = addr => {
    let s = '';
    for (let i = 0; i < 260; i++) {
      const c = b[rva(addr + i)];
      if (!c) {
        if (!/^[a-z0-9_.-]+\.dll$/i.test(s)) throw Error('invalid PE import');
        return s;
      }
      s += String.fromCharCode(c);
    }
    throw Error('unterminated PE import');
  };
  function directory(index, entrySize, nameOffset) {
    if (count <= index) return [];
    const address = u32(opt + 112 + index * 8), size = u32(opt + 116 + index * 8);
    if (!address && !size) return [];
    if (!address || size < entrySize) throw Error('bad PE import directory');
    const out = [];
    for (let i = 0; i + entrySize <= size; i += entrySize) {
      const o = rva(address + i, entrySize);
      let zero = true;
      for (let j = 0; j < entrySize; j++)
        if (b[o + j]) {
          zero = false;
          break;
        }
      if (zero) return out;
      if (index === 13 && !(u32(o) & 1)) throw Error('unsupported delay import VA');
      out.push(namesAt(u32(o + nameOffset)));
    }
    throw Error('unterminated PE imports');
  }
  return {imports: directory(1, 20, 12), delayImports: directory(13, 32, 4)};
}
function regular(root, rel) {
  let p = root;
  for (const part of rel.split('/')) {
    if (!part || part === '.' || part === '..') throw Error('invalid path');
    p = path.join(p, part);
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) throw Error('link: ' + rel);
  }
  const st = fs.statSync(p);
  if (!st.isFile() || !st.size) throw Error('missing or empty: ' + rel);
  return p;
}
function sha(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}
// The comparison executable starts Node as a child. Its import table can be
// free of Node dependencies too, so require evidence of the embedded host.
function checkHostImports(found) {
  const names = [...found.imports, ...found.delayImports];
  if (names.some(name => nodeRuntime.test(name))) throw Error('unexpected Node dependency in host');
  if (!names.some(name => name.toLowerCase() === 'mini_racer.dll'))
    throw Error('missing MiniRacer import in campaign executable');
}
const nodeRuntime = /^(?:node(?:\.exe)?|(?:lib)?node\.dll)$/i;
// Match preflight's executable policy over the entire final tree. Only the
// embedded scripts and the three runtime binaries belong in this package.
const allowedCode = new Set([
  'wild-campaign-app.exe', 'SDL3.dll', 'mini_racer.dll',
  'engine/wild-rules.js', 'engine/wild-embedded.js', 'engine/wild-campaign-physics.js'
]);
function audit(
    appDir, pkgDir, systemDir = process.env.SystemRoot && path.join(process.env.SystemRoot, 'System32')) {
  const root = fs.realpathSync(appDir), pkg = fs.realpathSync(pkgDir), errors = [], warnings = [];
  const required = {};
  for (const name of mandatory) {
    try {
      const wrs = require('../resources/stage.cjs');
      const archive = name.startsWith('motion-packs/') && wrs.group(name);
      if (archive && fs.existsSync(path.join(root, archive))) {
        if (fs.existsSync(path.join(root, name))) throw Error('Duplicate motion input');
        wrs.readMember(regular(root, archive), path.basename(name));
      } else required[name] = regular(root, name);
    } catch {
      errors.push('missing required ' + name);
    }
  }
  const entries = [], seenDirs = new Set();
  function walk(dir, rel = '') {
    const real = fs.realpathSync(dir);
    if (seenDirs.has(real)) throw Error('directory cycle');
    seenDirs.add(real);
    for (const ent of fs.readdirSync(dir, {withFileTypes: true})) {
      const r = rel ? `${rel}/${ent.name}` : ent.name, p = path.join(dir, ent.name);
      if (ent.isSymbolicLink()) {
        errors.push('link not followed: ' + r);
        continue;
      }
      if (ent.isDirectory())
        walk(p, r);
      else if (ent.isFile()) {
        const st = fs.statSync(p);
        entries.push({path: r, size: st.size});
        if (nodeRuntime.test(ent.name)) errors.push('unexpected Node: ' + r);
        if (/\.(?:exe|dll|m?js|cjs|node)$/i.test(ent.name) && !allowedCode.has(r))
          errors.push('unexpected executable or script: ' + r);
      }
    }
  }
  walk(root);
  const totals = {runtime: 0, campaign: 0, resources: 0, other: 0, total: 0};
  for (const e of entries) {
    totals.total += e.size;
    const n = e.path.toLowerCase();
    const category = /\.(exe|dll)$/.test(n)               ? 'runtime' :
        n.startsWith('engine/')                           ? 'campaign' :
        /^(motion-packs|world|content|shaders)\//.test(n) ? 'resources' :
                                                            'other';
    totals[category] += e.size;
  }
  let origin = null;
  try {
    const original = regular(pkg, 'mini_racer-0.14.1.data/purelib/py_mini_racer/mini_racer.dll');
    const installed = required['mini_racer.dll'];
    if (!installed) throw Error('installed DLL absent');
    const originalHash = sha(original), installedHash = sha(installed);
    origin = {version: '0.14.1', sha256: installedHash, matchesLocalPackage: originalHash === installedHash};
    if (!origin.matchesLocalPackage) errors.push('mini_racer DLL differs from local package');
    const metadata = fs.readFileSync(regular(pkg, 'mini_racer-0.14.1.dist-info/METADATA'), 'utf8');
    if (!/^Version:\s*0\.14\.1\s*$/m.test(metadata)) errors.push('package version mismatch');
  } catch {
    errors.push('cannot verify local MiniRacer provenance');
  }
  const local = new Map();
  for (const e of entries)
    if (/\.dll$/i.test(e.path)) {
      const key = path.basename(e.path).toLowerCase();
      if (!local.has(key)) local.set(key, []);
      local.get(key).push(e.path);
    }
  const system = new Set();
  if (systemDir && fs.existsSync(systemDir))
    for (const entry of fs.readdirSync(systemDir, {withFileTypes: true})) {
      if (entry.isFile()) system.add(entry.name.toLowerCase());
    }
  else
    warnings.push('system DLL inventory unavailable');
  const pe = [];
  for (const e of entries.filter(x => /\.(exe|dll)$/i.test(x.path))) {
    try {
      const found = peImports(fs.readFileSync(path.join(root, ...e.path.split('/'))));
      const dependencies = [];
      for (const name of [...new Set([...found.imports, ...found.delayImports])]) {
        if (nodeRuntime.test(name)) errors.push('unexpected Node dependency: ' + name);
        const k = name.toLowerCase(),
              same = path.posix.dirname(e.path) === '.' ? '' : path.posix.dirname(e.path) + '/';
        const adjacent = local.get(k)?.find(x => x.toLowerCase() === (same + k).toLowerCase());
        const rootDll = local.get(k)?.find(x => x.toLowerCase() === k);
        const source = adjacent || rootDll         ? 'package' :
            system.has(k)                        ? 'system' :
            /^(api-ms-win-|ext-ms-win-)/.test(k) ? 'api-set' :
                                                   'missing';
        if (source === 'missing') {
          if (systemDir && fs.existsSync(systemDir))
            errors.push(`unresolved ${e.path}: ${name}`);
          else
            warnings.push(`unresolved without system inventory ${e.path}: ${name}`);
        }
        dependencies.push({name, source});
      }
      if (e.path === 'wild-campaign-app.exe') checkHostImports(found);
      pe.push({path: e.path, imports: dependencies});
    } catch (err) {
      errors.push(`PE ${e.path}: ${err.message}`);
    }
  }
  const licenses = entries.filter(x => /^licenses\//i.test(x.path)).map(x => x.path).sort();
  return {
    ok: errors.length === 0,
    totals,
    origin,
    licenses,
    pe,
    errors,
    warnings: [
      ...warnings,
      'Static PE imports only; dynamic loads, API-set availability, asset completeness beyond this list and licensing coverage require separate verification.'
    ]
  };
}
module.exports = {
  checkHostImports,
  audit,
  peImports,
  nodeRuntime
};
if (require.main === module) {
  try {
    if (process.argv.length !== 4) throw Error('usage: node audit-embedded.cjs <appDir> <mini_racer_root>');
    const result = audit(process.argv[2], process.argv[3]);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
