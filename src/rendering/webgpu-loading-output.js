import {output,sRGBTransferOETF,vec4} from 'three/tsl';

// The loading sky and mist supply display RGB like their raw WebGL shaders.
// The lit garden layers encode their linear result before blending with them.
export function encodeLoadingMaterial(material){
 const linear=material.outputNode??output;
 material.outputNode=vec4(sRGBTransferOETF(linear.rgb),linear.a);
}
