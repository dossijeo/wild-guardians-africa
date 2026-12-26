'use strict';
const names = ['recovery.bin', 'recovery.json'];
for (const species of ['warthog', 'hyena', 'lion', 'rhino', 'buffalo'])
  for (const suffix of ['wgm2', 'wgs1', 'wgc1', 'recovery.wgs1']) names.push(`${species}.${suffix}`);
exports.resources = names;
