"""Refresh the Wild HUD artwork table without replacing live layout code."""
import pathlib

root=pathlib.Path(__file__).resolve().parents[1]
ref=root/'references/extracted/Wild_Guardians_HUD_Lab_Contratacion_Diaria'
assets=(ref/'script-0.js').read_text(encoding='utf-8').strip()
target=root/'src/ui/native-hud.js'
source=target.read_text(encoding='utf-8')
start=source.index('const ASSETS=')
stop=source.index('export {ASSETS};',start)
if not assets.startswith('const ASSETS=') or not assets.endswith('};'):
    raise ValueError('Unexpected HUD reference format')
target.write_text(source[:start]+assets+'\n'+source[stop:],encoding='utf-8')
