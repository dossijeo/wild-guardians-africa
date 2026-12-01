import {createSpatialCampaignOpening} from '../../tools/experiments/spatial-campaign-opening.mjs';

export async function canyonOpening(slotId,{seed=712,culture='mapungubwe'}={}){
 const opening=await createSpatialCampaignOpening({seed,biome:'gran-canon',culture,slotId});
 const center=opening.state.structures[0];
 const cx=Math.floor((center.x+24)/48),cz=Math.floor((center.z+24)/48);
 const bounds=[(cx-2)*48-24,(cz-2)*48-24,(cx+2)*48+24,(cz+2)*48+24];
 opening.nav.setActiveBounds(bounds);
 const navigationView={bounds,eye:opening.nav.raidView.eye,target:opening.nav.raidView.target};
 const chunkKeys=opening.session.core.captureResidentChunks().keys;
 await opening.dispose();
 return {state:opening.state,center,chunkKeys,navigationView};
}
