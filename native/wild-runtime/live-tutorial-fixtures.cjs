const {readFileSync} = require('node:fs');
const {gunzipSync} = require('node:zlib');
const {execFileSync} = require('node:child_process');
const [binary, first, second, third] = process.argv.slice(2);
const decode = file => gunzipSync(readFileSync(file)).toString('utf8');
execFileSync(binary, [], {
  input: JSON.stringify({first: decode(first), second: decode(second), third: decode(third)}),
  stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true, timeout: 180000
});
