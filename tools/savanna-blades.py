"""Blender -b -t 2 -P tools/savanna-blades.py -- <original public directory> <destination public directory>.

Author three low-poly fans, retaining the original atlas patches and the
authored extents used by World. Run from a clean source, never on a derivative.
"""
import bpy
import sys
import json
import random
from pathlib import Path
from math import sin, cos, pi
import numpy as np

source, dest = map(Path, sys.argv[sys.argv.index('--') + 1:])
manifest = 'content/biome-savanna.json'
pack = json.loads((source / manifest).read_text(encoding='utf-8'))
binary = pack['binary']['url'].lstrip('/')
original = (source / binary).read_bytes()
assets = pack['assets']
assert pack['biomeId']=='savanna' and [a['slot'] for a in assets[7:10]]==['plant_01','plant_02','plant_03']
assert [a['lods'][0]['triangles'] for a in assets[7:10]] == [5325,2922,6411]
assert (source / binary).resolve() != (dest / binary).resolve()

def read(desc, stride):
    return np.frombuffer(original, dtype=desc['type'], count=desc['count'], offset=desc['offset']).reshape(-1,stride)

def pigments(lod):
    # Reuse the inside of broad painted triangles, safely away from seams.
    ids = read(lod['index'],3)
    uv = read(lod['uv'],2)[ids]
    a,b,c = uv.transpose(1,0,2)
    u,v = b-a,c-a
    areas = np.abs(u[:,0]*v[:,1]-u[:,1]*v[:,0])
    faces = np.argsort(-areas,kind='stable')[:32]
    heights = read(lod['position'],3)[ids,1]
    result = []
    for i in faces:
        tri = uv[i][np.argsort(heights[i])]
        result.append(tri*.74 + .26*tri.mean(axis=0))
    return result

def fan(asset, count, level, palette):
    randomizer = random.Random(asset['slot'])
    verts,faces,uvs = [],[],[]
    for i in range(count):
        theta = i*2.39996323
        c,s = cos(theta),sin(theta)
        reach = randomizer.uniform(.24,1)
        w = randomizer.uniform(.044,.094) * [1,1.58,2.4][level]
        h = randomizer.uniform(.66,1.1)*(1.27-reach*.45)
        u,v,t = palette[randomizer.randrange(len(palette))]
        offset = len(verts)
        def pair(r,y,width):
            for side in (-1,1):
                verts.append((c*r-s*width*side,y,s*r+c*width*side))
        pair(.22*reach,0,w)
        uvs.extend([u,v])
        if level==0:
            pair(.53*reach,h*.63,w*.74)
            uvs.extend([.56*u+.44*t,.56*v+.44*t])
            faces.extend([(offset,offset+1,offset+2),(offset+2,offset+1,offset+3)])
            offset+=2
        verts.append((reach*c+.10,h,reach*s))
        uvs.append(t)
        faces.append((offset,offset+1,offset+2))
    xyz=np.array(verts)
    xyz=(xyz-xyz.min(axis=0))/np.ptp(xyz,axis=0)
    xyz=xyz*(np.array(asset['max'])-asset['min'])+asset['min']
    mesh=bpy.data.meshes.new(asset['slot']+'-'+str(level))
    mesh.from_pydata(xyz.tolist(),[],faces,shade_flat=False)
    assert not mesh.validate()
    mesh.update()
    normal=np.array([tuple(v.normal) for v in mesh.vertices])
    normal[:,1]=np.abs(normal[:,1])+.42
    normal/=np.linalg.norm(normal,axis=1)[:,None]
    index=[v for poly in mesh.polygons for v in poly.vertices]
    bpy.data.meshes.remove(mesh)
    return dict(position=xyz,normal=normal,uv=uvs,index=index)

data=bytearray(original[:assets[7]['lods'][0]['position']['offset']])
for asset,counts in zip(assets[7:10],[(50,43,22),(35,30,17),(59,49,26)]):
    palette=pigments(asset['lods'][0])
    asset['doubleSidedFoliage']=True
    for level,count in enumerate(counts):
        lod=asset['lods'][level]
        geometry=fan(asset,count,level,palette)
        for key,array in geometry.items():
            value=np.asarray(array,dtype=lod[key]['type'])
            assert np.isfinite(value).all()
            data.extend(bytes(-len(data)%4))
            lod[key].update(offset=len(data),count=value.size)
            data.extend(value.tobytes())
        lod.update(vertices=len(geometry['position']),triangles=len(geometry['index'])//3)
    print(asset['slot'],[lod['triangles'] for lod in asset['lods']])
data.extend(bytes(-len(data)%4))
start=assets[10]['lods'][0]['position']['offset']
delta=len(data)-start
data.extend(original[start:])
for asset in assets[10:]:
    for lod in asset['lods']:
        for key in ('position','normal','uv','index'):
            lod[key]['offset']+=delta
pack['notes'][0]='Tres gramíneas de Sabana con hojas trianguladas y pigmento del atlas original.'
for name,content in [(binary,data),(manifest,json.dumps(pack,ensure_ascii=False,separators=(',',':')).encode('utf-8'))]:
    (dest / name).parent.mkdir(exist_ok=True,parents=True)
    (dest / name).write_bytes(content)
print('Savanna pack bytes',len(original),len(data))
