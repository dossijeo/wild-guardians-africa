import {BIOME_IDS} from '../world/biome-ids.js';
import {regionalGroundRecipe,regionalWaterKey,riverGroundRecipe} from '../world/river-ground-recipe.js';
import {farTerrainResult,isFarTerrainRequest} from './far-visual-selection.js';
import {copyStop12Source,copyStop24Source,recoveredStoppedGateSamplesMatch} from "../world/native-stop24-task-recovery.js";
import {copyTask25HomeSource,copyTask25RemovalSource,stoppedCarryPublicationMatches,stoppedTaskRemovalPublicationMatches,sameTask25RecoverySource} from '../world/native-task25-home-recovery.js';
import {sameNativeIdleStrollAttestation} from '../world/native-idle-stroll.js';
import {sameNativeIdleCycleAttestation} from '../world/native-idle-cycle.js';
import {nativeInitialIdleRecoverySampleMatches,sameNativeInitialIdleBodyReference,sameNativeTaskCancellationSource} from '../world/native-initial-idle-body.js';
import {nativeInitialIdleRetainedState,nativeInitialIdleSavedState} from '../world/native-initial-idle-state.js';
import {nativeIdleStrollRestoreState,nativeIdleStrollShiftEnded} from '../world/native-idle-stroll-state.js';
import {nativeIdleCycleBodyState,nativeSettledIdleSourceMatches} from '../world/native-idle-cycle-body-source.js';
import {sameNativeRouteReference} from '../world/native-route-reference.js';
import {nativeTaskRequestMatchesStart} from '../world/native-task-request-reference.js';
import {nativeTaskActionProjectionMatches,sameNativeTaskActionAttestation} from '../world/native-task-action-attestation.js';
import {nativeTaskActionActor,nativeTaskActionRemainingDuration} from '../world/native-task-action-presentation.js';
import {nativeDeliveryProjectionMatches} from '../world/native-task-consequence.js';
import {nativeTaskSettlementProjectionMatches} from '../world/native-task-settlement.js';
import {sameNativeAnimalCropReference,samePendingAnimalCrop} from '../world/native-animal-crop-resource.js';
import {copyRecoveredEncounterPose,centerRuinApproachEndpoint,centerRuinHomeEndpoint,solidWallRuinHomeEndpoint,copyNativeRecoveryGroup,copyPendingGateApproachRecovery,matchesNativeGateRuinRoute,matchesNativeWorkerEndpointPose,matchesRecoveredCropWaveFinishedBodies,matchesRecoveredFlightGateOpenings,matchesRecoveredGateOpenings,matchesRecoveredRuinMotorSamples,nativeAnimalApproachEndpoint,nativeFarmRecoveryAtEndpoint,nativeIdleCycleRecoveryPhaseMatches,nativeNightHomeEndpoint,nativeNightHomeExecutionAtEndpoint,nativeOrdinaryRecoveryKinds,nativeRaidFlightApproachEndpoint,nativeRefugeApproachEndpoint,nativeRecoveryGates,nativeRecoverySequence,nativeWorkerRouteRecoveryProfile,recoveredCropWaveFinishedBodies,recoveredRepairWorkerAction,samePendingFlightRecovery,sameRecoveredEncounter,matchesStationaryCropWaveRecovery,woundedHomeExecutionAtEndpoint} from '../world/native-worker-route-recovery.js';
import {nativeHomeRequestContinuesIdleCycle,sameNativeHomeRequestReference} from '../world/native-home-request-reference.js';
import {copyPendingGateMotion,matchesPendingGateDraw,pendingGateDrawSample} from '../world/native-gate-motion-resources.js';
import {nativeClockResourceEnd} from '../rendering/native-clock-resource-end.js';
import {sameNativeHomeArrivalAttestation} from '../world/native-home-arrival.js';
import {sameNativeHomeRouteAttestation} from '../world/native-home-route.js';
import {nativeEncounterCheckpointActors} from './native-encounter-checkpoint.js';
import {validateNightGateClosing} from './native-authority-checkpoint.js';
import {nativeWorldBoundaryCovers,sameNativeWorldBoundary} from '../world/native-world-boundary.js';
import {fixedGateProxies,spatialStructureBarriers} from '../world/wild-engine/spatial-wall-bridge.js';
import {barrierRuinAnimalMotion,nativeBarrierRemovalOwners,sameNativeBarrierAdditionReference} from '../world/native-barrier-addition.js';
import {spatialShieldFootprint} from '../world/wild-engine/spatial-shield-mirror.js';
import {sortSpatialPolygonOwners} from '../world/wild-engine/spatial-polygon-owners.js';
import {copyNativeVillageFoundation} from '../world/native-village-foundation.js';
import {sameNativeShieldWorld} from '../world/native-shield-world.js';
import {shieldExpiryRequiresSubmission} from '../world/native-shield-workday.js';
import {sameNativeFarmArrivalRouteAttestation,sameNativeFarmArrivalRouteReference} from '../world/native-farm-arrival-route.js';
import {copyRecoveredWallRepair,recoveredWallRepairDeclaration,recoveredWallRepairProjectionMatches,recoveredWallRepairSampleMatches,restoredWallRepairReference} from '../world/restored-wall-repair-reference.js';
import {BALANCE} from './balance.js';
import {centerFootprint} from '../world/centers.js';
import {gateScale,isActiveGateMechanism,isFrozenGateCollapse,isFixedGate,nativeGateModelId,validGateOpening} from '../world/gate-passages.js';
import {createHistoricalEventBoundaryCapture} from './historical-event-boundaries.js';
import {floorFloat32 as recoveryFloorFloat32} from '../float32-time.js';
import {coldRefugeWallCommitted,copyPendingWorkerRecovery,pendingWorkerRecoveryMatches,samePendingWorkerRecovery,shelteredWorkerWorld} from '../world/native-pending-worker-recovery.js';
import {RECOVERY_EXIT_SECONDS,flightRecoveryHomeCurrent,woundedHomeSourceCurrent} from './worker-recovery.js';
import {createNativeIntentControlCohort} from './native-intent-control-cohort.js';
import {createNativeResourcePreparationConnection} from './native-resource-preparation-connection.js';
import {createNativeIntentProduction} from './native-intent-production.js';
import {createSpatialDynamicBodies} from '../world/wild-engine/spatial-dynamic-bodies.js';
import {createSpatialGateIntents} from '../world/wild-engine/spatial-gate-intents.js';
import {WORKER_SPATIAL_PROFILE,usesInlandRiverTerrain,usesWadingWorkerTerrain} from '../world/wild-engine/spatial-movement-profiles.js';
import {createTutorialGuideRevision} from './tutorial-guide-revision.js';
import {captureMudInputs} from './mud-terrain-input.js';
import {captureSpatialFarState} from '../world/wild-engine/spatial-far-state.js';
import {observeSettlements} from './settlement-observers.js';
import {createPresentationLifecycleJournal} from './presentation-lifecycle.js';
import {deserialize} from '../persistence/snapshots.js';
import {serializeConfirmedState,serializeConfirmedPresentationState,prepareConfirmedStateTransport,deserializeConfirmedState,confirmedStateSaveAvailable} from './confirmed-live-state.js';
import {encodePhysicsCheckpoint} from './physics-checkpoint-codec.js';
import {pausedAuthorityQuiescent} from './paused-authority-quiescence.js';
import {sameConfirmedRecoveryState} from './authority-recovery-publication.js';
import {addClockTime,prepareNativeStationaryTaskConsequence,prepareNativeRuinedWallRepair,projectNativeRuinedWallRepair,advanceReal,canCertifyLoopResidue,cast,previewSpell,spellRadius,previewVillage,plant,projectNewPlant,PlantPlacementError,validatePlant,validatePlantPurchase,harvest,requestRepair,validateHarvest,validateRepair,hire,hireAdditional,validateHire,validateHireAdditional,openInitialHiring,wallCapacity,previewWallChain,buildWallChain,commitStructurePlacement,prepareStructurePlacement,coincidentRuins,StructurePlacementError,observeGameEvents,pause,removeWall,resume,bless,continuePostgame} from './game.js';
import {previewBlessing} from './blessings.js';
import {AWAKENINGS} from './awakening-config.js';
import {awakeningState} from './awakenings.js';
import {collapseThreshold,WALL_COLLAPSE_SECONDS,isRuinedSolidRepairTarget,operational,permission} from './rules.js';
import {ensurePurchaseBudget,RESERVE_MESSAGE} from './budget.js';
import {createSpatialGameSession} from '../world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement,SpatialChunkUnavailable} from '../world/wild-engine/spatial-navigation-movement.js';
import {createEventDrivenTaskPlanner} from '../world/wild-engine/spatial-intent-bridge.js';
import {captureRaidWaitBindings,restoreRaidWaitBindings} from './raid-wait-handoff.js';
import {addRaidCorridorChunks,raidEntryChunks,raidResidentDemand,MAX_COLD_RAID_CHUNK_BATCH} from '../world/raid-entry-residency.js';
import {copyNativeCenterPlacement} from '../world/native-center-placement.js';
import {workerChunkDemand} from '../world/worker-chunk-residency.js';
import {plantTouchTarget} from './plant-touch-target.js';
import {syncTutorialActionPause} from '../tutorial/action-pause.js';
import {tutorialHandTarget} from '../tutorial/tutorial-hand-target.js';
import {createWorkerTutorial} from './worker-tutorial.js';
import {dueCinematicAct,finishCinematicAct} from '../app/campaign-cinematics.js';
import {reserveEvent,settleEvent,disableMicroEconomy,trackIncome,microState,validateMicroState} from '../microevents/economy.js';
import {centerRuinAnimalOwners,matchesCenterRuinCommit,sameCenter} from '../world/native-center-ruin-source.js';
import {captureShiftReturns,declareShiftReturns,nativeGateFlightLayout,nativeFarmFlightUsesBirthCut,nativeDamagedGateTarget,nativeGateCenterSuccessor,nativeGateCollapseSuccessor,shelteredGateCenterApproachSubject,assignRaidTarget,targetFor,canAttackCrop,centerSurvivesStrikes,nativeCenterAttackCohort,nativeCenterCollapseImpact,nativeCenterCollapseSite,nativeLiveCenterAttackSite,nativeLiveCenterRaidCanArm,nativeShelteredCenterActor,nativePendingClosedGateApproachMatches,nativeShelteredCropRaid,nativeShelteredPressureWave,nativeRuinedPressureWave,nativeDesertShelteredCenterRaid,nativeCropCohortCurrent,nativeCropRouteSubject,nativePressureWaveMembers,nativeRetreatSubject,nativeInlandCenterBiome,nativeSingleCenterNight,returningFromShift,recordReturnFlight,nativeRaidFlightWorker,nativeMovingHomeCenterRaid,nativeMovingHomeCropRaid,nativeWaveCenterCollapseImpact,savedMovingHomeFlightRetreat,savedRaidStrike,shelteredGateStrikeSubject,shelteredGateApproachSubject,shelteredGateRetreatSubject} from './raids.js';
import {nativeNeighborStrikeAfterSolidWall,nativePalisadeApproachAfterSolidWall,nativePalisadeGateImpact,nativePalisadeTerminalGate} from './raids.js';
import {nativeProtectedCropCheckpoint,finishUnknownRetreat,RETREAT_SEARCH_SECONDS} from './raids.js';
import {copyExpiredShieldStrike,expiredShieldStrikeSubject,validateExpiredShieldStrike} from './expired-shield-strike-checkpoint.js';
import {nativeCropWaveCheckpoint,validateNativeCropWaveCheckpoint,waveWithoutActiveCenter} from './native-crop-wave-checkpoint.js';
import {enqueueWait,occupiedEligibleGroup} from './raid-contention.js';
import {prepareVillageIsolated,applyVillageIsolatedPlan,previewVillageIsolated} from './isolated-village-preflight.js';
import {observePathMotion} from './locomotion.js';
import {captureMotionPeers} from './worker-motion-peers.js';
import {createPresentationWorkerHeadings} from './presentation-worker-headings.js';
import {captureWorldMotion} from './worker-world-motion.js';
import {workerPhysicsActivity} from './worker-physics-activity.js';
import {queryGuardianOrigin,queryGuardianTutorialOrigin} from './guardian-origin-query.js';
import {guardianImpactTime} from './guardian-timing.js';
import {copyRecoveredGuardianFall,sameGuardianPendingRequest,sameRecoveredGuardianFall} from '../world/native-guardian-fall-recovery.js';
import {hasRaidFootprint} from './raid-wave-profile.js';
import {nativeDesertRefugeLayout,recoveredFlightImpactMatches,sameCheckpointGateOpenings,validateRefugeReturnState} from '../world/native-refuge-return.js';
import {GATE_MOVE_SECONDS} from './gates.js';
import {PROFILES,contractExpired} from './workforce.js';
import {captureNativeRaidFlightCheckpoint,nativeRaidFlightCheckpointActors,nativeRaidFlightCheckpointLayout,nativeRaidFlightGateSuccessor} from './native-raid-flight-checkpoint.js';
import {createNativeFarmBirthContact} from './native-farm-birth-contact.js';
import {validateNativeCivilFarmGateCheckpoint} from './native-civil-farm-gate-checkpoint.js';
import {validateNativeCivilFarmReturnCheckpoint} from './native-civil-farm-return-checkpoint.js';

export function parseSimulationChunkKey(key){
 if(typeof key!=='string'||!/^(-?\d+),(-?\d+)$/.test(key))throw TypeError('Invalid chunk key');
 const coords=key.split(',').map(Number);if(coords.some(n=>!Number.isInteger(n)||n<-2147483648||n>2147483647)||coords.join(',')!==key)throw TypeError('Invalid chunk coordinates');return coords;
}

// Owns the game state and a native world inside the simulation worker. Chunk
// residency is explicit: callers must provide the confirmed simulation demand.
export const authoritySnapshotFields=Symbol('authoritySnapshotFields');
function nativeCenterCheckpointSite(state,animal,flightWorker=null){
 if(nativeShelteredCenterActor(state,animal))return state.structures[0];
 if(!nativeDesertRefugeLayout(state)||state.raid?.daytime!==true||state.raid.animals.length!==1||
    state.raid.animals[0]!==animal||!hasRaidFootprint(animal)||state.workers.length!==1||
    !nativeCenterAttackCohort(state,flightWorker))return null;
 const centers=state.structures.filter(structure=>structure.kind==='center');
 if(animal.targetId)return centers.find(center=>center.id===animal.targetId);
 const spawn=state.events.findLast(event=>event.type==='RaidSpawned');
 if(spawn?.raidFacts?.id!==state.raid.id)return null;
 const hit=state.events.findLast(event=>event.type==='StructureHit'&&event.animalId===animal.id&&
   event.structureHit?.kind==='center'&&event.simulationTime>=spawn.simulationTime);
 if(centers.length>1&&!state.events.some(event=>event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&
   event.targetId===hit?.targetId&&event.simulationTime===hit?.simulationTime&&
   event.presentation?.target?.kind==='center'&&event.presentation.shield===null))return null;
 return centers.find(center=>center.id===hit?.targetId);
}
function shelteredCenterApproach(state){
 const animal=state.raid?.animals[0];
 if(shelteredGateCenterApproachSubject(state,animal,{allowCollapsing:true}))return animal;
 if(!nativeCenterCheckpointSite(state,animal)||!['entering','walking'].includes(animal.status)||
    nativeCropRouteSubject(state,animal)?.purpose!=='center')return null;
 return animal;
}
function shelteredCenterStrike(state){
 const animal=state.raid?.animals[0];
 if(!nativeCenterCheckpointSite(state,animal)||nativeCropRouteSubject(state,animal)?.purpose!=='center'||
    !savedRaidStrike(animal))return null;
 return animal;
}
function shelteredCenterRetreat(state){
 const [animal]=state.raid?.animals??[],center=nativeCenterCheckpointSite(state,animal);
 const intact=center?.status==='intact'&&operational(center)&&animal?.hitsRemaining===0;
 const collapse=center?.status==='collapsing'&&center.hp>0&&center.collapseRemaining>0;
 if((!intact&&!collapse&&(center?.status!=='ruined'||center.hp!==0))||
    !nativeRetreatSubject(state,animal))return null;
 return animal;
}
function shelteredCropCheckpointAnimal(state,daytimeRefuge=false){
 const [animal]=state.raid?.animals??[];
 const savannaDay=daytimeRefuge&&state.biome==='sabana'&&state.raid?.daytime===true&&state.workers.length===1;
 const supported=nativeShelteredCropRaid(state,animal)||savannaDay&&hasRaidFootprint(animal);
 const protectedCrop=nativeProtectedCropCheckpoint(state,animal);
 if(!supported||state.raid.animals.length!==1||
    state.workers.some(worker=>(worker.status!=='home'&&!returningFromShift(state,worker))||worker.hits!==0||worker.incapacitated)||
    (savannaDay&&state.structures.length!==1)||!operational(state.structures[0])||animal.approachShieldId&&!protectedCrop)return null;
 if(animal.status==='retreating'){
  const spawn=state.events.findLast(event=>event.type==='RaidSpawned');
  return spawn?.raidFacts?.id===state.raid.id&&nativeRetreatSubject(state,animal)&&state.events.some(event=>
    event.type==='AnimalLogicalHit'&&event.attackId===animal.attackId&&event.targetId?.startsWith('plant-')&&
    event.simulationTime>=spawn.simulationTime)?animal:null;
 }
 const subject=protectedCrop??nativeCropRouteSubject(state,animal);
 const restorable=['entering','walking'].includes(animal.status)||savedRaidStrike(animal);
 return restorable&&subject?.target.id.startsWith('plant-')?animal:null;
}

// Only rounding excess within a conservative floating-point bound can be normalized.
export function boundedAdvanceInput(consumed,requested){
 if(!Number.isFinite(consumed)||!Number.isFinite(requested)||consumed<0||requested<=0)return null;
 if(consumed<=requested)return consumed;
 const tolerance=64*Number.EPSILON*requested;
 return consumed-requested<=tolerance?requested:null;
}
function committedInputReceipt(command,receipt,game){
 if(!receipt?.known||!receipt.visited||(command.steps??1)!==1)return {};
 const consumed=boundedAdvanceInput(receipt.seconds,command.seconds);
 if(consumed===null||(!receipt.complete&&consumed>=command.seconds))return {};
 const result={inputSecondsConsumed:receipt.complete?command.seconds:consumed};
 const remainder=command.seconds-consumed;
 const residue=(receipt.loopResidue??0)+(receipt.civilPartialCertified?receipt.innerResidue:0);
 if(consumed>0&&!receipt.complete&&residue>0&&residue<=1e-9&&
    remainder>0&&remainder<=1e-9&&
    Math.abs(remainder-residue)<=64*Number.EPSILON*command.seconds&&
    canCertifyLoopResidue(game))result.inputStopReason='loop-residue';
 return result;
}
// Only the one real no-draw Home retirement followed by a fully synchronous continuation.
export function canCertifyCivilHomeAdvance(receipt,stopped,game){
 if(!receipt||receipt.known!==false||receipt.preAdvanceWait===true||!receipt.civilHomeComplete||
    receipt.advanceEntries!==2||stopped||game.pauses.length||game.result||game.raid)return false;
 if(receipt.complete===true)return true;
 return receipt.finalTickComplete===true&&receipt.residueSafe===true&&
   receipt.innerResidue>0&&receipt.innerResidue<=1e-9&&canCertifyLoopResidue(game);
}
export function createSimulationAuthority(module,snapshot,chunkKeys,{presentation='draw',nativeWorkerLifecycle=false,qualifyFarmFlee=false,qualifyAnimalCrop=false,qualifyRaidEncounter=false,recoverEncounterLoss=false,qualifyShieldExpiry=false,qualifyRunningShield=false,nativeBootstrap=null,raidWaitBindings=null,navigationView=null,compactViewAcks=false,compactPausedAcks=false,compactPhysicsPoses=false,checkpointRaidWaitsOnly=false,compactPresentationPaths=false,prepareTransportSnapshots=false,pausedAuthorityRecovery=false,runningAuthorityRecovery=false,beforeNativeProductionDispatch=null,observeWorldMotion=false,captureHistoricalEvents=false,captureHyenaDiagnostics=true,presentationWorkerHeadingSeed=null,restoringPhysics=false,mudPresentation=false,retainTerrainHistory=false,onTerrainChunk=null,onNativeIntentControlError=null,getTerrainManifest=null,prepareNativeTerrainResources=null,advanceDrawClock=null}={}){
  if(presentation!=='draw'&&(presentation!=='none'||nativeWorkerLifecycle!==true))throw TypeError('Expected a native authority for simulation without presentation');
  if(onNativeIntentControlError!==null&&typeof onNativeIntentControlError!=='function')throw TypeError('Invalid native intent control error handler');
  if(getTerrainManifest!==null&&typeof getTerrainManifest!=='function')throw TypeError('Invalid native terrain manifest provider');
  if(prepareNativeTerrainResources!==null&&typeof prepareNativeTerrainResources!=='function')throw TypeError('Invalid native terrain preparation');
  if(typeof nativeWorkerLifecycle!=='boolean')throw TypeError('Invalid native worker lifecycle option');
 if(!(module instanceof WebAssembly.Module)||typeof snapshot!=='string'||!Array.isArray(chunkKeys)||new Set(chunkKeys).size!==chunkKeys.length||typeof checkpointRaidWaitsOnly!=='boolean'||typeof compactPresentationPaths!=='boolean'||typeof prepareTransportSnapshots!=='boolean'||typeof pausedAuthorityRecovery!=='boolean'||typeof runningAuthorityRecovery!=='boolean'||typeof observeWorldMotion!=='boolean'||typeof captureHistoricalEvents!=='boolean'||typeof captureHyenaDiagnostics!=='boolean'||typeof mudPresentation!=='boolean'||typeof retainTerrainHistory!=='boolean'||onTerrainChunk!==null&&typeof onTerrainChunk!=='function')throw TypeError('Invalid simulation authority initialization');
 for(const key of chunkKeys)parseSimulationChunkKey(key);
 const tutorialGuideTracker=createTutorialGuideRevision(),game=(restoringPhysics?deserializeConfirmedState:deserialize)(snapshot),loaded=new Map(),savedWaitBindings=game.workerRaidWaitBindings??null,presentationHeadings=presentationWorkerHeadingSeed===null?null:createPresentationWorkerHeadings(presentationWorkerHeadingSeed,{initialWorkerIds:game.workers.map(worker=>worker.id)});const savedCheckpoint=game.workerNativeAuthorityCheckpoint,savedEncounter=savedCheckpoint?.encounter;delete game.workerRaidWaitBindings;delete game.workerPhysicsCheckpoint;delete game.workerNativeAuthorityCheckpoint;let session,stopTasks,stopWorld,stopEvents,stopSettlements,physics=null,physicsInitializing=false,tutorial=null,closed=false,sequence=0,events=[],settlements=[],trackMicroIncome=false,trackedActor=null,trackMotionPeers=false,trackWorldMotion=observeWorldMotion,stopMotion=null,motionSegments=null,terrainGeneration=0,reportedTerrainGeneration=0;
  let guardianMetadata=null,guardianMetadataFailure=null,guardianTerrainEpoch=null,guardianTerrainManifest=null,activeHistoricalCapture=null;
  let nativeIntentControl=null;
  let nativeResourcePreparation=null;
  let pendingNativeWorldResources=[],stoppedTaskProjectionUnpublished=false,publishedNightHomeEndpoint=null;
  let nightHomeAdvance=null,nightHomeLoss=null,gatedRefugeHold=null;
  let publishedElapsed=game.elapsed,pausedRecoveryEnabled=pausedAuthorityRecovery,pausedRecovery=null,runningRecoveryTopology=null;
  let publishedGameSequence=null,publishedPauses=[];
  let cropWaveSubmissionLoss=null,waveAdvance=null;
  let taskLossPublication=null;
  let nativeBodies=null,nativeProduction=null,nativeBirthRevision=null,nativeBirthsPending=false,gateBindings=null;
  let deferredCarrySpawn=null,carryRaidAdvance=null,carryRaidLoss=null;
  let repairFlightProposal=null;
  const acquiredRuinedWallRepairs=new Map();
  let liveCenterClockArmed=false;
  const ordinaryRaidFlight=nativeWorkerLifecycle&&(game.biome==='sabana'||game.biome==='desierto');
  const mixedFlight=ordinaryRaidFlight||qualifyFarmFlee&&qualifyAnimalCrop;
  const nativeEncounter=ordinaryRaidFlight&&game.biome==='desierto'||qualifyFarmFlee&&qualifyAnimalCrop&&qualifyRaidEncounter;
  const nativeMarkers=new Set(['native-idle','pending-idle-resources','native-idle-stroll','pending-stroll-resources','native-home','pending-home-resources','native-task','pending-resources','native-action','pending-action-resources','pending-farm-arrival-resources','native-farm-arrival','native-farm-arrival-held','native-delivery','pending-delivery-resources']);
  const nativeRestoration=game.workers.some(worker=>nativeMarkers.has(worker.nativeRouteAdmission));
  const nativeGateOwners=game.structures.filter(isActiveGateMechanism);
  const savedWorkerLifecycle=savedCheckpoint?.workerLifecycle;
  if(savedWorkerLifecycle!==undefined&&(savedWorkerLifecycle!==1||![3,4].includes(savedCheckpoint.version)||
    !nativeWorkerLifecycle||nativeBootstrap?.version!==savedCheckpoint.version||restoringPhysics&&!savedCheckpoint.cropWave))
   throw Error('Invalid native worker lifecycle restoration');
  const encounterAtLoad=!!savedEncounter&&nativeEncounter;
  const savedRefuge=savedCheckpoint?.refugeReturn;
  const savedFlightMarker=savedCheckpoint?.raidFlight;
  const shiftHomes=savedCheckpoint?.shiftReturns!==undefined?declareShiftReturns(game,savedCheckpoint.shiftReturns,{disk:true}):[];
  if(savedFlightMarker!==undefined&&(savedWorkerLifecycle!==1||savedRefuge!==undefined||savedEncounter))
   throw Error('Saved native raid flight has another owner');
  const savedFlight=savedFlightMarker===undefined?null:nativeRaidFlightCheckpointActors(game,savedFlightMarker);
  const savedCivilFarmGate=savedCheckpoint?.civilFarmGate;
  if(savedCivilFarmGate!==undefined&&(savedWorkerLifecycle!==1||savedFlight||savedRefuge!==undefined||savedEncounter||restoringPhysics||
     savedCheckpoint.cropWave!==undefined||savedCheckpoint.nightGateClosing!==undefined))
   throw Error('Saved civil Farm gate has another owner');
  const civilGateCut=savedCivilFarmGate===undefined?null:validateNativeCivilFarmGateCheckpoint(game,savedCivilFarmGate);
  const savedCivilFarmReturn=savedCheckpoint?.civilFarmReturn;
  if(savedCivilFarmReturn!==undefined&&(savedWorkerLifecycle!==1||savedFlight||savedRefuge!==undefined||savedEncounter||
     restoringPhysics||civilGateCut||savedCheckpoint.cropWave!==undefined||savedCheckpoint.nightGateClosing!==undefined||
     savedCheckpoint.expiredShieldStrike!==undefined))
   throw Error('Saved civil Farm return has another owner');
  const civilReturnCut=savedCivilFarmReturn===undefined?null:validateNativeCivilFarmReturnCheckpoint(game,savedCivilFarmReturn);
  const restoredHomesAtSavedCut=new Map(savedWorkerLifecycle===1&&!game.raid&&!savedFlight?
   game.workers.filter(worker=>worker.nativeRouteAdmission==='native-home'&&worker.status==='returning').map(worker=>[worker,'returning']):[]);
  if(savedFlight?.marker.version===4)restoredHomesAtSavedCut.set(savedFlight.worker,'fleeing');
  let restoringFarmFlight=!!savedFlight?.marker.farmStop;
  let restoringCivilFarm=!!(civilGateCut||civilReturnCut);
  let restoringFarmBirth=savedEncounter?.version>=6;
  // An encounter checkpoint names the worker and any animal explicitly. It
  // must be restored by that owner instead of a generic sheltered route.
  const savedCivilLifecycle=savedWorkerLifecycle===1&&!savedEncounter&&savedCheckpoint?.cropWave===undefined;
  const savedExpiredShield=savedCheckpoint?.expiredShieldStrike===undefined?null:
   validateExpiredShieldStrike(game,savedCheckpoint.expiredShieldStrike,savedCheckpoint.spatialState);
  if(savedExpiredShield&&(!savedCivilLifecycle||savedFlight||savedRefuge!==undefined||restoringPhysics))
   throw Error('Expired Shield strike requires a sheltered native checkpoint');
  const savedCrop=savedExpiredShield?game.raid.animals[0]:
   savedCivilLifecycle?shelteredCropCheckpointAnimal(game,savedRefuge!==undefined):null;
  const savedGateRetreatSite=savedCivilLifecycle&&shelteredGateRetreatSubject(game,game.raid?.animals[0]);
  const savedGateRetreat=savedGateRetreatSite?game.raid.animals[0]:null;
  const savedTerminalGate=savedGateRetreat&&nativePalisadeTerminalGate(game,savedGateRetreat);
  const savedRetreat=savedCivilLifecycle?(savedFlight?.marker.retreat?savedFlight.animal:null)??shelteredCenterRetreat(game)??savedGateRetreat??(savedCrop?.status==='retreating'?savedCrop:null):null;
  if(savedRetreat&&!savedRetreat.path?.length)throw Error('Saved native Retreat has no restorable corridor');
  const savedGateApproach=savedCivilLifecycle&&shelteredGateApproachSubject(game,game.raid?.animals[0])?game.raid.animals[0]:null;
  const savedApproach=savedCivilLifecycle&&!savedRetreat?(!savedFlight?.marker.strike?savedFlight?.animal:null)??shelteredCenterApproach(game)??savedGateApproach??(['entering','walking'].includes(savedCrop?.status)?savedCrop:null):null;
  const savedApproachPath=savedApproach?.path;
  if(savedApproach&&!savedApproachPath?.length)throw Error('Saved native approach has no restorable corridor');
  if(savedApproach){
   const endpoint=savedApproachPath.at(-1);
   if(endpoint.x!==Math.fround(savedApproach.approach.x)||endpoint.z!==Math.fround(savedApproach.approach.z))
    throw Error('Saved native approach corridor ends at another site');
  }
  const savedGateStrike=savedCivilLifecycle&&shelteredGateStrikeSubject(game,game.raid?.animals[0])?game.raid.animals[0]:null;
  const savedStrike=savedCivilLifecycle?(savedFlight?.marker.strike?savedFlight.animal:null)??shelteredCenterStrike(game)??savedGateStrike??(savedCrop?.status==='attacking'?savedCrop:null):null;
  const savedRaidRoute=savedRetreat??savedApproach;
  const savedGateCenter=savedApproach&&shelteredGateCenterApproachSubject(game,savedApproach,{allowCollapsing:true});
  const savedPalisadeSuccessor=savedGateApproach&&nativeGateCollapseSuccessor(game,savedGateApproach);
  const savedGateCollapse=savedFlight?.gateCollapseSite??(savedGateCenter?.gate.status==='collapsing'?savedGateCenter:null)??
    (savedPalisadeSuccessor?.target?savedPalisadeSuccessor:null);
  const savedRaidAnimal=savedRaidRoute??savedStrike;
  const guardianImpacts=new Map(),guardianExits=new WeakMap();
  const coldCropWave=savedCheckpoint?.cropWave;
  if(coldCropWave!==undefined){
   if(savedWorkerLifecycle!==1||savedEncounter||savedFlightMarker!==undefined||savedRefuge!==undefined||restoringPhysics!==coldCropWave.actors.some(a=>a.mode==='grounded'))
    throw Error('Saved native crop wave requires a native worker lifecycle checkpoint');
   validateNativeCropWaveCheckpoint(coldCropWave,game);
  }
  const legacyCropWave=!savedCheckpoint&&!nativeBootstrap&&!restoringPhysics&&nativeWorkerLifecycle&&qualifyAnimalCrop&&
   nativeShelteredPressureWave(game)&&game.raid.animals.every(animal=>{
    const endpoint=animal.path?.at(-1),subject=nativeCropRouteSubject(game,animal);
    return ['entering','walking'].includes(animal.status)&&subject&&endpoint&&
     endpoint.x===Math.fround(animal.approach.x)&&endpoint.z===Math.fround(animal.approach.z);
   });
  const savedCropWave=coldCropWave||legacyCropWave?game.raid.animals:null;
  const waitingForNextWave=coldCropWave?.version===3;
  const savedPendingRetreats=new Set(coldCropWave?.pendingRetreats);
  const savedPrograms=new Map(coldCropWave?.actors.map(row=>[row.id,row]));
  // A strike already owes a timed game effect. Locomotion only owns a
  // destination. Let ordinary admission resolve the current traffic instead
  // of forcing all former routes to be free at the saved instant.
  const savedWaveOrder=coldCropWave?.acquired?.filter(id=>presentation!=='none'||savedPrograms.get(id).mode==='strike')??
   coldCropWave?.actors.filter(({id})=>!savedPendingRetreats.has(id)).map(row=>row.id);
  let activeCropWave=savedCropWave,liveCropWaveTerrain=[];
  let restoringWave=!!coldCropWave&&!waitingForNextWave&&(coldCropWave.version>=4||waveWithoutActiveCenter(game));
  if(savedRaidAnimal&&game.raid.daytime&&game.workers.length&&savedRefuge===undefined&&!savedFlight)
   throw Error('Saved daytime native raid has no refuge return');
  if(savedRefuge!==undefined&&(!savedRaidAnimal||savedCheckpoint.workerLifecycle!==1||savedEncounter))
   throw Error('Native refuge return has no restorable animal');
  const confirmedRefuge=savedRefuge===undefined?null:validateRefugeReturnState(game,savedRefuge);
  const savedNightGateClosing=savedCheckpoint?.nightGateClosing;
  if(savedNightGateClosing!==undefined&&(savedWorkerLifecycle!==1||savedEncounter||savedRefuge!==undefined||savedFlight||coldCropWave||restoringPhysics))
   throw Error('Night gate closing has another checkpoint owner');
  const confirmedNightGateClosing=savedNightGateClosing===undefined?null:validateNightGateClosing(game,savedNightGateClosing);
  let restoringShelteredMotors=confirmedNightGateClosing??(confirmedRefuge?.motors?confirmedRefuge:null),gateMotionAdvance=null,gateMotionLoss=null;
  if(restoringShelteredMotors&&!savedRaidRoute)throw Error('Saved sheltered motors require a moving animal corridor');
  // Home19 and Dawn can both leave the authority without a live body. Restore
  // its clock and registry before the next raid or hiring request is emitted.
  const inactiveNativeRoster=nativeWorkerLifecycle&&
    (game.biome==='desierto'||usesInlandRiverTerrain(game.biome)||usesWadingWorkerTerrain(game.biome))&&!restoringPhysics&&
    (game.workers.length===0||savedWorkerLifecycle===1&&game.workers.every(worker=>worker.status==='home'));
  const collapsingLeaf=gate=>gate.status==='collapsing'&&Number.isFinite(gate.hp)&&gate.hp>=0&&gate.hp<=collapseThreshold(gate)+1e-9&&
    Number.isFinite(gate.collapseRemaining)&&gate.collapseRemaining>0&&gate.collapseRemaining<=WALL_COLLAPSE_SECONDS;
  const nativeRosterSupported=!savedEncounter&&(nativeRestoration||inactiveNativeRoster||savedFlight||savedCropWave||shiftHomes.length>0)&&
    (!game.raid||savedRaidAnimal||savedCropWave)&&nativeGateOwners.every(gate=>gate.kind==='wall'&&
      Number.isFinite(gate.maxHp)&&gate.hp<=gate.maxHp&&nativeGateModelId(gate.material)&&
      (gate.status==='intact'&&gate.hp>0||collapsingLeaf(gate)&&isFrozenGateCollapse(gate)&&
        (savedCropWave||gate===savedGateCollapse?.gate||gate===savedTerminalGate)))&&
    game.workers.every(worker=>nativeMarkers.has(worker.nativeRouteAdmission)||worker.status==='home'||worker===savedFlight?.worker||shiftHomes.includes(worker));
 if(nativeWorkerLifecycle&&!nativeRosterSupported&&!encounterAtLoad)throw Error('Native worker lifecycle cannot bootstrap this roster');
 try{
  function withVisualGround(data,proposed=null){
   const bedKey=regionalWaterKey(game.biome);
   if(bedKey&&data.water?.length)return {...data,[bedKey]:regionalGroundRecipe(proposed??session.core.terrainState(),data.cx,data.cz,BIOME_IDS[game.biome])};
   if(game.biome==='gran-rio')return {...data,riverGround:riverGroundRecipe(proposed??session.core.terrainState(),data.cx,data.cz)};
   if(mudPresentation&&session.field.c.biome==='mangrove')return {...data,mudInputs:{...captureMudInputs(session.field,data.cx,data.cz,data.terrain.positions),terrainState:session.core.terrainState()}};
   return data;
  }
  // Optional queries on the same spatial field, valid for the active session.
  // The consumer gets neither the WASM instance nor a say in chunk admission.
  const waterField=onTerrainChunk?Object.freeze({
   shore:(x,z)=>session.core.waterShoreAnywhere(x,z),
   wetland:(x,z)=>session.core.wetlandMaskAnywhere(x,z)
  }):null;
  const acceptChunk=raw=>{const data=withVisualGround(raw);loaded.set(`${data.cx},${data.cz}`,data);terrainGeneration++;onTerrainChunk?.(data,game.elapsed,waterField);};
  session=createSpatialGameSession(module,game,{nativeBootstrap,loaded:()=>loaded,onData:acceptChunk,onRelease:(cx,cz,metadata)=>{
    // Ordinary native retention keeps its existing presentation policy. Only
    // a committed physical proposal publishes a graphical tombstone here.
    if(metadata?.nativeWorldBoundary){terrainGeneration++;onTerrainChunk?.({authority:'spatial-wasm',cx,cz,removed:true},game.elapsed);}
  }});
  for(const key of chunkKeys){const [x,z]=parseSimulationChunkKey(key);if(session.core.selectChunk(x,z)<0&&session.core.addChunk(x,z)<0)throw Error('Could not add simulation chunk '+key);session.stream.onData(session.core.chunkPayload());}
  // Reuse the session's identity registry, once, before restoring declarations.
  // Binding never republishes or upserts a body after native execution owns it.
  if(nativeRosterSupported)nativeBodies=createSpatialDynamicBodies(session.core.wasm);
  if(restoringFarmFlight)savedFlight.worker.nativeRouteAdmission='pending-farm-flight-restore';
  let nativeFarmBirthContact=null;
  function waveProgramAcquired(id){
   return planner.nativeAnimalCropState(id)?.mode===(savedPrograms.get(id).mode==='strike'?3:2);
  }
  function finishWaveRestore(){
   restoringWave=false;
   if(coldCropWave.version>=4)nativeProduction.restoreAnimalTurn(coldCropWave.nextPending);
  }
  function canPrepareAnimal(id){
   if(!restoringWave)return true;
   if(coldCropWave.version<4)return !savedPendingRetreats.has(id);
   return savedWaveOrder.find(owner=>!waveProgramAcquired(owner))===id;
  }
  const planner=createEventDrivenTaskPlanner(session,{presentation,nativeGuardianImpactCurrent,qualifyFarmFlee:qualifyFarmFlee||ordinaryRaidFlight||!!savedFlight||!!savedRefuge,carryRaidFlight:mixedFlight,nativeWorkerLifecycle,
    farmBirthControlFor:nativeEncounter?(...args)=>nativeFarmBirthContact?.controlEvent(...args):null,
    farmBirthWorkerFor:nativeEncounter?(state,animal,options)=>nativeFarmBirthContact?.workerFor(state,animal,options):null,
    qualifyRaidEncounter:nativeEncounter,repairFlightTicket:source=>{
    const repair=repairFlightProposal;
    return repair?.actorId===source.actorId&&repair.actionSequence===source.sourceSequence&&repair.targetId===source.targetId&&
      repair.boundary?.nativeSession===source.nativeSession?repair.boundary.ticket:0;
  },onNativeRefugeReturn:(actor,body)=>{
    if(body===null){
      if(!nativeBodies||nativeBodies.id(actor)!==undefined)throw Error('Restored refuge already owns a body');
      return ()=>{nativeBirthsPending=true;};
    }
    if(nativeBodies?.id(actor)!==body||session.core.wasm.spatial_body_has_blockers(body,0)!==-1)throw Error('Civil return lost its retired Home body');
    return ()=>{if(!nativeBodies.forgetRetired(actor,body))throw Error('Civil return body identity changed');nativeBirthsPending=true;};
  },onNativeAnimalDeparted:(actor,body)=>{
    if(nativeBodies?.id(actor)!==body||!nativeBodies.remove(actor))throw Error('Departing native animal lost its registered body');
  },onNativeWorldResources:resources=>{
    // Empty receipts for occupancy, shield polygons and worker stops retain
    // the terrain meshes and vegetation.
    const preservesTerrain=([2,12,24,25].includes(resources.kind)||!!resources.nativeShield||!!resources.nativeCenterRuin||!!resources.nativeCenterPlacement)&&resources.removed.length===0;
    if(!preservesTerrain&&!resources.chunks.length)terrainGeneration++;
    pendingNativeWorldResources.push({version:1,worldBoundary:resources.worldBoundary,kind:resources.kind,
      chunks:resources.chunks.map(({cx,cz})=>({cx,cz})),removed:resources.removed.map(point=>({...point})),...(resources.kind===2?{nativeBarrierAdditionBinding:resources.nativeBarrierAdditionBinding}:{}),
      ...(resources.nativeShield?{nativeShield:resources.nativeShield}:{}),...(resources.nativeCenterRuin?{nativeCenterRuin:resources.nativeCenterRuin}:{}),
      ...(resources.nativeCenterPlacement?{nativeCenterPlacement:resources.nativeCenterPlacement}:{}),
      ...(resources.nativeVillageFoundation?{nativeVillageFoundation:resources.nativeVillageFoundation}:{})});
  }});
  const deferSavedTaskRoutes=!!nativeBodies&&nativeGateOwners.length>0&&game.workers.some(worker=>
    worker.nativeRouteAdmission==='pending-resources'||worker.nativeRouteAdmission==='native-task');
  planner.resetFromState(game,{restoredEncounterApproach:savedEncounter?.version>=3||restoringFarmFlight,restoredGateApproach:!!savedGateApproach,restoredGateRetreat:!!savedGateRetreat,refugeReturn:savedRefuge??null,restoreReturns:!!coldCropWave&&game.raid?.daytime,deferSavedTaskRoutes});
  if(restoringFarmFlight)planner.declareRestoredRaidFlightFarm(game,savedFlight);
  else if(savedFlight)planner.declareRestoredRaidFlightHome(game,savedFlight);
  if(civilGateCut)planner.restoreCivilFarmGateCut(game.workers[0],civilGateCut);
  if(civilReturnCut)planner.restoreCivilFarmReturn(game.workers[0],civilReturnCut);
  nativeIntentControl=createNativeIntentControlCohort({observe:planner.observeNativeIntentControl,
    publicationOptions:{advanceDrawClock},onError:error=>onNativeIntentControlError?.(error)});
  const nav=createSpatialNavigationMovement(session,game);stopTasks=planner.observeTasks(game);stopWorld=planner.observeWorld(game);nav.intentTaskPlanner=planner;nav.raidEntryResident=(entry,radii)=>[...raidEntryChunks(entry,radii)].every(key=>loaded.has(key));if(raidWaitBindings!==null||savedWaitBindings!==null)restoreRaidWaitBindings(game,nav,raidWaitBindings??savedWaitBindings);
  // Pre-separation saves can already contain the result of an overlapping birth.
  if(restoringFarmBirth)nav.nativeFarmBirthContact=nativeFarmBirthContact=createNativeFarmBirthContact({session,planner,nav});
  if((savedWorkerLifecycle===1||savedCropWave)&&game.workers.some(worker=>worker.status==='home'&&!planner.nativeWorkerHomeInactive(worker.id)))
   throw Error('Saved native worker is not inactive at home');
  function projectNativeGateLeaves(){
   // Usually both arrays have insertion order. Only allocate a set if a
   // caller has reordered the structures. Either order must have the same owners.
   let count=0,remaining;
   for(const gate of game.structures)if(isActiveGateMechanism(gate)){
    if(!remaining&&nativeGateOwners[count]!==gate)remaining=new Set(nativeGateOwners.slice(count));
    if(remaining&&!remaining.delete(gate))throw Error('Native gate projection has another structure owner');
    count++;
   }
   if(count!==nativeGateOwners.length)throw Error('Native gate projection has another structure owner');
   for(const gate of nativeGateOwners){
    const pose=planner.nativeGateMechanismPose(gate.id);
    if(!pose||pose.sampledAt!==game.elapsed||pose.openingDirection!==gate.gateOpenDirection||pose.openingDegrees!==gate.gateOpenDegrees||!Number.isFinite(gate.maxHp)||
       !(gate.status==='intact'&&gate.hp>0&&gate.hp<=gate.maxHp||collapsingLeaf(gate)))throw Error('Native gate projection lost its current mechanism');
    gate.gateOpen=pose.opening;
   }
  }
  function installColdGates(bindings){
   // Bootstrap only: establish the original native mechanism before any GPU
   // consumer or causal clock. A saved absence of gateOpen is resolved by
   // native occupancy, never by assuming the gate is closed over a body.
   const frozen=nativeGateOwners.some(isFrozenGateCollapse);
   for(const gate of nativeGateOwners)if(!bindings.register(gate,{frozenCollapse:isFrozenGateCollapse(gate)}))
    throw Error('Native restored gate registration rejected');
   if((!frozen&&bindings.reconcile({enabled:true}).status!=='updated')||
      bindings.reconcile({enabled:false}).status!=='updated')throw Error('Native restored gate occupancy unavailable');
   for(const gate of nativeGateOwners){
    const installed=bindings.installMechanism(gate.id,gate.material,{navigationBarriers:session.wallBarrierIds(gate.id),openingDirection:gate.gateOpenDirection,openingDegrees:gate.gateOpenDegrees});
    if(installed.status!=='installed')throw Error('Native restored gate mechanism rejected: '+installed.status);
   }
   nav.projectNativeGateLeaves=projectNativeGateLeaves;
   nav.projectNativeGateLeaves();
  }
  if(nativeBodies){
   const bindings=gateBindings=createSpatialGateIntents(session,game);
   for(const worker of game.workers)if(worker.status!=='home'){
    // Several hires can still share a doorway on disk. Use the same
    // admission queue as a live hire until the previous arrival clears it.
    const place=worker.nativeRouteAdmission==='pending-farm-arrival-resources'?nativeBodies.admit:nativeBodies.publish;
    const body=place(worker.id,{x:worker.x,z:worker.z,radius:WORKER_SPATIAL_PROFILE.radius,kind:0,flags:1});
    if(body===null){nativeBirthsPending=true;continue;}
    if(!bindings.bindWorker(worker.id,body))throw Error('Native restored worker body binding rejected');
   }
   if(nativeGateOwners.length){
    installColdGates(bindings);
    if(deferSavedTaskRoutes)planner.planRestoredTaskRoutes();
    const savedRaid=savedFlight?.marker??savedRefuge;
    if(savedRaid&&!sameCheckpointGateOpenings(nativeGateOwners,savedRaid))
     throw Error('Saved raid lost its gate openings during bootstrap');
    if(civilGateCut&&!sameCheckpointGateOpenings(nativeGateOwners,civilGateCut))
     throw Error('Saved Farm lost its gate openings during bootstrap');
   }
   for(const w of shiftHomes){
    const source=planner.nativeHomeRequestReference(w.id);
    if(source?.raidSpawnSequence!==savedCheckpoint.shiftReturns.spawn)throw Error('Restored shift lost its owner');
    recordReturnFlight(game.raid,w,source);
   }
   if(savedRaidAnimal){
    if(savedApproach&&savedApproach.path!==savedApproachPath)throw Error('Saved native center approach lost its corridor');
    const {id,x,z,radius}=savedRaidAnimal;
    const body=nativeBodies.publish(id,{x,z,radius,kind:1,flags:1});
    const requested=restoringFarmFlight|| (savedFlight?planner.restoreRaidFlightPair(game,savedFlight,nativeBodies.id(savedFlight.worker.id),body):
     savedStrike?planner.requestRestoredAnimalStrike(game,savedStrike,body,null,savedExpiredShield):
     savedRetreat?planner.requestRestoredAnimalRetreat(game,savedRetreat,body,null,{restoreGate:!!savedGateRetreatSite?.target.gate&&savedGateRetreatSite.target.status!=='ruined'}):
      planner.requestNativeAnimalCropRoute(game,savedApproach,body,{restoreGate:!!savedGateApproach,
       restoreShield:savedApproach===savedCrop&&!!savedApproach.approachShieldId}));
    if(!requested)throw Error('Saved native animal request rejected');
    if(savedGateCollapse){
     session.actorSectorRevision({worker:false,species:savedRaidAnimal.species});
     const pose=planner.nativeGateMechanismPose(savedGateCollapse.gate.id),wasm=session.core.wasm;
     const result=pose&&wasm.nav_animal_bind_restored_gate_collapse?.(wasm.nav_intent_session(),Number(id.slice(7)),
       pose.gateId,pose.mechanism,Number(game.workers[0].id.slice(7)));
     if(result!==1)throw Error('Saved native gate successor rejected: '+result);
    }
   }
   const publishAnimalBody=({id,x,z,radius})=>nativeBodies.publish(id,{x,z,radius,kind:1,flags:1});
   if(coldCropWave&&!waitingForNextWave){
    const actors=new Map(savedCropWave.map(animal=>[animal.id,animal]));
    const cohort=coldCropWave.actors.map(({id,mode,pace})=>{
     const animal=actors.get(id);
     return {animal,body:publishAnimalBody(animal),mode,pace,acquired:coldCropWave.acquired!==undefined&&savedWaveOrder.includes(id)};
    });
    planner.declareColdAnimalWave(game,cohort,(animal,interrupted)=>{
     if(!guardianSubject(game,animal))throw Error('Unsupported saved Guardian target');
     guardianImpacts.set(animal,{animal,interrupted,impact:animal.magicImpact,remaining:animal.hitsRemaining,terminalPhase:animal.motionPhase});
    });
   }else for(const animal of legacyCropWave?savedCropWave:[]){
    if(!planner.requestNativeAnimalCropRoute(game,animal,publishAnimalBody(animal)))
     throw Error(`Saved native crop request rejected for ${animal.id}`);
   }
   planner.declareRestoredDeliveries(game);
   if(planner.commitNativeCausalClock({paused:restoringFarmFlight||restoringCivilFarm||(inactiveNativeRoster||!!savedFlight||!!savedCropWave)&&(!!game.pauses.length||!!game.result)}).status!=='committed')throw Error('Native worker bootstrap clock unavailable');
   installNativeProduction();
  }
  function installNativeProduction(){
   nativeProduction=createNativeIntentProduction({state:game,planner,presentation,terrainReady:()=>cropWaveTerrain().every(key=>loaded.has(key)),beforeDispatch:beforeNativeProductionDispatch,bodyId:id=>nativeBodies.id(id),getPublication:()=>nativeIntentControl,getResources:()=>nativeResourcePreparation,publicationSequence:()=>sequence,terrainManifest:()=>getTerrainManifest?.()??null,stationaryTaskNavigation:nav,restoreRuinedWall:restoreNativeRuinedWall,ruinedWallWakeKey:nativeRuinedWallWakeKey,recoverableCivilSuccessorSource:recoverableOrdinaryCivilSuccessorSource,recoverableTaskStartSource,recoverableDeliveryRestoreSource,recoverableStoppedHomeSource:exactStoppedHomeRecovery,recoverableEncounterFlightSource,recoverablePendingCivilHomeSource,recoverableNightHomeArrivalSource,recoverableCropWaveRequest,recoverCropWaveSubmission,recoverableGuardianExitSource:id=>currentGuardianExit(id)?.pending.requestSequence??null,recoverableShelteredClosedGateApproachSource,canPrepareAnimal,onError:error=>onNativeIntentControlError?.(error)});
  }
  let encounterFlightCut=null;
  function publishEncounterSpawn(){
   const cut=encounterFlightCut;
   if(cut?.phase!=='spawn')return null;
   if(game.elapsed!==cut.at||!currentEncounterFlight(cut))throw Error('Encounter flight lost its spawn');
   const clock=planner.nativeCausalClock();
   if(!clock||!['committed','unchanged'].includes(planner.commitNativeCausalClock({rate:clock.rate,paused:clock.paused}).status))
    throw Error('Encounter flight lacks its spawn clock');
   cut.phase='stop';
   return {version:1,kind:24,phase:'spawn',actorId:cut.workerActor,worldBoundary:cut.farm.worldBoundary};
  }
  function publishFarmBirthMotion(motion=nativeFarmBirthContact?.pendingMotion(game)){
   if(!motion)return null;
   const worldBoundary=planner.nativeWorldResourceBoundary();
   if(!worldBoundary||planner.nativeCausalClock()?.committedThrough!==game.elapsed)throw Error('Farm birth motion lacks its native clock');
   return {version:1,kind:motion.kind,phase:'farm-birth',actorId:Number(motion.actor.split('-').at(-1)),at:game.elapsed,worldBoundary};
  }
  function currentEncounterFlight(cut){
   return game.raid===cut.raid&&game.elapsed===cut.at&&
    planner.nativeRaidFlightMember(game,cut.animal)===cut.worker&&
    planner.nativeAnimalCropState(cut.animal.id)?.requestSequence===cut.requestSequence;
  }
  function encounterSpawnEvent(raid,animal,spawn){
   return game.events.findLast(e=>e.type==='RaidSpawned'&&e.id==='event-'+spawn&&e.raidFacts?.id===raid.id&&
     e.raidFacts.actors.length===1&&e.raidFacts.actors[0].id===animal.id);
  }
  function gatedEncounterFarm(){
   if(!nativeEncounter||!nativeWorkerLifecycle||!nativeGateOwners.length||game.biome!=='desierto')return null;
   const owner=liveRaidFlightCheckpointOwners(),spawn=owner?.pending?.raidSpawnSequence;
   if(!owner?.farmStop||!spawn)return null;
   const source=planner.nativeRestoredFarmFlight();
   if(!source||!recoveryGateCurrent(23,source.farm))return null;
   const raid=game.raid,worker=game.workers[0],animal=raid.animals[0];
   const event=encounterSpawnEvent(raid,animal,spawn);
   if(!event||event.simulationTime>game.elapsed)return null;
   return {gated:true,phase:'stop',raid,worker,animal,spawn,at:game.elapsed,birthAt:event.simulationTime,
    workerActor:source.farm.actorId,farm:source.farm.binding.reference,requestSequence:source.pending.requestSequence,
    motors:JSON.stringify(owner.farmStop.motors)};
  }
  function gatedEncounterPendingHome(){
   if(!nativeEncounter||!nativeWorkerLifecycle||!nativeGateOwners.length||game.biome!=='desierto'||
      game.workers[0]?.nativeRouteAdmission!=='pending-raid-flight-resources')return null;
   const owner=liveRaidFlightCheckpointOwners();
   if(!owner?.pending||owner.farmStop||owner.homeOpening)return null;
   const source=planner.nativeRestoredPendingFlight({liveBirth:true});
   if(source?.version!==3||!sameNativeHomeRequestReference(owner.pending,source.home))return null;
   const raid=game.raid,worker=game.workers[0],animal=raid.animals[0],spawn=source.home.raidSpawnSequence;
   const event=encounterSpawnEvent(raid,animal,spawn);
   if(!event||event.simulationTime>source.home.requestedAt)return null;
   return {gated:true,phase:'home',raid,worker,animal,spawn,at:source.at,workerActor:source.home.actorId,
    requestSequence:source.animal.requestSequence,pendingHome:source};
  }
  function gatedEncounterApproach(){
   if(!nativeEncounter||!nativeWorkerLifecycle||!nativeGateOwners.length||game.biome!=='desierto'||
      game.workers[0]?.nativeRouteAdmission!=='native-home'||!civilShieldPhysicsAvailable())return null;
   const source=planner.nativeRestoredFlightMotion({liveBirth:true}),gateIds=source?.home.binding.gateIds;
   if(!source?.liveBirth||!gateIds.length||!recoveryGateCurrent(18,source.home)||nativeGateOwners.some(gate=>
      !gateIds.includes(Number(gate.id.slice('structure-'.length)))&&
      ((gate.gateOpen!==0&&gate.gateOpen!==1)||!settledGateCheckpointPose(gate))))return null;
   const raid=game.raid,worker=game.workers[0],animal=raid.animals[0],home=source.home.binding.reference.sourceRequest;
   const event=encounterSpawnEvent(raid,animal,home.raidSpawnSequence);
   if(!event||event.simulationTime>home.requestedAt)return null;
   return {gated:true,phase:'approach',raid,worker,animal,spawn:home.raidSpawnSequence,at:game.elapsed,
    workerActor:home.actorId,requestSequence:source.pending.requestSequence,approachSource:source};
  }
  function gatedEncounterApproachCurrent(cut){
   const live=gatedEncounterApproach()?.approachSource;
   return live&&sameNativeHomeRouteAttestation(cut.approachSource.home.binding,live.home.binding)&&
    samePendingAnimalCrop(cut.approachSource.pending,live.pending)?live:null;
  }
  function encounterFarmMotorsCurrent(cut){
   if(!cut.gated)return true;
   const live=gatedEncounterFarm();
   return !!live&&live.motors===cut.motors&&live.birthAt===cut.birthAt&&live.spawn===cut.spawn;
  }
  function heldEncounterFarm(){
   const cut=encounterFlightCut;
   if(cut?.phase!=='stop'||!cut.loss||!currentEncounterFlight(cut)||
      !sameNativeWorldBoundary(cut.loss.world,cut.farm.worldBoundary)||
      !sameNativeWorldBoundary(cut.loss.world,planner.nativeWorldResourceBoundary())||!encounterFarmMotorsCurrent(cut))return null;
   const source=planner.nativeRestoredFarmFlight();
   return source?.farm.actorId===cut.workerActor&&source.pending.requestSequence===cut.requestSequence?{
    ...source,birth:{version:1,workerActor:source.farm.actorId,animalActor:Number(cut.animal.id.slice(7)),
      raidSpawnSequence:cut.spawn,at:cut.birthAt??cut.at,bodyId:source.farm.bodyId}
   }:null;
  }
  function heldEncounterPendingHome(){
   const cut=encounterFlightCut;
   if(cut?.phase!=='home'||!cut.loss||!currentEncounterFlight(cut)||
      !sameNativeWorldBoundary(cut.loss.world,planner.nativeWorldResourceBoundary()))return null;
   const source=planner.nativeRestoredPendingFlight({liveBirth:true});
   if(cut.gated)return samePendingFlightRecovery(cut.pendingHome,source)?source:null;
   return source?.version===2&&source.home.actorId===cut.workerActor&&
    source.home.raidSpawnSequence===cut.spawn&&source.animal.requestSequence===cut.requestSequence?source:null;
  }
  function heldEncounterApproach(){
   const cut=encounterFlightCut;
   if(cut?.phase!=='approach'||!cut.loss||!currentEncounterFlight(cut)||
      !sameNativeWorldBoundary(cut.loss.world,planner.nativeWorldResourceBoundary()))return null;
   if(cut.gated)return gatedEncounterApproachCurrent(cut);
   const source=planner.nativeRestoredFlightMotion({liveBirth:true});
   return source?.liveBirth&&source.home.actorId===cut.workerActor&&
    source.pending.requestSequence===cut.requestSequence?source:null;
  }
  let recoveredHomeLoss=null;
  let encounterRecoveryLoss=null;
  function pendingRecoveredHomeSource(actorId){
   const animal=game.raid?.daytime&&game.raid.animals[0],worker=animal&&planner.nativeRaidFlightMember(game,animal);
   if(!nativeEncounter||!recoverEncounterLoss||!worker||worker.id!==actorId||worker.hits!==1||
      worker.nativeRouteAdmission!=='pending-raid-flight-resources'||worker.running||worker.gateWaiting)return null;
   const home=planner.nativeHomeRequestReference(worker.id);
   const approach=planner.nativeAnimalCropRouteExecution(animal.id,{flightWorker:worker});
   if(!home?.flightRecoveryHit||home.bodyId!==nativeBodies.id(actorId)||home.recoveryExit!==worker.recoveryExitRemaining||
      !['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>home.pose[key]===worker[key])||
      home.pose.yaw!==worker.heading||approach?.binding.reference.purpose!=='center'||approach.arrived||
      approach.bodyId!==nativeBodies.id(animal.id)||approach.executedThrough!==game.elapsed)return null;
   const world=planner.nativeWorldResourceBoundary();
   if(!sameNativeWorldBoundary(approach.binding.reference.worldBoundary,world))return null;
   const hit=game.events.find(event=>event.id==='event-'+home.flightRecoveryHit&&event.type==='WorkerHit'&&
     event.targetId===worker.id&&event.animalId===animal.id);
   if(!hit||!nativeGateOwners.length||!nativeGateOwners.every(gate=>gate.status==='intact'&&gate.hp===gate.maxHp&&
      !gate.wallPresentation&&settledGateCheckpointPose(gate)))return null;
   const openingGates=nativeGateOwners.map(gate=>{
     const {gateId,mechanism,modelId,opening,rootMatrix,openingDirection,openingDegrees}=planner.nativeGateMechanismPose(gate.id);
     return {gateId,mechanism,modelId,opening,rootMatrix,openingDirection,openingDegrees};
   });
   const {x,z,yaw:heading}=home.pose;
   const encounter=copyRecoveredEncounterPose({version:4,workerId:home.actorId,workerBody:home.bodyId,
     animalId:approach.actorId,profile:worker.profile,hit:home.flightRecoveryHit,impactAt:hit.simulationTime,
     at:game.elapsed,x,z,heading,remaining:0,getUp:null,home,openingGates});
   return {at:game.elapsed,home,approach,world,encounter};
  }
  function retireRecoveredHome(active,evidence,id){
   if(!Number.isSafeInteger(id)||id<1||recoveredHomeLoss)return Promise.reject(Error('Invalid recovered Home loss hold'));
   const consumer=nativeIntentControl,resources=nativeResourcePreparation;
   const current=()=>JSON.stringify(pendingRecoveredHomeSource(active.actorId))===JSON.stringify(evidence);
   const retirement=Promise.all([nativeProduction.quiesce({cancelEncounterFlightPreparation:true}),
    resources.settleForRecovery({waitForRetirement:true}),consumer.waitForTerminalDraw()]).then(([receipt,callback])=>{
     if(!callback.terminal||!callback.callbacksSettled||!current()||!nativeProduction.isQuiesced(receipt)||
        !sameNativeWorldBoundary(evidence.world,consumer.connections().current?.worldBoundary))
      throw Error('Retirement changed recovered Home source');
     recoveredHomeLoss.receipt=receipt;
     return receipt;
    });
   recoveredHomeLoss={id,evidence,retirement,replacementProved:false};return retirement;
  }

  function recoverableEncounterFlightSource(kind,actorId){
   if(kind==='home-route'){
    const recovered=pendingRecoveredHomeSource(actorId);
    if(recovered)return JSON.stringify(recovered.home);
   }
   const cut=encounterFlightCut??(kind==='farm-arrival-stop'?gatedEncounterFarm():kind==='home-route'?gatedEncounterPendingHome():
     kind==='animal-crop-route'?gatedEncounterApproach():null);
   if(!cut||!currentEncounterFlight(cut)||!sameNativeWorldBoundary(cut.loss?.world??planner.nativeWorldResourceBoundary(),planner.nativeWorldResourceBoundary()))return null;
   const {worker,animal,farm,spawn}=cut;
   if(cut.phase==='stop'&&kind==='farm-arrival-stop'&&actorId===worker.id&&worker.nativeRouteAdmission==='pending-farm-flight-stop'){
    const stop=planner.nativeRaidFlightStopRequest(actorId);
    if(stop?.eventId===spawn&&stop.binding.reference.bodyId===farm.bodyId&&encounterFarmMotorsCurrent(cut)&&
       sameNativeWorldBoundary(stop.binding.reference.worldBoundary,farm.worldBoundary)){
     return JSON.stringify(stop);
    }
   }
   if(cut.phase==='home'&&kind==='home-route'&&actorId===worker.id&&worker.nativeRouteAdmission==='pending-raid-flight-resources'){
    if(cut.gated){
     const current=planner.nativeRestoredPendingFlight({liveBirth:true});
     return samePendingFlightRecovery(cut.pendingHome,current)?JSON.stringify(current.home):null;
    }
    const home=planner.nativeRaidFlightPendingCheckpoint();
    if(home?.raidSpawnSequence===spawn&&home.requestedAt===cut.at&&home.bodyId===farm.bodyId)return JSON.stringify(home);
   }
   if(cut.phase==='approach'&&kind==='animal-crop-route'&&actorId===animal.id&&worker.nativeRouteAdmission==='native-home'){
    if(cut.gated)return gatedEncounterApproachCurrent(cut)?.pending.requestSequence??null;
    const home=planner.nativeHomeRouteExecution(worker.id),motion=planner.nativeAnimalCropState(animal.id);
    if(motion?.mode===1&&motion.purpose==='center'&&home?.bodyId===farm.bodyId&&home?.executedThrough===cut.at&&
       sameNativeWorldBoundary(home.binding.reference.worldBoundary,planner.nativeWorldResourceBoundary()))return cut.requestSequence;
   }
   return null;
  }
  async function waitEncounterFlightReadiness(cut,actorId){
   cut.waitingActive=nativeProduction.status().active;
   const pending=nativeProduction.wake(actorId);
   cut.waitingActive??=nativeProduction.status().active;
   const result=await pending;
   if(result?.status!=='cancelled')return null;
   return encounterFlightLossBoundary(cut);
  }
  async function encounterFlightLossBoundary(cut){
   const error=Error('Encounter flight requires an exact terminal loss claim');
   if(!cut.loss&&!nativeResourcePreparation.retirementObserved()&&!nativeIntentControl.connections().current?.drained)throw error;
   if(!cut.loss)await waitForAdvanceLossClaim(cut,error);
   const loss=cut.loss,receipt=await loss.retirement;
   if(!receipt||!currentEncounterFlight(cut)||recoverableEncounterFlightSource(loss.active.kind,loss.active.actorId)!==loss.source)
    throw Error('Retirement changed the pending encounter flight');
   return {encounterFlightLoss:{version:1,holdId:loss.id,pendingAt:cut.at,worldBoundary:loss.world}};
  }
  function quiesceEncounterFlight(cut,lossHoldId){
   const active=nativeProduction.status().active??nativeProduction.retiredEncounterFlightPreparation()??cut.waitingActive;
   const source=active&&recoverableEncounterFlightSource(active.kind,active.actorId);
   if(source==null||active.source!==undefined&&active.source!==source)return null;
   if(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||cut.loss)
    return Promise.reject(Error('Invalid encounter flight loss hold'));
   if(cut.gated)encounterFlightCut=cut;
   const pendingAdvance=cut.pendingAdvance;
   const resources=nativeResourcePreparation,consumer=nativeIntentControl;
   const loss={id:lossHoldId,active,source,world:planner.nativeWorldResourceBoundary()};
   cut.loss=loss;
   loss.retirement=Promise.all([nativeProduction.quiesce({cancelEncounterFlightPreparation:true}),
    resources.settleForRecovery({waitForRetirement:true}),consumer.waitForTerminalDraw()]).then(([receipt,callback])=>{
    if(closed||!callback.terminal||!callback.callbacksSettled||!currentEncounterFlight(cut)||
       !sameNativeWorldBoundary(loss.world,consumer.connections().current?.worldBoundary)||
       recoverableEncounterFlightSource(active.kind,active.actorId)!==source||
       !nativeProduction.isQuiesced(receipt))throw Error('Retirement changed the native encounter flight cut');
    return receipt;
   });
   loss.retirement.catch(()=>{});
   cut.waitingForLossClaim?.();
   return Promise.all([pendingAdvance,loss.retirement]).then(([result,receipt])=>{
    // READY may be pending after the previous advance already published.
    // In that case there is no interrupted input for the Worker to return.
    if(pendingAdvance&&result.pendingFlightRecoveryCut?.holdId!==lossHoldId)
     throw Error('Encounter flight loss did not publish its source');
    loss.receipt=receipt;
    return receipt;
   });
  }
  async function advanceEncounterFlightCut(cut){
   if(!currentEncounterFlight(cut))throw Error('Encounter flight source changed');
   const {worker,animal,workerActor,spawn,at}=cut;
   if(cut.phase==='stop'){
    if(worker.nativeRouteAdmission==='pending-farm-flight-stop'){const lost=await waitEncounterFlightReadiness(cut,worker.id);if(lost)return lost;}
    const home=planner.nativeHomeRequestReference(worker.id),worldBoundary=planner.nativeWorldResourceBoundary();
    if(!currentEncounterFlight(cut)||worker.nativeRouteAdmission!=='pending-raid-flight-resources'||
       home?.raidSpawnSequence!==spawn||home.bodyId!==cut.farm.bodyId||home.requestedAt!==at||
       worldBoundary?.effectiveTime!==at||worldBoundary.ticket<=cut.farm.worldBoundary.ticket)
     throw Error('Encounter flight requires its acquired Farm stop');
    cut.phase='home';
    return {version:1,kind:24,phase:'stopped',actorId:workerActor,worldBoundary};
   }
   if(cut.phase==='home'){
    if(worker.nativeRouteAdmission==='pending-raid-flight-resources'){const lost=await waitEncounterFlightReadiness(cut,worker.id);if(lost)return lost;}
    const result=planner.nativeHomeRouteExecution(worker.id),proof=result?.binding.reference;
    if(!currentEncounterFlight(cut)||!result||result.arrived||proof.bodyId!==cut.farm.bodyId||
       proof.sourceRequest.raidSpawnSequence!==spawn||proof.worldBoundary.effectiveTime!==at||result.binding.gateIds.length)
     throw Error('Encounter flight requires acquired Home');
    cut.phase='approach';
    return {version:1,kind:18,actorId:workerActor,worldBoundary:proof.worldBoundary};
   }
   if(planner.nativeAnimalCropState(animal.id)?.mode===1){
    const lost=await waitEncounterFlightReadiness(cut,animal.id);
    if(lost)return lost;
    // The planner can defer the request or reject a conflicting route.
    // In both cases let Home advance while the same approach is pending.
    const pending=planner.nativeAnimalCropState(animal.id);
    if(pending?.mode===1&&currentEncounterFlight(cut)&&nativeProduction.status().phase==='idle'){
     encounterFlightCut=null;
     return null;
    }
   }
   const result=nativeProduction.unpublishedAnimalMotion(animal.id,sequence),proof=result?.reference;
   if(!currentEncounterFlight(cut)||!result||proof.purpose!=='center'||proof.worldBoundary.effectiveTime!==at)
    throw Error('Encounter flight requires the paired approach '+JSON.stringify({current:currentEncounterFlight(cut),ticket:proof?.worldBoundary,purpose:proof?.purpose,live:planner.nativeAnimalCropState(animal.id)?.requestSequence,required:cut.requestSequence}));
   encounterFlightCut=null;
   return {version:1,kind:26,actorId:proof.actorId,worldBoundary:proof.worldBoundary};
  }
  if(nativeWorkerLifecycle&&game.biome==='desierto'&&session.core.wasm.nav_desert_home_spawn_clear){
   nav.nightHomeSpawnCheck=(state,plan)=>{
    const worker=nativeRaidFlightWorker(game);
    if(state!==game||game.raid||plan!==game.nightPlan||plan.introductory!==true||plan.group.length!==1||
       plan.group[0]!=='warthog'||worker?.nativeRouteAdmission!=='native-home'||worker.status!=='returning'||
       !nativeGateOwners.length||!nativeGateOwners.some(gate=>gate.gateOpen>0)||
       !civilShieldPhysicsAvailable())return null;
    const moving=planner.nativeHomeRouteExecution(worker.id);
    if(!moving||moving.arrived||moving.executedThrough!==game.elapsed)return null;
    const {routeHandle,assignmentSequence}=moving.nativeRoute;
    return (point,radius)=>session.core.wasm.nav_desert_home_spawn_clear(routeHandle.session,moving.actorId,
      assignmentSequence,point.x,point.z,radius)===1;
   };
  }
  function prepareRaidFlightAnimal(event,carryStop=null,crop=null){
   const movingHome=nativeWorkerLifecycle&&nativeMovingHomeCenterRaid(game);
   const gatedNight=movingHome&&nativeGateOwners.length>0;
   const worker=nativeRaidFlightWorker(game);
   if(!(movingHome||mixedFlight&&game.raid?.daytime)||!nativeBodies||!worker||
      game.raid.id!==event.raidFacts?.id||event.simulationTime!==game.elapsed||
      game.raid.animals.length!==1||session.core.wasm.spatial_body_count()!==1)return;
   const [animal]=game.raid.animals;
   const raidSpawnSequence=Number(event.id.split('-').at(-1));
   if(animal.targetId||animal.status!=='entering'||nativeBodies.id(animal.id)!==undefined)return;
   const centerCohort=nativeCenterAttackCohort(game,worker),movingCrop=movingHome&&nativeMovingHomeCropRaid(game,animal,worker);
   const desertCenter=game.biome==='desierto'&&centerCohort;
   const carryCrop=!!carryStop&&!!crop&&nativeMovingHomeCropRaid(game,animal,worker)&&
    ['id','species','x','z','radius'].every(key=>animal[key]===crop.animal[key])&&canAttackCrop(game,crop.selection.target);
   if(crop&&!carryCrop||game.biome!=='sabana'&&!desertCenter&&!carryCrop&&!(movingHome&&centerCohort)&&!movingCrop)return;
   let movingHomeTarget,stoppedHomeAssignment,newFlightTerrain;
   if(movingHome){
    const moving=planner.nativeHomeRouteExecution(worker.id),center=game.structures[0];
    // On reload the remaining Home corridor may have no leases.
    // The native cut still checks the executed pose against every motor.
    if(!civilShieldPhysicsAvailable()||!moving||moving.arrived||moving.executedThrough!==game.elapsed||
       worker.status!=='fleeing'||worker.taskId||worker.crateId||worker.incapacitated||worker.recovery||worker.fallRemaining||worker.raidReturn||
       worker.heading!==moving.yaw||['x','z','runPhase','walkPhase','carryPhase','runRemaining'].some(key=>worker[key]!==moving[key])||
       !operational(center)||!((nativeInlandCenterBiome(game.biome)||game.biome==='gran-canon')&&animal.species==='rhino'||
       centerSurvivesStrikes(center,animal,animal.hitsRemaining)))return;
    const handle=moving.nativeRoute.routeHandle;
    if(session.core.wasm.nav_flight_center_origin_clear(handle.session,moving.actorId,moving.nativeRoute.assignmentSequence,animal.x,animal.z,animal.radius)!==1)return;
    const priorDemand=gatedNight?new Set(nav.raidConnectivityDemand):null;
    movingHomeTarget=targetFor(game,animal,nav);
    if(priorDemand&&nav.raidConnectivityDemand)newFlightTerrain=[...nav.raidConnectivityDemand].filter(key=>!priorDemand.has(key));
    const damagedGateFlight=nativeGateOwners.some(gate=>nativeDamagedGateTarget(game,animal,gate));
    const gateAttack=centerCohort&&
      nativeGateOwners.includes(movingHomeTarget?.target)&&isActiveGateMechanism(movingHomeTarget.target)&&
      (damagedGateFlight?nativeDamagedGateTarget(game,animal,movingHomeTarget.target):
       centerSurvivesStrikes(movingHomeTarget.target,animal,animal.hitsRemaining));
    // Only closed gates can be assigned independently to the wave. An
    // open one still belongs to the current passage after the last crossing.
    if(gateAttack&&!moving.binding.gateIds.length&&movingHomeTarget.target.gateOpen===0)return;
    if(!movingHomeTarget||damagedGateFlight&&!gateAttack&&movingHomeTarget.target!==center||
       !(gateAttack||(movingHomeTarget.target===center?centerCohort:movingCrop&&canAttackCrop(game,movingHomeTarget.target)))||
       movingHomeTarget.native||movingHomeTarget.shieldId||!movingHomeTarget.approach.path?.length||
       !planner.requestNativeMovingHomeFlight(moving,raidSpawnSequence))return;
    if(gatedNight)stoppedHomeAssignment=moving.nativeRoute.assignmentSequence;
    Object.assign(worker,{nativeRouteAdmission:'pending-raid-flight-resources',destinationId:null,running:false,gateWaiting:false});
   }
   const stopRequest=planner.nativeRaidFlightStopRequest(worker.id);
   const source=stopRequest?.binding??(worker.nativeRouteAdmission==='pending-raid-flight-resources'?planner.nativeHomeRequestReference(worker.id):null);
   if(nativeGateOwners.length){
    if(!source)return;
    const savannaFarmFlight=game.biome==='sabana'&&game.raid.daytime&&stopRequest?.binding&&!stopRequest.task&&!stopRequest.stroll&&
      nativeGateOwners.every(gate=>nativeGateModelId(gate.material));
    if(!desertCenter&&!carryCrop&&!savannaFarmFlight&&!stoppedHomeAssignment)return;
    const boundary=source.reference?.worldBoundary??source;
    const reservations=new Set(source.gateIds??[]),stationaryGates=[];
    for(const gate of nativeGateOwners){
     const mechanism=planner.nativeGateMechanismPose(gate.id);
     if(gate.status!=='intact'||gate.hp!==gate.maxHp&&
        !(gate===movingHomeTarget?.target&&nativeGateFlightLayout(game,animal)&&centerSurvivesStrikes(gate,animal,animal.hitsRemaining))&&
        !(nativeDamagedGateTarget(game,animal,gate)&&
          (gate===movingHomeTarget?.target||movingHomeTarget?.target===game.structures[0]))||
        !mechanism||mechanism.authorityEpoch!==boundary.authorityEpoch||
        mechanism.nativeSession!==boundary.nativeSession||mechanism.sampledAt!==game.elapsed||mechanism.opening!==gate.gateOpen)return;
     if(!reservations.delete(mechanism.gateId))stationaryGates.push({gate,mechanism});
    }
    if(reservations.size)return;
    if(stationaryGates.length){
     let pose,bodyId;
     if(stopRequest){
      // An acquired worker can stop on the work side without owning the gate.
      // Home must establish its own crossing and motor timing.
      const execution=stopRequest.task?planner.nativeTaskExecution(worker.id):stopRequest.stroll?planner.nativeIdleStrollExecution(worker.id):planner.nativeFarmArrivalRouteExecution(worker.id);
      const sampled=execution?.pose??execution;
      if(!execution||(execution.binding?.assignmentSequence??execution.nativeRoute?.assignmentSequence)!==source.assignmentSequence||execution.bodyId!==source.reference.bodyId||
         execution.executedThrough!==game.elapsed||sampled.x!==worker.x||sampled.z!==worker.z)return;
      pose=sampled;bodyId=execution.bodyId;
     }else{
      // Home may start at the refuge or a certified acquired stationary owner.
      if(source.kind!=='native-home-request-reference'||source.version!==2||source.requestedAt!==game.elapsed||
         source.raidSpawnSequence!==raidSpawnSequence||source.pose.x!==worker.x||source.pose.z!==worker.z)return;
      const stoppedCarry=carryStop?.reference.carryFlight?.raidSpawnSequence===raidSpawnSequence&&
       carryStop.reference.sourceRoute.actorId===source.actorId&&
       carryStop.reference.routes.some(owner=>owner.nativeRoute.actorId===source.actorId&&owner.bodyId===source.bodyId)&&
       sameNativeWorldBoundary(carryStop.reference.worldBoundary,planner.nativeWorldResourceBoundary());
      const stoppedHome=gatedNight&&source.homeFlightSourceSequence===stoppedHomeAssignment;
      if((source.pose.x!==source.home.x||source.pose.z!==source.home.z)&&!stoppedCarry&&!stoppedHome&&
         session.core.wasm.nav_home_flight_from_completed_farm?.(source.actorId,source.requestSequence,raidSpawnSequence)!==1&&
         session.core.wasm.nav_home_flight_from_acquired_idle?.(source.actorId,source.requestSequence,raidSpawnSequence)!==1&&
         !(session.core.wasm.nav_home_initial_idle_flight_source?.(source.actorId,source.requestSequence,raidSpawnSequence)>0)&&
         !(session.core.wasm.nav_home_repair_flight_source?.(source.actorId,source.requestSequence,raidSpawnSequence)>0)&&
         !(session.core.wasm.nav_home_pending_idle_stroll_flight_source?.(source.actorId,source.requestSequence,raidSpawnSequence)>0))return;
      pose=source.pose;bodyId=source.bodyId;
     }
     for(const {gate,mechanism} of stationaryGates){
      if(savannaFarmFlight&&!settledGateCheckpointPose(gate))return;
      const stationary=planner.nativeGateMechanismSegment(gate.id,bodyId,pose,pose);
      if(stationary.status!=='clear'||stationary.mechanism!==mechanism.mechanism||stationary.sampledAt!==game.elapsed)return;
     }
    }
   }
   const seq=source?.assignmentSequence??source?.requestSequence;
   const originClear=desertCenter||carryCrop?session.core.wasm.nav_flight_center_origin_clear:session.core.wasm.nav_flight_crop_origin_clear;
   if(!seq)return;
   const clearance=movingHome?1:originClear?.(session.core.wasm.nav_intent_session(),Number(worker.id.split('-').at(-1)),seq,animal.x,animal.z,animal.radius);
   if(clearance!==1)return;
   const paceCenter=game.structures.find(operational);
   if(!paceCenter)return;
   const body=nativeBodies.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
   let selected;
   try{
    selected=planner.declareRaidFlightPair(game,animal,worker,raidSpawnSequence,body,paceCenter,
     ()=>crop?.selection??movingHomeTarget??targetFor(game,animal,nav,!centerCohort),nav,
     {carryAtGates:!!carryStop&&nativeGateOwners.length>0,carryCrop});
    if(selected){
     // An alternative crop can request an unloaded frontier during selection.
     // Once WASM accepts the chosen corridor, that probe must not enqueue a
     // terrain transaction while Draw still holds the revoked civil Home.
     if(newFlightTerrain&&selected.target===movingHomeTarget?.target)
      for(const key of newFlightTerrain)nav.raidConnectivityDemand.delete(key);
     assignRaidTarget(game,animal,selected,nav);
     // Only the opt-in paired renderer needs publications between these intents.
     // Independent play drains them in settleStep, letting a blocked actor wait.
     if(presentation==='draw'&&nativeEncounter&&nativeWorkerLifecycle&&desertCenter&&!movingHome&&!nativeGateOwners.length&&
        stopRequest&&!stopRequest.task&&!stopRequest.stroll&&worker.nativeRouteAdmission==='pending-farm-flight-stop'&&
        selected.target.kind==='center'&&worker.hits===0&&nativeFarmFlightUsesBirthCut(game,animal)){
      const farm=stopRequest.binding.reference,requestSequence=planner.nativeAnimalCropState(animal.id)?.requestSequence;
      if(requestSequence)encounterFlightCut={phase:'spawn',raid:game.raid,worker,animal,spawn:raidSpawnSequence,
       workerActor:farm.actorId,farm,requestSequence,at:game.elapsed};
     }
    }
   }finally{if(!selected)nativeBodies.remove(animal.id);}
   return selected;
  }
  function carryCenterAvailable(worker){
   return operational(game.structures[0])&&worker.centerId===game.structures[0].id&&
    game.workers.length===1&&!game.plants.some(p=>p.alive);
  }
  function currentCarrySpawn(request){
   if(!request.valid()||game.workers[0]!==request.carrier||
      !(request.crop?operational(game.structures[0])&&request.crop.selection.target.alive:
        carryCenterAvailable(request.carrier)))return null;
   const execution=recoveryExecution({kind:16,actorId:request.carrier.id});
   return execution&&!execution.arrived?execution:null;
  }
  // The legacy acknowledged protocol still publishes the intermediate stop.
  if(mixedFlight&&presentation==='draw')nav.deferCarryRaidSpawn=request=>{
   if(!nativeBodies||!request.valid())return false;
   let crop=null;
   if(!carryCenterAvailable(request.carrier)){
    crop=request.previewCrop();
    if(!crop)return false;
    const {animal,selection}=crop;
    const approach=planner.sweptCarryFlightApproach(animal,selection.target,selection.approach,nav);
    if(!approach)return false;
    crop={animal,selection:{...selection,approach}};
   }
   request={...request,crop};
   if(!currentCarrySpawn(request))return false;
   if(deferredCarrySpawn||carryRaidAdvance)throw Error('Native Carry raid already has a deferred spawn');
   deferredCarrySpawn=request;
   return true;
  };
  function carrySpawnRecoveryCurrent(owner){
   const current=planner.nativeWorldResourceBoundary();
   if(!nativeProduction.isQuiesced(owner.receipt)||!sameNativeWorldBoundary(current,owner.worldBoundary))return false;
   if(owner.acquired){
    const source=planner.stoppedTaskHomeRecovery(owner.nativeRoute.actorId);
    return !!source?.carry&&stoppedCarryPublicationMatches(game,source)&&
      sameNativeWorldBoundary(current,source.reference.worldBoundary)&&
      sameNativeRouteReference(source.bodyReference.nativeRoute,owner.nativeRoute)&&
      planner.nativeCausalClock()?.committedThrough===game.elapsed&&
      session.core.wasm.spatial_body_count()===1;
   }
   const delivery=currentCarrySpawn(owner.request);
   return !!delivery&&sameNativeWorldBoundary(current,owner.worldBoundary)&&
      sameNativeWorldBoundary(current,delivery.binding.reference.worldBoundary)&&
      sameNativeRouteReference(delivery.nativeRoute,owner.nativeRoute)&&
      recoveryGateCurrent(16,delivery);
  }
  function carryRecoveryKind(owner){return owner.acquired?25:16;}
  function finishCarryRaidAnimal(owner){
   const clock=planner.nativeCausalClock(),{spawn,proof}=owner.acquired;
   if(!prepareRaidFlightAnimal(spawn,proof,owner.request.crop)||
      !['committed','unchanged'].includes(planner.commitNativeCausalClock({rate:clock.rate,paused:clock.paused}).status))
     throw Error('Native Carry raid could not declare the animal at the stopped Home origin');
  }
  async function retireDeferredCarrySpawn(owner,error){
   const {consumer,resources,worldBoundary,request}=owner;
   if(closed||!owner.receipt||!worldBoundary||!carrySpawnRecoveryCurrent(owner)||
      !owner.lossHoldId&&!resources.retirementObserved()&&!consumer.connections().current?.drained)throw error;
   if(!owner.lossHoldId)await waitForAdvanceLossClaim(owner,error);
   const [retired]=await Promise.all([
    resources.settleForRecovery({waitForRetirement:true}),consumer.waitForTerminalDraw()
   ]);
   const terminal=consumer.connections().current;
   if(closed||carryRaidAdvance!==owner||consumer!==nativeIntentControl||resources!==nativeResourcePreparation||
      !retired?.terminal||!retired.callbacksSettled||!terminal?.drained||
      !sameNativeWorldBoundary(worldBoundary,terminal.worldBoundary)||!carrySpawnRecoveryCurrent(owner))
    throw Error('Deferred Carry spawn changed during Draw retirement');
   carryRaidLoss=owner;
   carryRaidAdvance=null;
   return {version:1,holdId:owner.lossHoldId,worldBoundary,at:request.at};
  }
  function finishCarryRaid(getAdvanceResult){
   const request=deferredCarrySpawn;
   if(!request)return null;
   if(carryRaidAdvance)throw Error('Native Carry raid cut is already owned');
   deferredCarrySpawn=null;
   const owner={controller:new AbortController(),failure:null,request,getAdvanceResult};
   carryRaidAdvance=owner;
   return (async()=>{
    try{
     const delivery=currentCarrySpawn(request),resources=nativeResourcePreparation,consumer=nativeIntentControl;
     const detached=presentation==='none';
     if(!delivery||!nativeProduction||!detached&&(!resources||!consumer))
      throw Error('Native Carry raid requires its exact prepared stop');
     // The cut belongs to the delivery and its crate. Only the historical
     // coupled consumer needs to yield its route before the native stop.
     if(!detached){
      Object.assign(owner,{consumer,resources,nativeRoute:delivery.nativeRoute,worldBoundary:planner.nativeWorldResourceBoundary()});
      owner.receipt=await nativeProduction.quiesce();
      if(closed||owner.controller.signal.aborted||nativeResourcePreparation!==resources||nativeIntentControl!==consumer)
       throw Error('Native Carry raid consumer changed');
     }
     const clock=planner.nativeCausalClock();
     if(!clock||!['committed','unchanged'].includes(planner.commitNativeCausalClock({rate:clock.rate,paused:clock.paused}).status))
      throw Error('Native Carry raid lacks its spawn clock');
     const worker=request.carrier;
     const result=await planner.stopNativeCarryFlightAfterGpuQuiescence({actorId:worker.id,
      getPublication:detached?null:()=>nativeIntentControl,carryFlight:{crateId:delivery.crateId,raidSpawnSequence:request.raidSpawnSequence},
      signal:owner.controller.signal,sourceStillCurrent:()=>!!currentCarrySpawn(request),confirmCarryStop:true,
      prepareResources:detached?null:({resources:proposal,signal})=>resources.prepareNativeGateResources(proposal,{signal,minSequence:sequence,confirmCarryStop:true})});
     if(result.status!=='committed')
      throw Error('Native Carry raid stop '+result.status+(result.error?': '+result.error:''));
     if(!detached)result.submitted.catch(()=>{});
     const proof=result.nativeTaskRouteStopBinding,spawn=request.commit();
     planner.finishCarryRaidSpawn(game,worker,spawn,proof);
     nav.projectNativeGateLeaves?.();
     owner.acquired={spawn,proof};owner.worldBoundary=proof.reference.worldBoundary;
     if(!detached)await result.submitted;
     finishCarryRaidAnimal(owner);
     if(!detached)nativeProduction.resume(owner.receipt,{deferWake:true});
     carryRaidAdvance=null;
    }catch(error){
     try{return await retireDeferredCarrySpawn(owner,error);}
     catch(failure){owner.failure=failure;throw failure;}
    }
   })();
  }
  function prepareColdNativeCrop(){
   if(nativeBodies||restoringPhysics||physicsInitializing||physics?.actorIds.length||!session.core.wasm.nav_animal_crop_state||
      game.biome==='desierto'&&game.workers.length)return;
   const animal=game.raid?.animals[0];
   const retreat=nativeRetreatSubject(game,animal);
   if(!animal||!retreat&&!nativeCropRouteSubject(game,animal)||nativeGateOwners.length||!game.workers.every(w=>planner.nativeWorkerHomeInactive(w.id))||
      session.core.wasm.spatial_body_count()!==0)return;
   // This endpoint explicitly asks for native draw control. Bootstrap only an
   // unchanged resting animal before the first advance of this saved route.
   const bodies=createSpatialDynamicBodies(session.core.wasm);
   try{
    const body=bodies.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
    const requested=retreat?planner.requestRestoredAnimalRetreat(game,animal,body):
      animal.status==='attacking'?planner.requestRestoredAnimalStrike(game,animal,body):
      planner.requestNativeAnimalCropRoute(game,animal,body);
    if(!requested){bodies.dispose();return;}
    nativeBodies=bodies;
    if(planner.commitNativeCausalClock({paused:game.pauses.length>0}).status!=='committed')throw Error('Native crop request lacks its causal clock');
    installNativeProduction();
   }catch(error){if(nativeBodies!==bodies)bodies.dispose();throw error;}
  }
  function prepareColdNativeEncounter(){
   if(!savedEncounter||nativeBodies)return;
   if(!nativeBootstrap||!encounterAtLoad||restoringPhysics||physicsInitializing||
      physics?.actorIds.length||nativeGateOwners.length&&savedEncounter.version<3||session.core.wasm.spatial_body_count()!==0)
     throw Error('Native encounter checkpoint requires a fresh compatible authority');
   const {marker,worker,animal}=nativeEncounterCheckpointActors(game,savedEncounter);
   const bodies=createSpatialDynamicBodies(session.core.wasm);
   try{
    const body=bodies.publish(worker.id,{x:worker.x,z:worker.z,radius:WORKER_SPATIAL_PROFILE.radius,kind:0,flags:1});
    if(nativeGateOwners.length){
     const openings=nativeGateOwners.map(g=>g.gateOpen);
     const bindings=gateBindings=createSpatialGateIntents(session,game);
     if(!bindings.bindWorker(worker.id,body))throw Error('Native restored worker body binding rejected');
     installColdGates(bindings);
     if(nativeGateOwners.some((g,i)=>g.gateOpen!==openings[i]))throw Error('Saved encounter lost its gate opening');
    }
    planner.restoreEncounterWorker(game,marker,body);
    if(animal){
     const animalBody=bodies.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
     const accepted=marker.version>=3?planner.restoreEncounterApproach(game,animal,animalBody):
       planner.requestRestoredAnimalRetreat(game,animal,animalBody,marker);
     if(!accepted)throw Error('Native encounter checkpoint could not rebuild the animal action');
     if(marker.version>=6)nav.nativeFarmBirthContact.restore(game,{marker,worker,animal},body,animalBody);
    }
    nativeBodies=bodies;
    if(planner.commitNativeCausalClock({paused:restoringFarmBirth||game.pauses.length>0}).status!=='committed')
      throw Error('Native encounter checkpoint lacks its fresh clock');
    installNativeProduction();
   }catch(error){if(nativeBodies!==bodies)bodies.dispose();throw error;}
  }
  function prepareLiveCenterAttack(event){
   if(!liveCenterClockArmed||nativeBodies||physicsInitializing||physics?.actorIds.length||!nativeCenterAttackCohort(game)||
      !game.raid?.daytime||game.raid.id!==event.raidFacts?.id||event.simulationTime!==game.elapsed||
      game.raid.animals.length!==1||session.core.wasm.spatial_body_count()!==0)return;
   const [animal]=game.raid.animals;
   if(animal.species!=='warthog'||animal.targetId||animal.status!=='entering')return;
   const selected=targetFor(game,animal,nav);
   if(!selected||selected.shieldId||selected.native||!selected.approach.path?.length||
      !nativeLiveCenterAttackSite(game,animal,selected.target,selected.approach.point,nav))return;
   const bodies=createSpatialDynamicBodies(session.core.wasm);
   try{
    const body=bodies.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
    if(!planner.requestNativeCenterBirth(game,animal,selected,body))return;
    assignRaidTarget(game,animal,{...selected,approach:{point:selected.approach.point,path:null}},nav);
    nativeBodies=bodies;
    if(planner.commitNativeCausalClock({paused:game.pauses.length>0}).status!=='committed')throw Error('Native center birth lacks its causal clock');
    installNativeProduction();
   }finally{if(nativeBodies!==bodies)bodies.dispose();}
  }

  let guardianShieldExit=null,reservedLanding=null;
  function soleGuardianImpact(){
   return game.raid?.animals.length===1?guardianImpacts.get(game.raid.animals[0]):null;
  }
  function guardianSubject(state,animal){
   return nativeShelteredCropRaid(state,animal)||nativeShelteredPressureWave(state)&&state.raid.animals.includes(animal);
  }
  function shelteredOrReturning(worker){
   if(planner.nativeWorkerHomeInactive(worker.id))return true;
   if(!returningFromShift(game,worker))return false;
   const source=worker.nativeRouteAdmission==='native-home'?planner.nativeHomeRouteExecution(worker.id)?.binding.reference.sourceRequest:planner.nativeHomeRequestReference(worker.id);
   return !!source&&returningFromShift(game,worker,source);
  }
  function interruptNativeGuardianMotion(state,animal){
   if(state!==game||!nativeBodies||
      !guardianSubject(game,animal)||guardianImpacts.has(animal)||
      !game.workers.every(shelteredOrReturning))return false;
   // A Shield that missed this route can advance the world ticket while
   // WASM continues to own the exact same acquired animal binding.
   const cut={sharedCut:true,wave:nativeShelteredPressureWave(game)};
   const motion=animal.status==='attacking'?planner.nativeAnimalCropStrikeExecution(animal.id,cut):
    planner.nativeAnimalCropRouteExecution(animal.id,{...cut,allowInitialTangent:true,allowArrivedApproach:true});
   const waiting=!motion&&animal.status!=='attacking'&&planner.interruptibleAnimalApproach(animal.id);
   const source=motion||waiting;
   if(!source||source.bodyId!==nativeBodies.id(animal.id)||
      (source.binding?.reference.purpose??source.purpose)==='retreat')return false;
   const interrupted=planner.interruptNativeGuardianMotion(animal,source);
   if(!interrupted)throw Error('Guardian hit did not release the acquired animal motion');
   const {reference,terminal,assignmentSequence}=source.binding??{};
   // Before the first advance a newly spawned animal still has no Game
   // heading or gait. Carry the certified origin into the physics handoff.
   // An approach acquired at this very cut may already start inside the
   // walking radius. Use the executed gait before the first Game step.
   if(source.running===false&&animal.status==='entering')animal.status='walking';
   animal.heading??=source.yaw;
   animal.motionPhase??=source.phase;
   guardianExits.delete(animal);
   guardianImpacts.set(animal,{animal,interrupted,impact:animal.magicImpact,remaining:animal.hitsRemaining,
     reference,assignmentSequence,terminalPhase:terminal?.phase??reference?.phase??source.phase});
   return true;
  }
  function nativeGuardianImpactCurrent(state,animal=state.raid?.animals.length===1?state.raid.animals[0]:null){
   const record=guardianImpacts.get(animal);
   return state===game&&!!record&&animal===record.animal&&guardianSubject(game,animal)&&
    animal.magicImpact===record.impact&&animal.targetId===null&&animal.reservation===null&&animal.hitsRemaining===record.remaining&&
    (record.interrupted.retreat?animal.magicHealth===0&&animal.status==='retreating':animal.magicHealth>0)&&
    nativeBodies.id(animal.id)===record.interrupted.body&&physics?.supports(animal.id)&&
    planner.nativeGuardianApproachCurrent(record.interrupted)&&game.workers.every(shelteredOrReturning);
  }
  function resumeNativeGuardianImpact(state,animal){
   const record=guardianImpacts.get(animal);
   if(record?.animal!==animal)return false;
   if(!nativeGuardianImpactCurrent(state,animal)||animal.magicDown||animal.recovery||
      !record.interrupted.retreat&&!['entering','walking'].includes(animal.status))
    throw Error('Invalid current Guardian impact owner');
   if(guardianShieldExit?.record===record){
    if(guardianShieldExit.end!==state.elapsed||guardianShieldExit.reached)
     throw Error('Guardian exit changed the reserved Shield substep');
    guardianShieldExit.reached=true;
    return true;
   }
   const exit=record.interrupted.retreat?nativeRetreatSubject(game,animal):null;
   const sectors=exit?(nav.spatialSectorRevision?.(animal.radius,false)??0):0;
   // A defeated animal may land in a pocket with no traversable exit.
   // Keep the body while searching, but never hold dawn on an unchanged map.
   const blocked=record.blocked;
   if(exit&&blocked&&state.elapsed<blocked.retryAt&&blocked.sectors===sectors&&blocked.topology===nav.version)return true;
   const body=nativeBodies.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
   if(body!==record.interrupted.body)throw Error('Guardian exit changed its native body');
   const selected=record.interrupted.retreat?null:targetFor(game,animal,nav,false,record.interrupted);
   if(record.interrupted.retreat){
    const result=planner.requestNativeGuardianRetreat(game,animal,record.interrupted);
    if(result!=='pending'){
     const since=blocked?.since??state.elapsed;
     if(state.elapsed-since>=RETREAT_SEARCH_SECONDS){
      if(!nativeBodies.remove(animal.id))throw Error('Blocked retreat lost its native body');
      guardianImpacts.delete(animal);
      finishUnknownRetreat(state,animal,nav,'recovered-exit-search-exhausted',since);
      return true;
     }
     record.blocked={sectors,topology:nav.version,since,retryAt:state.elapsed+1};
     if(result==='unknown')nav.requestRaidConnectivity?.(animal,exit,animal.radius);
     return true;
    }
   }else{
    if(!selected?.target||selected.unknown){
     // Recovery can end before a target is free. Rejoin the wave queue
     // at the landing point, so a later hit owns a fresh interruption.
     if(nativeShelteredPressureWave(game)&&planner.resumeWaveWait(game,animal,record.interrupted)){
      guardianImpacts.delete(animal);
      animal.hitApplied=false;
      enqueueWait(game,animal,selected?.waitReason);
     }
     return true;
    }
    if(!selected.native&&(selected.shieldId||!selected.approach.path?.length||
       !planner.requestNativeGuardianApproach(game,animal,selected,record.interrupted)))
     throw Error('Guardian exit could not declare the native successor');
    assignRaidTarget(game,animal,{...selected,approach:{point:selected.approach.point,path:null}},nav);
   }
   const pending=planner.nativePendingAnimalCrop(animal.id);
   if(pending?.actorId!==record.interrupted.actor||pending.bodyId!==body||
      !(pending.requestSequence>record.interrupted.revocation))
    throw Error('Guardian exit lost the declared request');
   guardianExits.set(animal,{...record,pending});
   guardianImpacts.delete(animal);
   return true;
  }
  nav.interruptNativeGuardianMotion=interruptNativeGuardianMotion;
  nav.nativeGuardianImpactCurrent=nativeGuardianImpactCurrent;
  nav.tryGuardianLanding=(animal,from,to)=>{
   const wasm=session.core.wasm,body=nativeBodies.id(animal.id);
   if(!body||!guardianImpacts.has(animal))throw Error('Missing native landing owner');
   session.actorSectorRevision({worker:false,species:animal.species});
   // Keep the clear prefix in the spatial index. Later falls in this
   // substep see it, and an acquired corridor can still veto the move.
   return wasm.spatial_animal_attack_segment_clear(from.x,from.z,to.x,to.z,animal.radius)===1&&
     nativeBodies.clear(animal.id,from,to,-1)&&
     (reservedLanding===animal||wasm.spatial_body_upsert(body,to.x,to.z,animal.radius,1,1)===1);
  };
  nav.resumeNativeGuardianImpact=resumeNativeGuardianImpact;
  function admitReturningWorkers(event){
   if(!nativeWorkerLifecycle||!nativeBodies||!(nativeSingleCenterNight(game)||nativePressureWaveMembers(game.raid))||
      game.raid.id!==event.raidFacts?.id||event.simulationTime!==game.elapsed||game.raid.animals[0].targetId)return;
   const roster=game.workers.filter(w=>!planner.nativeWorkerHomeInactive(w.id));
   if(!roster.length||session.core.wasm.spatial_body_count()!==roster.length)return;
   const sources=roster.map(worker=>worker.nativeRouteAdmission==='native-home'?
     planner.nativeHomeRouteExecution(worker.id):planner.nativeHomeRequestReference(worker.id)??planner.releasedWorkFlightSource(game,worker));
   const spawn=Number(event.id.slice(6));
   if(sources.some((e,i)=>{
    const w=roster[i];
    const pose=e?.pose??e;
    return !e||e.arrived||(e.kind!=='native-home-request-reference'&&e.executedThrough!==game.elapsed)||e.binding?.reference.sourceRequest?.raidSpawnSequence||
      w.status!=='fleeing'||w.taskId||w.crateId||w.incapacitated||w.raidReturn||w.recovery||w.fallRemaining||
      w.heading!==pose.yaw||['x','z','runPhase','walkPhase','carryPhase','runRemaining'].some(k=>w[k]!==pose[k]);
   }))return;
   const requests=planner.requestNativeReturnFlights(sources,spawn);
   for(const [i,w] of roster.entries()){
    const request=requests?.[i];
    if(!request)throw Error('Return lost at raid birth '+w.id);
    if(sources[i].crateId){delete w.nativeDelivery;delete w.deliveryApproach;}
    recordReturnFlight(game.raid,w,request);
    Object.assign(w,{nativeRouteAdmission:'pending-raid-flight-resources',destinationId:null,running:false,gateWaiting:false});
   }
   return roster.length;
  }
  function prepareShelteredRaidWave(event){
   const retreatOnly=nativeRuinedPressureWave(game);
   if(!nativeWorkerLifecycle||!nativeBodies||!civilShieldPhysicsAvailable()||
      !nativeShelteredPressureWave(game)||!retreatOnly&&!game.structures.some(operational)||
      session.core.wasm.spatial_body_count()!==game.workers.filter(w=>returningFromShift(game,w)).length||
      !game.workers.every(shelteredOrReturning))return;
   const {raid}=game,facts=event.raidFacts,index=raid.waveIndex??0;
   if(index>0?(event.type!=='RaidWaveSpawned'||activeCropWave!==raid.animals):
      (event.type!=='RaidSpawned'||activeCropWave===raid.animals))return;
   const animals=nativePressureWaveMembers(raid);
   const spawn=Number(event.id.slice(6));
   if(!Number.isSafeInteger(spawn)||spawn<1||facts?.id!==raid.id||(facts.waveIndex??0)!==index||facts.actors?.length!==animals.length||
      event.simulationTime!==game.elapsed||animals.some((animal,i)=>{
       const source=facts.actors[i];
       return animal.status!=='entering'||animal.targetId||animal.reservation||animal.path||
        source.id!==animal.id||source.species!==animal.species||
        animal.x!==source.spawn.x||animal.z!==source.spawn.z||animal.hitsRemaining!==source.hitsRemaining||
        animal.exit.x!==source.exit.x||animal.exit.z!==source.exit.z;
      })||Object.keys(raid.reservations).length)return;
   planner.flushWorldEvents();
   const before=animals.map(animal=>({...animal})),waitRevision=raid.waitRevision,rows=[];
   let declared=false;
   try{
    for(const animal of animals){
     const body=nativeBodies.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1});
     rows.push({animal,body});
    }
    declared=planner.declareLiveAnimalWave(game,rows,spawn,animal=>{
     if(retreatOnly)return 'stationary';
     const selected=targetFor(game,animal,nav);
     if(selected?.unknown&&selected.waitReason!=='contention')return 'unknown';
     if(selected?.unknown&&selected.waitReason==='contention'||!selected&&occupiedEligibleGroup(game,animal,plant=>canAttackCrop(game,plant)))
      return 'contention';
     if(selected?.target?.kind==='center'||selected?.target?.kind==='wall'){
      if(!planner.requestNativeWaveStructure(game,animal,selected,nav))return false;
      assignRaidTarget(game,animal,{...selected,approach:{point:selected.approach.point,path:null}},nav);
      return true;
     }
     if(!selected?.native||!selected.target?.alive||selected.shieldId)return false;
     assignRaidTarget(game,animal,selected,nav);
     return true;
    });
    if(!declared)throw Error('Native raid wave birth could not reserve every approach');
    const required=new Set();
    for(const animal of animals)if(animal.targetId)addNativeWaveCorridor(required,animal);
    liveCropWaveTerrain=[...required];
    activeCropWave=raid.animals;
   }finally{
    if(!declared){
     for(const {animal} of rows)nativeBodies.remove(animal.id);
     for(let i=0;i<animals.length;i++){
      const animal=animals[i],source=before[i];
      for(const key of Object.keys(animal))if(!Object.hasOwn(source,key))delete animal[key];
      Object.assign(animal,source);
     }
     for(const key of Object.keys(raid.reservations))delete raid.reservations[key];
     if(waitRevision===undefined)delete raid.waitRevision;
     else raid.waitRevision=waitRevision;
    }
   }
  }
  function waveCorridor(animal,motion=planner.nativeAnimalCropState(animal.id)){
   return nativeAnimalCheckpointCorridor(animal,motion,{
    cropApproach:!motion?.purpose||motion.purpose==='wall',gateApproach:motion?.purpose==='gate',
    centerApproach:motion?.purpose==='center',pendingRetreat:motion?.purpose==='retreat'});
  }
  function addNativeWaveCorridor(required,animal){
   const {path}=waveCorridor(animal);
   addRaidCorridorChunks(required,animal,path);
  }
  nav.noteNativeWaveCorridor=animal=>{
   if(game.raid?.animals!==activeCropWave||!activeCropWave.includes(animal))throw Error('Another wave owns the native corridor');
   const required=new Set(liveCropWaveTerrain);
   addNativeWaveCorridor(required,animal);
   liveCropWaveTerrain=[...required];
  };
  function armLiveCenterClock(){
   const plan=game.dayPlan;
   if(liveCenterClockArmed||nativeBodies||game.raid||game.result||restoringPhysics||physicsInitializing||physics?.actorIds.length||
      !session.core.wasm.nav_animal_plan_center_birth||game.workers.length||!nativeCenterAttackCohort(game)||
      !plan||plan.done||plan.group?.length!==1||plan.group[0]!=='warthog'||!nativeLiveCenterRaidCanArm(game,plan))return;
   // The Draw consumer needs the causal clock in its first baseline, while
   // the cohort is still empty. RaidSpawned will add the first route request.
   if(!['committed','unchanged'].includes(planner.commitNativeCausalClock({paused:!!game.pauses.length||!!game.result}).status))
    throw Error('Native center birth cannot establish its initial clock');
   liveCenterClockArmed=true;
  }
  function admitPendingNativeBirths({force=false}={}){
   if(!nativeBodies||!nativeBirthsPending)return;
   const dependency=()=>`${nativeBodies.revision()}:${session.core.wasm.nav_intent_transition_sequence()}`;
   const revision=dependency();if(!force&&revision===nativeBirthRevision)return;
   const bindings=createSpatialGateIntents(session,game);let changed=false,pending=false;
   for(const worker of game.workers){
    if(nativeBodies.id(worker.id)!==undefined)continue;
    const source=worker.nativeRouteAdmission==='pending-farm-arrival-resources'?planner.projectNativeFarmArrivalDeclaration(game,worker):worker.nativeRouteAdmission==='pending-home-resources'?planner.nativeHomeDeclarationReference(worker.id):worker.nativeRouteAdmission==='pending-resources'?planner.pendingTaskRoute(worker.id):null;
    if(!source)continue;
    const origin=source.pose??source.origin;if(origin.x!==worker.x||origin.z!==worker.z)throw Error('Native newborn differs from its declared origin');
    const body=nativeBodies.admit(worker.id,{x:worker.x,z:worker.z,radius:WORKER_SPATIAL_PROFILE.radius,kind:0,flags:1});
    if(body===null){pending=true;continue;}
    if(!bindings.bindWorker(worker.id,body))throw Error('Native newborn body binding rejected');changed=true;
   }
   nativeBirthsPending=pending;nativeBirthRevision=dependency();
   // Declaring a new worker changes the intent sequence even when another
   // body occupies the arrival point. Publish that declaration at the
   // current cut before accepting another command at the same time.
   const clock=planner.nativeCausalClock();
   if(changed||clock?.intentSequence!==session.core.wasm.nav_intent_transition_sequence()){
    const receipt=planner.commitNativeCausalClock({rate:clock?.rate??1,paused:!!game.pauses.length||!!game.result});
    if(!['committed','unchanged'].includes(receipt.status))throw Error('Native newborn body clock unavailable');
   }
  }
  function setNavigationView(view){if(!view||!Array.isArray(view.bounds)||![view.eye?.x,view.eye?.z,view.target?.x,view.target?.z].every(Number.isFinite))throw TypeError('Invalid navigation view');nav.setActiveBounds(view.bounds);nav.setRaidView(view.eye,view.target);}
  if(navigationView!==null)setNavigationView(navigationView);
  function cropWaveTerrain(){return game.raid?.animals===activeCropWave?liveCropWaveTerrain:[];}
  let coldWaveTerrainPublication=null;
  function residency(){
   const wave=cropWaveTerrain();
   const required=[...new Set([...raidResidentDemand(game,nav),...workerChunkDemand(game),...wave])].sort();
   const missing=required.filter(key=>!loaded.has(key));
   const production=missing.length>1&&missing.length<=MAX_COLD_RAID_CHUNK_BATCH&&
    retainTerrainHistory&&prepareNativeTerrainResources&&wave.some(key=>!loaded.has(key))?nativeProduction?.status():null;
   const coldWaveBatch=production?.phase==='idle'&&!planner.nativeWorldResourceBoundary();
   return {required,missing,...(coldWaveBatch?{coldWaveBatch:true}:{})};
  }
  // Cinematic presentation is not restorable; do not persist its transient pause.
  function settledGateCheckpointPose(gate){
   const pose=gateBindings?.read(gate.id);
   return validGateOpening(gate.gateOpen)&&pose?.sampledAt===game.elapsed&&
    pose.opening===gate.gateOpen&&pose.target===gate.gateOpen&&pose.endsAt<=game.elapsed;
  }
  function settledGateCohort(owner){
   return nativeGateOwners.includes(owner)&&nativeGateOwners.every(gate=>
    (gate===owner||gate.status==='intact')&&settledGateCheckpointPose(gate));
  }
  function hasNightClosingGate(){
   return nativeWorkerLifecycle&&nativeDesertShelteredCenterRaid(game,game.raid?.animals[0])&&
     nativeGateOwners.some(gate=>{
       const pose=gateBindings?.read(gate.id);
       return pose?.target===0&&pose.opening>0&&pose.endsAt>game.elapsed;
     });
  }
  function refugeReturnCheckpoint(){
   if(!(ordinaryRaidFlight||savedFlight||savedRefuge||mixedFlight&&game.biome==='desierto')||
      restoringShelteredMotors||game.raid?.daytime!==true||game.workers.length!==1||
      game.workers[0].status!=='home'||!civilShieldPhysicsAvailable())return null;
   const gates=nativeDesertRefugeLayout(game)?.gates??[];
   const moving=gates.filter(gate=>!settledGateCheckpointPose(gate));
   const motors=moving.length?planner.nativeRefugeClosingGatePrograms():null;
   if(motors&&(motors.length!==moving.length||gates.some(gate=>
      !motors.some(row=>row.id===gate.id)&&(moving.includes(gate)||gate.gateOpen!==0))))return null;
   const centerRoute=shelteredCenterRetreat(game)??shelteredCenterApproach(game),crop=shelteredCropCheckpointAnimal(game,true);
   const route=centerRoute??(crop?.status!=='attacking'?crop:null);
   const strike=route?null:shelteredCenterStrike(game)??crop;
   const actor=route??strike;
   if(!actor)return null;
   const motion=planner.nativeAnimalCropState(actor.id);
   if(!motion||motion.shieldPolygon||
      (actor.status==='retreating'?motion.purpose!=='retreat':motion.target!==Number(actor.targetId.split('-').at(-1))))return null;
   const routeReady=route&&(motion.mode===1||motion.mode===2&&(motion.purpose!=='retreat'||!motion.arrived));
   const strikeReady=strike&&(motion.purpose==='center'||crop===strike&&!motion.purpose)&&
     (motion.mode===3&&strike.attackId==='attack-'+motion.strike.attackId||
      strike===savedStrike&&motion.mode===5&&strike.attackId==='attack-'+motion.restore.attackId);
   return routeReady||!motors&&strikeReady?planner.nativeRefugeReturnCheckpoint(gates,motors):null;
  }
  async function runGateMotionAdvance(operation){
   const owner=gateMotionAdvance={controller:new AbortController()};
   try{return await operation(owner);}
   finally{owner.controller.abort();gateMotionAdvance=null;}
  }
  function recoverableGateMotion(owner){
   return owner.unattended?!!(owner.acquired||owner.pending):!!owner.previous;
  }
  function closingGateRecoveryRoute(key,{execution}){
   const kind=execution?.kind==='native-idle-cycle-execution'?21:26;
   return {version:2,[key]:true,members:execution?[{kind,actorId:execution.actorId}]:[]};
  }
  function matchesClosingGateRecoveryRoute(key,route,source){
   const members=closingGateRecoveryRoute(key,source).members;
   return route.members?.length===members.length&&members.every((member,i)=>
     route.members[i]?.kind===member.kind&&route.members[i]?.actorId===member.actorId);
  }
  function pendingGateMotionSource(owner){
   const pending=owner?.pending,live=pending&&unattendedGateMotors();
   return live&&!owner.acquired&&sameNativeWorldBoundary(pending.worldBoundary,planner.nativeWorldResourceBoundary())&&
      pending.proposal.worldBoundary.effectiveTime===game.elapsed&&pending.proposal.gates.length===live.expected.size&&
      pending.proposal.gates.every(gate=>gate.rows[1]===live.expected.get(gate.entityId))&&
      (owner.idle?sameNativeIdleCycleAttestation(owner.idle,live.idle?.binding):!live.idle)?
      {pendingGateMotion:pending,...(live.idle?{execution:live.idle}:{})}:null;
  }
  async function commitClosingGateMotion(expected,motors,owner){
   const at=game.elapsed;
   const {signal}=owner.controller,control=nativeIntentControl,preparation=nativeResourcePreparation;
   let submission,declined=false;
   try{
    const detached=presentation==='none';
    if(!detached)owner.receipt=await nativeProduction.quiesce();
    const result=await planner.prepareNativeGateMotionAfterGpuFence({getPublication:detached?null:()=>nativeIntentControl,enabled:true,staticObjects:true,
     signal,retainedIdleCycle:owner.idle,validateMotion(resources){
      if(game.elapsed!==at||resources.worldBoundary.effectiveTime!==at)throw Error('Native closing gate clock changed');
      if(resources.gates.length!==expected.size||resources.gates.some(gate=>{
          const motor=motors.get(gate.entityId),opening=expected.get(gate.entityId);
          return opening===undefined||gate.rows[1]!==opening||(motor?
            gate.rows.length!==4||gate.rows[3]!==motor.target||Math.abs(gate.endTime-motor.end)>1e-9:
            gate.rows.length!==2);
         })){
        declined=!!owner.idle;
        throw Error('Native gate proposal differs from the closing motors');
      }
     },prepareResources:detached?null:async({resources})=>{
      if(owner.unattended)owner.pending=copyPendingGateMotion({version:1,worldBoundary:owner.previous,proposal:resources},owner.previous);
      // The admission signal reaches GO. The advance owns the submission wait.
      const packet=await nativeResourcePreparation.prepareNativeGateResources(resources,{signal,
       minSequence:sequence,confirmGateMotion:true});
      return {preparedWorldBoundary:packet.preparedWorldBoundary,valid:packet.valid,
       commit(data){owner.acquired=data.worldBoundary;submission=packet.commitAndWaitForSubmission(data);submission.catch(()=>{});return true;},
       abort(){if(!submission)packet.abort();}};
     }});
    if(owner.idle&&(declined||result.stationaryClosureBlocked)&&!owner.pending)return null;
    if(result.status!=='committed')throw Error(result.error??'Native closing gate admission '+result.status);
    if(detached){owner.acquired=result.worldBoundary;return;}
    if(!submission)throw Error('Missing native closing gate submission');
    const submitted=await submission;
    if(submitted.sequence!==result.receipt.preparedFrameSequence||submitted.elapsed!==at||
       !sameNativeWorldBoundary(submitted.worldBoundary,result.worldBoundary))
     throw Error('Closing gate submission changed the frozen clock');
   }catch(error){
    const world=owner.acquired??owner.previous;
    if(closed||!owner.receipt||!recoverableGateMotion(owner)||
       !sameNativeWorldBoundary(world,planner.nativeWorldResourceBoundary())||
       !owner.lossHoldId&&!preparation.retirementObserved()&&!control.connections().current?.drained)throw error;
    if(!owner.lossHoldId)await waitForAdvanceLossClaim(owner,error);
    const [terminal,retired]=await Promise.all([
     control.waitForTerminalDraw(),preparation.settleForRecovery({waitForRetirement:true}),
    ]);
    if(closed||gateMotionAdvance!==owner||control!==nativeIntentControl||preparation!==nativeResourcePreparation||
       !terminal||!retired?.terminal||!retired.callbacksSettled||game.elapsed!==at||
       !sameNativeWorldBoundary(world,planner.nativeWorldResourceBoundary())||
       owner.acquired&&!planner.nativeRefugeClosingGateRecovery()||
       owner.unattended&&!owner.acquired&&!pendingGateMotionSource(owner)||
       !nativeProduction.isQuiesced(owner.receipt))throw Error('Cold gate loss changed its held source');
    owner.retirement=retired;gateMotionLoss=owner;
    return {gateMotionRecovery:{version:1,holdId:owner.lossHoldId,worldBoundary:world,
      ...(owner.unattended&&!owner.acquired?{pendingAt:at}:{})}};
   }finally{
    if(owner.receipt&&!owner.retirement&&!closed)nativeProduction.resume(owner.receipt,{deferWake:true});
   }
  }
  async function restoreShelteredClosingGates(owner){
   const cut=restoringShelteredMotors,animal=savedRaidRoute,at=game.elapsed;
   if(at!==cut.at||game.raid?.animals[0]!==animal)throw Error('Saved sheltered motor cut changed');
   if(planner.nativeAnimalCropState(animal.id)?.mode===1)await nativeProduction.wake();
   const execution=planner.nativeAnimalCropRouteExecution(animal.id,{allowInitialTangent:cut===confirmedNightGateClosing});
   if(!execution||execution.executedThrough!==at)throw Error('Saved sheltered motors await their acquired animal');
   const unpublished=nativeProduction.unpublishedAnimalMotion(animal.id,sequence);
   if(unpublished)return {version:1,kind:26,actorId:execution.actorId,worldBoundary:execution.binding.reference.worldBoundary};
   owner.previous=execution.binding.reference.worldBoundary;
   const stopped=await commitClosingGateMotion(new Map(cut.gates.map(row=>[row.id,row.opening])),new Map(cut.motors.map(row=>[row.id,row])),owner);
   if(stopped&&!owner.acquired)return stopped;
   restoringShelteredMotors=null;
   return stopped;
  }
  function unattendedGateMotors(){
   if(!nativeWorkerLifecycle||!nativeBodies||presentation==='draw'&&!nativeResourcePreparation||!nativeGateOwners.some(gate=>gate.gateOpen>0)||
      game.raid||game.pauses.length||game.result||game.initialPreparation||!civilShieldPhysicsAvailable())return null;
   const idle=planner.nativeCivilGateIdleRecovery();
   if(!idle&&(session.core.wasm.spatial_body_count()!==0||
      !game.workers.every(worker=>worker.status==='home'&&planner.nativeWorkerHomeInactive(worker.id))))return null;
   const expected=new Map(),motors=new Map();
   for(const gate of nativeGateOwners){
    if(!settledGateCheckpointPose(gate)||gate.status!=='intact')return null;
    expected.set(gate.id,gate.gateOpen);
    if(gate.gateOpen>0)motors.set(gate.id,{target:0,end:game.elapsed+gate.gateOpen*GATE_MOVE_SECONDS});
   }
   if(idle){
    const worker=game.workers[0],shiftEnd=PROFILES.find(profile=>profile.id===worker.profile)?.end;
    if(shiftEnd===undefined||contractExpired(worker,game))return null;
    // At shift end the same body can leave Idle for Home even when its native
    // Idle cycle still has time left. The whole close must fit both horizons.
    const departureAt=game.elapsed+(shiftEnd-game.time);
    if([...motors.values()].some(motor=>motor.end>idle.endTime||motor.end>=departureAt-1e-9))return null;
   }
   return {expected,motors,idle};
  }
  function nightHomeEndpoint(){
   const [worker]=game.workers;
   if(!nativeWorkerLifecycle||!nativeResourcePreparation||!nativeIntentControl||!civilShieldPhysicsAvailable()||
      game.raid||worker?.nativeRouteAdmission!=='native-home')return null;
   const execution=planner.nativeHomeRouteExecution(worker.id);
   // A cold Home can start beyond the gate it already crossed. The issued
   // refuge endpoint and the live gate layout establish the boundary.
   return nativeNightHomeExecutionAtEndpoint(game,worker,execution)?execution:null;
  }
  function publishedNightHomeCurrent(worker,execution){
   return !closed&&nativeNightHomeExecutionAtEndpoint(game,worker,execution)&&
      sameNativeHomeRouteAttestation(execution.binding,publishedNightHomeEndpoint?.binding)&&
      execution.executedThrough===publishedNightHomeEndpoint.executedThrough;
  }
  function recoverableNightHomeArrivalSource(worker,execution){
   return publishedNightHomeCurrent(worker,execution)&&
      nativeNightHomeEndpoint(planner.nativeWorldResourceBoundary(),execution.binding,game.elapsed);
  }
  function nightHomeRecoveryOwner(execution){
   return {worker:game.workers[0],execution,resources:nativeResourcePreparation,consumer:nativeIntentControl,
     worldBoundary:planner.nativeWorldResourceBoundary(),at:game.elapsed};
  }
  function nightHomeLossCurrent(owner){
   return !!owner&&owner.at===game.elapsed&&recoverableNightHomeArrivalSource(owner.worker,planner.nativeHomeRouteExecution(owner.worker.id))&&
      sameNativeHomeRouteAttestation(owner.execution.binding,publishedNightHomeEndpoint.binding)&&
      sameNativeWorldBoundary(owner.worldBoundary,planner.nativeWorldResourceBoundary());
  }
  function heldGatedRefuge(){
   const current=!closed&&gatedRefugeHold&&civilShieldPhysicsAvailable()&&planner.nativeGatedRefugeRecovery();
   return current&&sameNativeHomeArrivalAttestation(current.refuge,gatedRefugeHold.source.refuge)&&
      JSON.stringify(current.refugeGates)===JSON.stringify(gatedRefugeHold.source.refugeGates)?current:null;
  }
  function liveRaidFlightCheckpointOwners(){
   const worker=nativeRaidFlightWorker(game),admission=worker?.nativeRouteAdmission;
   const gateCollapse=nativeWorkerLifecycle&&admission==='native-home'?nativeRaidFlightGateSuccessor(game):null;
   const movingHome=nativeWorkerLifecycle&&(gateCollapse||nativeMovingHomeCenterRaid(game));
   if(!(movingHome||(mixedFlight||savedFlight)&&game.raid?.daytime)||!worker||
      game.workers.some(peer=>peer!==worker&&!planner.nativeWorkerHomeInactive(peer.id))||
      !['native-home','pending-raid-flight-resources','pending-farm-flight-stop'].includes(admission)||
      !civilShieldPhysicsAvailable())return null;
   const layout=nativeRaidFlightCheckpointLayout(game);
   if(!layout)return null;
   const {gates}=layout;
   if(admission==='pending-farm-flight-stop'){
    if(!gates.length||game.biome!=='desierto')return null;
    const source=planner.nativeRaidFlightFarmCheckpoint();
    if(!source)return null;
    const programs=new Map(source.cut.motors.map(row=>['structure-'+row.gateId,row]));
    for(const gate of gates){
     const program=programs.get(gate.id);
     if(!program){if(!settledGateCheckpointPose(gate))return null;continue;}
     const motor=gateBindings?.read(gate.id);
     if(motor?.sampledAt!==game.elapsed||motor.opening!==gate.gateOpen||
        ['from','target','at','endsAt'].some(key=>program[key]!==motor[key]))return null;
     programs.delete(gate.id);
    }
    if(programs.size)return null;
    return {farmStop:source.cut,gates,pending:{raidSpawnSequence:source.spawnSequence}};
   }
   const movingGates=gates.filter(gate=>!settledGateCheckpointPose(gate));
   if(admission==='pending-raid-flight-resources'){
    const pending=planner.nativeRaidFlightPendingCheckpoint();
    if(!pending)return null;
    if(pending.flightRecoveryHit){
     const [animal]=game.raid.animals;
     const motion=planner.nativeAnimalCropState(animal.id);
     if(movingGates.length||gates.some(gate=>planner.nativeGateCrossings(gate.id)?.length!==0)||motion?.mode!==2||motion.purpose!=='center'||
        motion.body!==nativeBodies?.id(animal.id)||pending.bodyId!==nativeBodies?.id(worker.id)||
        pending.recoveryExit!==RECOVERY_EXIT_SECONDS||!flightRecoveryHomeCurrent(game,worker,pending,0))return null;
     const spawn=game.events.findLast(event=>event.type==='RaidSpawned');
     if(spawn?.id!=='event-'+pending.raidSpawnSequence||!recoveredFlightImpactMatches(game,worker,animal,spawn,pending.home,{
       actorId:pending.actorId,villageId:worker.villageId,spawnSequence:pending.raidSpawnSequence,firstImpact:pending.flightRecoveryHit,
     }))return null;
     return {pending,gates,homeRecovery:{firstImpact:pending.flightRecoveryHit,startedAt:game.elapsed,exitRemaining:pending.recoveryExit}};
    }
    const restoringOpening=savedFlight?.marker.homeOpening&&worker===savedFlight.worker&&game.raid.animals[0]===savedFlight.animal;
    if(restoringOpening)return savedFlight.marker.version===4&&game.elapsed===savedFlight.marker.at&&!movingGates.length&&
      sameCheckpointGateOpenings(gates,savedFlight.marker)?
      {pending,gates,homeOpening:savedFlight.marker.homeOpening}:null;
    if(!movingHome)return movingGates.length?null:{pending,gates};
    if(game.biome!=='desierto')return null;
    const gateIds=planner.nativeRaidFlightPendingGateIds(pending);
    if(!gates.length){
     if(gateIds?.length===0)return {pending,gates};
     const cold=planner.nativeRestoredPendingFlight();
     return cold&&!cold.worldBoundary?{pending,gates}:null;
    }
    if(!movingGates.length||!gateIds)return null;
    const motors=[];
    for(const gate of movingGates){
     const gateId=Number(gate.id.slice('structure-'.length)),motor=gateBindings.read(gate.id);
     if(!gateIds.includes(gateId)||motor?.sampledAt!==game.elapsed||motor.opening!==gate.gateOpen||
        !(motor.opening>motor.from&&motor.opening<1)||motor.target!==1||motor.at>=game.elapsed||motor.endsAt<=game.elapsed)return null;
     motors.push({gateId,from:motor.from,target:1,start:motor.at,end:motor.endsAt});
    }
    return {pending,gates,homeOpening:{waiting:false,motors}};
   }
   const strike=(game.biome==='desierto'||movingHome)&&savedRaidStrike(game.raid.animals[0]);
   const owners=planner.nativeRaidFlightRecoveryExecutions(strike?27:26,{forCheckpoint:true});
   if(strike&&!owners)return null;
   // The kind4 world can follow both admissions. Reuse the exact live
   // removal proof to identify the same two bodies at that later cut.
   const ruin=owners?null:planner.nativeCenterRuinRouteRecovery();
   const home=owners?.[0]??ruin?.home,animal=owners?.[1]??ruin?.execution;
   if(!home||!animal||animal.binding.gateIds.length||animal.binding.reference.purpose==='retreat'&&
      !savedMovingHomeFlightRetreat(game,game.raid.animals[0],worker))return null;
   if(gateCollapse){
    const collapseAt=game.elapsed+gateCollapse.site.gate.collapseRemaining;
    const gate=gateCollapse.site.gate,homeEnd=home.binding.reference.endTime;
    if(!owners||strike||animal.arrived||animal.binding.reference.purpose!=='center'||
       animal.binding.reference.endTime<=collapseAt+.02)return null;
    if(!gateCollapse.collapse.ruinId){
      const crossingRetained=homeEnd>collapseAt+.02&&settledGateCheckpointPose(gate)&&
        !home.binding.gateIds.includes(Number(gate.id.slice('structure-'.length)));
      const homeRetiresBeforeRuin=homeEnd<collapseAt-.02&&settledGateCohort(gate);
      if(!crossingRetained&&!homeRetiresBeforeRuin)return null;
    }
   }
   const request=home.binding.reference.sourceRequest;
   if(request?.flightRecoveryHit){
    const [approach]=game.raid.animals;
    const spawn=game.events.findLast(event=>event.type==='RaidSpawned');
    const start=home.binding.reference.worldBoundary.effectiveTime;
    if(movingGates.length||home.binding.gateIds.length||
       !['center','retreat'].includes(animal.binding.reference.purpose)||
       spawn?.id!=='event-'+request.raidSpawnSequence||!flightRecoveryHomeCurrent(game,worker,request,game.elapsed-start)||
       !recoveredFlightImpactMatches(game,worker,approach,spawn,request.home,{actorId:request.actorId,villageId:worker.villageId,
        spawnSequence:request.raidSpawnSequence,firstImpact:request.flightRecoveryHit}))return null;
    const previous=savedFlight?.marker.homeRecovery;
    const startedAt=previous?.firstImpact===request.flightRecoveryHit?previous.startedAt:start;
    return {home,gates,gateIds:[],strike,homeRecovery:{firstImpact:request.flightRecoveryHit,startedAt,exitRemaining:worker.recoveryExitRemaining}};
   }
   const handle=home.nativeRoute.routeHandle,gateIds=[],motors=[];
   for(const id of home.binding.gateIds){
    const entity='structure-'+id,gate=gates.find(row=>row.id===entity);
    if(!gate)return null;
    const crossing=planner.nativeGateCrossings(entity)?.find(row=>row.actorId===home.nativeRoute.actorId&&
      row.bodyId===home.binding.reference.bodyId&&row.routeHandle.session===handle.session&&
      row.routeHandle.slot===handle.slot&&row.routeHandle.generation===handle.generation);
    if(!crossing)return null;
    if(crossing.until>=game.elapsed){
     gateIds.push(id);
     if(movingGates.includes(gate)){
      const motor=gateBindings.read(entity);
      const scheduled=layout.directCenter&&gate.gateOpen===0&&motor?.from===0&&
        motor.at>=game.elapsed&&crossing.from>=motor.endsAt;
      if(!motor||motor.sampledAt!==game.elapsed||motor.opening!==gate.gateOpen||
         !scheduled&&motor.opening<=0||motor.opening>=1||motor.target!==1||motor.endsAt<=game.elapsed)return null;
      const saved=worker===savedFlight?.worker?savedFlight.marker:null;
      const inherited=saved?.homeOpening?.motors.find(row=>row.gateId===id);
      // A cold Home starts its program with the saved aperture at the
      // checkpoint. Preserve the verified opening's original start on resave.
      if(inherited&&motor.at===saved.at&&motor.endsAt===inherited.end&&
         saved.gates.some(row=>row.id===entity&&row.opening===motor.from)){
       motors.push(inherited);
      }else{
       if(!scheduled&&(motor.opening<=motor.from||motor.at>=game.elapsed))return null;
       motors.push({gateId:id,from:motor.from,target:1,start:motor.at,end:motor.endsAt});
      }
     }else if(gate.gateOpen!==1)return null;
    }else if(gate.gateOpen!==1)return null;
   }
   if(motors.length!==movingGates.length)return null;
   return {home,gates,gateIds,...(motors.length?{homeOpening:{waiting:worker.gateWaiting,motors}}:{}),...(strike&&owners?{strike}:{}),
     ...(gateCollapse?{gateCollapse:gateCollapse.collapse}:{})};
  }
  function settledAttackBarrier(owner){
   return owner.gate?settledGateCohort(owner):session.wallBarrierIds(owner.id).length===1&&
     nativeGateOwners.every(settledGateCheckpointPose);
  }
  function gateApproachCheckpoint(){
   if(!nativeWorkerLifecycle||!nativeBodies||!session.core.wasm.nav_animal_pending_gate_points||!civilShieldPhysicsAvailable())return null;
   const animal=game.raid?.animals[0],site=shelteredGateApproachSubject(game,animal);
   if(!site||!settledAttackBarrier(site.target)||!game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id)))return null;
   const motion=planner.nativeAnimalCropState(animal.id);
   if((motion?.mode!==1&&motion?.mode!==2)||motion.purpose!==site.purpose||site.purpose==='wall'&&motion.mode!==2||motion.executedThrough!==game.elapsed||
      motion.body!==nativeBodies.id(animal.id)||motion.target!==Number(site.target.id.slice(10))||
      motion.center!==Number(site.center.id.slice(10))||motion.x!==animal.x||motion.z!==animal.z||
      motion.phase!==(animal.motionPhase??0))return null;
   if(motion.yaw!==(animal.heading??0)&&!(motion.mode===2&&
      nativePalisadeApproachAfterSolidWall(game,animal)&&
      planner.nativeAnimalCropRouteExecution(animal.id,{allowCollapsingGateOrigin:true})))return null;
   return animal;
  }
  function gateRetreatCheckpoint({allowCollapsing=false}={}){
   if(!nativeWorkerLifecycle||!nativeBodies||!session.core.wasm.nav_animal_restore_gate_retreat||!civilShieldPhysicsAvailable())return null;
   const animal=game.raid?.animals[0],site=shelteredGateRetreatSubject(game,animal,{allowCollapsing});
   if(!site||!game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id)))return null;
   const ruined=site.target.status==='ruined';
   if(ruined){
    // Once the barrier is gone, check its absence and the remaining motors.
    if(session.wallBarrierIds(site.target.id).length||nativeGateOwners.includes(site.target)||
       !nativeGateOwners.every(settledGateCheckpointPose))return null;
   }else if(!settledAttackBarrier(site.target))return null;
   const motion=planner.nativeAnimalCropState(animal.id);
   if((motion?.mode!==1&&motion?.mode!==2)||site.target.gate&&!ruined&&!motion.gateScoped||motion.arrived||
      motion.executedThrough!==game.elapsed||motion.body!==nativeBodies.id(animal.id)||
      motion.targetX!==site.exit.x||motion.targetZ!==site.exit.z||motion.x!==animal.x||motion.z!==animal.z||
      motion.phase!==animal.motionPhase)return null;
   // A just-acquired retreat can reach the ruin substep before its first movement.
   if(motion.yaw!==animal.heading&&!(allowCollapsing&&motion.mode===2&&site.target.status==='collapsing'&&
      planner.nativeAnimalCropRouteExecution(animal.id,{allowCollapsingGateOrigin:true})))return null;
   return animal;
  }
  function gateStrikeCheckpoint(){
   if(!nativeWorkerLifecycle||!civilShieldPhysicsAvailable())return null;
   const animal=game.raid?.animals[0],site=shelteredGateStrikeSubject(game,animal);
   if(!site||!settledAttackBarrier(site.target)||!game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id)))return null;
   const motion=planner.nativeAnimalCropState(animal.id),strike=motion?.strike;
   if(motion?.mode!==3||motion.purpose!==site.purpose||motion.executedThrough!==game.elapsed||
      motion.body!==nativeBodies.id(animal.id)||motion.target!==Number(site.target.id.slice(10))||
      motion.center!==Number(site.center.id.slice(10))||motion.x!==animal.x||motion.z!==animal.z||
      motion.phase!==animal.motionPhase||strike.yaw!==animal.heading||strike.attackId!==site.saved.attackId||
      strike.clip!==site.saved.clip||strike.duration!==site.saved.duration||
      Math.abs(strike.endTime-game.elapsed-site.saved.remaining)>1e-8)return null;
   return animal;
  }
  function directCenterStrikeCheckpoint(){
   if(!nativeWorkerLifecycle||!nativeBodies||!civilShieldPhysicsAvailable())return null;
   const animal=shelteredCenterStrike(game);
   if(!animal||!nativeDesertShelteredCenterRaid(game,animal)||
      !nativeGateOwners.every(gate=>gate.status==='intact'&&settledGateCheckpointPose(gate))||
      !game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id)))return null;
   const execution=planner.nativeAnimalCropStrikeExecution(animal.id,{sharedCut:true});
   return execution?.binding.reference.purpose==='center'&&execution.bodyId===nativeBodies.id(animal.id)?animal:null;
  }
  function gateCollapseCheckpoint(){
    if(!nativeWorkerLifecycle||!nativeBodies||!session.core.wasm.nav_animal_bind_restored_gate_collapse||
       !civilShieldPhysicsAvailable())return false;
    const animal=game.raid?.animals[0],successor=animal&&nativeGateCollapseSuccessor(game,animal);
    const wall=successor?.target&&shelteredGateApproachSubject(game,animal);
    const site=wall?successor:animal&&shelteredGateCenterApproachSubject(game,animal,{allowCollapsing:true});
    if(site?.gate.status!=='collapsing'||!settledGateCohort(site.gate)||
       !game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id)))return false;
    const route=planner.nativeAnimalCropRouteExecution(animal.id,{allowInitialTangent:true});
    return route?.binding.reference.purpose===(wall?'wall':'center')&&!route.arrived&&route.executedThrough===game.elapsed&&
      route.binding.reference.endTime>game.elapsed+site.gate.collapseRemaining+.02;
  }
  function saveAvailable(refugeReturn=refugeReturnCheckpoint(),flight=null,raidCheckpoint=false,gateCut=false,gateCollapse=false,saveState=game,birthCheckpoint=false,shiftCheckpoint=false){return (raidCheckpoint||!activeCropWave||game.raid?.animals!==activeCropWave)&&
    (gateCollapse||!nativeWorkerLifecycle||!nativeGateOwners.some(gate=>gate.status==='collapsing'))&&
    !restoringCivilFarm&&!guardianImpacts.size&&!game.pauses.includes('campaign-cinematic')&&(!savedEncounter||!!nativeBodies)&&
    (birthCheckpoint||!nativeFarmBirthContact?.active(game))&&
    (birthCheckpoint||!planner.encounterCheckpointBlocked(!!refugeReturn,!!flight,!!flight?.homeRecovery,gateCut))&&
    confirmedStateSaveAvailable(saveState,{allowNativeRaidFlight:!!flight||birthCheckpoint||shiftCheckpoint,allowNativeFarmStop:!!flight?.farmStop});}
  function nativeCivilCheckpointState(){
   if(!nativeWorkerLifecycle)return game;
   let workers=null;
   for(const binding of planner.nativeTaskSettlementBindings()){
    const ref=binding.reference,index=game.workers.findIndex(worker=>worker.id==='worker-'+ref.actorId),worker=game.workers[index];
    if(worker?.nativeRouteAdmission!==undefined)continue;
    const execution=planner.nativeSettledWorkerExecution(ref.actorId),crate=game.crates.find(row=>row.id==='crate-'+ref.crateId),
      center=game.structures.find(row=>row.id==='structure-'+ref.centerId);
    if(game.raid||!nativeTaskSettlementProjectionMatches(execution,worker,crate,center,game.elapsed,{returning:!!ref.home})||
       !Object.hasOwn(game.ledger.entries,'deliver:'+crate.id))return null;
    let restored;
    if(ref.home||nativeIdleStrollShiftEnded(game,worker)){
     const village=game.villages.find(row=>row.id===worker.villageId),home=village?.entry??village;
     if(!home||ref.home&&(village.id!=='village-'+ref.home.villageId||home.x!==ref.home.x||home.z!==ref.home.z))return null;
     restored={...worker,status:'returning',nativeRouteAdmission:'pending-home-resources'};
    }else{
     const source=planner.nativeSettlementIdleSource(ref.actorId,{forCheckpoint:true});
     if(!source||!nativeSettledIdleSourceMatches(source.body,binding))return null;
     const {body,anchor,approach}=source;
     restored={...worker,nativeRouteAdmission:'pending-idle-resources',idleState:{...body.idleState}};
     if(approach){
      const destination={id:body.idleState.anchorId,x:anchor.x,z:anchor.z};
      restored.nativeRouteAdmission='pending-stroll-resources';
      restored.destinationId=destination.id;
      Object.assign(restored.idleState,{mode:'walk',approachRetry:1,destination});
     }
    }
    (workers??=game.workers.slice())[index]=restored;
   }
   if(!workers)return game;
   const state={...game,workers};
   for(const [index,worker] of workers.entries())if(worker!==game.workers[index]){
    if(worker.nativeRouteAdmission==='pending-idle-resources')nativeInitialIdleSavedState(state,worker,{canonical:true});
    else if(worker.nativeRouteAdmission==='pending-stroll-resources')nativeIdleStrollRestoreState(state,worker);
   }
   return state;
  }
  function nativeAnimalCheckpointState(refugeReturn,flight,gateApproach,gateRetreat){
   const animal=game.raid?.animals[0];
   if(!nativeBodies||!animal)return game;
   if(game.raid.animals===activeCropWave){
    if(!nativeCropCohortCurrent(game,planner,nativeGuardianImpactCurrent))return game;
    const animals=game.raid.animals.map(animal=>waveCorridor(animal));
    return animals.some((member,i)=>member!==game.raid.animals[i])?{...game,raid:{...game.raid,animals}}:game;
   }
   if(game.raid.animals.length!==1)return game;
   const motion=planner.nativeAnimalCropState(animal.id);
   const centerApproach=motion?.purpose==='center'&&(nativeWorkerLifecycle||refugeReturn)&&shelteredCenterApproach(game);
   const crop=nativeWorkerLifecycle||refugeReturn?shelteredCropCheckpointAnimal(game,!!refugeReturn):null;
   const cropApproach=(flight?.pending||flight?.home&&nativeMovingHomeCropRaid(game,animal,game.workers[0])||
     crop&&['entering','walking'].includes(crop.status))&&!motion?.purpose;
   const centerPending=flight?.pending&&motion?.purpose==='center';
   const pendingRetreat=motion?.purpose==='retreat'&&(nativeWorkerLifecycle||refugeReturn)&&
     (gateRetreat||shelteredCenterRetreat(game)||crop?.status==='retreating');
   const captured=nativeAnimalCheckpointCorridor(animal,motion,{centerApproach,cropApproach,centerPending,pendingRetreat,flight,gateApproach});
   return captured===animal?game:{...game,raid:{...game.raid,animals:[captured]}};
  }
  function nativeAnimalCheckpointCorridor(animal,motion,{centerApproach,cropApproach,centerPending,pendingRetreat,flight,gateApproach}){
   if(motion?.mode===1&&(centerApproach||centerPending||cropApproach||pendingRetreat||gateApproach)){
    const wasm=session.core.wasm,source=[motion.actor,wasm.nav_intent_session(),motion.requestSequence];
    const readCount=pendingRetreat?wasm.nav_animal_pending_retreat_points:
      gateApproach?wasm.nav_animal_pending_gate_points:cropApproach?wasm.nav_animal_pending_crop_points:wasm.nav_animal_pending_center_approach_points;
    const readPoints=pendingRetreat?wasm.nav_animal_pending_retreat_points_ptr:
      gateApproach?wasm.nav_animal_pending_gate_points_ptr:cropApproach?wasm.nav_animal_pending_crop_points_ptr:wasm.nav_animal_pending_center_approach_points_ptr;
    const label=pendingRetreat?'Retreat':gateApproach?'gate approach':cropApproach?'crop approach':'center approach';
    if(cropApproach&&(!readCount||!readPoints))throw Error('Rebuild native crop corridor checkpoint');
    const count=readCount?.(...source);
    if(count===undefined)return animal;
    if(count<0||count>4096||motion.executedThrough!==game.elapsed||motion.x!==animal.x||motion.z!==animal.z||
       // A reserved turn can already face the next segment. Persist that
       // heading with the corridor below instead of comparing it to the old pose.
       !Number.isFinite(motion.yaw)||motion.phase!==(animal.motionPhase??0))
     throw Error('Native '+label+' checkpoint lost its pending route');
    const path=[];
    if(count){
     const ptr=readPoints(...source);
     if(!ptr)throw Error('Native '+label+' checkpoint lost its points');
     const points=new Float32Array(wasm.memory.buffer,ptr,count*2);
     for(let i=0;i<points.length;i+=2)path.push({x:points[i],z:points[i+1]});
    }else path.push({x:motion.x,z:motion.z});
    const endpoint=path.at(-1),goal=pendingRetreat?animal.exit??animal.spawn:animal.approach;
    if(endpoint.x!==Math.fround(goal.x)||endpoint.z!==Math.fround(goal.z))
     throw Error('Native '+label+' checkpoint lost its endpoint');
    return {...animal,heading:motion.yaw,motionPhase:motion.phase,path};
   }
   if(motion?.mode!==2)return animal;
   if(motion.purpose==='center'?!centerApproach&&!flight:motion.arrived&&!cropApproach&&!gateApproach)return animal;
   const route=planner.nativeAnimalRouteBinding(animal.id);
   const sample=route&&planner.sampleNativeRoute(route.routeHandle,game.elapsed);
   if(route?.bodyId!==motion.body||route?.targetId!==motion.target||motion.executedThrough!==game.elapsed||
      !sample||sample.x!==animal.x||sample.z!==animal.z||sample.phase!==(animal.motionPhase??0))
    throw Error('Native attack checkpoint lost its executed corridor');
   // Keep the save's ordinary path format. Cold restore validates these
   // points against its own world and acquires a new graphical ticket.
   const path=[];
   if(motion.arrived)path.push({x:sample.x,z:sample.z});
   else{
    const points=planner.routePoints(route.routeHandle),first=sample.firstRemainingPoint;
    if(!points||!Number.isSafeInteger(first)||first<0||first*2>=points.length)
     throw Error('Native attack checkpoint lost its remaining corridor');
    for(let i=first*2;i<points.length;i+=2)path.push({x:points[i],z:points[i+1]});
   }
   return {...animal,heading:animal.heading??0,motionPhase:sample.phase,path};
  }
  function captureRaidFlightCheckpoint(state,{pending,home,gates,gateIds,farmStop,strike,homeOpening,homeRecovery,gateCollapse}){
   const worker=nativeRaidFlightWorker(state),[animal]=state.raid.animals;
   if(pending)return captureNativeRaidFlightCheckpoint(state,worker,animal,pending.raidSpawnSequence,null,gates,[],farmStop,null,homeOpening,homeRecovery);
   const handle=home.nativeRoute.routeHandle,points=planner.routePoints(handle),sample=planner.sampleNativeRoute(handle,state.elapsed);
   if(!points||!sample||sample.x!==worker.x||sample.z!==worker.z||sample.firstRemainingPoint<0||
      sample.firstRemainingPoint*2>=points.length)throw Error('Native raid flight checkpoint lost its Home corridor');
   const path=[];
   for(let i=sample.firstRemainingPoint*2;i<points.length;i+=2)path.push({x:points[i],z:points[i+1]});
   return captureNativeRaidFlightCheckpoint(state,worker,animal,home.binding.reference.sourceRequest.raidSpawnSequence,path,gates,gateIds,null,strike,homeOpening,homeRecovery,gateCollapse);
  }
  stopSettlements=observeSettlements(game.ledger,(id,n,d)=>settlements.push({id,n,d,simulationTime:game.elapsed,eventSequence:game.sequence}));
  stopEvents=observeGameEvents(game,event=>{
    if(event.type==='RaidSpawned'){
      if(event.id!=='event-'+carryRaidAdvance?.request.raidSpawnSequence){
        const returning=game.raid?.daytime&&admitReturningWorkers(event);
        if(!returning){
          prepareRaidFlightAnimal(event);
          prepareLiveCenterAttack(event);
          if(!game.raid?.daytime)admitReturningWorkers(event);
        }
        prepareShelteredRaidWave(event);
      }
    }else if(event.type==='RaidWaveSpawned')prepareShelteredRaidWave(event);
    events.push(structuredClone(event));
    if(trackMicroIncome&&(event.type==='Dawn'||event.type==='CrateDelivered'))trackIncome(game,[event]);
    if(activeHistoricalCapture)try{activeHistoricalCapture.event(game,event,events);}catch{activeHistoricalCapture.invalidate();}
  });
  const presentationJournal=createPresentationLifecycleJournal(game,observeGameEvents);
  function spellRejection(command,kind){
   if(game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id))return null;
   const selection=command.selection??undefined;
   const target=typeof selection==='object'?selection.targetId:selection;
   const draft=previewSpell(game,kind,command.x,command.z,nav,kind==='attack'?command.targetId:target);
   if(!draft.valid)return draft.reason;
   // A restored strike has no acquired motion to revoke until its resource handoff.
   if(kind==='attack'&&nativeBodies?.id(command.targetId)&&planner.nativeAnimalCropState(command.targetId)?.mode===5)
    return 'El animal todavía está recuperando su movimiento';
   for(const p of [command.selection?.origin,command.selection?.contact])if(p&&![p.x,p.y,p.z].every(Number.isFinite))return 'Impacto mágico inválido';
   return null;
  }
  function addResidentChunk(key){
   const [x,z]=parseSimulationChunkKey(key);if(loaded.has(key))return false;
   if(session.core.selectChunk(x,z)<0&&session.core.addChunk(x,z)<0)throw Error('Could not add simulation chunk '+key);
   session.stream.onData(session.core.chunkPayload());return true;
  }
  function withResidentChunks(operation,added,requirePrepared=false){
   for(;;){
    try{return operation();}catch(error){
     if(!(error instanceof SpatialChunkUnavailable)||requirePrepared)throw error;
     if(!Array.isArray(error.missing)||!error.missing.length||error.missing.length+added.length>64)throw error;
     let progress=false;for(const {cx,cz} of error.missing){const key=`${cx},${cz}`;if(addResidentChunk(key)){added.push(key);progress=true;}}
     if(!progress)throw error;
    }
   }
  }
  function missingCenterRouteChunks(start,end){
   const coord=n=>Math.floor((n+24)/48),margin=48;
   const minX=coord(Math.min(start.x,end.x)-margin),maxX=coord(Math.max(start.x,end.x)+margin),minZ=coord(Math.min(start.z,end.z)-margin),maxZ=coord(Math.max(start.z,end.z)+margin);
   if(![minX,maxX,minZ,maxZ].every(Number.isSafeInteger)||(maxX-minX+1)*(maxZ-minZ+1)>64)throw new SpatialChunkUnavailable(start,end,[]);
   const missing=[];for(let cz=minZ;cz<=maxZ;cz++)for(let cx=minX;cx<=maxX;cx++)if(!loaded.has(`${cx},${cz}`))missing.push({cx,cz});return missing;
  }
  function prepareResidentStructure(structure){
   if((structure.kind??'center')!=='center')return prepareStructurePlacement(game,structure,nav);
   const original=nav.withCenterPreview;if(!original)return prepareStructurePlacement(game,structure,nav);
   nav.withCenterPreview=(building,suppressed,inspect)=>original(building,suppressed,routes=>inspect({...routes,
    walkable:(x,z,...rest)=>{const result=routes.walkable(x,z,...rest);if(result===null||result===undefined){const point={x,z},missing=missingCenterRouteChunks(point,point);if(missing.length)throw new SpatialChunkUnavailable(point,point,missing);}return result;},
    reachCost:(start,end)=>{const result=routes.reachCost(start,end);if(result?.status==='unknown'){const missing=missingCenterRouteChunks(start,end);if(missing.length)throw new SpatialChunkUnavailable(start,end,missing);}return result;}}));
   try{return prepareStructurePlacement(game,structure,nav);}finally{nav.withCenterPreview=original;}
  }
  let nativeStructurePreparation=null,nativeStructureFailure=null,nativeResidencyAdvance=null,retiredStructureCommand=null,stoppedGateTaskLoss=null,fixedGateLoss=null;
  let committedGateStops=null;
  function captureNativeTopology(){
    // Removing an earlier polygon can leave a gap before a surviving
    // center, even when both buildings belong to the same village.
    const retainOwners=game.villages.length>1||game.structures.some(s=>s.kind==='center'&&s.status==='ruined')&&game.structures.some(operational);
    return {...(retainOwners?{version:4,polygonOwners:session.capturePolygonOwners()}:
      {version:3,shieldOwners:session.captureShieldOwners()}),
      wallOwners:session.captureWallOwners(),spatialState:session.core.snapshot()};
  }
  async function admitNativeTerrainMutation(prepareMutation,publish,{addWithoutWorld=null,plantProjection=null,village=null}={}){
    if(presentation==='none'){
      // Acquire terrain and apply its Game consequence in this FIFO command.
      // No viewer owns this publication or the clocks of the retained bodies.
      const result=await planner.mutateNativeWorldAfterGpuQuiescence({mutation:prepareMutation(),getPublication:null,village});
      if(result.status!=='committed'){
        if(village&&result.status!=='committed-control-failed'&&!closed)return publish(false,false,result);
        throw Error('Native terrain addition '+result.status+(result.error?': '+result.error:''));
      }
      plantProjection?.project();
      return publish(true,false);
    }
    if(!prepareNativeTerrainResources||nativeStructurePreparation||
       ['quiescing','suspended'].includes(nativeProduction?.status().phase))
      throw Error('Native terrain addition requires the world resource owner');
    const owner={controller:new AbortController(),regionWorld:null,lossRequested:false,receipt:null,done:null};
    nativeResidencyAdvance=owner;
    owner.done=finishNativeTerrainMutation(owner,prepareMutation,publish,{addWithoutWorld,plantProjection,village});
    return owner.done;
  }
  async function prepareVisualTerrainResources(options,village=null,plantProjection=null){
    const chunks=options.resources.chunks;
    const includeGround=chunks.length>0&&(game.biome==='gran-rio'||mudPresentation&&session.field.c.biome==='mangrove'||
      regionalWaterKey(game.biome)&&chunks.some(chunk=>chunk.water?.length));
    if(!includeGround&&!plantProjection)return prepareNativeTerrainResources(options);
    const decorate=(proof,terrainSource)=>({...proof,resources:{...proof.resources,
      ...(includeGround?{chunks:proof.resources.chunks.map(chunk=>withVisualGround(chunk,terrainSource))}:{}),
      ...(plantProjection?{nativePlantSuppression:plantProjection.suppression}:{})}});
    const prepared=await prepareNativeTerrainResources(decorate(options,village?.proposedTerrain));
    if(!prepared?.preparedWorldBoundary)return prepared;
    return {...prepared,commit(proof){
      // GO must independently reproduce the prepared recipe from the acquired world.
      if(prepared.commit(decorate(proof))!==true)return false;
      plantProjection?.project();
      return true;
    }};
  }
  async function finishNativeTerrainMutation(owner,prepareMutation,publish,{addWithoutWorld,plantProjection,village}){
    let added=false,needsPublication=false,failed=null;
    try{
      owner.receipt=await nativeProduction?.quiesce();
      if(closed)throw Error('Simulation authority is closed');
      // The operation drained above can have acquired a body while this
      // command was waiting. Publish that source before asking Surface to
      // capture a new terrain ticket that must retain the acquired binding.
      needsPublication=nativeProduction?.status().last?.publicationSequence===sequence;
      if(!needsPublication&&addWithoutWorld&&!planner.nativeWorldResourceBoundary())added=addWithoutWorld();
      else if(!needsPublication){
        if(addWithoutWorld)owner.regionWorld=planner.nativeWorldResourceBoundary();
        const result=await planner.mutateNativeWorldAfterGpuQuiescence({mutation:prepareMutation(),
          getPublication:()=>nativeIntentControl,signal:owner.controller.signal,village,prepareResources:async options=>{
            const prepared=await prepareVisualTerrainResources(options,village,plantProjection);
            if(!prepared?.preparedWorldBoundary){
              prepared?.abort?.();
              throw Error('Native terrain addition requires a retained command packet');
            }
            return prepared;
          }});
        if(result.status==='committed')added=true;
        else if(owner.regionWorld&&result.status==='control-failed'&&
          sameNativeWorldBoundary(owner.regionWorld,planner.nativeWorldResourceBoundary())&&
          (owner.lossRequested||nativeIntentControl.connections().current?.drained)){
          // Direct retirement can cancel the fence before the app claims the
          // loss. Keep this command and its suspended producer until then.
          if(!owner.lossRequested)await waitForAdvanceLossClaim(owner,Error('Native terrain addition '+result.status+(result.error?': '+result.error:'')));
          needsPublication=true;
        }
        else if(village&&result.status!=='committed-control-failed'&&!closed)failed=result;
        else throw Error('Native terrain addition '+result.status+(result.error?': '+result.error:''));
      }
    }finally{
      nativeResidencyAdvance=null;
      if(owner.receipt&&!owner.lossRequested&&!closed)nativeProduction.resume(owner.receipt,{deferWake:true});
    }
    return publish(added,needsPublication,failed);
  }
  async function suspendInterruptedTerrain(owner){
    const resources=nativeResourcePreparation;
    owner.lossRequested=true;
    // Cancel the uncommitted region, keeping the existing demand at the head
    // of the queue. A lost Draw can still own the pending mutation fence.
    owner.controller.abort();
    owner.waitingForLossClaim?.();
    const completed=owner.done.then(async result=>{
      await nativeIntentControl.waitForTerminalDraw();
      return result;
    });
    const [result,callbacks]=await Promise.all([completed,resources.settleForRecovery({waitForRetirement:true})]);
    if(closed||resources!==nativeResourcePreparation||!callbacks.terminal||!callbacks.callbacksSettled||
       !result.deferredTerrainChunk||!sameNativeWorldBoundary(owner.regionWorld,planner.nativeWorldResourceBoundary())||
       !nativeProduction.isQuiesced(owner.receipt))throw Error('Native terrain loss changed its held source');
    return owner.receipt;
  }
  const structureIdentity=command=>JSON.stringify(command.kind==='buildWallChain'?{kind:command.kind,id:command.id,material:command.material,points:command.points,options:command.options,capacityLimit:command.capacityLimit}:
    ['bless','removeWall'].includes(command.kind)?{kind:command.kind,id:command.id,targetId:command.targetId}:
    command.kind==='castShield'?{kind:command.kind,id:command.id,x:command.x,z:command.z,selection:command.selection}:{kind:command.kind,id:command.id,structure:command.structure});
  function nativeBlessingWorkers(targetId){
    if(!nativeBodies)return [];
    const tasks=new Set(game.tasks.filter(task=>task.targetId===targetId&&task.workerId).map(task=>task.id));
    return game.workers.filter(worker=>tasks.has(worker.taskId)&&nativeBodies.id(worker.id)!==undefined&&
      ['pending-resources','native-task','pending-action-resources','native-action'].includes(worker.nativeRouteAdmission));
  }
  function quoteBlessing(command){
    if(typeof command.id!=='string'||!command.id||typeof command.targetId!=='string'||!command.targetId)throw TypeError('Invalid blessing command');
    if(game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id))return {duplicate:true};
    if(!permission(game,'awakening'))return {rejection:'Esta acción no está disponible ahora'};
    const draft=previewBlessing(game,command.targetId);
    if(!draft.valid)return {rejection:draft.reason};
    const a=awakeningState(game);
    return a.enabled===false||a.progress<AWAKENINGS.maximum?{rejection:'El Despertar todavía está recargando.'}:{};
  }
  // Once a native world is acquired, ordinary eager loading cannot publish a
  // new region without its prepared resource receipt. Leave cold admission
  // pending, before either purchase or a terrain mutation, rather than stamp
  // these unrelated chunks with the actor's stop24 boundary.
  const withStructureChunks=(operation,chunks)=>nativeBodies?operation():withResidentChunks(operation,chunks);
  const coldStructureRejection=error=>({rejection:'La construcción necesita preparar las regiones de terreno',missingNativeChunks:error.missing});
  function quoteStructureCommand(command,chunks){
    if(command.kind==='buildWallChain'){
      if(typeof command.id!=='string'||!command.id||typeof command.material!=='string'||!command.material||!Array.isArray(command.points)||command.capacityLimit!==undefined&&typeof command.capacityLimit!=='boolean'||command.options!==undefined&&(!command.options||typeof command.options!=='object'||Array.isArray(command.options)||Object.hasOwn(command.options,'preparedPlan')||command.capacityLimit&&Object.hasOwn(command.options,'maxPieces')))throw TypeError('Invalid wall chain command');
      if(game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id))return {plan:null};
      let options=command.options??{},plan;
      try{if(command.capacityLimit){const maxPieces=wallCapacity(game,command.material);if(!maxPieces)throw Error(RESERVE_MESSAGE);options={...options,maxPieces};}plan=withStructureChunks(()=>previewWallChain(game,command.material,command.points,nav,options),chunks);if(plan.pieces.length)ensurePurchaseBudget(game,plan.cost);}
      catch(error){if(error instanceof SpatialChunkUnavailable&&nativeBodies)return coldStructureRejection(error);if(error?.code!=='hiring-reserve'&&error?.message!==RESERVE_MESSAGE&&!['Esta acción no está disponible ahora','No hay monedas suficientes para todo el trazado','Trazado de muralla inválido','Material desconocido'].includes(error?.message))throw error;return {rejection:error.message};}
      return {plan:plan.pieces.length?plan:null,options};
    }
    if(command.kind!=='placeStructure'||typeof command.id!=='string'||!command.id||!command.structure||typeof command.structure!=='object'||Array.isArray(command.structure)||!Number.isFinite(command.structure.x)||!Number.isFinite(command.structure.z))throw TypeError('Invalid structure command');
    if(game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id))return {plan:null};
    let plan;try{plan=withStructureChunks(()=>prepareResidentStructure(command.structure),chunks);if(plan&&!permission(game,plan.kind==='center'?'center':'wall'))throw new StructurePlacementError('Esta acción no está disponible ahora');if(plan)ensurePurchaseBudget(game,plan.cost);}
    catch(error){if(error instanceof SpatialChunkUnavailable&&nativeBodies)return coldStructureRejection(error);if(!(error instanceof StructurePlacementError)&&error?.code!=='hiring-reserve'&&error?.message!=='Material desconocido')throw error;return {rejection:error.message};}
    return {plan};
  }
  function inspectStructureStops(plan,nativeQuote=null){
    if(!nativeBodies||!plan)return {status:'ready',actors:[]};
    if(plan.kind==='center')return planner.inspectNativeStructureStops(3,centerFootprint(plan.entity,game).footprint.flatMap(p=>[p.x,p.z]));
    const fixedGateCount=nativeQuote?.additions.filter(owner=>owner.proxies).length??0;
    if(fixedGateCount)return planner.inspectNativeStructureStops(2,nativeQuote.additions.flatMap(owner=>
      (owner.proxies??[owner]).flatMap(b=>[b.x,b.z,b.halfX,b.halfZ,b.yaw,b.passMask])),fixedGateCount);
    const pieces=plan.pieces??[plan.entity],barriers=pieces.flatMap(spatialStructureBarriers);
    return planner.inspectNativeStructureStops(2,barriers.flatMap(b=>[b.x,b.z,b.halfX,b.halfZ,b.yaw,b.passMask??0]));
  }
  const nativeGatePlacement=entity=>{
    const scale=gateScale(entity);
    return {entityId:entity.id,modelId:nativeGateModelId(entity.material),x:entity.x,z:entity.z,yaw:entity.yaw??0,sx:scale*(entity.baseScaleX??1),sz:scale,
      ...(entity.gateOpenDirection===-1?{openingDirection:-1}:{}),...(entity.gateOpenDegrees!==undefined?{openingDegrees:entity.gateOpenDegrees}:{})};
  };
  if(nativeBodies)nav.certifyWallGate=(entity,pieces)=>{
    // The quote can select another original module while Game retains its own
    // ranking, construction price, crop clearance and enclosure rules.
    const gate=nativeGatePlacement(entity),wasm=session.core.wasm;
    if(!gate.modelId||pieces.length>256)return null;
    const rows=pieces.filter(piece=>piece.id!==entity.id).flatMap(piece=>spatialStructureBarriers(piece)).flatMap(p=>[p.x,p.z,p.halfX,p.halfZ,p.yaw,0]);
    const ptr=wasm.spatial_world_proposal_float_ptr(rows.length);
    if(rows.length)new Float32Array(wasm.memory.buffer,ptr,rows.length).set(rows);
    const travel=wasm.spatial_world_gate_enclosure_travel(Number(gate.entityId.slice(10)),gate.modelId,gate.x,gate.z,gate.yaw,gate.sx,gate.sz,rows.length);
    return travel?{...(travel<0?{gateOpenDirection:-1}:{}),...(Math.abs(travel)<90?{gateOpenDegrees:Math.abs(travel)}:{})}:null;
  };
  function nativeSolidWallAddition(wall){
    const parts=spatialStructureBarriers(wall);
    if(parts.length!==1||(parts[0].passMask??0)!==0)throw Error('Native solid wall quote changed shape class');
    const {x,z,halfX,halfZ,yaw}=parts[0];
    return {entityId:wall.id,x:Math.fround(x),z:Math.fround(z),halfX:Math.fround(halfX),halfZ:Math.fround(halfZ),yaw:Math.fround(yaw),passMask:0};
  }
  function nativeStructureQuote(quoted){
    const plan=quoted.plan,entity=plan?.entity;
    if(entity){
      if(entity.kind!=='wall'||entity.status!=='intact'||
         entity.gate&&!isFixedGate(entity)&&!nativeGateModelId(entity.material)||
         plan.suppression.some(key=>!game.suppressed.includes(key))||coincidentRuins(game,[entity]).length)return null;
      const signature=JSON.stringify({entity,cost:plan.cost,suppression:plan.suppression});
      if(!entity.gate)return {quoted,gates:[],solids:[entity],additions:[nativeSolidWallAddition(entity)],signature};
      if(isFixedGate(entity))return {quoted,gates:[],solids:[entity],additions:[{entityId:entity.id,proxies:fixedGateProxies(entity)}],signature};
      return {quoted,gates:[nativeGatePlacement(entity)],solids:[],additions:[],signature};
    }
    // Game has already selected which new pieces become gates. Replacing a
    // previously installed wall would also need to retire its old proxy.
    if(!plan||!plan.pieces.length||plan.pieces.length>256||plan.pieces.some(p=>p.kind!=='wall'||p.status!=='intact')||plan.repairableRuins.length||plan.suppressed.some(key=>!game.suppressed.includes(key)))return null;
    const gatePieces=plan.pieces.filter(piece=>piece.gate),arches=gatePieces.filter(isFixedGate),rigid=plan.pieces.filter(piece=>!piece.gate);
    const gates=gatePieces.filter(piece=>!isFixedGate(piece)).map(nativeGatePlacement);
    if(plan.gates!==gatePieces.length||plan.updates.length!==gatePieces.length||plan.updates.some(update=>!gatePieces.some(piece=>piece.id===update.id))||gates.some(gate=>!gate.modelId)||gates.length&&arches.length)return null;
    const additions=rigid.map(nativeSolidWallAddition);
    additions.unshift(...arches.map(piece=>({entityId:piece.id,proxies:fixedGateProxies(piece)})));
    return {quoted,gates,solids:[...arches,...rigid],additions,signature:JSON.stringify({pieces:plan.pieces,cost:plan.cost,updates:plan.updates,suppressed:plan.suppressed,repairableRuins:plan.repairableRuins})};
  }
  const nativeCommandOwnerCurrent=owner=>!closed&&nativeStructurePreparation===owner&&!owner.controller.signal.aborted&&
    owner.control===nativeIntentControl&&owner.resources===nativeResourcePreparation&&
    (presentation==='none'||!!owner.control&&!owner.control.status().closed&&owner.resources?.status().phase==='running');


  let shieldAdvance=null,centerRuinAdvance=null,encounterDraftAdvance=null,centerRuinSubmission=null,openingHomeAdvance=null,strikeEndpointAdvance=null;
  let retainedShieldStrikeLoss=null;
  let shieldWorkdayHome=null,shelteredWorkdayShield=null,shelteredShieldLoss=null,shelteredWallDawn=null;
  function openingHomeSourceCurrent(owner){
    return !closed&&owner.resources===nativeResourcePreparation&&owner.consumer===nativeIntentControl&&
      owner.worker.nativeRouteAdmission==='pending-raid-flight-resources'&&game.elapsed===owner.flight.at&&
      samePendingFlightRecovery(owner.flight,planner.nativeRestoredPendingFlight());
  }
  function waitForAdvanceLossClaim(owner,error){
    return new Promise((resolve,reject)=>{
      const finish=reason=>{clearTimeout(timer);owner.waitingForLossClaim=null;reason?reject(reason):resolve();};
      const timer=setTimeout(()=>finish(error),10000);
      timer.unref?.();
      owner.waitingForLossClaim=finish;
    });
  }
  function prepareEncounterDraft(span){
    if(!nativeProduction||!nativeResourcePreparation||nativeStructurePreparation||shieldAdvance||centerRuinAdvance||encounterDraftAdvance)return null;
    const candidate=planner.prepareEncounterRetreat(game,game.elapsed+span,nav,span);
    if(!candidate)return null;
    // Surface prepares from the exact published Fall pose. A preceding substep
    // may have reached that source inside this batch without publishing it.
    // The existing motion continuation returns the unconsumed input to FIFO.
    if(game.elapsed>publishedElapsed){
      const {actorId,worldBoundary}=candidate.source.approach.reference;
      return Promise.resolve({publication:{version:1,kind:26,actorId,worldBoundary}});
    }
    const at=game.elapsed,events=game.sequence,owner={receipt:null};
    const consumer=nativeIntentControl,resources=nativeResourcePreparation,minSequence=sequence;
    let prepared,hold,released=false;
    function abort(){
      if(hold&&!released){
        released=true;
        try{consumer.releaseGpuAfterMutation(hold,{committed:false});}catch{}
      }
      prepared?.abort();
    }
    encounterDraftAdvance=owner;
    return nativeProduction.quiesce().then(async receipt=>{
      owner.receipt=receipt;
      if(closed||game.elapsed!==at||game.sequence!==events)throw Error('Encounter source changed before READY');
      planner.flushNativeIntentControl();
      prepared=await resources.prepareNativeAnimalCropRouteResources(candidate.proposal,{
        encounterRetreat:{source:candidate.source,workerFall:candidate.workerFall},terrainManifest:getTerrainManifest?.(),minSequence});
      hold=await consumer.quiesceGpuForMutation({preparedWorldBoundary:prepared.preparedWorldBoundary,
        preparedAnimalCropRouteTemplate:prepared.preparedAnimalCropRouteTemplate,preparedEncounterRetreatDraft:candidate.source});
      if(hold.preparedFrameSequence!==prepared.preparedFrameSequence)throw Error('Encounter READY and hold name different packets');
      if(closed||game.elapsed!==at||game.sequence!==events||consumer!==nativeIntentControl||resources!==nativeResourcePreparation)
        throw Error('Encounter owner changed during READY');
      return {abort,async finish(){
        if(closed||encounterDraftAdvance!==owner||game.elapsed!==candidate.source.at||!prepared.valid())
          throw Error('Encounter no longer owns its READY at the substep');
        const result=planner.acquireEncounterRetreat(candidate,hold);
        const submitted=prepared.commitAndWaitForSubmission({worldBoundary:result.worldBoundary,resources:result.resources,nativeAnimalCropRouteBinding:result.binding});
        submitted.catch(()=>{});
        consumer.releaseGpuAfterMutation(hold,{committed:true,worldBoundary:result.worldBoundary,
          nativeAnimalCropRoutes:[result.binding],acquiredEncounterRetreatHit:result.hit});
        released=true;
        owner.acquired={consumer,resources,boundary:result.worldBoundary};
        try{await submitted;}catch(error){
          if(!owner.lossClaim&&recoverEncounterLoss&&
             (resources.retirementObserved()||consumer.connections().current?.drained)){
            await waitForAdvanceLossClaim(owner,error);
          }
          if(!owner.lossClaim)throw error;
          await owner.lossClaim.retirement;
          return true;
        }
      }};
    }).catch(error=>{abort();throw error;});
  }
  function settleHomeBeforeCenterSuccessor(){
    const active=nativeProduction?.status().active;
    if(active?.kind!=='home-arrival')return null;
    const animal=game.raid?.animals[0],peer=animal&&planner.nativeRaidFlightMember(game,animal);
    const finished=peer?.id===active.actorId&&planner.nativeFinishedAnimalCrop(game,animal);
    // The Desert crop successor waits for Home19 to remove the worker first.
    const canyonCrop=game.biome==='gran-canon'&&nativeMovingHomeCropRaid(game,animal,peer);
    if(!finished||finished.purpose!=='center'&&!canyonCrop)return null;
    // The in-flight arrival may describe the just-revoked strike. Free its
    // proposal before declaring the successor. The next confirmed publication
    // lets the producer prepare Home19 again against the current owners.
    return nativeProduction.quiesce({cancelHomeArrival:peer.id}).then(receipt=>nativeProduction.resume(receipt,{deferWake:true}));
  }
  function centerStrikeEndpoint(){
    if(!nativeProduction||game.pauses.length||game.raid?.animals.length!==1)return null;
    const [animal]=game.raid.animals,site=nativeGateCenterSuccessor(game,animal);
    const neighbor=(nativePalisadeApproachAfterSolidWall(game,animal)?.target.gate===false||
       nativePalisadeGateImpact(game,animal)?.gate.status==='ruined'&&shelteredGateApproachSubject(game,animal)?.purpose==='wall')&&
      game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id));
    if(!neighbor&&(site?.gate.status!=='ruined'||!planner.nativeWorkerHomeInactive(site.worker.id)))return null;
    const purpose=neighbor?'wall':'center';
    const execution=planner.nativeAnimalCropState(animal.id);
    if(execution?.mode!==2||execution.purpose!==purpose||execution.retreat)return null;
    const ref=planner.nativeAnimalRouteBinding(animal.id);
    const worldBoundary=planner.nativeWorldResourceBoundary();
    if(ref?.purpose!==purpose||ref.bodyId!==execution.body||ref.targetId!==execution.target||
       ref.requestSequence!==execution.requestSequence||ref.endTime<game.elapsed-1e-9||!worldBoundary)return null;
    return {actorId:animal.id,at:ref.endTime,arrived:execution.arrived,
      publication:{version:1,kind:27,phase:'endpoint',actorId:ref.actorId,at:ref.endTime,worldBoundary}};
  }
  function heldCenterStrikeEndpoint(owner){
    if(closed)return null;
    const source=planner.nativeRefugeCropRecovery(26);
    const ref=source?.execution.binding.reference;
    return source?.execution.arrived&&source.execution.executedThrough===owner.at&&
      ref.actorId===owner.publication.actorId&&ref.endTime===owner.at&&
      sameNativeWorldBoundary(owner.publication.worldBoundary,planner.nativeWorldResourceBoundary())?source:null;
  }
  function centerStrikeSuccessor(){
    if(!nativeProduction||closed||game.pauses.length)return null;
    const source=planner.nativePendingStrikeSuccessor();
    if(!source)return null;
    const [request]=source.pending;
    const worldBoundary=planner.nativeWorldResourceBoundary();
    return {actorId:'animal-'+request.actorId,at:source.at,requestSequence:request.requestSequence,source,
      publication:{version:1,kind:26,phase:'successor',actorId:request.actorId,at:source.at,worldBoundary}};
  }
  function heldCenterStrikeSuccessor(owner){
    if(closed)return null;
    const live=planner.nativePendingStrikeSuccessor(),worldBoundary=planner.nativeWorldResourceBoundary();
    return live&&sameNativeWorldBoundary(owner.publication.worldBoundary,worldBoundary)&&
      JSON.stringify(live)===JSON.stringify(owner.source)?{executions:[],cropWave:live,worldBoundary}:null;
  }
  function heldCenterStrikeAdvance(owner){
    return owner.source?heldCenterStrikeSuccessor(owner):heldCenterStrikeEndpoint(owner);
  }
  function recoverUncommittedRuin(owner,cancelled,error){
    if(closed||!owner.uncommitted||!cancelled||
       !owner.lossRequested&&!owner.resources.retirementObserved()&&!owner.consumer.connections().current?.drained)return null;
    return (async()=>{
      if(!owner.lossClaim)await waitForAdvanceLossClaim(owner,error);
      const {at,worldBoundary,guardian}=owner.uncommitted;
      await owner.lossClaim.retirement;
      if(closed||game.elapsed!==at||!sameNativeWorldBoundary(worldBoundary,planner.nativeWorldResourceBoundary())||
         guardian&&(soleGuardianImpact()!==guardian||!nativeGuardianImpactCurrent(game))||
         owner.uncommitted.pendingApproach&&!pendingRuinApproachCurrent(owner))
        throw Error('Pending ruin changed its recovery boundary');
      return {pendingRuinRecovery:{version:1,holdId:owner.lossClaim.holdId,worldBoundary,
        ...(worldBoundary===null&&(owner.uncommitted.shelteredWall||owner.uncommitted.coldRefugeShield)?{coldRefuge:true}:{})}};
    })();
  }
  function pendingRuinApproachCurrent(owner){
    const pending=owner?.uncommitted?.pendingApproach;
    if(!pending||closed||
       owner.uncommitted.at!==game.elapsed||!sameNativeWorldBoundary(owner.uncommitted.worldBoundary,planner.nativeWorldResourceBoundary()))return false;
    const live=planner.nativePendingGateCenterSuccessor();
    if(!live||!sameNativeHomeRouteAttestation(pending.home,live.home.binding))return false;
    const described=copyPendingGateApproachRecovery({version:1,at:game.elapsed,
      pending:live.pending,finishedStrike:live.finishedStrike},owner.uncommitted.worldBoundary,live.home.binding);
    return JSON.stringify(described)===JSON.stringify(pending.proof);
  }
  function heldPendingRuinApproach(){
    const owner=centerRuinAdvance;
    if(!owner?.published||!pendingRuinApproachCurrent(owner))return null;
    const home=planner.nativePendingGateCenterSuccessor().home;
    return {executions:[home],pendingGateApproach:owner.uncommitted.pendingApproach.proof};
  }
  function shelteredDawnEvidence({day,completedNights,eventStart},end){
    const type=game.result==='defeat'?'GameOver':game.result==='victory'?'CampaignWon':'Dawn';
    if(game.elapsed!==end||game.time!==0||game.day!==day+1||game.completedNights!==completedNights+1||
       game.workers.length||game.raid||session.core.wasm.spatial_body_count()!==0||
       !events.slice(eventStart).some(event=>event.type===type&&event.simulationTime===end))return null;
    return {day:game.day,completedNights:game.completedNights,result:game.result??null};
  }
  function prepareSolidWallRuin(walls,span,advanceSubstep,expiringShield=null,rate=1){
    const at=game.elapsed,end=at+span;
    const gate=walls.length===1&&walls[0].gate?walls[0]:null;
    // A single disappearing obstacle uses the same native removal as the
    // player's command. Only the normal collapse tick owns damage and events.
    if(presentation==='none'&&walls.length===1&&!expiringShield&&nativeProduction){
      const wall=walls[0],moving=gate&&!isFixedGate(gate);
      const validate=()=>at===game.elapsed&&wall.status==='collapsing'&&wall.collapseRemaining<=span+1e-9&&
        (!moving||nativeGateOwners.includes(gate));
      planner.flushWorldEvents();planner.flushTaskEvents();planner.flushNativeIntentControl();
      let removed=false;
      return planner.addNativeBarriersAfterGpuQuiescence({
        removal:nativeWallRemoval(wall),getPublication:null,prepareResources:null,validate,
        project:proof=>{
          session.prepareNativeWallRemovalAdoption(wall,proof)();
          if(moving)nativeGateOwners.splice(nativeGateOwners.indexOf(gate),1);
          removed=true;
          return true;
        }
      }).then(()=>{
        if(!removed)throw Error('Native collapse did not retire the barrier');
        advanceSubstep(()=>{if(moving)gate.gateOpen=0;});
      });
    }
    const animal=game.raid?.animals[0];
    const successor=gate&&animal&&rate===1&&!expiringShield&&nativeWorkerLifecycle&&nativeBodies&&
      nativeProduction&&nativeIntentControl&&(presentation==='none'||nativeResourcePreparation)&&civilShieldPhysicsAvailable()&&
      settledGateCohort(gate)&&nativeGateCollapseSuccessor(game,animal);
    const worker=nativeRaidFlightWorker(game);
    if(successor?.gate===gate&&successor?.worker===worker&&worker?.nativeRouteAdmission==='native-home'){
      const home=planner.nativeHomeRouteExecution(worker.id);
      if(home?.arrived&&home.executedThrough===at){
        const source=home.binding.reference;
        // Home18 remains the owner even when the worker is at its endpoint.
        // Finish that exact Home19 before reserving this gate's removal.
        if(publishedElapsed<source.endTime)
          return Promise.resolve({version:1,kind:19,phase:'endpoint',actorId:home.actorId,worldBoundary:source.worldBoundary});
        return nativeProduction.wake(worker.id).then(result=>{
          const retirement=result?.nativeHomeArrivalBinding,arrival=retirement?.reference;
          if(!sameNativeHomeRouteAttestation(arrival?.sourceHome,home.binding)||game.elapsed!==at||
             !planner.nativeWorkerHomeInactive(worker.id))
            throw Error('Gate ruin requires the exact Home arrival');
          // Surface must consume the confirmed Home absence before it can
          // prepare the next packet. Publish this cut with the tick unspent.
          return {version:1,kind:19,phase:'gate-retired',actorId:home.actorId,worldBoundary:arrival.worldBoundary,retirement};
        });
      }
    }
    const gateHomeCurrent=home=>{
      if(!home||home.arrived||home.executedThrough!==at||home.binding.reference.endTime<=end||
         home.actorId!==Number(worker?.id.slice('worker-'.length)))return false;
      const ids=home.binding.gateIds;
      return !ids.includes(Number(gate.id.slice('structure-'.length)))&&
        nativeGateOwners.every(peer=>peer===gate||peer.status==='intact'&&
          (settledGateCheckpointPose(peer)||ids.includes(Number(peer.id.slice('structure-'.length)))));
    };
    const pairedGateRuin=()=>{
      if(!gate||!settledGateCheckpointPose(gate)||nativeGateCollapseSuccessor(game,animal)?.gate!==gate)return null;
      const pair=planner.nativeRaidFlightRecoveryExecutions();
      if(!pair)return null;
      const [home,approach]=pair;
      return gateHomeCurrent(home)&&
        sameNativeWorldBoundary(approach.binding.reference.worldBoundary,planner.nativeWorldResourceBoundary())&&
        approach.binding.reference.endTime>end?pair:null;
    };
    const awaitingPairedGateApproach=()=>{
      if(!gate||!worker||!settledGateCheckpointPose(gate))return null;
      const active=nativeProduction.status().active;
      if(active?.kind!=='animal-crop-route'||active.actorId!==animal.id)return null;
      const source=planner.nativePendingGateCenterSuccessor();
      return source?.finishedStrike.proof.reference.targetId===Number(gate.id.slice('structure-'.length))&&
        gateHomeCurrent(source.home)?source:null;
    };
    const gateCurrent=()=>{
      if(!gate||game.raid?.daytime!==false||game.raid.animals.length!==1||
         game.raid.animals[0]!==animal||!game.workers.length||
         rate!==1||expiringShield)return false;
      const successor=nativeGateCollapseSuccessor(game,animal);
      if(game.biome!=='desierto'&&nativePalisadeTerminalGate(game,animal)!==gate&&successor?.gate!==gate)return false;
      if(pairedGateRuin())return true;
      if(!settledGateCohort(gate))return false;
      if(planner.stationaryGateStrike(game,animal,gate))return true;
      const motion=planner.nativeAnimalCropState(animal.id);
      if(!(animal?.status==='retreating'&&motion?.gateScoped||successor?.gate===gate&&
         motion?.purpose===(successor.target?'wall':'center')&&animal.targetId===(successor.target??successor.center).id)||
         motion.executedThrough!==at)return false;
      return motion.mode===1||motion.mode===2&&planner.nativeAnimalCropRouteExecution(animal.id,{allowInitialTangent:true})?.binding.reference.endTime>end;
    };
    const solidRaidWall=()=>!gate&&walls.length===1&&rate===1&&!expiringShield&&animal&&
      walls[0].status==='collapsing'&&walls[0].material==='empalizada'&&
      (shelteredGateRetreatSubject(game,animal)?.target===walls[0]||
       nativePalisadeApproachAfterSolidWall(game,animal)?.wall===walls[0]||nativeNeighborStrikeAfterSolidWall(game,animal,walls[0]))&&
      nativeGateOwners.every(settledGateCheckpointPose)&&
      game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id));
    const retainedRouteCurrent=()=>{
      if(!solidRaidWall())return null;
      const execution=animal.status==='attacking'?planner.nativeAnimalCropStrikeExecution(animal.id):
        planner.nativeAnimalCropRouteExecution(animal.id,{allowInitialTangent:true});
      return execution?.executedThrough===at&&execution.binding.reference.endTime>end?execution.binding:null;
    };
    const targets=new Set(walls.map(wall=>wall.id));
    const wallsCurrent=()=>{
      const ending=game.structures.filter(item=>item.status==='collapsing'&&item.collapseRemaining-span<=1e-9);
      return ending.length===walls.length&&ending.every((item,index)=>item===walls[index]);
    };
    const routeKinds={'native-task':14,'native-delivery':16,'native-home':18,'native-idle-stroll':22,'native-farm-arrival':23};
    const task=worker?.nativeRouteAdmission==='pending-resources'&&
      game.tasks.find(row=>row.id===worker.taskId&&row.workerId===worker.id&&!targets.has(row.targetId));
    const pending=task&&planner.nativePendingStationaryTask(game,worker);
    const finishedAction=worker?.nativeRouteAdmission==='native-action'&&recoveryExecution({kind:15,actorId:worker.id});
    const acquiredTask=()=>{
      const execution=task&&recoveryExecution({kind:14,actorId:worker.id});
      const ref=execution?.binding?.reference;
      return ref&&'task-'+ref.taskId===task.id&&execution.executedThrough===at&&!execution.arrived&&
        execution.binding.gateIds.length===0&&ref.endTime>end&&(!pending||nativeTaskRequestMatchesStart(pending,ref));
    };
    const workerCurrent=(worker,allowPending=false)=>{
      if(worker.status==='home'&&!worker.nativeRouteAdmission)return planner.nativeWorkerHomeInactive(worker.id);
      if(worker.nativeRouteAdmission==='native-idle')return true;
      if(worker.nativeRouteAdmission==='native-action'){
        const action=recoveryExecution({kind:15,actorId:worker.id}),ref=action?.binding.reference;
        // The acquired body stays at the final pose until its consequence commits.
        return ref&&action.executedThrough===at&&
          'task-'+ref.request.taskId===worker.taskId&&!targets.has('structure-'+ref.request.targetId);
      }
      if(worker.nativeRouteAdmission==='pending-resources'&&task?.workerId===worker.id){
        const request=planner.nativePendingStationaryTask(game,worker);
        return pending&&request&&pending.requestSequence===request.requestSequence&&
          pending.taskId===request.taskId&&pending.targetId===request.targetId&&pending.requestedAt===request.requestedAt&&
          ['authorityEpoch','session','slot','generation'].every(key=>pending.requestHandle[key]===request.requestHandle[key]);
      }
      const kind=routeKinds[worker.nativeRouteAdmission];
      if(!kind)return false;
      if(kind===18&&gate&&(pairedGateRuin()?.[0].actorId===Number(worker.id.slice('worker-'.length))||
         allowPending&&awaitingPairedGateApproach()))return true;
      const execution=recoveryExecution({kind,actorId:worker.id});
      // Home18 remains the body owner at the endpoint until Home19 commits.
      return execution?.executedThrough===at&&execution.binding.gateIds.length===0&&
        (kind===18||!execution.arrived&&execution.binding.reference.endTime>end)&&
        !(kind===14&&game.tasks.some(task=>task.id===worker.taskId&&targets.has(task.targetId)));
    };
    if(!nativeWorkerLifecycle||!nativeBodies||!planner.prepareNativeSolidWallRuin||!nativeProduction||
       presentation==='draw'&&!nativeResourcePreparation||!nativeIntentControl||(gate?!gateCurrent():game.raid&&!solidRaidWall())||!civilShieldPhysicsAvailable()||
       !game.workers.length||!(game.workers.every(worker=>workerCurrent(worker,true))||acquiredTask())||
       !wallsCurrent()||expiringShield&&game.spells.filter(spell=>spell.kind==='shield').length!==1)return null;
    if(centerRuinAdvance||shieldAdvance||nativeStructurePreparation||encounterDraftAdvance)
      throw Error('Native wall ruin cannot share another advance owner');
    const retainedRoute=retainedRouteCurrent(),queued=solidRaidWall()&&planner.nativeAnimalCropState(animal.id);
    if(queued?.mode===1&&(queued.retreat||['gate','wall'].includes(queued.purpose))&&queued.executedThrough===at){
      // Publish the exact acquired route before preparing the wall's next
      // packet. Game will retry the same unspent substep after that publication.
      return nativeProduction.wake(animal.id).then(result=>{
        const route=retainedRouteCurrent(),motion=nativeProduction.unpublishedAnimalMotion(animal.id,sequence);
        if(game.elapsed!==at||!route||route.reference.bodyId!==queued.body||
           route.reference.requestSequence!==queued.requestSequence||motion?.reference.kind!==26||
           !sameNativeWorldBoundary(motion.reference.worldBoundary,route.reference.worldBoundary))
          throw Error('Solid wall ruin awaits its exact animal route: '+result?.status);
        return {version:1,kind:26,actorId:route.reference.actorId,worldBoundary:route.reference.worldBoundary};
      });
    }
    if(queued&&!retainedRoute)throw Error('Solid wall ruin has no live animal route through its substep');
    const consumer=nativeIntentControl,resources=nativeResourcePreparation;
    const owner={controller:new AbortController(),consumer,resources,receipt:null};
    const pendingApproach=awaitingPairedGateApproach();
    if(pendingApproach){
      const worldBoundary=planner.nativeWorldResourceBoundary(),home=pendingApproach.home.binding;
      const proof=copyPendingGateApproachRecovery({version:1,at,pending:pendingApproach.pending,
        finishedStrike:pendingApproach.finishedStrike},worldBoundary,home);
      owner.uncommitted={at,worldBoundary,pendingApproach:{home,proof}};
    }
    centerRuinAdvance=owner;
    const signal=owner.controller.signal;
    const currentCut=()=>!closed&&!signal.aborted&&!owner.lossRequested&&at===game.elapsed&&consumer===nativeIntentControl&&
      resources===nativeResourcePreparation&&centerRuinAdvance===owner;
    const current=()=>currentCut()&&wallsCurrent()&&(!gate||gateCurrent())&&
      (!retainedRoute||retainedRouteCurrent()?.assignmentSequence===retainedRoute.assignmentSequence)&&game.workers.every(worker=>workerCurrent(worker));
    return (async()=>{
      let draft,prepared,hold;
      try{
        // An unacquired consequence can be proposed again against the ruined world.
        const cancelTask=pending?task.id:finishedAction?.completed?worker.taskId:null;
        const home=worker?.nativeRouteAdmission==='native-home'&&recoveryExecution({kind:18,actorId:worker.id});
        const cancelHomeArrival=home?.arrived&&!home.binding.gateIds.length?worker.id:null;
        owner.quiescence=nativeProduction.quiesce({cancelTask:cancelTask?{actorId:worker.id,taskId:cancelTask}:null,cancelHomeArrival});
        owner.receipt=await owner.quiescence;
        if(owner.uncommitted?.pendingApproach){
          const recovery=recoverUncommittedRuin(owner,pendingRuinApproachCurrent(owner),
            Error('Native wall ruin lost its pending center approach'));
          if(recovery)return recovery;
          owner.uncommitted=null;
        }
        // A Task already acquiring may finish presentation before the hold.
        // Project its real assignment before reserving the same wall substep.
        if(currentCut()&&worker?.nativeRouteAdmission==='pending-resources'&&acquiredTask()){
          planner.flushWorldEvents();planner.flushTaskEvents();
          planner.reconcileNavigationRevision(game,nav.version);
          planner.reconcileWorkerRoutes(game,{navVersion:nav.version});
        }
        if(!current())throw Error('Native wall ruin source changed');
        planner.flushTaskEvents();planner.flushNativeIntentControl();
        if(presentation==='draw'&&(gate||retainedRoute)){
          const motion=nativeProduction.unpublishedAnimalMotion(animal.id,sequence);
          const ref=motion?.reference,successor=gate&&nativeGateCollapseSuccessor(game,animal);
          // A route that finishes acquisition during quiescence needs its
          // confirmed source before Surface can adopt it and prepare ruin.
          if(ref?.kind===26&&(ref.purpose==='retreat'||retainedRoute?.reference.kind===26&&ref.purpose===retainedRoute.reference.purpose||successor?.gate===gate&&
             (planner.nativeWorkerHomeInactive(successor.worker.id)||pairedGateRuin())&&
             ref.purpose===(successor.target?'wall':'center')&&(successor.target??successor.center).id==='structure-'+ref.targetId))
            return {version:1,kind:26,actorId:ref.actorId,worldBoundary:ref.worldBoundary};
        }
        draft=gate?planner.prepareNativeGateRuin(gate,end):planner.prepareNativeSolidWallRuin(walls,end,expiringShield,rate,retainedRoute);
        if(!draft)throw Error('Native wall ruin awaits its acquired animal route');
        const template=draft.resources.nativeBarrierAddition;
        const consumeRuin=()=>{
          const dawnSource=owner.uncommitted?.shelteredWall&&{day:game.day,completedNights:game.completedNights,eventStart:events.length};
          owner.uncommitted=null;
          advanceSubstep(wall=>{
            draft.consume(wall);
            if(gate){nativeGateOwners.splice(nativeGateOwners.indexOf(gate),1);gate.gateOpen=0;}
          });
          const result=draft.finish();
          const dawn=dawnSource&&shelteredDawnEvidence(dawnSource,result.worldBoundary.effectiveTime);
          if(dawn)shelteredWallDawn={worldBoundary:result.worldBoundary,dawn};
          if(expiringShield)nav.setState(game);
          planner.flushNativeIntentControl();
          return result;
        };
        if(presentation==='none'){
          consumeRuin();
          nativeProduction.resume(owner.receipt,{deferWake:true});
          centerRuinAdvance=null;
          return;
        }
        owner.uncommitted={at,worldBoundary:template.collapse.previous,
          ...([12,13].includes(template.version)?{gateApproach:template}:{}),
          ...(shelteredWallRecovery(template)?{shelteredWall:template}:{}),
          ...(pending&&worker.nativeRouteAdmission==='pending-resources'?{pendingTask:pending}:{})};
        prepared=await resources.prepareNativeBarrierAdditionResources(draft.resources,{
          signal,minSequence:sequence,terrainManifest:getTerrainManifest?.(),nativeBarrierWallEntities:structuredClone(walls)});
        if(!current()||!draft.valid()||!prepared.valid()||
           !sameNativeBarrierAdditionReference(prepared.preparedBarrierAdditionTemplate,template))
          throw Error('Native wall ruin lost its prepared resources');
        let finishFence;
        owner.fenceSettled=new Promise(resolve=>{finishFence=resolve;});
        try{
          hold=await consumer.quiesceGpuForMutation({signal,preparedWorldBoundary:template.worldBoundary,
            preparedBarrierAdditionTemplate:template});
          if(!current()||!draft.valid()||!prepared.valid())
            throw Error('Native wall ruin changed before its substep');
        }catch(error){
          if(hold&&!closed&&!consumer.connections().current?.closed)consumer.releaseGpuAfterMutation(hold,{committed:false});
          throw error;
        }finally{finishFence();}
        const result=consumeRuin();
        if(!prepared.commit(result))throw Error('Native wall ruin did not commit its graphical resources');
        consumer.releaseGpuAfterMutation(hold,{committed:true,worldBoundary:result.worldBoundary,
          nativeBarrierAdditions:[result.nativeBarrierAdditionBinding]});
        return {version:1,kind:2,worldBoundary:result.worldBoundary};
      }catch(error){
        prepared?.abort();
        const recovery=recoverUncommittedRuin(owner,owner.uncommitted&&draft?.cancel(),error);
        if(recovery)return recovery;
        owner.failure=error;
        throw error;
      }
    })();
  }
  async function prepareCenterRuin(center,span,advanceSubstep){
    const wave=!!game.raid&&game.raid.animals===activeCropWave;
    const animal=game.raid?.animals[0],readImpact=()=>wave?nativeWaveCenterCollapseImpact(game,center):nativeCenterCollapseImpact(game,animal,center);
    const impact=readImpact(),peer=!wave&&animal&&planner.nativeRaidFlightMember(game,animal);
    const flight=peer?.nativeRouteAdmission==='native-home'?peer:null;
    const eligible=()=>impact&&!closed&&!shieldAdvance&&!nativeStructurePreparation&&nativeProduction&&(presentation==='none'||nativeResourcePreparation)&&
      // Recovered animals retain their rigs while following native routes.
      !restoringPhysics&&!physicsInitializing&&!workerPhysicsActivity(physics)&&
      game.workers.every(worker=>worker===flight?planner.nativeRaidFlightMember(game,animal)===worker&&
        planner.nativeHomeRouteExecution(worker.id)?.executedThrough===game.elapsed:planner.nativeWorkerHomeInactive(worker.id))&&
      readImpact()===impact&&center.kind==='center'&&center.status==='collapsing'&&
      (wave?game.raid.animals===activeCropWave:game.raid?.animals.length===1&&game.raid.animals[0]===animal&&
      (animal.status==='retreating'||['walking','attacking'].includes(animal.status)&&animal.targetId&&animal.targetId!==center.id)&&
      (nativeCenterAttackCohort(game,flight)||
        !flight&&game.structures[0]===center&&nativeShelteredCenterActor(game,animal)))&&
      nativeCropCohortCurrent(game,planner)&&
      !game.spells.some(spell=>spell.remaining>1e-9&&spell.remaining<span);
    if(centerRuinAdvance||!eligible())throw Error('Native center ruin requires a certified animal route substep');
    const owner={controller:new AbortController(),resources:nativeResourcePreparation,consumer:nativeIntentControl,receipt:null};
    centerRuinAdvance=owner;
    const at=game.elapsed,end=at+span,signal=owner.controller.signal;
    const current=()=>eligible()&&centerRuinAdvance===owner&&game.elapsed===at&&!signal.aborted&&!owner.lossRequested&&owner.resources===nativeResourcePreparation;
    let draft=null,prepared=null,hold=null;
    try{
      // An already arrived approach can retain its exact endpoint through
      // the ruin. Its pending strike must prepare again against the new world.
      const approach=planner.nativeAnimalCropState(animal.id);
      const cancelCrop=approach?.purpose==='center'&&approach.mode===2&&approach.arrived&&
       animal.status==='walking'&&animal.targetId==='structure-'+approach.target?
        {actorId:animal.id,kind:'animal-crop-strike',requestSequence:approach.requestSequence}:null;
      const home=flight&&planner.nativeHomeRouteExecution(flight.id);
      // Keep a gate-free Home endpoint resident through the removal substep.
      // Its absence may be prepared again against the newly published world.
      const cancelHomeArrival=home?.arrived&&!home.binding.gateIds.length?flight.id:null;
      owner.receipt=await nativeProduction.quiesce({cancelCrop,cancelHomeArrival});
      if(!current())throw Error('Native center ruin source changed');
      // Quiescing can finish pending motion. Its acquired program must be
      // published before Surface can adopt it and prepare the next world.
      const motion=(wave?game.raid.animals:[animal]).map(actor=>nativeProduction.unpublishedAnimalMotion(actor.id,sequence)).find(Boolean);
      const ref=motion?.reference;
      if(presentation==='draw'&&ref&&['center','retreat'].includes(ref.purpose)){
        return {version:1,kind:ref.kind,actorId:ref.actorId,worldBoundary:ref.worldBoundary,
          ...(ref.kind===27?{attackId:motion.attackId}:{})};
      }
      // Cold readmission can leave a worker planning notice for the next tick.
      // Freeze the removal only after applying changes from the current cut.
      planner.flushTaskEvents();
      // An isolated acquired retreat has no successors or other bodies
      // to transfer to the new world.
      const isolatedRetreat=game.raid?.animals.length===1&&animal.status==='retreating'&&approach?.mode===2;
      draft=planner.prepareNativeCenterRuin(center,end,{wave:wave&&!isolatedRetreat,publishedThrough:publishedElapsed});
      // Expose a completed strike before Surface records its stationary body.
      if(draft.priorStrikePublication)return draft.priorStrikePublication;
      const {resources}=draft,source=resources.nativeCenterRuin;
      // In either configuration the same native draft must still own the
      // polygon and every live actor when Game consumes the substep.
      const consumeRuin=()=>{
        if(!current()||!draft.valid())throw Error('Native center ruin changed before its substep');
        owner.uncommitted=null;
        advanceSubstep(draft.consume);
        const result=draft.finish();
        planner.flushNativeIntentControl();
        return result;
      };
      if(presentation==='none'){
        consumeRuin();
        nativeProduction.resume(owner.receipt,{deferWake:true});
        centerRuinAdvance=null;
        return;
      }
      const programs=centerRuinAnimalOwners(source);
      const confirmCenterRuin=wave&&!isolatedRetreat&&(!programs.length||programs.some(owner=>owner.reference.endTime>source.end));
      owner.uncommitted={at,worldBoundary:source.previous,source};
      prepared=await owner.resources.prepareNativeGateResources(resources,{signal,minSequence:sequence,confirmCenterRuin});
      if(!current()||!draft.valid()||!prepared.valid()||!sameCenter(prepared.preparedCenterRuin,source)||
         !sameNativeWorldBoundary(prepared.preparedWorldBoundary,source.boundary))
        throw Error('Native center ruin lost its prepared resource');
      planner.flushNativeIntentControl();
      let finishFence;
      owner.fenceSettled=new Promise(resolve=>{finishFence=resolve;});
      try{
        hold=await nativeIntentControl.quiesceGpuForMutation({preparedWorldBoundary:source.boundary,preparedCenterRuin:source,signal});
        if(!current()||!draft.valid()||!prepared.valid()||confirmCenterRuin&&hold.preparedFrameSequence!==prepared.preparedFrameSequence){
          if(!closed)nativeIntentControl.releaseGpuAfterMutation(hold,{committed:false});
          throw Error('Native center ruin changed before its substep');
        }
      }finally{finishFence();}
      const result=consumeRuin();
      if(confirmCenterRuin){
        owner.commit=result;
        owner.submitted=prepared.commitAndWaitForSubmission(result);
        owner.submitted.catch(()=>{});
      }else if(!prepared.commit(result))throw Error('Native center ruin did not commit its graphical resources');
      nativeIntentControl.releaseGpuAfterMutation(hold,{committed:true,worldBoundary:result.worldBoundary,
        acquiredCenterRuin:result.nativeCenterRuin});
      if(confirmCenterRuin)return {kind:4,version:1,worldBoundary:result.worldBoundary};
    }catch(error){
      prepared?.abort();
      const recovery=recoverUncommittedRuin(owner,draft?.cancel(),error);
      if(recovery)return recovery;
      owner.failure=error;
      throw error;
    }
  }
  function retainCenterRuinSubmission(owner){
    centerRuinSubmission=owner;
    owner.presentation=owner.submitted.then(async()=>{
      // A terminal recovery claim owns the hold even if Draw submitted just
      // before it was lost. It must still prove the replacement.
      if(cropWaveSubmissionLoss?.data===owner.commit||shieldExpiryRequiresSubmission(owner.commit.acquiredWorkdayShield?.prepared)&&
        (owner.resources.retirementObserved()||owner.consumer.connections().current?.drained)){
        if(!await recoverCropWaveSubmission(owner.commit,Error('Center ruin Draw retired'),owner.consumer,owner.resources))
          throw Error('Center ruin loss did not secure its committed frame');
      }else if(!closed)nativeProduction.resume(owner.receipt);
    },async error=>{
      if(!await recoverCropWaveSubmission(owner.commit,error,owner.consumer,owner.resources))throw error;
    }).then(()=>{if(centerRuinSubmission===owner)centerRuinSubmission=null;});
    owner.presentation.catch(error=>{if(!closed)onNativeIntentControlError?.(error);});
  }
  function civilShieldPhysicsAvailable(){return !restoringPhysics&&!physicsInitializing&&!physics?.actorIds.length;}
  function settledGuardianBody(animal){
    const exit=guardianExits.get(animal),impact=animal?.magicImpact;
    return !!impact&&exit?.animal===animal&&exit.impact===impact&&
      exit.pending.bodyId===nativeBodies?.id(animal.id)&&game.elapsed>=guardianImpactTime(impact)&&!animal.magicDown;
  }
  function shieldSettledGuardianPhysics(animal){
    return settledGuardianBody(animal)&&!restoringPhysics&&!physicsInitializing&&physics?.actorIds.length===1&&physics.actorIds[0]===animal.id&&
      !workerPhysicsActivity(physics);
  }
  function captureShieldExpiryWorker(worker){
    const {id,nativeRouteAdmission:admission}=worker,bodyId=nativeBodies.id(id);
    if(worker.status==='home'&&!admission)
      return planner.nativeWorkerHomeInactive(id)?
        ()=>worker.status==='home'&&!worker.nativeRouteAdmission&&nativeBodies.id(id)===bodyId&&planner.nativeWorkerHomeInactive(id):null;
    if(bodyId===undefined)return null;
    let read,same,status;
    if(admission==='native-farm-arrival'){
      read=()=>planner.nativeFarmArrivalRouteBinding(id);
      same=sameNativeFarmArrivalRouteAttestation;
      status='arriving';
    }else if(admission==='native-idle-stroll'){
      read=()=>planner.nativeIdleStrollBinding(id);
      same=sameNativeIdleStrollAttestation;
      status='idle';
    }else if(admission==='native-idle'){
      const cycle=planner.nativeIdleCycleBinding(id);
      if(cycle){
        read=()=>planner.nativeIdleCycleBinding(id);
        same=sameNativeIdleCycleAttestation;
      }else{
        read=()=>planner.nativeInitialIdleBodyState(id)?.binding;
        same=(a,b)=>a.bodySequence===b?.bodySequence&&sameNativeInitialIdleBodyReference(a.reference,b.reference)&&
          sameNativeInitialIdleBodyReference(a.preparedReference,b.preparedReference);
      }
      status='idle';
    }else return null;
    const binding=read();
    if(binding?.reference.bodyId!==bodyId)return null;
    return ()=>worker.status===status&&worker.nativeRouteAdmission===admission&&nativeBodies.id(id)===bodyId&&same(binding,read());
  }
  function ordinaryShieldRaid(){
    const animal=game.raid?.animals[0];
    return nativeWorkerLifecycle&&!!nativeBodies&&nativeShelteredCropRaid(game,animal)&&
      game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id));
  }
  function shieldRaidResourcesAvailable(){
    return ordinaryShieldRaid()||(qualifyAnimalCrop&&game.biome==='sabana');
  }
  function captureShieldExpiryCropRoute(purpose=null){
    const raid=game.raid,animal=raid?.animals[0];
    if(!animal||!shieldRaidResourcesAvailable())return null;
    const read=()=>{
      if(game.raid!==raid||raid.animals[0]!==animal||!game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))||
         !nativeCropCohortCurrent(game,planner))return null;
      const execution=planner.nativeAnimalCropState(animal.id);
      if(execution?.mode!==2||execution.arrived||(execution.purpose??null)!==purpose||execution.body!==nativeBodies.id(animal.id))return null;
      const binding=planner.nativeAnimalRouteBinding(animal.id);
      return binding?.bodyId===execution.body&&binding.requestSequence===execution.requestSequence&&
        binding.endTime>game.elapsed?binding:null;
    };
    const binding=read();
    if(!binding)return null;
    return ()=>{
      const current=read();
      return current?.assignmentSequence===binding.assignmentSequence&&sameNativeWorldBoundary(current.worldBoundary,binding.worldBoundary);
    };
  }
  async function expireNativeShield(spell,advanceToExpiry,{workdayHome=null,shelteredCut=null,strikeCut=null,guardianCut=null}={}){
    const workdayCut=workdayHome?{cycle:workdayHome.cycle,end:workdayHome.end}:shelteredCut??strikeCut??guardianCut;
    if(shieldAdvance||centerRuinAdvance)throw Error('Native shield expiry already active');
    const owner={controller:new AbortController(),resources:nativeResourcePreparation,control:nativeIntentControl,receipt:null};
    if(workdayCut){owner.consumer=owner.control;centerRuinAdvance=owner;}else shieldAdvance=owner;
    // Only the historical Draw handshake can outlive a worker's current pose.
    // In local execution the native mutation itself validates every retained route.
    const workers=presentation==='draw'?game.workers.slice():null,motion=workers?.map(captureShieldExpiryWorker);
    let dawn=null;
    const civil=()=>!game.raid&&(!workers||(dawn?game.workers.length===0&&session.core.wasm.spatial_body_count()===0:
      workers.length>0&&game.workers.length===workers.length&&
      workers.every((worker,index)=>game.workers[index]===worker&&motion[index]?.())));
    const raid=game.raid;
    const retained=()=>game.raid===raid&&raid.animals.every(a=>{
      if(a.approachShieldId!==spell.id)return true;
      const q=planner.nativeAnimalCropState(a.id);
      return q?.body===nativeBodies.id(a.id)&&q.shieldPolygon===session.shieldPolygonId(spell.id)&&q.shieldContact?.id===spell.id;
    });
    const direct=raid&&presentation==='none'&&(civilShieldPhysicsAvailable()||guardianShieldWorldCurrent())&&retained();
    const stopped=raid&&!direct&&(qualifyAnimalCrop||ordinaryShieldRaid())?raid.animals[0]:null;
    const guardian=nativeGuardianImpactCurrent(game)?soleGuardianImpact():null;
    const guardianExit=!guardian&&stopped?currentGuardianExit(stopped.id):null;
    const guardianExitCurrent=()=>!!guardianExit&&currentGuardianExit(stopped.id)===guardianExit&&
      !restoringPhysics&&!physicsInitializing&&physics?.actorIds.length===1&&physics.actorIds[0]===stopped.id;
    const guardianCurrent=()=>!!guardian&&soleGuardianImpact()===guardian&&
      !restoringPhysics&&!physicsInitializing&&physics?.actorIds.length===1&&physics.actorIds[0]===guardian.animal.id&&
      nativeGuardianImpactCurrent(game);
    const readAnimal=()=>{
      if(!stopped||game.raid!==raid||raid.animals.length!==1||raid.animals[0]!==stopped||
         !game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))||!nativeCropCohortCurrent(game,planner))return null;
      const current=planner.nativeAnimalCropState(stopped.id);
      return current?.body===nativeBodies.id(stopped.id)?current:null;
    };
    const stoppedCurrent=()=>readAnimal()?.mode===4;
    const polygonId=session.shieldPolygonId(spell.id);
    const readStrike=()=>{
      if(stopped?.status!=='attacking'||!shieldRaidResourcesAvailable())return null;
      const q=readAnimal();
      if(q?.mode!==3||stopped.attackId!=='attack-'+q.strike.attackId)return null;
      if(!stopped.approachShieldId)return !q.shieldContact&&q.shieldPolygon===0?q:null;
      return stopped.approachShieldId===spell.id&&q.shieldContact?.id===spell.id&&q.shieldPolygon===polygonId?q:null;
    };
    let held=readStrike();
    const readProtectedApproach=()=>{
      if(stopped?.approachShieldId!==spell.id||!shieldRaidResourcesAvailable())return null;
      const q=readAnimal();
      if(!q||q.shieldContact?.id!==spell.id||q.shieldPolygon!==polygonId)return null;
      if(q.mode===1){
        if(q.previousStrike&&(!stopped.hitApplied||stopped.attackId!=='attack-'+q.previousStrike.attackId))return null;
        return {requestSequence:q.requestSequence,binding:null,previousStrike:q.previousStrike};
      }
      if(q.mode!==2)return null;
      const binding=planner.nativeAnimalRouteBinding(stopped.id);
      return binding?{requestSequence:q.requestSequence,binding}:null;
    };
    const approach=readProtectedApproach();
    const approachCurrent=()=>{
      const now=readProtectedApproach();
      return !!now&&now.requestSequence===approach.requestSequence&&
        (approach.binding?now.binding?.assignmentSequence===approach.binding.assignmentSequence&&
          sameNativeWorldBoundary(now.binding.worldBoundary,approach.binding.worldBoundary):now.binding===null&&
          now.previousStrike?.attackId===approach.previousStrike?.attackId&&now.previousStrike?.ticket===approach.previousStrike?.ticket);
    };
    const strikeCurrent=()=>{
      const q=readStrike();
      return !!q&&q.body===held.body&&q.requestSequence===held.requestSequence&&q.target===held.target&&
        q.purpose===held.purpose&&q.shieldPolygon===held.shieldPolygon&&
        q.x===held.x&&q.z===held.z&&q.phase===held.phase&&q.yaw===held.yaw&&
        q.strike.ticket===held.strike.ticket&&q.strike.at===held.strike.at&&q.strike.endTime===held.strike.endTime;
    };
    const routePurpose=stopped?.status==='retreating'?'retreat':stopped?.targetId?.startsWith('structure-')?'center':null;
    // At Route26 acquisition, WASM may select the heading of the first tangent.
    const sameAdmissionOrigin=(a,b)=>a.actor===b.actor&&a.body===b.body&&a.target===b.target&&
      a.purpose===b.purpose&&a.requestSequence===b.requestSequence&&a.x===b.x&&a.z===b.z&&a.phase===b.phase;
    const pending=!approach&&!held&&shieldRaidResourcesAvailable()?readAnimal():null;
    const pendingKind=pending&&!pending.shieldContact&&pending.shieldPolygon===0?
      pending.mode===1?'animal-crop-route':pending.mode===2&&pending.arrived&&!pending.retreat?'animal-crop-strike':null:null;
    const pendingCurrent=()=>{
      const q=readAnimal();
      return !!q&&q.mode===pending.mode&&q.arrived===pending.arrived&&q.yaw===pending.yaw&&sameAdmissionOrigin(q,pending);
    };
    let subject=direct?retained:raid?(pendingKind?pendingCurrent:approach?approachCurrent:
      captureShieldExpiryCropRoute(routePurpose)??(held?strikeCurrent:stoppedCurrent)):civil;
    const remainingHits=stopped?.hitsRemaining;
    const completedImpact=()=>{
      if(!held||held.purpose&&held.purpose!=='center'||stopped.status!=='walking'||!stopped.hitApplied||
         stopped.attackId!=='attack-'+held.strike.attackId||held.strike.endTime>game.elapsed||
         stopped.hitsRemaining!==remainingHits-1||stopped.x!==held.x||stopped.z!==held.z||
         stopped.heading!==held.strike.yaw||stopped.motionPhase!==held.phase)return false;
      const targetId=(held.purpose==='center'?'structure-':'plant-')+held.target;
      const protectedStrike=held.shieldContact?.id===spell.id;
      const impact=game.events.findLast(e=>e.targetId===targetId&&e.attackId===stopped.attackId&&e.simulationTime===game.elapsed&&
        (protectedStrike?e.type==='AnimalLogicalMiss'&&e.reason==='shield-expired':e.type==='AnimalLogicalHit'&&e.presentation?.shield===null));
      const finished=stopped.hitsRemaining?planner.nativeFinishedAnimalCrop(game,stopped):planner.nativeFinishedAnimalRetreat(game,stopped);
      return !!impact&&finished?.body===held.body&&finished.attackId===held.strike.attackId&&finished.purpose===held.purpose;
    };
    let terminalStrike=null;
    const cohortCurrent=()=>guardian?guardianCurrent():guardianExit?guardianExitCurrent():
      (civilShieldPhysicsAvailable()||direct&&guardianShieldWorldCurrent()||shieldSettledGuardianPhysics(stopped))&&
      (terminalStrike?completedImpact():subject?.()===true);
    if(closed||nativeStructurePreparation||!nativeProduction||presentation==='draw'&&(!nativeResourcePreparation||!nativeIntentControl)||
       !cohortCurrent()||
       game.spells.filter(item=>item.kind==='shield').length!==1||
       ['suspended','quiescing'].includes(nativeProduction.status().phase))
      throw Error('Native shield expiry requires acquired civil workers or an acquired crop approach and their resource owner');
    if(!polygonId)throw Error('Native shield expiry lacks its polygon');
    const current=()=>!closed&&!owner.controller.signal.aborted&&(workdayCut?centerRuinAdvance:shieldAdvance)===owner&&
      owner.resources===nativeResourcePreparation&&owner.control===nativeIntentControl&&
      game.spells.includes(spell)&&session.shieldPolygonId(spell.id)===polygonId;
    const expiredRequest=approach&&!approach.binding?{actorId:stopped.id,requestSequence:approach.requestSequence,
      previousStrike:approach.previousStrike}:null;
    // Surface cannot adopt this pending route until the visual exit is over.
    // Retire its preparation at this cut and keep the request for the new world.
    const cancelCrop=guardianExit?{actorId:stopped.id,requestSequence:guardianExit.pending.requestSequence,kind:'animal-crop-route'}:
      approach?{actorId:stopped.id,requestSequence:approach.requestSequence,
      kind:approach.binding?'animal-crop-strike':'animal-crop-route'}:null;
    const civilBodies=workers&&nativeWorkerLifecycle&&!game.raid&&!workdayCut?workers.map(worker=>nativeBodies.id(worker.id)):null;
    const beforeQuiescence=game.elapsed;
    if(pendingKind&&!guardianExit){
      // An unrelated Shield can wait for the pending action to acquire at the
      // current clock. No other request may supply that acquired pose.
      if(nativeProduction.status().phase==='idle')nativeProduction.wake(stopped.id);
      const active=nativeProduction.status().active;
      if(active?.kind!==pendingKind||active.actorId!==stopped.id||active.requestSequence!==pending.requestSequence)
        throw Error('Native shield expiry lacks its pending animal admission');
    }
    if(presentation==='draw')owner.receipt=await nativeProduction.quiesce({cancelCrop});
    // A civil successor may finish admission while quiescence waits on it.
    // Take its acquired binding before staging kind4 at this same clock.
    if(current()&&civilBodies&&game.elapsed===beforeQuiescence&&!game.raid&&
       workers.length===game.workers.length&&workers.every((worker,index)=>
         worker===game.workers[index]&&civilBodies[index]===nativeBodies.id(worker.id))){
      for(const [index,worker] of workers.entries())if(!motion[index]?.())motion[index]=captureShieldExpiryWorker(worker);
    }
    if(pendingKind&&!guardianExit&&current()&&game.elapsed===beforeQuiescence){
      const next=readAnimal();
      subject=null;
      if(next&&sameAdmissionOrigin(next,pending)){
        if(pendingKind==='animal-crop-strike'){
          const strike=readStrike();
          if(strike?.strike.at===beforeQuiescence){held=strike;subject=strikeCurrent;}
        }else subject=captureShieldExpiryCropRoute(routePurpose);
      }
    }
    if(!current()||!cohortCurrent())throw Error('Native shield expiry source changed');
    if(guardianCut&&!guardianCurrent())throw Error('Native Shield expiry lost the Guardian impact owner');
    // The workday cut retains its READY packet before this substep can
    // replace Idle with a Home request. The enclosing advance owns publication.
    let at=game.elapsed,workdayRequest=null;
    if(workdayCut)owner.uncommitted={at,worldBoundary:planner.nativeWorldResourceBoundary(),...(guardianCut?{guardian}:{})};
    let shieldExit=null;
    const advanceBoundary=()=>{
      const dawnSource=shelteredCut?.dawn&&{day:game.day,completedNights:game.completedNights,eventStart:events.length};
      if(guardianCut?.exits)guardianShieldExit=shieldExit={record:guardian,end:guardianCut.end,reached:false};
      try{advanceToExpiry(workdayCut!==null);}
      finally{if(shieldExit)guardianShieldExit=null;}
      if(shieldExit&&!shieldExit.reached)throw Error('Guardian did not leave Rapier at the reserved Shield substep');
      at=game.elapsed;
      if(dawnSource)dawn=shelteredDawnEvidence(dawnSource,shelteredCut.end);
      if(workdayHome){
        const {worker,cycle}=workdayHome,id=worker.id;
        const home=planner.nativeHomeRequestReference(id);
        if(game.time!==250||home?.version!==1||home.requestedAt!==at||!nativeHomeRequestContinuesIdleCycle(home,cycle))
          throw Error('Native shield expiry lost the Home request at workday end');
        workdayRequest=home;
        if(motion)motion[0]=()=>worker.status==='returning'&&worker.nativeRouteAdmission==='pending-home-resources'&&
          nativeBodies.id(id)===home.bodyId&&sameNativeHomeRequestReference(home,planner.nativeHomeRequestReference(id));
      }
      if(completedImpact())terminalStrike={actorId:held.actor,bodyId:held.body,targetId:held.target,attackId:held.strike.attackId,
        ...(held.purpose?{purpose:held.purpose}:{}),
        strikeTicket:held.strike.ticket,completionSequence:planner.nativeCausalClock().intentSequence,
        x:held.x,z:held.z,yaw:held.strike.yaw,phase:held.phase};
    };
    if(!workdayCut)advanceBoundary();
    const validate=()=>current()&&(workdayCut||spell.remaining<=1e-9)&&game.elapsed===at&&
      cohortCurrent()&&
      planner.nativeCausalClock()?.committedThrough===at&&
      (!guardian||planner.nativeCausalClock().intentSequence===guardian.interrupted.revocation);
    if(!validate())throw Error('Native shield expiry lost its clock or polygon at the cut');
    const result=await planner.mutateNativeWorldAfterGpuQuiescence({
      mutation:{type:'removePolygon',id:polygonId},getPublication:presentation==='none'?null:()=>nativeIntentControl,signal:owner.controller.signal,
      prepareResources:presentation==='none'?null:({resources,signal})=>{
        if(shelteredCut)owner.uncommitted.coldRefugeShield={prepared:resources.preparedWorkdayShield,acquired:null};
        return owner.resources.prepareNativeGateResources(resources,{signal,minSequence:sequence});
      },
      shield:{source:{spell,polygonId},crop:approach?.binding,expiredRequest,terminalStrike,
       guardian:guardian?{reference:guardian.reference,revocation:guardian.interrupted.revocation,hitAt:guardian.impact.at}:null,
       nav,validate,workdayCut,atCommitBoundary:consume=>{
        if(!workdayCut)return consume();
        if(owner.lossRequested||owner.controller.signal.aborted)return;
        owner.uncommitted=null;
        if(guardianCut){
          // This atomic step has one body and no concurrent corridor.
          // Preserve the reserved revision through consumption, then
          // publish the solved footprint before any successor can run.
          const animal=guardian.animal;
          reservedLanding=animal;
          try{advanceBoundary();}finally{reservedLanding=null;}
          const result=consume();
          if(nativeBodies.publish(animal.id,{x:animal.x,z:animal.z,radius:animal.radius,kind:1,flags:1})!==guardian.interrupted.body)
            throw Error('Guardian landing changed its body at Shield expiry');
          return result;
        }
        advanceBoundary();
        if(strikeCut&&!!terminalStrike!==(strikeCut.end>=strikeCut.strike.reference.endTime))
          throw Error('Shield expiry resolved a different crop strike');
        return consume();
      },project:proof=>{
        if(!current()||game.elapsed!==at)throw Error('Native shield expiry source changed before adoption');
        session.prepareNativeShieldRemovalAdoption(spell,proof)();
        game.spells=game.spells.filter(item=>item!==spell);
        nav.setState(game);
        return true;
      }}
    });
    if(result.status!=='committed'){
      const error=Error('Native shield expiry '+result.status+(result.error?': '+result.error:''));
      const recovery=workdayCut&&recoverUncommittedRuin(owner,session.core.wasm.nav_intent_barrier_proposal_ticket()!==1,error);
      if(recovery)return recovery;
      throw error;
    }
    if(result.submitted&&shieldExpiryRequiresSubmission(result.acquiredWorkdayShield?.prepared)){
      owner.commit=result;
      owner.submitted=result.submitted;
      owner.submitted.catch(()=>{});
    }
    // Release GO with the interrupted intent still current. The successor
    // can then pick its route against the acquired world at this same clock.
    if(shieldExit){
      if(!resumeNativeGuardianImpact(game,guardian.animal)||
         !['committed','unchanged'].includes(planner.commitNativeCausalClock({rate:guardianCut.rate,paused:!!game.pauses.length||!!game.result}).status))
        throw Error('Guardian exit lost its owner after Shield removal');
      if(soleGuardianImpact()===guardian)guardian.shieldExitBoundary=result.worldBoundary;
    }
    if(shelteredCut)shelteredWorkdayShield={
      prepared:result.acquiredWorkdayShield.prepared,acquired:result.worldBoundary,...(dawn?{dawn}:{})};
    if(workdayRequest)shieldWorkdayHome=copyPendingWorkerRecovery({version:6,at,home:workdayRequest,
      idleCycle:workdayHome.cycle,worldBoundary:result.worldBoundary,shield:result.resources.nativeShield});
    if(strikeCut||guardianCut||nativeWorkerLifecycle&&!game.raid)
      return {version:1,kind:4,phase:'shield-expiry',worldBoundary:result.worldBoundary};
  }
  function prepareNativeCommandCommit(owner,operation,{label,rejection}){
    // No outgoing preparation, second FIFO entry or retained commit callback
    // when Game already owns the command. The WASM stage and checks are shared.
    if(presentation==='none')return operation({atCommitBoundary:null});
    return new Promise((ready,reject)=>{
      let commitReady;
      owner.commitReady=new Promise(resolve=>{commitReady=resolve;});
      const waitForFifo=signal=>new Promise((resolve,cancel)=>{
            const cleanup=()=>{signal.removeEventListener('abort',abort);owner.enterCommit=null;};
            const abort=()=>{cleanup();cancel(new DOMException(`${label} cancelled`,'AbortError'));};
            owner.enterCommit=()=>{cleanup();resolve();};
            signal.addEventListener('abort',abort,{once:true});
            if(signal.aborted){abort();return;}
            owner.ready=true;ready({version:1,...(owner.fixedGateCut?{recoverableGatePreparation:true}:{})});
      });
      const retain=async(handle,signal)=>{
        try{
          // Keep READY resources retained until the existing authority FIFO
          // admits this command and the consumer reaches its mutation boundary.
          await waitForFifo(signal);
          return handle;
        }catch(error){handle.abort();throw error;}
      };
      const atCommitBoundary=consume=>new Promise((resolve,retire)=>{
        if(!nativeCommandOwnerCurrent(owner)){retire(Error(`${label} owner retired`));return;}
        owner.consume=()=>{if(!owner.consume)throw Error(`${label} already consumed`);owner.consume=null;owner.consumed=true;try{return consume();}finally{resolve();}};
        owner.commitBoundarySettled=true;commitReady();
      });
      owner.completion=operation({retain,atCommitBoundary,waitForFifo});
      owner.completion.then(result=>{
        if(result.status==='committed-control-failed'){nativeStructureFailure=Error(`${label} ${result.status}: ${result.error}`);onNativeIntentControlError?.(nativeStructureFailure);}
        if(!owner.ready)reject(Error(`${label} preparation ${result.status}`+(result.error?`: ${result.error}`:'')));
        else if(!owner.consume&&!owner.consumed)owner.rejection??=`${rejection}: ${result.status}`;
        owner.commitBoundarySettled=true;commitReady();
      },error=>{reject(error);owner.failure=error;commitReady();});
    });
  }

  function prepareNativeCenterCommand(owner){
    if(presentation==='draw'&&!prepareNativeTerrainResources){owner.rejection='La colocación del centro necesita sus recursos de terreno';owner.ready=true;return {version:1};}
    return prepareNativeCommandCommit(owner,async({waitForFifo,atCommitBoundary})=>{
      try{if(presentation==='draw')await waitForFifo(owner.controller.signal);}
      catch(error){if(error?.name==='AbortError'&&owner.controller.signal.aborted)return {status:'cancelled'};throw error;}
      if(!nativeCommandOwnerCurrent(owner))return {status:'stale'};
      const {plan,rejection,missingNativeChunks}=quoteStructureCommand(owner.command,[]);
      if(plan?.kind!=='center'||rejection||missingNativeChunks){owner.rejection=rejection;return {status:'stale'};}
      planner.flushTaskEvents();planner.flushNativeIntentControl();
      const at=game.elapsed,sourceSequence=sequence,entity=plan.entity;
      const suppressed=[...new Set(plan.suppression)].filter(id=>!session.suppressed.has(id));
      const source=copyNativeCenterPlacement({version:1,commandId:owner.command.id,entity,suppressed});
      const valid=()=>nativeCommandOwnerCurrent(owner)&&game.elapsed===at&&sequence===sourceSequence&&
        entity.id===`structure-${game.nextId}`&&entity.created===game.sequence;
      return planner.mutateNativeWorldAfterGpuQuiescence({mutation:{type:'placeCenter'},getPublication:presentation==='none'?null:()=>nativeIntentControl,
        signal:owner.controller.signal,prepareResources:presentation==='none'?null:prepareVisualTerrainResources,center:{source,validate:valid,atCommitBoundary,
        project:proof=>{
          const adopt=session.prepareNativeCenterPlacementAdoption(entity,proof),sync=nav.setState;
          let adopted=false;
          nav.setState=next=>{
            if(next!==game||adopted)throw Error('Native center Game projection changed owner');
            adopt();adopted=true;return sync(next);
          };
          try{return commitStructurePlacement(game,owner.command.id,plan,nav)===true&&adopted;}
          finally{nav.setState=sync;}
        }}});
    },{label:'Native center',rejection:'La colocación del centro cambió durante su preparación'});
  }

  function barrierPresentation(owner,prepare){
    if(presentation==='none')return {getPublication:null,prepareResources:null};
    const resources=owner.resources,terrainManifest=getTerrainManifest?.(),minSequence=sequence;
    if(!resources||!terrainManifest)throw Error('Native barrier preparation lacks its resource owner');
    return {getPublication:()=>nativeIntentControl,prepareResources:({resources:proposal,signal})=>
      prepare(resources,proposal,{signal,minSequence,terrainManifest})};
  }

  function prepareNativeBarrierCommit(owner){
    // Capture the facts from paid world commands and any preceding worker stop
    // before staging. The next tick must not introduce either old fact batch.
    planner.flushWorldEvents();
    planner.flushTaskEvents();planner.flushNativeIntentControl();
    const first=nativeStructureQuote(quoteStructureCommand(owner.command,[]));
    if(!first)throw Error('Native construction requires an unchanged resident addition quote');
    let current=first,lastQuoteSequence=sequence,lastQuoteTime=game.elapsed;
    const validate=()=>{
      if(!nativeCommandOwnerCurrent(owner))return false;
      if(lastQuoteSequence!==sequence||lastQuoteTime!==game.elapsed){
        const next=nativeStructureQuote(quoteStructureCommand(owner.command,[]));
        if(!next||next.signature!==first.signature)return false;
        current=next;lastQuoteSequence=sequence;lastQuoteTime=game.elapsed;
      }
      return true;
    };
    const additions=first.additions.length?{additions:first.additions}:{},gateCount=first.gates.length;
    const input=gateCount?first.quoted.plan.entity?{gate:first.gates[0]}:{gates:first.gates,...additions}:additions;
    const preparedOwners=(quote,reference)=>{
      const gates=reference.gates??(reference.gate?[reference.gate]:[]);
      if(gates.length!==gateCount||gates.some((gate,index)=>Object.entries(first.gates[index]).some(([key,value])=>gate[key]!==value)))throw Error('Native gate preparation changed the placement quote');
      const pieces=quote.quoted.plan.pieces??[quote.quoted.plan.entity];
      return [...gates.map(gate=>({...pieces.find(piece=>piece.id===gate.entityId),gateOpen:gate.opening,...(gate.openingDirection===-1?{gateOpenDirection:-1}:{}),...(gate.openingDegrees!==undefined?{gateOpenDegrees:gate.openingDegrees}:{})})),...quote.solids];
    };
    return prepareNativeCommandCommit(owner,({retain,atCommitBoundary})=>
      planner.addNativeBarriersAfterGpuQuiescence({...input,signal:owner.controller.signal,validate,
        ...barrierPresentation(owner,async(resources,proposal,options)=>{
          const entities=preparedOwners(first,proposal.nativeBarrierAddition);
          const handle=await resources.prepareNativeBarrierAdditionResources(proposal,{...options,nativeBarrierWallEntities:structuredClone(entities)});
          return retain(handle,options.signal);
        }),
        atCommitBoundary,
        project:proof=>{
          // Check the native result before charging, but apply the mirror only
          // at Game's normal nav.setState seam, after quote validation.
          const quoted=current.quoted,plan=quoted.plan,entities=preparedOwners(current,proof.nativeBarrierAdditionBinding.reference);
          const adopt=session.prepareNativeWallAdditionAdoption(entities,proof),original=nav.setState;
          let adopted=false;
          nav.setState=next=>{
            if(next!==game||adopted)throw Error('Native wall Game projection changed owner');
            for(let index=0;index<gateCount;index++){
              const prepared=entities[index],gate=game.structures.find(piece=>piece.id===prepared.id);
              if(!gate?.gate)throw Error('Native gate projection lost its Game wall');
              gate.gateOpen=prepared.gateOpen;
              if(prepared.gateOpenDirection===-1)gate.gateOpenDirection=-1;
              if(prepared.gateOpenDegrees!==undefined)gate.gateOpenDegrees=prepared.gateOpenDegrees;
              nativeGateOwners.push(gate);
            }
            adopt();
            adopted=true;
            if(gateCount)nav.projectNativeGateLeaves=projectNativeGateLeaves;
            return original(next);
          };
          try{
            const placed=plan.entity?commitStructurePlacement(game,owner.command.id,plan,nav):
              buildWallChain(game,owner.command.id,owner.command.material,owner.command.points,nav,{...quoted.options,preparedPlan:plan});
            return placed===true&&adopted;
          }finally{nav.setState=original;}
        }}),{label:'Native wall',rejection:'La construcción cambió durante su preparación'});
  }

  async function prepareNativeBlessingCommand(owner){
    const command=owner.command,quote=quoteBlessing(command),workers=quote.rejection||quote.duplicate?[]:nativeBlessingWorkers(command.targetId);
    const worker=workers[0],task=game.tasks.find(item=>item.id===worker?.taskId);
    const taskMarkers=['pending-resources','native-task','pending-action-resources','native-action'];
    if(workers.length!==1||!taskMarkers.includes(worker.nativeRouteAdmission)||!['initial','water'].includes(task?.kind)||!planner.nativeTaskCancellationSupported()){
      owner.ready=true;return {version:1};
    }
    owner.receipt=await nativeProduction?.quiesce({cancelTask:{actorId:worker.id,taskId:task.id}})??null;
    const manifest=getTerrainManifest?.();
    const valid=()=>{
      if(!nativeCommandOwnerCurrent(owner)||worker.taskId!==task.id||!taskMarkers.includes(worker.nativeRouteAdmission)||task.workerId!==worker.id||
        !game.tasks.includes(task)||nativeBlessingWorkers(command.targetId).length!==1)return false;
      const current=quoteBlessing(command);
      return !current.rejection&&!current.duplicate;
    };
    if(!valid()||!manifest){owner.ready=true;return {version:1};}
    if(worker.nativeRouteAdmission==='pending-resources'){
      const request=planner.pendingTaskRoute(worker.id);
      owner.ready=true;
      if(request)owner.consume=()=>{
        owner.consume=null;owner.consumed=true;
        const accepted=valid()&&planner.cancelNativePendingTaskForBlessing(game,worker,request,()=>bless(game,command.id,command.targetId));
        return {status:accepted?'committed':'stale'};
      };
      return {version:1};
    }
    if(!planner.nativeTaskCancellationSource(worker.id)&&worker.nativeRouteAdmission==='native-task'){
      const minSequence=sequence;
      const stopped=await planner.stopNativeTaskRouteAfterGpuQuiescence({actorId:worker.id,getPublication:()=>nativeIntentControl,
        signal:owner.controller.signal,prepareResources:({resources,signal})=>owner.resources.prepareNativeGateResources(resources,{signal,minSequence,terrainManifest:manifest})});
      if(stopped.status==='committed-control-failed'){
        nativeStructureFailure=Error(`Native Awakening stop ${stopped.status}: ${stopped.error}`);onNativeIntentControlError?.(nativeStructureFailure);throw nativeStructureFailure;
      }
      if(stopped.status==='committed')planner.projectNativeTaskExecution(game,worker);
      // A moving source may reach its true endpoint while Stop25 prepares.
      // Use that actual arrival only when WASM can still attest its owner.
      if(!valid()||!planner.nativeTaskCancellationSource(worker.id)){owner.ready=true;return {version:1};}
    }
    const minSequence=sequence;
    return prepareNativeCommandCommit(owner,({retain,atCommitBoundary})=>planner.startNativeInitialIdleBodyAfterGpuQuiescence({actorId:worker.id,
      getPublication:()=>nativeIntentControl,signal:owner.controller.signal,atCommitBoundary,
      cancelTask:{valid,project:()=>bless(game,command.id,command.targetId)},
      prepareResources:async({resources,signal,deferredStart})=>retain(await owner.resources.prepareNativeInitialIdleBodyResources(resources,{signal,minSequence,terrainManifest:manifest,deferredStart}),signal)
    }),{label:'Native Awakening',rejection:'El cultivo cambió durante la preparación del Despertar'});
  }

  function nativeRuinedWallWakeKey(actorId){
    const worker=game.workers.find(w=>w.id===actorId),task=game.tasks.find(t=>t.id===worker?.taskId),target=game.structures.find(t=>t.id===task?.targetId);
    // Source-scoped rejection uses existing owners' revisions. Clock
    // advance alone is not new evidence for the same completed action.
    return JSON.stringify([nav.version,planner.nativeCausalClock()?.intentSequence,game.ledger.balance,target,
      game.workers.map(w=>[w.id,w.x,w.z,w.status,w.nativeRouteAdmission,w.taskId,w.centerId,w.villageId,w.incapacitated,w.recovery,w.raidReturn]),
      game.villages.map(v=>[v.id,v.entry?.x??v.x,v.entry?.z??v.z])]);
  }
  async function restoreNativeRuinedWall({actorId,getPublication,prepareResources,signal}){
    const worker=game.workers.find(w=>w.id===actorId),source=worker&&planner.nativeTaskActionExecution(actorId);
    const first=source?.completed&&prepareNativeRuinedWallRepair(game,worker,source.binding,nav);
    if(!first)return {status:'unsupported'};
    const snapshot=JSON.stringify(first.target),repaired={...first.target,hp:first.target.maxHp,status:'intact',collapseRemaining:0};delete repaired.wallPresentation;
    const shapes=spatialStructureBarriers(repaired);
    if(shapes.length!==1||(shapes[0].passMask??0)!==0)return {status:'unsupported'};
    const additions=shapes.map(p=>({entityId:repaired.id,x:Math.fround(p.x),z:Math.fround(p.z),halfX:Math.fround(p.halfX),halfZ:Math.fround(p.halfZ),yaw:Math.fround(p.yaw),passMask:0}));
    const impact=()=>planner.inspectNativeStructureStops(2,additions.flatMap(p=>[p.x,p.z,p.halfX,p.halfZ,p.yaw,0]));
    const affected=impact();
    // Inventory every consumer before acquiring any stop. Repair uses the
    // same Stop24 owner as Build, never an unaccredited route revocation.
    if(affected.status!=='ready'||affected.actors.some(actor=>!planner.nativeFarmArrivalRouteBinding(actor)))return {status:'blocked'};
    planner.flushTaskEvents();planner.flushNativeIntentControl();
    let current=first;
    const validate=()=>{
      if(closed||signal.aborted||nativeStructurePreparation||!game.workers.includes(worker)||JSON.stringify(first.target)!==snapshot)return false;
      const action=planner.nativeTaskActionExecution(actorId);
      if(!action?.completed||action.executedThrough!==game.elapsed||JSON.stringify(action.binding)!==JSON.stringify(source.binding))return false;
      current=prepareNativeRuinedWallRepair(game,worker,action.binding,nav);
      // The stage/revalidation of this same native kind2 proposal checks all
      // current bodies and routes. A second stop inventory while it is pending
      // would be busy; it cannot stand in for that native transaction check.
      return !!current&&current.task===first.task&&current.target===first.target;
    };
    try{
      for(const actor of affected.actors){
        if(!validate())return {status:'stale'};
        await stopNativeStructureActors({controller:{signal},resources:nativeResourcePreparation},{status:'ready',actors:[actor]});
      }
    }catch(error){if(signal.aborted)return {status:'control-failed',error:String(error?.message??error)};throw error;}
    if(!validate())return {status:'stale'};
    // A stopped body remains held even if this later acquisition is cancelled.
    // The ordinary producer owns its fresh Farm continuation after settlement.
    planner.flushTaskEvents();planner.flushNativeIntentControl();
    const remaining=impact();if(remaining.status!=='ready'||remaining.actors.length)return {status:'blocked'};
    const repair={actorId:Number(actorId.split('-').at(-1)),actionSequence:source.binding.actionSequence,targetId:source.binding.reference.request.targetId,boundary:null};
    repairFlightProposal=repair;
    try{return await planner.addNativeBarriersAfterGpuQuiescence({additions,getPublication,signal,validate,
      onProposal:boundary=>{repair.boundary=boundary;},
      prepareResources:({resources,signal})=>prepareResources({resources,signal,nativeBarrierWallEntities:[repaired]}),
      project:proof=>{
        const adopt=session.prepareNativeWallAdditionAdoption([repaired],proof),original=nav.setState;let adopted=false;
        nav.setState=next=>{if(next!==game||adopted)throw Error('Native Repair adoption owner changed');adopt();adopted=true;return original(next);};
        try{
          if(!projectNativeRuinedWallRepair(game,worker,current,nav)||!adopted)return false;
          for(const [id,owner] of acquiredRuinedWallRepairs)
            if(!recoveredWallRepairDeclaration({...owner,at:game.elapsed}))acquiredRuinedWallRepairs.delete(id);
          acquiredRuinedWallRepairs.delete(current.target.id);
          acquiredRuinedWallRepairs.set(current.target.id,{version:1,barrier:proof.nativeBarrierAdditionBinding,reference:restoredWallRepairReference(current.target),
            actorId:worker.id,action:source.binding,taskId:current.task.id});
          return true;
        }finally{nav.setState=original;}
      }
    });}finally{if(repairFlightProposal===repair)repairFlightProposal=null;}
  }

  async function stopNativeStructureActors(owner,impact,removingGateId=null){
    if(impact.status!=='ready')throw Error('Native structure stop query '+impact.status);
    // Resolve the whole cohort before stopping the first actor. The native
    // impact query is the only owner that decides which routes cross the work.
    const sources=impact.actors.map(actor=>{
      const farm=planner.nativeFarmArrivalRouteBinding(actor);
      const task=!farm&&owner.command?planner.nativeTaskExecution(actor):null;
      return {actor,farm,task};
    });
    const unsupported=sources.filter(({farm,task})=>!farm&&task?.arrived!==false);
    if(unsupported.length){
      // Decline the removal before stopping any member of the closure when
      // the active delivery or stroll still holds this exact gate.
      if(removingGateId!==null&&unsupported.every(({actor})=>
        planner.nativeDeliveryExecution(actor)?.binding.gateIds.includes(removingGateId)||
        planner.nativeIdleStrollBinding(actor)?.gateIds.includes(removingGateId)))
        return false;
      throw Error('Native structure preflight requires an unsupported route stop');
    }
    function recordStoppedTask(actor,task){
      const witness=planner.nativeTaskCancellationSource(actor);
      const {assignmentSequence,routeHandle}=task.nativeRoute;
      const nextGeneration=routeHandle.generation===0xffffffff?1:routeHandle.generation+1;
      if(witness?.phase!==25||witness.bodyId!==task.bodyId||witness.taskId!==task.taskId||
         witness.targetId!==task.targetId||witness.nativeSession!==routeHandle.session||
         witness.sourceSequence!==assignmentSequence||witness.routeSlot!==routeHandle.slot||
         witness.routeGeneration!==nextGeneration||witness.sourceAt!==game.elapsed)return false;
      const worker=game.workers.find(item=>item.id==='worker-'+actor);
      if(!(worker&&planner.projectNativeTaskExecution(game,worker)?.held))return false;
      (owner.stoppedTasks??=[]).push(witness);
      return true;
    }
    for(const {actor,farm,task} of sources){
      if(farm&&planner.nativeFarmArrivalHeldExecution(actor))continue;
      const currentTask=task&&planner.nativeTaskExecution(actor);
      // Stopping a gate's moving motor can suspend another Task in the same
      // transaction. Its native witness replaces a second stop request.
      if(task&&!currentTask&&recordStoppedTask(actor,task))continue;
      if(farm?!sameNativeFarmArrivalRouteAttestation(farm,planner.nativeFarmArrivalRouteBinding(actor)):
        !currentTask||currentTask.arrived||!sameNativeRouteReference(task.nativeRoute,currentTask.nativeRoute))
        throw Error('Native structure route source changed');
      const stop=farm?planner.stopNativeFarmArrivalAfterGpuQuiescence:planner.stopNativeTaskRouteAfterGpuQuiescence;
      const gate=presentation==='draw'&&owner.removalGate?.target;
      if(gate){
        const beforeFirst=!owner.stoppedTasks?.length;
        const source=beforeFirst?activeGateStopRecovery(farm?23:14,farm??planner.nativeTaskStartBinding(actor),removingGateId):null;
        if(source||currentTask&&!beforeFirst&&owner.removalGate.wasOpen&&gate.gateOpen===1)
          owner.gateStopCut={world:planner.nativeWorldResourceBoundary(),gate,...(source?{source}:{route:currentTask.nativeRoute})};
      }
      const stopped=await stop({actorId:actor,signal:owner.controller.signal,
        ...(task&&removingGateId!==null?{removingGateId}:{}),
        ...(owner.gateStopCut?{sourceStillCurrent:()=>nativeCommandOwnerCurrent(owner)&&!owner.drawLoss}:{}),
        ...barrierPresentation(owner,(resources,proposal,options)=>resources.prepareNativeGateResources(proposal,options))});
      if(stopped.status!=='committed'){
        const error=Error('Native structure stop '+stopped.status+(stopped.error?': '+stopped.error:''));
        if(stopped.status==='committed-control-failed'){nativeStructureFailure=error;onNativeIntentControlError?.(error);}
        throw error;
      }
      if(task){
        if(!recordStoppedTask(actor,task))throw Error('Native structure lost its stopped Task');
      }else for(const worker of game.workers)if(planner.nativeFarmArrivalHeldExecution(worker.id))planner.projectNativeFarmArrivalExecution(game,worker);
      owner.gateStopCut=null;
    }
    if(removingGateId!==null)owner.stoppedFarmActors=sources.filter(({farm})=>farm).map(({actor})=>actor);
    return true;
  }
  const nativeWallRemovalOwner=target=>target?.kind==='wall'&&
    (target.gate&&!isFixedGate(target)?nativeGateOwners.includes(target):target.status!=='ruined');
  function quoteNativeWallRemoval(command){
    if(typeof command.id!=='string'||!command.id||typeof command.targetId!=='string'||!command.targetId)throw TypeError('Invalid wall removal command');
    if(game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id))return {duplicate:true};
    if(!permission(game,'wall'))return {rejection:'Esta acción no está disponible ahora'};
    const target=game.structures.find(s=>s.id===command.targetId&&s.kind==='wall');
    if(!target)return {rejection:'No existe esa defensa'};
    const solid=!target.gate,fixed=isFixedGate(target),moving=!solid&&!fixed;
    if(!nativeWallRemovalOwner(target)||moving&&(target.status!=='intact'||target.wallPresentation)||
       game.tasks.some(t=>t.targetId===target.id&&t.workerId))return {rejection:solid?
      'La retirada nativa necesita una defensa disponible sin reparación adquirida':
      'La retirada nativa necesita una puerta disponible sin reparación adquirida'};
    const removal=nativeWallRemoval(target);
    const {gateOpen,...identity}=target;
    return {target,moving,removal,signature:JSON.stringify({identity,nativeIds:removal.nativeIds??null})};
  }
  function nativeWallRemoval(target){
    if(target.gate&&!isFixedGate(target))return {entityId:target.id};
    const nativeIds=session.wallBarrierIds(target.id);
    if(nativeIds.length!==(target.gate?3:1))throw Error('Native static wall removal requires its installed proxies');
    if(target.gate)return {entityId:target.id,nativeIds,proxies:fixedGateProxies(target)};
    const proxy=Object.fromEntries(Object.entries(spatialStructureBarriers(target)[0]).map(([key,value])=>[key,Math.fround(value)]));
    return {entityId:target.id,nativeIds,proxy};
  }
  async function prepareNativeWallRemovalCommand(owner){
    const target=game.structures.find(s=>s.id===owner.command.targetId&&s.kind==='wall');
    if(!nativeBodies||!nativeWallRemovalOwner(target)){owner.ready=true;return {version:1};}
    if(presentation==='draw')owner.receipt=await nativeProduction?.quiesce()??null;
    const first=quoteNativeWallRemoval(owner.command);
    if(first.rejection||first.duplicate){owner.rejection=first.rejection;owner.ready=true;return {version:1};}
    if(first.moving){
      const gateId=Number(first.target.id.slice('structure-'.length));
      owner.removalGate={target:first.target,wasOpen:first.target.gateOpen===1};
      owner.gateStops=stopNativeStructureActors(owner,planner.inspectNativeGateRemovalStops(first.target.id),gateId);
      if(!await owner.gateStops){
        owner.rejection='Un trabajador todavía tiene reservado el paso por esa puerta';
        owner.ready=true;
        return {version:1};
      }
    }
    planner.flushTaskEvents();planner.flushNativeIntentControl();
    const validate=()=>{if(!nativeCommandOwnerCurrent(owner))return false;const next=quoteNativeWallRemoval(owner.command);return next.target===first.target&&next.signature===first.signature;};
    if(!validate())throw Error('Native wall removal changed during preparation');
    if(presentation==='draw')owner.gateRemovalCut={world:planner.nativeWorldResourceBoundary()};
    return prepareNativeCommandCommit(owner,({retain,atCommitBoundary})=>planner.addNativeBarriersAfterGpuQuiescence({
      removal:first.removal,signal:owner.controller.signal,validate,atCommitBoundary,
      ...barrierPresentation(owner,async(resources,proposal,options)=>retain(await resources.prepareNativeBarrierAdditionResources(
        proposal,{...options,nativeBarrierWallEntities:[structuredClone(first.target)]}),options.signal)),
      project:proof=>{
        const adopt=session.prepareNativeWallRemovalAdoption(first.target,proof),original=nav.setState;let adopted=false;
        nav.setState=next=>{
          if(next!==game||adopted)throw Error('Native removal Game owner changed');
          adopt();adopted=true;
          if(first.moving){
            const index=nativeGateOwners.indexOf(first.target);
            if(index<0)throw Error('Native gate owner disappeared');
            nativeGateOwners.splice(index,1);
          }
          return original(next);
        };
        try{return removeWall(game,owner.command.id,owner.command.targetId,nav)===true&&adopted;}finally{nav.setState=original;}
      }
    }),{label:first.target.gate?'Native gate removal':'Native wall removal',rejection:'La retirada cambió durante su preparación'});
  }
  // A local shield is a topology mutation. The native preflight decides
  // which leased corridors it can retain, independent of the roster.
  // A falling animal still excludes its occupied ground. Game checks the
  // discs and the native world preflight checks retained route clearance.
  function guardianShieldWorldCurrent(){
   if(presentation!=='none'||!nativeWorkerLifecycle||!game.raid||!nativeBodies||
      restoringPhysics||physicsInitializing||!physics?.actorIds.length)return false;
   return physics.actorIds.every(id=>{
    const a=game.raid.animals.find(a=>a.id===id);
    if(!a)return false;
    if(nativeGuardianImpactCurrent(game,a)||settledGuardianBody(a))return true;
    // A recovered wave member can keep its rig after returning to a native
    // wait. Other members of the same wave may still be falling.
    const wait=planner.nativeAnimalWaveWait(game,a),body=nativeBodies.id(id);
    return !!wait&&body!==undefined&&wait.bodyId===body&&!guardianImpacts.has(a)&&
      !guardianExits.has(a)&&!physics.hasActorActivity(a);
   });
  }
  const canPrepareShieldWorld=()=>!!nativeBodies&&(civilShieldPhysicsAvailable()||guardianShieldWorldCurrent())&&
    (presentation==='none'||!game.raid&&game.workers.length===1&&
     ['native-farm-arrival','native-idle'].includes(game.workers[0].nativeRouteAdmission));
  const canPrepareRaidShield=()=>ordinaryShieldRaid()&&
    (civilShieldPhysicsAvailable()||shieldSettledGuardianPhysics(game.raid.animals[0]))&&
    !game.spells.some(spell=>spell.kind==='shield')&&!!captureShieldExpiryCropRoute();
  const canPrepareOrdinaryShield=()=>canPrepareShieldWorld()||canPrepareRaidShield();
  async function prepareNativeShieldCommand(owner,ordinaryRunning){
    const {command}=owner,{id,x,z,selection=null}=command;
    if(typeof id!=='string'||!id||!Number.isFinite(x)||!Number.isFinite(z))throw TypeError('Invalid shield command');
    if(presentation==='draw')owner.receipt=await nativeProduction?.quiesce()??null;
    if(!nativeCommandOwnerCurrent(owner))throw Error('Native shield owner retired');
    const duplicate=()=>game.commandIds.includes(id)||Object.hasOwn(game.ledger.entries,id);
    const rejection=spellRejection(command,'shield');
    const cohortChanged=ordinaryRunning&&!canPrepareOrdinaryShield();
    if(duplicate()||rejection||!nativeBodies||cohortChanged){
      owner.rejection=rejection??(cohortChanged?'El Escudo cambió durante su preparación':null);
      owner.ready=true;return {version:1};
    }
    const nextId=game.nextId,spell={id:'spell-'+nextId,kind:'shield',x,z,radius:spellRadius('shield'),
      remaining:BALANCE.spells.find(item=>item.id==='shield').duration_seconds};
    const minSequence=sequence,validate=()=>nativeCommandOwnerCurrent(owner)&&!duplicate()&&game.nextId===nextId&&
      !game.spells.some(item=>item.id===spell.id)&&!spellRejection(command,'shield');
    const cropCurrent=civilShieldPhysicsAvailable()||shieldSettledGuardianPhysics(game.raid?.animals[0])?
      captureShieldExpiryCropRoute():null;
    const animal=game.raid?.animals[0],target=animal?game.plants.find(item=>item.id===animal.targetId):null;
    const covered=target&&Math.hypot(x-target.x,z-target.z)<=spell.radius;
    const protectedApproach=covered&&session.core.wasm.spatial_shield_protected_crop_stage_resources&&
      !game.spells.some(item=>item.kind==='shield')&&!animal.approachShieldId;
    const crop=cropCurrent?.()&&target&&(!covered||protectedApproach)&&!animal.approachShieldId?
      planner.nativeAnimalRouteBinding(animal.id):null;
    const running=ordinaryRunning||qualifyRunningShield&&(!!crop||canPrepareShieldWorld());
    const runningSource=()=>crop?cropCurrent():canPrepareShieldWorld();
    const stage=(atCommitBoundary,prepareResources)=>planner.mutateNativeWorldAfterGpuQuiescence({
      mutation:{type:'addPolygon',points:spatialShieldFootprint(spell),passMask:1},getPublication:presentation==='none'?null:()=>nativeIntentControl,signal:owner.controller.signal,
      prepareResources,
      shield:{source:{spell,polygonId:null},crop,protectedApproach,nav,validate:()=>validate()&&(!running||runningSource())&&(!crop||cropCurrent()),atCommitBoundary,project:proof=>{
        const adopt=session.prepareNativeShieldAdditionAdoption(spell,proof),sync=nav.setState;let adopted=false;
        nav.setState=next=>{
          const actual=next.spells.at(-1);
          if(next!==game||adopted||actual?.kind!=='shield'||
             !sameNativeShieldWorld({spell:actual,polygonId:proof.nativeShield.polygonId},proof.nativeShield))
            throw Error('Native shield Game owner changed');
          adopt();adopted=true;return sync(next);
        };
        try{return cast(game,id,'shield',x,z,nav,selection)===true&&adopted;}finally{nav.setState=sync;}
      }}
    });
    return prepareNativeCommandCommit(owner,async({retain,atCommitBoundary})=>{
      if(presentation==='none')return stage(null,null);
      if(!running)return stage(atCommitBoundary,async({resources,signal})=>retain(await owner.resources.prepareNativeGateResources(resources,{signal,minSequence}),signal));
      // Only the hidden dome is retained while time advances. The FIFO head
      // stages a new native preflight and records the whole scene at that time.
      const geometry=await owner.resources.prepareNativeShieldGeometry({spell,polygonId:null},{signal:owner.controller.signal,minSequence});
      try{
        await retain(geometry,owner.controller.signal);
        if(!validate()||!runningSource())return {status:'stale'};
        return await stage(atCommitBoundary,({resources,signal})=>geometry.capture(resources,{signal,minSequence:sequence}));
      }catch(error){
        if(owner.controller.signal.aborted&&error?.name==='AbortError')return {status:'cancelled'};
        throw error;
      }finally{geometry.abort();}
    },{label:'Native shield',rejection:'El Escudo cambió durante su preparación'});
  }
  function prepareNativeStructureCommand(command){
    if(presentation==='none')return Promise.reject(Error('Simulation-only structures commit inside the command'));
    return prepareStructure(command);
  }
  async function prepareStructure(command){
    const ordinaryShield=command?.kind==='castShield'&&nativeWorkerLifecycle&&!qualifyRunningShield;
    if(!closed&&ordinaryShield&&!canPrepareOrdinaryShield())return {version:1,shieldPreparationSkipped:true};
    if(centerRuinSubmission)await centerRuinSubmission.presentation;
    if(closed||shieldAdvance||centerRuinAdvance||carryRaidAdvance||carryRaidLoss||nativeStructurePreparation||nativeStructureFailure||nativeResidencyAdvance||cropWaveSubmissionLoss?.retired)throw Error('Native structure preparation unavailable');
    const captured=structuredClone(command),owner={command:captured,identity:structureIdentity(captured),receipt:null,ready:false,controller:new AbortController(),control:nativeIntentControl,resources:nativeResourcePreparation};nativeStructurePreparation=owner;
    try{
      if(captured.kind==='bless')return await prepareNativeBlessingCommand(owner);
      if(captured.kind==='removeWall')return await prepareNativeWallRemovalCommand(owner);
      if(captured.kind==='castShield')return await prepareNativeShieldCommand(owner,ordinaryShield);
      // Dispatch is held; authority commands and native execution keep running.
      if(presentation==='draw')owner.receipt=await nativeProduction?.quiesce()??null;
      if(closed||nativeStructurePreparation!==owner)throw Error('Native structure preparation retired');
      if(nativeBodies&&captured.kind==='placeStructure'&&(captured.structure?.kind??'center')==='center')return prepareNativeCenterCommand(owner);
      const quoted=quoteStructureCommand(captured,[]),{plan,missingNativeChunks}=quoted;
      if(missingNativeChunks)throw Error('Native structure requires prepared regions: '+missingNativeChunks.map(p=>`${p.cx},${p.cz}`).join(';'));
      const nativeQuote=nativeBodies?nativeStructureQuote(quoted):null;
      if(nativeBodies&&(!plan||quoted.rejection||!nativeQuote)){
        owner.rejection=quoted.rejection??'La construcción nativa necesita un muro sólido o una puerta compatible en regiones residentes';
        owner.ready=true;return {version:1};
      }
      // A new gate changes the certified corridor even when its passage proxy
      // permits workers. Query the native mechanism; reuse the existing Stop24
      // handoff and kind2 acquisition, retaining the same body throughout.
      let impact,blockedGate=false;
      if(nativeQuote?.gates.length){
        const inspections=nativeQuote.gates.map(planner.inspectNativeGateAdditionStops);
        const gateFailure=inspections.find(result=>result.status!=='ready');
        blockedGate=gateFailure?.status==='blocked';
        if(nativeQuote.solids.length)inspections.push(inspectStructureStops({pieces:nativeQuote.solids}));
        impact=gateFailure??inspections.find(result=>result.status!=='ready')??{status:'ready',actors:[...new Set(inspections.flatMap(result=>result.actors))]};
      }else impact=inspectStructureStops(plan,nativeQuote);
      if(impact.status==='unsupported-support'||blockedGate){
        owner.rejection=blockedGate?'El portón no tiene espacio para abrirse y cerrarse con seguridad':
          'El terreno no ofrece apoyo nativo para este portón móvil';
        owner.ready=true;return {version:1};
      }
      if(impact.status!=='ready')throw Error('Native structure preflight '+impact.status);
      if(presentation==='draw'&&!impact.actors.length&&nativeQuote?.additions.some(owner=>owner.proxies))
        owner.fixedGateCut={world:planner.nativeWorldResourceBoundary()};
      await stopNativeStructureActors(owner,impact);
      if(closed||nativeStructurePreparation!==owner)throw Error('Native structure preparation retired');
      if(nativeBodies)return await prepareNativeBarrierCommit(owner);
      owner.ready=true;return {version:1};
    }catch(error){
      const retiring=owner.drawLoss||(owner.gateRemovalCut||owner.gateStopCut||owner.fixedGateCut)&&
        (owner.resources.retirementObserved()||owner.control.connections().current?.drained);
      if(nativeStructurePreparation===owner&&!retiring)await releaseNativeStructureCommand(owner);
      throw error;
    }
  }
  // Called by the existing authority Worker only after this command reaches
  // the runtime/client FIFO head. No purchase or sequence is consumed here.
  async function beginNativeStructureCommand(command){
    if(!command||!['buildWallChain','placeStructure','bless','removeWall','castShield'].includes(command.kind)||command.sequence!==sequence+1)throw Error('Native structure command is not the FIFO head');
    const owner=nativeStructurePreparation;
    if(owner?.commandSequence!==undefined)throw Error('Native structure command already entered');
    if(!owner?.ready||owner.identity!==structureIdentity(command)||!owner.enterCommit)return;
    owner.commandSequence=command.sequence;
    owner.enterCommit();
    await owner.commitReady;
    if(closed||nativeStructurePreparation!==owner)throw Error('Native structure command retired before execution');
    if(owner.failure)throw owner.failure;
  }
  function replanStructureTasks(owner){
    const sources=owner.stoppedTasks;
    if(!sources?.length)return false;
    owner.stoppedTasks=[];
    let changed=false;
    for(const source of sources)if(planner.replanStoppedNativeTask(game,source))changed=true;
    if(changed){
      planner.flushTaskEvents();planner.flushNativeIntentControl();
      const clock=planner.nativeCausalClock();
      if(!['committed','unchanged'].includes(planner.commitNativeCausalClock({rate:clock.rate,paused:clock.paused}).status))
        throw Error('Native stopped Task replan lost its causal boundary');
    }
    return changed;
  }
  function releaseNativeStructureCommand(owner){
    return owner.release??=(async()=>{
      if(!owner.consumed)owner.controller.abort();
      let complete;
      try{
        if(owner.drawLoss&&owner.gateStopCut)await owner.gateStops.catch(()=>{});
        complete=await owner.completion;
        if(owner.fifoRetirement)await owner.fifoRetirement.published;
      }finally{owner.controller.abort();if(nativeStructurePreparation===owner)nativeStructurePreparation=null;}
      if(!closed&&!nativeStructureFailure&&nativeProduction&&owner.receipt!==null&&!owner.drawLoss){
        if((complete?.status==='committed'||!owner.consumed)&&replanStructureTasks(owner))stoppedTaskProjectionUnpublished=true;
        nativeProduction.resume(owner.receipt);
      }
      return {version:1};
    })();
  }
  function finishNativeStructureCommand(command){
    const owner=nativeStructurePreparation;
    if(retiredStructureCommand?.identity===structureIdentity(command)){
      const retired=retiredStructureCommand;
      retiredStructureCommand=null;
      return retired.release;
    }
    if(!owner?.ready||owner.identity!==structureIdentity(command))throw Error('Native structure release identity mismatch');
    return releaseNativeStructureCommand(owner);
  }

  function stoppedGateTaskSource(cancellation){
    if(game.raid||!civilShieldPhysicsAvailable()||session.core.wasm.spatial_body_count()!==game.workers.length)return null;
    const source=planner.stoppedTaskRemovalRecovery(cancellation.actorId);
    return source&&sameNativeTaskCancellationSource(source.cancellation,cancellation)&&stoppedTaskRemovalPublicationMatches(game,source)?source:null;
  }
  function committedStoppedGateTaskSource(actorId){
    const cut=committedGateStops;
    const source=cut?.sources.find(({reference})=>actorId===reference.actorId||actorId==='worker-'+reference.actorId);
    if(!source)return null;
    const targetId=cut.removal.reference.removal.entityId;
    if(!game.commandIds.includes(cut.commandId)||!game.ledger.entries[cut.commandId]||
       nativeGateOwners.some(row=>row.id===targetId))return null;
    const request=planner.stoppedTaskAfterGateRemoval(source,cut.removal);
    if(!request)return null;
    const binding=copyTask25RemovalSource({...source,removal:cut.removal,request});
    return stoppedTaskRemovalPublicationMatches(game,binding)?{source,removal:cut.removal,commandId:cut.commandId,request,binding}:null;
  }
  function stoppedGateTaskLossSource(loss,source){
    return loss.committed?committedStoppedGateTaskSource(source.reference.actorId)?.binding:
      stoppedGateTaskSource(source.cancellation);
  }
  function stoppedGateFarmBinding(actorId){
    const binding=recoveryExecution({kind:24,actorId})?.binding;
    return binding?.held?binding:null;
  }
  function stoppedGateFarmsCurrent(farms=[]){
    return farms.every(({actorId,binding})=>nativeWorkerRouteRecoveryProfile(24).sameAttestation(stoppedGateFarmBinding(actorId),binding));
  }
  function committedGateFarmsCurrent(cut){
    const {entityId}=cut.removal.reference.removal;
    return cut.farms.length>0&&game.commandIds.includes(cut.commandId)&&Object.hasOwn(game.ledger.entries,cut.commandId)&&
      !nativeGateOwners.some(row=>row.id===entityId)&&stoppedGateFarmsCurrent(cut.farms);
  }
  function stoppedGateRecoveryIncludes(loss,route){
    if(loss.active)return activeGateStopRecoveryCurrent(loss.active,route);
    const members=game.workers.length===1?[route]:route.version===2&&route.members;
    return Array.isArray(members)&&loss.sources.every(({reference})=>members.some(({kind,actorId})=>kind===25&&actorId===reference.actorId))&&
      (loss.farms??[]).every(farm=>members.some(({kind,actorId})=>kind===24&&actorId===farm.actorId));
  }
  async function retireCommittedStoppedGateRemoval(cut,holdId,owner){
    const resources=nativeResourcePreparation,control=nativeIntentControl;
    if(!Number.isSafeInteger(holdId)||holdId<1||stoppedGateTaskLoss||
       owner&&(!owner.consumed||owner.drawLoss||owner.command.id!==cut.commandId))
      throw Error('Native committed gate retirement has no matching hold');
    const {tasks,farms,removal}=cut;
    const sources=tasks.map(({binding,source})=>({...binding,taskTemplate:source.taskTemplate}));
    const loss={holdId,receipt:null,committed:true,sources,farms,removal,replacementProved:false};
    stoppedGateTaskLoss=loss;
    if(owner){owner.drawLoss=true;retiredStructureCommand=owner;}
    const at=game.elapsed;
    const [receipt,callbacks,draw]=await Promise.all([
      nativeProduction.quiesce({cancelTaskStartPreparation:true}),resources.settleForRecovery({waitForRetirement:true}),
      control.waitForTerminalDraw(),owner&&releaseNativeStructureCommand(owner)
    ]);
    const retired=control.connections().current;
    if(closed||nativeStructureFailure||resources!==nativeResourcePreparation||control!==nativeIntentControl||
       !nativeProduction.isQuiesced(receipt)||game.elapsed!==at||!callbacks.terminal||!callbacks.callbacksSettled||!draw||!retired?.drained||
       !sameNativeWorldBoundary(retired.worldBoundary,removal.reference.worldBoundary)||
       tasks.some(row=>JSON.stringify(committedStoppedGateTaskSource(row.request.actorId))!==JSON.stringify(row))||
       farms.length&&!committedGateFarmsCurrent(cut))
      throw Error('Terminal draw changed the committed gate removal and its stopped sources');
    loss.receipt=receipt;
    return receipt;
  }
  async function retireCommittedFixedGate(binding,receipt,holdId,owner=null,frozenTask=false){
    const control=owner?.control??nativeIntentControl,resources=owner?.resources??nativeResourcePreparation;
    const sheltered=!!shelteredWallRecovery(binding.reference);
    const readCut=()=>frozenTask?frozenTaskWallRecovery(planner.nativeRetainedFixedGate()):
      sheltered?shelteredWallRecovery(binding.reference):stationaryGateRuinRecovery()??gateRuinRouteRecovery()??retainedWallRefugeRecovery()??ordinaryWorkerRecovery();
    const cut=readCut(),boundary=binding.reference.worldBoundary;
    if(!Number.isSafeInteger(holdId)||holdId<1||fixedGateLoss||owner?.drawLoss||
       !nativeProduction.isQuiesced(receipt)||(sheltered?!cut:cut?.retainedFixedGate?.binding!==binding))
      throw Error('Native fixed gate retirement has no matching hold and routes');
    const loss={holdId,receipt,boundary,frozenTask,sheltered,replacementProved:false};
    fixedGateLoss=loss;
    // A paid mutation may finish its command release. Native production stays
    // suspended until the replacement proves the acquired world.
    if(owner){owner.drawLoss=true;if(!owner.release)retiredStructureCommand=owner;}
    const [callbacks,draw]=await Promise.all([
      resources.settleForRecovery({waitForRetirement:true}),control.waitForTerminalDraw(),owner&&releaseNativeStructureCommand(owner)]);
    const retired=control.connections().current;
    if(closed||nativeStructureFailure||resources!==nativeResourcePreparation||control!==nativeIntentControl||
       !nativeProduction.isQuiesced(receipt)||!callbacks.terminal||!callbacks.callbacksSettled||!draw||!retired?.drained||
       !sameNativeWorldBoundary(retired.worldBoundary,boundary)||JSON.stringify(readCut())!==JSON.stringify(cut))
      throw Error('Terminal draw changed the committed fixed gate or its retained routes');
    return receipt;
  }
  function activeGateStopRecovery(kind,binding,gateId){
    if(!binding)return null;
    const route=recoveryRoute(),members=route&&(route.members??[route]);
    const index=members?.findIndex(row=>row.kind===kind&&row.actorId===binding.reference.actorId);
    if(index===undefined||index<0)return null;
    const group=recoveryGroup(route),world=planner.nativeWorldResourceBoundary();
    if(!group||group.executions.length!==members.length||!route.members&&
       !sameNativeWorldBoundary(group.executions[0].binding.reference.worldBoundary,world)||
       group.executions.some((row,i)=>!recoverableExecution(members[i].kind,row,group)))return null;
    const execution=group.executions[index];
    if(execution.arrived||!nativeWorkerRouteRecoveryProfile(kind).sameAttestation(execution.binding,binding)||
       !binding.gateIds.includes(gateId))return null;
    return {route,index,bindings:group.executions.map(({binding})=>binding)};
  }
  function activeGateStopRecoveryCurrent(source,route=source.route){
    const {idleCyclePhases,...descriptor}=route;
    if(JSON.stringify(descriptor)!==JSON.stringify(source.route))return false;
    const group=recoveryGroup(route),members=route.members??[route];
    return group?.executions.length===source.bindings.length&&!group.executions[source.index].arrived&&group.executions.every((row,i)=>{
      const {kind}=members[i];
      return nativeWorkerRouteRecoveryProfile(kind).sameAttestation(row.binding,source.bindings[i])&&recoverableExecution(kind,row,group);
    });
  }
  function retirePreparedGateMutation(owner,lossHoldId){
    const {receipt,control,resources,gateStopCut,fixedGateCut}=owner,cut=owner.gateRemovalCut??gateStopCut??fixedGateCut;
    const time=game.elapsed;
    const pendingStopCurrent=()=>{
      if(!gateStopCut)return true;
      const {gate,route,source}=gateStopCut;
      if(!nativeGateOwners.includes(gate))return false;
      if(source)return activeGateStopRecoveryCurrent(source);
      const execution=planner.nativeTaskExecution(route.actorId);
      return gate.gateOpen===1&&execution?.arrived===false&&sameNativeRouteReference(execution.nativeRoute,route);
    };
    const current=()=>!closed&&!nativeStructureFailure&&control===nativeIntentControl&&resources===nativeResourcePreparation&&
      nativeProduction.isQuiesced(receipt)&&game.elapsed===time&&sameNativeWorldBoundary(planner.nativeWorldResourceBoundary(),cut.world)&&pendingStopCurrent();
    if(!current()||owner.drawLoss||owner.release||owner.consumed||stoppedGateTaskLoss)
      return Promise.reject(Error('Native gate mutation is outside its recoverable preparation cut'));
    const sources=(owner.stoppedTasks??[]).map(stoppedGateTaskSource);
    const active=gateStopCut?.source;
    const farms=(owner.stoppedFarmActors??[]).map(actorId=>({actorId,binding:stoppedGateFarmBinding(actorId)}));
    const retained=sources.length||active||farms.length;
    if(retained&&(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||sources.some(source=>!source)||farms.some(({binding})=>!binding)))
      return Promise.reject(Error('Native gate mutation lacks its retained worker sources'));
    // Cancel only the unconsumed proposal. Recovery takes the producer hold
    // before cancelling callbacks, so the ordinary command cannot resume it.
    owner.drawLoss=true;
    if(owner.commandSequence!==undefined){
      // The command already owns this sequence. Keep its slot until the
      // ordered rejection is published, so recovery captures that same floor.
      let confirm;
      const published=new Promise(resolve=>{confirm=resolve;});
      owner.fifoRetirement={sequence:owner.commandSequence,published,confirm};
      owner.rejection=fixedGateCut?'La construcción del vano se canceló al recuperar la vista':'La retirada de la puerta se canceló al recuperar la vista';
    }
    if(owner.ready)retiredStructureCommand=owner;
    return Promise.all([releaseNativeStructureCommand(owner),resources.settleForRecovery({waitForRetirement:true})])
      .then(async([,callbacks])=>{
        const draw=await control.waitForTerminalDraw();
        const retired=control.connections().current;
        if(!current()||!callbacks.terminal||!callbacks.callbacksSettled||!draw||!retired?.drained||
           !sameNativeWorldBoundary(retired.worldBoundary,cut.world))throw Error('Terminal draw changed the unconsumed gate mutation cut');
        if(retained){
          if(!stoppedGateFarmsCurrent(farms)||sources.some(source=>!sameTask25RecoverySource(stoppedGateTaskSource(source.cancellation),source)))
            throw Error('Terminal draw changed its retained worker sources');
          stoppedGateTaskLoss={owner,holdId:lossHoldId,receipt,sources,active,farms,replacementProved:false};
        }
        return receipt;
      });
  }

  // Initial chunks are published separately at sequence zero. Later callback
  // deliveries, including those during asynchronous preparation or failed
  // commands, belong to the next successful authority publication.
  reportedTerrainGeneration=terrainGeneration;let hasPublishedSnapshot=false;
  function takeTerrainChanged(){const changed=terrainGeneration!==reportedTerrainGeneration;reportedTerrainGeneration=terrainGeneration;return changed;}
  function setGuardianMetadata(metadata){if(closed||!metadata||!Array.isArray(metadata.assets)||!metadata.cropHeights)throw TypeError('Invalid guardian metadata');guardianMetadata=metadata;guardianMetadataFailure=null;}
  function setGuardianMetadataFailure(error){if(closed||typeof error!=='string'||!error)throw TypeError('Invalid guardian metadata failure');guardianMetadata=null;guardianMetadataFailure=error;}
  function requireGuardianMetadata(){if(!guardianMetadata)throw Error(guardianMetadataFailure?`Guardian metadata unavailable: ${guardianMetadataFailure}`:'Guardian metadata unavailable');}
  function setGuardianTerrainEpoch(epoch,manifest=null){if(closed||epoch!==null&&(typeof epoch!=='string'||!epoch)||manifest!==null&&(manifest?.epoch!==epoch||!Array.isArray(manifest.chunks)))throw TypeError('Invalid guardian terrain epoch');guardianTerrainEpoch=epoch;guardianTerrainManifest=manifest===null?null:structuredClone(manifest);}
  function recoveryGateCurrent(kind,execution,presentation=null){
    const {reference}=execution.binding,gateIds=nativeRecoveryGates(execution.binding);
    if(gateIds.length>nativeWorkerRouteRecoveryProfile(kind).maxGates||
       presentation&&presentation.gates.length!==gateIds.length)return false;
    const at=execution.executedThrough,boundary=reference.worldBoundary;
    return gateIds.every(gateId=>{
      const gate=nativeGateOwners.find(owner=>owner.id==='structure-'+gateId);
      if(!gate||gate.status!=='intact'||gate.hp!==gate.maxHp||gate.wallPresentation)return false;
      const pose=planner.nativeGateMechanismPose(gate.id);
      if(!pose||pose.gateId!==gateId||pose.nativeSession!==boundary.nativeSession||pose.authorityEpoch!==boundary.authorityEpoch||
         pose.sampledAt!==at||at!==game.elapsed||pose.opening!==gate.gateOpen)return false;
      if(!presentation)return true;
      const motor=presentation.gates.find(row=>row.gateId===gateId),rows=motor?.rows;
      if(!motor||motor.mechanism!==pose.mechanism||motor.modelId!==pose.modelId||
         !motor.rootMatrix.every((value,index)=>value===pose.rootMatrix[index]))return false;
      // Check each admitted motor through its own final plateau.
      const last=rows.length-2;
      if(last===0||rows[last+1]!==rows[last-1])return false;
      let i=0;while(i<last&&rows[i+2]<=at)i+=2;
      const opening=i===last?rows[i+1]:rows[i+1]+(rows[i+3]-rows[i+1])*(at-rows[i])/(rows[i+2]-rows[i]);
      return Math.abs(opening-pose.opening)<=1e-9;
    });
  }
  function recoveryMember(kind,execution,cut=null){
    const profile=nativeWorkerRouteRecoveryProfile(kind);
    const binding=execution.binding,ref=binding.reference,boundary=ref.worldBoundary;
    const handle=kind===26?planner.nativeAnimalRouteBinding('animal-'+ref.actorId)?.routeHandle:ref.expectedRouteHandle;
    const presentation=handle&&planner.captureNativeRoutePresentation(handle,kind===18?binding:null);
    if(presentation?.gates.length&&!recoveryGateCurrent(kind,execution,presentation))throw Error('Recovered gate motor has changed');
    if(kind===23&&execution.arrived&&(!presentation||!matchesNativeWorkerEndpointPose(execution,presentation)))
      throw Error('Recovered Farm endpoint differs from its admitted route');
    const resources=profile.copyResources({version:1,kind,phase:'committed',worldBoundary:boundary,
      [profile.bindingField]:binding,...(kind===12?{strollTemplate:execution.strollTemplate}:kind===24?{farmTemplate:execution.farmTemplate}:
        kind===25?(execution.carryTemplate?{carryTemplate:execution.carryTemplate}:{taskTemplate:execution.taskTemplate}):
          [15,17,20,21,27].includes(kind)?{}:{nativeRoute:presentation?.nativeRoute,presentation})},cut);
    return {execution,resources};
  }
  function completedActionConsequenceKind(request){
    if(request.actionKind==='harvest'||request.actionKind==='crate')return 'task-consequence';
    if(request.actionKind==='repair'&&isRuinedSolidRepairTarget(game.structures.find(target=>target.id==='structure-'+request.targetId)))
      return 'ruined-wall-repair';
    return 'stationary-task';
  }
  function recoveryExecution({kind,actorId}){
    if(kind===25){
      if(stoppedGateTaskLoss){
        if(!stoppedGateTaskLoss.receipt)return null;
        const source=stoppedGateTaskLoss.sources.find(({reference})=>actorId===reference.actorId||actorId==='worker-'+reference.actorId);
        if(!source)return null;
        const binding=stoppedGateTaskLossSource(stoppedGateTaskLoss,source);
        const actor=source.reference.actorId;
        if(!sameTask25RecoverySource(binding,source))return null;
        return {kind:'native-stopped-home-execution',version:1,binding,actorId:actor,bodyId:binding.reference.bodyId,
          executedThrough:game.elapsed,taskTemplate:source.taskTemplate};
      }
      const acquired=carryRaidLoss?.acquired&&carrySpawnRecoveryCurrent(carryRaidLoss);
      const source=acquired?planner.stoppedTaskHomeRecovery(actorId):
        exactStoppedHomeRecovery(typeof actorId==='number'?'worker-'+actorId:actorId);
      if(!source)return null;
      const binding=copyTask25HomeSource(source);
      return {kind:'native-stopped-home-execution',version:1,binding,actorId:binding.reference.actorId,
        bodyId:binding.reference.bodyId,executedThrough:game.elapsed,
        ...(acquired?{carryTemplate:source.carryTemplate}:{taskTemplate:source.taskTemplate})};
    }
    if(kind===12||kind===24){
      const id=typeof actorId==='number'?'worker-'+actorId:actorId;
      const held=kind===24?planner.stoppedFarmArrivalRecovery(id):null;
      const found=held??exactStoppedTaskRecovery(id,{withPeers:kind===12});
      if(!found||!!found.stroll!==(kind===12))return null;
      const binding=(kind===12?copyStop12Source:copyStop24Source)(found);
      return {kind:'native-stopped-task-execution',version:1,binding,actorId:binding.reference.actorId,
        bodyId:binding.reference.bodyId,executedThrough:game.elapsed,pose:binding.held?.pose??found.pose,
        ...(kind===12?{strollTemplate:found.strollTemplate}:{farmTemplate:found.farmTemplate})};
    }
    if(kind===17){
      if(!nativeWorkerLifecycle||game.raid||!civilShieldPhysicsAvailable()||
         session.core.wasm.spatial_body_count()!==game.workers.length)return null;
      const execution=planner.nativeSettledWorkerExecution(actorId);
      if(!execution||!nativeWorldBoundaryCovers(planner.nativeWorldResourceBoundary(),execution.binding.reference.worldBoundary))return null;
      const worker=game.workers.find(worker=>worker.id==='worker-'+execution.actorId);
      const crate=game.crates.find(crate=>crate.id==='crate-'+execution.crateId),center=game.structures.find(center=>center.id===worker?.centerId);
      return nativeTaskSettlementProjectionMatches(execution,worker,crate,center,game.elapsed)?execution:null;
    }
    if(kind===16){
      const execution=planner.nativeDeliveryExecution(actorId);
      if(!execution)return null;
      const worker=game.workers.find(worker=>worker.id==='worker-'+execution.actorId);
      const crate=game.crates.find(crate=>crate.id===worker?.crateId),center=game.structures.find(center=>center.id===worker?.centerId);
      return nativeDeliveryProjectionMatches(execution,worker,crate,center,game.elapsed)?execution:null;
    }
    if(kind===15){
      const execution=planner.nativeTaskActionExecution(actorId),q=execution?.binding.reference.request;
      if(!q)return null;
      const id=nativeTaskActionActor(q),worker=game.workers.find(worker=>worker.id==='worker-'+id);
      const task=game.tasks.find(task=>task.id===worker?.taskId);
      if(!nativeTaskActionProjectionMatches(execution,worker,task,game.elapsed))return null;
      if(execution.completed){
        const consequence=completedActionConsequenceKind(q);
        const consequenceCurrent=consequence==='task-consequence'?planner.hasNativeActionDeliverySource(id,execution.binding):
          consequence==='ruined-wall-repair'?prepareNativeRuinedWallRepair(game,worker,execution.binding,nav):
          prepareNativeStationaryTaskConsequence(game,worker,execution.binding,nav);
        if(!consequenceCurrent)return null;
      }
      return {...execution,actorId:id,bodyId:q.bodyId};
    }
    if(kind===14){
      const execution=planner.nativeTaskExecution(actorId),binding=planner.nativeTaskStartBinding(actorId),ref=binding?.reference;
      if(!execution||!ref||execution.bodyId!==ref.bodyId||execution.taskId!==ref.taskId||execution.targetId!==ref.targetId||
         execution.executedThrough!==game.elapsed||execution.executedThrough>=ref.endTime||
         !sameNativeRouteReference(execution.nativeRoute,{actorId:ref.actorId,assignmentSequence:binding.assignmentSequence,routeHandle:ref.expectedRouteHandle}))return null;
      return {...execution,actorId:ref.actorId,binding};
    }
    if(kind===20){
      const body=planner.nativeInitialIdleBodyState(actorId);
      if(!body||nativeBodies.id('worker-'+body.actorId)!==body.bodyId||body.executedThrough!==game.elapsed)return null;
      const worker=game.workers.find(row=>row.id==='worker-'+body.actorId);
      if(worker?.nativeRouteAdmission!=='native-idle'||worker.centerId!=='structure-'+body.centerId||
         worker.profile!==body.binding.reference.sourceRequest.workerProfile)return null;
      try{
        const {pose,idleState}=nativeInitialIdleRetainedState(game,worker,{canonical:true});
        if(!Object.keys(pose).every(key=>body[key]===pose[key])||JSON.stringify(idleState)!==JSON.stringify(body.idleState))return null;
      }catch{return null;}
      return {kind:'native-initial-idle-body-execution',...body};
    }
    return kind===27?planner.nativeAnimalCropStrikeExecution('animal-'+actorId):
      kind===26?planner.nativeAnimalCropRouteExecution('animal-'+actorId,{allowArrivedApproach:true,allowCollapsingGateOrigin:true}):
      kind===18?planner.nativeHomeRouteExecution(actorId):kind===21?planner.nativeIdleCycleExecution(actorId):
      kind===22?planner.nativeIdleStrollExecution(actorId):planner.nativeFarmArrivalRouteExecution(actorId);
  }
  function recoverableExecution(kind,execution,{ruin,pendingRuin,cropWave,flightHome,refuge,nightHomeAt,pendingWorkers,retainedFixedGate}={}){
    if(kind===20)return execution.executedThrough===game.elapsed&&nativeInitialIdleRecoverySampleMatches(execution,execution.binding);
    if(kind===21){
      if(execution.executedThrough!==game.elapsed)return false;
      if(pendingWorkers?.version===5)return !execution.finished&&execution.nextStatus===0&&
        pendingWorkers.task.request.requestedAt<execution.endTime;
      if(!execution.finished)return execution.nextStatus===0&&execution.endTime>game.elapsed;
      const next=planner.nativeIdleCycleNextRequest(execution.actorId);
      return execution.nextStatus===1&&execution.endTime<=game.elapsed&&next?.requestSequence===execution.nextSequence&&
        nativeWorkerRouteRecoveryProfile(21).sameAttestation(next?.sourceCycle,execution.binding);
    }
    const world=planner.nativeWorldResourceBoundary();
    return (!execution.arrived||kind===23&&nativeFarmRecoveryAtEndpoint(execution,game.elapsed)||kind===18&&(
      nightHomeAt===game.elapsed&&nightHomeLossCurrent(nightHomeLoss)||
      solidWallRuinHomeEndpoint(retainedFixedGate,world,execution.binding,game.elapsed)||
      centerRuinHomeEndpoint(ruin,world,execution.binding,game.elapsed,pendingRuin)||
      nativeEncounter&&game.workers.length===1&&woundedHomeExecutionAtEndpoint(game,game.workers[0],execution))||kind===26&&
      (cropWave||centerRuinApproachEndpoint(ruin,world,execution.binding,game.elapsed,pendingRuin)||
       nativeAnimalApproachEndpoint(world,execution.binding,game.elapsed)||
       nativeRefugeApproachEndpoint(world,execution.binding,game.elapsed,refuge)||
       nativeRaidFlightApproachEndpoint(world,execution.binding,game.elapsed,flightHome)))&&
      recoveryGateCurrent(kind,execution);
  }
  function frozenTaskWallRecovery(retainedFixedGate=fixedGateLoss?.frozenTask?planner.nativeRetainedFixedGate():null){
    const owner=centerRuinAdvance,source=owner?.published&&owner.uncommitted;
    const committed=retainedFixedGate?.binding.reference,at=game.elapsed,world=planner.nativeWorldResourceBoundary();
    if(!civilShieldPhysicsAvailable()||game.workers.length!==1||
       (committed?!committed.collapse||!sameNativeWorldBoundary(committed.worldBoundary,world):
        !source?.pendingTask||at!==source.at||!sameNativeWorldBoundary(source.worldBoundary,world)))return null;
    const [worker]=game.workers,request=planner.nativePendingStationaryTask(game,worker);
    if(!request||(committed?request.requestedAt>committed.collapse.at:JSON.stringify(request)!==JSON.stringify(source.pendingTask)))return null;
    const cycle=planner.nativePendingTaskIdleCycle(request);
    if(!cycle)return null;
    const proof=cycle.binding,pose=nativeIdleCycleBodyState(proof.reference.sourceBody).pose;
    const pendingWorkers=copyPendingWorkerRecovery({version:5,at,task:{
      request:{...request,kind:'native-task-route-request-reference'},bodyId:cycle.bodyId,pose}});
    if(!pendingWorkerRecoveryMatches(game,pendingWorkers))return null;
    const members=[{kind:21,actorId:request.actorId}],evidence={pendingWorkers,...(committed?{retainedFixedGate}:{})};
    try{copyNativeRecoveryGroup({version:2,members:[{kind:21,proof}],...evidence},world,{awaitingIdleCyclePhase:true});}
    catch{return null;}
    return {members,executions:[{...cycle,executedThrough:at}],...evidence};
  }
  function shelteredWorkerEvidence(source){
    const workers=game.workers.map(worker=>({actorId:Number(worker.id.slice(7)),villageId:Number(worker.villageId.slice(8)),
      x:worker.x,z:worker.z})).sort((a,b)=>a.actorId-b.actorId);
    const pendingWorkers=copyPendingWorkerRecovery({version:7,at:game.elapsed,...source,workers});
    return pendingWorkerRecoveryMatches(game,pendingWorkers)?{members:[],executions:[],pendingWorkers}:null;
  }
  function shelteredWallRecovery(wall){
    if(!wall?.collapse||wall.collapse.previous!==null&&wall.collapse.rate!==5||closed||!civilShieldPhysicsAvailable()||
       session.core.wasm.spatial_body_count()!==0||
       !game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id)))return null;
    const committed=coldRefugeWallCommitted(wall),shield=wall.shieldExpiry;
    const dawn=committed&&sameNativeWorldBoundary(shelteredWallDawn?.worldBoundary,wall.worldBoundary)?shelteredWallDawn.dawn:null;
    if((game.workers.length===0)!==!!dawn)return null;
    if(!sameNativeWorldBoundary(planner.nativeWorldResourceBoundary(),shelteredWorkerWorld({wall}))||
       shield&&session.shieldPolygonId(shield.spell.id)!==(committed?null:shield.polygonId)||
       !nativeBarrierRemovalOwners(wall).every(owner=>{
         const ids=session.wallBarrierIds(owner.entityId);
         return committed?ids.length===0:ids.length===1&&ids[0]===owner.nativeIds[0];
       }))return null;
    return shelteredWorkerEvidence({wall,...(dawn?{dawn}:{})});
  }
  function shelteredShieldRecovery(shield){
    if(!shield||closed||!civilShieldPhysicsAvailable()||(game.workers.length===0)!==!!shield.dawn||
       !game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))||session.core.wasm.spatial_body_count()!==0||
       !sameNativeWorldBoundary(planner.nativeWorldResourceBoundary(),shelteredWorkerWorld({shield}))||
       session.shieldPolygonId(shield.prepared.shield.spell.id)!==(shield.acquired?null:shield.prepared.shield.polygonId))return null;
    const {dawn,...source}=shield;
    return shelteredWorkerEvidence({shield:source,...(dawn?{dawn}:{})});
  }
  function pendingWorkerRecovery({unpublishedTask=false}={}){
    if(!unpublishedTask){
      const wall=centerRuinAdvance?.published?centerRuinAdvance.uncommitted?.shelteredWall:null;
      const coldShield=centerRuinAdvance?.published?centerRuinAdvance.uncommitted?.coldRefugeShield:null;
      const recovered=shelteredWallRecovery(wall??planner.nativeRetainedFixedGate()?.binding.reference)??
        shelteredShieldRecovery(coldShield??shelteredWorkdayShield);
      if(recovered)return recovered;
    }
    if(!unpublishedTask&&shieldWorkdayHome&&!closed&&civilShieldPhysicsAvailable()&&
       session.core.wasm.spatial_body_count()===1&&nativeGateOwners.length===0&&
       sameNativeWorldBoundary(shieldWorkdayHome.worldBoundary,planner.nativeWorldResourceBoundary())){
      const {home,shield}=shieldWorkdayHome;
      const recovered={...shieldWorkdayHome,at:game.elapsed};
      const id='worker-'+home.actorId;
      if(nativeBodies.id(id)===home.bodyId&&session.shieldPolygonId(shield.spell.id)===null&&
         sameNativeHomeRequestReference(home,planner.nativeHomeRequestReference(id))&&pendingWorkerRecoveryMatches(game,recovered))
        return {members:[],executions:[],pendingWorkers:copyPendingWorkerRecovery(recovered)};
    }
    if(!nativeWorkerLifecycle||!nativeBodies||!nativeGateOwners.length||game.raid||!civilShieldPhysicsAvailable()||game.workers.length!==2||
       session.core.wasm.spatial_body_count()!==2)return null;
    const peer=game.workers.find(row=>row.nativeRouteAdmission==='pending-idle-resources'||
      deferSavedTaskRoutes&&row.nativeRouteAdmission==='pending-home-resources');
    const home=peer?.nativeRouteAdmission==='pending-home-resources'?planner.nativeHomeRequestReference(peer.id):null;
    const idle=peer?.nativeRouteAdmission==='pending-idle-resources'?planner.nativeInitialIdleRequestReference(peer.id):null;
    const request=home??idle;
    if(!request||nativeBodies.id(peer.id)!==request.bodyId)return null;
    const gates=nativeGateOwners.map(gate=>planner.nativeGateMechanismPose(gate.id));
    if(gates.some(gate=>gate?.sampledAt!==game.elapsed))return null;
    const at=game.elapsed,world=planner.nativeWorldResourceBoundary(),worker=game.workers.find(row=>row!==peer);
    if(unpublishedTask){
      const last=nativeProduction.status().last;
      if(!home||!world||worker.nativeRouteAdmission!=='pending-resources'||last?.kind!=='task-start'||
         last.status!=='committed'||last.actorId!==worker.id||last.publicationSequence!==sequence)return null;
    }
    const gateSamples=gates.map(({gateId,opening})=>({gateId,opening})).sort((a,b)=>a.gateId-b.gateId);
    if(world){
      const kind=worker.nativeRouteAdmission==='native-delivery'?16:14;
      if(kind===14&&!deferSavedTaskRoutes)return null;
      if(home&&(!unpublishedTask&&worker.nativeRouteAdmission!=='native-task'||home.version!==1||home.requestedAt!==at))return null;
      const execution=recoveryExecution({kind,actorId:worker.id});
      if(!execution||execution.executedThrough!==at||!recoverableExecution(kind,execution))return null;
      if(unpublishedTask&&(worker.taskId!=='task-'+execution.taskId||
         !['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(key=>worker[key]===execution[key])||
         worker.heading!==execution.yaw))return null;
      const pendingWorkers=copyPendingWorkerRecovery({...(home?{version:3,home}:{version:2,idle}),at,gates:gateSamples});
      try{copyNativeRecoveryGroup({version:2,pendingWorkers,members:[{kind,proof:execution.binding}]},world);}
      catch{return null;}
      return pendingWorkerRecoveryMatches(game,pendingWorkers)?
        {members:[{kind,actorId:execution.actorId}],executions:[execution],pendingWorkers}:null;
    }
    if(worker.nativeRouteAdmission==='pending-delivery-resources'){
      const delivery=planner.restoredDeliveryRequestReference(worker.id);
      if(!idle||!delivery||delivery.requestedAt!==at||idle.requestedAt!==at||nativeBodies.id(worker.id)!==delivery.bodyId)return null;
      const pendingWorkers=copyPendingWorkerRecovery({version:1,at,delivery,idle,gates:gateSamples});
      return pendingWorkerRecoveryMatches(game,pendingWorkers)?{members:[],executions:[],pendingWorkers}:null;
    }
    if(!deferSavedTaskRoutes||!planner.nativePendingTaskHomeSource(game,worker)?.waitingHome)return null;
    const taskRequest=planner.pendingTaskRoute(worker.id);
    if(!taskRequest||taskRequest.requestedAt!==at||request.requestedAt!==at||home&&home.version!==1)return null;
    const {x,z,heading:yaw,runPhase,walkPhase,carryPhase,runRemaining}=worker;
    const pendingWorkers=copyPendingWorkerRecovery({...(home?{version:4,home}:{version:1,idle}),at,
      task:{request:{...taskRequest,kind:'native-task-route-request-reference'},bodyId:nativeBodies.id(worker.id),
        pose:{x,z,yaw,runPhase,walkPhase,carryPhase,runRemaining}},
      gates:gateSamples});
    return pendingWorkerRecoveryMatches(game,pendingWorkers)?{members:[],executions:[],pendingWorkers}:null;
  }
  function recoverablePendingCivilHomeSource(actorId){
    const home=pendingWorkerRecovery()?.pendingWorkers.home;
    return home&&actorId==='worker-'+home.actorId?home:null;
  }
  function recoverableTaskStartSource(actorId){
    const removedGate=committedStoppedGateTaskSource(actorId);
    if(removedGate)return removedGate;
    const stopped=exactStoppedTaskRecovery(actorId);
    if(stopped)return stopped;
    const group=acquiredRuinedWallRepairs.size?ordinaryWorkerRecovery():null;
    const index=group?.members.findIndex(member=>member.kind===12&&'worker-'+member.actorId===actorId);
    if(index>=0)return group.executions[index].binding;
    const pending=pendingWorkerRecovery()?.pendingWorkers.task??
      frozenTaskWallRecovery(planner.nativeRetainedFixedGate())?.pendingWorkers.task;
    return pending&&actorId==='worker-'+pending.request.actorId?pending:null;
  }
  function recoverableDeliveryRestoreSource(actorId){
    const delivery=pendingWorkerRecovery()?.pendingWorkers.delivery;
    return delivery&&actorId==='worker-'+delivery.actorId?JSON.stringify(delivery):null;
  }
  function pendingGateRuinRecovery(){
    const owner=centerRuinAdvance,gate=owner?.published&&owner.uncommitted?.gateApproach;
    if(!gate||!civilShieldPhysicsAvailable()||game.elapsed!==gate.collapse.at||
       !game.workers.length||!game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))||
       !sameNativeWorldBoundary(gate.collapse.previous,planner.nativeWorldResourceBoundary()))return null;
    const {actorId}=(gate.approach??gate.finishedStrike.proof).reference;
    const animal=game.raid?.animals[0],site=animal&&nativeGateCollapseSuccessor(game,animal);
    if(!site||site.gate.id!==gate.removal.entityId||animal.id!=='animal-'+actorId)return null;
    if(gate.finishedStrike){
      const witness=planner.stationaryGateStrike(game,animal,site.gate);
      if(!witness||JSON.stringify(gate.finishedStrike)!==JSON.stringify(witness))return null;
      const {pendingGateRuin}=copyNativeRecoveryGroup({version:2,pendingGateRuin:gate,members:[]},gate.collapse.previous);
      return {executions:[],pendingGateRuin};
    }
    const execution=recoveryExecution({kind:26,actorId});
    if(!execution||execution.arrived||execution.executedThrough!==game.elapsed)return null;
    const {pendingGateRuin}=copyNativeRecoveryGroup({version:2,pendingGateRuin:gate,
      members:[{kind:26,proof:execution.binding}]},gate.collapse.previous);
    return {executions:[execution],pendingGateRuin};
  }
  function stationaryGateRuinRecovery(){
    const retainedFixedGate=planner.stationaryGateAfterRuin();
    return retainedFixedGate?{executions:[],retainedFixedGate}:null;
  }
  function gateRuinRouteRecovery(){
    const retainedFixedGate=planner.nativeRetainedFixedGate();
    const ruin=retainedFixedGate?.binding.reference;
    const animalRoute=barrierRuinAnimalMotion(ruin);
    if(!animalRoute||!civilShieldPhysicsAvailable()||game.raid?.daytime!==false||game.raid.animals.length!==1||
       !game.workers.length)return null;
    if(ruin.home){
      const pair=planner.nativeRaidFlightRecoveryExecutions();
      return pair&&sameNativeHomeRouteAttestation(ruin.home,pair[0].binding)&&
        matchesNativeGateRuinRoute(retainedFixedGate,planner.nativeWorldResourceBoundary(),pair[1].binding)?
        {executions:pair,retainedFixedGate}:null;
    }
    if(!game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id)))return null;
    const {actorId,kind}=animalRoute.reference,execution=recoveryExecution({kind,actorId});
    return execution?.executedThrough===game.elapsed&&!execution.arrived&&
      matchesNativeGateRuinRoute(retainedFixedGate,planner.nativeWorldResourceBoundary(),execution.binding)?
      {executions:[execution],retainedFixedGate}:null;
  }
  function gateRuinRecoveryMembers({executions,retainedFixedGate}){
    const home=retainedFixedGate.binding.reference.home;
    return executions.map(({actorId,binding},index)=>({kind:home&&index===0?18:binding.reference.kind,actorId}));
  }
  function retainedWallRefugeRecovery(){
    if(!nativeWorkerLifecycle||!civilShieldPhysicsAvailable())return null;
    const retainedFixedGate=planner.nativeRetainedFixedGate();
    if(!retainedFixedGate?.binding.reference.collapse)return null;
    const refuge=planner.nativeOrdinaryRefugeRecovery({retainedFixedGate});
    return refuge?{executions:[],refuge,retainedFixedGate}:null;
  }
  function ordinaryWorkerRecovery(stoppedGateTask=null){
    const count=game.workers.length;
    const restoredHome=count===1&&game.workers[0].nativeRouteAdmission==='native-home';
    if((!nativeWorkerLifecycle&&!restoredHome)||game.raid||count===0||!civilShieldPhysicsAvailable()||
       game.workers.some(worker=>worker.incapacitated))return null;
    const bodies=session.core.wasm.spatial_body_count(),refuge=bodies<count?planner.nativeOrdinaryRefugeRecovery({withActivePeer:true}):null;
    if(bodies!==count-(refuge?1:0))return null;
    const shelteredId=refuge?'worker-'+refuge.reference.actorId:null;
    const mayRecoverRepair=!refuge&&acquiredRuinedWallRepairs.size>0;
    const retainedGateRemoval=!refuge&&planner.nativeRetainedGateRemoval();
    const fixedBarrier=!refuge&&planner.nativeRetainedFixedGate();
    // A Home-only restore can acquire v4 gate removal without opting into the civil lifecycle.
    if(!nativeWorkerLifecycle&&!retainedGateRemoval)return null;
    const stoppedActors=new Set(stoppedGateTask?.sources.map(({reference})=>'worker-'+reference.actorId));
    const workers=game.workers.filter(worker=>worker.id!==shelteredId)
      .map(({id,status,nativeRouteAdmission})=>({id,kind:stoppedActors.has(id)?25:
        nativeRouteAdmission==='native-task'?14:nativeRouteAdmission==='native-delivery'?16:
        nativeRouteAdmission==='native-action'?15:nativeRouteAdmission==='native-home'?18:nativeRouteAdmission==='native-farm-arrival'?23:
        nativeRouteAdmission==='native-farm-arrival-held'?24:
        nativeRouteAdmission==='native-idle'?(planner.nativeInitialIdleBodyState(id)?20:21):nativeRouteAdmission==='native-idle-stroll'?22:
        nativeRouteAdmission===undefined&&status==='idle'&&planner.nativeTaskSettlementBinding(id)?17:
        mayRecoverRepair&&nativeRouteAdmission==='pending-resources'&&exactStoppedTaskRecovery(id,{withPeers:true})?.stroll?12:null}))
      .sort((a,b)=>ordinaryRecoveryOrder(a.kind)-ordinaryRecoveryOrder(b.kind));
    const kinds=workers.map(({kind})=>kind);
    if(!nativeOrdinaryRecoveryKinds(kinds,!!refuge,mayRecoverRepair,!!retainedGateRemoval,fixedBarrier))return null;
    const executions=workers.map(({id,kind})=>recoveryExecution({kind,actorId:id}));
    if(executions.some((row,i)=>!row||row.arrived&&kinds[i]!==23&&
      !(kinds[i]===18&&solidWallRuinHomeEndpoint(fixedBarrier,fixedBarrier?.binding.reference.worldBoundary,row.binding,game.elapsed))||
      row.executedThrough!==game.elapsed||
      !recoverableExecution(kinds[i],row,{retainedFixedGate:fixedBarrier})))return null;
    const activeGates=new Set(executions.flatMap(row=>nativeRecoveryGates(row.binding)));
    if(executions.some(({binding},i)=>kinds[i]===17&&binding.reference.sourceCarry.gateIds.some(gateId=>
      !activeGates.has(gateId)&&!settledSettlementGate(gateId))))return null;
    const members=executions.map(({actorId},i)=>({kind:kinds[i],actorId}));
    const proofs=members.map(({kind},i)=>({kind,proof:executions[i].binding}));
    const world=planner.nativeWorldResourceBoundary();
    const repairedWall=mayRecoverRepair?acquiredRepairRecovery(world,proofs):null;
    if(repairedWall===undefined)return null;
    const staticBarrier=!refuge&&!repairedWall&&proofs.every(({proof})=>
      !sameNativeWorldBoundary(world,proof.reference.worldBoundary))?fixedBarrier:null;
    const retainedFixedGate=staticBarrier&&([7,8,9,10].includes(staticBarrier.binding.reference.version)||
      kinds.length===2&&kinds.includes(14)&&kinds.includes(18))?staticBarrier:null;
    try{copyNativeRecoveryGroup({version:2,members:proofs,refuge:refuge??undefined,
      ...(repairedWall?{repairedWall}:{}),...(retainedGateRemoval?{retainedGateRemoval}:{}),...(retainedFixedGate?{retainedFixedGate}:{})},world,{awaitingIdleCyclePhase:true});}
    catch{return null;}
    return {members,executions,...(refuge?{refuge}:{}),...(repairedWall?{repairedWall}:{}),
      ...(retainedGateRemoval?{retainedGateRemoval}:{}),...(retainedFixedGate?{retainedFixedGate}:{})};
  }
  function settledSettlementGate(gateId){
    const gate=nativeGateOwners.find(owner=>owner.id==='structure-'+gateId);
    return !!gate&&gate.status==='intact'&&gate.hp===gate.maxHp&&!gate.wallPresentation&&settledGateCheckpointPose(gate);
  }
  const ordinaryRecoveryOrder=kind=>kind===24||kind===25?2:Number([20,21,22].includes(kind));
  function acquiredRepairRecovery(world,proofs){
    const repairs=[];
    for(const owner of acquiredRuinedWallRepairs.values()){
      const boundary=owner.barrier.reference.worldBoundary;
      if(!nativeWorldBoundaryCovers(world,boundary))continue;
      let repaired=copyRecoveredWallRepair({...owner,at:game.elapsed},world);
      if(!sameNativeWorldBoundary(world,boundary)&&!recoveredWallRepairDeclaration(repaired))continue;
      const {entityId,at}=owner.reference,wall=game.structures.find(item=>item.id===entityId);
      if(!recoveredWallRepairProjectionMatches(wall,owner))continue;
      const provesAction=repair=>proofs.some(({kind,proof})=>sameNativeTaskActionAttestation(recoveredRepairWorkerAction(repair,kind,proof),owner.action));
      if(!provesAction(repaired)){
        const carried={...repaired,repairAction:owner.action};
        if(!provesAction(carried))return undefined;
        repaired=copyRecoveredWallRepair(carried,world);
      }
      const paymentId='repair:'+owner.taskId,paid=game.ledger.entries[paymentId];
      const event=game.events.find(item=>item.type==='RepairApplied'&&item.workerId===owner.actorId&&item.targetId===entityId&&
        item.repair?.paymentId===paymentId&&item.repair.previousStatus==='ruined'&&item.simulationTime===at);
      const ids=session.wallBarrierIds(entityId);
      // The cut must account for every live acquired wall. A partial set
      // would allow the replacement to acknowledge a frame missing an effect.
      if(!event||!paid||Number(paid.n)/Number(paid.d)!==-event.repair.paidCoins||
         ids.length!==1||ids[0]!==owner.barrier.nativeIds[0])return undefined;
      repairs.push(repaired);
    }
    return repairs.length>1?repairs:repairs[0]??null;
  }
  function recoverableOrdinaryCivilSuccessorSource(actorId,kind){
    if(kind==='idle-stroll-stop'){
      const request=planner.nativeIdleStrollStopRequest(actorId);
      if(request?.reason!=='task')return null;
      const route=recoveryRoute();
      if(!route||!route.repairedWall&&hasAnimatingAcquiredWallRepair())return null;
      const owner=recoveryGroup(route)?.executions.find(item=>actorId==='worker-'+item.actorId&&
        nativeWorkerRouteRecoveryProfile(22).sameAttestation(item.binding,request.binding));
      return owner&&recoverableExecution(22,owner)?JSON.stringify(request):null;
    }
    if(kind==='farm-arrival-continuation'){
      const group=ordinaryWorkerRecovery(),held=group?.repairedWall&&group.executions.find(item=>
        item.binding.held&&actorId==='worker-'+item.actorId)?.binding.held;
      return held?JSON.stringify({...held,executedThrough:0}):null;
    }
    if(kind==='stationary-task'||kind==='task-consequence'||kind==='ruined-wall-repair'){
      const route=recoveryRoute(),source=route&&recoveryGroup(route)?.executions.find(row=>row.kind==='native-task-action-execution'&&
        actorId==='worker-'+row.actorId);
      return source?.completed&&completedActionConsequenceKind(source.binding.reference.request)===kind?
        JSON.stringify(source.binding):null;
    }
    const pending=pendingWorkerRecovery()?.pendingWorkers.idle;
    if(pending&&actorId==='worker-'+pending.actorId)return JSON.stringify(pending);
    const group=ordinaryWorkerRecovery();
    const index=group?.members.findIndex(member=>[20,21].includes(member.kind)&&'worker-'+member.actorId===actorId);
    const cycle=group?.executions[index];
    if(group?.members[index]?.kind===20)return JSON.stringify(cycle.binding);
    if(cycle?.finished)return JSON.stringify(cycle.binding);
    const settlement=game.workers.length===1?recoveryExecution({kind:17,actorId}):group?.executions.find(row=>
      row.kind==='native-settled-worker-execution'&&actorId==='worker-'+row.actorId);
    if(!settlement)return null;
    const successor=planner.nativeSettlementIdleSource(actorId);
    return successor?JSON.stringify(successor):null;
  }
  function inheritedRecoveryCycles(group,route){
    return group.executions.flatMap(({binding},i)=>route.members?.[i].kind===21&&binding.reference.sourceCycleSequence?[binding]:[]);
  }
  function retiredCyclePhases(cycles,retirement){
    if(!cycles.length)return [];
    const retired=new Map(retirement.idleCyclePhases?.map(phase=>[phase.actorId,phase]));
    const phases=cycles.map(cycle=>retired.get(cycle.reference.actorId));
    return phases.every((phase,i)=>nativeIdleCycleRecoveryPhaseMatches(phase,cycles[i]))?phases:null;
  }
  function exactStoppedHomeRecovery(actorId){
    if(!nativeWorkerLifecycle||game.raid||game.workers.length!==1||!civilShieldPhysicsAvailable()||
       session.core.wasm.spatial_body_count()!==1)return null;
    const [worker]=game.workers;
    if(worker.id!==actorId||worker.status!=='returning'||worker.nativeRouteAdmission!=='pending-home-resources'||
       worker.taskId||worker.crateId||worker.path!==null||worker.running!==false||worker.gateWaiting!==false||
       worker.incapacitated||worker.raidReturn||worker.recovery||worker.recoveryExitRemaining||worker.fallRemaining)return null;
    const source=planner.stoppedTaskHomeRecovery(actorId),village=game.villages.find(v=>v.id===worker.villageId),goal=village?.entry??village;
    if(!source||!goal||village.id!=='village-'+source.request.home.villageId||
       source.request.home.x!==goal.x||source.request.home.z!==goal.z||worker.heading!==source.request.pose.yaw||
       !['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(k=>worker[k]===source.request.pose[k]))return null;
    return source;
  }

  function exactStoppedTaskRecovery(actorId,{withPeers=false}={}){
    if(!nativeWorkerLifecycle||game.raid||!civilShieldPhysicsAvailable()||
       !withPeers&&(game.workers.length!==1||session.core.wasm.spatial_body_count()!==1))return null;
    const worker=game.workers.find(row=>row.id===actorId);
    if(worker?.status!=='waiting-task'||worker.nativeRouteAdmission!=='pending-resources'||
       worker.path!==null||worker.running!==false||worker.gateWaiting!==false||worker.crateId||worker.incapacitated||
       worker.recovery||worker.recoveryExitRemaining||worker.fallRemaining||worker.raidReturn)return null;
    const source=planner.stoppedStrollTaskRecovery(actorId)??planner.stoppedFarmTaskRecovery(actorId),
      task=game.tasks.find(task=>task.id===worker.taskId);
    if(!source||task?.workerId!==actorId||task.id!=='task-'+source.request.taskId||!task.targetId?.endsWith('-'+source.request.targetId)||
       source.pose.yaw!==worker.heading||!['x','z','runPhase','walkPhase','carryPhase','runRemaining'].every(k=>worker[k]===source.pose[k]))return null;
    return source;
  }

  function hasAnimatingAcquiredWallRepair(){
    return [...acquiredRuinedWallRepairs.values()].some(owner=>
      recoveredWallRepairDeclaration({...owner,at:game.elapsed})&&
      recoveredWallRepairProjectionMatches(game.structures.find(row=>row.id===owner.reference.entityId),owner));
  }

  function currentGuardianExit(actorId){
    const animal=game.raid?.animals[0],r=guardianExits.get(animal);
    if(!r||animal!==r.animal||actorId!==animal.id||animal.magicDown||animal.magicImpact!==r.impact||
       animal.hitsRemaining!==r.remaining||!nativeShelteredCropRaid(game,animal)||!physics?.supports(actorId)||
       !game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))||nativeBodies?.id(actorId)!==r.pending.bodyId||
       !sameGuardianPendingRequest(planner.nativePendingAnimalCrop()??undefined,r.pending))return null;
    return r;
  }
  function guardianFallRecovery(){
    if(nativeProduction?.status().phase!=='suspended')return null;
    const record=nativeGuardianImpactCurrent(game)?soleGuardianImpact():currentGuardianExit(game.raid?.animals[0]?.id);
    if(!record?.reference)return null;
    const {animal,impact,interrupted,remaining,reference,assignmentSequence,terminalPhase,pending}=record;
    const at=game.elapsed,impactAt=guardianImpactTime(impact),clock=planner.nativeCausalClock(),world=planner.nativeWorldResourceBoundary();
    const beforeImpact=!pending&&!animal.magicDown&&at>=impact.at&&at<impactAt;
    const awaitingRoute=!pending&&!animal.magicDown&&!beforeImpact&&record.shieldExitBoundary?.effectiveTime===at&&
      sameNativeWorldBoundary(record.shieldExitBoundary,world)&&!planner.nativePendingAnimalCrop();
    const exiting=!!pending||awaitingRoute;
    const phase=exiting?'recovery-exit':beforeImpact?'before-impact':animal.magicDown?.phase;
    if(!phase||clock?.committedThrough!==at||!world)return null;
    const pose=beforeImpact?physics.pendingImpactPose(animal.id):physics.poses({activeOnly:true})?.find(sample=>sample.actorId===animal.id&&sample.active&&
      sample.visualTransition===(exiting?'recovery-exit':undefined));
    if(!pose)return null;
    return copyRecoveredGuardianFall({version:1,...interrupted,at,phase,quota:remaining,hitAt:impact.at,
      impactAt,reference,assignmentSequence,terminalPhase,pose,...(pending?{pending}:awaitingRoute?{awaitingRoute:true}:{})},world);
  }
  function recoverableCropWaveRequest(kind,actorId){
    if(!game.raid||game.raid.animals!==activeCropWave||!civilShieldPhysicsAvailable()||
       !game.raid.animals.some(animal=>animal.id===actorId))return null;
    const live=planner.nativeAnimalCropState(actorId);
    if(!live)return null;
    return (kind==='animal-crop-route'&&live.mode===1||kind==='animal-crop-strike'&&
      (live.mode===5||live.mode===2&&live.purpose!=='retreat'&&live.arrived))?live.requestSequence:null;
  }
  function recoverableShelteredClosedGateApproachSource(actorId){
    if(game.raid?.animals[0]?.id!==actorId||!nativeGateOwners.every(settledGateCheckpointPose)||
       !civilShieldPhysicsAvailable()||!game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))||
       planner.nativeWorldResourceBoundary()||session.core.wasm.spatial_body_count()!==1)return null;
    const request=planner.nativePendingAnimalCrop();
    return nativePendingClosedGateApproachMatches(game,request)&&request.bodyId===nativeBodies.id(actorId)?request.requestSequence:null;
  }
  function heldCropWaveGroup(){
    if(!game.raid||!civilShieldPhysicsAvailable()||game.raid.animals!==activeCropWave&&
      !recoverableShelteredClosedGateApproachSource(game.raid.animals[0]?.id))return null;
    const cut=planner.nativeCropWaveRecoveryCut();
    if(!cut)return null;
    const members=cut.executions.map(({binding})=>({kind:binding.reference.kind,proof:binding}));
    const {cropWave}=copyNativeRecoveryGroup({version:2,members,cropWave:{
      version:1,raidId:cut.raidId,at:cut.at,pending:cut.pending,finished:cut.finished,waiting:cut.waiting,raidSpawnSequence:cut.raidSpawnSequence,
      ...(cut.unacquired?{unacquired:true}:{}),...(cut.stationary?{stationary:true}:{}),
      ...(cut.waitingBirthAt!==undefined?{waitingBirthAt:cut.waitingBirthAt}:{}),
      ...(cut.pendingBirthAt!==undefined?{pendingBirthAt:cut.pendingBirthAt}:{}),
      ...(cut.intermission?{intermission:cut.intermission}:{})
    }},cut.worldBoundary);
    return {executions:cut.executions,cropWave,worldBoundary:cut.worldBoundary};
  }
  // A retired preparation never acquired its proposed ticket. Keep the
  // request, last real boundary and complete input until replacement.
  function pendingWaveAdmission(){
    if(game.pauses.length||!game.raid||game.raid.animals!==activeCropWave)return null;
    if(waveAdvance)return waveAdvance.done;
    const pending=nativeProduction?.pendingAnimalAdmission();
    if(!pending)return null;
    const {actorId,kind,requestSequence}=pending;
    const owner=waveAdvance={at:game.elapsed,lossHoldId:null};
    return owner.done=pending.promise.then(async result=>{
      if(closed||result?.status!=='cancelled')return;
      if(owner.lossHoldId===null)await waitForAdvanceLossClaim(owner,Error('Cancelled wave advance lacks its loss claim'));
      const loss=holdCropWaveSubmission({pendingAdmission:{actorId,kind,requestSequence,at:owner.at},
        worldBoundary:planner.nativeWorldResourceBoundary()});
      if(!loss)throw Error('Wave admission changed during retirement');
      loss.holdId=owner.lossHoldId;
      loss.retired=true;
    }).finally(()=>{if(waveAdvance===owner)waveAdvance=null;});
  }
  function cropWaveSubmissionSource(data){
    if(!data)return null;
    if(data.pendingAdmission){
      const {actorId,kind,requestSequence,at}=data.pendingAdmission,group=heldCropWaveGroup();
      return group&&group.cropWave.at===at&&sameNativeWorldBoundary(group.worldBoundary,data.worldBoundary)&&
        recoverableCropWaveRequest(kind,actorId)===requestSequence?group:null;
    }
    const guardian=data.acquiredWorkdayShield?.prepared.guardian;
    if(guardian){
      const fall=guardianFallRecovery();
      return (centerRuinSubmission?.commit===data||cropWaveSubmissionLoss?.data===data)&&fall&&
        fall.at===data.worldBoundary.effectiveTime&&fall.body===guardian.reference.bodyId&&fall.revocation===guardian.revocation&&
        fall.hitAt===guardian.hitAt&&sameNativeAnimalCropReference(fall.reference,guardian.reference)&&
        sameNativeWorldBoundary(data.worldBoundary,planner.nativeWorldResourceBoundary())?{executions:[],guardianFall:fall}:null;
    }
    const completed=data.acquiredWorkdayShield?.prepared.version===4;
    const group=completed?planner.nativeCompletedShieldStrike():heldCropWaveGroup(),
      proof=data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding;
    if(!group||!sameNativeWorldBoundary(group.worldBoundary,data.worldBoundary)||group.cropWave.at!==data.worldBoundary.effectiveTime)
      return null;
    if(completed)return (centerRuinSubmission?.commit===data||cropWaveSubmissionLoss?.data===data)&&
      JSON.stringify(group.cropWave.completedShield)===JSON.stringify(data.acquiredWorkdayShield)?group:null;
    if(data.nativeCenterRuin)return (centerRuinSubmission?.commit===data||cropWaveSubmissionLoss?.data===data)&&
      matchesCenterRuinCommit(data.nativeCenterRuin.prepared,data)?group:null;
    if(!proof||!sameNativeWorldBoundary(proof.reference.worldBoundary,data.worldBoundary))
      return null;
    return group.executions.some(({binding})=>binding.assignmentSequence===proof.assignmentSequence&&binding.attackId===proof.attackId&&
      sameNativeAnimalCropReference(binding.reference,proof.reference)&&
      sameNativeAnimalCropReference(binding.preparedReference,proof.preparedReference))?group:null;
  }
  function holdCropWaveSubmission(data){
    if(!cropWaveSubmissionSource(data))return null;
    if(cropWaveSubmissionLoss?.data===data)return cropWaveSubmissionLoss;
    if(cropWaveSubmissionLoss)throw Error('Another crop acquisition owns visual recovery');
    return cropWaveSubmissionLoss={data,holdId:null,publishedSequence:null,retired:false,replacementProved:false};
  }
  async function recoverCropWaveSubmission(data,error,consumer,resources){
    if(closed||consumer!==nativeIntentControl||resources!==nativeResourcePreparation||
       !cropWaveSubmissionLoss&&!resources.retirementObserved()&&!consumer.connections().current?.drained)return false;
    const loss=holdCropWaveSubmission(data);
    if(!loss)return false;
    if(loss.holdId===null)await waitForAdvanceLossClaim(loss,error);
    const [retired]=await Promise.all([
      resources.settleForRecovery({waitForRetirement:true}),consumer.waitForTerminalDraw()
    ]);
    if(closed||cropWaveSubmissionLoss!==loss||consumer!==nativeIntentControl||resources!==nativeResourcePreparation||
       !retired?.terminal||!retired.callbacksSettled||!consumer.connections().current?.drained||
       !sameNativeWorldBoundary(consumer.connections().current.worldBoundary,data.worldBoundary)||!cropWaveSubmissionSource(data))
      throw Error('Retirement changed the acquired crop submission');
    loss.retired=true;
    return true;
  }
  function heldRecoveredHome(){
    if(!recoveredHomeLoss)return null;
    const live=pendingRecoveredHomeSource('worker-'+recoveredHomeLoss.evidence.home.actorId);
    return live&&JSON.stringify(live)===JSON.stringify(recoveredHomeLoss.evidence)?live:null;
  }
  function encounterRecoverySource(){
    const worldBoundary=planner.nativeWorldResourceBoundary(),at=game.elapsed;
    if(!worldBoundary||planner.nativeCausalClock()?.committedThrough!==at)return null;
    if(game.raid){
      const kind=game.raid.animals[0]?.status==='retreating'?'retreat':'approach';
      const source=planner.nativeEncounterFallRecovery(kind==='retreat'?'retreat':'center');
      if(!source)return null;
      const {execution,encounter}=source;
      return {worldBoundary,route:{version:2,encounter:kind,members:[{kind:26,actorId:execution.actorId}]},
        group:{executions:[execution],encounter}};
    }
    const encounter=planner.nativeStationaryEncounterRecovery();
    if(encounter?.at===at)return {worldBoundary,route:{version:2,encounter:'stationary',workerId:encounter.workerId,members:[]},
      group:{executions:[],encounter}};
    const refuge=planner.nativeWoundedRefugeRecovery();
    if(refuge)return {worldBoundary,route:{version:2,refuge:true,members:[]},group:{executions:[],refuge}};
    const worker=game.workers.length===1&&game.workers[0];
    if(!worker?.incapacitated||worker.nativeRouteAdmission!=='native-home')return null;
    const execution=planner.nativeHomeRouteExecution(worker.id),binding=execution?.binding,ref=binding?.reference;
    if(!ref?.sourceRequest.recoveryHit||binding.gateIds.length||execution.executedThrough!==at||
       !sameNativeWorldBoundary(ref.worldBoundary,worldBoundary)||
       !woundedHomeSourceCurrent(game,worker,ref.sourceRequest,at-ref.worldBoundary.effectiveTime)||
       !recoverableExecution(18,execution))return null;
    return {worldBoundary,route:{kind:18,actorId:execution.actorId},group:{executions:[execution]}};
  }
  function heldEncounterRecovery(route){
    if(!encounterRecoveryLoss)return null;
    const live=encounterRecoverySource();
    return live&&JSON.stringify(live)===encounterRecoveryLoss.source&&
      (!route||JSON.stringify(live.route)===JSON.stringify(route))?live:null;
  }
  function recoveryRoute(){
    if(retainedShieldStrikeLoss?.completed){
      const completed=planner.nativeCompletedShieldStrike();
      return completed?{version:2,cropWave:completed.cropWave.raidId,members:[]}:null;
    }
    const strike=strikeEndpointAdvance;
    if(strike?.source&&strike.lossHoldId){
      const source=heldCenterStrikeSuccessor(strike);
      return source?{version:2,cropWave:source.cropWave.raidId,members:[]}:null;
    }
    if(encounterRecoveryLoss)return heldEncounterRecovery()?.route??null;
    if(recoveredHomeLoss){
      const source=heldRecoveredHome();
      return source?{version:2,encounter:'pending-recovered-home',members:[{kind:26,actorId:source.approach.actorId}]}:null;
    }

    const farm=heldEncounterFarm();
    if(farm)return {kind:23,actorId:farm.farm.actorId};
    const pending=heldEncounterPendingHome();
    if(pending)return {version:2,pendingFlight:true,members:[]};
    const flight=heldEncounterApproach();
    if(flight)return {kind:18,actorId:flight.home.actorId};
    if(stoppedGateTaskLoss){
      if(stoppedGateTaskLoss.active)return structuredClone(stoppedGateTaskLoss.active.route);
      if(game.workers.length>1){
        const group=ordinaryWorkerRecovery(stoppedGateTaskLoss);
        return group?{version:2,members:group.members}:null;
      }
      if(stoppedGateTaskLoss.farms?.length===1)return {kind:24,actorId:stoppedGateTaskLoss.farms[0].actorId};
      const {actorId}=stoppedGateTaskLoss.sources[0].reference;
      return recoveryExecution({kind:25,actorId})?{kind:25,actorId}:null;
    }
    if(nightHomeLoss)return nightHomeLossCurrent(nightHomeLoss)?{kind:18,actorId:nightHomeLoss.execution.actorId,nightHomeAt:nightHomeLoss.at}:null;
    if(gatedRefugeHold)return heldGatedRefuge()?{version:2,refuge:true,refugeGates:true,members:[]}:null;
    if(carryRaidLoss){
      const {nativeRoute}=carryRaidLoss;
      return carrySpawnRecoveryCurrent(carryRaidLoss)?{kind:carryRecoveryKind(carryRaidLoss),actorId:nativeRoute.actorId}:null;
    }
    if(gateMotionLoss?.acquired){
      const source=planner.nativeRefugeClosingGateRecovery();
      return source?closingGateRecoveryRoute('gateMotion',source):null;
    }
    if(gateMotionLoss?.unattended){
      const source=pendingGateMotionSource(gateMotionLoss);
      return source?closingGateRecoveryRoute('pendingGateMotion',source):null;
    }
    if(guardianImpacts.size||currentGuardianExit(game.raid?.animals[0]?.id)){
      const fall=guardianFallRecovery();
      return fall?{version:2,guardianFall:true,actorId:fall.actor,members:[]}:null;
    }
    if(encounterDraftAdvance?.published){
      const source=planner.nativeEncounterFallRecovery('retreat');
      return source?{version:2,encounter:true,members:[{kind:26,actorId:source.execution.actorId}]}:null;
    }
    if(game.raid){
      const [animal]=game.raid.animals;
      if(game.raid.animals.length>1){
        const wave=heldCropWaveGroup();
        return wave?{version:2,cropWave:wave.cropWave.raidId,members:wave.executions.map(({actorId,binding})=>({kind:binding.reference.kind,actorId})),
          ...(wave.cropWave.waitingBirthAt!==undefined?{waitingBirthAt:wave.cropWave.waitingBirthAt}:{}),
          ...(wave.cropWave.pendingBirthAt!==undefined?{pendingBirthAt:wave.cropWave.pendingBirthAt}:{}),
          ...(wave.cropWave.intermission?{intermission:wave.cropWave.intermission}:{})}:null;
      }
      if(!civilShieldPhysicsAvailable()||game.raid.animals.length!==1)return null;
      const kind=animal.status==='attacking'?27:26;
      const workersAtRefuge=game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id));

      const shieldStrike=kind===27&&workersAtRefuge&&retainedShieldStrikeLoss&&planner.nativeRetainedShieldStrike();
      if(shieldStrike)return {version:2,retainedShieldStrike:true,members:[{kind,actorId:shieldStrike.execution.actorId}]};
      const closing=workersAtRefuge&&planner.nativeRefugeClosingGateRecovery({retainedNight:true});
      if(closing)return {version:2,gateMotion:true,members:closing.execution?[{kind:26,actorId:closing.execution.actorId}]:[]};
      if(workersAtRefuge&&hasNightClosingGate())return null;
      if(recoverableShelteredClosedGateApproachSource(animal.id)){
        const wave=heldCropWaveGroup();
        return wave?.cropWave.unacquired?{version:2,cropWave:wave.cropWave.raidId,members:[]}:null;
      }
      const gatePending=kind===26&&pendingGateRuinRecovery();
      const gateApproach=heldPendingRuinApproach();
      if(gateApproach)return {version:2,pendingGateApproach:true,members:[{kind:18,actorId:gateApproach.executions[0].actorId}]};
      if(gatePending)return {version:2,pendingGateRuin:true,members:gatePending.executions.map(({actorId})=>({kind:26,actorId}))};
      const pending=centerRuinAdvance?.published&&centerRuinAdvance.uncommitted?.source;
      const pendingRecovery=pending?.home||workersAtRefuge&&(pending?.retainedGateIds||pending?.refuge);
      const source=pendingRecovery?planner.nativePendingCenterRuinRecovery(pending):planner.nativeCenterRuinRouteRecovery();
      if(source?.execution.binding.reference.kind===kind&&(source.home||workersAtRefuge)){
        const members=[...(source.home?[{kind:18,actorId:source.home.actorId}]:[]),{kind,actorId:source.execution.actorId}];
        return {version:2,[pendingRecovery?'pendingRuin':'ruin']:true,members};
      }
      if(pendingRecovery)return null;
      const ruinRoute=gateRuinRouteRecovery();
      if(ruinRoute)return {version:2,retainedFixedGate:true,members:gateRuinRecoveryMembers(ruinRoute)};
      const gateSuccessor=kind===26&&nativeGateCollapseSuccessor(game,animal);
      const movingHomeFlight=!workersAtRefuge&&nativeWorkerLifecycle&&(nativeMovingHomeCenterRaid(game)||
        gateSuccessor?.worker?.nativeRouteAdmission==='native-home');
      if(workersAtRefuge){
        const sheltered=planner.nativeRefugeCropRecovery(kind);
        if(sheltered)return {version:2,refuge:true,members:[{kind,actorId:sheltered.execution.actorId}]};
      }else if(mixedFlight||savedFlight||movingHomeFlight){
        const pair=planner.nativeRaidFlightRecoveryExecutions(kind);
        if(pair)return {version:2,members:pair.map(({actorId},i)=>({kind:i===0?18:kind,actorId}))};
        const restoredFlight=savedFlight||movingHomeFlight||savedEncounter?.retreat;
        const waiting=restoredFlight&&planner.nativeRestoredFlightMotion();
        if(waiting)return {kind:18,actorId:waiting.home.actorId};
        if(restoredFlight&&planner.nativeRestoredPendingFlight())return {version:2,pendingFlight:true,members:[]};
      }
      if(!workersAtRefuge)return null;
      if(kind===26&&stationaryGateRuinRecovery())return {version:2,retainedFixedGate:true,members:[]};
      const gate=kind===27?gateStrikeCheckpoint():animal.status==='retreating'?
        gateRetreatCheckpoint({allowCollapsing:true}):gateApproachCheckpoint();
      if(gate===animal){
        const execution=recoveryExecution({kind,actorId:Number(animal.id.slice(7))});
        const target=game.structures.find(row=>row.id===animal.targetId);
        const purpose=animal.status==='retreating'?'retreat':target?.gate?'gate':'wall';
        return execution?.binding.reference.purpose===purpose?{kind,actorId:execution.actorId}:null;
      }
      if(!qualifyAnimalCrop){
        if(!nativeWorkerLifecycle)return null;
        const crop=shelteredCropCheckpointAnimal(game)===animal;
        if(!crop&&!nativeShelteredCenterActor(game,animal))return null;
        if(animal.status==='retreating'){
          if(game.structures[0].status!=='intact'||!crop&&!shelteredCenterRetreat(game))return null;
          const retreat=planner.nativeAnimalCropRouteExecution(animal.id);
          return retreat?.binding.reference.purpose==='retreat'?{kind:26,actorId:retreat.actorId}:null;
        }
        const execution=kind===27?planner.nativeAnimalCropStrikeExecution(animal.id):planner.nativeAnimalCropRouteExecution(animal.id,{allowArrivedApproach:true});
        return execution&&execution.binding.reference.purpose===(crop?undefined:'center')?{kind,actorId:execution.actorId}:null;
      }
      const execution=kind===27?planner.nativeAnimalCropStrikeExecution(animal.id):planner.nativeAnimalCropRouteExecution(animal.id,{allowArrivedApproach:true});
      return execution?{kind,actorId:execution.actorId}:null;
    }
    if(retainedWallRefugeRecovery())return {version:2,refuge:true,members:[],retainedFixedGate:true};
    if(nativeWorkerLifecycle&&civilShieldPhysicsAvailable()&&planner.nativeOrdinaryRefugeRecovery())
      return {version:2,refuge:true,members:[]};
    const pendingWorkers=frozenTaskWallRecovery()??pendingWorkerRecovery();
    if(pendingWorkers)return {version:2,pendingWorkers:true,members:pendingWorkers.members,
      ...(pendingWorkers.retainedFixedGate?{retainedFixedGate:true}:{})};
    const ordinary=ordinaryWorkerRecovery();
    if(ordinary)return {version:2,members:ordinary.members,...(ordinary.refuge?{refuge:true}:{}),
      ...(ordinary.repairedWall?{repairedWall:true}:{}),...(ordinary.retainedGateRemoval?{retainedGateRemoval:true}:{}),...(ordinary.retainedFixedGate?{retainedFixedGate:true}:{})};
    if(game.workers.length!==1)return null;
    const worker=game.workers[0],admission=worker.nativeRouteAdmission;
    const kindOfTask=admission==='native-task'?14:admission==='native-action'?15:admission==='native-delivery'?16:null;
    const stoppedTask=exactStoppedTaskRecovery(worker.id);
    if(stoppedTask)return stoppedTask.stroll&&hasAnimatingAcquiredWallRepair()?null:
      {kind:stoppedTask.stroll?12:24,actorId:stoppedTask.request.actorId};
    const stoppedHome=recoveryExecution({kind:25,actorId:worker.id});
    if(stoppedHome)return {kind:25,actorId:stoppedHome.actorId};
    if(kindOfTask&&nativeWorkerLifecycle&&civilShieldPhysicsAvailable()&&session.core.wasm.spatial_body_count()===1){
      const kind=kindOfTask;
      const execution=recoveryExecution({kind,actorId:worker.id});
      return execution&&worker.id==='worker-'+execution.actorId?{kind,actorId:execution.actorId}:null;
    }
    const settlement=recoveryExecution({kind:17,actorId:worker.id});
    if(settlement&&sameNativeWorldBoundary(settlement.binding.reference.worldBoundary,planner.nativeWorldResourceBoundary()))
      return {kind:17,actorId:settlement.actorId};
    if(!['native-home','native-idle-stroll','native-farm-arrival'].includes(admission))return null;
    const kind=admission==='native-home'?18:admission==='native-idle-stroll'?22:23;
    const bindings=kind===18?planner.nativeHomeRouteBindings():kind===22?planner.nativeIdleStrollBindings():planner.nativeFarmArrivalRouteBindings();
    if(bindings.length!==1)return null;
    const [{reference}]=bindings,request=reference.sourceRequest;
    if(worker.id!=='worker-'+reference.actorId||kind===18&&(request?.raidSpawnSequence||request?.recoveryHit))return null;
    return {kind,actorId:reference.actorId};
  }
  function recoveryGroup(route){
    if(encounterRecoveryLoss)return heldEncounterRecovery(route)?.group??null;
    if(recoveredHomeLoss||route.encounter==='pending-recovered-home'){
      const source=route.version===2&&route.encounter==='pending-recovered-home'&&heldRecoveredHome();
      return source&&route.members?.length===1&&route.members[0].kind===26&&route.members[0].actorId===source.approach.actorId?
        {executions:[source.approach],encounter:source.encounter}:null;
    }

    if(route.retainedShieldStrike===true){
      const live=route.version===2&&retainedShieldStrikeLoss&&planner.nativeRetainedShieldStrike();
      if(!live||route.members?.length!==1||route.members[0].kind!==27||route.members[0].actorId!==live.execution.actorId||
         Object.keys(route).some(key=>!['version','retainedShieldStrike','members'].includes(key)))return null;
      return {executions:[live.execution],retainedShieldStrike:live.retainedShieldStrike};
    }
    if((stoppedGateTaskLoss?.sources.length||stoppedGateTaskLoss?.farms?.length)&&route.version===2){
      if(Object.keys(route).some(key=>!['version','members','idleCyclePhases'].includes(key)))return null;
      const live=ordinaryWorkerRecovery(stoppedGateTaskLoss);
      return live&&JSON.stringify(route.members)===JSON.stringify(live.members)?live:null;
    }
    if(route.refugeGates||gatedRefugeHold){
      const source=route.refugeGates===true&&route.version===2&&route.refuge===true&&route.members?.length===0&&heldGatedRefuge();
      return source?{executions:[],...source}:null;
    }
    if(!gateMotionLoss&&!route.gateMotion&&game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))&&
       (hasNightClosingGate()||planner.nativeRefugeClosingGateRecovery({retainedNight:true})?.gateMotion.pendingApproach))
      return null;
    if(route.pendingGateMotion===true){
      const source=pendingGateMotionSource(gateMotionLoss);
      return source&&matchesClosingGateRecoveryRoute('pendingGateMotion',route,source)?
        {executions:source.execution?[source.execution]:[],pendingGateMotion:source.pendingGateMotion}:null;
    }
    if(route.gateMotion===true){
      const source=planner.nativeRefugeClosingGateRecovery({retainedNight:!gateMotionLoss?.acquired});
      if(!source||!matchesClosingGateRecoveryRoute('gateMotion',route,source))return null;
      if(!source.execution)return gateMotionLoss?.unattended||source.gateMotion.pendingApproach?
        {executions:[],gateMotion:source.gateMotion}:null;
      return {executions:[source.execution],gateMotion:source.gateMotion};
    }
    if(route.version!==2){
      if(route.kind===12&&hasAnimatingAcquiredWallRepair())return null;

      const farm=route.kind===23&&heldEncounterFarm();
      if(farm)return farm.farm.actorId===route.actorId?{executions:[farm.farm],pendingApproach:farm.pending,flightFarm:farm.birth}:null;
      const execution=recoveryExecution(route);
      if(route.nightHomeAt!==undefined||nightHomeLoss)return execution&&route.kind===18&&nightHomeLossCurrent(nightHomeLoss)&&
        execution.actorId===nightHomeLoss.execution.actorId&&route.nightHomeAt===nightHomeLoss.at?
        {executions:[execution],nightHomeAt:nightHomeLoss.at}:null;
      if(route.kind===18&&execution?.binding.reference.sourceRequest?.raidSpawnSequence){
        const waiting=heldEncounterApproach()??planner.nativeRestoredFlightMotion();
        return waiting?.home.actorId===route.actorId?{executions:[waiting.home],pendingApproach:waiting.pending}:null;
      }
      return execution&&!execution.binding.reference.sourceRequest?.recoveryHit?{executions:[execution]}:null;
    }
    if(route.cropWave){
      const strike=strikeEndpointAdvance;
      const wave=retainedShieldStrikeLoss?.completed?planner.nativeCompletedShieldStrike():
        strike?.source&&strike.lossHoldId?heldCenterStrikeSuccessor(strike):heldCropWaveGroup();
      return wave?.cropWave.raidId===route.cropWave&&route.members.length===wave.executions.length&&
        route.waitingBirthAt===wave.cropWave.waitingBirthAt&&route.pendingBirthAt===wave.cropWave.pendingBirthAt&&
        route.intermission?.nextWaveIndex===wave.cropWave.intermission?.nextWaveIndex&&
        route.intermission?.lastActorId===wave.cropWave.intermission?.lastActorId&&
        route.members.every(({kind,actorId},i)=>wave.executions[i].actorId===actorId&&
          wave.executions[i].binding.reference.kind===kind)?wave:null;
    }
    if(route.guardianFall){
      const guardianFall=guardianFallRecovery();
      return guardianFall?.actor===route.actorId&&route.members.length===0?{executions:[],guardianFall}:null;
    }
    if(route.pendingFlight){

      const pendingFlight=heldEncounterPendingHome()??planner.nativeRestoredPendingFlight();
      return pendingFlight&&route.members.length===0?{executions:[],pendingFlight}:null;
    }
    if(route.pendingWorkers){
      const pending=frozenTaskWallRecovery()??pendingWorkerRecovery();
      return pending&&!!pending.retainedFixedGate===!!route.retainedFixedGate&&pending.members.length===route.members.length&&
        pending.members.every(({kind,actorId},i)=>route.members[i].kind===kind&&route.members[i].actorId===actorId)?pending:null;
    }
    if(route.retainedFixedGate===true&&[26,27].includes(route.members.at(-1)?.kind)){
      if(Object.keys(route).some(key=>!['version','retainedFixedGate','members'].includes(key)))return null;
      const source=gateRuinRouteRecovery();
      const members=source&&gateRuinRecoveryMembers(source);
      return members&&members.length===route.members.length&&route.members.every(({actorId,kind},i)=>
        members[i].actorId===actorId&&members[i].kind===kind)?source:null;
    }
    if(route.pendingGateRuin===true){
      if(Object.keys(route).some(key=>!['version','pendingGateRuin','members'].includes(key)))return null;
      const source=pendingGateRuinRecovery();
      return source&&route.members.length===source.executions.length&&
        route.members.every((member,i)=>member.kind===26&&source.executions[i].actorId===member.actorId)?source:null;
    }
    if(route.pendingGateApproach===true){
      if(Object.keys(route).some(key=>!['version','pendingGateApproach','members'].includes(key)))return null;
      const source=heldPendingRuinApproach();
      return source&&route.members.length===1&&route.members[0]?.kind===18&&
        route.members[0].actorId===source.executions[0].actorId?source:null;
    }
    if(route.retainedFixedGate===true&&!route.refuge&&route.members.length===0){
      if(Object.keys(route).every(key=>['version','retainedFixedGate','members'].includes(key)))
        return stationaryGateRuinRecovery();
    }
    if(route.refuge&&route.members.length===0){
      if(route.retainedFixedGate===true)return retainedWallRefugeRecovery();
      const refuge=civilShieldPhysicsAvailable()&&nativeWorkerLifecycle&&planner.nativeOrdinaryRefugeRecovery();
      return refuge?{executions:[],refuge}:null;
    }
    if(!route.ruin&&!route.pendingRuin&&!route.encounter&&
       nativeOrdinaryRecoveryKinds(route.members.map(({kind})=>kind),!!route.refuge,route.repairedWall===true,route.retainedGateRemoval===true,
         route.retainedFixedGate===true?planner.nativeRetainedFixedGate():null)){
      const ordinary=ordinaryWorkerRecovery();
      return ordinary&&!!ordinary.refuge===!!route.refuge&&!!ordinary.repairedWall===!!route.repairedWall&&
        !!ordinary.retainedGateRemoval===!!route.retainedGateRemoval&&!!ordinary.retainedFixedGate===!!route.retainedFixedGate&&
        route.members.length===ordinary.members.length&&ordinary.members.every(({kind,actorId},i)=>
        kind===route.members[i].kind&&actorId===route.members[i].actorId)?ordinary:null;
    }
    if(route.ruin||route.pendingRuin){
      const pending=route.pendingRuin&&centerRuinAdvance?.published&&centerRuinAdvance.uncommitted?.source;
      const source=route.ruin?planner.nativeCenterRuinRouteRecovery():pending&&planner.nativePendingCenterRuinRecovery(pending);
      if(!source)return null;
      const {execution,home,...evidence}=source;
      const executions=home?[home,execution]:[execution];
      const kinds=home?[18,execution.binding.reference.kind]:[execution.binding.reference.kind];
      return route.members.length===executions.length&&executions.every(({actorId},i)=>
        route.members[i].actorId===actorId&&route.members[i].kind===kinds[i])?{executions,...evidence}:null;
    }
    if(route.refuge||route.encounter===true){
      const [member]=route.members;
      if(route.members.length!==1||(member.kind!==26&&(!route.refuge||member.kind!==27)))return null;
      const source=route.encounter===true?planner.nativeEncounterFallRecovery('retreat'):
        planner.nativeRefugeCropRecovery(member.kind);
      if(!source||member.actorId!==source.execution.actorId||member.kind!==source.execution.binding.reference.kind)return null;
      const {execution,...evidence}=source;
      return {executions:[execution],...evidence};
    }
    if(route.members.length!==2||route.members[0].kind!==18||![26,27].includes(route.members[1].kind))return null;
    const pair=planner.nativeRaidFlightRecoveryExecutions(route.members[1].kind);
    return pair&&pair.every((row,i)=>row.actorId===route.members[i].actorId)?{executions:pair,flightHome:pair[0].binding}:null;
  }
  const authority={
    // Pending route resources alone do not mean a worker is still indoors.
    // The physical registry owns first admission through the village entrance.
    awaitingFarmEntry(worker){
      return !!nativeBodies && worker.nativeRouteAdmission==='pending-farm-arrival-resources' &&
        nativeBodies.id(worker.id)===undefined;
    },
    prepareNativeStructureCommand,beginNativeStructureCommand,finishNativeStructureCommand,

    confirmColdWaveTerrainPublication(through){
      if(closed||coldWaveTerrainPublication===null||through!==sequence||through!==coldWaveTerrainPublication.sequence)
        throw Error('Cold raid terrain publication changed before confirmation');
      const manifest=getTerrainManifest?.();
      if(!manifest?.epoch||!Array.isArray(manifest.chunks)||coldWaveTerrainPublication.keys.some(key=>
        !manifest.chunks.some(({cx,cz,revision})=>`${cx},${cz}`===key&&Number.isSafeInteger(revision)&&revision>0)))
        throw Error('Cold raid terrain manifest does not contain the confirmed batch');
      coldWaveTerrainPublication=null;
      nativeProduction.wake();
    },

    captureHeldCropWave(receipt){
      if(!nativeProduction?.isQuiesced(receipt))return null;
      const group=heldCropWaveGroup();
      if(!group)return null;
      const {executions,cropWave:{at,raidId,pending,finished,waiting,unacquired,waitingBirthAt,pendingBirthAt,intermission},worldBoundary}=group;
      const members=executions.map(execution=>recoveryMember(execution.binding.reference.kind,execution,worldBoundary));
      return structuredClone({at,raidId,pending,finished,...(waiting?{waiting}:{}),
        ...(unacquired?{unacquired:true}:{}),
        ...(waitingBirthAt!==undefined?{waitingBirthAt}:{}),...(pendingBirthAt!==undefined?{pendingBirthAt}:{}),
        ...(intermission?{intermission}:{}),worldBoundary,members});
    },
    needsCropWaveLossPublication(receipt){
      const loss=cropWaveSubmissionLoss;
      return !!loss?.retired&&loss.publishedSequence===null&&nativeProduction.isQuiesced(receipt);
    },

    needsTaskLossPublication(receipt){
      return !!taskLossPublication&&!taskLossPublication.published&&nativeProduction.isQuiesced(receipt);
    },

    async terminalWorkerRoute({lossHoldId=null}={}){
      if(nativeProduction?.status().phase!=='suspended')return null;
      if(encounterFlightCut?.loss&&encounterFlightCut.loss.id!==lossHoldId)throw Error('Exact encounter flight loss hold required');
      if(encounterRecoveryLoss&&encounterRecoveryLoss.id!==lossHoldId)throw Error('Exact encounter recovery hold required');
      if(recoveredHomeLoss&&recoveredHomeLoss.id!==lossHoldId)throw Error('Exact recovered Home loss hold required');
      if(retainedShieldStrikeLoss&&retainedShieldStrikeLoss.holdId!==lossHoldId)throw Error('Exact retained Shield strike loss hold required');
      if(fixedGateLoss&&fixedGateLoss.holdId!==lossHoldId)throw Error('Exact fixed gate loss hold required');
      const {current,pending,cohort}=nativeIntentControl.connections();
      if(!current||pending||cohort.consumers!==1)return null;
      let route=recoveryRoute();
      const unpublished=!route&&Number.isSafeInteger(lossHoldId)&&lossHoldId>0&&pendingWorkerRecovery({unpublishedTask:true});
      if(unpublished)route={version:2,pendingWorkers:true,members:unpublished.members};
      if(!route)return null;
      const cut=planner.nativeWorldResourceBoundary(),routes=route.members??[route],group=unpublished||recoveryGroup(route),executions=group?.executions;
      const publication=sequence;
      if(!executions||!sameNativeWorldBoundary(current.worldBoundary,cut)||
         !route.members&&!sameNativeWorldBoundary(cut,executions[0].binding.reference.worldBoundary)||
         executions.some((execution,i)=>!recoverableExecution(routes[i].kind,execution,group)))return null;
      const retirement=await nativeIntentControl.waitForTerminalDraw();
      const live=unpublished?pendingWorkerRecovery({unpublishedTask:true}):recoveryGroup(route);
      if(nativeProduction.status().phase!=='suspended'||!sameNativeWorldBoundary(cut,planner.nativeWorldResourceBoundary())||
         !live||JSON.stringify(live)!==JSON.stringify(group)||
         live.executions.some((execution,i)=>!recoverableExecution(routes[i].kind,execution,live)))
        throw Error('Native assignments changed while waiting for terminal draw');
      const idleCyclePhases=retiredCyclePhases(inheritedRecoveryCycles(live,route),retirement);
      if(!idleCyclePhases)return null;
      const last=nativeProduction.status().last;
      // Draw can submit Home before a snapshot publishes the acquired worker pose.
      const unpublishedHome=route.kind===18&&group.pendingApproach?.purpose==='retreat'&&savedEncounter?.retreat&&
        game.pauses.includes('loading-reveal')&&last?.kind==='home-route'&&last.status==='committed'&&
        last.publicationSequence===publication;
      if(unpublished||unpublishedHome){
        if(taskLossPublication||publication!==sequence)throw Error('Acquired worker route loss publication changed before retirement');
        taskLossPublication={holdId:lossHoldId,publication,at:game.elapsed,worldBoundary:cut,group,
          ...(unpublishedHome?{route}:{}),published:false,replacementProved:false};
      }
      return idleCyclePhases.length?{...route,idleCyclePhases}:route;
    },
    async attachNativeResourcePreparation(port,transportSession){
      if(closed||presentation==='none'||nativeResourcePreparation&&!['closed','failed'].includes(nativeResourcePreparation.status().phase))throw Error('Native resource attachment unavailable');
      nativeResourcePreparation?.dispose();
      const connection=createNativeResourcePreparationConnection({port,session:transportSession});nativeResourcePreparation=connection;
      try{const ready=await connection.ready;nativeProduction?.wake();return ready;}catch(error){if(nativeResourcePreparation===connection)nativeResourcePreparation=null;connection.dispose();throw error;}
    },
    nativeResourcePreparationStatus:()=>nativeResourcePreparation?.status()??null,
    async flushNativeResourcePreparation({allowRetired=false,forLostDraw=false,lossHoldId=null}={}){
      if(closed)return Promise.reject(Error('Simulation authority is closed'));
      if(typeof allowRetired!=='boolean'||typeof forLostDraw!=='boolean'||forLostDraw&&!allowRetired)
        throw TypeError('Invalid native resource recovery mode');
      if(lossHoldId!==null&&(!forLostDraw||!Number.isSafeInteger(lossHoldId)||lossHoldId<1))
        throw TypeError('Invalid encounter recovery hold');
      if(allowRetired&&nativeProduction&&nativeProduction.status().phase!=='suspended')return Promise.reject(Error('Native resource retirement requires suspended production'));
      const presentingRuin=forLostDraw&&centerRuinSubmission;
      if(presentingRuin){
        await presentingRuin.presentation;
        return presentingRuin.resources.settleForRecovery({waitForRetirement:true});
      }
      const encounter=forLostDraw&&encounterDraftAdvance?.acquired;
      const ruin=forLostDraw&&centerRuinAdvance?.lossRequested&&centerRuinAdvance.uncommitted;
      if(encounter||ruin){
        const owner=encounter?encounterDraftAdvance:centerRuinAdvance;
        const {consumer,resources,boundary}=encounter??{consumer:owner.consumer,resources:owner.resources,boundary:ruin.worldBoundary};
        if(owner.lossClaim)throw Error('Native advance loss is already owned');
        const retirement=(async()=>{
          const terminal=ruin?Promise.resolve(owner.fenceSettled).then(()=>consumer.waitForTerminalDraw()):consumer.waitForTerminalDraw();
          const [retired]=await Promise.all([resources.settleForRecovery({waitForRetirement:true}),terminal]);
          if(closed||(encounter?encounterDraftAdvance:centerRuinAdvance)!==owner||consumer!==nativeIntentControl||
             resources!==nativeResourcePreparation||nativeProduction.status().phase!=='suspended'||
             !sameNativeWorldBoundary(boundary,consumer.connections().current?.worldBoundary)||
             !sameNativeWorldBoundary(boundary,planner.nativeWorldResourceBoundary()))
            throw Error('Retirement changed the native advance cut');
          return retired;
        })();
        if(lossHoldId===null)return retirement;
        let resolve,reject;
        const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
        promise.catch(()=>{});
        owner.lossClaim={holdId:lossHoldId,retirement,resolve,reject};
        owner.waitingForLossClaim?.();
        const retired=await retirement;
        await promise;
        return retired;
      }
      return (allowRetired?nativeResourcePreparation?.settleForRecovery():nativeResourcePreparation?.flush())??Promise.resolve(null);
    },
    pendingWaveAdmission,
    captureSceneMotion({workers=false,anchorMs=performance.timeOrigin+performance.now()}={}){
      if(closed||presentation!=='none'||!nativeProduction)throw Error('Native motion observation unavailable');
      const clock=planner.nativeCausalClock();
      if(!clock||clock.committedThrough!==game.elapsed)throw Error('Motion observation lacks a committed clock');
      const actors=[];
      for(const animal of game.raid?.animals??[]){
       if(animal.status==='gone')continue;
       const {id,species,status,x,z}=animal,bodyId=nativeBodies.id(id);
       if(!bodyId)throw Error('Native animal lacks a body');
       actors.push({id,species,status,bodyId,x,z,yaw:animal.heading??0,phase:animal.motionPhase??0,
         ...(status==='attacking'?{attackId:animal.attackId,animation:animal.animation,attackDuration:animal.attackDuration,attackRemaining:animal.attackRemaining}:{}),
         program:planner.animalMotionProgram(id,bodyId,game.elapsed)});
      }
      if(workers)for(const worker of game.workers){
       const {id,profile,status,x,z}=worker,bodyId=nativeBodies.id(id);
       if(!bodyId||planner.nativeWorkerHomeInactive(id))continue;
       actors.push({id,bodyId,profile,status,x,z,yaw:worker.heading??0,phase:worker.walkPhase??0,
        crateId:worker.crateId??null,running:!!worker.running,gateWaiting:!!worker.gateWaiting,
        program:nativeProduction.workerProgram(worker,bodyId,game.elapsed)});
      }
      return {sequence,elapsed:game.elapsed,paused:clock.paused,rate:clock.rate,anchorMs,
        raidId:game.raid?.id??null,actors,...(workers?{motors:planner.observedGateMotors()}: {})};
    },
    nativeIntentProductionStatus:()=>nativeProduction?{...nativeProduction.status(),publicationSequence:sequence}:{phase:nativeRestoration?'unsupported-cohort':'inactive',fault:null,active:null,last:null},
    quiesceNativeIntentProduction({forLostDraw=false,lossHoldId=null}={}){
      if(forLostDraw){
        if(encounterRecoveryLoss)return encounterRecoveryLoss.id===lossHoldId?encounterRecoveryLoss.retirement:
          Promise.reject(Error('Exact encounter recovery hold required'));
        const active=nativeProduction.status().active??nativeProduction.retiredEncounterFlightPreparation();
        const pending=active?.kind==='home-route'&&pendingRecoveredHomeSource(active.actorId);
        if(pending&&(active.source===undefined||active.source===JSON.stringify(pending.home)))
          return retireRecoveredHome(active,pending,lossHoldId);
      }
      const flight=forLostDraw&&(encounterFlightCut??gatedEncounterFarm()??gatedEncounterPendingHome()??gatedEncounterApproach());
      if(flight){
        const hold=quiesceEncounterFlight(flight,lossHoldId);
        if(hold)return hold;
      }
      const home=forLostDraw&&nightHomeEndpoint();
      if(home&&recoverableNightHomeArrivalSource(game.workers[0],home)){
        if(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||nightHomeLoss)
          return Promise.reject(Error('Invalid night Home recovery hold'));
        const owner=nightHomeAdvance??nightHomeRecoveryOwner(home);
        nightHomeLoss=owner;
        owner.lossHoldId=lossHoldId;
        owner.retirement=Promise.all([
          nativeProduction.quiesce({cancelHomeArrival:owner.worker.id}),
          owner.resources.settleForRecovery({waitForRetirement:true}),owner.consumer.waitForTerminalDraw()
        ]).then(([receipt,callbacks,draw])=>{
          if(!callbacks?.terminal||!callbacks.callbacksSettled||!draw||!nightHomeLossCurrent(owner)||!nativeProduction.isQuiesced(receipt))
            throw Error('Retirement changed the night Home endpoint');
          owner.receipt=receipt;
          return receipt;
        });
        owner.retirement.catch(()=>{});
        owner.waitingForLossClaim?.();
        if(!owner.done)return owner.retirement;
        return Promise.all([owner.done,owner.retirement]).then(([result,receipt])=>{
          if(result.nightHomeRecoveryCut?.holdId!==lossHoldId)throw Error('Night Home loss did not publish its held boundary');
          return receipt;
        });
      }
      const opening=openingHomeAdvance;
      if(forLostDraw&&opening&&openingHomeSourceCurrent(opening)){
        if(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||opening.lossHoldId||!opening.done)
          return Promise.reject(Error('Invalid opening Home loss hold'));
        opening.lossHoldId=lossHoldId;
        opening.retirement=Promise.all([
          nativeProduction.quiesce({cancelHomePreparation:true}),
          opening.resources.settleForRecovery({waitForRetirement:true}),
          opening.consumer.waitForTerminalDraw()
        ]).then(([receipt,callbacks])=>{
          if(!callbacks.terminal||!callbacks.callbacksSettled||!openingHomeSourceCurrent(opening)||!nativeProduction.isQuiesced(receipt))
            throw Error('Retirement changed the opening Home source');
          return receipt;
        });
        opening.retirement.catch(()=>{});
        opening.waitingForLossClaim?.();
        return Promise.all([opening.done,opening.retirement]).then(([result,receipt])=>{
          if(result.pendingFlightRecoveryCut?.holdId!==lossHoldId)
            throw Error('Opening Home loss did not publish its held boundary');
          return receipt;
        });
      }
      const closing=gateMotionAdvance;
      if(forLostDraw&&!closed&&closing&&recoverableGateMotion(closing)&&closing.receipt&&
         sameNativeWorldBoundary(closing.acquired??closing.previous,planner.nativeWorldResourceBoundary())){
        if(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||closing.lossHoldId||!closing.done)
          return Promise.reject(Error('Invalid cold gate loss hold'));
        closing.lossHoldId=lossHoldId;
        closing.waitingForLossClaim?.();
        if(!closing.acquired)closing.controller.abort();
        return closing.done.then(result=>{
          if(result.gateMotionRecoveryCut?.holdId!==lossHoldId||!closing.retirement||!nativeProduction.isQuiesced(closing.receipt))
            throw Error('Cold gate loss failed to publish its held boundary');
          return closing.receipt;
        });
      }
      if(forLostDraw&&centerRuinAdvance?.quiescence&&centerRuinAdvance.consumer===nativeIntentControl&&
         centerRuinAdvance.resources===nativeResourcePreparation&&pendingRuinApproachCurrent(centerRuinAdvance)){
        const owner=centerRuinAdvance;
        owner.lossRequested=true;
        return owner.quiescence.then(receipt=>{
          if(!pendingRuinApproachCurrent(owner)||!nativeProduction.isQuiesced(receipt))
            throw Error('Retirement changed the pending center approach');
          return receipt;
        });
      }
      if(forLostDraw&&!closed&&centerRuinAdvance?.uncommitted&&!centerRuinAdvance.uncommitted.pendingApproach&&
         centerRuinAdvance.receipt&&!centerRuinAdvance.failure){
        const owner=centerRuinAdvance;
        owner.lossRequested=true;
        if(!owner.fenceSettled)owner.controller.abort();
        return Promise.resolve(owner.receipt);
      }
      if(forLostDraw&&!closed&&nativeResidencyAdvance?.regionWorld&&nativeResidencyAdvance.receipt&&
         !nativeResidencyAdvance.lossRequested&&nativeResourcePreparation&&
         sameNativeWorldBoundary(nativeResidencyAdvance.regionWorld,planner.nativeWorldResourceBoundary()))
        return suspendInterruptedTerrain(nativeResidencyAdvance);
      const carry=carryRaidAdvance;
      const advance=carry?.getAdvanceResult();
      if(forLostDraw&&!closed&&carry?.receipt&&advance&&carrySpawnRecoveryCurrent(carry)){
        if(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||carry.lossHoldId)
          return Promise.reject(Error('Invalid deferred Carry loss hold'));
        carry.lossHoldId=lossHoldId;
        carry.waitingForLossClaim?.();
        carry.controller.abort();
        return advance.then(result=>{
          if(result.carryRaidRecoveryCut?.holdId!==lossHoldId||carryRaidLoss!==carry||!carrySpawnRecoveryCurrent(carry))
            throw Error('Deferred Carry loss did not publish its source');
          return carry.receipt;
        });
      }
      if(forLostDraw){
        const owner=nativeStructurePreparation;
        if(owner?.fixedGateBinding)return retireCommittedFixedGate(owner.fixedGateBinding,owner.receipt,lossHoldId,owner);
        const cut=(!owner||owner.consumed&&owner.gateRemovalCut)&&committedGateStops;
        if(cut){
          const tasks=cut.sources.map(source=>committedStoppedGateTaskSource(source.reference.actorId));
          const farms=cut.farms;
          if((tasks.length||farms.length)&&tasks.every(Boolean)&&(!farms.length||committedGateFarmsCurrent(cut)))
            return retireCommittedStoppedGateRemoval({...cut,tasks},lossHoldId,owner);
        }
        if(owner?.gateRemovalCut||owner?.gateStopCut||owner?.fixedGateCut)return retirePreparedGateMutation(owner,lossHoldId);
      }
      if(shieldAdvance||centerRuinAdvance||carryRaidAdvance||nativeStructurePreparation||nativeResidencyAdvance)return Promise.reject(Error('Native production is held by a world mutation'));
      if(closed)return Promise.reject(Error('Simulation authority is closed'));
      if(centerRuinSubmission&&!forLostDraw)return centerRuinSubmission.presentation.then(()=>authority.quiesceNativeIntentProduction());
      if(forLostDraw&&lossHoldId!==null){
        if(!Number.isSafeInteger(lossHoldId)||lossHoldId<1)throw Error('Invalid crop submission loss identity');
        if(waveAdvance){
          waveAdvance.lossHoldId=lossHoldId;
          waveAdvance.waitingForLossClaim?.();
        }
        const commit=centerRuinSubmission?.commit;
        const loss=holdCropWaveSubmission(commit??nativeProduction?.pendingCropSubmission());
        if(commit&&!loss)throw Error('Center ruin lacks its committed recovery cut');
        if(loss){
          if(loss.holdId!==null&&loss.holdId!==lossHoldId)throw Error('Crop submission loss already has a hold');
          loss.holdId=lossHoldId;
          loss.waitingForLossClaim?.();
        }
      }
      const guardian=forLostDraw&&currentGuardianExit(game.raid?.animals[0]?.id);
      const active=forLostDraw&&nativeProduction?.status().active;
      const strikeOwner=forLostDraw&&strikeEndpointAdvance;
      const strikeKind=strikeOwner?.source?'animal-crop-route':'animal-crop-strike';
      const strike=strikeOwner&&(!active||active.kind===strikeKind&&active.actorId===strikeOwner.actorId)&&strikeOwner;
      if(strike){
        const source=heldCenterStrikeAdvance(strike);
        if(!source||!Number.isSafeInteger(lossHoldId)||lossHoldId<1||strike.lossHoldId||!strike.done)
          throw Error('Invalid held center strike endpoint');
        strike.lossHoldId=lossHoldId;
        strike.waitingForLossClaim?.();
        const cancelCrop={kind:strikeKind,actorId:strike.actorId,
          requestSequence:strike.requestSequence??source.execution.binding.reference.requestSequence};
        return nativeProduction.quiesce({cancelCrop}).then(async receipt=>{
          const result=await strike.done;
          if(result.strikeEndpointRecoveryCut?.holdId!==lossHoldId||!heldCenterStrikeAdvance(strike)||!nativeProduction.isQuiesced(receipt))
            throw Error('Center strike endpoint changed during retirement');
          strike.receipt=receipt;
          return receipt;
        });
      }
      const successor=forLostDraw&&active?.kind==='animal-crop-route'?centerStrikeSuccessor():null;
      if(successor&&successor.actorId===active.actorId&&successor.requestSequence===active.requestSequence){
        if(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||strikeEndpointAdvance)
          throw Error('Invalid held strike successor');
        successor.lossHoldId=lossHoldId;
        strikeEndpointAdvance=successor;
        return nativeProduction.quiesce({cancelCrop:active}).then(receipt=>{
          if(!heldCenterStrikeSuccessor(successor)||!nativeProduction.isQuiesced(receipt))
            throw Error('Strike successor changed during retirement');
          successor.receipt=receipt;
          return receipt;
        });
      }
      const requestSequence=active&&recoverableCropWaveRequest(active.kind,active.actorId);
      const cancelCrop=guardian?{kind:'animal-crop-route',actorId:guardian.animal.id,requestSequence:guardian.pending.requestSequence}:
        requestSequence?{...active,requestSequence}:null;
      const refuge=forLostDraw&&!gateMotionAdvance&&Number.isSafeInteger(lossHoldId)&&lossHoldId>0&&civilShieldPhysicsAvailable()&&planner.nativeGatedRefugeRecovery();
      const closingBeforeRaid=forLostDraw&&!gateMotionAdvance&&!game.raid&&lossHoldId!==null&&civilShieldPhysicsAvailable()&&
        planner.nativeRefugeClosingGateRecovery()?.gateMotion;
      if(closingBeforeRaid&&gateMotionLoss)return Promise.reject(Error('Closing gate motion already has a recovery hold'));
      const source=forLostDraw&&nativeEncounter&&!encounterDraftAdvance&&civilShieldPhysicsAvailable()&&encounterRecoverySource();
      if(source&&(!Number.isSafeInteger(lossHoldId)||lossHoldId<1))
        return Promise.reject(Error('Encounter recovery needs a loss hold'));
      const completedShield=forLostDraw&&civilShieldPhysicsAvailable()&&planner.nativeCompletedShieldStrike();
      const retainedStrike=completedShield||forLostDraw&&civilShieldPhysicsAvailable()&&planner.nativeRetainedShieldStrike();
      if(retainedStrike&&(!Number.isSafeInteger(lossHoldId)||lossHoldId<1||retainedShieldStrikeLoss))
        return Promise.reject(Error('Retained Shield strike needs its own loss hold'));
      const retainedRuin=forLostDraw?planner.nativeRetainedFixedGate():null,ruin=retainedRuin?.binding;
      const frozen=ruin?.reference.collapse&&frozenTaskWallRecovery(retainedRuin)?.pendingWorkers.task.request;
      const quiescence=nativeProduction?.quiesce({cancelCrop,cancelHomePreparation:forLostDraw,cancelAnimalPreparation:forLostDraw,cancelCivilSuccessor:forLostDraw,cancelTaskStartPreparation:forLostDraw,cancelDeliveryRestorePreparation:forLostDraw,cancelStoppedHome:forLostDraw,
        ...(frozen?{cancelTask:{actorId:'worker-'+frozen.actorId,taskId:'task-'+frozen.taskId}}:{})})??Promise.resolve(null);
      if(retainedStrike){
        const loss={holdId:lossHoldId,receipt:null,replacementProved:false,completed:!!completedShield};
        retainedShieldStrikeLoss=loss;
        return quiescence.then(receipt=>{
          if(!receipt||JSON.stringify(loss.completed?planner.nativeCompletedShieldStrike():planner.nativeRetainedShieldStrike())!==JSON.stringify(retainedStrike))
            throw Error('Retained Shield strike changed before retirement');
          loss.receipt=receipt;
          return receipt;
        });
      }
      const sheltered=forLostDraw&&lossHoldId!==null&&shelteredShieldRecovery(shelteredWorkdayShield);
      if(sheltered){
        if(shelteredShieldLoss)return Promise.reject(Error('Sheltered Shield already has a recovery hold'));
        const loss={holdId:lossHoldId,receipt:null,source:sheltered.pendingWorkers,replacementProved:false};
        shelteredShieldLoss=loss;
        return quiescence.then(receipt=>{
          if(!receipt||!samePendingWorkerRecovery(shelteredShieldRecovery(shelteredWorkdayShield)?.pendingWorkers,loss.source))
            throw Error('Sheltered Shield changed before retirement');
          loss.receipt=receipt;
          return receipt;
        });
      }
      if(frozen)return quiescence.then(receipt=>retireCommittedFixedGate(ruin,receipt,lossHoldId,null,true));
      if(ruin?.reference.collapse&&(shelteredWallRecovery(ruin.reference)||
         (stationaryGateRuinRecovery()??gateRuinRouteRecovery()??retainedWallRefugeRecovery()??ordinaryWorkerRecovery())?.retainedFixedGate?.binding===ruin))
        return quiescence.then(receipt=>retireCommittedFixedGate(ruin,receipt,lossHoldId));
      if(source){
        const owner={id:lossHoldId,source:JSON.stringify(source),retirement:null,receipt:null,replacementProved:false};
        encounterRecoveryLoss=owner;
        owner.retirement=quiescence.then(receipt=>{
          if(!receipt||closed||!heldEncounterRecovery())throw Error('Encounter recovery cut changed before retirement');
          owner.receipt=receipt;
          return receipt;
        });
        return owner.retirement;
      }
      if(closingBeforeRaid){
        const owner={acquired:closingBeforeRaid.worldBoundary,unattended:true,lossHoldId,receipt:null};
        const at=game.elapsed;
        gateMotionLoss=owner;
        return quiescence.then(receipt=>{
          const current=planner.nativeRefugeClosingGateRecovery()?.gateMotion;
          if(!receipt||closed||game.raid||game.elapsed!==at||!sameNativeWorldBoundary(current?.worldBoundary,owner.acquired))
            throw Error('Closing gate motion changed before retirement');
          owner.receipt=receipt;
          return receipt;
        });
      }
      // The publication floor must include the interrupted FIFO command.
      if(forLostDraw&&waveAdvance&&lossHoldId!==null){
        const {done}=waveAdvance;
        return Promise.all([quiescence,done]).then(([receipt])=>receipt);
      }
      if(!refuge)return quiescence;
      if(gatedRefugeHold)return Promise.reject(Error('Gated refuge already has a recovery hold'));
      gatedRefugeHold={source:refuge,holdId:lossHoldId,receipt:null,replacementProved:false};
      return quiescence.then(receipt=>{
        if(!receipt||!heldGatedRefuge())throw Error('Gated refuge changed before retirement');
        gatedRefugeHold.receipt=receipt;
        return receipt;
      });
    },
    resumeNativeIntentProduction(receipt){

      const flightLoss=encounterFlightCut?.loss;
      if(flightLoss&&(flightLoss.receipt!==receipt||!flightLoss.replacementProved||!(heldEncounterFarm()||heldEncounterApproach()||heldEncounterPendingHome())||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held encounter flight');
      if(closed)throw Error('Simulation authority is closed');
      if(centerRuinSubmission)throw Error('Center ruin still awaits its submitted frame');
      const strike=strikeEndpointAdvance;
      if(strike?.lossHoldId&&(strike.receipt!==receipt||!strike.replacementProved||!heldCenterStrikeAdvance(strike)||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held center strike endpoint');
      if(carryRaidLoss&&(carryRaidLoss.receipt!==receipt||!carryRaidLoss.replacementProved||
         nativeResourcePreparation?.status().phase!=='running'||!carrySpawnRecoveryCurrent(carryRaidLoss)))
        throw Error('Replacement has not submitted the held Carry source');
      if(gateMotionLoss&&(gateMotionLoss.receipt!==receipt||!gateMotionLoss.replacementProved||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held gate motion source');
      if(nightHomeLoss&&(nightHomeLoss.receipt!==receipt||!nightHomeLoss.replacementProved||!nightHomeLossCurrent(nightHomeLoss)||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held night Home endpoint');
      if(gatedRefugeHold&&(gatedRefugeHold.receipt!==receipt||!gatedRefugeHold.replacementProved||!heldGatedRefuge()||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held gated refuge');
      const owner=encounterDraftAdvance??centerRuinAdvance;
      if(owner&&(owner.receipt!==receipt||!owner.replacementProved||
         (nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false)))
        throw Error('Interrupted advance still owns native production');
      const cropLoss=cropWaveSubmissionLoss;
      if(cropLoss?.retired&&(!cropLoss.replacementProved||!nativeProduction.isQuiesced(receipt)))
        throw Error('Replacement has not submitted the acquired crop frame');
      if(taskLossPublication&&(!taskLossPublication.replacementProved||!nativeProduction.isQuiesced(receipt)||
         nativeResourcePreparation?.status().phase!=='running'))throw Error('Replacement has not submitted the acquired Task frame');
      if(retainedShieldStrikeLoss&&(retainedShieldStrikeLoss.receipt!==receipt||!retainedShieldStrikeLoss.replacementProved||
         !(retainedShieldStrikeLoss.completed?planner.nativeCompletedShieldStrike():planner.nativeRetainedShieldStrike())||nativeResourcePreparation?.status().phase!=='running'||
         nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held Shield strike');
      if(shelteredShieldLoss&&(shelteredShieldLoss.receipt!==receipt||!shelteredShieldLoss.replacementProved||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held sheltered Shield world');
      if(fixedGateLoss&&(fixedGateLoss.receipt!==receipt||!fixedGateLoss.replacementProved||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held fixed gate world');
      if(recoveredHomeLoss&&(recoveredHomeLoss.receipt!==receipt||!recoveredHomeLoss.replacementProved||!heldRecoveredHome()||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held recovered Home');
      if(encounterRecoveryLoss&&(encounterRecoveryLoss.receipt!==receipt||!encounterRecoveryLoss.replacementProved||!heldEncounterRecovery()||
         nativeResourcePreparation?.status().phase!=='running'||nativeIntentControl.connections().current?.closed!==false))
        throw Error('Replacement has not submitted the held encounter cut');
      const stoppedGateTask=stoppedGateTaskLoss;
      if(stoppedGateTask&&(!stoppedGateTask.replacementProved||stoppedGateTask.receipt!==receipt||!nativeProduction.isQuiesced(receipt)||
         nativeResourcePreparation?.status().phase!=='running'||
         stoppedGateTask.active&&!activeGateStopRecoveryCurrent(stoppedGateTask.active)||
         !stoppedGateFarmsCurrent(stoppedGateTask.farms)||
         stoppedGateTask.sources.some(source=>!sameTask25RecoverySource(stoppedGateTaskLossSource(stoppedGateTask,source),source))))
        throw Error('Replacement has not submitted the retained Stop25 task or restored its resources');
      if(nativeProduction){
        // Hosted replays the interrupted substep before admitting the next
        // graphical action. Do not start Strike27 against the old world here.
        if(carryRaidLoss?.acquired)finishCarryRaidAnimal(carryRaidLoss);
        const replannedStoppedTask=stoppedGateTask&&!stoppedGateTask.committed&&replanStructureTasks(stoppedGateTask.owner);
        if(replannedStoppedTask)stoppedTaskProjectionUnpublished=true;
        // The replacement still displays Stop25. The next publication must
        // establish the pending Task14 before its rig can prepare that route.
        const resumed=nativeProduction.resume(receipt,{deferWake:!!replannedStoppedTask||!!carryRaidLoss||
          owner===centerRuinAdvance&&!!owner&&!owner.uncommitted?.pendingApproach});
        if(resumed&&stoppedGateTask)stoppedGateTaskLoss=null;
        if(resumed&&owner)encounterDraftAdvance=centerRuinAdvance=null;
        if(resumed&&cropLoss)cropWaveSubmissionLoss=null;
        if(resumed&&taskLossPublication)taskLossPublication=null;
        if(resumed&&fixedGateLoss)fixedGateLoss=null;
        if(resumed&&strike?.lossHoldId)strikeEndpointAdvance=null;
        if(resumed&&retainedShieldStrikeLoss)retainedShieldStrikeLoss=null;
        if(resumed&&shelteredShieldLoss)shelteredShieldLoss=null;
        if(resumed&&gateMotionLoss)gateMotionLoss=null;
        if(resumed&&nightHomeLoss)nightHomeLoss=null;
        if(resumed&&recoveredHomeLoss)recoveredHomeLoss=null;
        if(resumed&&encounterRecoveryLoss)encounterRecoveryLoss=null;
        if(resumed&&gatedRefugeHold)gatedRefugeHold=null;
        if(resumed&&carryRaidLoss)carryRaidLoss=null;
        if(resumed&&flightLoss){
          if(encounterFlightCut.gated)encounterFlightCut=null;
          else encounterFlightCut.loss=null;
        }
        return resumed;
      }
      if(receipt!==null)throw TypeError('Invalid native production quiescence receipt');
      return true;
    },
    prepareNativeGateResources(resources,options){
      if(closed||!nativeResourcePreparation)return Promise.reject(Error('Native resource preparation unavailable'));
      return nativeResourcePreparation.prepareNativeGateResources(resources,options);
    },
    prepareNativeResumeResources(resources,options){
      if(closed||!nativeResourcePreparation)return Promise.reject(Error('Native resource preparation unavailable'));
      return nativeResourcePreparation.prepareNativeResumeResources(resources,options);
    },
    prepareNativeTaskActionResources(resources,options){
      if(closed||!nativeResourcePreparation)return Promise.reject(Error('Native resource preparation unavailable'));
      return nativeResourcePreparation.prepareNativeTaskActionResources(resources,options);
    },
    prepareNativeTaskStartResources(resources,options){
      if(closed||!nativeResourcePreparation)return Promise.reject(Error('Native resource preparation unavailable'));
      return nativeResourcePreparation.prepareNativeTaskStartResources(resources,options);
    },
    async attachHeldWorkerRoute(port,transportSession,holdId,receipt,route){
      if(!Number.isSafeInteger(holdId)||holdId<1||closed||nativeProduction?.status().phase!=='suspended'||
         encounterFlightCut?.loss&&(encounterFlightCut.loss.id!==holdId||encounterFlightCut.loss.receipt!==receipt)||
         retainedShieldStrikeLoss&&(retainedShieldStrikeLoss.holdId!==holdId||retainedShieldStrikeLoss.receipt!==receipt||(retainedShieldStrikeLoss.completed?!route.cropWave:route.retainedShieldStrike!==true))||
         shelteredShieldLoss&&(shelteredShieldLoss.holdId!==holdId||shelteredShieldLoss.receipt!==receipt||route.pendingWorkers!==true)||
         fixedGateLoss&&(fixedGateLoss.holdId!==holdId||fixedGateLoss.receipt!==receipt||
           (fixedGateLoss.sheltered?route.pendingWorkers!==true:route.retainedFixedGate!==true))||
         stoppedGateTaskLoss&&(stoppedGateTaskLoss.holdId!==holdId||stoppedGateTaskLoss.receipt!==receipt||
           !stoppedGateRecoveryIncludes(stoppedGateTaskLoss,route)||!stoppedGateFarmsCurrent(stoppedGateTaskLoss.farms))||
         recoveredHomeLoss&&(recoveredHomeLoss.id!==holdId||recoveredHomeLoss.receipt!==receipt||route.encounter!=='pending-recovered-home')||
         encounterRecoveryLoss&&(encounterRecoveryLoss.id!==holdId||encounterRecoveryLoss.receipt!==receipt||!heldEncounterRecovery(route))||
         route.encounter===true&&encounterDraftAdvance?.published?.holdId!==holdId||
         centerRuinAdvance?.published&&(centerRuinAdvance.published.holdId!==holdId||
           centerRuinAdvance.uncommitted?.pendingApproach&&route.pendingGateApproach!==true||
           centerRuinAdvance.uncommitted?.guardian&&route.guardianFall!==true)||
         carryRaidLoss&&(carryRaidLoss.lossHoldId!==holdId||carryRaidLoss.receipt!==receipt||
           route.kind!==carryRecoveryKind(carryRaidLoss)||route.actorId!==carryRaidLoss.nativeRoute.actorId||!carrySpawnRecoveryCurrent(carryRaidLoss))||
         gateMotionLoss&&(gateMotionLoss.lossHoldId!==holdId||gateMotionLoss.receipt!==receipt||!!gateMotionLoss.acquired!==!!route.gateMotion||
           (gateMotionLoss.unattended===true&&!gateMotionLoss.acquired)!==!!route.pendingGateMotion)||
         cropWaveSubmissionLoss?.retired&&(cropWaveSubmissionLoss.holdId!==holdId||cropWaveSubmissionLoss.publishedSequence===null||
           cropWaveSubmissionLoss.data.acquiredWorkdayShield?.prepared.guardian&&route.guardianFall!==true)||
         await nativeProduction.quiesce()!==receipt)throw Error('Exact active native hold required');
      const terminal=await nativeResourcePreparation.settleForRecovery();
      const {current,pending,cohort}=nativeIntentControl.connections();
      if(!terminal?.terminal||!terminal.callbacksSettled||!current?.closed||!current.drained||pending||cohort.consumers!==1||
         nativeProduction.status().phase!=='suspended'||await nativeProduction.quiesce()!==receipt)throw Error('Previous draw not terminal');
      const routes=route.members??[route],group=recoveryGroup(route),executions=group?.executions,cut=planner.nativeWorldResourceBoundary();
      if(!executions||!sameNativeWorldBoundary(current.worldBoundary,cut)||
         !route.members&&!sameNativeWorldBoundary(cut,executions[0].binding.reference.worldBoundary)||
         executions.some((execution,i)=>!recoverableExecution(routes[i].kind,execution,group)))
        throw Error('Expected current native recovery assignments');
      const cycles=inheritedRecoveryCycles(group,route);
      const idleCyclePhases=cycles.length?retiredCyclePhases(cycles,await nativeIntentControl.waitForTerminalDraw()):[];
      if(!idleCyclePhases||JSON.stringify(idleCyclePhases)!==JSON.stringify(route.idleCyclePhases??[]))
        throw Error('Expected the prior consumer’s exact Idle cycle phase');
      const members=executions.map((execution,i)=>recoveryMember(routes[i].kind,execution,route.members?cut:null));

      const proofs=executions.map((execution,i)=>({kind:routes[i].kind,proof:execution.binding}));
      const evidence={...(group.refuge?{refuge:group.refuge}:{}),...(group.ruin?{ruin:group.ruin}:{}),
        ...(group.refugeGates?{refugeGates:group.refugeGates}:{}),
        ...(group.repairedWall?{repairedWall:group.repairedWall}:{}),
        ...(group.retainedGateRemoval?{retainedGateRemoval:group.retainedGateRemoval}:{}),
        ...(group.retainedShieldStrike?{retainedShieldStrike:group.retainedShieldStrike}:{}),
        ...(group.retainedFixedGate?{retainedFixedGate:group.retainedFixedGate}:{}),
        ...(group.pendingRuin?{pendingRuin:group.pendingRuin}:{}),
        ...(group.pendingGateRuin?{pendingGateRuin:group.pendingGateRuin}:{}),
        ...(group.pendingGateApproach?{pendingGateApproach:group.pendingGateApproach}:{}),
        ...(group.pendingFlight?{pendingFlight:group.pendingFlight}:{}),...(group.pendingWorkers?{pendingWorkers:group.pendingWorkers}:{}),...(group.guardianFall?{guardianFall:group.guardianFall}:{}),
        ...(group.ruinMotors?{ruinMotors:group.ruinMotors}:{}),...(group.gateMotion?{gateMotion:group.gateMotion}:{}),...(group.cropWave?{cropWave:group.cropWave}:{}),
        ...(group.pendingGateMotion?{pendingGateMotion:group.pendingGateMotion}:{}),
        ...(group.encounter?{encounter:group.encounter}:{}),...(idleCyclePhases.length?{idleCyclePhases}:{})};
      if(gateMotionLoss)gateMotionLoss.replacementProved=false;
      if(carryRaidLoss)carryRaidLoss.replacementProved=false;
      if(stoppedGateTaskLoss)stoppedGateTaskLoss.replacementProved=false;
      if(fixedGateLoss)fixedGateLoss.replacementProved=false;
      if(strikeEndpointAdvance?.lossHoldId)strikeEndpointAdvance.replacementProved=false;
      if(retainedShieldStrikeLoss)retainedShieldStrikeLoss.replacementProved=false;
      if(shelteredShieldLoss)shelteredShieldLoss.replacementProved=false;
      if(nightHomeLoss)nightHomeLoss.replacementProved=false;
      if(gatedRefugeHold)gatedRefugeHold.replacementProved=false;
      if(recoveredHomeLoss)recoveredHomeLoss.replacementProved=false;
      if(encounterRecoveryLoss)encounterRecoveryLoss.replacementProved=false;
      const nightHome=group.nightHomeAt===undefined?{}:{nightHomeAt:group.nightHomeAt};
      const attachment=await nativeIntentControl.attach(port,transportSession,
        route.members?{version:2,holdId,members:proofs,...evidence}:{holdId,...proofs[0],...nightHome});
      const live=recoveryGroup(route);
      if(nativeProduction.status().phase!=='suspended'||await nativeProduction.quiesce()!==receipt||
         !sameNativeWorldBoundary(cut,planner.nativeWorldResourceBoundary())||
         !live||JSON.stringify(live)!==JSON.stringify(group)||
         live.executions.some((execution,i)=>!recoveryGateCurrent(routes[i].kind,execution)))
        throw Error('Held sources changed while installing replacement');
      const manifest=getTerrainManifest?.();
      if(!manifest||!Array.isArray(manifest.chunks))throw Error('Replacement terrain manifest unavailable');
      const common={holdId,publicationSequence:sequence,terrainManifest:manifest};
      return {...attachment,recoveredWorkerRoute:route.members?
        {version:2,...common,worldBoundary:cut,members,...evidence}:
        {version:1,...common,...members[0],...nightHome,...(live.flightFarm?{flightFarm:live.flightFarm}:{})}};
    },
    async checkHeldDraw(holdId,receipt,route){
      if(nativeProduction.status().phase!=='suspended'||await nativeProduction.quiesce()!==receipt)throw Error('Exact hold required');
      if(route.encounter===true&&encounterDraftAdvance)encounterDraftAdvance.replacementProved=false;
      if(centerRuinAdvance?.published)centerRuinAdvance.replacementProved=false;
      if(gateMotionLoss)gateMotionLoss.replacementProved=false;
      if(carryRaidLoss)carryRaidLoss.replacementProved=false;
      if(nightHomeLoss)nightHomeLoss.replacementProved=false;
      if(gatedRefugeHold)gatedRefugeHold.replacementProved=false;
      if(stoppedGateTaskLoss)stoppedGateTaskLoss.replacementProved=false;
      if(fixedGateLoss)fixedGateLoss.replacementProved=false;
      if(strikeEndpointAdvance?.lossHoldId)strikeEndpointAdvance.replacementProved=false;
      if(retainedShieldStrikeLoss)retainedShieldStrikeLoss.replacementProved=false;
      if(shelteredShieldLoss)shelteredShieldLoss.replacementProved=false;
      const cropLoss=cropWaveSubmissionLoss?.retired?cropWaveSubmissionLoss:null;
      if(cropLoss)cropLoss.replacementProved=false;

      if(encounterFlightCut?.loss)encounterFlightCut.loss.replacementProved=false;
      if(recoveredHomeLoss)recoveredHomeLoss.replacementProved=false;
      if(encounterRecoveryLoss)encounterRecoveryLoss.replacementProved=false;
      const routes=route.members??[route],previous=recoveryGroup(route);
      const fence=await nativeIntentControl.fenceGpu();
      const draw=fence.recoveredSubmission;
      const live=recoveryGroup(route),rows=route.members?draw?.members:draw?[draw]:null;
      const ruinRefuge=live?.ruin?.prepared.refuge??live?.pendingRuin?.refuge;
      if(!draw||draw.holdId!==holdId||nativeProduction.status().phase!=='suspended'||await nativeProduction.quiesce()!==receipt||
         draw.elapsed!==planner.nativeCausalClock().committedThrough||!Array.isArray(rows)||rows.length!==routes.length||
         !previous||JSON.stringify(previous)!==JSON.stringify(live)||
         live.repairedWall&&(!sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary())||
           !recoveredWallRepairSampleMatches(draw.wallRepairSample,live.repairedWall))||
         live.retainedGateRemoval&&!sameNativeWorldBoundary(draw.worldBoundary,live.retainedGateRemoval.binding.reference.worldBoundary)||
         live.retainedFixedGate&&!sameNativeWorldBoundary(draw.worldBoundary,live.retainedFixedGate.binding.reference.worldBoundary)||
         live.retainedShieldStrike&&!sameNativeWorldBoundary(draw.worldBoundary,live.retainedShieldStrike.worldBoundary)||
         live.pendingGateApproach&&(!sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary())||draw.removedGateId!==undefined)||
         live.pendingGateRuin&&(!sameNativeWorldBoundary(draw.worldBoundary,live.pendingGateRuin.collapse.previous)||
           draw.removedGateId!==undefined)||
         (barrierRuinAnimalMotion(live.retainedFixedGate?.binding.reference)||live.retainedFixedGate?.binding.reference.finishedStrike)&&
           draw.removedGateId!==Number(live.retainedFixedGate.binding.reference.removal.entityId.slice('structure-'.length))||
         live.cropWave&&(!sameNativeWorldBoundary(draw.worldBoundary,live.worldBoundary)||draw.cropWaveId!==route.cropWave)||
         !matchesStationaryCropWaveRecovery(draw.stationaryCropWave,live.cropWave,live.worldBoundary)||
         !matchesRecoveredCropWaveFinishedBodies(draw.finishedCropBodies,recoveredCropWaveFinishedBodies(live.cropWave,
           live.pendingGateRuin??live.retainedFixedGate?.binding.reference??live.pendingGateApproach))||
         !matchesRecoveredRuinMotorSamples(draw.ruinMotorSamples,live.ruinMotors,draw.elapsed)||
         !matchesRecoveredRuinMotorSamples(draw.gateMotorSamples,live.gateMotion,draw.elapsed)||
         !samePendingAnimalCrop(draw.pendingNightApproach,live.gateMotion?.pendingApproach)||
         live.gateMotion&&!sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary())||
         live.pendingGateMotion&&(!sameNativeWorldBoundary(draw.worldBoundary,live.pendingGateMotion.worldBoundary)||
           !matchesPendingGateDraw(draw.pendingGateMotion,pendingGateDrawSample(live.pendingGateMotion)))||
         route.encounter&&!sameRecoveredEncounter(draw.encounter,live.encounter)||
         live.encounter?.openingGates&&(!sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary())||
           !matchesRecoveredGateOpenings(draw.encounterGateOpenings,live.encounter.openingGates))||
         route.guardianFall&&(!sameRecoveredGuardianFall(draw.guardianFall,live.guardianFall)||
           !sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary()))||
         route.pendingFlight&&(!samePendingFlightRecovery(draw.pendingFlight,live.pendingFlight)||
           !matchesRecoveredFlightGateOpenings(draw.flightGateOpenings,live.pendingFlight)||
           !sameNativeWorldBoundary(draw.worldBoundary,live.pendingFlight.worldBoundary??null))||
         route.pendingWorkers&&(!samePendingWorkerRecovery(draw.pendingWorkers,live.pendingWorkers)||
           !sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary()))||
         route.refuge&&(!sameNativeHomeArrivalAttestation(draw.refuge,live.refuge)||
           !sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary()))||
         !matchesRecoveredGateOpenings(draw.refugeGateOpenings,live.refugeGates)||
         ruinRefuge&&(!sameNativeHomeArrivalAttestation(draw.refuge,ruinRefuge)||
           !sameNativeWorldBoundary(draw.worldBoundary,planner.nativeWorldResourceBoundary()))||
         !rows.every((row,i)=>sameHeld(nativeWorkerRouteRecoveryProfile(routes[i].kind),live.executions[i],row,draw.elapsed)))
        throw Error('Missing submitted worker route at recovery cut');
      if(strikeEndpointAdvance?.lossHoldId){
        const owner=strikeEndpointAdvance,source=heldCenterStrikeAdvance(owner);
        if(owner.lossHoldId!==holdId||owner.receipt!==receipt||!source||
           (owner.source?!matchesStationaryCropWaveRecovery(draw.stationaryCropWave,source.cropWave,source.worldBoundary):
             !sameNativeHomeArrivalAttestation(source.refuge,live.refuge)||
             !sameNativeAnimalCropReference(source.execution.binding.reference,live.executions[0]?.binding.reference)))
          throw Error('Replacement differs from the held center strike endpoint');
        owner.replacementProved=true;
      }
      if(recoveredHomeLoss){
        if(recoveredHomeLoss.id!==holdId||recoveredHomeLoss.receipt!==receipt||live.encounter?.version!==4)
          throw Error('Replacement differs from the held recovered Home');
        recoveredHomeLoss.replacementProved=true;
      }
      if(encounterRecoveryLoss){
        if(encounterRecoveryLoss.id!==holdId||encounterRecoveryLoss.receipt!==receipt||!heldEncounterRecovery(route))
          throw Error('Replacement differs from the held encounter cut');
        encounterRecoveryLoss.replacementProved=true;
      }
      if(route.encounter===true){
        if(encounterDraftAdvance?.published?.holdId!==holdId||encounterDraftAdvance.receipt!==receipt)
          throw Error('Invalid encounter replacement proof');
        encounterDraftAdvance.replacementProved=true;
      }
      if(retainedShieldStrikeLoss){
        if(retainedShieldStrikeLoss.holdId!==holdId||retainedShieldStrikeLoss.receipt!==receipt||!(retainedShieldStrikeLoss.completed?live.cropWave?.completedShield:live.retainedShieldStrike))
          throw Error('Replacement differs from the held Shield strike');
        retainedShieldStrikeLoss.replacementProved=true;
      }
      if(shelteredShieldLoss){
        if(shelteredShieldLoss.holdId!==holdId||shelteredShieldLoss.receipt!==receipt||
           !samePendingWorkerRecovery(live.pendingWorkers,shelteredShieldLoss.source))throw Error('Invalid sheltered Shield replacement proof');
        shelteredShieldLoss.replacementProved=true;
      }
      if(centerRuinAdvance?.published){
        if(centerRuinAdvance.published.holdId!==holdId||centerRuinAdvance.receipt!==receipt||
           centerRuinAdvance.uncommitted?.guardian&&!live.guardianFall)
          throw Error('Invalid pending ruin replacement proof');
        centerRuinAdvance.replacementProved=true;
      }
      if(gateMotionLoss){
        if(gateMotionLoss.lossHoldId!==holdId||gateMotionLoss.receipt!==receipt||!!gateMotionLoss.acquired!==!!live.gateMotion||
           (gateMotionLoss.unattended===true&&!gateMotionLoss.acquired)!==!!live.pendingGateMotion)
          throw Error('Invalid replacement proof for the held gate motion');
        gateMotionLoss.replacementProved=true;
      }
      if(nightHomeLoss){
        if(nightHomeLoss.lossHoldId!==holdId||nightHomeLoss.receipt!==receipt||
           live.nightHomeAt!==nightHomeLoss.at||!sameNativeWorldBoundary(draw.nativeHome?.worldBoundary,nightHomeLoss.worldBoundary))
          throw Error('Invalid replacement proof for the held night Home endpoint');
        nightHomeLoss.replacementProved=true;
      }
      if(gatedRefugeHold){
        if(gatedRefugeHold.holdId!==holdId||gatedRefugeHold.receipt!==receipt||!live.refugeGates)
          throw Error('Invalid replacement proof for the held gated refuge');
        gatedRefugeHold.replacementProved=true;
      }
      if(carryRaidLoss){
        if(carryRaidLoss.lossHoldId!==holdId||carryRaidLoss.receipt!==receipt||route.kind!==carryRecoveryKind(carryRaidLoss)||
           route.actorId!==carryRaidLoss.nativeRoute.actorId||!carrySpawnRecoveryCurrent(carryRaidLoss))
          throw Error('Invalid replacement proof for the held Carry source');
        carryRaidLoss.replacementProved=true;
      }
      if(stoppedGateTaskLoss){
        const loss=stoppedGateTaskLoss;
        const removal=loss.removal?.reference;
        if(loss.holdId!==holdId||loss.receipt!==receipt||!stoppedGateRecoveryIncludes(loss,route)||!stoppedGateFarmsCurrent(loss.farms)||
           loss.sources.some(source=>!sameTask25RecoverySource(
           live.executions.find(({actorId})=>actorId===source.reference.actorId)?.binding,source))||
           removal&&(draw.removedGateId!==Number(removal.removal.entityId.slice(10))||!sameNativeWorldBoundary(draw.worldBoundary,removal.worldBoundary)))
          throw Error('Invalid replacement proof for the retained Stop25 task');
        loss.replacementProved=true;
      }
      if(fixedGateLoss){
        if(fixedGateLoss.holdId!==holdId||fixedGateLoss.receipt!==receipt||
           (fixedGateLoss.sheltered?live.pendingWorkers?.version!==7:!live.retainedFixedGate)||
           !sameNativeWorldBoundary(draw.worldBoundary,fixedGateLoss.boundary))throw Error('Invalid fixed gate replacement proof');
        fixedGateLoss.replacementProved=true;
      }
      if(cropLoss){
        const boundary=cropLoss.data.worldBoundary;
        if(cropWaveSubmissionLoss!==cropLoss||cropLoss.holdId!==holdId||cropLoss.publishedSequence===null||
           !sameNativeWorldBoundary(draw.worldBoundary,boundary)||!cropWaveSubmissionSource(cropLoss.data))
          throw Error('Invalid crop replacement submission proof');
        cropLoss.replacementProved=true;
      }
      if(taskLossPublication){
        const boundary=taskLossPublication.route?live.executions[0].binding.reference.worldBoundary:draw.worldBoundary;
        if(taskLossPublication.holdId!==holdId||!taskLossPublication.published||
           !sameNativeWorldBoundary(boundary,taskLossPublication.worldBoundary)||
           JSON.stringify(live)!==JSON.stringify(taskLossPublication.group))
          throw Error('Invalid replacement proof for the acquired worker route');
        taskLossPublication.replacementProved=true;
      }

      if(encounterFlightCut?.loss){

       const cut=encounterFlightCut,waiting=heldEncounterApproach(),pending=heldEncounterPendingHome();

       const farm=heldEncounterFarm();
       const exact=farm&&route.kind===23&&route.actorId===farm.farm.actorId&&
         sameNativeFarmArrivalRouteAttestation(live.executions[0]?.binding,farm.farm.binding)||
         waiting&&route.kind===18&&route.actorId===waiting.home.actorId&&
         sameNativeHomeRouteAttestation(live.executions[0]?.binding,waiting.home.binding)||
         pending&&route.pendingFlight&&samePendingFlightRecovery(pending,live.pendingFlight);
       if(cut.loss.id!==holdId||cut.loss.receipt!==receipt||!exact)
        throw Error('Invalid replacement proof for the held encounter flight');
       cut.loss.replacementProved=true;
      }
      if(live.pendingFlight?.version===1&&live.pendingFlight.openingGates)restoredHomesAtSavedCut.set(game.workers[0],'fleeing');
      return draw;
      function sameHeld(profile,after,row,elapsed){
        const phase=profile.kind===21?route.idleCyclePhases?.find(phase=>nativeIdleCycleRecoveryPhaseMatches(phase,after.binding)):null;
        if(row.kind!==profile.kind||
           row.assignmentSequence!==nativeRecoverySequence(after.binding)||
           row.phaseDelay!==phase?.phaseDelay||
           !profile.sameReference(row[profile.clockField],after.binding.reference))return false;
        if(profile.stopProjectionMatches)return row.relativeTime===recoveryFloorFloat32(elapsed-after.binding.reference.epoch)&&
          profile.stopProjectionMatches(row,after.binding)&&after.executedThrough===elapsed&&
          recoveredStoppedGateSamplesMatch(row.stoppedGates??[],after.binding);
        const reference=after.binding.reference,start=reference.worldBoundary.effectiveTime;
        const terminal=after.arrived&&[18,23,26].includes(profile.kind);
        const resourceEnd=terminal?nativeClockResourceEnd(start,reference.endTime):elapsed;
        const sampleTime=profile.kind===23?Math.min(elapsed,resourceEnd):resourceEnd;
        const frozen=live.pendingWorkers?.version===5?live.pendingWorkers.task.request.requestedAt:null;
        const age=profile.kind===15&&after.completed?nativeTaskActionRemainingDuration(reference.request):
          profile.kind===21&&after.finished?reference.duration:(frozen??sampleTime)-start;
        return row.relativeTime===recoveryFloorFloat32(age)&&recoverableExecution(profile.kind,after,live);
      }
    },
    attachNativeIntentControl(port,transportSession){
      if(closed||presentation==='none')return Promise.reject(Error('Native intent control attachment unavailable'));
      if(savedEncounter)prepareColdNativeEncounter();
      else if(qualifyAnimalCrop===true){prepareColdNativeCrop();armLiveCenterClock();}
      return nativeIntentControl.attach(port,transportSession).then(ready=>{nativeProduction?.wake();return ready;});
    },
    nativeIntentControlStatus:()=>nativeIntentControl.connections(),
   setGuardianMetadata,setGuardianMetadataFailure,setGuardianTerrainEpoch,setGuardianMetadataForQa:setGuardianMetadata,setGuardianTerrainEpochForQa:setGuardianTerrainEpoch,farVisualRevision:()=>session.core.farVisualRevision(),
   captureFarVisualState(){
    if(closed||physicsInitializing)throw Error('Far visual snapshot unavailable');
    const snapshot=captureSpatialFarState(session.core);
    return {sequence,elapsed:game.elapsed,revision:snapshot.revision,snapshot};
   },
   // This is a read-only visual query at an exact committed authority
   // boundary. The caller must discard it if a later world revision arrives.
   queryFarVisualChunk(request={}){
    const {cx,cz,slots=[0,1,2,3],expectedSequence,expectedRevision=null}=request;
    if(closed)throw Error('Simulation authority is closed');
    if(!Number.isSafeInteger(expectedSequence)||expectedSequence<0)throw TypeError('Invalid far visual sequence');
    if(physicsInitializing||expectedSequence>sequence||expectedRevision===null&&expectedSequence!==sequence)return null;
    if(isFarTerrainRequest(request)){
     const revision=session.core.farVisualRevision();
     if(expectedRevision!==revision||![cx,cz].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=1000000))return null;
     const data=farTerrainResult(request,session.core.terrainState());
     return data?{...data,revision,sequence,elapsed:game.elapsed}:null;
    }
    const result=session.core.queryFarVisualChunk(cx,cz,{slots,expectedRevision});
    return result?{sequence,elapsed:game.elapsed,...result}:null;
   },
   verifyNativeBootstrap(expected){
    if(closed||!expected||![1,2,3,4].includes(expected.version)||!Array.isArray(expected.chunkKeys)||!expected.spatialState)throw TypeError('Invalid native bootstrap verification');
    const actual=session.core.captureResidentChunks(),keys=[...expected.chunkKeys].sort();
    if(new Set(keys).size!==keys.length||JSON.stringify([...actual.keys].sort())!==JSON.stringify(keys)||JSON.stringify(session.core.snapshot())!==JSON.stringify(expected.spatialState))throw Error('Native bootstrap reconstruction mismatch');
    if(expected.version>=2&&JSON.stringify(session.captureWallOwners())!==JSON.stringify([...expected.wallOwners].sort((a,b)=>a.entityId<b.entityId?-1:a.entityId>b.entityId?1:0)))throw Error('Native bootstrap wall owner reconstruction mismatch');
    if(expected.version===3&&JSON.stringify(session.captureShieldOwners())!==JSON.stringify([...expected.shieldOwners].sort((a,b)=>a.spellId<b.spellId?-1:a.spellId>b.spellId?1:0)))throw Error('Native bootstrap shield owner reconstruction mismatch');
    if(expected.version===4&&JSON.stringify(session.capturePolygonOwners())!==JSON.stringify(sortSpatialPolygonOwners(expected.polygonOwners)))throw Error('Native bootstrap polygon owner reconstruction mismatch');
    return true;
   },
   async enableBeastPhysics(actorId,{actorIds=undefined,structureTemplates=null,allowEmpty=false,checkpoint=null,shareSpeciesClips=false,shareSpeciesRigs=false,shareAdmissionSource=false}={}){if(closed||physics||physicsInitializing)throw Error('Worker physics unavailable');physicsInitializing=true;try{const {createWorkerBeastPhysics}=await import('./worker-beast-physics.js');const driver=await createWorkerBeastPhysics(game,nav,{actorId,actorIds,structureTemplates,allowEmpty,checkpoint,shareSpeciesClips,shareSpeciesRigs,shareAdmissionSource});if(closed){driver.dispose();throw Error('Simulation authority closed during physics initialization');}physics=driver;if(checkpoint&&nativeWorkerLifecycle)restoringPhysics=false;}finally{physicsInitializing=false;}},
   async prepareBeastAttack(command){if(closed||physicsInitializing||!physics)throw Error('Worker physics unavailable');if(!command||command.kind!=='castAttack'||command.sequence!==sequence+1||typeof command.id!=='string'||!command.id||typeof command.targetId!=='string'||!command.targetId||!Number.isFinite(command.x)||!Number.isFinite(command.z))throw TypeError('Invalid attack command');if(game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id)||spellRejection(command,'attack'))return false;if(!physics.supports(command.targetId)){physicsInitializing=true;try{return await physics.admit(command.targetId);}finally{physicsInitializing=false;}}return false;},
   execute(command){
    if(encounterFlightCut?.loss&&command.kind!=='snapshot')throw Error('Encounter flight awaits Draw recovery');
    if(nightHomeAdvance||nightHomeLoss&&command?.kind!=='snapshot')throw Error('Night Home owns the interrupted advance');
    if(gatedRefugeHold&&command?.kind!=='snapshot')throw Error('Gated refuge is held for visual recovery');
    if(nativeResidencyAdvance)throw Error('Native terrain addition owns this command');
    if(gateMotionAdvance)throw Error('Native closing motors own this advance');
    if(shieldAdvance)throw shieldAdvance.failure??Error('Native shield expiry owns this advance');
    if(carryRaidAdvance)throw carryRaidAdvance.failure??Error('Native Carry raid owns this advance');
    if(carryRaidLoss&&command?.kind!=='snapshot')throw Error('Deferred Carry spawn is held for visual recovery');
    if(encounterDraftAdvance)throw encounterDraftAdvance.failure??Error('Native encounter draft owns this advance');
    if(centerRuinAdvance)throw centerRuinAdvance.failure??Error('Native center ruin owns this advance');
    if(gateMotionLoss&&command?.kind!=='snapshot')throw Error('Closing gate motion is held for visual recovery');
    if(closed)throw Error('Simulation authority is closed');if(nativeProduction?.status().fault)throw Error('Native intent production failed: '+nativeProduction.status().fault);if(physicsInitializing)throw Error('Worker physics is initializing');
    if(!command||command.sequence!==sequence+1)throw Error('Simulation command out of order');
    if(coldWaveTerrainPublication!==null)throw Error('Cold raid terrain publication is not confirmed');
    if(centerRuinSubmission&&command.kind!=='snapshot')return centerRuinSubmission.presentation.then(()=>authority.execute(command));
    // The committed crop packet includes current peers. A tick could finish
    // one of them before Draw samples this acquisition and invalidate it.
    const submitted=command.kind==='advance'&&nativeProduction?.awaitingPresentation();
    if(submitted)return submitted.then(()=>authority.execute(command));
    const homeAtNight=command.kind==='advance'&&!game.pauses.length&&nightHomeEndpoint();
    const pendingNightHome=homeAtNight&&publishedNightHomeCurrent(game.workers[0],homeAtNight)?nightHomeRecoveryOwner(homeAtNight):null;
    const cropLoss=cropWaveSubmissionLoss?.retired?cropWaveSubmissionLoss:null;
    // An ordinary command may already be in flight when Hosted learns Draw
    // has retired. Use its sequence for the frozen cut and retry the command
    // after replacement instead of executing it against that cut.
    const deferGuardianCommand=cropLoss?.publishedSequence===null&&
      !!cropLoss.data.acquiredWorkdayShield?.prepared.guardian&&command.kind!=='advance'&&
      command.nativeCropLossHold===undefined&&command.nativeTaskLossHold===undefined;
    if(deferGuardianCommand)command={kind:'snapshot',sequence:command.sequence,nativeCropLossHold:cropLoss.holdId};
    const publishesCropLoss=cropLoss&&cropLoss.publishedSequence===null&&
      (command.kind==='advance'||command.kind==='snapshot'&&command.nativeCropLossHold===cropLoss.holdId);
    if(!publishesCropLoss&&(command.nativeCropLossHold!==undefined||
       cropLoss&&(cropLoss.publishedSequence===null||command.kind!=='snapshot')))
      throw Error('Acquired crop frame is held for visual recovery');
    const taskLoss=taskLossPublication;
    const publishesTaskLoss=taskLoss&&!taskLoss.published&&command.kind==='snapshot'&&command.nativeTaskLossHold===taskLoss.holdId&&
      sequence===taskLoss.publication&&nativeProduction.status().phase==='suspended'&&
      sameNativeWorldBoundary(planner.nativeWorldResourceBoundary(),taskLoss.worldBoundary)&&
      JSON.stringify(taskLoss.route?recoveryGroup(taskLoss.route):pendingWorkerRecovery({unpublishedTask:true}))===JSON.stringify(taskLoss.group);
    if(!publishesTaskLoss&&(command.nativeTaskLossHold!==undefined||taskLoss&&(!taskLoss.published||command.kind!=='snapshot')))
      throw Error(taskLoss?.route?'Acquired Home is held for visual recovery':'Acquired Task is held for visual recovery');
    if(savedEncounter&&!nativeBodies&&command.kind==='advance')throw Error('Saved encounter requires native control before advancing');
    if(presentation==='none'&&restoringCivilFarm&&command.kind==='advance'&&
       nativeProduction.status().last?.kind!=='farm-arrival'){
     return nativeProduction.wake().then(result=>{
       if(result?.status!=='committed'||nativeProduction.status().last?.kind!=='farm-arrival')
         throw Error('Saved civil Farm requires its native route before advancing');
       return authority.execute(command);
     });
    }
    const pendingEncounterActor=command.kind==='advance'&&!restoringFarmBirth&&!game.pauses.length&&planner.pendingRestoredEncounterActor();
    if(pendingEncounterActor)
      return nativeProduction.wake(pendingEncounterActor).then(()=>{
        if(closed||planner.pendingRestoredEncounterActor())
          throw Error('Saved encounter requires its acquired motion before advancing');
        return authority.execute(command);
      });
    if(command.kind==='advance'&&!game.pauses.length&&savedRaidRoute&&nativeCenterCollapseSite(game,savedRaidRoute)?.status==='collapsing'&&
       planner.nativeAnimalCropState(savedRaidRoute.id)?.mode===1)
      return nativeProduction.wake().then(result=>{
        if(closed||result?.status!=='committed')throw Error('Saved collapse requires an acquired animal route before advancing');
        return authority.execute(command);
      });
    if(nativeStructurePreparation?.commandSequence!==undefined){
      if(command.sequence!==nativeStructurePreparation.commandSequence||nativeStructurePreparation.identity!==structureIdentity(command))throw Error('Native structure FIFO head is occupied');
      if(!nativeStructurePreparation.commitBoundarySettled)throw Error('Native structure command boundary is not ready');
      delete nativeStructurePreparation.commandSequence;
    }
    if(command.captureClockSegments!==undefined&&(command.kind!=='advance'||typeof command.captureClockSegments!=='boolean'))throw TypeError('Invalid clock segment request');
    // A completed native admission may have projected Game since the last
    // publication. Publish that actual boundary atomically; a capture started
    // now cannot certify motion from the preceding, unpublished state change.
    const lastNative=nativeProduction?.status().last;
    if(restoringFarmFlight&&lastNative?.kind==='farm-arrival'&&lastNative.status==='committed'){
     if(!planner.finishRestoredRaidFlightFarm(game,savedFlight,nativeBodies.id(savedFlight.worker.id),nativeBodies.id(savedFlight.animal.id))||
        !['committed','unchanged'].includes(planner.commitNativeCausalClock({paused:!!game.pauses.length||!!game.result}).status))
      throw Error('Restored Farm flight lacks its native pair');
     restoringFarmFlight=false;
    }
    if(restoringCivilFarm&&lastNative?.kind==='farm-arrival'&&lastNative.status==='committed'){
     if(!['committed','unchanged'].includes(planner.commitNativeCausalClock({paused:!!game.pauses.length||!!game.result}).status))
      throw Error('Restored civil Farm did not regain its native clock');
     restoringCivilFarm=false;
    }
    if(restoringFarmBirth&&savedEncounter.homeProgram&&savedEncounter.strike&&lastNative?.kind==='animal-crop-strike'&&lastNative.status==='committed'&&
       nativeFarmBirthContact.requestRestoredHome(game)&&planner.commitNativeCausalClock({paused:true}).status!=='committed')
     throw Error('Restored Farm birth Home lacks its paused declaration clock');
    const restoredBirthKind=savedEncounter?.retreat?'animal-crop-route':savedEncounter?.homeProgram?'home-route':
      savedEncounter?.strike?'animal-crop-strike':'animal-crop-route';
    if(restoringFarmBirth&&lastNative?.kind===restoredBirthKind&&lastNative.status==='committed'){
     if(!['committed','unchanged'].includes(planner.commitNativeCausalClock({paused:!!game.pauses.length||!!game.result}).status))
      throw Error('Restored Farm birth did not regain its native clock');
     restoringFarmBirth=false;
    }
    const nativeBoundaryPending=stoppedTaskProjectionUnpublished||pendingNativeWorldResources.length>0||lastNative?.publicationSequence===sequence;
    let motionDemand=null;
    const previousPausedRecovery=pausedRecovery;pausedRecovery=null;
    const checkpointPause=command.kind==='pause'&&command.reason==='menu'&&command.nativeAuthorityCheckpoint===true&&!game.pauses.includes('menu');
    const inputReceipt=command.kind==='advance'&&command.captureInputConsumption===true?{known:true,visited:false,seconds:0,complete:false,allTicksComplete:true,finalTickComplete:false,innerResidue:0,residueSafe:true,finalSettlement:false}:null;
    let value=null,rejection=null,plantPlacementRegions=null,plantTerrainRetry=null,villagePlacementRegions=null,villageTerrainRetry=null,stepsExecuted=null,motionTrace=null,worldMotionTrace=null,motionTopologyBefore=null;const eventBoundaries=captureHistoricalEvents&&command.kind==='advance'?createHistoricalEventBoundaryCapture(game):null,commandLoadedChunks=[],previousTrackedActor=trackedActor,wasSuspended=game.pauses.length>0||!!game.result,clockCapture=command.captureClockSegments===true?{version:1,start:game.elapsed,end:game.elapsed,startPauses:[...game.pauses],endPauses:null,complete:true,segments:[]}:null;
    // trackIncome([]) can repair a stale day even when the game is paused.
    // A native owner may commit Game changes asynchronously, including while
    // paused or waiting for ports. Neither an idle slot nor unchanged terrain
    // certifies that its last published snapshot still describes Game.
    const pausedUnchangedCandidate=compactPausedAcks&&nativeProduction===null&&!clockCapture&&hasPublishedSnapshot&&command.kind==='advance'&&command.visualTerrain!==true&&game.pauses.length>0&&!trackedActor&&!trackWorldMotion&&(!physics||physics.actorIds.length===0)&&(!trackMicroIncome||game.microevents?.day===game.day)&&typeof nav.serviceRaidConnectivityDemand!=='function';
    if(command.kind==='advance'){
     if(!Number.isFinite(command.seconds)||command.seconds<=0||command.seconds>1||typeof command.nightFastForward!=='boolean'||command.steps!==undefined&&(!Number.isSafeInteger(command.steps)||command.steps<1||command.steps>256))throw TypeError('Invalid real-time interval');
     if(publishesCropLoss){
      stepsExecuted=0;
      if(clockCapture)clockCapture.endPauses=[...game.pauses];
      return publishResult();
     }
     const start=trackedActor&&!nativeBoundaryPending?{at:game.elapsed,x:trackedActor.x,z:trackedActor.z}:null;if(start){motionSegments=[];motionTopologyBefore=nav.version;}const peerCapture=start&&trackMotionPeers?captureMotionPeers(game,trackedActor):null,worldCapture=trackWorldMotion&&!nativeBoundaryPending?captureWorldMotion(game,()=>({topology:nav.version,chunks:session.core.chunkRevision(),terrain:session.horizonSource.revision(),payloads:terrainGeneration}),()=>workerPhysicsActivity(physics),{...(command.captureClockSegments===true?{spatialNavigation:nav,...(physics?{readPhysicsPoses:()=>physics.postStepPoses()}:{})}:{}),includeHyenaSamples:captureHyenaDiagnostics}):null;
     const steps=command.steps??1,options={
      nightFastForward:command.nightFastForward,
      ...(inputReceipt?{
       ...(presentation==='none'?{onInputShieldComplete:continued=>{
         inputReceipt.shieldEntries=continued?2:1;
       }}:{}),
       onInputCommitted:amount=>{inputReceipt.seconds=addClockTime(inputReceipt.seconds,amount);},
       onInputComplete:()=>{
        inputReceipt.finalTickComplete=true;
        if(inputReceipt.allTicksComplete)inputReceipt.complete=true;
       },
       onInputIncomplete:(remainder,safe)=>{
        inputReceipt.allTicksComplete=false;
        inputReceipt.complete=false;
        inputReceipt.innerResidue+=remainder;
        inputReceipt.residueSafe&&=safe===true&&Number.isFinite(remainder)&&remainder>0&&remainder<=1e-9;
       },
       onInputUntracked:()=>{
        inputReceipt.known=false;
        inputReceipt.allTicksComplete=false;
        inputReceipt.residueSafe=false;
        inputReceipt.complete=false;
       },
       onInputLoopResidue:left=>{inputReceipt.loopResidue=left;},
       onInputAdvanceEnter:()=>{
        inputReceipt.advanceEntries=(inputReceipt.advanceEntries??0)+1;
        inputReceipt.finalTickComplete=false;
       }
      }:{}),...(clockCapture?{onClockSegment:segment=>{if(!clockCapture.complete)return;const previous=clockCapture.segments.at(-1);if(previous&&previous.rate===segment.rate&&previous.end===segment.start){previous.end=segment.end;previous.realDuration+=segment.realDuration;}else if(clockCapture.segments.length<256)clockCapture.segments.push(segment);else{clockCapture.complete=false;clockCapture.segments=[];}}}:{}),...(worldCapture||eventBoundaries?{onTick:()=>{if(worldCapture)try{worldCapture.sampleTick();}catch{worldCapture.invalidateSamples();}if(eventBoundaries)try{eventBoundaries.sample(game,events);}catch{eventBoundaries.invalidate();}}}:{})};
     let advanceResult;
     if(nativeWorkerLifecycle&&nativeBodies&&presentation==='none'){
       options.nightHomeEndpoint=worker=>worker;
       if(inputReceipt)options.onInputCivilHomeComplete=detail=>{inputReceipt.civilHomeComplete=detail;};
       options.retireCivilHome=async worker=>{
         await nativeProduction.settleStep();
         if(worker.status!=='home'||!planner.nativeWorkerHomeInactive(worker.id))
           throw Error('Refuge arrival retained its occupied entrance');
       };
     }else if(nativeWorkerLifecycle&&nativeBodies&&game.biome==='desierto')options.nightHomeEndpoint=nightHomeEndpoint;
     if(mixedFlight&&nativeBodies)options.finishCarryRaid=()=>finishCarryRaid(()=>advanceResult);
     const shieldDue=nativeBodies&&game.spells.some(spell=>spell.kind==='shield'&&
       spell.remaining<=command.seconds*steps*(command.nightFastForward?5:1)+1e-9);
     const shieldOwner=presentation==='none'||nativeIntentControl&&nativeResourcePreparation;
     const civilShieldClock=shieldDue&&nativeWorkerLifecycle&&!game.raid&&nativeProduction&&shieldOwner&&civilShieldPhysicsAvailable()&&
       (presentation==='none'||game.workers.length>0&&game.workers.every(worker=>captureShieldExpiryWorker(worker)?.()));
     if(nativeWorkerLifecycle&&nativeBodies&&nativeProduction&&shieldOwner)
       options.allowShelteredWorldCut=()=>civilShieldPhysicsAvailable()&&
         nativeGateOwners.length===0&&session.core.wasm.spatial_body_count()===0;
     if(shieldDue&&(qualifyShieldExpiry||civilShieldClock||ordinaryShieldRaid()||
        // Evaluate ownership at the expiry substep. It can change during
        // this advance; a missed callback would remove the polygon in
        // Game without committing its revision to the native world.
        presentation==='none'&&nativeWorkerLifecycle&&nativeProduction))
       options.expireShield=(spell,advanceToExpiry,{crossesCalendar,workdayEnd,shelteredWorkdayEnd,shelteredCut,shelteredDawn,end,duration,rate})=>{
         if(civilShieldClock&&workdayEnd&&game.workers.length===1){
           const worker=game.workers[0],cycle=worker.nativeRouteAdmission==='native-idle'&&planner.nativeIdleCycleBinding(worker.id);
           if(cycle)return expireNativeShield(spell,advanceToExpiry,{workdayHome:{worker,cycle,end}});
         }
         if(shelteredCut)
           return expireNativeShield(spell,advanceToExpiry,{shelteredCut:{end,rate,dawn:shelteredDawn}});
         if(crossesCalendar&&!(shelteredWorkdayEnd&&workdayEnd)&&!qualifyShieldExpiry&&
            !game.structures.some(row=>row.kind==='wall'&&!row.gate&&row.status==='collapsing'))return null;

         const ordinaryRaid=ordinaryShieldRaid();
         const guardian=nativeGuardianImpactCurrent(game)?soleGuardianImpact():null;
         const guardianPrelude=guardian&&!guardian.animal.magicDown&&game.elapsed<guardianImpactTime(guardian.impact);
         // A lone recovered animal may still own the interruption when the
         // shield protects its only target. Hold that exact owner until the
         // polygon is removed, then select the successor at the same clock.
         const awaitingTarget=presentation==='none'&&guardian&&!guardian.interrupted.retreat&&
           !physics.hasActorActivity(guardian.animal)&&['entering','walking'].includes(guardian.animal.status);
         if(!crossesCalendar&&rate===1&&end-game.elapsed<=.020000001&&
            typeof session.core.wasm.spatial_guardian_shield_expiry_stage==='function'&&
            guardian&&(guardian.animal.magicDown||guardianPrelude||awaitingTarget)&&
            !game.structures.some(row=>row.status==='collapsing'&&row.collapseRemaining<=end-game.elapsed+1e-9)){
           const retains=awaitingTarget?false:guardianPrelude||physics.manager.retainsFallThrough(guardian.animal.id,duration);
           if(retains!==null)return expireNativeShield(spell,advanceToExpiry,{guardianCut:{end,rate,exits:!retains}});
         }
         const actor=!crossesCalendar&&rate===1&&typeof session.core.wasm.spatial_protected_strike_shield_expiry_stage==='function'&&
           civilShieldPhysicsAvailable()&&(ordinaryRaid||qualifyAnimalCrop&&qualifyShieldExpiry)&&game.raid?.animals[0];
         const strike=actor?.status==='attacking'&&actor.approachShieldId===spell.id&&
           planner.nativeAnimalCropStrikeExecution(actor.id,{sharedCut:true})?.binding;
         if(strike&&sameNativeWorldBoundary(strike.reference.worldBoundary,planner.nativeWorldResourceBoundary())&&
            (ordinaryRaid||end>=strike.reference.endTime)&&end-game.elapsed<=.020000001&&
            !game.structures.some(row=>row.status==='collapsing'&&row.collapseRemaining<=end-game.elapsed+1e-9))
           return expireNativeShield(spell,advanceToExpiry,{strikeCut:{end,rate,strike}});
         return expireNativeShield(spell,advanceToExpiry);
       };
     const restoredAnimal=savedRaidAnimal&&game.raid?.animals[0]===savedRaidAnimal?savedRaidAnimal:null;
     const flight=restoredAnimal&&savedFlight?planner.nativeRaidFlightMember(game,restoredAnimal):null;
     const restoredCenter=restoredAnimal&&nativeCenterCheckpointSite(game,restoredAnimal,flight);
     const animal=game.raid?.animals[0],ordinaryPeer=ordinaryRaidFlight&&animal&&planner.nativeRaidFlightMember(game,animal);
     const ordinaryCenter=ordinaryRaidFlight&&animal&&nativeCenterCheckpointSite(game,animal,ordinaryPeer||null);
     const movingCanyon=game.biome==='gran-canon'&&nativeMovingHomeCenterRaid(game,animal);
     const singleCenterRaid=nativeWorkerLifecycle&&(nativeInlandCenterBiome(game.biome)||movingCanyon)&&game.structures.length===1;
     const shelteredCenter=nativeWorkerLifecycle&&nativeShelteredCenterActor(game,animal);
     if(nativeBodies&&(qualifyAnimalCrop||restoredCenter||ordinaryCenter||singleCenterRaid||shelteredCenter||
        game.raid&&game.raid.animals===activeCropWave))
       options.prepareCenterRuin=prepareCenterRuin;
     if(nativeBodies&&planner.prepareNativeSolidWallRuin){
       options.prepareSolidWallRuin=prepareSolidWallRuin;
       options.prepareGateRuin=!!planner.prepareNativeGateRuin;
     }
     if(nativeBodies&&(mixedFlight||savedFlight||movingCanyon)&&game.raid)options.settleHomeBeforeCenterSuccessor=settleHomeBeforeCenterSuccessor;
     if(nativeBodies&&game.raid){
       options.centerStrikeEndpoint=centerStrikeEndpoint;
     }
     if(nativeBodies)options.centerStrikeSuccessor=centerStrikeSuccessor;
     if(nativeEncounter&&nativeBodies){options.prepareEncounterDraft=prepareEncounterDraft;options.publishEncounterSpawn=publishEncounterSpawn;options.publishFarmBirthMotion=publishFarmBirthMotion;}
     const completeStep=i=>{
       peerCapture?.checkpoint();worldCapture?.checkpoint();if(trackMicroIncome)trackIncome(game,[]);
       nav.serviceRaidConnectivityDemand?.();stepsExecuted=i+1;
       return stepsExecuted<steps&&!residency().missing.length;
     };
     // A simulation-only request can be resolved at the native step,
     // without splitting the command into graphical publications.
     const continueBatch=i=>{
       const more=completeStep(i);
       if(presentation==='none'){
         const settled=nativeProduction?.settleStep();
         if(inputReceipt&&settled&&!more&&steps===1&&inputReceipt.known&&inputReceipt.visited)inputReceipt.finalSettlement=true;
         return settled?settled.then(()=>more?runSteps(i+1):undefined):more;
       }
       if(!more)return false;
       if(game.raid&&game.raid.animals===activeCropWave&&!game.pauses.length&&!game.result)
         motionDemand=nativeProduction?.motionDemand();
       return !motionDemand;
     };
     let recoveryCut=null,centerMotionPublication=null,pendingRuinRecovery=false,gateMotionRecoveryCut=null,carryRaidRecoveryCut=null,pendingFlightRecoveryCut=null,nightHomeRecoveryCut=null;
     const strike=centerStrikeEndpoint();
     const successor=centerStrikeSuccessor();
     let strikeEndpointRecoveryCut=null;
     const nightHomeRetirement=publishedNightHomeEndpoint&&nativeProduction.unpublishedHomeArrival(game.workers[0]?.id,sequence);
     const publishNightHomeEndpoint=(home,remainingSeconds)=>{
       publishedNightHomeEndpoint=home;
       centerMotionPublication={version:1,kind:19,phase:'endpoint',actorId:home.actorId,
         worldBoundary:home.binding.reference.worldBoundary,remainingSeconds};
     };
     function publishNightHomeRetirement(retirement){
       if(!sameNativeHomeRouteAttestation(retirement?.reference.sourceHome,publishedNightHomeEndpoint.binding)||
          retirement.reference.worldBoundary.effectiveTime!==game.elapsed||!planner.nativeWorkerHomeInactive(publishedNightHomeEndpoint.actorId))
         throw Error('Night Home retirement changed its published endpoint');
       stepsExecuted=0;
       centerMotionPublication={version:1,kind:19,phase:'retired',actorId:publishedNightHomeEndpoint.actorId,
         worldBoundary:retirement.reference.worldBoundary,remainingSeconds:command.seconds,retirement};
     }
     async function retireNightHomeBeforeAdvance(owner){
       const result=await nativeProduction.wake(owner.worker.id);
       if(result?.status==='committed')return publishNightHomeRetirement(result.nativeHomeArrivalBinding);
       const error=Error('Night raid requires the published Home endpoint to retire');
       if((result&&result.status!=='cancelled')||!nightHomeLossCurrent(owner)||
          !owner.lossHoldId&&!owner.resources.retirementObserved()&&!owner.consumer.connections().current?.drained)throw error;
       if(!owner.lossHoldId)await waitForAdvanceLossClaim(owner,error);
       await owner.retirement;
       if(!nightHomeLossCurrent(owner))throw error;
       stepsExecuted=0;
       nightHomeRecoveryCut={version:1,holdId:owner.lossHoldId,pendingAt:owner.at,
         worldBoundary:owner.worldBoundary,remainingSeconds:command.seconds};
     }
     for(const [worker,status] of restoredHomesAtSavedCut)if(!game.workers.includes(worker)||worker.status!==status)restoredHomesAtSavedCut.delete(worker);
     const restoredHomeAtSavedCut=game.pauses.length?null:restoredHomesAtSavedCut.keys().next().value;
     const openingFlight=restoredHomeAtSavedCut?.status==='fleeing'&&planner.nativeRestoredPendingFlight();
     const opening=openingFlight?.openingGates&&nativeResourcePreparation&&nativeIntentControl?
       {worker:restoredHomeAtSavedCut,flight:openingFlight,resources:nativeResourcePreparation,consumer:nativeIntentControl}:null;
     const runSteps=first=>{
       if(restoringFarmFlight||restoringCivilFarm||restoringFarmBirth){stepsExecuted=0;return;}
       const motion=nativeFarmBirthContact?.pendingMotion(game);
       if(motion&&!game.pauses.length)return nativeProduction.wake(motion.actor).then(result=>{
         const next=nativeFarmBirthContact.pendingMotion(game);
         const acquired=result?.status==='committed'&&(next?.actor!==motion.actor||next?.kind!==motion.kind);
         const waiting=!result&&!nativeProduction.status().fault&&nativeResourcePreparation?.status().phase==='running'&&!nativeIntentControl?.status().closed;
         // Adopt the just-acquired pose before another request can hold the
         // same Surface slot. The next command still owns the original step.
         if(acquired||waiting){
           stepsExecuted=first;
           centerMotionPublication={...publishFarmBirthMotion(motion),remainingSeconds:command.seconds};
           return;
         }
         throw Error('Farm birth requires its native motion before advancing: '+motion.kind+' '+(result?.status??'unavailable'));
       });
       const farmReturn=nativeFarmBirthContact?.pendingCivilReturn(game);
       if(farmReturn)return nativeProduction.wake('worker-'+farmReturn.actorId).then(result=>{
         if(result?.status!=='committed'||nativeFarmBirthContact.pendingCivilReturn(game))
           throw Error('Farm birth return requires its native Farm before advancing');
         return runSteps(first);
       });
       if(savedFlight?.marker.strike&&restoredAnimal&&planner.nativeAnimalCropState(restoredAnimal.id)?.mode===5){
         if(presentation!=='none'||game.pauses.length){stepsExecuted=0;return;}
         return nativeProduction.wake().then(result=>{
           if(result?.status!=='committed')throw Error('Saved flight lost its active strike');
           return runSteps(first);
         });
       }
       const restoredMotion=restoredAnimal&&planner.nativeAnimalCropState(restoredAnimal.id);
       const wallStrike=restoredMotion?.mode===5&&restoredMotion.purpose==='wall';
       const gateRetreat=restoredMotion?.mode===1&&restoredMotion.retreat&&nativePalisadeTerminalGate(game,restoredAnimal);
       if((wallStrike||gateRetreat)&&!game.pauses.length){
         const at=game.elapsed;
         return nativeProduction.wake(restoredAnimal.id).then(result=>{
           const binding=(wallStrike?planner.nativeAnimalCropStrikeExecution(restoredAnimal.id):
             planner.nativeAnimalCropRouteExecution(restoredAnimal.id,{allowInitialTangent:true}))?.binding;
           const ref=binding?.reference,kind=wallStrike?27:26;
           if(result?.status!=='committed'||ref?.kind!==kind||wallStrike&&binding.attackId!==restoredMotion.restore.attackId||
              ref.requestSequence!==restoredMotion.requestSequence||ref.bodyId!==restoredMotion.body||
              game.elapsed!==at||ref.worldBoundary.effectiveTime!==at)
             throw Error('Saved Palisade motion requires its exact draw before advancing');
           stepsExecuted=first;
           centerMotionPublication={version:1,kind,actorId:ref.actorId,...(wallStrike?{attackId:binding.attackId}:{}),
             worldBoundary:ref.worldBoundary,remainingSeconds:command.seconds};
         });
       }
       if(first===0&&homeAtNight){
         stepsExecuted=0;
         publishNightHomeEndpoint(homeAtNight,command.seconds);
         return Promise.resolve();
       }
       for(let i=first;i<steps;i++){
         if(inputReceipt)inputReceipt.visited=true;
         const boundary=advanceReal(game,command.seconds,nav,options);
         if(boundary){if(inputReceipt)inputReceipt.known=false;return boundary.then(stopped=>{
           if(inputReceipt?.shieldEntries&&inputReceipt.shieldEntries===inputReceipt.advanceEntries&&
              !inputReceipt.preAdvanceWait&&!stopped&&inputReceipt.complete&&inputReceipt.allTicksComplete&&
              !game.pauses.length&&!game.result&&
              Math.abs(inputReceipt.seconds-command.seconds)<=64*Number.EPSILON*command.seconds)
             inputReceipt.known=true;
           if(canCertifyCivilHomeAdvance(inputReceipt,stopped,game)){
             inputReceipt.known=true;
             inputReceipt.civilPartialCertified=!inputReceipt.complete;
           }
           if(stopped?.nightHome){
             const {nightHome:home}=stopped,remainingSeconds=stopped.remainingSeconds>1e-9?stopped.remainingSeconds:0;
             if(remainingSeconds)stepsExecuted=i;
             else completeStep(i);
             publishNightHomeEndpoint(home,remainingSeconds);
             return;
           }
           if(stopped?.carryRaidRecoveryCut){
             const remainingSeconds=stopped.remainingSeconds>1e-9?stopped.remainingSeconds:0;
             if(remainingSeconds)stepsExecuted=i;
             else completeStep(i);
             carryRaidRecoveryCut={...stopped.carryRaidRecoveryCut,remainingSeconds};
             return;
           }
           if(stopped?.centerMotionPublication){
             if(([2,4,23,24].includes(stopped.centerMotionPublication.kind)||stopped.centerMotionPublication.phase==='farm-birth'||stopped.centerMotionPublication.phase==='endpoint'&&
                 stopped.centerMotionPublication.kind===27||stopped.centerMotionPublication.phase==='successor'&&
                 stopped.centerMotionPublication.kind===26)&&!stopped.remainingSeconds)completeStep(i);
             else stepsExecuted=i;
             centerMotionPublication={...stopped.centerMotionPublication,remainingSeconds:stopped.remainingSeconds,
               ...(stopped.substepTailSeconds?{substepTailSeconds:stopped.substepTailSeconds}:{})};
             return;
           }
           if(stopped?.pendingRuinRecovery){
             stepsExecuted=i;
             pendingRuinRecovery=true;
             recoveryCut={...stopped.pendingRuinRecovery,remainingSeconds:stopped.remainingSeconds};
             return;
           }
           if(stopped){
             const {lossClaim,acquired}=encounterDraftAdvance;
             completeStep(i);
             const remainingSeconds=stopped.remainingSeconds>1e-9?stopped.remainingSeconds:0;
             if(remainingSeconds)stepsExecuted=i;
             recoveryCut={version:1,holdId:lossClaim.holdId,worldBoundary:acquired.boundary,remainingSeconds};
             return;
           }
           const continuation=continueBatch(i);
           return continuation===true?runSteps(i+1):continuation||undefined;
         });}
         const continuation=continueBatch(i);
         if(continuation!==true)return continuation||undefined;
       }
     };
     async function restoreWaveBeforeAdvance(){
       // An approach may need the corridor of a worker who was already
       // running at the cut. Offer each such Home once before declaring
       // the animal route against a stationary body. A blocked Home remains
       // pending and competes normally after the other actors have moved.
       if(presentation==='none')for(const worker of game.workers){
         if(worker.nativeRouteAdmission==='pending-raid-flight-resources'&&returningFromShift(game,worker))
           await nativeProduction.wake(worker.id);
       }
       // Reconstruct acquired programs at the saved clock. Only the legacy
       // presentation protocol needs an intermediate publication per binding.
       for(;;){
         const binding=savedWaveOrder.map(id=>nativeProduction.unpublishedAnimalMotion(id,sequence)).find(Boolean);
         if(binding){
           const ref=binding.reference;
           const expected=savedPrograms.get('animal-'+ref.actorId);
           if(!expected||ref.kind!==(expected.mode==='strike'?27:26)||binding.attackId!==expected.attackId||
              (expected.mode==='retreat')!==(ref.purpose==='retreat')||ref.worldBoundary.effectiveTime!==coldCropWave.at)
             throw Error('Saved wave gained a different program');
           if(presentation==='draw'){
             stepsExecuted=0;
             centerMotionPublication={version:1,kind:ref.kind,actorId:ref.actorId,...(ref.kind===27?{attackId:binding.attackId}:{}),worldBoundary:ref.worldBoundary,remainingSeconds:command.seconds};
             return;
           }
         }
         if(savedWaveOrder.every(waveProgramAcquired))break;
         const result=await nativeProduction.wake();
         if(closed||result?.status!=='committed'&&!(result?.status==='blocked'&&nativeProduction.status().active))
           throw Error('Saved wave requires its acquired programs before advancing');
       }
       for(const id of savedPendingRetreats){
         const motion=planner.nativeAnimalCropState(id);
         if(motion?.mode!==1||motion.purpose!=='retreat')throw Error('Saved center wave lost a pending retreat before advancing');
       }
       finishWaveRestore();
       return runSteps(0);
     }
     function continueRestoredHomes(worker){
       restoredHomesAtSavedCut.delete(worker);
       const next=restoredHomesAtSavedCut.keys().next().value;
       if(next)return publishRestoredHomeAtSavedCut(next);
       // Restore the actions sharing this cut before advancing across shift end.
       if(game.workers.some(w=>w.nativeRouteAdmission==='pending-action-resources'))
         return Promise.resolve(nativeProduction.settleStep()).then(()=>runSteps(0));
       return runSteps(0);
     }
     async function publishRestoredHomeAtSavedCut(worker=restoredHomeAtSavedCut){
       // Publish the acquired Home at the saved clock before a raid can
       // replace it, or before a restored leaf spends the rest of its turn.

       if(!planner.nativeHomeRouteExecution(worker.id)){
         const acquired=await nativeProduction.wake(worker.id);
         // Another worker can lawfully reserve the entry first on reload.
         // Keep the blocked body at its verified pose. Normal planning will
         // retry it as the reservation changes. A raid handoff still has to
         // prove its own source before replacing the interrupted action.
         if(!closed&&presentation==='none'&&acquired?.status==='blocked'&&worker.status==='returning'&&
            !game.raid&&worker.nativeRouteAdmission==='pending-home-resources'&&
            planner.nativeHomeRequestReference(worker.id)&&planner.projectNativeHomeExecution(game,worker))
           return continueRestoredHomes(worker);
         if(closed||acquired?.status!=='committed'){
           const error=Error('Saved Home requires an acquired route before advancing');
           if(acquired?.status!=='cancelled'||!opening||!openingHomeSourceCurrent(opening)||
              !opening.lossHoldId&&!opening.resources.retirementObserved()&&!opening.consumer.connections().current?.drained)
             throw error;
           if(!opening.lossHoldId)await waitForAdvanceLossClaim(opening,error);
           await opening.retirement;
           if(!openingHomeSourceCurrent(opening))throw error;
           stepsExecuted=0;
           pendingFlightRecoveryCut={version:1,holdId:opening.lossHoldId,pendingAt:game.elapsed,
             worldBoundary:opening.flight.worldBoundary??null,remainingSeconds:command.seconds};
           return;
         }
       }
       const reference=planner.nativeHomeRouteExecution(worker.id)?.binding.reference;
       if(worker.nativeRouteAdmission!=='native-home'||reference?.worldBoundary.effectiveTime!==game.elapsed)
         throw Error('Saved Home lost its acquired clock');
       if(presentation==='none')return continueRestoredHomes(worker);
       restoredHomesAtSavedCut.delete(worker);
       stepsExecuted=0;
       centerMotionPublication={version:1,kind:18,actorId:reference.actorId,worldBoundary:reference.worldBoundary,remainingSeconds:command.seconds};
     }
     const finishCapture=()=>{activeHistoricalCapture=null;if(clockCapture){clockCapture.end=game.elapsed;clockCapture.endPauses=[...game.pauses];}if(worldCapture)worldMotionTrace=worldCapture.finish();if(start){const end={at:game.elapsed,x:trackedActor.x,z:trackedActor.z},segments=motionSegments;motionSegments=null;let x=start.x,z=start.z,continuous=true,timed=true,lastTime=start.at;for(const segment of segments){if(segment.x0!==x||segment.z0!==z)continuous=false;x=segment.x1;z=segment.z1;if(!Number.isFinite(segment.t0)||!Number.isFinite(segment.t1)||segment.t0<lastTime-1e-8||segment.t1<segment.t0||segment.t1>end.at+1e-8)timed=false;else lastTime=segment.t1;}if(end.x!==x||end.z!==z||!(game.raid?.animals??[]).includes(trackedActor)&&!game.workers.includes(trackedActor))continuous=false;motionTrace={actorId:trackedActor.id,start,end,segments,continuous,timed,...(peerCapture?peerCapture.finish():{})};}};
     activeHistoricalCapture=eventBoundaries;
     const closing=!nativeBoundaryPending&&unattendedGateMotors();
     let pending,flightOwner;
     const finishGateMotion=motion=>{
       if(!motion)return runSteps(0);
       stepsExecuted=0;
       if(motion.gateMotionRecovery)gateMotionRecoveryCut={...motion.gateMotionRecovery,remainingSeconds:command.seconds};
       else centerMotionPublication={...motion,remainingSeconds:command.seconds};
     };
     const continueEncounterFlight=cut=>{
       flightOwner=cut;
       return advanceEncounterFlightCut(cut).then(motion=>{
         if(!motion?.encounterFlightLoss)return finishGateMotion(motion);
         stepsExecuted=0;
         pendingFlightRecoveryCut={...motion.encounterFlightLoss,remainingSeconds:command.seconds};
       });
     };
     if(opening)openingHomeAdvance=opening;
     if(pendingNightHome)nightHomeAdvance=pendingNightHome;
     // Publish the retirement before arming an unattended motor or opening
     // the raid. Surface needs to adopt the absent worker for that next frame.
     try{pending=pendingNightHome?retireNightHomeBeforeAdvance(pendingNightHome):
       nightHomeRetirement?Promise.resolve().then(()=>publishNightHomeRetirement(nightHomeRetirement)):
       restoredHomeAtSavedCut?publishRestoredHomeAtSavedCut():restoringWave&&!game.pauses.length?restoreWaveBeforeAdvance():
       restoringShelteredMotors&&!game.pauses.length?runGateMotionAdvance(restoreShelteredClosingGates).then(finishGateMotion):
       encounterFlightCut&&encounterFlightCut.phase!=='spawn'&&!game.pauses.length?continueEncounterFlight(encounterFlightCut):
       closing?runGateMotionAdvance(owner=>{
        owner.unattended=true;
        owner.idle=closing.idle?.binding;
        owner.previous=planner.nativeWorldResourceBoundary();
        return commitClosingGateMotion(closing.expected,closing.motors,owner);
       }).then(finishGateMotion):successor?advanceCenterStrikeSuccessor(successor):
       strike?.arrived?advanceCenterStrikeEndpoint(strike):runSteps(0);}catch(error){finishCapture();throw error;}
     async function advanceCenterStrikeSuccessor(owner){
       if(strikeEndpointAdvance)throw Error('Center strike successor already owns the advance');
       strikeEndpointAdvance=owner;
       const result=await nativeProduction.wake(owner.actorId);
       if(parkCancelledCenterStrikeAdvance(owner,result))return;
       if(result?.status==='cancelled'&&heldCenterStrikeSuccessor(owner)){
         await waitForAdvanceLossClaim(owner,Error('Center strike successor lost its preparation without a replacement request'));
         if(parkCancelledCenterStrikeAdvance(owner,result))return;
       }
       strikeEndpointAdvance=null;
       const binding=planner.nativeAnimalRouteBinding(owner.actorId),[request]=owner.source.pending;
       if(closed||result?.status!=='committed'||binding?.purpose!==request.purpose||binding.bodyId!==request.bodyId||
          binding.requestSequence!==request.requestSequence||binding.worldBoundary.effectiveTime!==owner.at||
          !sameNativeWorldBoundary(binding.worldBoundary,planner.nativeWorldResourceBoundary()))
         throw Error('Center strike successor requires its exact route before advancing');
       // Give Draw the newly acquired route before Hosted spends the pending step.
       stepsExecuted=0;
       centerMotionPublication={version:1,kind:26,phase:'successor-acquired',actorId:binding.actorId,
         worldBoundary:binding.worldBoundary,remainingSeconds:command.seconds};
     }
     function parkCancelledCenterStrikeAdvance(owner,result){
       if(result?.status!=='cancelled'||!owner.lossHoldId||!heldCenterStrikeAdvance(owner))return false;
       stepsExecuted=0;
       strikeEndpointRecoveryCut={version:1,holdId:owner.lossHoldId,pendingAt:owner.at,
         worldBoundary:owner.publication.worldBoundary,remainingSeconds:command.seconds};
       return true;
     }
     function advanceCenterStrikeEndpoint(owner){
       if(strikeEndpointAdvance)throw Error('Center strike endpoint already owns the advance');
       strikeEndpointAdvance=owner;
       return nativeProduction.wake(owner.actorId).then(async result=>{
         if(result?.status==='cancelled'&&!owner.lossHoldId&&heldCenterStrikeEndpoint(owner))
           await waitForAdvanceLossClaim(owner,Error('Center strike endpoint lost its preparation without a replacement request'));
         if(parkCancelledCenterStrikeAdvance(owner,result))return;
         strikeEndpointAdvance=null;
         if(closed||result?.status!=='committed'||centerStrikeEndpoint()?.arrived)
           throw Error('Center strike endpoint requires its native attack before advancing');
         return runSteps(0);
       });
     }
     if(pending){
       if(inputReceipt&&!inputReceipt.visited)inputReceipt.preAdvanceWait=true;
       if(inputReceipt&&!inputReceipt.finalSettlement)inputReceipt.known=false;
       const gateOwner=gateMotionAdvance;
       const done=advanceResult=pending.finally(finishCapture).then(()=>{
         // Motion acquired during the cut is outside the sampled tick tape.
         if(centerMotionPublication||gateMotionRecoveryCut||pendingFlightRecoveryCut||nightHomeRecoveryCut)motionTrace=worldMotionTrace=null;
         const result=publishResult();
         if(centerMotionPublication){result.stepsExecuted=stepsExecuted;result.centerMotionPublication=centerMotionPublication;}
         if(gateMotionRecoveryCut)result.gateMotionRecoveryCut=gateMotionRecoveryCut;
         if(pendingFlightRecoveryCut)result.pendingFlightRecoveryCut=pendingFlightRecoveryCut;
         if(nightHomeRecoveryCut)result.nightHomeRecoveryCut=nightHomeRecoveryCut;
         if(strikeEndpointRecoveryCut)result.strikeEndpointRecoveryCut=strikeEndpointRecoveryCut;
         if(carryRaidRecoveryCut){
           result.carryRaidRecoveryCut=carryRaidRecoveryCut;
           result.stepsExecuted=stepsExecuted;
         }
         const owner=pendingRuinRecovery?centerRuinAdvance:encounterDraftAdvance;
         if(recoveryCut){
           result[pendingRuinRecovery?'pendingRuinRecoveryCut':'encounterRecoveryCut']=recoveryCut;
           result.stepsExecuted=stepsExecuted;
           owner.published=recoveryCut;
         }else if(shieldAdvance||centerRuinAdvance||owner){
           if(centerRuinAdvance?.submitted)retainCenterRuinSubmission(centerRuinAdvance);
           else if(presentation==='draw'||(shieldAdvance??centerRuinAdvance??owner).receipt)nativeProduction.resume((shieldAdvance??centerRuinAdvance??owner).receipt);
           shieldAdvance=centerRuinAdvance=encounterDraftAdvance=null;
         }
         owner?.lossClaim?.resolve();
         return result;
       }).catch(error=>{
         // Never serialize the private partial advance as a successful command.
         // Closing the authority aborts the retained resource through its owner.
         const owner=shieldAdvance??centerRuinAdvance??encounterDraftAdvance;if(owner)owner.failure=error;
         owner?.lossClaim?.reject(error);
         throw error;
       });
       if(flightOwner){
         flightOwner.pendingAdvance=done;
         const clear=()=>{if(flightOwner.pendingAdvance===done)flightOwner.pendingAdvance=null;};
         done.then(clear,clear);
       }
       if(gateOwner)gateOwner.done=done;
       if(strikeEndpointAdvance&&strikeEndpointAdvance===(successor??strike))strikeEndpointAdvance.done=done;
       if(pendingNightHome){
         pendingNightHome.done=done.finally(()=>{nightHomeAdvance=null;});
         return pendingNightHome.done;
       }
       if(!opening)return done;
       opening.done=done.finally(()=>{openingHomeAdvance=null;});
       return opening.done;
     }
     finishCapture();
    }else if(command.kind==='trackPathMotion'){
     if(command.actorId!==null&&(typeof command.actorId!=='string'||!command.actorId)||command.includePeers!==undefined&&typeof command.includePeers!=='boolean'||command.world!==undefined&&typeof command.world!=='boolean'||command.world===true&&(command.actorId!==null||command.includePeers===true))throw TypeError('Invalid motion actor');
     const next=command.actorId===null?null:[...(game.raid?.animals??[]),...game.workers].find(a=>a.id===command.actorId)??null;
     if(command.actorId!==null&&!next){rejection='No existe ese personaje';value=false;}
     else{stopMotion?.();stopMotion=null;trackedActor=next;trackWorldMotion=command.world===true;trackMotionPeers=!!trackedActor&&command.includePeers===true;if(trackedActor)stopMotion=observePathMotion(trackedActor,(x0,z0,x1,z1,t0,t1)=>{if(motionSegments)motionSegments.push({at:game.elapsed,x0,z0,x1,z1,t0,t1});});value=true;}
    }else if(command.kind==='pause'||command.kind==='resume'){
     if(typeof command.reason!=='string'||!command.reason)throw TypeError('Invalid pause reason');
     (command.kind==='pause'?pause:resume)(game,command.reason);
    }else if(command.kind==='continuePostgame'){
     resume(game,'result');continuePostgame(game);
    }else if(command.kind==='cinematicStart'||command.kind==='cinematicFinish'){
     if(!Number.isSafeInteger(command.act)||command.act<1||command.act>10)throw TypeError('Invalid cinematic act');
     const active=game.pauses.includes('campaign-cinematic');
     // Recovery can lose the reply after the current act has already paused Game.
     if(dueCinematicAct(game)!==command.act||command.kind==='cinematicFinish'&&!active)rejection='La cinemática ya no corresponde al estado de la partida';
     else if(command.kind==='cinematicStart'){pause(game,'campaign-cinematic');value=true;}
     else{finishCinematicAct(game,command.act);resume(game,'campaign-cinematic');value=true;}
    }else if(command.kind==='setNavigationView'){
     setNavigationView(command.view);
    }else if(command.kind==='raidCameraFocus'){
     if(typeof command.raidId!=='string'||!command.raidId||typeof command.animalId!=='string'||!command.animalId)throw TypeError('Invalid raid camera focus');
     const raid=game.raid,animal=raid?.animals.find(item=>item.id===command.animalId);
     if(!raid||raid.id!==command.raidId||!animal||['gone','retreating'].includes(animal.status)||raid.cameraFocusedAnimalId&&raid.cameraFocusedAnimalId!==animal.id)value=false;
     else{raid.cameraFocusedAnimalId=animal.id;value=true;}
    }else if(command.kind==='tutorialStart'){
     if(tutorial)throw Error('Tutorial already started');tutorial=createWorkerTutorial(game,command.seen);value=tutorial.execute({action:'update',narrating:null});
    }else if(command.kind==='tutorialCommand'){
     if(!tutorial)throw Error('Tutorial not started');value=tutorial.execute(command);
    }else if(command.kind==='tutorialGuideTarget'){
     if(command.trackGuideRevision!==undefined&&typeof command.trackGuideRevision!=='boolean')throw TypeError('Invalid tutorial guide revision request');if(command.trackGuideRevision===false){tutorialGuideTracker.clear();value=null;}else{
     if(!['center','plant','spell'].includes(command.toolKind)||command.toolSpell!==null&&command.toolSpell!==undefined&&!['growth','multiply'].includes(command.toolSpell))throw TypeError('Invalid tutorial guide request');
     if(command.trackGuideRevision===true)tutorialGuideTracker.subscribe(game,{toolKind:command.toolKind,toolSpell:command.toolSpell??null});
     try{value=withResidentChunks(()=>{const config=tutorialHandTarget(game,nav,command.toolKind,command.toolSpell??null);if(!config||command.guardianContext===undefined)return config;const context=command.guardianContext;requireGuardianMetadata();if(!context||typeof context!=='object'||Array.isArray(context)||!guardianTerrainEpoch||context.epoch!==guardianTerrainEpoch)throw Error('Guardian terrain epoch unavailable or stale');const cropHeightInputs=new Map(),origin=queryGuardianTutorialOrigin({state:game,nav,sequence,epoch:context.epoch,terrainManifest:guardianTerrainManifest,publication:context.publication,camera:context.camera,exclusions:context.exclusions,assets:guardianMetadata.assets,cropHeights:guardianMetadata.cropHeights},config,cropHeightInputs);return {...config,origin,cropHeightInputs:[...cropHeightInputs.values()]};},commandLoadedChunks);}catch(error){if(error instanceof SpatialChunkUnavailable)value=null;else if(command.guardianContext!==undefined){rejection=String(error?.message??error);value=null;}else throw error;}
     if(command.trackGuideRevision===true&&value?.cropHeightInputs)tutorialGuideTracker.bindHeights(game,value.cropHeightInputs);}
    }else if(command.kind==='qaGuardianOrigin'){
     try{requireGuardianMetadata();if(!guardianTerrainEpoch||command.epoch!==guardianTerrainEpoch)throw Error('Guardian terrain epoch unavailable or stale');value=withResidentChunks(()=>queryGuardianOrigin({state:game,nav,sequence,epoch:command.epoch,terrainManifest:guardianTerrainManifest,publication:command.publication,camera:command.camera,exclusions:command.exclusions,assets:guardianMetadata.assets,cropHeights:guardianMetadata.cropHeights,targetId:command.targetId}),commandLoadedChunks);}catch(error){rejection=String(error?.message??error);value=false;}
    }else if(command.kind==='tutorialActionPause'){
     if(typeof command.hudTarget!=='boolean'||typeof command.worldTarget!=='boolean'||typeof command.selectionOpen!=='boolean')throw TypeError('Invalid tutorial guidance');
     value=syncTutorialActionPause(game,command);
    }else if(command.kind==='castAttack'){
     if(typeof command.id!=='string'||!command.id||!Number.isFinite(command.x)||!Number.isFinite(command.z))throw TypeError('Invalid attack command');
     rejection=spellRejection(command,'attack');
     let selection=command.selection??{};
     if(!rejection&&command.guardianContext!==undefined&&!game.commandIds.includes(command.id)&&!Object.hasOwn(game.ledger.entries,command.id)){
      try{requireGuardianMetadata();const context=command.guardianContext;if(!context||typeof context!=='object'||Array.isArray(context))throw Error('Invalid guardian context');if(!guardianTerrainEpoch||context.epoch!==guardianTerrainEpoch)throw Error('Guardian terrain epoch unavailable or stale');const origin=withResidentChunks(()=>queryGuardianOrigin({state:game,nav,sequence,epoch:context.epoch,terrainManifest:guardianTerrainManifest,publication:context.publication,camera:context.camera,exclusions:context.exclusions,assets:guardianMetadata.assets,cropHeights:guardianMetadata.cropHeights,targetId:command.targetId}),commandLoadedChunks);selection={...selection,origin};}catch(error){rejection=String(error?.message??error);}
     }
     if(rejection||game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id))value=false;
     else{
      if(!physics||!physics.supports(command.targetId))throw Error('Target is not supported by worker physics');
      physics.assertEnvironment(command.targetId);
      value=cast(game,command.id,'attack',command.x,command.z,nav,{...selection,targetId:command.targetId});
      const hit=game.raid?.animals.find(a=>a.id===command.targetId);
      if(value&&hit&&nativeGuardianImpactCurrent(game,hit)){
       const clock=planner.nativeCausalClock();
       // The hit revokes the old route immediately, before another tick can
       // publish a watermark or start the scheduled physical impact.
       const receipt=planner.commitNativeCausalClock({rate:clock.rate,paused:clock.paused});
       if(!['committed','unchanged'].includes(receipt.status)||receipt.clock.intentSequence!==guardianImpacts.get(hit).interrupted.revocation)
        throw Error('Native Guardian interruption lacks its causal clock');
      }
     }
    }else if(command.kind==='castShield'){
     if(typeof command.id!=='string'||!command.id||!Number.isFinite(command.x)||!Number.isFinite(command.z))throw TypeError('Invalid shield command');
     if(presentation==='none'&&canPrepareOrdinaryShield())return executeLocalStructure();
     const owner=nativeStructurePreparation,prepared=nativeBodies&&owner?.command.kind==='castShield';
     if(prepared){
      if(owner.identity!==structureIdentity(command)||!owner.ready||!nativeCommandOwnerCurrent(owner)){value=false;rejection='El Escudo tiene otra preparación pendiente';}
      else if(owner.consume){const result=owner.consume();value=result.status==='committed';if(!value)rejection='El Escudo cambió durante su preparación: '+result.status;}
      else{value=false;rejection=owner.rejection??null;}
     }else if(nativeBodies&&game.raid?.animals.some(animal=>planner.nativeAnimalCropState(animal.id))){
      value=false;rejection='El Escudo necesita preparar la presentación de la incursión';
     }else{rejection=spellRejection(command,'shield');value=rejection?false:cast(game,command.id,'shield',command.x,command.z,nav,command.selection??null);}
    }else if(command.kind==='castAgricultural'){
     if(typeof command.id!=='string'||!command.id||!['growth','multiply'].includes(command.spell)||!Number.isFinite(command.x)||!Number.isFinite(command.z))throw TypeError('Invalid agricultural spell command');
     rejection=spellRejection(command,command.spell);value=rejection?false:cast(game,command.id,command.spell,command.x,command.z,nav,command.selection??undefined);
    }else if(command.kind==='plant'){
     if(typeof command.id!=='string'||!command.id||typeof command.species!=='string'||!command.species||!Number.isFinite(command.x)||!Number.isFinite(command.z)||command.nearTouch!==undefined&&typeof command.nearTouch!=='boolean')throw TypeError('Invalid plant command');
     const point={x:command.x,z:command.z},resolveTarget=()=>command.nearTouch?plantTouchTarget(game,point,nav):point;
     let target,placement;
     const duplicate=game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id);
     const requirePrepared=planner.nativeWorldResourceBoundary()!==null||!!nativeProduction?.status().active;
     if(requirePrepared&&duplicate){value=false;return publishResult();}
     try{
      target=withResidentChunks(resolveTarget,commandLoadedChunks,requirePrepared);
      placement=withResidentChunks(()=>validatePlant(game,target.x,target.z,nav),commandLoadedChunks,requirePrepared);
     }catch(error){
      if(requirePrepared&&error instanceof SpatialChunkUnavailable){
       const keys=[...new Set(error.missing.map(({cx,cz})=>`${cx},${cz}`))];
       const missing=keys.filter(key=>!loaded.has(key));
       if(missing.length&&missing.length<=64){
        plantPlacementRegions=missing;
        return publishResult();
       }
       rejection='El terreno de este cultivo aún no está disponible';
      }else if(error instanceof PlantPlacementError)rejection=error.message;
      else throw error;
     }
     if(!rejection&&!duplicate&&!permission(game,'plant'))rejection='Esta acción no está disponible ahora';
     if(!rejection&&!duplicate)try{validatePlantPurchase(game,command.species);}catch(error){if(error?.code!=='hiring-reserve'&&error?.message!=='Cultivo desconocido')throw error;rejection=error.message;}
     if(requirePrepared&&!rejection&&placement.check.suppress?.length){
      if(nativeStructurePreparation){plantTerrainRetry='owner';return publishResult();}
      const suppression=placement.check.suppress;
      const crop=projectNewPlant(game,command.species,target.x,target.z,placement.center.id),cropStamp=JSON.stringify(crop);
      return admitNativeTerrainMutation(()=>{
       const selected=resolveTarget();
       if(selected.x!==target.x||selected.z!==target.z||!permission(game,'plant'))throw Error('Native plant placement changed before preparation');
       const current=validatePlant(game,selected.x,selected.z,nav);
       validatePlantPurchase(game,command.species);
       if(current.center!==placement.center||JSON.stringify(current.check.suppress)!==JSON.stringify(suppression)||
          JSON.stringify(projectNewPlant(game,command.species,selected.x,selected.z,current.center.id))!==cropStamp)
        throw Error('Native plant suppression changed before preparation');
       const records=[...new Set([...session.suppressed,...suppression])].map(id=>{
        const [group,gx,gz]=id.split(':').slice(1).map(Number);
        return {group,gx,gz};
       });
       return {type:'restoreRemovedProps',records};
      },(added,needsPublication)=>{
       if(needsPublication){plantTerrainRetry='projection';return publishResult();}
       if(!added||value!==true)throw Error('Native plant suppressions were not acquired');
       return publishResult();
      },{plantProjection:{suppression:{version:1,commandId:command.id,props:suppression,crop},project(){
       const adopt=session.prepareNativePropSuppressionAdoption(suppression);
       let adopted=false;
       const preparedNav=Object.assign(Object.create(nav),{
        placement:(x,z,radius)=>x===target.x&&z===target.z&&radius===.4?placement.check:nav.placement(x,z,radius),
        syncCropPlacement(next,removed){
         if(adopted||removed!==suppression)throw Error('Native plant suppression lost its owner');
         adopt(next.suppressed);adopted=true;
         return nav.syncCropPlacement(next,removed);
        }
       });
       value=plant(game,command.id,command.species,target.x,target.z,preparedNav);
       if(value!==true||!adopted||JSON.stringify(game.plants.at(-1))!==cropStamp)
        throw Error('Native plant suppression was not adopted');
      }}});
     }
     value=rejection?false:plant(game,command.id,command.species,target.x,target.z,nav);
    }else if(command.kind==='microSchedule'){
     const keys=['rng','cooldown','eventCooldowns','ignored','history','negativeTimes'];if(!command.schedule||typeof command.schedule!=='object'||Array.isArray(command.schedule)||Object.keys(command.schedule).length!==keys.length||keys.some(key=>!Object.hasOwn(command.schedule,key)))throw TypeError('Invalid microevent schedule');
     const memory=microState(game),next={...memory,...structuredClone(command.schedule)};validateMicroState({...game,microevents:next});for(const key of keys)memory[key]=next[key];
    }else if(command.kind==='microIncome'){
     if(typeof command.enabled!=='boolean')throw TypeError('Invalid microevent income policy');trackMicroIncome=command.enabled;if(trackMicroIncome)trackIncome(game,[]);
    }else if(command.kind==='microReserve'){
     if(typeof command.eventType!=='string'||!command.eventType||typeof command.targetId!=='string'||!command.targetId)throw TypeError('Invalid microevent reservation');
     value=reserveEvent(game,command.eventType,command.targetId);
    }else if(command.kind==='microSettle'){
     if(!command.ticket||typeof command.ticket!=='object'||Array.isArray(command.ticket)||typeof command.ticket.id!=='string'||typeof command.ticket.type!=='string'||typeof command.ticket.targetId!=='string'||!['completed','ignored','cancelled'].includes(command.outcome)||typeof command.enabled!=='boolean'||typeof command.losses!=='boolean')throw TypeError('Invalid microevent settlement');
     value=settleEvent(game,command.ticket,command.outcome,{enabled:command.enabled,losses:command.losses});
    }else if(command.kind==='microDisable'){
     disableMicroEconomy(game);
    }else if(command.kind==='previewBlessing'){
     if(typeof command.targetId!=='string'||!command.targetId)throw TypeError('Invalid blessing preview target');value=previewBlessing(game,command.targetId);
    }else if(command.kind==='bless'){
     const quote=quoteBlessing(command),owner=nativeStructurePreparation;
     rejection=quote.rejection??null;
     if(!rejection&&!quote.duplicate&&nativeBlessingWorkers(command.targetId).length){
      if(owner?.identity===structureIdentity(command)&&nativeCommandOwnerCurrent(owner)&&owner.consume){
       const result=owner.consume();if(result.status==='committed-control-failed')throw Error(result.error);
       value=result.status==='committed';if(!value)rejection='El cultivo cambió durante la preparación del Despertar.';
      }else{value=false;rejection='El Despertar necesita preparar el relevo del trabajador asignado.';}
     }else value=rejection?false:bless(game,command.id,command.targetId);
    }else if(command.kind==='harvest'||command.kind==='requestRepair'){
     if(typeof command.id!=='string'||!command.id||typeof command.targetId!=='string'||!command.targetId)throw TypeError('Invalid farm command');
     try{(command.kind==='harvest'?validateHarvest:validateRepair)(game,command.targetId);}catch(error){rejection=error.message;}
     if(!rejection&&!game.commandIds.includes(command.id)&&!Object.hasOwn(game.ledger.entries,command.id)&&!permission(game,command.kind==='harvest'?'harvest':'repair'))rejection='Esta acción no está disponible ahora';
     value=rejection?false:(command.kind==='harvest'?harvest:requestRepair)(game,command.id,command.targetId);
    }else if(command.kind==='openInitialHiring'){
     openInitialHiring(game);
    }else if(command.kind==='hire'||command.kind==='hireAdditional'){
     if(typeof command.id!=='string'||!command.id||!command.selection||typeof command.selection!=='object'||Array.isArray(command.selection)||command.kind==='hireAdditional'&&(typeof command.centerId!=='string'||!command.centerId))throw TypeError('Invalid hiring command');
     try{if(command.kind==='hire')validateHire(game,command.id,command.selection);else validateHireAdditional(game,command.id,command.selection,command.centerId);}catch(error){rejection=error.message;}
     const previousWorkers=nativeBodies?new Set(game.workers.map(w=>w.id)):null;
     value=rejection?false:(command.kind==='hire'?hire(game,command.id,command.selection):hireAdditional(game,command.id,command.selection,command.centerId))??null;
     if(previousWorkers){
      planner.flushWorldEvents();
      planner.flushTaskEvents();
      const newborns=game.workers.filter(worker=>!previousWorkers.has(worker.id)&&worker.status==='arriving');
      for(const worker of newborns)planner.requestNativeFarmArrivalResources(game,worker,{canonical:false});
      if(newborns.length)nativeBirthsPending=true;
      planner.flushTaskEvents();admitPendingNativeBirths({force:newborns.length>0});
     }
    }else if(command.kind==='buildWallChain'||command.kind==='placeStructure'){
     if(nativeBodies){
      if(presentation==='none')return executeLocalStructure();
      const owner=nativeStructurePreparation;
      if(nativeStructureFailure)throw nativeStructureFailure;
      if(owner?.fifoRetirement?.sequence===command.sequence&&owner.identity===structureIdentity(command)){value=false;rejection=owner.rejection;}
      else if(!owner?.ready||owner.identity!==structureIdentity(command)||!nativeCommandOwnerCurrent(owner)){value=false;rejection='La construcción necesita su preparación nativa';}
      else if(owner.rejection||!owner.consume){value=false;rejection=owner.rejection??'La construcción ya no tiene una preparación vigente';}
      else{
       const result=owner.consume();
       if(result.status==='committed-control-failed')throw Error(result.error);
       value=result.status==='committed';
       if(value){
        if(result.nativeBarrierAdditionBinding?.reference.version===5)owner.fixedGateBinding=result.nativeBarrierAdditionBinding;
        replanStructureTasks(owner);
       }
       else rejection='La construcción cambió durante su preparación: '+result.status;
      }
     }else{
     const prepared=quoteStructureCommand(command,commandLoadedChunks);rejection=prepared.rejection??null;
     if(prepared.plan&&!rejection){
      const owner=nativeStructurePreparation;
      if(nativeStructureFailure)throw nativeStructureFailure;
      if(owner&&nativeBodies&&(!owner.ready||owner.identity!==structureIdentity(command)||owner.control!==nativeIntentControl||owner.resources!==nativeResourcePreparation||owner.control.status().closed||owner.resources?.status().phase!=='running'))rejection='La construcción tiene otra preparación pendiente';
      else{const impact=inspectStructureStops(prepared.plan);if(impact.status!=='ready'||impact.actors.length)rejection='La construcción necesita preparar la parada de las rutas afectadas';}
     }
     value=rejection||!prepared.plan?false:command.kind==='buildWallChain'?buildWallChain(game,command.id,command.material,command.points,nav,{...prepared.options,preparedPlan:prepared.plan}):commitStructurePlacement(game,command.id,prepared.plan,nav);
     }
    }else if(command.kind==='previewVillage'){
     if(typeof command.culture!=='string'||!Number.isFinite(command.x)||!Number.isFinite(command.z)||!command.payload||typeof command.payload!=='object'||!Array.isArray(command.payload.units))throw TypeError('Invalid village preview');
     const preview=()=>previewVillage(game,command.culture,command.x,command.z,command.payload,nav);
     try{
      if(planner.nativeWorldResourceBoundary()||nativeProduction){
       try{value=preview();}
       catch(error){
        if(!(error instanceof SpatialChunkUnavailable))throw error;
        value=previewVillageIsolated(module,serializeConfirmedState(game),session.core.captureResidentChunks().keys,
         command,{bounds:nav.activeBounds??null,nativeBootstrap:captureNativeTopology()});
       }
      }else value=withResidentChunks(preview,commandLoadedChunks);
     }catch(error){rejection=String(error?.message??error);value=false;}
    }else if(command.kind==='foundVillage'){
     if(typeof command.id!=='string'||!command.id||typeof command.culture!=='string'||!Number.isFinite(command.x)||!Number.isFinite(command.z)||!command.payload||typeof command.payload!=='object'||!Array.isArray(command.payload.units))throw TypeError('Invalid village command');
     if(game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id))value=false;
     else if(!saveAvailable()){rejection='Espera a que termine la física activa antes de fundar un poblado.';value=false;}
     else if(planner.nativeWorldResourceBoundary()||nativeProduction){
      if(presentation==='draw'&&!prepareNativeTerrainResources){rejection='La fundación necesita preparar el terreno y el poblado';value=false;return publishResult();}
      if(nativeStructurePreparation||nativeBoundaryPending){villageTerrainRetry=nativeStructurePreparation?'owner':'projection';return publishResult();}
      const initial=captureNativeTopology(),snapshot=serializeConfirmedState(game),keys=[...loaded.keys()],
        input={id:command.id,culture:command.culture,x:command.x,z:command.z,payload:command.payload};
      let plan;
      try{plan=prepareVillageIsolated(module,snapshot,keys,input,{bounds:nav.activeBounds??null,nativeBootstrap:initial,nativeFoundation:true});}
      catch(error){rejection=String(error?.message??error);value=false;return publishResult();}
      if(plan.addedChunks.length){villagePlacementRegions=plan.addedChunks;return publishResult();}
      const {entity,suppressed,sites,polygons,after}=plan.topology;
      const source=copyNativeVillageFoundation({version:1,commandId:command.id,entity,suppressed,polygonIds:polygons.map(row=>row.id)});
      const validate=()=>serializeConfirmedState(game)===snapshot&&loaded.size===keys.length&&keys.every(key=>loaded.has(key))&&
        JSON.stringify(session.core.snapshot())===JSON.stringify(initial.spatialState);
      return admitNativeTerrainMutation(()=>({type:'foundVillage',sites}),(added,needsPublication,result)=>{
       if(needsPublication){villageTerrainRetry='projection';return publishResult();}
       if(!added){value=false;rejection='La fundación no pudo preparar el poblado: '+(result.error??result.status);}
       return publishResult();
      },{village:{source,validate,proposedTerrain:after,project(receipt){
       const adopt=session.prepareNativeVillageFoundationAdoption(receipt,after),sync=nav.setState;
       let adopted=false;
       nav.setState=next=>{
        if(next!==game||adopted)throw Error('Native village lost its Game owner');
        adopt(next);adopted=true;return sync(next);
       };
       try{value=applyVillageIsolatedPlan(game,nav,plan,{residentChunks:[...loaded.keys()],acquiredTopology:true});}
       finally{nav.setState=sync;}
       return value===true&&adopted&&serializeConfirmedState(game)===plan.snapshot&&JSON.stringify(events)===JSON.stringify(plan.events);
      }}});
     }
     else{
      let plan;try{plan=prepareVillageIsolated(module,serializeConfirmedState(game),[...loaded.keys()],{id:command.id,culture:command.culture,x:command.x,z:command.z,payload:command.payload},{bounds:nav.activeBounds??null});}
      catch(error){rejection=String(error?.message??error);value=false;}
      if(plan){for(const key of plan.addedChunks){if(addResidentChunk(key))commandLoadedChunks.push(key);}value=applyVillageIsolatedPlan(game,nav,plan,{residentChunks:[...loaded.keys()]});if(value!==plan.value||serializeConfirmedState(game)!==plan.snapshot||JSON.stringify(events)!==JSON.stringify(plan.events))throw Error('Village preparation diverged from authority');}
     }
    }else if(command.kind==='addChunks'){
     const {keys}=command;
     if(!Array.isArray(keys)||keys.length<2||keys.length>MAX_COLD_RAID_CHUNK_BATCH||new Set(keys).size!==keys.length)
      throw TypeError('Invalid cold raid terrain batch');
     for(const key of keys)parseSimulationChunkKey(key);
     const resident=residency();
     if(!resident.coldWaveBatch||keys.length!==resident.missing.length||keys.some((key,index)=>key!==resident.missing[index])){
      value=false;
      const result=publishResult();result.deferredTerrainBatch=true;return result;
     }
     // All additions precede the next simulation step, at one timestamp. The
     // terrain publisher commits their manifest before native production wakes.
     for(const key of keys)addResidentChunk(key);
     coldWaveTerrainPublication={sequence:command.sequence,keys:keys.slice()};
     value=true;
    }else if(command.kind==='addChunk'){
     const [cx,cz]=parseSimulationChunkKey(command.key);
     if(loaded.has(command.key))value=false;
     else if(planner.nativeWorldResourceBoundary()||nativeProduction?.status().active)return admitNativeTerrainMutation(()=>({type:'addChunk',cx,cz}),(added,needsPublication)=>{
      value=added;
      const result=publishResult();
      if(needsPublication)result.deferredTerrainChunk=command.key;
      return result;
     },{addWithoutWorld:()=>addResidentChunk(command.key)});
     else value=addResidentChunk(command.key);
    }else if(command.kind==='removeWall'){
     if(typeof command.id!=='string'||!command.id||typeof command.targetId!=='string'||!command.targetId)throw TypeError('Invalid wall removal command');
     const duplicate=game.commandIds.includes(command.id)||Object.hasOwn(game.ledger.entries,command.id),target=game.structures.find(s=>s.id===command.targetId&&s.kind==='wall');
     if(!duplicate&&!permission(game,'wall'))rejection='Esta acción no está disponible ahora';
     else if(!duplicate&&!target)rejection='No existe esa defensa';
     if(!duplicate&&!rejection&&nativeBodies&&nativeWallRemovalOwner(target)){
      if(presentation==='none')return executeLocalStructure();
      const owner=nativeStructurePreparation;if(nativeStructureFailure)throw nativeStructureFailure;
      if(!owner?.ready||owner.identity!==structureIdentity(command)||!nativeCommandOwnerCurrent(owner)||owner.rejection||!owner.consume){value=false;rejection=owner?.rejection??(target.gate?'La retirada de la puerta necesita preparación nativa':'La retirada de la defensa necesita preparación nativa');}
      else{
       const sources=(owner.stoppedTasks??[]).map(stoppedGateTaskSource);
       const stoppedFarms=(owner.stoppedFarmActors??[]).map(actorId=>({actorId,binding:stoppedGateFarmBinding(actorId)}));
       const result=owner.consume();
       if(result.status==='committed-control-failed')throw Error(result.error);
       value=result.status==='committed';
       if(value){
        replanStructureTasks(owner);
        const removal=result.nativeBarrierAdditionBinding;
        if([6,7].includes(removal?.reference.version))owner.fixedGateBinding=removal;
        const farms=stoppedFarms.map(({actorId,binding})=>{
         const acquired=binding&&stoppedGateFarmBinding(actorId);
         return acquired&&JSON.stringify(acquired.removal)===JSON.stringify(removal)?{actorId,binding:acquired}:null;
        });
        committedGateStops=sources.every(Boolean)&&farms.every(Boolean)&&(sources.length||farms.length)?
          {sources,farms,removal,commandId:command.id}:null;
       }else rejection='La retirada cambió durante su preparación: '+result.status;
      }
     }else value=rejection?false:removeWall(game,command.id,command.targetId,nav);
    }else if(command.kind!=='snapshot')throw TypeError('Unknown simulation command');
    return settleAndPublish();
    async function executeLocalStructure(){
     const result=await prepareStructure(command);
     const owner=nativeStructurePreparation;
     try{
      if(result.status==='committed-control-failed')throw Error(result.error);
      value=result.status==='committed';
      if(!value)rejection=owner.rejection??('La defensa ha cambiado durante la orden ('+result.status+')');
      replanStructureTasks(owner);
     }finally{await releaseNativeStructureCommand(owner);}
     return settleAndPublish();
    }
    function settleAndPublish(){
     if(presentation==='none'&&nativeProduction&&command.kind!=='advance'){
      admitPendingNativeBirths();
      const settlement=nativeProduction.settleStep();
      if(settlement)return settlement.then(publishResult);
     }
     return publishResult();
    }
    function publishResult(){
     admitPendingNativeBirths();
     // Publish the acquired Task at a paused or restored snapshot boundary,
     // before a peer can acquire its successor resources from that publication.
     // Keep any already captured motion paired with its preceding state.
     const restoredTaskSnapshot=command.kind==='snapshot'&&deferSavedTaskRoutes;
     if((game.pauses.length||restoredTaskSnapshot)&&!worldMotionTrace&&!motionTrace&&game.workers.some(worker=>worker.nativeRouteAdmission==='pending-resources'&&
        planner.nativeTaskExecution(worker.id)?.executedThrough===game.elapsed))planner.reconcileWorkerRoutes(game,{navVersion:nav.version});
     if(publishesTaskLoss&&(game.elapsed!==taskLoss.at||
        JSON.stringify(taskLoss.route?recoveryGroup(taskLoss.route):pendingWorkerRecovery())!==JSON.stringify(taskLoss.group)))
       throw Error('Acquired worker route changed during recovery publication');
     const paused=game.pauses.length>0||!!game.result,suspensionChanged=wasSuspended!==paused;
     if(suspensionChanged||command.kind==='pause'||command.kind==='resume'){
      // Guidance, hiring and other game decisions can change suspension
      // between ticks. Anchor the new policy at the last executed boundary.
      const clock=planner.nativeCausalClock();
      if(clock?.committedThrough===game.elapsed&&clock.paused!==paused){
       const receipt=planner.commitNativeCausalClock({rate:clock.rate,paused});
       if(receipt.status==='invalid')throw Error('Native pause policy could not commit its causal boundary');
      }
     }
     planner.flushNativeIntentControl();
     const tutorialOnly=['tutorialStart','tutorialCommand','tutorialActionPause','tutorialGuideTarget'].includes(command.kind);
    const invalidated=previousTrackedActor&&!plantPlacementRegions&&!plantTerrainRetry&&!villagePlacementRegions&&!villageTerrainRetry&&command.kind!=='advance'&&!['snapshot','setNavigationView','raidCameraFocus','previewVillage'].includes(command.kind)&&(command.kind!=='trackPathMotion'||value===true)&&(!tutorialOnly||suspensionChanged);
    // Until event-level dependencies and continuous contacts are certified,
    // stop at the beginning of an affected batch rather than extrapolating
    // through an event, an untimed segment or an unobserved displacement.
    const peerGap=motionTrace?.peers&&(motionTrace.rosterChanged||motionTrace.peers.some(p=>!p.continuous||!p.timed)),topologyChanged=motionTrace&&motionTopologyBefore!==nav.version;
    const batchInvalidation=motionTrace&&(events.length>0||!motionTrace.continuous||!motionTrace.timed||peerGap||topologyChanged);
    const motionInvalidation=batchInvalidation?{actorId:motionTrace.actorId,...motionTrace.start,reason:events.length?'simulation-event':!motionTrace.continuous?'unobserved-motion':!motionTrace.timed?'untimed-motion':peerGap?'peer-motion-unknown':'topology-changed',eventTypes:events.map(e=>e.type),actorRelated:events.some(e=>[e.actorId,e.targetId,e.workerId,e.animalId].includes(motionTrace.actorId)),topologyChanged:!!topologyChanged}:invalidated?{actorId:previousTrackedActor.id,at:game.elapsed,x:previousTrackedActor.x,z:previousTrackedActor.z,reason:command.kind}:null;
    if(worldMotionTrace&&terrainGeneration!==reportedTerrainGeneration)worldMotionTrace.terrainChanged=true;
    stoppedTaskProjectionUnpublished=false;
    sequence=command.sequence;const emitted=events,emittedSettlements=settlements;events=[];settlements=[];const lifecycle=presentationJournal.drain();
    const resident=residency(),presentationWorkerHeadings=presentationHeadings?.capture(game);let pausedPoses;
    // Only authority can certify that skipping future paused ticks removes no work.
    // Remain conservative when a physics registry or a navigation service exists.
    const pausedQuiescent=pausedAuthorityQuiescent({enabled:compactPausedAcks,hasSnapshot:hasPublishedSnapshot,game,physics,trackMicroIncome,nav,resident,terrainGeneration,reportedTerrainGeneration,hasNativeProduction:nativeProduction!==null});
    const tutorialGuideRevision=tutorialGuideTracker.publication(game);
    // A GO can change Game before the first draw records a completed admission.
    const matchesPublishedGame=game.sequence===publishedGameSequence&&game.elapsed===publishedElapsed&&
      game.pauses.length===publishedPauses.length&&game.pauses.every((reason,i)=>reason===publishedPauses[i]);
    if(pausedUnchangedCandidate&&matchesPublishedGame&&!pendingNativeWorldResources.length&&game.pauses.length>0&&!emitted.length&&!emittedSettlements.length&&!lifecycle.length&&!presentationWorkerHeadings?.length&&terrainGeneration===reportedTerrainGeneration){
     // Preserve the physics driver's normal publication-side work even for an
     // empty registry; a nonempty result fails closed to the full snapshot.
     pausedPoses=physics?.poses({activeOnly:compactPhysicsPoses})??null;
     if(!pausedPoses?.length)return {sequence,value,...(committedInputReceipt(command,inputReceipt,game)),...(tutorial?{tutorialUpdate:tutorial.updateStatus(JSON.stringify(game))}:{}),...(tutorialGuideRevision===null?{}:{tutorialGuideRevision}),unchanged:true,pausedAdvance:true,...(pausedQuiescent?{pausedQuiescent:true}:{}),slotId:game.slotId,stateSequence:game.sequence,elapsed:game.elapsed,pauses:[...game.pauses],events:[],residency:resident,saveAvailable:saveAvailable(),terrainChanged:takeTerrainChanged(),...(command.steps!==undefined?{stepsExecuted}:{})};
    }
    if(compactViewAcks&&matchesPublishedGame&&!nativeBoundaryPending&&!pendingNativeWorldResources.length&&command.kind==='setNavigationView'&&command.visualTerrain!==true&&!emitted.length&&!emittedSettlements.length&&!lifecycle.length&&!presentationWorkerHeadings?.length)return {sequence,value,...(tutorial?{tutorialUpdate:tutorial.updateStatus(JSON.stringify(game))}:{}),...(pausedQuiescent?{pausedQuiescent:true}:{}),...(tutorialGuideRevision===null?{}:{tutorialGuideRevision}),unchanged:true,slotId:game.slotId,stateSequence:game.sequence,elapsed:game.elapsed,pauses:[...game.pauses],events:[],residency:resident,saveAvailable:saveAvailable(),terrainChanged:takeTerrainChanged()};
    let terrainCheckpoint;
    if(command.visualTerrain===true){
     const selected=session.core.currentChunk(),chunks=[];
     try{for(const key of loaded.keys()){const [x,z]=parseSimulationChunkKey(key);if(session.core.selectChunk(x,z)<0)throw Error('Resident native chunk disappeared: '+key);chunks.push({...withVisualGround(session.core.chunkPayload()),capturedAt:game.elapsed});}}
     finally{if(selected&&session.core.selectChunk(selected.cx,selected.cz)<0)throw Error('Could not restore selected native chunk');}
     const nativeWorldBoundary=planner.nativeWorldResourceBoundary();
     terrainCheckpoint={sequence,chunks,...(nativeWorldBoundary?{nativeWorldBoundary}:{}),...(presentationHeadings?{workerHeadings:presentationHeadings.snapshot()}:{}),...(command.visualRecoveryOnly===true?{recoveryOnly:true}:{})};
    }
    const physicsPoses=pausedPoses===undefined?(physics?.poses({activeOnly:command.visualTerrain===true?false:compactPhysicsPoses})??null):pausedPoses;
    const physical=command.kind==='snapshot'&&(command.physicsCheckpoint===true||command.physicsCheckpoint==='encoded')?physics?.checkpointFall()??null:undefined;
    const saveCommand=command.kind==='snapshot';
    const pauseCapture=checkpointPause&&!nativeStructurePreparation&&!nativeResidencyAdvance&&!nativeProduction?.status().active;
    const refugeReturn=refugeReturnCheckpoint();
    const flight=liveRaidFlightCheckpointOwners();
    function checkpointState(requested,native=command.nativeAuthorityCheckpoint===true,topology=null){
     const encounter=requested?(native?nativeFarmBirthContact?.checkpoint(game):null)??planner.encounterCheckpoint(native):null;
     const gateStrike=requested&&native?gateStrikeCheckpoint():null;
     const directCenterStrike=requested&&native?directCenterStrikeCheckpoint():null;
     const gateApproach=requested&&native?gateApproachCheckpoint():null;
     const gateRetreat=requested&&native?gateRetreatCheckpoint():null;
     const gateCollapse=requested&&native&&(!!flight?.gateCollapse||gateCollapseCheckpoint()||
       gateRetreat&&nativePalisadeTerminalGate(game,gateRetreat)?.status==='collapsing');
     const gateSuccessor=requested&&native?nativeGateCenterSuccessor(game,game.raid?.animals[0]):null;
     const ruinedGateApproach=gateSuccessor?.gate.status==='ruined'&&gateRuinRouteRecovery();
     const gateCut=!!(gateStrike||directCenterStrike||gateApproach||gateRetreat||gateCollapse||ruinedGateApproach);
     const captureNativeCheckpoint=requested&&native&&(encounter?.version>=6||
       !planner.encounterCheckpointBlocked(!!refugeReturn,!!flight,!!flight?.homeRecovery,gateCut));
     let civilCheckpoint=captureNativeCheckpoint?nativeCivilCheckpointState():game;
     let civilFarmReturn=null;
     const [farmWorker]=game.workers;
     if(captureNativeCheckpoint&&civilCheckpoint===game&&nativeWorkerLifecycle&&!game.raid&&game.workers.length===1&&
        farmWorker?.nativeRouteAdmission==='native-farm-arrival'&&civilShieldPhysicsAvailable()){
      const cut=planner.captureCivilFarmReturn(farmWorker);
      if(cut){
       const worker={...farmWorker,raidReturn:false};
       delete worker.nativeRefugeSequence;
       const disk={...game,workers:[worker]};
       if(confirmedStateSaveAvailable(disk)){
        civilFarmReturn=validateNativeCivilFarmReturnCheckpoint(disk,cut);
        civilCheckpoint=disk;
       }
      }
     }
     const snapshotState=captureNativeCheckpoint&&civilCheckpoint===game&&!encounter?.retreat?
       nativeAnimalCheckpointState(refugeReturn,flight,gateApproach,gateRetreat):civilCheckpoint??game;
     const shiftReturns=captureNativeCheckpoint&&!flight&&game.raid&&game.workers.every(shelteredOrReturning)?captureShiftReturns(game):null;
     if(shiftReturns&&snapshotState.raid!==game.raid)declareShiftReturns(snapshotState,shiftReturns);
     const raidFlight=captureNativeCheckpoint&&flight?captureRaidFlightCheckpoint(snapshotState,flight):null;
     const animal=snapshotState.raid?.animals[0];
     const animalSource=captureNativeCheckpoint&&nativeWorkerLifecycle&&!encounter&&!flight&&!refugeReturn&&
       animal?.status==='attacking'&&civilShieldPhysicsAvailable()?planner.nativeAnimalCropState(animal.id):null;
     let expiredShieldStrike=null;
     if(animalSource?.shieldExpired&&animalSource.body===nativeBodies.id(animal.id)&&
        game.workers.every(worker=>planner.nativeWorkerHomeInactive(worker.id))){
       const cut=copyExpiredShieldStrike({version:1,actorId:animalSource.actor,bodyId:animalSource.body,
         targetId:animalSource.target,attackId:(animalSource.strike??animalSource.restore).attackId,
         strikeStartedAt:animalSource.shieldStrikeStartedAt,expiredAt:animalSource.shieldExpiredAt,
         spell:{...animalSource.shieldContact,remaining:0},polygonId:animalSource.shieldPolygon});
       if(expiredShieldStrikeSubject(snapshotState,animal,cut))expiredShieldStrike=cut;
     }
     const crop=expiredShieldStrike?animal:
       nativeWorkerLifecycle||refugeReturn?shelteredCropCheckpointAnimal(snapshotState,!!refugeReturn):null;
     // A loaded rig can outlive a fall. Once the native route has
     // resumed, the rig is not evidence that motion is still interrupted.
     const canSaveMotion=captureNativeCheckpoint&&(nativeWorkerLifecycle||refugeReturn)&&!guardianImpacts.size&&
       !restoringPhysics&&!physicsInitializing&&!game.raid?.animals.some(a=>a.magicDown);
     const raidAnimal=canSaveMotion?
       shelteredCenterRetreat(snapshotState)??shelteredCenterApproach(snapshotState)??((gateApproach||gateRetreat)?snapshotState.raid.animals[0]:null)??(crop?.status!=='attacking'?crop:null):null;
     const restorableRaidRoute=raidAnimal&&(snapshotState!==game||raidAnimal===savedRaidRoute&&
       raidAnimal.path?.length&&planner.nativeAnimalCropState(raidAnimal.id)?.mode===1);
     const activeNightClosing=captureNativeCheckpoint&&hasNightClosingGate();
     let nightGateClosing=null;
     if(activeNightClosing&&!restoringShelteredMotors&&restorableRaidRoute&&['entering','walking'].includes(raidAnimal.status)&&
        raidAnimal.targetId===game.structures[0].id){
       const gates=nativeDesertRefugeLayout(game)?.gates;
       const motors=gates&&planner.nativeRefugeClosingGatePrograms({night:true});
       if(motors?.length&&gates.every(gate=>motors.some(row=>row.id===gate.id)||gate.gateOpen===0&&settledGateCheckpointPose(gate))){
         const spawn=game.events.findLast(event=>event.type==='RaidSpawned'&&event.raidFacts?.id===game.raid.id);
         nightGateClosing=validateNightGateClosing(snapshotState,{version:1,at:game.elapsed,animalId:raidAnimal.id,
           spawnId:spawn?.id,gates:gates.map(({id,gateOpen})=>({id,opening:gateOpen})),motors});
       }
     }
     const strike=canSaveMotion?
       gateStrike??shelteredCenterStrike(game)??(crop?.status==='attacking'?crop:null):null;
     const strikeSource=strike&&planner.nativeAnimalCropState(strike.id);
     const restorableStrike=strikeSource&&(strikeSource.purpose==='center'||gateStrike===strike&&['gate','wall'].includes(strikeSource.purpose)||crop===strike&&!strikeSource.purpose)&&
       (strikeSource.mode===3&&strike.attackId==='attack-'+strikeSource.strike.attackId||
       strike===savedStrike&&strikeSource.mode===5&&strike.attackId==='attack-'+strikeSource.restore.attackId);
     let cropWave=null;
     // Keep the canonical corridor / strike format if it already describes
     // the whole cut. A group or unresolved intent needs a roster as well.
     if(captureNativeCheckpoint&&game.raid&&(guardianImpacts.size?physical:
        game.raid.animals===activeCropWave&&!restorableRaidRoute&&!restorableStrike)){
       const pendingRetreats=new Set(),acquired=[],paceByActor=new Map(),centerCollapsed=waveWithoutActiveCenter(game);
       const current=game.raid.animals.every(animal=>{
         if(animal.magicDown)return nativeGuardianImpactCurrent(game,animal);
         if(animal.status==='gone')return nativeBodies.id(animal.id)===undefined&&!planner.nativeAnimalCropState(animal.id);
         const motion=planner.nativeAnimalCropState(animal.id);
         if(!centerCollapsed&&motion&&motion.purpose===undefined)
           paceByActor.set(animal.id,{centerId:motion.center,centerX:motion.centerX,centerZ:motion.centerZ,targetId:'plant-'+motion.target});
         if(!centerCollapsed&&!restoringWave&&(motion?.mode===2||motion?.mode===3)){
           const ticket=motion.mode===2?planner.nativeAnimalRouteBinding(animal.id)?.worldBoundary.ticket:motion.strike.ticket;
           if(!Number.isSafeInteger(ticket))throw Error('Missing native wave acquisition');
           acquired.push({id:animal.id,ticket});
         }
         // A second save made during cold bootstrap must preserve the disk
         // cut's distinction while the acquired programs regain permissions.
         if(centerCollapsed&&motion?.mode===1&&motion.purpose==='retreat'&&(!restoringWave||savedPendingRetreats.has(animal.id)))
           pendingRetreats.add(animal.id);
         return [1,2,3,5].includes(motion?.mode)||animal.status==='waiting'&&planner.nativeAnimalWaveWait(game,animal);
       });
       if(current&&(!game.raid.pendingWavePlan||session.core.wasm.spatial_body_count()===0))
         cropWave=nativeCropWaveCheckpoint(snapshotState,pendingRetreats,
           centerCollapsed||game.raid.pendingWavePlan?undefined:restoringWave?savedWaveOrder.slice():
            acquired.sort((a,b)=>a.ticket-b.ticket).map(row=>row.id),paceByActor);
       if(cropWave?.version>=4){
         const pending=new Set(cropWave.actors.filter(a=>a.mode!=='waiting'&&a.mode!=='grounded').map(a=>a.id));
         for(const id of cropWave.acquired)pending.delete(id);
         if(pending.size>1){
           const turn=restoringWave?coldCropWave.nextPending:nativeProduction.pendingAnimalTurn(pending);
           if(turn!==undefined)cropWave.nextPending=turn;
         }
       }
     }
     const workerLifecycle=captureNativeCheckpoint&&civilCheckpoint&&(!!raidFlight||(nativeWorkerLifecycle||refugeReturn)&&(!game.raid||restorableRaidRoute||restorableStrike||cropWave))&&snapshotState.workers.every(worker=>
       nativeMarkers.has(worker.nativeRouteAdmission)||!!shiftReturns&&returningFromShift(game,worker)||raidFlight?.homePending&&worker.nativeRouteAdmission==='pending-raid-flight-resources'||
       raidFlight?.farmStop&&worker.nativeRouteAdmission==='pending-farm-flight-stop'||
       planner.nativeWorkerHomeInactive(worker.id));
     if(captureNativeCheckpoint&&refugeReturn&&!workerLifecycle)throw Error('Native refuge return lost its restorable animal');
     // The native lease distinguishes a reserved crossing from an unrelated gate.
     const civilFarmGate=workerLifecycle&&!game.raid&&game.workers.length===1&&
       farmWorker?.nativeRouteAdmission==='native-farm-arrival'&&!farmWorker.raidReturn?planner.captureCivilFarmGateCut(farmWorker,settledGateCheckpointPose):null;
     const nativeAuthorityCheckpoint=captureNativeCheckpoint?{...(topology?.world??captureNativeTopology()),...(encounter?{encounter}:{}),...(workerLifecycle?{workerLifecycle:1}:{}),...(workerLifecycle&&shiftReturns?{shiftReturns}:{}),...(refugeReturn?{refugeReturn}:{}),...(raidFlight?{raidFlight}:{}),...(civilFarmGate?{civilFarmGate}:{}),...(workerLifecycle&&civilFarmReturn?{civilFarmReturn}:{}),...(workerLifecycle&&nightGateClosing?{nightGateClosing}:{}),...(workerLifecycle&&cropWave?{cropWave}:{}),...(workerLifecycle&&expiredShieldStrike?{expiredShieldStrike}:{}),chunkKeys:topology?.chunkKeys??session.core.captureResidentChunks().keys,navigationView:topology?topology.navigationView:nav.activeBounds&&nav.raidView?{bounds:[...nav.activeBounds],eye:{...nav.raidView.eye},target:{...nav.raidView.target}}:null}:null;
     return {encounter,captureNativeCheckpoint,gateCut,gateCollapse,civilCheckpoint,snapshotState,activeNightClosing,workerLifecycle,nativeAuthorityCheckpoint};
    }
    let checkpoint;
    try{checkpoint=checkpointState(saveCommand||pauseCapture);}
    catch(error){
     if(!pauseCapture)throw error;
     // This checkpoint is opportunistic. A pause must still publish its live state.
     checkpoint=checkpointState(false);
    }
    const {snapshotState,nativeAuthorityCheckpoint}=checkpoint;
    // A physics blob alone cannot restore the other members of a live raid.
    const saveFall=physical&&(!nativeWorkerLifecycle||!guardianImpacts.size||nativeAuthorityCheckpoint?.cropWave);
    function canSave(checkpoint){
     const {encounter,captureNativeCheckpoint,gateCut,gateCollapse,civilCheckpoint,activeNightClosing,workerLifecycle,nativeAuthorityCheckpoint,snapshotState}=checkpoint;
     // A pending approach can still carry the previous leaf's clearance.
     // Save the wave once the native route has actually been acquired.
     const wave=nativeAuthorityCheckpoint?.cropWave;
     const restorableGates=gateCollapse||wave&&nativeGateOwners.some(isFrozenGateCollapse)&&
       nativeGateOwners.every(gate=>gate.status==='intact'||isFrozenGateCollapse(gate)&&settledGateCheckpointPose(gate))&&
       wave.actors.every(a=>a.mode!=='approach'||wave.acquired?.includes(a.id));
     return !!civilCheckpoint&&saveAvailable(refugeReturn,flight,workerLifecycle,gateCut&&workerLifecycle,restorableGates&&workerLifecycle,
       nativeAuthorityCheckpoint?.civilFarmReturn?snapshotState:game,nativeAuthorityCheckpoint?.encounter?.version>=6,!!nativeAuthorityCheckpoint?.shiftReturns)&&
       (!encounter||!!nativeAuthorityCheckpoint)&&
       !(captureNativeCheckpoint&&(savedGateStrike||savedGateApproach||savedGateRetreat)&&game.raid?.animals.includes(savedGateStrike??savedGateApproach??savedGateRetreat)&&!workerLifecycle)&&
       !(captureNativeCheckpoint&&nativeBodies&&nativeWorkerLifecycle&&nativeDesertShelteredCenterRaid(game,game.raid?.animals[0])&&!workerLifecycle)&&
       !(confirmedNightGateClosing&&restoringShelteredMotors===confirmedNightGateClosing||
         activeNightClosing&&!nativeAuthorityCheckpoint?.nightGateClosing);
    }
    const projectedPaths=compactPresentationPaths&&!captureHistoricalEvents&&command.kind==='advance'&&!terrainCheckpoint&&!motionTrace&&!motionInvalidation&&(game.workers.some(actor=>Array.isArray(actor.path)&&actor.path.length>1)||(game.raid?.animals??[]).some(actor=>Array.isArray(actor.path)&&actor.path.length>1));
    const preparedState=prepareTransportSnapshots?prepareConfirmedStateTransport(snapshotState,{projectPaths:projectedPaths}):null;const result={sequence,value,...(committedInputReceipt(command,inputReceipt,game)),...(pausedQuiescent?{pausedQuiescent:true}:{}),...(tutorialGuideRevision===null?{}:{tutorialGuideRevision}),...(projectedPaths?{presentationPaths:'head-v1'}:{}),...(nativeAuthorityCheckpoint?{nativeAuthorityCheckpoint}:{}),...(presentationWorkerHeadings?.length?{presentationWorkerHeadings}:{}),...(terrainCheckpoint?{terrainCheckpoint}:{}),...(command.steps!==undefined?{stepsExecuted}:{}),...(clockCapture?{clockSegments:clockCapture}:{}),...(eventBoundaries&&emitted.length?{historicalEventBoundaries:eventBoundaries.finish(emitted)}:{}),...(motionTrace?{motionTrace}:{}),...(worldMotionTrace?{worldMotionTrace}:{}),...(motionInvalidation?{motionInvalidation}:{}),...(rejection?{rejection}:{}),...(commandLoadedChunks.length?{commandLoadedChunks}:{}),...(physical===undefined?{}:{physicsCheckpoint:!saveFall?null:command.physicsCheckpoint==='encoded'?encodePhysicsCheckpoint(physical):physical}),residency:resident,physicsPose:physicsPoses?.[0]??null,...(physicsPoses?.length>1?{physicsPoses}:{}),elapsed:game.elapsed,pauses:[...game.pauses],events:emitted,...(emittedSettlements.length?{settlements:emittedSettlements}:{}),...(emitted.length?{presentationJournalVersion:2}:{}),presentationJournal:lifecycle,...(!checkpointRaidWaitsOnly||saveCommand||checkpoint.captureNativeCheckpoint?{raidWaitBindings:captureRaidWaitBindings(game,nav)}:{}),saveAvailable:canSave(checkpoint),snapshot:preparedState?null:(projectedPaths?serializeConfirmedPresentationState(snapshotState):serializeConfirmedState(snapshotState)),terrainChanged:takeTerrainChanged()};if(preparedState){Object.defineProperty(result,'snapshot',{enumerable:true,configurable:true,get:()=>preparedState.snapshot});Object.defineProperty(result,authoritySnapshotFields,{value:preparedState.fields});}
    // The corridor in a disk checkpoint is needed for cold restoration. The
    // live actor still belongs to the current admission and keeps its pose.
    if(snapshotState!==game)result.liveSnapshot=serializeConfirmedState(game);
    if(motionDemand)result.motionDemand=motionDemand;
    if(plantPlacementRegions)result.plantPlacementRegions=plantPlacementRegions;
    if(plantTerrainRetry)result.plantTerrainRetry=plantTerrainRetry;
    if(villagePlacementRegions)result.villagePlacementRegions=villagePlacementRegions;
    if(villageTerrainRetry)result.villageTerrainRetry=villageTerrainRetry;
    if(publishesCropLoss){
      const {holdId,data:{worldBoundary}}=cropLoss;
      result.cropWaveRecoveryCut={version:1,holdId,worldBoundary,remainingSeconds:command.kind==='advance'?command.seconds:0,
        ...(cropLoss.data.pendingAdmission?{pendingAt:cropLoss.data.pendingAdmission.at}:{}),
        ...(deferGuardianCommand?{retryCommand:true}:{})};
      cropLoss.publishedSequence=sequence;
    }
    if(publishesTaskLoss){
      result.taskRecoveryCut={version:1,holdId:taskLoss.holdId,worldBoundary:taskLoss.worldBoundary};
      taskLoss.published=true;
    }
    if(tutorial)result.tutorialUpdate=tutorial.updateStatus(projectedPaths?JSON.stringify(game):result.liveSnapshot??result.snapshot);if(pendingNativeWorldResources.length){result.nativeWorldResources=pendingNativeWorldResources;pendingNativeWorldResources=[];}
    if(publishedNightHomeEndpoint&&planner.nativeWorkerHomeInactive(publishedNightHomeEndpoint.actorId))publishedNightHomeEndpoint=null;
    publishedElapsed=game.elapsed;publishedGameSequence=game.sequence;publishedPauses=[...game.pauses];
    // The publication containing the last restored assignment is also
    // the first eligible source for the ordinary pending requests.
    if(restoringWave&&coldCropWave.version>=4&&savedWaveOrder.every(waveProgramAcquired))finishWaveRestore();
    hasPublishedSnapshot=true;if(coldWaveTerrainPublication===null&&presentation==='draw')nativeProduction?.wake();
    if(checkpointPause)pausedRecoveryEnabled=true;
    const restorableAdvance=command.kind==='advance'&&!terrainCheckpoint&&!projectedPaths&&!nativeBoundaryPending&&
      !resident.missing.length&&civilShieldPhysicsAvailable()&&!nativeStructurePreparation&&!nativeResidencyAdvance&&
      (!nativeProduction||nativeProduction.status().phase==='idle');
    if(runningAuthorityRecovery&&restorableAdvance&&!game.pauses.length&&!game.result&&stepsExecuted===(command.steps??1))try{
     const wasm=session.core.wasm,navigationView=nav.activeBounds&&nav.raidView?
       {bounds:[...nav.activeBounds],eye:{...nav.raidView.eye},target:{...nav.raidView.target}}:null;
     // Native leaf motion can update the collision proxies inside an advance
     // without a wall-mirror edit. Include the projected mechanism samples.
     const gateOpenings=nativeGateOwners.map(gate=>[gate.id,gate.gateOpen,gate.gateOpenDirection,gate.gateOpenDegrees]);
     const revision=JSON.stringify([nav.version,session.topologySource.revision(),session.core.chunkRevision(),
       terrainGeneration,wasm.spatial_next_barrier_id(),wasm.spatial_next_polygon_id(),navigationView,gateOpenings]);
     if(runningRecoveryTopology?.revision!==revision)
      runningRecoveryTopology={revision,world:captureNativeTopology(),chunkKeys:session.core.captureResidentChunks().keys,navigationView};
     const current=checkpointState(true,true,runningRecoveryTopology);
     if(current.nativeAuthorityCheckpoint&&canSave(current)){
      const checkpoint={nativeAuthorityCheckpoint:current.nativeAuthorityCheckpoint,raidWaitBindings:captureRaidWaitBindings(game,nav)};
      if(current.snapshotState!==game)checkpoint.snapshot=serializeConfirmedState(current.snapshotState);
      result.authorityRecovery={base:sequence,running:true,checkpoint};
     }
    }catch{runningRecoveryTopology=null;}
    if(pausedRecoveryEnabled&&restorableAdvance&&game.pauses.includes('menu')&&
       !emitted.length&&!emittedSettlements.length&&!lifecycle.length)try{
     // Paused advances still service authority maintenance. Compare the full
     // published Game state and native owners before reusing a cold capture.
     const state=preparedState?.fields??result.snapshot;
     const wasm=session.core.wasm,clock=planner.nativeCausalClock();
     const revision=JSON.stringify([planner.nativeWorldResourceBoundary(),clock,
       wasm.nav_intent_session(),wasm.nav_intent_transition_sequence(),wasm.nav_intent_effective_time(),
       nav.version,session.topologySource.revision(),session.core.chunkRevision(),terrainGeneration,
       wasm.spatial_next_barrier_id(),wasm.spatial_next_polygon_id()]);
     if(previousPausedRecovery?.revision===revision&&sameConfirmedRecoveryState(previousPausedRecovery.state,state)){
      pausedRecovery=previousPausedRecovery;
      if(pausedRecovery.base!==null)result.authorityRecovery={base:pausedRecovery.base};
     }else{
      pausedRecovery={state,revision,base:null};
      const current=checkpointState(true,true);
      if(current.nativeAuthorityCheckpoint&&canSave(current)){
       const checkpoint={snapshot:current.snapshotState===game?result.snapshot:serializeConfirmedState(current.snapshotState),
         nativeAuthorityCheckpoint:current.nativeAuthorityCheckpoint,raidWaitBindings:captureRaidWaitBindings(game,nav)};
       pausedRecovery.base=sequence;
       result.authorityRecovery={base:sequence,checkpoint};
      }
     }
    }catch{pausedRecovery=null;}
    const retirement=nativeStructurePreparation?.fifoRetirement;
    if(retirement?.sequence===command.sequence)retirement.confirm();
    return result;
    }
   },
   publishResidentTerrainForQa(publish){if(closed||typeof publish!=='function')throw TypeError('Invalid terrain bootstrap');const selected=session.core.currentChunk();try{for(const key of loaded.keys()){const [x,z]=parseSimulationChunkKey(key);if(session.core.selectChunk(x,z)<0)throw Error('Resident native chunk disappeared: '+key);publish(withVisualGround(session.core.chunkPayload()),game.elapsed);}}finally{if(selected&&session.core.selectChunk(selected.cx,selected.cz)<0)throw Error('Could not restore selected native chunk');}},
    dispose(){if(closed)return;closed=true;strikeEndpointAdvance?.waitingForLossClaim?.(Error('Simulation authority closed'));nightHomeAdvance?.waitingForLossClaim?.(Error('Simulation authority closed'));openingHomeAdvance?.waitingForLossClaim?.(Error('Simulation authority closed'));nativeResidencyAdvance?.controller.abort();nativeResidencyAdvance?.waitingForLossClaim?.(Error('Simulation authority closed'));(encounterDraftAdvance??centerRuinAdvance)?.waitingForLossClaim?.(Error('Simulation authority closed'));cropWaveSubmissionLoss?.waitingForLossClaim?.(Error('Simulation authority closed'));gateMotionAdvance?.controller.abort();gateMotionAdvance?.waitingForLossClaim?.(Error('Simulation authority closed'));shieldAdvance?.controller.abort();carryRaidAdvance?.controller.abort();carryRaidAdvance?.waitingForLossClaim?.(Error('Simulation authority closed'));centerRuinAdvance?.controller.abort();centerRuinSubmission?.controller.abort();nativeStructurePreparation?.controller.abort();waveAdvance?.waitingForLossClaim?.(Error('Simulation authority closed'));nativeProduction?.dispose();nativeResourcePreparation?.dispose();nativeIntentControl?.dispose();presentationJournal.dispose();stopMotion?.();stopEvents?.();stopSettlements?.();stopTasks?.();stopWorld?.();try{physics?.dispose();}finally{try{nativeBodies?.dispose();}finally{session.dispose();}}},
  };
  // A paused viewer may subscribe before the first advance. Restore the bodies at load.
  if(presentation==='none'&&savedEncounter)prepareColdNativeEncounter();
  return authority;
 }catch(error){nativeProduction?.dispose();nativeResourcePreparation?.dispose();nativeIntentControl?.dispose();stopEvents?.();stopSettlements?.();stopTasks?.();stopWorld?.();try{nativeBodies?.dispose();}finally{session?.dispose();}throw error;}
}
