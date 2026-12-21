'use strict';
const fs = require('node:fs'), path = require('node:path'), {pathToFileURL} = require('node:url');
(async () => {
  const root = path.resolve(process.argv[2]),
        {sampleVisemes, VISEMES, blinkAt} =
            await import(pathToFileURL(path.join(root, 'src/ui/guardian-face.js')).href),
        rows = [];
  for (const id of ['ES_01', 'EN_01']) {
    const data =
        JSON.parse(fs.readFileSync(path.join(root, 'public/content/guardian/lipsync', id + '.json')));
    for (const time of [0, .01, .13, .20, .5, 1.0, 2.2, 3.1, data.duration + .1]) {
      const sample = sampleVisemes(data.mouthCues, time, data.duration);
      rows.push({id, language: id.slice(0, 2).toLowerCase(), time, visemes: VISEMES.map(v => sample[v])});
    }
  }
  fs.writeFileSync(process.argv[3], JSON.stringify({rows, blink: blinkAt(3.1)}));
})().catch(e => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
