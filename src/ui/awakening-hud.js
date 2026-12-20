import {ASSETS} from './native-hud.js';
import {permission} from '../simulation/rules.js';
import {assetUrl} from '../rendering/asset-url.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function awakeningHudState(state,{selecting=false,blocked=false}={}){
  const progress=clamp(state.awakenings?.progress??0,0,100),ready=progress>=100;
  const available=ready&&state.awakenings?.enabled!==false&&permission(state,'awakening')&&!blocked;
  return {progress,ready,available,selecting,disabled:!selecting&&!available,
    label:selecting?'Cancelar selección de Despertar':ready?'Despertar disponible: bendecir una planta o muralla':`Energía de Despertar: ${Math.floor(progress)} de 100`};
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
export class AwakeningHud {
  constructor(stage,onActivate){
    this.stage=stage;this.element=stage.ownerDocument.createElement('div');this.element.id='awakeningHud';this.element.setAttribute('role','group');this.element.setAttribute('aria-label','Despertares');
    this.element.innerHTML=`<span class="awakening-safe-probe" aria-hidden="true"></span><span class="awakening-accessible-meter" role="progressbar" aria-label="Energía de Despertar" aria-valuemin="0" aria-valuemax="100"></span>
      <button type="button" id="awakeningButton" disabled><svg class="awakening-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/><circle class="awakening-ring-value" cx="50" cy="50" r="45"/></svg>
      <img class="awakening-icon" alt="" aria-hidden="true"><span class="awakening-caption">Despertar</span><span class="awakening-short-caption" aria-hidden="true">Despertar</span><span class="awakening-bar" aria-hidden="true"><i></i></span><span class="awakening-value" aria-hidden="true">0 / 100</span></button>`;
    this.button=this.element.querySelector('button');this.button.onclick=onActivate;
    this.element.querySelector('img').src=assetUrl(ASSETS.magic_icon.src);stage.querySelector('#hud').append(this.element);
  }
  render(state,options={}){
    const view=awakeningHudState(state,options);
    const last=state.awakenings?.history?.at(-1);
    const title=last?`${view.label} · Última jornada: agricultura ${last.agriculture.toFixed(1)}, economía ${last.economy.toFixed(1)}, defensa ${last.defense.toFixed(1)}, acontecimientos ${last.events.toFixed(1)}`:view.label;
    const previous=this.presentation;
    if(previous?.disabled!==view.disabled)this.button.disabled=view.disabled;
    if(previous?.label!==view.label)this.button.setAttribute('aria-label',view.label);
    if(previous?.title!==title)this.button.title=title;
    if(previous?.available!==view.available)this.element.classList.toggle('is-ready',view.available);
    if(previous?.selecting!==view.selecting){
      this.button.setAttribute('aria-pressed',String(view.selecting));
      this.element.classList.toggle('is-selecting',view.selecting);
      this.stage.classList.toggle('awakening-selecting',view.selecting);
    }
    if(previous?.progress!==view.progress){
      this.element.style.setProperty('--awakening-progress',view.progress/100);
      this.element.style.setProperty('--awakening-arc',String(282.7433*(1-view.progress/100)));
      const integer=Math.floor(view.progress);
      if(!previous||Math.floor(previous.progress)!==integer){
        this.element.querySelector('[role="progressbar"]').setAttribute('aria-valuenow',String(integer));
        this.element.querySelector('.awakening-value').textContent=`${integer} / 100`;
      }
    }
    this.presentation={...view,title};
  }
  layout(dims){
    const days=this.stage.querySelector('#days'),menu=this.stage.querySelector('#menuButton');
    const safeBottom=parseFloat(getComputedStyle(this.element.querySelector('.awakening-safe-probe')).paddingBottom)||0;
    const placement=awakeningHudPlacement(dims,{statsRight:dims.statsRight??days.offsetLeft+days.offsetWidth,menuLeft:dims.menuLeft??menu.offsetLeft,safeBottom});
    this.placement=placement;
    this.element.classList.toggle('is-medallion',placement.portrait);
    this.element.classList.toggle('is-compact-medallion',placement.portrait&&placement.width<65);
    this.element.classList.toggle('is-header',!placement.portrait&&!placement.noticeOffset);
    Object.assign(this.element.style,{left:placement.left===undefined?'auto':placement.left+'px',right:placement.right===undefined?'auto':`calc(${placement.right}px + env(safe-area-inset-right, 0px))`,top:placement.top+'px',width:placement.width+'px',height:placement.height+'px'});
    this.element.style.setProperty('--awakening-size',placement.width+'px');
    const notices=this.stage.querySelector('#notices');
    notices.style.top=placement.noticeOffset?(dims.header+placement.noticeOffset+12)+'px':'';
    notices.style.maxHeight=placement.noticeOffset?`max(62px, calc(100dvh - ${dims.header+dims.reserve+placement.noticeOffset+24}px))`:'';
    if(placement.noticeOffset){
      this.stage.querySelector('#placementBanner').style.top=(dims.header+placement.noticeOffset+8)+'px';
    }
    return dims;
  }
  dispose(){this.button.onclick=null;this.element.remove();}
}
