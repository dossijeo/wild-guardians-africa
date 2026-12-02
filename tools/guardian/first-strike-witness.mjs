function sameBoundary(a,b){
 return !!a&&!!b&&a.version===b.version&&a.authorityEpoch===b.authorityEpoch&&
  a.nativeSession===b.nativeSession&&a.ticket===b.ticket&&a.effectiveTime===b.effectiveTime;
}

// Draw retains the prepared reference after retiming. Its execution epoch,
// not the reference's original time, identifies the acquired clock.
export function matchesFirstStrikeAdmission(draw,admission){
 const ref=draw?.ref;
 return ref?.kind===27&&admission?.stage==='admission-result'&&admission.status==='committed'&&
  admission.actorId===`animal-${ref.actorId}`&&admission.requestSequence===ref.requestSequence&&
  sameBoundary(ref.worldBoundary,admission.preparedBoundary)&&
  admission.boundary?.authorityEpoch===ref.worldBoundary.authorityEpoch&&
  admission.boundary.nativeSession===ref.worldBoundary.nativeSession&&
  Number.isFinite(draw.executionEpoch)&&admission.boundary.effectiveTime===draw.executionEpoch;
}
