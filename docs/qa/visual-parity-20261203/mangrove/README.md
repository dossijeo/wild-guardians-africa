# Manglares · barro, sustrato y orilla

En la parcela delante de la aldea, el barro WebGPU se veía marrón oscuro de día y casi negro de noche. El material WebGL de barro ejecuta la gradación artística y termina en `colorspace_fragment`. El material WebGPU ya entregaba el resultado de la gradación en lineal al canvas configurado para salida lineal. La corrección codifica ese resultado para la pantalla con `sRGBTransferOETF` en la salida del material. [Comparación en los tres horarios](comparison.jpg)

| Muestra | Día, antes → después | Atardecer | Noche |
|---|---:|---:|---:|
| Barro, error absoluto medio RGB8 | 72,95 → 23,61 | 67,54 → 21,46 | 53,64 → 19,17 |
| Barro, error absoluto medio de luminancia lineal | 0,155 → 0,055 | 0,101 → 0,041 | 0,047 → 0,024 |
| Fotograma entero, error absoluto medio RGB8 | 28,61 → 27,56 | 20,96 → 19,98 | 13,63 → 12,94 |

Se cargó la misma partida de semilla 123 desde **Continuar**, con calidad media, cámara fija y 25 regiones residentes. El rectángulo de 58 × 25 píxeles incluye la transición con el suelo. Un segundo recorte interior da la misma dirección de mejora. La comparación conserva antes y después en PNG e identifica por separado el reloj, la cámara y la huella de la partida. Se recupera el detalle de la tierra de noche. En la escena amplia todavía se distingue el borde duro del parche y el verde más intenso del musgo. [Mediciones y coordenadas](metrics.json) · [Referencia WebGL](../scenes/manglares-gl-day.png) · [Antes](mud-day-before.png) · [Después](mud-day-after.png)

## El reflejo y el contorno del barro

En un control posterior con la aldea y el arbolado ya integrados se separaron cuatro contribuciones en la imagen de ambos motores. Sobre 193 píxeles interiores con albedo visible, el error medio fue inferior a dos niveles por canal. En otros 202 píxeles interiores, el reflejo WebGPU era negro en los tres canales. El reflejo WebGL daba de media (62, 80, 119) en RGB8. El material WebGPU multiplicaba la luz del cielo por el progreso del fundido del agua. Este valor permanecía en cero al abrir la partida pausada incluso después de cargar ambos panoramas.

El barro ordinario usa ahora la misma muestra de cielo confirmado que el terreno. En el rectángulo de 58 × 25 píxeles, el error RGB8 bajó de 23,16 a 12,17 de día, de 21,11 a 13,58 al atardecer y de 18,97 a 15,68 de noche. Las normales y la transición con el musgo aún difieren. En los nueve píxeles más externos de la máscara diurna, el error subió de 20,44 a 22,48. Las tres filas muestran el mismo parche en los tres horarios; las columnas corresponden a WebGL, WebGPU anterior y WebGPU con el reflejo recuperado. [Ampliación del parche](mudsky.webp) · [Mediciones por canal, zona y horario](mudsky.json)

La integración siguiente recupera la transición gradual con el musgo y el relieve del interior. El Worker calcula la distancia al contorno y la normal interpolada a partir de los triángulos de terreno de la revisión. El material del parche lee la textura regional del mismo suelo, mezcla los dos materiales y conserva las coordenadas propias de la textura de barro. El primer dibujo que lee esa textura exige su preparación, incluso cuando solo se ve el parche. La retirada de la región libera también el material del parche.

| Error medio RGB8 en la vista del poblado | Día | Atardecer | Noche |
|---|---:|---:|---:|
| Parche completo, tras recuperar el cielo | 12,17 | 13,58 | 15,68 |
| Parche completo, tras integrar el contorno | **2,31** | **2,10** | **1,67** |
| Transición barro–musgo, 624 píxeles | 1,86 | 1,67 | 1,33 |
| Interior, 778 píxeles | 2,80 | 2,55 | 2,04 |

El parche alcanza paridad cercana en el encuadre del poblado, en calidad media, desde Continuar. Se distinguen las mismas grietas, sombras y transición al musgo en los tres horarios. La reconstrucción CPU de las 25 regiones contabilizó 174 parches y 435.912 bytes adicionales de distancias de vértice. Al prepararlas se copiaron en total 1.411.500 bytes de posiciones e índices al Worker. El cálculo ocurre al preparar la región. Esta prueba no midió cadencia. [Comparación en partida](mudblend.webp) · [Máscaras, recursos y envíos](mudblend.json)

## El sustrato bajo el barro

