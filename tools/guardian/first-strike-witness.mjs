function sameBoundary(a,b){
 return !!a&&!!b&&a.version===b.version&&a.authorityEpoch===b.authorityEpoch&&
  a.nativeSession===b.nativeSession&&a.ticket===b.ticket&&a.effectiveTime===b.effectiveTime;
}

// Draw retains the prepared reference after retiming. Its execution epoch,
// not the reference's original time, identifies the acquired clock.
export function matchesFirstStrikeAdmission(draw,admission){
 return matchesRaidAdmission(draw,admission,27);
}

export function matchesRaidAdmission(draw,admission,kind){
 const ref=draw?.ref;
 return (kind===26||kind===27)&&ref?.kind===kind&&admission?.stage==='admission-result'&&admission.status==='committed'&&
  admission.actorId===`animal-${ref.actorId}`&&admission.requestSequence===ref.requestSequence&&
  sameBoundary(ref.worldBoundary,admission.preparedBoundary)&&
  admission.boundary?.authorityEpoch===ref.worldBoundary.authorityEpoch&&
  admission.boundary.nativeSession===ref.worldBoundary.nativeSession&&
  Number.isFinite(draw.executionEpoch)&&admission.boundary.effectiveTime===draw.executionEpoch;
}

export function firstStrikeTiming({draw,stages}){
 return raidAdmissionTiming({draw,stages},27);
}

export function raidAdmissionTiming({draw,stages},kind){
 const {dispatch,prepare,ready,admission}=raidAdmissionStages({draw,stages},kind);
 const acquired=admission.boundary.effectiveTime;
 return {
  dispatch:dispatch.elapsed,prepared:prepare.elapsed,ready:ready.elapsed,acquired,firstDraw:draw.elapsed,
  prepareToReadySeconds:ready.elapsed-prepare.elapsed,readyToAcquiredSeconds:acquired-ready.elapsed,
  prepareToReadyMs:ready.at-prepare.at,readyToResultMs:admission.at-ready.at,
 };
}

function raidAdmissionStages({draw,stages},kind){
 const admission=stages.find(row=>matchesRaidAdmission(draw,row,kind));
 if(!admission)throw Error(`No committed kind ${kind} matches the submitted execution clock`);
 const related=stages.filter(row=>row.actorId===admission.actorId&&row.requestSequence===admission.requestSequence);
 const ready=related.findLast(row=>row.stage==='ready'&&row.at<=admission.at&&sameBoundary(row.boundary,admission.preparedBoundary));
 const prepare=ready&&related.findLast(row=>row.stage==='prepare'&&row.at<=ready.at&&sameBoundary(row.boundary,admission.preparedBoundary));
 const dispatch=prepare&&related.findLast(row=>row.stage==='dispatch'&&row.at<=prepare.at);
 const ordered=[dispatch,prepare,ready,admission];
 if(ordered.some(row=>!Number.isFinite(row?.at)||!Number.isFinite(row?.elapsed))||
    ordered.some((row,i)=>i>0&&(row.at<ordered[i-1].at||row.elapsed<ordered[i-1].elapsed)))
  throw Error(`Missing or out-of-order kind ${kind} stage`);
 const acquired=admission.boundary.effectiveTime;
 if(acquired<ready.elapsed||acquired>admission.elapsed||!Number.isFinite(draw.elapsed)||draw.elapsed<acquired)
  throw Error(`Kind ${kind} execution lies outside its witnessed clocks`);
 return {dispatch,prepare,ready,admission};
}

const strikePreparationSteps=[
 ['request-received','authorityToSurface'],
 ['surface-entry','ordinaryPublicationLane'],
 ['source-applied','sourcePublication'],
 ['gate-owners-ready','gateOwners'],
 ['center-ready','centerGeometry'],
 ['publication-held','presentationHold'],
 ['terrain-ready','terrainSupport'],
 ['rig-ready','animalRig'],
 ['tickets-ready','pipelineTickets'],
 ['previous-frame-settled','previousFrame'],
 ['scene-recorded','sceneRecording'],
 ['packet-ready','packetRetention'],
];

export function firstStrikePreparation({draw,stages,surface}){
 const {prepare,ready}=raidAdmissionStages({draw,stages},27);
 const related=surface.filter(row=>row.actorId===draw.ref.actorId&&row.requestSequence===draw.ref.requestSequence&&
  sameBoundary(row.boundary,prepare.boundary));
 const expected=strikePreparationSteps.map(([stage])=>stage);
 const actual=related.map(row=>row.stage);
 if(actual.length!==expected.length||actual.some((stage,i)=>stage!==expected[i]))
  throw Error('Incomplete or ambiguous Strike27 Surface preparation');
 const marks=[prepare,...related,ready];
 if(marks.some((row,i)=>!Number.isFinite(row.at)||i>0&&row.at<marks[i-1].at)||
    related.some((row,i)=>!Number.isSafeInteger(row.sequence)||row.sequence<0||i>0&&row.sequence<related[i-1].sequence))
  throw Error('Out-of-order Strike27 Surface preparation');
 return {
  marks:related,
  wallMilliseconds:Object.fromEntries([...strikePreparationSteps.map(([,field],i)=>[field,marks[i+1].at-marks[i].at]),
   ['surfaceToAuthority',ready.at-related.at(-1).at]]),
 };
}
