# Manglares · barro, sustrato y orilla

En la parcela delante de la aldea, el barro WebGPU se veía marrón oscuro de día y casi negro de noche. El material WebGL de barro ejecuta la gradación artística y termina en `colorspace_fragment`. El material WebGPU ya entregaba el resultado de la gradación en lineal al canvas configurado para salida lineal. La corrección codifica ese resultado para la pantalla con `sRGBTransferOETF` en la salida del material. [Comparación en los tres horarios](comparison.jpg)

| Muestra | Día, antes → después | Atardecer | Noche |
|---|---:|---:|---:|
| Barro, error absoluto medio RGB8 | 72,95 → 23,61 | 67,54 → 21,46 | 53,64 → 19,17 |
| Barro, error absoluto medio de luminancia lineal | 0,155 → 0,055 | 0,101 → 0,041 | 0,047 → 0,024 |
| Fotograma entero, error absoluto medio RGB8 | 28,61 → 27,56 | 20,96 → 19,98 | 13,63 → 12,94 |

Se cargó la misma partida de semilla 123 desde **Continuar**, con calidad media, cámara fija y 25 regiones residentes. El rectángulo de 58 × 25 píxeles incluye la transición con el suelo. Un segundo recorte interior da la misma dirección de mejora. La comparación conserva antes y después en PNG e identifica por separado el reloj, la cámara y la huella de la partida. Se recupera el detalle de la tierra de noche. En la escena amplia todavía se distingue el borde duro del parche y el verde más intenso del musgo. [Mediciones y coordenadas](metrics.json) · [Referencia WebGL](../scenes/manglares-gl-day.png) · [Antes](mud-day-before.png) · [Después](mud-day-after.png)

## El sustrato bajo el barro

En la región (2, 0), el WebGL ordinario había instalado su textura `fixed512` en el material del terreno. Se leyeron los 514 × 514 texels RGBA8 del render target, incluido el borde, y se conservaron el rectángulo, la semilla y las dos máscaras originales. En un pase WebGPU de diagnóstico se usaron las mismas texturas ARH de musgo y tierra. El error medio de cada canal fue 0,058 para la mezcla de orientaciones de musgo, 0,039 para la cobertura de musgo sobre tierra, 0,013 para la oclusión ambiental y 0,009 para la rugosidad. Los errores máximos fueron 8, 8, 2 y 1 niveles respectivamente. El alfa del PNG contiene rugosidad. [Textura WebGL extraída](substrate-webgl.png) · [Textura WebGPU de diagnóstico](substrate-webgpu-probe.png) · [Entradas de la región](substrate-inputs.json)

El terreno WebGPU habitual usa un material de musgo compartido. La integración pendiente debe vincular la textura horneada y los mapas de tierra a la revisión gráfica de cada región, preparar los mipmaps y conservar el mapa anterior mientras se admite un reemplazo. El control de coeficientes puede repetirse con Vite en marcha mediante `node tools/experiments/compare_mangrove_fixed512.mjs http://127.0.0.1:5173`. La captura procede de una sola región. Quedan la lectura en la partida, el empalme entre regiones y el coste durante el movimiento de cámara.

En un segundo control se cargó esa misma partida en el renderizador ordinario y se sustituyó el material de una región para leer los cuatro canales de la textura de diagnóstico. Se mezclaron las dos orientaciones del musgo con su normal, tierra y rugosidad bajo la luz de la escena. Reaparecieron las manchas de tierra alrededor del agua. El error RGB8 de la ribera despejada bajó de 40,03 a 14,17, y el de la zona con plantas de 43,48 a 16,82. En el interior de la charca, los píxeles de ambas capturas WebGPU fueron idénticos entre sí. Las columnas muestran WebGL, WebGPU ordinario y el material de la región en diagnóstico. [Comparación en partida](substrate-live.jpg) · [Mediciones y coordenadas](substrate-live.json)

Al reconstruir esa región con el WASM y el checkpoint del guardado, coincidieron los 4.900 bytes de la máscara del terreno, los 1.225 de la máscara de orilla y las dos componentes de la semilla. En el control gráfico se suministró la textura previamente medida. Para usarlo en el juego hace falta producirla a partir de estas entradas en cada región y acreditar su primer uso, sustitución y retirada.

## Qué sigue faltando en el agua

En la vista de orilla, WebGL deja ver suelo entre manchas de musgo y una transición gradual hasta el agua azul. WebGPU presenta un borde poligonal y un interior bastante uniforme. Adaptar únicamente el sedimento del shader histórico dio un error RGB8 de 36,36 → 36,41 en el recorte de 367 × 262. Esa variante quedó en el experimento. Al reanudar la misma partida, el reloj del agua avanzó de 533,5 a 534,5 s y terminó el fundido del entorno. Aparecieron variaciones de reflejo y el borde siguió siendo poligonal. Esa cuarta vista corresponde a un instante posterior y queda fuera de las métricas emparejadas. [Orilla en el juego](shore.jpg)

El productor nativo publica una distancia a la orilla por vértice de la malla de agua. El receptor la validaba contra el número de vértices del terreno. Se corrigió el recuento y se comprobó la copia de las distancias para el transporte con 128 regiones, 46 húmedas y 181.101 vértices de agua. El siguiente contraste debe reunir el sustrato terrestre y la máscara de profundidad y opacidad de `natural-water-edges` en la misma orilla. [Control con el WASM pthread](../../../../tools/experiments/check-spatial-prepared-water.mjs)
