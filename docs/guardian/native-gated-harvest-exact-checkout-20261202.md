# Harvest15 en un checkout limpio de Windows

Se ensayó `6e45d4ccb2668b04204a0cbee2a547764a78b7a0` en un checkout
separado, Edge con NVIDIA Turing y Wild Engine WASM (`wildEngineThreads=0`).
El [arnés](../../tools/guardian/audit-staged-harvest-recovery.mjs) usa una sesión
de navegador desechable. Sus inyecciones de QA congelan el reloj de Hosted
durante el arranque, solicitan una publicación sin avance después de adquirir
los recursos y avanzan en pasos de 50 ms. No cambian ningún ejecutor del juego.
El fixture de QA es el checkpoint previo de Desierto con Harvest15 y dos
portones, `.cache/gated-harvest-action/acquired.json` (entrada local,
SHA-256 `5eec424feb5b75dd3f9f1cc3ba63ec3443c17dd7e4d994801396eefb6fb1c1fd`).

Antes de `6e45d4ccb`, `core.autocrlf=true` convertía los 18 `mapping.json` de
los paquetes de personajes. El cargador cancelaba la partida por tamaño
incorrecto. Se preservaron los bytes con `.gitattributes`, sin tocar ni los
archivos de recursos ni los límites de tamaño y hash. La regresión comprobó
tamaño y SHA-256 de 36 archivos de metadatos (`webp` y `bc7`, nueve paquetes).
Un `checkout-index` nuevo con `core.autocrlf=true` reprodujo los 18 mappings
exactos después del cambio. Pasaron 52 pruebas dirigidas.

## Resultado y límite

- El [recibo de éxito](performance/native-gated-harvest-exact-checkout-20261202.json)
  registra la pérdida del Worker tras el sello compartido y antes de su aviso:
  ticket de avance 84, secuencia 16, `elapsed=19.44999999999992`. Hosted y la
  ventana confirman el mismo corte; el primer Harvest de la nueva época dibuja
  el mismo actor `900011`, cuerpo `1` y edad gráfica cero, en el tiempo del
  corte. La caja `crate-1000004` se recoge y entrega una vez, se abona `14/1`
  una vez y Draw confirma el drenaje de la época de reemplazo. El recibo
  también conserva dos avisos HTTP 404 de consola sin URL identificada.
- En otro pase, ticket 80 y secuencia 15 en el mismo tiempo de simulación,
  Hosted publicó el corte 15 y la ventana confirmó secuencia 15, pero no
  inició el reemplazo (`saveAvailable:false` al final). Ese pase fue anterior
  a la instrumentación de la decisión de la ventana; no demuestra cuál fue la
  condición que rechazó el corte. El arnés actual registra la recepción y la
  decisión por separado. El siguiente bloqueo es reproducir y explicar esa
  divergencia sin relajar las guardas del reemplazo.

No se mide cadencia ni se califican la pérdida silenciosa integral u otras
familias. No cierra A6-04.e-R3, A6-04.e-R4 ni A6-04.f-R4.
