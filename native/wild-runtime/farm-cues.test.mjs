import {test} from 'node:test';
import assert from 'node:assert/strict';
import {farmCue, mergeConfirmedEvents} from './farm-cues.mjs';

test('confirmed crop events preserve order across replies and deduplicate by identity', () => {
  const a = [{id:'a', type:'CropPlaced'}, {id:'b', type:'CropPicked'}, {id:'c', type:'CrateDelivered'}];
  const b = [{id:'b', type:'CropPicked'}, {id:'d', type:'CrateDropped'}, {id:'e', type:'HarvestRequested'},
             {id:'f', type:'HarvestRequested', automatic:true}];
  assert.deepEqual(mergeConfirmedEvents(a,b).map(farmCue).filter(Boolean),
    ['ui_buy','farm_crop_to_crate','eco_crop_sold','farm_crate_move','ui_click']);
});
test('no events and automatic harvest are silent', () => {
  assert.deepEqual(mergeConfirmedEvents([], undefined), []);
  assert.equal(farmCue({type:'HarvestRequested', automatic:true}), undefined);
  assert.equal(farmCue({type:'Other'}), undefined);
});
