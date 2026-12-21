// Cue order comes from committed authority events, never from button presses.
const cues = new Map([
  ['CropPlaced', 'ui_buy'],
  ['CropPicked', 'farm_crop_to_crate'],
  ['CrateDelivered', 'eco_crop_sold'],
  ['CrateDropped', 'farm_crate_move'],
  ['HarvestRequested', 'ui_click']
]);
export function farmCue(event) {
  if (event?.type === 'HarvestRequested' && event.automatic) return;
  return cues.get(event?.type);
}

// Planting the first crop can produce two replies in the same host request.
export function mergeConfirmedEvents(...groups) {
  const seen = new Set(), events = [];
  for (const group of groups) for (const event of group ?? []) {
    if (!event || typeof event !== 'object') continue;
    if (event.id != null) {
      if (seen.has(event.id)) continue;
      seen.add(event.id);
    }
    events.push(event);
  }
  return events;
}
