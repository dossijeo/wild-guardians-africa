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
const outDir=resolve(process.argv[2]??'dist');
if (process.argv[2]!==undefined && existsSync(outDir)) throw Error('Choose a new directory for the WebGPU build');
// A non-existent directory prevents project .env files from changing the profile.
const envDir=resolve(tmpdir(),'wild-guardians-empty-env-'+randomUUID());
// Use the same workers and packaging plugins as the default Vite build.
await build({envDir,build:{outDir}});
