'use strict';
const fs = require('node:fs');
const [source, dest] = process.argv.slice(2);
const match = /export const CENTER_GEOMETRIES = (\{.*\});\s*$/s.exec(fs.readFileSync(source, 'utf8'));
if (!match) throw Error('Missing CENTER_GEOMETRIES');
const shapes=Object.entries(JSON.parse(match[1]));
if (shapes.length !== 5) throw Error('Missing center geometries');
const data = {};
for (const [id, {hull,radius}] of shapes) {
  if (!Array.isArray(hull) || hull.length<3 || !hull.every(p=>p.length===2 && p.every(Number.isFinite)))
    throw Error('Invalid center hull for '+id);
  if (!Number.isFinite(radius) || radius<=0) throw Error('Invalid center radius for '+id);
  data[id]={hull,radius};
}
fs.writeFileSync(dest, '#pragma once\nstatic constexpr char worldCenterGeometry[] = R"WG('+
  JSON.stringify(data).match(/.{1,4096}/g).join(')WG"\nR"WG(')+')WG";\n');
