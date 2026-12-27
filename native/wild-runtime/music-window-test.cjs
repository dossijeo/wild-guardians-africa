'use strict';
// Assemble a reference from independent FFmpeg decodes. The native test reads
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
    const bank = fs.readFileSync(path.join(dir,id+'.wrs'));
    for (const [i,t] of pack.tracks.entries()) {
      fs.writeFileSync(pcm, '');
      for (const w of t.windows) {
        const samples = execFileSync(process.env.WG_FFMPEG || 'ffmpeg', [
          '-nostdin','-v','error','-c:a','libopus','-i','pipe:0',
          '-ac','2','-ar','48000','-c:a','pcm_s16le','-f','s16le','pipe:1'
        ], {input:bank.subarray(w.startByte,w.endByte),maxBuffer:4<<20,windowsHide:true});
        if (samples.length !== w.decodedSamples * 4) throw Error('reference duration mismatch');
        fs.appendFileSync(pcm,samples.subarray((w.startSample-w.firstSample)*4, (w.endSample-w.firstSample)*4));
      }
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
