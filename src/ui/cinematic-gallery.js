import './cinematic-gallery.css';
import {CampaignCinematics,loadCinematicManifest} from './campaign-cinematics.js';

const translations={
  es:{title:'Cinemáticas',back:'← Biblioteca',return:'Volver a la galería',loading:'Consultando tus partidas…',
    error:'No se pudo cargar la galería.',playError:'No se pudo reproducir la cinemática.',
    locked:'Bloqueada',play:'Reproducir',night:n=>`Supera la noche ${n}`,victory:'Gana la campaña'},
  en:{title:'Cinematics',back:'← Library',return:'Back to gallery',loading:'Checking your saves…',
    error:'Could not load the gallery.',playError:'Could not play the cinematic.',
    locked:'Locked',play:'Play',night:n=>`Complete night ${n}`,victory:'Win the campaign'}
};

export function openCinematicGallery({host,listSaves,pencilBackend,onClosed,voiceVolume}){
  const spanish=window.WildGuardiansLanguage?.getLanguage?.()==='es';
  const text=translations[spanish?'es':'en'];
  const owner=new AbortController(),{signal}=owner;
  const dialog=document.createElement('dialog');dialog.className='cinematic-gallery';dialog.dataset.noI18n='';
  dialog.setAttribute('aria-labelledby','cinematic-gallery-title');
  const content=document.createElement('main');content.className='cinematic-gallery-content';
  const heading=document.createElement('h1');heading.id='cinematic-gallery-title';heading.textContent=text.title;
  const back=document.createElement('button');back.type='button';back.className='secondary';back.textContent=text.back;
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent=text.loading;
  const chapters=document.createElement('ol');chapters.className='cinematic-gallery-chapters';
  const header=document.createElement('header');header.append(heading,back);
  content.append(header,status,chapters);dialog.append(content);
  let trigger=null,resumeVoice=false;
  const player=new CampaignCinematics({host:dialog,pencilBackend,exitLabel:text.return,voiceVolume,
    onError(){status.textContent=text.playError;},
    onClosed(){content.inert=false;trigger?.focus({preventScroll:true});}});
  function close(){
    if(signal.aborted)return;
    owner.abort();player.dispose();dialog.close();dialog.remove();onClosed();
  }
  back.onclick=close;
  dialog.addEventListener('cancel',event=>{
    event.preventDefault();
    if(player.active)void player.finish();
    else close();
  },{signal});
  document.addEventListener('visibilitychange',()=>{
    if(!player.active){resumeVoice=false;return;}
    if(document.hidden){resumeVoice=!player.voice.paused;player.voice.pause();}
    else if(resumeVoice){resumeVoice=false;player.voice.play().catch(()=>{});}
  },{signal});
  host.append(dialog);
  dialog.showModal();
  back.focus({preventScroll:true});
  void Promise.all([listSaves(),loadCinematicManifest(signal)]).then(([slots,manifest])=>{
    if(signal.aborted)return;
    const unlocked=Math.max(0,...slots.map(slot=>slot.unlockedCinematicAct??0));
    for(const act of manifest.acts){
      const available=act.number<=unlocked;
      const item=document.createElement('li');
      const title=document.createElement('h2');title.textContent=`${act.roman} · ${spanish?act.title:act.titleEN}`;
      const control=document.createElement('button');
      control.type='button';control.className='secondary';control.dataset.cinematicAct=act.number;
      control.textContent=available?text.play:text.locked;
      control.setAttribute('aria-label',`${control.textContent} · ${title.textContent}`);
      control.disabled=!available;
      const requirement=document.createElement('p');requirement.textContent=act.number===10?text.victory:text.night(act.afterNight);
      control.onclick=()=>{
        if(!available||signal.aborted||player.active)return;
        trigger=control;status.textContent='';content.inert=true;
        void player.play(act.number,{manifest});
      };
      item.append(title,requirement,control);chapters.append(item);
    }
    status.textContent='';
  }).catch(()=>{if(!signal.aborted)status.textContent=text.error;});
  return {close};
}
