'use strict';
// Node 20+, no external packages. node tutorial-audio-audit.cjs <absolute-web-root>
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const args=process.argv.slice(2);if(args.length!==1||!path.isAbsolute(args[0]))throw Error('Expected absolute web repository root');
const root=path.resolve(args[0]),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const load=p=>import(pathToFileURL(path.join(root,p)).href);
function safePublic(p){if(typeof p!=='string'||!p.startsWith('content/')||p.split(/[\\/]/).includes('..'))throw Error('Invalid voice path: '+p);const base=path.resolve(root,'public'),f=path.resolve(base,p);if(!f.startsWith(base+path.sep))throw Error('Voice path escapes public');return f;}
(async()=>{
 const [{TUTORIAL_MESSAGES,DEFENSES_FOLLOWUP},{guardianCopy},{translate}]=await Promise.all([load('src/tutorial/messages.js'),load('src/tutorial/guardian-copy.js'),load('public/i18n/catalog.js')]);
 const sources=['content/manifests/awakening-spirit-voices.json','content/manifests/agricultural-spirit-voices.json','content/manifests/spirit-voices.json'];
 const records=sources.flatMap(source=>{const bank=read(source);if(!Array.isArray(bank.records))throw Error('Invalid manifest '+source);return bank.records.map(r=>({...r,manifest:source}));});
 const entries=[...Object.entries(TUTORIAL_MESSAGES).map(([id,value])=>({id,variant:'default',text:value.text})),{id:'mechanic.defenses',variant:'after-raid',text:DEFENSES_FOLLOWUP.text}];
 const rows=[];
 for(const item of entries)for(const language of ['es','en']){
  const canonical=guardianCopy(item.text),rendered=translate(canonical,language),matches=records.filter(r=>r.language===language&&r.text===rendered),record=matches[0];
  let present=false;if(record){const file=safePublic(record.path);try{const stat=fs.statSync(file);present=stat.isFile()&&stat.size>0;}catch(e){if(e.code!=='ENOENT')throw e;}}
  rows.push({id:item.id,variant:item.variant,language,text:rendered,translated:language==='es'||rendered!==canonical,voiceId:record?.id??null,path:record?.path??null,sha256:record?.sha256??null,manifest:record?.manifest??null,candidates:matches.length,status:record?(present?'available':'missing-file'):'missing-record'});
 }
 const counts={};for(const row of rows)counts[row.status]=(counts[row.status]??0)+1;
 const issues=rows.filter(r=>r.status!=='available'||r.candidates!==1||!r.translated);
 console.log(JSON.stringify({scope:'Tutorial including the defenses follow-up. Exact text and language in web manifest order. Cinematics excluded.',counts,issues,rows},null,2));
 if(!Object.keys(TUTORIAL_MESSAGES).length||issues.length)process.exitCode=2;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
