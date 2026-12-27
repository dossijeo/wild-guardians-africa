import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const [root, program] = process.argv.slice(2);
const reference = await import(pathToFileURL(resolve(root, 'src/simulation/workforce.js')));
const {allocateWorkers, distributeProfiles, hiringCost, PROFILES} = reference;
const keys = ['youngMale', 'youngFemale', 'olderMale', 'olderFemale'];
const wages = keys.map(key => PROFILES.find(p => p.id === key).wage);
const cases = [], expected = [];
function check(time, crew, centers) {
  const selection = Object.fromEntries(keys.map((key,i) => [key, crew[i]]));
  const quota = allocateWorkers(centers, crew.reduce((sum,n) => sum + n, 0));
  const assigned = centers.length ? distributeProfiles(quota, selection)
    : {'-': PROFILES.flatMap(p => Array(selection[p.id]).fill(p.id))};
  const expired = PROFILES.some(p => selection[p.id] && time >= p.end);
  if (expired) assert.throws(() => hiringCost(selection, {time}));
  const cost = expired ? -1 : hiringCost(selection, {time});
  cases.push([time, wages[0], wages[2], centers.length, ...crew,
    ...centers.flatMap(c => [c.id, c.created, c.plants])].join(' '));
  expected.push([cost, ...Object.entries(assigned).flatMap(([id, names]) => [id, ...names])].join(' '));
}
const tied = [4,2,1,3].map(i => ({id:'center-'+i,created:1,plants:0}));
for (const time of [0, 0.1, 0.3, 10, 99.99999999999999, 100, 100.00000000000001, 249.99999999999997, 250, 299.99, 300]) {
  for (const crew of [[0,0,0,0],[1,1,1,1],[0,0,0,1],[2,0,0,0],[7,2,3,13]]) check(time, crew, tied);
}
check(120,[999,999,999,999],tied);
let seed = 15432;
const random = limit => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) % limit);
for (let i=0;i<800;i++) {
  const centers = Array.from({length:random(15)}, (_,j) => ({
    id:'center-'+j, created:random(5), plants:i%4 ? random(100) : 0
  }));
  const crew = keys.map(() => random(i%3 ? 18 : 2));
  check(random(300000)/1000, crew, centers);
}
const result = spawnSync(program, [], {encoding:'utf8', input:cases.join('\n')+'\n', maxBuffer:4*1024*1024});
if (result.error) throw result.error;
assert.equal(result.status, 0, result.stderr);
const actual = result.stdout.trim().split(/\r?\n/);
assert.equal(actual.length, cases.length);
for (let i=0; i<cases.length; i++) assert.equal(actual[i], expected[i], cases[i]);
console.log(cases.length + ' payroll, shift and roster checks passed');
