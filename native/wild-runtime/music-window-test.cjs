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
    const windows = pack.tracks[0].windows;
    const cases = ['day','night','attack'].map((scene,i) => {
      const w = [0,Math.floor(windows.length / 2),windows.length - 1][i];
      const {startSample,endSample} = windows[w];
      return {scene,w,startSample,accum:new Float64Array(2*(endSample-startSample))};
    });
    for (const [i,t] of pack.tracks.entries()) {
      execFileSync(process.env.WG_FFMPEG || 'ffmpeg', [
        '-nostdin','-hide_banner','-loglevel','error','-y','-i',t.file,
        '-ac','2','-ar','48000','-c:a','pcm_s16le','-f','s16le',pcm
      ], {cwd:dir,stdio:'inherit',windowsHide:true});
      const fd = fs.openSync(pcm,'r');
      try {
        execFileSync(exe,[id,String(i)],{cwd:dir,stdio:[fd,'inherit','inherit'],windowsHide:true});
        // Use the continuous reference from all ten stems, including muted ones.
        for (const {scene,startSample,accum} of cases) {
          const samples = Buffer.alloc(accum.length*2);
          if (fs.readSync(fd,samples,0,samples.length,startSample*4) !== samples.length)
            throw Error('short reference');
          const gain = pack.policy.levels[scene][i] * index.masterScale * pack.source.safetyGain;
          for (let j=0; j<accum.length; ++j) accum[j] += samples.readInt16LE(2*j) * gain;
        }
      } finally {
        fs.closeSync(fd);
      }
    }
    for (const {scene,w,accum} of cases) {
      const input = Buffer.alloc(accum.length*2);
      for (let j=0; j<accum.length; ++j)
        input.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(accum[j]))),2*j);
      execFileSync(exe,[id,scene,String(w)],{cwd:dir,input,stdio:['pipe','inherit','inherit'],windowsHide:true});
    }
  }
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
