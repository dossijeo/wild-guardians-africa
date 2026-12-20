import {permission} from '../simulation/rules.js';
import {HIRING_RESERVE} from '../simulation/budget.js';

export function buildPermissions(state,coins){
 const wall=permission(state,'wall');
 return {center:permission(state,'center'),wall,
  material:spec=>wall&&!!spec&&coins>=spec.cost+HIRING_RESERVE};
}
