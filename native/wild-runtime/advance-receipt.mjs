// Use the original command sequence. Further tutorial commands have their own sequence.
function validate(request) {
  if (!Number.isSafeInteger(request?.sequence) || request.sequence < 1 ||
      !Number.isFinite(request.seconds) || request.seconds <= 0 || request.seconds > 1)
    throw new TypeError('Invalid advance request');
}
export function advanceReceipt(request, reply) {
  validate(request);
  if (reply?.sequence !== request.sequence) throw new Error('Advance identity mismatch');
  const value = reply.inputSecondsConsumed;
  if (value === undefined) return null;
  if (!Number.isFinite(value) || value < 0 || value > request.seconds)
    throw new Error('Invalid authority consumption');
  const reason = reply.inputStopReason;
  if (reason !== undefined && (reason !== 'loop-residue' || value <= 0 ||
      value >= request.seconds || request.seconds - value > 1e-9))
    throw new Error('Invalid advance stop reason');
  const receipt = {sequence: request.sequence, inputSecondsConsumed: value};
  if (reason !== undefined) receipt.inputStopReason = reason;
  return receipt;
}
export function notDispatchedReceipt(request) {
  validate(request);
  return {sequence: request.sequence, inputSecondsConsumed: 0};
}

// Only confirm exact whole ticks. A legacy authority may stop at a
// fractional contact; rounding it here would silently drop a real pause.
export function integerReceipt(input, consumed) {
  if (input.micros === undefined) return {};
  const ticks = Math.round(consumed * 1e6);
  return ticks / 1e6 === consumed ? {inputMicrosConsumed: ticks} : {};
}
