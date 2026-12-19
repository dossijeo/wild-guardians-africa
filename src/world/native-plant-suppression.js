import {createPlant} from '../simulation/crops.js';

const propId=/^spatial:([0-5]):(-?\d+):(-?\d+)$/;

function initialCrop(value){
 if(typeof value?.id!=='string'||!/^plant-[1-9]\d*$/.test(value.id)||
    typeof value.species!=='string'||![value.x,value.z].every(Number.isFinite)||
    typeof value.centerId!=='string'||!value.centerId)throw TypeError('Invalid native plant crop');
 const crop=createPlant(value.id,value.species,value.x,value.z,value.centerId);
 if(value.multiplyHarvest===true)crop.multiplyHarvest=true;
 if(JSON.stringify(value)!==JSON.stringify(crop))throw TypeError('Invalid native plant crop projection');
 for(const water of crop.water)Object.freeze(water);
 Object.freeze(crop.water);
 return Object.freeze(crop);
}

export function copyNativePlantSuppression(value){
 if(value?.version!==1||typeof value.commandId!=='string'||!value.commandId||
    !Array.isArray(value.props)||!value.props.length||new Set(value.props).size!==value.props.length)
  throw TypeError('Invalid native plant suppression');
 for(const id of value.props){
  const match=typeof id==='string'&&propId.exec(id);
  if(!match||match.slice(2).some(part=>{
    const coordinate=Number(part);
    return String(coordinate)!==part||!Number.isInteger(coordinate)||coordinate<-0x80000000||coordinate>0x7fffffff;
  }))throw TypeError('Invalid native plant prop identity');
 }
 return Object.freeze({version:1,commandId:value.commandId,props:Object.freeze([...value.props]),crop:initialCrop(value.crop)});
}

export function sameNativePlantSuppression(a,b){
 return !!a&&!!b&&a.commandId===b.commandId&&a.props.length===b.props.length&&
   a.props.every((id,i)=>id===b.props[i])&&JSON.stringify(a.crop)===JSON.stringify(b.crop);
}
