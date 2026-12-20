// Inserted inside the original menu closure by prepare_menu.py.
const nativeRenderPanel=renderPanel;
const sendProduction=(action,detail={})=>parent.postMessage({type:'wild-guardians:menu',action,...detail},location.origin);
window.addEventListener('wildguardians:action',event=>{
 if(event.detail?.action!=='exit')return;
 // Native detection belongs to the host. Preserve the web farewell while
 // avoiding window.close in both environments.
 event.preventDefault();sendProduction('exit');
 if(!parent.__TAURI_INTERNALS__){state='end';$('#end').classList.add('visible');$('#panelstage').inert=true;$('#end-back').focus();}
});
let productionLabViewer=null;
let cinematicGalleryTrigger=null;
const nativeStartMenuMusic=startMenuMusic;
startMenuMusic=async function(...args){
 if(cinematicGalleryTrigger)return false;
 const started=await nativeStartMenuMusic(...args);
 // A play promise started before entering the gallery may settle afterwards.
 if(cinematicGalleryTrigger){menuMusic.pause();return false;}
 return started;
};
function confirmSaveDeletion(button){
 if($('#save-delete-confirm'))return;
 const slotId=button.dataset.productionDelete,card=button.closest('.savecard');
 const english=window.WildGuardiansLanguage?.getLanguage?.()==='en';
 const dialog=document.createElement('dialog');
 dialog.id='save-delete-confirm';
 dialog.setAttribute('aria-labelledby','save-delete-title');
 dialog.setAttribute('aria-describedby','save-delete-detail save-delete-warning');
 dialog.style.cssText='max-width:min(32rem,85vw);padding:1.5rem;background:#28342b;color:#fff4d8;border:2px solid #d6b97a;border-radius:12px;box-shadow:0 12px 45px #0009';
 dialog.innerHTML=`<form method="dialog">
  <h2 id="save-delete-title">${english?'Delete saved game?':'¿Eliminar partida?'}</h2>
  <p id="save-delete-detail"></p>
  <p id="save-delete-warning">${english?'This cannot be undone.':'Esta acción no se puede deshacer.'}</p>
  <button class="secondary" value="cancel" autofocus>${english?'Cancel':'Cancelar'}</button>
  <button class="secondary" value="delete" disabled>${english?'Delete saved game':'Eliminar partida'}</button>
 </form>`;
 dialog.querySelector('#save-delete-detail').textContent=
  [card.querySelector('strong').textContent,card.querySelector('span').textContent].join(' · ');
 // Keep the panel's Escape and Tab handlers out of the modal.
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 $('#panel').append(dialog);
 dialog.showModal();
 // A second tap at the original position must not confirm deletion.
 const arm=setTimeout(()=>{dialog.querySelector('[value="delete"]').disabled=false;},400);
 dialog.addEventListener('close',()=>{
  clearTimeout(arm);
  dialog.remove();
  if(!button.isConnected||button.dataset.productionDelete!==slotId)return;
  button.focus({preventScroll:true});
  if(dialog.returnValue==='delete')sendProduction('delete-slot',{slotId:button.dataset.productionDelete});
 },{once:true});
}
function openProductionCinematics(trigger){
 if(cinematicGalleryTrigger)return;
 cinematicGalleryTrigger=trigger;
 menuMusic.pause();
 sendProduction('open-cinematics');
}
function closeProductionCinematics(){
 if(!cinematicGalleryTrigger)return;
 const trigger=cinematicGalleryTrigger;
 cinematicGalleryTrigger=null;
 trigger.focus({preventScroll:true});
 if(audioOn&&!document.hidden)startMenuMusic(true);
}
function closeProductionLab(){
 if(!productionLabViewer)return false;
 const {root,frame,inert,trigger,childDocument,childKeydown}=productionLabViewer;
 childDocument?.removeEventListener('keydown',childKeydown);frame.onload=null;
 frame.src='about:blank';root.remove();productionLabViewer=null;
 for(const [element,value] of inert)if(element.isConnected)element.inert=value;
 lastFrame=performance.now();trigger?.focus({preventScroll:true});
}
function openProductionLab(key,title,trigger){
 if(!['crops','walls','destruction'].includes(key))return;
 closeProductionLab();
 const root=document.createElement('main');root.className='production-lab-viewer';
 const header=document.createElement('header');header.className='production-lab-header';
 const backButton=document.createElement('button');backButton.type='button';backButton.className='secondary';backButton.textContent='← Biblioteca';backButton.onclick=closeProductionLab;
 const heading=document.createElement('h1');heading.textContent=title;
 const homeButton=document.createElement('button');homeButton.type='button';homeButton.className='secondary';homeButton.textContent='Volver al santuario';homeButton.onclick=()=>{closeProductionLab();back();};
 const frame=document.createElement('iframe');frame.className='production-lab-frame';frame.title='Laboratorio '+title;frame.src='../library.html?lab='+key;
 header.append(backButton,heading,homeButton);root.append(header,frame);
 const inert=Array.from(document.body.children,element=>[element,element.inert]);
 for(const [element] of inert)element.inert=true;
 productionLabViewer={root,frame,inert,trigger,key};
 frame.onload=()=>{
  if(productionLabViewer?.frame!==frame)return;
  const viewer=productionLabViewer;
  viewer.childDocument?.removeEventListener('keydown',viewer.childKeydown);
  viewer.childDocument=frame.contentDocument;
  viewer.childKeydown=event=>{
   if(event.key!=='Escape')return;
   // Wait for all lab handlers, even those installed later on this document.
   queueMicrotask(()=>{
    if(productionLabViewer?.frame!==frame||event.defaultPrevented)return;
    event.preventDefault();closeProductionLab();
   });
  };
  // Consumed Escape stays local; deferred callbacks retain the frame guard.
  viewer.childDocument?.addEventListener('keydown',viewer.childKeydown);
 };
 document.body.append(root);backButton.focus({preventScroll:true});
}
document.addEventListener('keydown',event=>{
 if(!productionLabViewer)return;
 if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeProductionLab();return;}
 if(event.key==='Tab'){
  const buttons=productionLabViewer.root.querySelectorAll('button');
  if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons[buttons.length-1].focus();}
 }
},true);
const sectionFrame=(src,title)=>`<iframe class="production-section" title="${title}" src="${src}" style="width:100%;height:70dvh;min-height:340px;border:0;border-radius:9px"></iframe>`;
renderPanel=function(id){
 nativeRenderPanel(id);
 if(id==='new'||id==='continue')sendProduction('prepare-loading');
 const panel=$('#panel'),backButton=$('#panel [data-back]');
 panel.style.width=id==='new'||id==='library'?'min(1160px,94vw)':'';
 const replace=html=>{panel.replaceChildren(backButton);panel.insertAdjacentHTML('beforeend',html);};
 if(id==='new')replace(sectionFrame('/selector/index.html?embedded=1','Nueva partida · Bioma y cultura'));
 if(id==='continue'){
  replace('<div class="sectionmark">Tu refugio</div><h1>Volver a casa.</h1><div id="production-saves" aria-live="polite">Consultando tus poblados…</div>');sendProduction('request-saves');
 }
 if(id==='library'){
  replace('<div class="sectionmark">El mundo que te rodea</div><h1>Pequeños descubrimientos.</h1><div id="production-library">'+[['crops','Cultivos'],['walls','Bastión'],['destruction','Destrucción']].map(([key,title])=>`<button class="secondary" data-production-lab="${key}">${title} →</button>`).join('')+'<button class="secondary" id="production-cinematics">Cinemáticas →</button></div>');
  panel.insertAdjacentHTML('beforeend','<p class="fineprint">Ga Maamli · Banga · SIL OFL 1.1<br><a style="color:inherit;text-underline-offset:3px" href="../licenses/ga.txt" target="_blank" rel="noopener">Ga Maamli</a> · <a style="color:inherit;text-underline-offset:3px" href="../licenses/banga.txt" target="_blank" rel="noopener">Banga</a> · <a style="color:inherit;text-underline-offset:3px" href="../licenses/bangaAuthors.txt" target="_blank" rel="noopener">David Sargent</a></p>');
  $$('[data-production-lab]').forEach(button=>button.onclick=()=>openProductionLab(button.dataset.productionLab,button.textContent.replace(/\s*→\s*$/,''),button));
  const gallery=$('#production-cinematics');gallery.onclick=()=>openProductionCinematics(gallery);
 }
 if(id==='options'){
  panel.insertAdjacentHTML('afterbegin','<label class="field"><span>Idioma</span><select data-language-select id="menu-language"><option value="en">English</option><option value="es">Español</option></select></label>');$('#menu-language').value=window.WildGuardiansLanguage?.getLanguage()??'en';
  panel.insertAdjacentHTML('beforeend','<div class="rule"></div><h2>Audio del juego</h2><label class="control">Sonidos<input id="production-sfx" type="range" min="0" max="1" step=".05"></label><label class="control">Música<input id="production-music" type="range" min="0" max="1" step=".05"></label><label class="field"><span>Calidad del juego</span><select id="production-quality"><option value="muy_baja">Muy baja</option><option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option></select></label><label class="field"><span>Resolución del mundo</span><select id="production-resolution"><option value="profile">Según calidad</option><option value="economy">Ahorro</option><option value="low">Ahorro alto</option><option value="minimum">Ahorro máximo</option></select></label><p>Reduce la nitidez del mundo 3D; el HUD conserva su resolución.</p>');sendProduction('request-settings');
  for(const id of ['production-sfx','production-music','production-quality','production-resolution'])$('#'+id).oninput=()=>sendProduction('settings-change',{settings:{sfx:Number($('#production-sfx').value),music:Number($('#production-music').value),quality:$('#production-quality').value,resolution:$('#production-resolution').value}});
 }
};
window.addEventListener('message',event=>{
 if(event.origin!==location.origin)return;
 if(event.source===parent&&event.data?.type==='wild-guardians:menu-data'){
  if(event.data.cinematicGalleryClosed===true)closeProductionCinematics();
  if(event.data.slots&&$('#production-saves')){
   $('#production-saves').innerHTML=event.data.slots.length?event.data.slots.map(slot=>`<div class="savecard"><strong>${esc(slot.cultureName)}</strong><span>Día ${slot.day} · ${esc(slot.biomeName)} · ${esc(slot.money)} monedas</span><button class="secondary" data-production-save="${esc(slot.slotId)}">Continuar →</button><button class="secondary" data-production-delete="${esc(slot.slotId)}">Eliminar partida</button></div>`).join(''):'<p class="lede">Todavía no hay poblados guardados.</p>';
   $$('[data-production-save]').forEach(button=>button.onclick=()=>sendProduction('load-slot',{slotId:button.dataset.productionSave}));
   $$('[data-production-delete]').forEach(button=>button.onclick=()=>confirmSaveDeletion(button));
  }
  if(event.data.settings&&$('#production-sfx')){const settings=event.data.settings;$('#production-sfx').value=settings.sfx;$('#production-music').value=settings.music;$('#production-quality').value=settings.quality;$('#production-resolution').value=settings.resolution??'profile';}
 }
 const frame=$('#panel iframe.production-section');
 if(event.source===frame?.contentWindow&&event.data?.type==='wild-guardians:selector'){
  if(event.data.action==='back')back();
  if(event.data.action==='start')sendProduction('start',{biome:event.data.biome,culture:event.data.culture});
 }
});
const nativeBack=back;
back=function(){
 const frames=$$('#panel iframe');sendProduction('cancel-loading');nativeBack();
 if(frames.length)requestAnimationFrame(function cleanup(){if(state==='home'){frames.forEach(frame=>frame.remove());return;}requestAnimationFrame(cleanup);});
};
