// A mandatory hiring decision takes precedence over a deferred result.
export function renderResultAvailability({state,surfaces,openResult}){
 if(state.pauses.includes('hiring'))return null;
 if(state.result&&!state.tutorial.reading&&surfaces.shouldOpen('result'))openResult();
 return state.result&&surfaces.deferred.has('result')&&!surfaces.active?openResult:null;
}
