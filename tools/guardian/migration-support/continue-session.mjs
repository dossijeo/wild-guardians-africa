import {execFile, execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {promisify} from 'node:util';

const exec=promisify(execFile);
const root=fileURLToPath(new URL('../../../',import.meta.url));
const branch='codex/guardian-3d-animation';
const cooldownMs=60_000;
const completed=/^Estado:\s*\*\*completad[ao]\*\*\.?\s*$/im;
const prompt='Continúa la migración de Wild Guardians en esta misma conversación. Revisa HEAD y cambios locales y consulta docs/guardian/MIGRATION-OPERATIONS.md, MIGRATION-VERTICALS.md, MIGRATION-OBJECTIVE.md y A6-CHECKLIST.md. Avanza el siguiente bloqueo real; conserva trabajo ajeno y guardas. Valida, haz commits pequeños solo de tu trabajo y súbelos a esta rama, nunca a main. Informa los IDs cerrados y el siguiente bloqueo. Solo cambia el estado del objetivo a completado cuando cumpla todos sus criterios. Si no puedes avanzar sin intervención, dilo. No arranques otro continuador.';

export function inspectRateLimits(messages,info){
  if(!Array.isArray(messages))throw Error('Historial de OpenCode inválido');
  const {busy,idle}=info.time??{};
  let cooldownUntil=0,lastAssistant=null;
  for(const message of messages){
    if(message?.type!=='assistant')continue;
    const at=message.time?.completed;
    if(Number.isFinite(at)&&message.error?.type==='provider.rate-limit')
      cooldownUntil=Math.max(cooldownUntil,at+cooldownMs,Number.isFinite(message.retry?.at)?message.retry.at:0);
    if(busy<=message.time?.created&&at<=idle&&(!lastAssistant||at>lastAssistant.time.completed))lastAssistant=message;
  }
  return {cooldownUntil,rateLimitedTurn:info.outcome==='failed'&&lastAssistant?.error?.type==='provider.rate-limit'};
}

function isCliRateLimit(error){
  return /^HTTP 429(?:[ \t]+[^\r\n]*)?\r?$/m.test(error?.stderr??'');
}

// One bounded check per scheduler invocation. A transport failure leaves the
// same durable message ID for the next invocation; OpenCode deduplicates it.
export async function tick({inspect,save,enqueue,stopped,state,seed=false,now=Date.now,makeId=()=>`msg_${randomUUID().replaceAll('-','')}`}){
  const persist=patch=>{state={...state,...patch};save(state);};
  try{return await advance();}
  catch(error){
    if(!isCliRateLimit(error))throw error;
    persist({cooldownUntil:now()+cooldownMs});
    return 'rate-limit-cooldown';
  }
  async function advance(){
    if(stopped())return 'stopped';
    if(state.cooldownUntil>now())return 'rate-limit-cooldown';
    const current=await inspect();
    if(current.branch!==branch)return 'wrong-branch';
    if(completed.test(current.objective))return 'completed';
    if(current.cooldownUntil>now()){
      persist({cooldownUntil:current.cooldownUntil});
      return 'rate-limit-cooldown';
    }
    if(current.inbox.length||current.active&&(!seed||state.pending))return 'waiting';
    const retryRateLimit=!current.active&&current.rateLimitedTurn;
    if(state.pending){
      const pending=state.pending;
      if(!pending.accepted){
        if(stopped())return 'stopped';
        await enqueue(pending.id,prompt);
        persist({pending:{...pending,accepted:true}});
        return 'queued';
      }
      if(current.idle<=pending.idle)return 'waiting-for-turn';
      // Only a typed rate limit can bypass the usual no-progress pause.
      persist({pending:null,blockedAt:!retryRateLimit&&(current.outcome!=='succeeded'||current.head===pending.head)?current.idle:null});
    }
    if(!current.idle||!retryRateLimit&&(current.outcome!=='succeeded'||!seed&&state.blockedAt===current.idle))return 'needs-progress';
    if(stopped())return 'stopped';
    const pending={id:makeId(),idle:current.idle,head:current.head,accepted:false};
    persist({pending}); // Persist before sending, including across a crash.
    await enqueue(pending.id,prompt);
    persist({pending:{...pending,accepted:true}});
    return 'queued';
  }
}

async function main([action='status',session=process.env.OPENCODE_SESSION_ID,cli=process.env.OPENCODE_CLI_PATH||'opencode']){
  if(!['install','tick','seed','status','stop','resume'].includes(action)||!/^ses_[a-zA-Z0-9]+$/.test(session??''))
    throw Error('Uso: continue-session.mjs install|tick|seed|status|stop|resume <ses_…> [ruta-cli]');
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  const base=resolve(root,git('rev-parse','--git-path',`migration-continuation/${session}`));
  const stop=base+'.stop', journal=base+'.json';
  mkdirSync(dirname(base),{recursive:true});
  if(action==='install'){
    if(process.platform!=='win32'||!existsSync(cli))throw Error('Instalar requiere Windows y la ruta de la CLI V2.');
    const task=`WildGuardiansMigration-${session}`, xmlPath=base+'.xml';
    const esc=value=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const user=execFileSync('whoami.exe',[],{encoding:'utf8'}).trim();
    const start=new Date(Date.now()+15000).toISOString().slice(0,19)+'Z';
    const params=`"${fileURLToPath(import.meta.url)}" tick ${session} "${resolve(cli)}"`;
    const xml=`<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
<Triggers><TimeTrigger><Repetition><Interval>PT1M</Interval></Repetition><StartBoundary>${start}</StartBoundary><Enabled>true</Enabled></TimeTrigger></Triggers>
<Principals><Principal id="User"><UserId>${esc(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT2M</ExecutionTimeLimit></Settings>
<Actions Context="User"><Exec><Command>${esc(process.execPath)}</Command><Arguments>${esc(params)}</Arguments><WorkingDirectory>${esc(root)}</WorkingDirectory></Exec></Actions></Task>`;
    writeFileSync(xmlPath,'\uFEFF'+xml,'utf16le');
    await exec('schtasks.exe',['/Create','/TN',task,'/XML',xmlPath,'/F'],{timeout:15000});
    console.log(`Tarea instalada: ${task}`);return;
  }
  const read=()=>existsSync(journal)?JSON.parse(readFileSync(journal,'utf8')):{};
  if(action==='status'){console.log(JSON.stringify({session,stopRequested:existsSync(stop),...read()}));return;}
  if(action==='stop'){writeFileSync(stop,'stop\n');return;}
  if(action==='resume'){if(existsSync(stop))unlinkSync(stop);return;}
  let state=read();
  const save=value=>{
    const temp=journal+'.tmp';writeFileSync(temp,JSON.stringify(value)+'\n');renameSync(temp,journal);state=value;
  };
  const api=async(method,path,body)=>{
    const args=['api',method,path];if(body)args.push('--data',JSON.stringify(body));
    const {stdout}=await exec(cli,args,{cwd:root,timeout:12000,windowsHide:true,maxBuffer:4*1024*1024});
    const {data}=JSON.parse(stdout);
    if(!data||typeof data!=='object')throw Error('Respuesta inválida de OpenCode');return data;
  };
  const normalize=path=>process.platform==='win32'?resolve(path).toLowerCase():resolve(path);
  const path=`/api/session/${session}`;
  let status;
  try{
    status=await tick({state,save,seed:action==='seed',stopped:()=>existsSync(stop),async inspect(){
      const info=await api('get',path);
      if(info.id!==session||typeof info.location?.directory!=='string'||normalize(info.location.directory)!==normalize(root))
        throw Error('La conversación no pertenece a este checkout');
       const [active,inbox,messages]=await Promise.all([api('get','/api/session/active'),api('get',path+'/inbox'),api('get',path+'/message?limit=8')]);
      if(!Array.isArray(inbox))throw Error('Bandeja de OpenCode inválida');
      return {branch:git('branch','--show-current'),head:git('rev-parse','HEAD'),outcome:info.outcome,idle:info.time?.idle??0,
         objective:readFileSync(join(root,'docs/guardian/MIGRATION-OBJECTIVE.md'),'utf8'),active:Object.hasOwn(active,session),inbox,...inspectRateLimits(messages,info)};
    },async enqueue(id,text){
      const receipt=await api('post',path+'/prompt',{id,text,delivery:'queue'});
      if(receipt.id!==id||receipt.sessionID!==session||receipt.delivery!=='queue')throw Error('Recibo de cola inválido');
    }});
  }catch(error){
    // Avoid writing the prompt or inherited credentials from child process errors.
    save({...state,status:'retry',lastCheck:new Date().toISOString(),error:error.code??error.name});throw Error('No se pudo comprobar/admitir el turno; el supervisor volverá a intentarlo.');
  }
  save({...state,status,lastCheck:new Date().toISOString(),error:null});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
