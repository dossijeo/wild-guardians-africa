'use strict';
// Only successful, reviewed batches are registered by the publisher.
// Never infer that an old image, directory or failed run is disposable.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const join = path.join;
const id = /^[1-9]\d{2,4}$/;
const receiptName = n => '.reviewed-' + n + '.json';
function regular(file, directory = false) {
  const stat = fs.lstatSync(file);
  if (!(directory ? stat.isDirectory() : stat.isFile()) ||
      path.relative(file, fs.realpathSync.native(file))) throw Error('Unsafe entry ' + file);
  return stat;
}
function rootOf(web) {
  const base = join(path.resolve(web), '.cache'), root = join(base, 'sdl3-phase3');
  regular(base, true);
  regular(root, true);
  return root;
}
function allowed(n, name) {
  return id.test(n) && (new RegExp('^(preview|play)' + n + '[a-z]\\.png(?:\\.[\\w-]+\\.png)?$').test(name) ||
         new RegExp('^(world|packed)' + n + '[a-z]/(?:biome[0-5]|face|sky)-[\\w-]+\\.png$').test(name));
}
function inspect(file) {
  const s = regular(file);
  const bytes = fs.readFileSync(file);
  if (s.nlink !== 1 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
    throw Error('Not a private PNG ' + file);
  return {bytes: bytes.length, time: s.mtimeMs, hash: crypto.createHash('sha256').update(bytes).digest('hex')};
}
// The operator supplies exact run names. An interrupted sibling with a
// different suffix in the same numbered batch is never included.
function register(web, n, revision, runs) {
  const root = rootOf(web);
  if (!id.test(n) || !/^[a-f0-9]{40}$/.test(revision) || !runs.length)
    throw Error('Expected batch, published SHA and reviewed runs');
  const files = [];
  for (const run of new Set(runs)) {
    if (!new RegExp('^(preview|play|world|packed)' + n + '[a-z]$').test(run))
      throw Error('Unexpected run ' + run);
    const dir = /^(world|packed)/.test(run);
    const parent = dir ? join(root, run) : root;
    regular(parent, true);
    const start = files.length;
    for (const leaf of fs.readdirSync(parent)) {
      if (!dir && !leaf.startsWith(run + '.png')) continue;
      const name = dir ? run + '/' + leaf : leaf;
      if (allowed(n, name)) files.push({name, ...inspect(join(root, name))});
    }
    if (files.length === start) throw Error('No captures for ' + run);
  }
  fs.writeFileSync(join(root, receiptName(n)), JSON.stringify({revision, files}), {flag: 'wx'});
  return files.length;
}
function pruneReviewed(web, apply = false) {
  const root = rootOf(web), logs = [];
  const batches = [];
  if (fs.existsSync(join(root, '.keep'))) return logs;
  for (const leaf of fs.readdirSync(root)) {
    const m = /^\.reviewed-([1-9]\d{2,4})\.json$/.exec(leaf);
    if (!m) continue;
    const receipt = join(root, leaf);
    regular(receipt);
    const {revision, files} = JSON.parse(fs.readFileSync(receipt, 'utf8'));
    if (!/^[a-f0-9]{40}$/.test(revision) || !Array.isArray(files) || !files.length ||
        files.some(f => typeof f.name !== 'string' || !allowed(m[1], f.name)))
      throw Error('Invalid capture receipt ' + leaf);
    batches.push({n: m[1], files});
  }
  for (const {n, files} of batches.sort((a, b) => b.n - a.n).slice(2)) {
    const log = {stage: 'captures-' + n, files: 0, logicalBytes: 0, held: 0, applied: apply};
    for (const record of files) {
      const file = join(root, record.name);
      if (!fs.existsSync(file)) continue;
      const run = record.name.split(/[./]/)[0];
      if (fs.existsSync(join(root, run + '.keep')) || fs.existsSync(file + '.keep') ||
          fs.existsSync(join(path.dirname(file), '.keep'))) {
        log.held++;
        continue;
      }
      try {
        const current = inspect(file);
        if (current.hash !== record.hash || current.bytes !== record.bytes || current.time !== record.time) {
          log.held++;
          continue;
        }
        if (apply) {
          const check = regular(file);
          if (check.nlink !== 1 || check.mtimeMs !== record.time || check.size !== record.bytes) {
            log.held++;
            continue;
          }
          fs.unlinkSync(file);
        }
        log.files++;
        log.logicalBytes += current.bytes;
      } catch { log.held++; }
    }
    if (log.files || log.held) logs.push(log);
  }
  return logs;
}
module.exports = {register, pruneReviewed};
if (require.main === module) {
  const [web, mode, n, sha, ...runs] = process.argv.slice(2);
  if (web && mode === '--reviewed') {
    const registered = register(web, n, sha, runs);
    console.log(JSON.stringify({registered, expired: pruneReviewed(web, true)}));
  }
  else if (web && mode === '--preview') console.log(JSON.stringify(pruneReviewed(web)));
  else throw Error('capture-cache.cjs <web-workspace> --preview | --reviewed <batch> <SHA> <runs...>');
}
