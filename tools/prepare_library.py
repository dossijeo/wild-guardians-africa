"""Collect model and audio payloads for Wild UI laboratories."""
import pathlib,json,shutil
root=pathlib.Path(__file__).resolve().parents[1]
manifest=json.loads((root/'content/manifests/assets.json').read_text(encoding='utf-8'))
crop_assets=json.loads((root/'content/manifests/crops-v4.json').read_text(encoding='utf-8'))
selected={'crops':'Bioma_Cultivos','walls':'Bastion_Lab','destruction':'BIOMA_Destruccion','sfx':'Wild_Guardians_SFX'}
centers=json.loads((root/'public/content/destruction.json').read_text(encoding='utf-8'))['buildings']
house_urls={b['dataId']:b['url'] for b in centers}
result={}
for key,prefix in selected.items():
    source=next(s for s in manifest['sources'] if s['file'].startswith(prefix))
    folder=root/'public/library'/key;folder.mkdir(parents=True,exist_ok=True)
    result[key]={'payloads':[]}
    for payload in source['payloads']:
        data=dict(payload)
        if key=='destruction' and data['id'] in house_urls:
            data['url']=house_urls[data['id']]
        # The crops lab decompresses assetData before parsing its GLB. Asset
        # extraction stores the decompressed resource, so restore that envelope.
        if key=='crops' and data['id']=='assetData':
            data['url']=crop_assets['steady']['url']
            data['encoding']='gzip-binary'
        if key=='crops' and data['id']=='bridgeData':
            data={'id':'bridgeData','path':'/content/crop-bridges.json','encoding':'gzip-json'}
        elif key=='crops' and data['id']=='thumbnailData':
            data={'id':'thumbnailData','path':'/content/crop-thumbnails.json'}
        elif 'path' in data:
            path=root/data['path'].lstrip('/')
            shutil.copyfile(path,folder/path.name)
            data['path']=f'/library/{key}/{path.name}'
        result[key]['payloads'].append(data)
    if key=='crops':result[key]['payloads'].append({'id':'bakedBridges','url':crop_assets['bridges']['url'],'encoding':'gzip-binary'})
(root/'public/library/manifest.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(f'{len(selected)} Wild UI laboratory manifests prepared')
