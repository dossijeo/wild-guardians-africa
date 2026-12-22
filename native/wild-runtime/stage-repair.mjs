// Build verified repair WGA in a newly-created private staging directory.
// Output files are copied only after build-repair has completed successfully.
import {mkdtempSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const [builder,root,base,dest]=process.argv.slice(2);
if(process.argv.length!==6)throw Error('Expected builder, source root, base actors and destination');
const target=resolve(dest),parent=resolve(target,'..');mkdirSync(parent,{recursive:true});
const stage=mkdtempSync(join(parent,'.wild-repair-stage-'));
try {
 const out=join(stage,'verified');
 const child=spawnSync(process.execPath,[builder,root,base,out],{stdio:'inherit',windowsHide:true});
 if(child.error||child.status!==0)throw child.error??Error(`repair builder exit ${child.status}`);
 mkdirSync(target,{recursive:true});
 for(const id of ['youngMale','youngFemale','olderMale','olderFemale'])copyFileSync(join(out,id+'.wga'),join(target,id+'.wga'));
} finally {rmSync(stage,{recursive:true,force:true});}
