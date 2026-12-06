import {awakeningRootPaths,packAwakeningMasks,rasterizeAwakeningRoots} from './awakening-roots-data.js';

function raster({sources,bounds},size){
 const paths=sources.flatMap(({source,neighbors})=>awakeningRootPaths(source,neighbors));
 return rasterizeAwakeningRoots(paths,bounds,size);
}

export function prepareAwakeningMask({current,previous,restored},size=1024){
 const red=raster(current,size);
 const green=previous?raster(previous,size):restored?red:null;
 return packAwakeningMasks(red,current.bounds,green,previous?.bounds,size);
}
