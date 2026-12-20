import {LANGUAGES, LANGUAGE_KEY, readLanguage, numberLocale} from './locale.js';
import {translate as translateCatalog} from './catalog.js';

let storage;
try { storage = window.localStorage; } catch {}
let language = readLanguage(storage, navigator);
export function getLanguage(){return language;}
export function locale(){return numberLocale(language);}
export function translate(source,selected=language){return translateCatalog(source,selected);}
export function setLanguage(next,{persist=true}={}){
 if(!LANGUAGES.includes(next))return false;
 language=next;
 if(persist)try{storage?.setItem(LANGUAGE_KEY,next);}catch{}
 document.documentElement.lang=language;
 window.dispatchEvent(new CustomEvent('wild-guardians:language-change',{detail:{language}}));
 return true;
}
document.documentElement.lang=language;
window.addEventListener('storage',event=>{
 if(event.key===LANGUAGE_KEY)setLanguage(readLanguage(storage,navigator),{persist:false});
});
window.WildGuardiansLanguage=Object.freeze({getLanguage,setLanguage,translate,locale});
