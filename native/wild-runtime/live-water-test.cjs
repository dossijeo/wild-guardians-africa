const {readFileSync} = require('node:fs');
const {gunzipSync} = require('node:zlib');
const {execFileSync} = require('node:child_process');
const [binary, fixture] = process.argv.slice(2);
execFileSync(binary, ['--water'], {
  input: gunzipSync(readFileSync(fixture)),
  stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true
});