En la región (2, 0), el WebGL ordinario había instalado su textura `fixed512` en el material del terreno. Se leyeron los 514 × 514 texels RGBA8 del render target, incluido el borde, y se conservaron el rectángulo, la semilla y las dos máscaras originales. En un pase WebGPU de diagnóstico se usaron las mismas texturas ARH de musgo y tierra. El error medio de cada canal fue 0,058 para la mezcla de orientaciones de musgo, 0,039 para la cobertura de musgo sobre tierra, 0,013 para la oclusión ambiental y 0,009 para la rugosidad. Los errores máximos fueron 8, 8, 2 y 1 niveles respectivamente. El alfa del PNG contiene rugosidad. [Textura WebGL extraída](substrate-webgl.png) · [Textura WebGPU de diagnóstico](substrate-webgpu-probe.png) · [Entradas de la región](substrate-inputs.json)

Antes del cambio, el terreno WebGPU usaba un material de musgo compartido. El control de coeficientes puede repetirse con Vite en marcha mediante `node tools/experiments/compare_mangrove_fixed512.mjs http://127.0.0.1:5173`. La primera lectura procedía de una sola región.

En un segundo control se cargó esa misma partida en el renderizador ordinario y se sustituyó el material de una región para leer los cuatro canales de la textura de diagnóstico. Se mezclaron las dos orientaciones del musgo con su normal, tierra y rugosidad bajo la luz de la escena. Reaparecieron las manchas de tierra alrededor del agua. El error RGB8 de la ribera despejada bajó de 40,03 a 14,17, y el de la zona con plantas de 43,48 a 16,82. En el interior de la charca, los píxeles de ambas capturas WebGPU fueron idénticos entre sí. Las columnas muestran WebGL, WebGPU ordinario y el material de la región en diagnóstico. [Comparación en partida](substrate-live.jpg) · [Mediciones y coordenadas](substrate-live.json)

Al reconstruir esa región con el WASM y el checkpoint del guardado, coincidieron los 4.900 bytes de la máscara del terreno, los 1.225 de la máscara de orilla y las dos componentes de la semilla. En el control gráfico se suministró la textura previamente medida. Ese control estableció las entradas que se utilizan ahora en producto.

## Integración en la partida ordinaria

Al abrir la partida de semilla 123 desde Continuar, el terreno de Manglares mezcla la tierra con dos orientaciones del musgo y conserva sus normales, rugosidad y oclusión. Cada región recibe su máscara de suelo publicada y la máscara de orilla que calcula el Worker del barro con la misma receta nativa. El primer paquete que usa la textura dibuja sus cuatro canales y genera los mipmaps antes de leerla. Cada paquete posterior que la necesita repite la preparación hasta que Draw confirma el envío correspondiente. Al sustituir la región se retira la textura con su material.

La vista de 832 × 512 mantiene cámara, calidad media, partida y hora en cada terna. Las columnas muestran WebGL, WebGPU anterior (`65bd7e78d`) y WebGPU con la mezcla regional. De día vuelve a verse tierra entre las islas de musgo. Al atardecer y de noche se distinguen los parches de suelo desnudo. La tierra sigue más cálida de día y parte de la vegetación a contraluz se ve más oscura. [Comparación en tres horarios](regions/comparison.jpg) · [Mediciones RGB y luminancia lineal](regions/metrics.json)

| Recorte, error medio absoluto RGB8 frente a WebGL | Día, antes → después | Atardecer | Noche |
|---|---:|---:|---:|
| Orilla despejada | 40,03 → 14,05 | 36,93 → 13,10 | 32,20 → 12,71 |
| Orilla con plantas | 43,48 → 16,71 | 40,78 → 15,89 | 36,33 → 15,50 |
| Fotograma entero | 38,80 → 25,75 | 34,24 → 22,07 | 26,71 → 16,47 |

En NVIDIA Turing se presentaron 25 texturas en los tres horarios. Durante el recorrido diurno la cámara se desplazó 28 m, cruzó el límite regional en x=72 y volvió a su posición inicial. Draw presentó las secuencias 37, 39, 45 y 50. El contador de preparaciones se mantuvo en 25. La diferencia media entre la imagen inicial y la de vuelta fue 1,09 niveles RGB en WebGPU y 0,96 en WebGL. [Límite regional en WebGPU](regions/after-day-seam.png) · [Mismo encuadre en WebGL](regions/gl-day-seam.png)

Cada textura RGBA8 de 514 × 514 y sus diez niveles ocupan 1.408.360 bytes de datos de imagen. A 25 regiones corresponden 33,58 MiB, además de las máscaras de entrada y la memoria interna del controlador. Esta prueba midió reutilización al mover la cámara dentro de la cobertura residente. Quedan por medir el coste temporal del primer horneado y el de sustituir regiones en movimiento. El recorte del interior de la charca conservó el mismo error antes y después en los tres horarios. La superficie del agua requiere su propia corrección.

