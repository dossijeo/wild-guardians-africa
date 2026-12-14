// Early startup and attachment must agree before the first publication.
// Native simulation with remote Draw publishes live state by default.
export function webGpuInfrastructureProfile({enabled,env={}}={}){
 if(typeof enabled!=='boolean'||!env||typeof env!=='object')throw TypeError('Invalid infrastructure profile');
 const setting=key=>{const value=env[key];if(value!==undefined&&!['true','false',''].includes(value))throw TypeError('Invalid infrastructure setting: '+key);return value;};
 const recovery=setting('VITE_HISTORICAL_PRESENTATION_RECOVERY'),events=setting('VITE_HISTORICAL_EVENT_BOUNDARIES'),far=setting('VITE_WEBGPU_FAR_VISUAL');
 if(!enabled)return Object.freeze({historicalRecovery:false,historicalEvents:false,farVisualQueries:false});
 if(recovery==='false'&&events==='true')throw Error('Historical events require temporal recovery');
 const nativeRemote=setting('VITE_WEBGPU_REMOTE_DRAW')==='true'&&setting('VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE')==='true';
 const historicalRecovery=recovery==='true'||events==='true'||(!nativeRemote&&recovery!=='false');
 return Object.freeze({historicalRecovery,historicalEvents:historicalRecovery&&events!=='false',farVisualQueries:far!=='false'});
}
