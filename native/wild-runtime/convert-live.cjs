'use strict';
// Bundle the browser-independent production rules and their art/physics data.
// The shipped host uses standard input/output, no network listener or web view.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const args=process.argv.slice(2);
const wild=args.length===3 && args[2]==='--wild-actors';
if(args.length!==2 && !wild && !(args.length===4 && args[2]==='--source-root'))
 throw Error('Usage: convert-live.cjs <asset-root> <output> [--wild-actors | --source-root <complete-source-root>]');
const [where,target]=args;
const root=fs.realpathSync(where),out=path.resolve(target);
// Exclusive creation: the experiment never overwrites an existing output.
if(wild)fs.mkdirSync(out);
const sourceRoot=args.length===4?fs.realpathSync(args[3]):root;
const alternative=sourceRoot!==root;
if(args.length===4 && !alternative)throw Error('Validation source root must differ from the production asset root');
if(alternative && !fs.readFileSync(path.join(root,'package-lock.json')).equals(fs.readFileSync(path.join(sourceRoot,'package-lock.json'))))
 throw Error('Source and tool package-lock.json differ');
const esbuild=require(path.join(root,'node_modules/esbuild'));
const code=path.join(out,'campaign.cjs');
const files=['src/world/wild-engine/spatial-savanna.wasm','public/content/destruction.json',
 'public/content/worker-center-templates.json','public/content/guardian/recovery/recovery.bin',
 'public/content/guardian/recovery/recovery.json','public/content/guardian/ragdoll-fallback/falls.json',
 'public/content/guardian/ragdoll-fallback/falls.bin'];
for(const id of require('./actors-clips.cjs').animals)
 files.push('public/content/character-preview/'+id+'/preview.glb');
const result=esbuild.buildSync({entryPoints:[path.join(__dirname,'live-engine.mjs')],bundle:true,
 alias:{game:sourceRoot,...(wild?{'three/addons/libs/meshopt_decoder.module.js':'meshoptimizer/decoder'}:{})},absWorkingDir:root,metafile:true,platform:'node',target:'node20',format:'cjs',
 define:{'import.meta.env':'{"DEV":false}','import.meta.url':'"file:///campaign.cjs"','__WILD_ACTORS__':wild?'true':'false'},
 loader:{'.wasm':'empty'},logOverride:{'empty-import-meta':'silent'},outfile:code,
 ...(alternative||wild?{nodePaths:[path.join(root,'node_modules')],write:false}:{})});
if(alternative){
 const allowed=fs.realpathSync(path.join(root,'node_modules'))+path.sep;
 const sourcePrefix=sourceRoot+path.sep, runtimePrefix=fs.realpathSync(__dirname)+path.sep;
 const sourceFile=p=>{
  const file=fs.realpathSync(path.join(sourceRoot,p));
  if(!file.startsWith(sourcePrefix))throw Error('Source file escapes selected root: '+p);
  return file;
 };
 const productionSources=['src','public','content'].map(p=>fs.realpathSync(path.join(root,p))+path.sep);
 const seen=new Set();
 for(const name of Object.keys(result.metafile.inputs)) {
  if(name.startsWith('<'))continue; // esbuild virtual define, not a file.
  const file=path.resolve(root,name);
  const real=fs.realpathSync(file);
  if(file.startsWith(sourcePrefix) && !real.startsWith(sourcePrefix))
   throw Error('Source module escapes selected root: '+file);
  if(file.split(path.sep).includes('node_modules') && !real.startsWith(allowed))
   throw Error('Foreign node_modules in validation host: '+file);
  if(productionSources.some(prefix=>real.startsWith(prefix)))
   throw Error('Production game module mixed into validation host: '+file);
  if(!real.startsWith(sourcePrefix) && !real.startsWith(allowed) && !real.startsWith(runtimePrefix))
   throw Error('Foreign module mixed into selected live host: '+file);
  seen.add(real);
 }
 for(const f of ['src/simulation/game.js','src/simulation/simulation-authority.js'])
  if(!seen.has(sourceFile(f)))throw Error('Missing validation input: '+f);
 const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 const manifest={sourceRoot,toolRoot:root,wasmSha256:hash(path.join(sourceRoot,files[0])),
  gameSha256:hash(path.join(sourceRoot,'src/simulation/game.js')),
  authoritySha256:hash(path.join(sourceRoot,'src/simulation/simulation-authority.js')),
  lockSha256:hash(path.join(sourceRoot,'package-lock.json')),
  bundleSha256:crypto.createHash('sha256').update(result.outputFiles[0].contents).digest('hex')};
 for(const f of [...files,'package-lock.json'])fs.accessSync(sourceFile(f),fs.constants.R_OK);
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(code,result.outputFiles[0].contents);
 fs.writeFileSync(path.join(out,'campaign.provenance.json'),JSON.stringify(manifest,null,2)+'\n');
}
else if(wild){
 fs.writeFileSync(code,result.outputFiles[0].contents,{flag:'wx'});
 const output=Object.entries(result.metafile.outputs).find(([name])=>path.resolve(root,name)===code);
 if(!output)throw Error('Missing esbuild output inventory');
 const inputs=Object.entries(output[1].inputs).map(([name,value])=>({name,bytes:value.bytesInOutput})).sort((a,b)=>b.bytes-a.bytes);
 const three=inputs.filter(x=>/(?:^|[\\/])node_modules[\\/]three[\\/]/i.test(x.name));
 fs.writeFileSync(path.join(out,'campaign.inputs.json'),JSON.stringify({mode:'wild-actors',sha256:crypto.createHash('sha256').update(result.outputFiles[0].contents).digest('hex'),bytes:output[1].bytes,threeBytes:three.reduce((n,x)=>n+x.bytes,0),inputs},null,2)+'\n',{flag:'wx'});
}
else fs.rmSync(path.join(out,'campaign.provenance.json'),{force:true});
for(const f of files){
 const dest=path.join(out,f.startsWith('public/')?f.slice(7):path.basename(f));
 fs.mkdirSync(path.dirname(dest),{recursive:true});
 fs.copyFileSync(path.join(sourceRoot,f),dest);
}
const dependencies=[...files.map(p=>path.resolve(sourceRoot,p)),path.join(sourceRoot,'package-lock.json'),
 path.join(root,'package-lock.json'),...Object.keys(result.metafile.inputs).filter(p=>!alternative||!p.startsWith('<')).map(p=>path.resolve(root,p))];
const escape=p=>p.replaceAll('\\','/').replaceAll(' ','\\ ').replaceAll('#','\\#');
fs.writeFileSync(code+'.d',escape(code)+': '+[...new Set(dependencies)].map(escape).join(' ')+'\n');
