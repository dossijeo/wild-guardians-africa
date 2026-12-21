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
  return {sequence: request.sequence, inputSecondsConsumed: value};
}
export function notDispatchedReceipt(request) {
  validate(request);
  return {sequence: request.sequence, inputSecondsConsumed: 0};
}
