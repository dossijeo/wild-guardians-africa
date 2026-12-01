// These interruptions belonged to the disposed world, not to saved gameplay.
export function resumeLoadedWorld(state,{hidden=false,preserveMenuPause=false}={}){
 state.pauses=state.pauses.filter(reason=>reason==='menu'?preserveMenuPause:!['hidden','context-lost','runtime-error'].includes(reason));
 if(hidden)state.pauses.push('hidden');
}
