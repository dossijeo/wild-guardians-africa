import {mountWildUI} from '../../src/ui/wild-ui/index.js';
import {setLanguage,getLanguage} from '../../public/i18n/runtime.js';
export {garden} from './garden.mjs';
import {browserMenu} from './browser-menu.mjs';
import {cropPages} from './lab-pages.mjs';

function assetUrl(src) {
  const local=src.replace(/^\//,'').replace(/^cinematics\//,'media/images/')
    .replace(/^(menu\/art\/.*)\.png$/,'$1.webp');
  return new URL('./'+local,import.meta.url).href;
}
assetUrl.cropPages=cropPages;

export async function sanctuary({module,signal,store,english,settings,fields,save,ready}) {
  assetUrl.labGrowth=module._wildLabGrowth;
  const host=document.createElement('div'), life=new AbortController();
  host.style.cssText='position:fixed;inset:0;background:#20130e';
  const cancel=()=>life.abort();
  signal.addEventListener('abort',cancel,{once:true});
  setLanguage(english?'en':'es',{persist:false});
  const persist=()=>save(getLanguage()==='en',settings);
  window.addEventListener('wild-guardians:language-change',persist,{signal:life.signal});
  let route,ui;
  const selection=new Promise(resolve=>{
    route=resolve;
    life.signal.addEventListener('abort',()=>resolve(null),{once:true});
  });
  try {
    host.style.visibility='hidden';
    document.body.append(host);
    ui=await mountWildUI({host,assetUrl,settings,signal:life.signal,selector:{biomes:[],cultures:[]},
      actions:{
        menu: options=>browserMenu(module,options),
        route, fields, settings(next){ Object.assign(settings,next);persist(); },
        list:async()=> (await store.list()).map(s=>({unlockedCinematicAct: Math.min(10,Math.floor(s.nights/10))})),
        manifest:async()=>({acts:WG_ACTS}),
        cinema:async act=>(await import('./campaign-cinematic.js')).playCinematic({
          act,language:getLanguage(),sound:settings.sound,signal:life.signal
        })
      }});
    host.style.visibility='';
    host.firstElementChild.focus({preventScroll:true});
    ready();
    return await selection;
  } finally {
    signal.removeEventListener('abort',cancel);
    life.abort();
    ui?.dispose();
    host.remove();
  }
}