## Diagnóstico inicial del agua

En la vista de orilla, WebGL deja ver suelo entre manchas de musgo y una transición gradual hasta el agua azul. WebGPU presenta un borde poligonal y un interior bastante uniforme. Adaptar únicamente el sedimento del shader histórico dio un error RGB8 de 36,36 → 36,41 en el recorte de 367 × 262. Esa variante quedó en el experimento. Al reanudar la misma partida, el reloj del agua avanzó de 533,5 a 534,5 s y terminó el fundido del entorno. Aparecieron variaciones de reflejo y el borde siguió siendo poligonal. Esa cuarta vista corresponde a un instante posterior y queda fuera de las métricas emparejadas. [Orilla en el juego](shore.jpg)

El productor nativo publica una distancia a la orilla por vértice de la malla de agua. El receptor la validaba contra el número de vértices del terreno. Se corrigió el recuento y se comprobó la copia de las distancias para el transporte con 128 regiones, 46 húmedas y 181.101 vértices de agua. La prueba estableció que el renderizador podía reconstruir el lecho a partir de la geometría y los parámetros nativos confirmados. [Control con el WASM pthread](../../../../tools/experiments/check-spatial-prepared-water.mjs)

## Agua con profundidad y orillas en producto

El agua de las regiones de Manglares usa ahora el lecho de `natural-water-edges` al abrir la partida normal. Los canales rojo y verde codifican la altura óptica, y el azul contiene la distancia al borde de la geometría. La altura determina el color del cuerpo de agua. La profundidad y la distancia al borde controlan su transparencia por separado. El suelo recuperado queda visible donde WebGL deja ver el fondo. La textura y el material se retiran con la revisión de agua que los preparó.

Las columnas de la imagen muestran WebGL, WebGPU tras integrar el sustrato y WebGPU con el lecho óptico. Se usaron el mismo guardado, cámara, 25 regiones y reloj en cada comparación. La prueba de una sola región y el recorrido ordinario produjeron exactamente los mismos píxeles en el recorte diurno de la charca. En el recorrido de cámara también se confirmó un envío nuevo en el límite entre regiones, en la región vecina y al regresar. [Comparación en tres horarios](water/comparison.jpg) · [Mediciones y envíos](water/metrics.json)

| Recorte, error medio absoluto RGB8 frente a WebGL | Día, antes → después | Atardecer | Noche |
|---|---:|---:|---:|
| Charca y orilla, 367 × 262 | 28,36 → 12,31 | 22,87 → 10,11 | 15,26 → 7,36 |
| Interior de la charca, 52 × 72 | 34,28 → 7,73 | 27,95 → 5,64 | 17,66 → 3,00 |
| Fotograma entero | 25,75 → 22,01 | 22,07 → 19,13 | 16,47 → 14,68 |

En la región (2, 0), 1.410 vértices de agua producen una textura de 60 × 31, de 7.440 bytes. Si la publicación ya trae el lecho, se usa directamente. En caso contrario, el Worker del barro lo calcula con las posiciones confirmadas y su lector del terreno. En Node 20, para esta región y con el lector inicializado, la primera ejecución tardó 52,17 ms y la mediana de 14 repeticiones fue 12,03 ms. El coste durante el desplazamiento a regiones recién cargadas sigue pendiente de medición física. [Muestras de preparación](water/preparation.json)

En los tres pares el reloj está pausado durante la entrada. En un control adicional se reanudó la partida y el reloj confirmado avanzó de 533,50 a 534,65 s. Aparecieron variaciones de reflejo dentro del agua y se conservó la orilla suave. Esa imagen corresponde a otro instante. Quedan la intensidad y el detalle del reflejo en movimiento, el sedimento fino y el agua que forma parte de modelos instanciados. [Agua tras reanudar](water/resumed.png)

## Luz del cielo en el suelo y gradación del musgo

Al cargar el poblado con el reloj pausado, el suelo WebGPU aparecía verde intenso incluso donde WebGL mostraba un musgo gris verdoso. Marcamos los canales de los dos shaders sobre la geometría del juego. En las muestras diurnas de suelo cercano, la diferencia media del color base fue 0,028 rojo, 0,029 verde y 0,025 azul sobre 255. En los 32.957 píxeles que medían radiancia verde del cielo, WebGL daba 20,80 y WebGPU cero (radiancia dividida por cuatro y codificada en ocho bits). El panorama de 256 píxeles ya estaba admitido a 533,50 s. El fundido del agua empezaba a esa misma hora y el suelo multiplicaba toda la contribución por cero. [Diagnóstico WebGL](lighting/channels-gl.png) · [Diagnóstico WebGPU anterior](lighting/channels-gpu.png)

