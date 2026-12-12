// The diffuse garden frames one mesa in the savanna atlas. The older beam
// previews still use three arcs around the original loading camera.
export function loadingMountainLayout(profile,{diffuse=true}={}){
 const angle=Math.atan2(-4.8,-6.4);
 if(diffuse)return [{...profile.arcLayout[1],angle,height:7,aspect:2.47,uv:[.06,.515625,.35,.984375],baseY:-2.6}];
 return profile.arcLayout.slice(0,3).map((arc,index)=>({...arc,angle:angle+(index-1)*.45,height:index===1?6.5:4.6,baseY:-1.4}));
}
