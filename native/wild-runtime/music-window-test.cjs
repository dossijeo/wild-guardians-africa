'use strict';
// Supply continuous FFmpeg output via stdin. The native test decodes bounded
// windows independently. Keep the reference outside the music package.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');

const exe = path.resolve(process.argv[2]);
const dir = path.resolve(process.argv[3]);
const index = JSON.parse(fs.readFileSync(path.join(dir,'index.json')));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'wild-reference-'));
const pcm = path.join(tmp,'reference.raw');
try {
  for (const [id,pack] of Object.entries(index.packs)) {
    for (const [i,t] of pack.tracks.entries()) {
      execFileSync(process.env.WG_FFMPEG || 'ffmpeg', [
        '-nostdin','-hide_banner','-loglevel','error','-y','-i',t.file,
        '-ac','2','-ar','48000','-c:a','pcm_s16le','-f','s16le',pcm
      ], {cwd:dir,stdio:'inherit',windowsHide:true});
      const fd = fs.openSync(pcm,'r');
      try {
        execFileSync(exe,[id,String(i)],{cwd:dir,stdio:[fd,'inherit','inherit'],windowsHide:true});
      } finally {
        fs.closeSync(fd);
      }
    }
  }
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