El material de tierra usa la radiancia media de los panoramas mientras espera su confirmación. Cuando el propietario confirma las texturas, tanto el terreno cercano como el horizonte muestrean la dirección reflejada y el nivel de mip que corresponde a la rugosidad. Las tres recargas en pausa se verificaron en NVIDIA. Una prueba de la recuperación de dispositivo comprueba que la contribución permanece provisional hasta restaurar la confirmación y sus texturas. El agua conserva su propio fundido. La segunda corrección recupera el tratamiento de Holly sobre el musgo. Mezcla el color lineal en un 25 % con su luminancia teñida, multiplica la intensidad de la normal por 0,8 y refuerza la sombra diurna antes de la curva fílmica. Ambos cambios usan las texturas y el programa de color del material. El shader de prueba mantiene las dos lecturas del entorno.

| Hora | Imagen anterior | Radiancia media | Media + Holly | Panorama confirmado + Holly | Suelo cercano, antes → final | Horizonte, antes → final |
|---|---:|---:|---:|---:|---:|---:|
| Día | 19,34 | 11,28 | 6,59 | 5,10 | 17,62 → 0,46 | 34,89 → 0,28 |
| Atardecer | 15,27 | 9,83 | 5,29 | 4,28 | 13,86 → 0,34 | 26,25 → 0,45 |
| Noche | 9,99 | 7,97 | 3,63 | 3,22 | 9,03 → 0,31 | 13,49 → 0,50 |

La tabla mide diferencia absoluta media RGB8 frente al mismo guardado WebGL, en Edge sobre GTX 1660 a 832 × 512. Las máscaras del suelo usan la intersección diurna de ambos motores y se reutilizan para las tres horas con cámara y población fijas. De día, el 94,09 % del error absoluto restante se encuentra fuera de ambas máscaras, que dejan fuera también los bordes de la geometría. El recorte deja ver la textura del musgo y la sombra proyectada bajo las palmeras. El azul del agua y las manchas de barro continúan distinguiéndose en la comparación. La tierra expuesta conserva una diferencia de ganancia nocturna en la rama toon. Este ensayo mide el aspecto al entrar en pausa. La evolución de los reflejos con la cámara y las luces en movimiento, y el coste de fotograma, requieren una medición aparte. Las columnas del panel muestran WebGL, WebGPU anterior y WebGPU integrado. Las filas corresponden al día, al atardecer y a la noche. [Comparación](lighting/comparison.jpg) · [Imágenes completas, máscaras, parámetros y métricas](lighting/measurements.json)

## Posición de las copas lejanas

La imagen lejana de cada palmera se coloca en el punto que define su atlas, con la escala y el giro de esa instancia. En la franja superior de 832 × 148 píxeles, el error medio RGB frente a WebGL bajó de 8,89 a 4,97 de día, de 7,29 a 3,91 al atardecer y de 5,33 a 2,53 de noche. Quedan diferencias en las frondas durante la transición entre malla e imagen. [Comparación de las tres horas](trees/atlas-anchor.webp) · [Mediciones y cámara](trees/atlas-anchor.json)

## Transición de las palmeras con la cámara

En la vista del poblado, el error medio de las palmeras frente a WebGL bajó de 7,32 a 4,65 de día, de 5,90 a 3,50 al atardecer y de 4,14 a 2,31 de noche. Cada par conserva partida, cámara y reloj. En otra vista a 75 m de altura, el error en los 26.363 píxeles estables modificados bajó de 16,86 a 10,67. Al aislar el interior de las copas representadas enteramente por el atlas en WebGL quedaron diferencias mayores hacia el horizonte. También se aprecian sombras más extensas en WebGPU desde arriba. [Tres horas](trees/atlas-distance.webp) · [Cámara elevada](trees/atlas-distance-high.webp) · [Máscara y medidas](trees/atlas-distance.json)

## Niebla en las copas distantes

La partida de Manglares aplica a las copas lejanas la curva de profundidad y la paleta atmosférica que ya usa el terreno. El color de la niebla interpola día y noche en espacio lineal y se mezcla con la copa tras la transferencia de pantalla. Un único color por superficie sigue el reloj confirmado.

En el interior opaco de las copas, 41.497 de 41.499 muestras quedaron a un nivel RGB de WebGL o menos en el peor canal. Las dos excepciones son nocturnas y la máxima diferencia fue de 19 niveles. El error medio de la escena completa queda en 1,87 / 1,48 / 1,15 niveles de día, al atardecer y de noche. Las sombras de palmera y las ondulaciones del agua aún se distinguen en la vista. [Tres horas](trees/atlas-fog.webp) · [Máscaras por hora](trees/atlas-fog-mask.png) · [Cuadros y mediciones](trees/atlas-fog.json)
