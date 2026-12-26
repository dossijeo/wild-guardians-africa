// Sample only tiles that intersect the contact neighbourhood, on admission.
// Surface and obstacle data belong to campaign, never to the renderer.
import {wallCollisionBounds} from 'game/src/world/wall-collision-frame.js';
import {centerCulture} from 'game/src/world/centers.js';
import {BEAST_CONTACT_RADIUS as radius} from 'game/src/world/raid-entry-residency.js';

function centerBox(s, y, template) {
    // The authenticated templates use column-major transforms. Union the
    // corners of each part after applying its matrix, model scale and yaw.
    const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
    const c = Math.cos(s.yaw ?? 0), t = Math.sin(s.yaw ?? 0);
    for (const {min, max, matrix:b} of template.parts) {
        for (let mask = 0; mask < 8; ++mask) {
            const x = (mask & 1 ? max : min)[0], v = (mask & 2 ? max : min)[1], z = (mask & 4 ? max : min)[2];
            const u = (b[0]*x + b[4]*v + b[8]*z + b[12])*template.scale[0];
            const h = (b[1]*x + b[5]*v + b[9]*z + b[13])*template.scale[1];
            const w = (b[2]*x + b[6]*v + b[10]*z + b[14])*template.scale[2];
            const point = [s.x + c*u + t*w, y + .025 + h, s.z - t*u + c*w];
            for (let k=0; k<3; ++k) {
                lo[k] = Math.min(lo[k], point[k]);
                hi[k] = Math.max(hi[k], point[k]);
            }
        }
    }
    return [...lo,...hi];
}

export function prepareTerrain(m, handle, nav, animal, state, templates) {
    const {x,z} = animal;
    const field = nav.field;
    if (!Number.isFinite(x) || !Number.isFinite(z) || !field?.surface || !nav.propsAt)
        throw Error('Missing campaign terrain');
    const cell = p => Math.floor(p/48 + .5);
    for (let j=cell(z-radius); j<=cell(z+radius); ++j) {
        for (let i=cell(x-radius); i<=cell(x+radius); ++i) {
            if ((i|0)!==i || (j|0)!==j) throw Error('Invalid terrain tile');
            const ptr = m._wg_tile(handle,i,j);
            if (!ptr) throw Error('Cannot allocate campaign terrain');
            const grid = new Float32Array(m.HEAPU8.buffer,ptr,49*49);
            for (let k=0; k<grid.length; ++k) {
                const h = field.surface(i*48-24+k%49,j*48-24+Math.floor(k/49));
                if (!Number.isFinite(h)) throw Error('Missing campaign height');
                grid[k] = h;
            }
        }
    }
    const solids = [];
    for (const s of state.structures) {
        if (s.status !== 'intact' || Math.hypot(s.x-x,s.z-z)>10) continue;
        const y = field.surface(s.x,s.z);
        if (s.kind === 'wall') {
            const b = wallCollisionBounds(s,0);
            solids.push({structure:s, bounds:[b[0],y,b[1],b[2],y+2.5,b[3]]});
        } else if (s.kind === 'center') {
            const template = templates?.[centerCulture(s,state)];
            if (!template) throw Error('Missing campaign center geometry');
            solids.push({structure:s, bounds:centerBox(s,y,template)});
        } else throw Error('Unknown campaign solid');
    }
    for (const p of nav.propsAt(x,z,radius)) {
        if (!(p.slot<4 || (p.slot>=10 && p.slot<=12) || p.slot>=18)) continue;
        const r = p.radius ?? 1, y = field.surface(p.x,p.z);
        if (r > 0) solids.push({bounds:[p.x-r,y,p.z-r,p.x+r,y+3,p.z+r]});
    }
    function sync() {
        m._wg_clear_boxes(handle);
        for (const solid of solids)
            if (!m._wg_box(handle,...solid.bounds)) throw Error('Invalid campaign obstacle');
    }
    sync();
    return function pruneDestroyed() {
        let changed = false;
        for (let i=solids.length-1; i>=0; --i) {
            const s = solids[i].structure;
            if (s && (s.status !== 'intact' || !state.structures.includes(s))) {
                solids.splice(i,1);
                changed = true;
            }
        }
        if (changed) sync();
    };
}
