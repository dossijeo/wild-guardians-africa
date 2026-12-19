"""Blender -b -t 2 -P tools/savanna-blades.py -- <original public directory> <destination public directory> [biome].

Author low-poly leaf fans, retaining the original atlas patches and the
authored extents used by World. Run from a clean source, never on a derivative.
"""
import bpy
import sys
import json
import random
from pathlib import Path
from math import sin, cos, pi
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
source, dest = map(Path, args[:2])
biome = args[2] if len(args)>2 else 'savanna'
# Original triangle count, blade counts by LOD, width, midrib height.
# Source for savanna: bcd9a6f84. For the other five: f2f2e5e1d.
recipes = {
    'savanna': {7:(5325,(50,43,22),1,.63),8:(2922,(35,30,17),1,.63),9:(6411,(59,49,26),1,.63)},
    'grand_river': {7:(5397,(68,46,22),.78,.78),8:(3621,(43,30,16),1.2,.73)},
    'desert': {6:(2935,(37,26,13),.83,.56),8:(3877,(32,24,16),2,.68)},
    'canyons': {7:(2411,(48,36,19),.93,.7)},
    'mangrove': {6:(6660,(28,21,15),2.65,.88),7:(2876,(45,31,16),1.23,.74)},
    'volcanoes': {7:(2454,(45,30,16),.86,.65),9:(2835,(31,23,15),1.92,.56)}
}
recipe=recipes[biome]
manifest = 'content/biome-'+biome+'.json'
pack = json.loads((source / manifest).read_text(encoding='utf-8'))
binary = pack['binary']['url'].lstrip('/')
original = (source / binary).read_bytes()
assets = pack['assets']
assert pack['biomeId']==biome and source.resolve()!=dest.resolve()
assert all(assets[i]['lods'][0]['index']['count']==3*spec[0] for i,spec in recipe.items())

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

def fan(asset, count, level, palette, breadth, midrib):
    randomizer = random.Random(asset['slot'])
    verts,faces,uvs = [],[],[]
    for i in range(count):
        theta = i*2.39996323
        c,s = cos(theta),sin(theta)
        reach = randomizer.uniform(.24,1)
        w = randomizer.uniform(.044,.094) * breadth * [1,1.58,2.4][level]
        h = randomizer.uniform(.66,1.1)*(1.27-reach*.45)
        u,v,t = palette[randomizer.randrange(len(palette))]
        offset = len(verts)
        def pair(r,y,width):
            for side in (-1,1):
                verts.append((c*r-s*width*side,y,s*r+c*width*side))
        pair(.22*reach,0,w)
        uvs.extend([u,v])
        if level==0:
            pair(.53*reach,h*midrib,w*.74)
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

# Only splice the selected plants. Other LODs can share vertex streams.
data=bytearray()
cursor=0
for i,asset in enumerate(assets):
    start=asset['lods'][0]['position']['offset']
    end=assets[i+1]['lods'][0]['position']['offset'] if i+1<len(assets) else len(original)
    assert start==cursor
    for lod in asset['lods']:
        for key in ('position','normal','uv','index'):
            d=lod[key]
            assert start<=d['offset'] and d['offset']+d['count']*np.dtype(d['type']).itemsize<=end
    if i not in recipe:
        delta=len(data)-start
        data.extend(original[start:end])
        for lod in asset['lods']:
            for key in ('position','normal','uv','index'):
                lod[key]['offset']+=delta
    else:
        _,counts,width,midrib=recipe[i]
        palette=pigments(asset['lods'][0])
        asset['doubleSidedFoliage']=True
        for level,count in enumerate(counts):
            lod=asset['lods'][level]
            geometry=fan(asset,count,level,palette,width,midrib)
            for key,array in geometry.items():
                value=np.asarray(array,dtype=lod[key]['type'])
                assert np.isfinite(value).all()
                data.extend(bytes(-len(data)%4))
                lod[key].update(offset=len(data),count=value.size)
                data.extend(value.tobytes())
            lod.update(vertices=len(geometry['position']),triangles=len(geometry['index'])//3)
        data.extend(bytes(-len(data)%4))
    cursor=end
if biome=='canyons':
    binary='assets/trees-20261026/canyons.bin'
    pack['binary']['url']='/'+binary
if biome=='savanna':
    pack['notes'][0]='Tres gramíneas de Sabana con hojas trianguladas y pigmento del atlas original.'
for name,content in [(binary,data),(manifest,json.dumps(pack,ensure_ascii=False,separators=(',',':')).encode('utf-8'))]:
    (dest / name).parent.mkdir(exist_ok=True,parents=True)
    (dest / name).write_bytes(content)
print(biome,'pack bytes',len(original),len(data))
