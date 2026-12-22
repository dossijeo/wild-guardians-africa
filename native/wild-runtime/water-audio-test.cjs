// Use the same game module alias as convert-live, without changing the shipped engine.
const path = require('node:path');
const root = path.resolve(process.argv[2]);
const esbuild = require(path.join(root, 'node_modules/esbuild'));
const group = process.argv[3] ?? 'water';
if (!['water','sow','harvest'].includes(group)) throw new Error('Unknown contact group');
const {outputFiles} = esbuild.buildSync({
  entryPoints: [path.join(__dirname, group + '-audio-projection.test.mjs')],
  bundle: true, write: false, absWorkingDir: root, alias: {game: root},
  platform: 'node', target: 'node20', format: 'cjs',
  define: {'import.meta.env':'{"DEV":false}', 'import.meta.url':'"file:///test.cjs"'},
  loader: {'.wasm':'empty'}, logOverride: {'empty-import-meta':'silent'}
});
require('node:child_process').execFileSync(process.execPath, ['-'], {
  cwd: root, input: outputFiles[0].contents, stdio: ['pipe', 'inherit', 'inherit']
});
