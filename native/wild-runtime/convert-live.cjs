'use strict';
// Bundle the browser-independent production rules and their art/physics data.
// The shipped host uses standard input/output, no network listener or web view.
const fs=require('node:fs'),path=require('node:path');
const [where,target]=process.argv.slice(2);
const root=fs.realpathSync(where),out=path.resolve(target);
const esbuild=require(path.join(root,'node_modules/esbuild'));
const code=path.join(out,'campaign.cjs');
const files=['src/world/wild-engine/spatial-savanna.wasm','public/content/destruction.json',
 'public/content/worker-center-templates.json','public/content/guardian/recovery/recovery.bin',
 'public/content/guardian/recovery/recovery.json','public/content/guardian/ragdoll-fallback/falls.json',
 'public/content/guardian/ragdoll-fallback/falls.bin'];
for(const id of require('./actors-clips.cjs').animals)
 files.push('public/content/character-preview/'+id+'/preview.glb');
const result=esbuild.buildSync({entryPoints:[path.join(__dirname,'live-engine.mjs')],bundle:true,
 alias:{game:root},absWorkingDir:root,metafile:true,platform:'node',target:'node20',format:'cjs',
 define:{'import.meta.env':'{"DEV":false}','import.meta.url':'"file:///campaign.cjs"'},
 loader:{'.wasm':'empty'},logOverride:{'empty-import-meta':'silent'},outfile:code});
for(const f of files){
 const dest=path.join(out,f.startsWith('public/')?f.slice(7):path.basename(f));
 fs.mkdirSync(path.dirname(dest),{recursive:true});
 fs.copyFileSync(path.join(root,f),dest);
}
const dependencies=[...files,'package-lock.json',...Object.keys(result.metafile.inputs)].map(p=>path.resolve(root,p));
const escape=p=>p.replaceAll('\\','/').replaceAll(' ','\\ ').replaceAll('#','\\#');
fs.writeFileSync(code+'.d',escape(code)+': '+[...new Set(dependencies)].map(escape).join(' ')+'\n');
