import {execFile, execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, openSync, closeSync, readFileSync, unlinkSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../../../', import.meta.url));
const branch = 'codex/guardian-3d-animation';
const completion = /^Estado:\s*\*\*completad[ao]\*\*\.?\s*$/im;
const prompt = `Continúa la migración de Wild Guardians en esta misma conversación. Revisa primero HEAD y cambios locales, y lee docs/guardian/MIGRATION-OPERATIONS.md, MIGRATION-VERTICALS.md, MIGRATION-OBJECTIVE.md y A6-CHECKLIST.md. Avanza el siguiente bloqueo real según el estado actual, no según el resumen histórico. Conserva trabajo ajeno y protecciones; no cambies main. Valida el incremento, haz commits pequeños solo de tu trabajo y súbelos a la rama de migración. Informa IDs exactamente cerrados, evidencia y siguiente bloqueo. Solo marca «Estado: **completado**» en MIGRATION-OBJECTIVE.md cuando se hayan cumplido todos los criterios vigentes de la migración, incluidos A/B/C/D. Si no puedes avanzar sin intervención, dilo y no fabriques un commit de progreso. No arranques otro continuador: el script enviará el siguiente turno.`;

export async function continueMigration({inspect, waitIdle, send, stopped, maxTurns, deadline, now = Date.now, log = console.log}) {
  await waitIdle(); // Never steer or overlap the turn that started the runner.
  for(let i=0;i<maxTurns;i++){
    if(stopped()||now()>=deadline)return 'stopped';
    const before=await inspect();
    if(before.branch!==branch)throw Error('La rama de migración cambió.');
    if(before.outcome!=='succeeded')return 'turn-not-succeeded';
    if(completion.test(before.objective))return 'completed';
    if(stopped()||now()>=deadline)return 'stopped';
    log(`Turno automático ${i+1}/${maxTurns}, desde ${before.head}`);
    await send(prompt);
    const after=await inspect();
    if(after.branch!==branch)throw Error('La rama de migración cambió.');
    if(after.outcome!=='succeeded')return 'turn-not-succeeded';
    if(completion.test(after.objective))return 'completed';
    if(after.head===before.head)return 'no-commit-progress';
  }
  return 'turn-limit';
}

async function main(args){
  const [action='status', session=process.env.OPENCODE_SESSION_ID, requested='12']=args;
  if(!['run','status','stop'].includes(action)||!/^ses_[a-zA-Z0-9]+$/.test(session??'')||args.length>3)
    throw Error('Uso: node tools/guardian/migration-support/continue-session.mjs run|status|stop <ses_…> [max-turns]');
  const count=Number(requested);
  if(!Number.isInteger(count)||count<1||count>100)throw Error('max-turns debe estar entre 1 y 100.');
  const git=(...argv)=>execFileSync('git',argv,{cwd:root,encoding:'utf8'}).trim();
  const base=resolve(root,git('rev-parse','--git-path',`migration-continuation/${session}`));
  const lock=base+'.lock', stop=base+'.stop';
  if(action==='status'){
    console.log(JSON.stringify({session,pid:existsSync(lock)?readFileSync(lock,'utf8').trim():null,stopRequested:existsSync(stop)}));return;
  }
  mkdirSync(dirname(base),{recursive:true});
  if(action==='stop'){writeFileSync(stop,'stop\n');return;}
  if(existsSync(stop))throw Error(`Parada solicitada. Retira ${stop} antes de reiniciar.`);
  const fd=openSync(lock,'wx');writeFileSync(fd,String(process.pid));closeSync(fd);
  try{
    const cli=process.env.OPENCODE_CLI_PATH||'opencode';
    const deadline=Date.now()+8*60*60*1000;
    const api=async path=>{
      const {stdout}=await exec(cli,['api','get',path],{cwd:root,timeout:15000,maxBuffer:4*1024*1024});
      const {data}=JSON.parse(stdout);
      if(!data||typeof data!=='object')throw Error('Respuesta OpenCode sin data.');
      return data;
    };
    const getSession=async()=>{
      const result=await api(`/api/session/${session}`);
      const normalize=path=>process.platform==='win32'?resolve(path).toLowerCase():resolve(path);
      if(result.id!==session||typeof result.location?.directory!=='string'||normalize(result.location.directory)!==normalize(root))
        throw Error('La conversación no pertenece a este checkout.');
      return result;
    };
    await getSession(); // --session could otherwise create a missing session.
    console.log(`Armado para ${session}; hasta ${count} turnos nuevos. PID ${process.pid}.`);
    const result=await continueMigration({maxTurns:count,deadline,stopped:()=>existsSync(stop),
      async waitIdle(){
        while(!existsSync(stop)&&Date.now()<deadline){
          if(!Object.hasOwn(await api('/api/session/active'),session))return;
          await delay(2500);
        }
      },
      async inspect(){
        const info=await getSession();
        if(Object.hasOwn(await api('/api/session/active'),session))throw Error('La conversación volvió a estar ocupada.');
        return {branch:git('branch','--show-current'),head:git('rev-parse','--short','HEAD'),outcome:info.outcome,
          objective:readFileSync(join(root,'docs/guardian/MIGRATION-OBJECTIVE.md'),'utf8')};
      },
      async send(text){
        await exec(cli,['run','--session',session,text],{cwd:root,timeout:Math.max(1,deadline-Date.now()),maxBuffer:8*1024*1024});
      }});
    console.log(`Continuador detenido: ${result}.`);
  }finally{unlinkSync(lock);}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
