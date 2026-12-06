import {prepareAwakeningMask} from './prepare-awakening-mask.js';

self.onmessage=({data:{id,request}})=>{
 try{
  const result=prepareAwakeningMask(request);
  self.postMessage({id,result},[result.buffer]);
 }catch(error){self.postMessage({id,error:String(error.message??error)});}
};
