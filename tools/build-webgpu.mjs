import {build} from 'vite';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';

// Release builds must not silently inherit private or experimental VITE options.
for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key];
Object.assign(process.env,{
 VITE_PRESENTATION_BACKEND:'webgpu-worker',
 VITE_WEBGPU_REMOTE_DRAW:'true',
 VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE:'true'
});
const args=process.argv.slice(2),astc=args.includes('--astc');
const [output,...extra]=args.filter(arg=>arg!=='--astc');
if(extra.length||output?.startsWith('--'))throw Error('Usage: build-webgpu.mjs [output] [--astc]');
const outDir=resolve(output??'dist');
if ((output!==undefined||astc) && existsSync(outDir)) throw Error('Choose a new directory for the WebGPU build');
// A non-existent directory prevents project .env files from changing the profile.
const envDir=resolve(tmpdir(),'wild-guardians-empty-env-'+randomUUID());
// Use the same workers and packaging plugins as the default Vite build.
await build({envDir,build:{outDir}});
if(astc){
 const {addAstcVariants}=await import('./package-astc.mjs');
 console.log('Native ASTC 4x4',await addAstcVariants(process.cwd(),outDir));
}
