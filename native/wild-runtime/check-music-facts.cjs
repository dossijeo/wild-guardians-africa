const path = require('node:path');
const root = path.resolve(process.argv[2]);
const esbuild = require(path.join(root, 'node_modules/esbuild'));
const {outputFiles} = esbuild.buildSync({
  entryPoints:[path.join(__dirname,'music-facts-test.mjs')], absWorkingDir:root, alias:{game:root},
  bundle:true, platform:'node', format:'cjs', write:false, target:'node20',
  define:{'import.meta.env':'{"DEV":false}','import.meta.url':'"file:///campaign.cjs"'},
  loader:{'.wasm':'empty'},
});
require('node:vm').runInThisContext('(function(require){'+outputFiles[0].text+'\n})')(require);
