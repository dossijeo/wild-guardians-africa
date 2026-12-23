#!/usr/bin/env node
'use strict';
const fs = require('node:fs');

// p50/p95 are nearest-rank; durations are microseconds per observation.
function summarize(text) {
  if (typeof text !== 'string') throw new TypeError('Expected CTest log text');
  const required = ['seq','elapsed','rows','updates','steps','phase','exit',
                    'decode_ns','update_ns','publish_ns','acquire_ns'];
  const phases = new Set(['empty','falling','rolling','rising','generic','complete']);
  const integer = (value, label) => {
    if (!/^(0|[1-9]\d*)$/.test(value ?? '')) throw Error('Invalid ' + label);
    const n = Number(value);
    if (!Number.isSafeInteger(n)) throw Error('Unsafe ' + label);
    return n;
  };
  const rows = [];
  const seen = new Set();
  for (const [index,line] of text.split(/\r?\n/).entries()) {
    if (!/\bRAID_COST\b/.test(line)) continue;
    const match = line.match(/^\s*(?:\d+:\s*)?RAID_COST(?:\s+)(.*?)\s*$/);
    if (!match) throw Error(`Invalid RAID_COST line ${index+1}`);
    const fields = Object.create(null);
    for (const token of match[1].split(/\s+/)) {
      const pair = token.match(/^([a-z_]+)=([^=\s]+)$/);
      if (!pair || !required.includes(pair[1]) || Object.hasOwn(fields,pair[1]))
        throw Error(`Invalid or duplicate field on line ${index+1}`);
      fields[pair[1]] = pair[2];
    }
    if (required.some(key => !Object.hasOwn(fields,key))) throw Error(`Missing field on line ${index+1}`);
    const seq=integer(fields.seq,'sequence'), count=integer(fields.rows,'rows'),
      updates=integer(fields.updates,'updates'), steps=integer(fields.steps,'steps'), exit=integer(fields.exit,'exit');
    if (!updates) throw Error("Missing update");
    if (!seq || seen.has(seq)) throw Error(`Duplicate or zero sequence ${seq}`);
    if (rows.length && seq<=rows[rows.length-1].seq) throw Error('Sequences must increase');
    seen.add(seq);
    const elapsed=Number(fields.elapsed);
    if (!fields.elapsed || !Number.isFinite(elapsed) || elapsed<0 || (rows.length && elapsed<rows[rows.length-1].elapsed))
      throw Error(`Invalid elapsed on line ${index+1}`);
    if (!phases.has(fields.phase) || exit>1) throw Error(`Invalid phase/exit on line ${index+1}`);
    const ns=['decode_ns','update_ns','publish_ns','acquire_ns'].map(k=>integer(fields[k],k));
    const sum=ns.reduce((a,b)=>a+b,0);
    if (!Number.isSafeInteger(sum)) throw Error('Duration sum exceeds safe integer');
    rows.push({seq,elapsed,count,updates,steps,phase:fields.phase,exit:!!exit,ns,sum});
  }
  if (!rows.length) throw Error('No RAID_COST samples');
  function stats(list) {
    const result={samples:list.length,totalSteps:0,totalUpdates:0,stages:{}};
    for (const row of list) {
      result.totalSteps+=row.steps;result.totalUpdates+=row.updates;
      if (!Number.isSafeInteger(result.totalSteps) || !Number.isSafeInteger(result.totalUpdates))
        throw Error('Aggregate exceeds safe integer');
    }
    const stages=['decode','update','publish','acquire','total'];
    for (let k=0;k<stages.length;k++) {
      const values=list.map(r=>({seq:r.seq,us:(k===4?r.sum:r.ns[k])/1000}));
      const ordered=values.map(v=>v.us).sort((a,b)=>a-b);
      const rank=p=>ordered[Math.ceil(p*ordered.length)-1];
      const peak=values.reduce((best,v)=>v.us>best.us?v:best);
      result.stages[stages[k]]={median:rank(.5),p95:rank(.95),max:peak.us,peakSequence:peak.seq};
    }
    return result;
  }
  const grouped=new Map();
  for (const row of rows) {
    const key=row.exit ? 'exit' : row.phase;
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key).push(row);
  }
  const groups=Object.fromEntries([...grouped].map(([key,list])=>[key,stats(list)]));
  return {unit:'microseconds',percentile:'nearest-rank',general:stats(rows),groups};
}
module.exports={summarize};
if (require.main===module) {
  try {
    if (process.argv.length!==3) throw Error('Usage: node raid-cost-summary.cjs <ctest-log>');
    process.stdout.write(JSON.stringify(summarize(fs.readFileSync(process.argv[2],'utf8')),null,2)+'\n');
  } catch (error) {
    process.stderr.write('raid-cost-summary: '+error.message+'\n');
    process.exitCode=1;
  }
}
