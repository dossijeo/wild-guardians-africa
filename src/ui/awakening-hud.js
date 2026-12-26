
import {permission} from '../simulation/rules.js';


const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function awakeningHudState(state,{selecting=false,blocked=false}={}){
  const progress=clamp(state.awakenings?.progress??0,0,100),ready=progress>=100;
  const available=ready&&state.awakenings?.enabled!==false&&permission(state,'awakening')&&!blocked;
  const label=selecting?'Cancelar selección de Despertar':ready?'Despertar disponible: bendecir una planta o muralla':`Energía de Despertar: ${Math.floor(progress)} de 100`;
  const last=state.awakenings?.history?.at(-1);
  const title=last?`${label} · Última jornada: agricultura ${last.agriculture.toFixed(1)}, economía ${last.economy.toFixed(1)}, defensa ${last.defense.toFixed(1)}, acontecimientos ${last.events.toFixed(1)}`:label;
  return {progress,ready,available,selecting,disabled:!selecting&&!available,label,title};
}
export function awakeningHudPlacement(dims,{statsRight=0,menuLeft=dims.w,safeBottom=0}={}){
  const {w,h,header,headerCenterY,portrait,aw,actionBottom,actionGap}=dims;
  if(portrait){
    const top=actionBottom+actionGap;
    const preferred=Math.min(aw,clamp(w*.215,58,86));
    const diameter=Math.min(preferred,Math.max(44,(h-top-Math.max(8,safeBottom+4))/1.25));
    return {portrait:true,right:12+(aw-diameter)/2,top,width:diameter,height:diameter*1.25,noticeOffset:0};
  }
  const left=statsRight+10,available=menuLeft-8-left,height=54;
  if(available>=128)return {portrait:false,left,top:headerCenterY-height/2,width:Math.min(180,available),height,noticeOffset:0};
  return {portrait:false,left:12,top:header+8,width:Math.min(180,w-aw-36),height:48,noticeOffset:58};
}
