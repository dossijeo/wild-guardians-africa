// The early authority is configured before the presentation exists. Keep its
// capabilities explicit so a product bootstrap does not depend on QA URLs.
export function workerDiagnosticParams(params,dev){
 if(!(params instanceof URLSearchParams)||typeof dev!=='boolean')throw TypeError('Invalid worker diagnostics');
 return dev?new URLSearchParams(params):new URLSearchParams();
}

// A prepared authority already owns its snapshot and navigation state. Do not
// rebuild them in the presentation thread merely to attach a renderer.
export function selectPreparedAuthorityOptions(early,createOptions){
 if(typeof createOptions!=='function')throw TypeError('Invalid authority options factory');
 if(early==null)return createOptions();
 if(typeof early.snapshot!=='string')throw TypeError('Invalid prepared authority snapshot');
 return {snapshot:early.snapshot};
}

// The authority capability cannot be added when a replacement renderer is
// attached. Check it before either side is started with a different profile.
export function farVisualForPreparedAuthority({early=null,requested=false}={}){
 if(typeof requested!=='boolean')throw TypeError('Invalid far visual profile');
 if(early&&(early.farVisualQueries===true)!==requested)throw Error('Prepared authority far visual configuration changed');
 return requested;
}

export function earlyWorkerOptions({initial,freshNativeWorkerLifecycle=false,metadataOnlySpatial=false,guardianPlacement=false,presentationInputs=false,farVisualQueries=false,hudOnly=false,recoveryOptions={},diagnostics={},temporal=null}={}){
 if(!initial||typeof freshNativeWorkerLifecycle!=='boolean'||typeof metadataOnlySpatial!=='boolean'||typeof guardianPlacement!=='boolean'||typeof presentationInputs!=='boolean'||typeof farVisualQueries!=='boolean'||typeof hudOnly!=='boolean'||!recoveryOptions||!diagnostics)throw TypeError('Invalid early worker options');
 if(temporal!==null&&(!temporal||typeof temporal.recovery!=='boolean'||!temporal.terrainHistory||!temporal.presentation))throw TypeError('Invalid early temporal profile');
 const d=diagnostics,legacy=d.legacyPublications===true,compactViewAcks=d.viewAck===true||!legacy,maxBatchSteps=d.batchSteps??16,batchWindowSteps=d.batchWindow??(maxBatchSteps>1?2:1);
 if(!Number.isSafeInteger(maxBatchSteps)||maxBatchSteps<1||!Number.isSafeInteger(batchWindowSteps)||batchWindowSteps<1)throw TypeError('Invalid early worker batch options');
 const clientOptions={...initial,dynamicPhysics:true,authoredCenterTemplates:true,nativeAuthorityCheckpoints:true,farVisualQueries,checkpointRaidWaitsOnly:metadataOnlySpatial&&!d.pathTrace&&!d.doubleDecode,compactPresentationPaths:metadataOnlySpatial&&!d.pathTrace&&!d.doubleDecode,incrementalPublications:metadataOnlySpatial&&!legacy&&!d.pathTrace&&!d.doubleDecode,qaGuardianOrigin:!!d.guardianOrigin,guardianPlacement,qaPlantDelayMs:d.plantDelay?500:0,qaStructureDelayMs:d.structureDelay?500:0,shareSpeciesClips:!!d.sharedClips,shareSpeciesRigs:!!d.sharedRigs,shareAdmissionSource:!!d.sharedGlb,compactPhysicsPoses:!!d.activePoses||hudOnly&&metadataOnlySpatial&&!legacy&&!d.pathTrace&&!d.doubleDecode,captureHyenaDiagnostics:!(hudOnly&&metadataOnlySpatial&&!legacy&&!d.pathTrace&&!d.doubleDecode),diagnostics:!!d.enabled,compactViewAcks,compactPausedAcks:!legacy||!!d.compactPaused};
 const runtimeOptions={maxBatchSteps,batchWindowSteps,...recoveryOptions,qaPresentationInputs:!!d.causalInput,presentationInputs,startupSuspended:true,mainThreadProjection:metadataOnlySpatial&&!d.doubleDecode&&!d.pathTrace,diagnostics:!!d.enabled,coalescePublications:!!d.coalesce||!legacy,hudEntityDeltas:metadataOnlySpatial&&!d.doubleDecode&&!d.pathTrace&&!legacy,mainThreadHudOnly:hudOnly&&metadataOnlySpatial&&!d.doubleDecode&&!d.pathTrace&&!legacy,foldViews:compactViewAcks&&(!!d.foldView||!legacy),backgroundViews:compactViewAcks&&!legacy&&!d.orderedViews};
 if(freshNativeWorkerLifecycle)clientOptions.nativeWorkerLifecycle=true;
 if(temporal){clientOptions.terrainHistory=structuredClone(temporal.terrainHistory);if(temporal.presentation.product===true)clientOptions.observeWorldMotion=true;if(temporal.presentation.historicalEvents===true)clientOptions.captureHistoricalEvents=true;if(temporal.presentation.mudPresentation===true)clientOptions.mudPresentation=true;runtimeOptions.presentationTimeline=true;if(temporal.recovery)runtimeOptions.historicalRecovery=true;}
 return {clientOptions,runtimeOptions};
}
