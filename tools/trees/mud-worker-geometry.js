import {BufferGeometry,BufferAttribute} from 'three';
// The preparer checks the revision before handing the mesh to terrain admission.
export function rebuildMudGeometry(result,requireEdges=false){
 if(result===null)return null;
 const {position,normal,uv,userData}=result;
 if(!(position instanceof Float32Array)||!(normal instanceof Float32Array)||!(uv instanceof Float32Array)||position.length%9||normal.length!==position.length||uv.length!==position.length/3*2)throw Error('Invalid mud worker geometry');
 if((result.edge!==undefined||requireEdges)&&(!(result.edge instanceof Float32Array)||result.edge.length!==position.length/3))throw Error('Missing prepared mud edges');
 const g=new BufferGeometry();
 g.setAttribute('position',new BufferAttribute(position,3));
 g.setAttribute('normal',new BufferAttribute(normal,3));
 g.setAttribute('uv',new BufferAttribute(uv,2));
 if(result.edge)g.setAttribute('qaMudEdge',new BufferAttribute(result.edge,1));
 g.userData=userData;g.computeBoundingBox();g.computeBoundingSphere();return g;
}
