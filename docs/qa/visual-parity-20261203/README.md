# Paridad visual de Wild Guardians

## Qué recibe el jugador

El criterio de cierre acordado es la **paridad visual cercana**. En las partidas comparadas deben leerse igual el color, la silueta, el relieve, la luz y los efectos reconocibles. Se aceptan diferencias pequeñas, como píxeles aislados en un borde suavizado. Una media baja de toda la pantalla puede ocultar un sprite ausente, una sombra extensa o una casa demasiado oscura. Por eso se comprueba también el elemento visible en su propio recorte. Una vez alcanzada esa semejanza, las diferencias residuales se registran y el trabajo pasa al siguiente elemento.

La referencia de arte es el perfil aprobado de cada bioma en la rama `codex/guardian-3d-animation`. `main.js` construye la escena WebGL con `approvedVisuals`. `approvedVisualSearch(biome)` compone el perfil que usa el material. Un parámetro explícito `visualLab` puede sustituirlo por otra receta. Esto importa especialmente en los informes históricos donde «main» designa una revisión anterior a la selección artística. [Perfil aprobado](../../../src/rendering/approved-visual-profile.js) · [Comparativa histórica de 36 pares finales](../global-visual-lab/accepted-main-review-20261023/README.md)

Las capturas actuales entran por **Continuar**, con calidad media y el perfil de migración `VITE_PRESENTATION_BACKEND=webgpu-worker`, `VITE_WEBGPU_REMOTE_DRAW=true`, `VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE=true`. Los ajustes de este cambio están en los materiales que crea ese perfil. El usuario de la partida no tiene que añadir parámetros visuales. En particular, el campo de diagnóstico `ground.experimental` conserva su nombre histórico aun cuando el perfil integrado ha seleccionado ese proveedor. [Selección de capacidades](../../../src/app/webgpu-world-options.js) · [Creación de la escena](../../../src/rendering/webgpu-world-surface.js)

### Seis poblados de día · 4 de diciembre

Se volvió a abrir cada partida desde **Continuar** en ambos motores. Las doce aperturas usan calidad media, cámara fija y la misma hora diurna. Cada pareja conserva la semilla, el tiempo transcurrido y el guardado. En WebGPU se esperó a dos envíos de Draw con el horizonte y el conjunto solicitado de árboles lejanos estables. El panel conserva los píxeles a 832 × 512 por motor. La tercera columna multiplica la diferencia por cuatro para localizarla. [Seis pares a resolución original](scenes/day-six-20261204.webp) · [Guardados, cámaras, envíos y métricas](scenes/day-six-20261204.json)

| Vista diurna | Error RGB medio sobre 255 | Percentil 95 por canal | Qué se aprecia en la comparación |
|---|---:|---:|---|
| Desierto | 3,61 | 20 | La mayor diferencia aparecía en las dunas del fondo. Al integrar después la niebla, el error medio de este mismo encuadre bajó a **0,95**. [Comparación](terrain-sky/desert-dune-fog.webp) |
| Sabana | 2,67 | 16 | El poblado coincide en forma y luz. Resaltan el tejado de la casa de trabajo y el agua del fondo. |
| Gran Río | 3,28 | 18 | Se reconocen el desgaste del camino y las islas de hierba. Persisten diferencias de grano y de arbolado distante. |
| Manglares | 1,87 | 12 | El barro y el musgo se leen de forma parecida. Hay diferencias en el estanque y en algunas copas. |
| Gran Cañón | 3,66 | 16 | Al recuperar el reflejo en pausa, el error medio de esta vista bajó a **1,24**. [Comparación del cauce](terrain-sky/gran-canon-settled-opening.webp) |
| Volcanes | 2,20 | 12 | Se conservan las vetas de lava y el contraste de la ceniza. Las diferencias más intensas están en el fondo. |

En Sabana, Gran Río y Manglares, el rectángulo de 52 × 32 con mayor diferencia cae sobre la casa de trabajo. WebGPU usa la paleta del poblado por decisión artística. Se incluyó ese rectángulo en las métricas. Estas seis vistas describen el arranque en pausa. Las medidas del agua tras completarse el fundido de reflejos y las comparaciones de atardecer y noche figuran en las secciones de cada bioma.

## Menú, carga interactiva y Biblioteca

| Pantalla del jugador | Recorrido comprobado | Estado visual |
| --- | --- | --- |
| Santuario | Los dos perfiles de juego abrieron el mismo iframe desde el arranque normal. Edge obtuvo WebGL2 en los dos, con HDR, 85.356 triángulos, calidad equilibrada y el mismo encuadre. | Al fijar el reloj de dibujo a 4 s, la pantalla completa de 832 × 512 coincidió en los 425.984 píxeles. La medición cubre el menú en reposo. Quedan el desplazamiento al abrir una sección, la vista vertical y las opciones de calidad. [Captura WebGL](front-end/sanctuary-gl.webp) · [Captura del perfil WebGPU](front-end/sanctuary-gpu.webp) · [Cámara y resultados](front-end/sanctuary.json) |
| Jardín interactivo de carga | WebGL usa `LoadingDiorama`. El perfil WebGPU utiliza `WorkerLoadingDiorama` y dibuja con un segundo renderer en OffscreenCanvas. Comparten el crecimiento y la órbita. | Se recuperaron la tierra, la mesa entre bruma, el fondo nocturno y la altura de los maíces. La composición se comprobó también en vertical con una quinta planta sembrada durante la carga. [Suelo antes y después](front-end/garden-soil.webp) Se corrigió el área de siembra del Worker para respetar el encuadre de las plantas adultas: un clic proyectado sobre (3, 0) creaba una quinta planta donde WebGL rechazaba la colocación. Ahora los dos conservan las cuatro iniciales. Quedan el detalle del suelo y las sombras, la secuencia temporal de los destellos y la transición al juego. [Referencia artística del área](../global-visual-lab/loading-native-region-20261022/README.md) |
| Laboratorios de Cultivos, Bastión y Destrucción | Desde la Biblioteca del Santuario, los tres visores se abrieron, dibujaron en WebGL2 y volvieron a la biblioteca en ambos perfiles. Cada lienzo conservó sus dimensiones entre perfiles. | Se cotejaron las vistas iniciales. Cultivos abre con el terreno vacío, Bastión muestra el cercado y Destrucción la casa intacta. Faltan una planta adulta, las variantes de muro y el derrumbe a la misma edad. [Seis dibujos y tamaños de lienzo](front-end/library.json) · [Cultivos](front-end/lab-crops-gpu.webp) · [Bastión](front-end/lab-walls-gpu.webp) · [Destrucción](front-end/lab-destruction-gpu.webp) |
| Galería de cinemáticas | Sol comprobó desde Biblioteca en el perfil WebGPU las diez escenas bloqueadas sin guardados, dos desbloqueos en dos ranuras y la reproducción de los actos I y II. Borrar la única partida avanzada volvió a bloquear los actos. | La vuelta por botón y Escape conserva el foco, los guardados y el estado de campaña. El control de navegador usó movimiento reducido. Queda comparar la presentación gráfica durante la reproducción ordinaria en ambos perfiles. [Prueba de la galería](../../guardian/performance/cinematic-gallery-20261203.json) |

**Referencia inicial del jardín desde Continuar.** Se abrió el mismo guardado de Sabana en ambos perfiles. Se retuvo la carga para dibujar el jardín a un segundo, con progreso del 75 %, en horas diurna (100) y nocturna (400). Se ocultó el indicador de progreso para aislar la escena. Los cuatro maíces, sus fases de crecimiento, la posición y rotación de cámara y el campo de visión coincidieron. El Worker confirmó la primera escena visible. El suelo WebGPU pierde la textura aparente y las bases de los maíces quedan visibles. De día se dibuja una cadena montañosa nítida donde la referencia presenta una mesa envuelta en niebla. De noche el fondo WebGPU conserva más luz y relieve. El error medio RGB del cuadro de 832 × 512 es 37,98/255 de día y 51,55/255 de noche. Sigue pendiente atribuir cuánto corresponde a suelo, geometría, cielo y composición. Las cuatro imágenes se tomaron después de comprobar el área de siembra. [WebGL a la izquierda, WebGPU a la derecha](front-end/garden-comparison.webp) · [Guardado de partida](saves/sabana-fases.json.gz) · [Cámaras, plantas y métricas](front-end/garden.json)

**Tierra del jardín tras la corrección.** En el primer cuadro completo el mapa decodificado medía 1024 × 1024, pero el recurso WebGPU conservaba el tamaño de la imagen provisional, 1 × 1. Crear la textura a partir del atlas final corrigió su tamaño. El recorte de tierra seguía igual de oscuro. En el mismo material, la lectura directa del atlas mostró detalle mientras que la salida de albedo dio negro. El WGSL generado multiplicaba el atlas por (0, 0, 0) al interpretar un color de Three como vector. Darle el tipo TSL de color conserva el tinte original #a59b8d y la desaturación del atlas.

| Hora | Error RGB del recorte de tierra, antes → después (0–255) | Luminancia de pantalla WebGL / WebGPU corregido (0–255) | Error RGB de la escena, antes → después |
| --- | ---: | ---: | ---: |
| Día | 69,63 → 6,94 | 92,06 / 92,41 | 37,98 → 30,80 |
| Noche | 84,13 → 5,44 | 93,40 / 93,47 | 51,55 → 44,83 |

El recorte de 100 × 32 píxeles empieza en (310, 405), sobre la tierra del primer plano. Se cotejaron cámara, hora, progreso, edad e identidad de las cuatro plantas antes de medir sobre PNG. De día la diferencia media de luminancia entre píxeles horizontales vecinos pasó de 0,03 a 2,41, frente a 3,43 en WebGL. Sigue habiendo menos grano fino. En la escena completa destacan las bases circulares de los maíces, la cadena montañosa y el fondo nocturno más claro. [WebGL, WebGPU anterior y WebGPU corregido de izquierda a derecha](front-end/garden-soil.webp) · [Mediciones y tamaño físico del atlas en los tres controles](front-end/garden-soil.json)

**Mesa, cielo y raíces en la carga interactiva.** La receta aprobada de WebGL muestra una sola mesa del atlas de Sabana. Los dos perfiles comparten ahora su recorte, altura y orientación. WebGPU reproduce el filtrado de la textura con sesgo de 2,5 niveles, el fundido lateral y la desaparición de la mesa al anochecer. Los tres arcos del experimento anterior se conservan en su variante WebGL.

La prueba intermedia recuperó la silueta y mantuvo un fondo demasiado claro. El cielo y la niebla ya producían RGB de pantalla, como los shaders originales. El renderizador de carga añadía la transferencia de salida sRGB después de mezclar las capas. Ahora el cielo y la niebla llegan directamente a la composición y el suelo, los maíces, la mesa y los destellos convierten su resultado lineal antes de mezclarse. El jardín adopta también la altura de siembra original: los maíces nacen en y=0 y el suelo visual cubre sus bases a 0,09 m. El muestreo de terreno de los cultivos de la partida conserva su recorrido.

| Horario del guardado de Sabana | Franja de horizonte (832 × 170), antes → después | Cuadro completo (832 × 512), antes → después |
| --- | ---: | ---: |
| Día | 38,07 → 0,048 | 30,80 → 3,16 |
| Noche | 56,47 → 0,0007 | 44,83 → 5,38 |

Error absoluto medio RGB sobre 255. La columna «antes» parte del suelo ya recuperado. En el recorte central de los cuatro maíces, bajar las raíces en el último control redujo el error de 16,88 a 6,55 de día y de 14,86 a 7,35 de noche. Siguen visibles diferencias en las sombras al pie de las plantas y en la textura fina de la tierra. [WebGL, WebGPU anterior y WebGPU final](front-end/garden-horizon.webp) · [Mediciones de los tres cambios por separado](front-end/garden-horizon.json)

Se abrió la misma partida desde el menú en un viewport de escritorio de 390 × 844. Tras cinco segundos de órbita se sembró con un clic real cerca de (−2,5, −2,5). Ambos renderizadores dibujaron la quinta planta a la misma altura de cámara de 4,495 m, con el mismo crecimiento y encuadre. El error del cuadro completo fue 3,50 de día y 3,66 de noche. En un ensayo aparte se cambió el viewport después de entrar en la carga retenida: ambos conservaron la cámara horizontal. Las cifras de esta fila corresponden al arranque directamente en vertical. [WebGL y WebGPU en vertical](front-end/garden-portrait.webp) · [Puntero, cámaras, plantas y métricas](front-end/garden-portrait.json)

## Murallas en Desierto

En la recarga diurna de Desierto, el shader WebGL de las zarzas aplica `africanToon4` al albedo, con bandas de luz, reflexión del cielo y contorno. El material WebGPU entregaba la iluminación estándar al efecto de bendición y el canvas recibía su salida lineal. La ruta ordinaria ahora usa la receta artística con la luz, el cielo y la sombra de la escena, suma la bendición y la selección en espacio lineal y aplica después la transferencia de pantalla. Se conserva el atlas progresivo de la muralla. [WebGL, WebGPU anterior y WebGPU corregido, de arriba abajo](walls/comparison.jpg)

Con la cámara y el guardado alineados a t=100, se marcaron las murallas en ambos motores conservando la profundidad. En 7.687 píxeles interiores comunes, el error medio RGB bajó de 52,40 a 6,50 sobre 255. La luminancia media lineal subió de 0,00570 a 0,06187 frente a 0,07098 en WebGL. El cuadro 201 de WebGPU tenía las 116 piezas y el atlas final cargado. Quedan por contrastar la diferencia residual, otras familias de muro, la noche y la bendición activa. [Mediciones](walls/measurements.json) · [Máscara WebGL](walls/webgl-mask.webp) · [Máscara WebGPU](walls/webgpu-mask.webp)

## Sombras solares en la piel, las murallas y la arena

El mapa solar WebGL interpola las comparaciones de profundidad entre texeles. WebGPU ya usaba las nueve muestras del perfil, pero elegía el texel más cercano en cada una. El filtro solar ordinario ahora usa interpolación lineal. Se compararon el mismo guardado, cámara, extensión del terreno cercano y hora desde Continuar, con dos envíos de Draw estables. En Sabana de día el error medio RGB sobre los píxeles que cambiaron en las sombras de dos casas bajó de 8,00 a 4,47 y de 7,41 a 3,95 sobre 255. En el cuadro completo bajó de 1,99 a 1,81 de día, de 1,67 a 1,55 al atardecer y de 1,06 a 1,01 de noche. En Gran Río de día pasó de 2,19 a 2,06. En esa captura, el estanque de Sabana presentaba una diferencia local de 14,33 niveles de día. La lámina muestra los recortes de las dos casas en WebGL, WebGPU anterior y WebGPU con el filtro lineal, de izquierda a derecha. [Recortes de sombras](terrain-sky/solar-sampler.webp) · [Mediciones, guardados y cámaras](terrain-sky/solar-sampler.json)

El mismo poblado de Gran Río se comparó también al atardecer y de noche. Las tres parejas conservan el encuadre y los límites de las 25 regiones cercanas, con 168 regiones de árboles lejanos admitidas en WebGPU. El error RGB medio sobre 255 es 2,06 de día, 1,55 al atardecer y 1,01 de noche. Las viviendas, el cauce y las sombras se leen de forma parecida en el encuadre. El recorte de mayor diferencia incluye la defensa cortada por la esquina inferior derecha. [Lámina de las tres horas](scenes/gran-rio-matched-20261204.webp) · [Cámaras, guardado, regiones y medidas](scenes/gran-rio-matched-20261204.json)

En Desierto, el guardado de refugio de la semilla 712 conserva las 25 regiones cercanas y las 170 regiones de árboles lejanos en los tres pares. El error RGB medio sobre 255 es **1,44** de día, **1,36** al atardecer y **1,11** de noche. Las dunas lejanas mantienen su mezcla atmosférica. El recorte de mayor diferencia cae en el borde derecho, donde se proyecta el centro dañado de 185 HP. La partida, la cámara y el reloj están alineados. La causa del aspecto del centro en ese recorte sigue por aislar. [Lámina de las tres horas](scenes/desierto-matched-20261204.webp) · [Guardado, límites y envíos](scenes/desierto-matched-20261204.json)

En Volcanes, el mismo encuadre del poblado desde Continuar conserva 25 regiones cercanas y 168 de árboles lejanos. El error RGB medio sobre 255 es **1,31** de día, **1,12** al atardecer y **0,84** de noche. Las diferencias más intensas se concentran en los contornos de la lava visible en el borde superior y alrededor de una poza en esa misma franja. Con estas tres parejas quedan registradas las 18 vistas fijas de los seis biomas. La matriz califica esos encuadres con la partida pausada. [Lámina de las tres horas](scenes/volcanes-matched-20261204.webp) · [Guardado, límites y envíos](scenes/volcanes-matched-20261204.json)

En Manglares, las tres parejas conservan el encuadre, las 25 regiones cercanas y las 168 regiones de árboles lejanos admitidas. El error RGB medio sobre 255 es 1,56 de día, 1,18 al atardecer y 0,78 de noche. El cauce y la silueta de las viviendas coinciden de cerca en este encuadre. El panel de diferencias resalta los contornos de las sombras sobre la hierba y la defensa en la esquina inferior derecha. [Lámina de las tres horas](scenes/manglares-matched-20261204.webp) · [Cámaras, guardado, regiones y medidas](scenes/manglares-matched-20261204.json)

En Gran Cañón, las tres parejas conservan las 25 regiones cercanas y las 168 de árboles lejanos. El error RGB medio sobre 255 es 0,74 de día, 0,72 al atardecer y 0,58 de noche. Alrededor del poblado se conserva el contorno del cauce y la sombra diurna en la pared. El meandro lejano concentra la diferencia mayor. En la esquina superior derecha, un recorte de 52 × 32 llega a 35,91 de noche. [Lámina de las tres horas](scenes/gran-canon-matched-20261204.webp) · [Cámaras, guardado, regiones y medidas](scenes/gran-canon-matched-20261204.json)

**Niebla del río lejano de Gran Cañón.** El terreno ya se mezclaba con el color atmosférico entre 90 y 480 m de profundidad de cámara. WebGPU omitía esa mezcla en el agua. Al desactivar solo la niebla de la lámina del horizonte en WebGL, los píxeles opacos afectados quedaron a menos de 0,01 niveles del agua WebGPU anterior en las tres horas. Reactivarla reprodujo exactamente los píxeles de agua opaca. Con la corrección, el error medio de toda la máscara opaca del río lejano baja de **2,80 a 0,06** de día, de **2,17 a 0,06** al atardecer y de **1,79 a 0,04** de noche sobre 255. La lámina muestra WebGL, WebGL sin niebla en el río, WebGPU anterior y WebGPU corregido. [Comparación del cauce](terrain-sky/gran-canon-distant-water-fog.webp) · [Máscaras, cámaras y medidas](terrain-sky/gran-canon-distant-water-fog.json)

La diferencia restante en la esquina superior derecha correspondía al fondo montañoso decorativo. En 1.278 píxeles del recorte al atardecer, el error bajó de 39,01 a 0,31 al ocultar únicamente esa malla en WebGL. [Control del fondo](terrain-sky/gran-canon-distant-backdrop-control.webp)

**Fondo montañoso de Gran Cañón.** El horizonte WebGPU admite el atlas artístico y los arcos de WebGL con la altura del primer poblado consultada por el Worker de terreno. El vértice usa la posición de la cámara del dibujo y una referencia fija derivada del centro original del poblado. La malla conserva el tinte según la hora, el umbral de transparencia y la mezcla atmosférica más intensa en la base. Se incorpora después de admitir su textura y su pipeline. En el recorte de 52 × 32 detrás del recodo, el error RGB sobre 255 baja de **13,29 a 0,21** de día, **30,13 a 0,22** al atardecer y **35,55 a 0,15** de noche. Las tres parejas conservaron la cámara, la partida pausada, las 25 regiones cercanas y las 168 regiones de árboles lejanos. [Recortes antes y después](terrain-sky/gran-canon-distant-backdrop.webp) · [Mediciones y envíos](terrain-sky/gran-canon-distant-backdrop.json)

Al desplazar la cámara 8 m al oeste y regresar al atardecer, Draw confirmó las versiones 45, 61 y 77 que envió el cliente. El recorte de 132 × 76 reprodujo exactamente los píxeles de inicio de cada motor al regresar. El recorrido conserva el rectángulo de las regiones cercanas. Pasaron 218 pruebas seleccionadas y la compilación empaquetada incluyó el atlas de 826.140 bytes.

En el primer plano de Kofi durante la cosecha, los mismos puntos del atlas daban prácticamente el mismo albedo y las normales de la cara diferían de media en 1,15°. La piel mostraba bandas oscuras donde el mapa de sombras confundía la pendiente de la propia cara con un obstáculo. El filtro solar WebGPU comparaba 17 muestras con una sola profundidad del receptor. El filtro del perfil WebGL calcula cuánto cambia la profundidad de la superficie hasta cada muestra. La luz direccional de la partida WebGPU aplica ahora ese cálculo al mapa que ya comparten el terreno, los materiales y el agua. Conserva el fundido en el borde y utiliza nueve comparaciones por fragmento. El efecto sobre el tiempo de GPU queda sin medir. [Filtro WebGL de origen](../../../src/rendering/native-shadow-source.js) · [Implementación WebGPU](../../../src/rendering/webgpu-native-shadow-filter.js)

| Medida en partida | WebGL | WebGPU anterior | WebGPU actual |
| --- | ---: | ---: | ---: |
| Luz solar visible en la cara del trabajador | 98,46 % | 56,92 % | 89,57 % |
| Luminancia lineal final de la cara | 0,06066 | 0,05624 | 0,06062 |
| Luz solar visible en el material del cuerpo | 93,99 % | 42,51 % | 83,54 % |
| Luminancia lineal final del cuerpo | 0,16353 | 0,14750 | 0,15594 |
| Luminancia lineal en la muralla de Desierto | 0,07098 | 0,06187 | 0,06866 |

La recarga del guardado de cosecha usa el mismo trabajador, instante y cámara con campo de visión de 18°. Como la postura difiere, se identificaron por material y coordenada UV las zonas del atlas visibles en ambas imágenes. Se incluyeron las celdas de una cuadrícula UV de 32 × 32 con al menos tres píxeles interiores por motor y se ponderó cada celda por el menor de ambos recuentos. La comparación cubre 119 celdas de la cara y 156 del cuerpo. En la cara, la luminancia del albedo es 0,09028 en WebGL y 0,09045 en WebGPU. Los trípticos muestran WebGL, WebGPU anterior y WebGPU actual de izquierda a derecha. [Aspecto en primer plano](shadows/worker.webp) · [Visibilidad solar](shadows/visibility.webp) · [Color base](shadows/albedo.webp) · [Normales](shadows/normal.webp) · [Coordenadas del atlas](shadows/uv.webp)

En la segunda partida, la muralla de Desierto mejora de 6,50 a 4,75 de error RGB sobre 255 en sus 7.687 píxeles interiores. En 348.668 píxeles comunes de arena, el error medio de visibilidad solar baja de 0,01335 a 0,01161 y la intersección sobre unión de las sombras por debajo de media luz sube de 0,895 a 0,901. Aún hay sombras demasiado cerradas y diferencias en la penumbra. El pase WebGL también desplaza la profundidad de los objetos que proyectan sombra. Queda por aislar su contribución. [Poblado](shadows/village.webp) · [Sombra arrojada sobre la arena, de verde en sombra a amarillo al sol](shadows/ground-visibility.webp)

En el encuadre original de cosecha, la luminancia de la silueta común mejora de 0,06060 a 0,06419, frente a 0,08812 en WebGL. El error RGB de toda la silueta pasa de 28,63 a 28,75. La postura y altura de la cabeza siguen visiblemente distintas. En el facóquero del estuario, el error baja de 8,59 a 7,75 sobre 25.710 píxeles interiores. Estos pares verifican dos personajes en sus estados guardados. Quedan pendientes otras poses, iluminaciones y especies. [Trabajador completo](shadows/worker-scene.webp) · [Facóquero](shadows/warthog-scene.webp) · [Mediciones](shadows/measurements.json) · [Cámaras, guardados y cuadros](shadows/captures.json) · [Recalcular los paneles de piel y arena](../../../tools/experiments/compare_visual_receiver_shadow.mjs)

## Trabajador de cosecha, cultivo e hiena

En Desierto, el trabajador y el mijo maduro quedaron en el mismo encuadre. En WebGL, los materiales opacos pasan por `africanToon4`. La ruta WebGPU aplicaba el sombreado estándar. Además, Three r180 descuenta la fracción metálica del albedo difuso antes de evaluar la salida del material. En el cuerpo del trabajador joven, la fuente WebGL declara metalicidad 1 y la gradación ilustrada utiliza el albedo completo. El material WebGPU ahora toma ese albedo del mismo mapa progresivo y de los colores de vértice, recupera los niveles de luz y el contorno del perfil y conserva el tratamiento mate de los materiales que lo declaran. El cultivo añade la emisión de la bendición antes de la transferencia de pantalla. La hiena ya tenía su propio sombreado de pelaje. Se corrigieron la salida para el canvas directo y el muestreo del cielo compartido.

| Partida y sujeto | Píxeles interiores comunes | Error RGB antes → después (0–255) | Luminancia WebGL | Luminancia WebGPU antes → después |
| --- | ---: | ---: | ---: | ---: |
| Desierto, trabajador joven en cosecha | 3.198 | 57,36 → 30,66 | 0,08812 | 0,00886 → 0,05832 |
| Desierto, mijo | 4.002 | 51,79 → 8,93 | 0,07832 | 0,00656 → 0,06826 |
| Sabana de noche, hiena en ataque | 15.162 | 24,59 → 15,13 | 0,03057 | 0,00671 → 0,03009 |

Los trípticos muestran, de izquierda a derecha, WebGL, WebGPU anterior y WebGPU con la corrección. La máscara conserva únicamente los píxeles de ambas siluetas cuyos cuatro vecinos también son interiores. Se comparó a la misma cámara y hora en cada par. Las diferencias de pose y de oclusión dentro de las máscaras contribuyen al error. El trabajador sigue algo más oscuro y su cabeza queda a distinta altura en pantalla. El mijo conserva diferencias en la base y en las hojas. En la hiena se recupera el brillo medio nocturno y persisten diferencias en la melena. [Trabajador](subjects/worker.webp) · [Mijo](subjects/crop.webp) · [Hiena](subjects/hyena.webp)

Ambas partidas se abrieron con **Continuar**. El guardado de cosecha acredita un trabajador en Harvest15 y contiene dos plantas de la misma especie en las etapas 25 y 29 del lote. La planta de la etapa 29 se había fijado madura en la prueba de cosecha. El guardado de Sabana contiene el ataque 75 en curso. Para la captura WebGPU de la hiena, el arnés dejó suspendida la activación del reloj tras la adquisición normal del ataque. Los envíos anterior y posterior acreditan el mismo cuerpo 1, ticket 2, clip 1 y tiempo 1096,67558. Esta comparación califica el material en esa pose. El facóquero de Gran Cañón quedó fuera del par por rechazo del lote de simulación al introducir la pausa de captura, tanto en la referencia WebGPU anterior como en el candidato. Un arranque del control de mijo agotó el plazo de preparación del recurso; el mismo recorrido se completó al repetirlo. La causa de ese plazo sigue abierta.

El coste temporal de los materiales sigue sin aislar. El nuevo sombreado de cultivos y trabajadores toma dos muestras del cielo de la escena. El de la hiena ya muestreaba los dos panoramas. Los pares están a calidad media. Quedan por medir otros trabajadores y animales, las especies de cultivo en crecimiento, las transiciones, la noche civil y el movimiento con sombras. Las mediciones se pueden recalcular desde los recortes y máscaras sin navegador con `node tools/experiments/compare_visual_subjects.mjs`. [Condiciones, guardados y recibos de Draw](subjects/measurements.json)

### Facóquero del estuario

En la primera noche de Manglares se guardó una partida durante el golpe 9 del facóquero. Desde Continuar se comparó el mismo cuerpo y el mismo instante, a 0,40 s de iniciarse el clip. En los 25.710 píxeles interiores comunes del animal, el error medio RGB bajó de 21,64 a 9,52 sobre 255 con el material de animales de `5a360f82b`. La luminancia media lineal pasó de 0,00320 a 0,01559. La referencia WebGL dio 0,01835. El tríptico muestra WebGL, WebGPU anterior y WebGPU con esa corrección. La medición excluye el edificio del fondo y la señal del ataque en el suelo. [Comparación del animal](subjects/warthog/warthog.webp) · [Guardado, cámara y envíos de Draw](subjects/warthog/measurements.json)

### Franjas blancas en la crin durante el ataque

Los dos animales tenían una franja clara en la crin. La máscara que distingue cuerpo, crin, boca y párpados situó los 101 píxeles brillantes del facóquero en el material `Mane repairs`. La referencia glTF le asigna un marrón oscuro, sin textura. La réplica que usa la animación precalculada copiaba los nodos de Three r180 pero volvía al blanco y a la rugosidad de fábrica. El dueño de esa réplica usa ahora la misma copia de propiedades de superficie que las rutas de movimiento y los portones. También se recuperó la asignación del color de vértice por primitiva en materiales sin textura. Un control intermedio con solo ese segundo cambio conservaba exactamente los 101 píxeles brillantes. [Máscara del facóquero](subjects/actor-surfaces/warthog-materials.webp) · [Máscara de la hiena](subjects/actor-surfaces/hyena-materials.webp)

| Recorte en la partida nocturna | Píxeles sólidos de crin | Error RGB en la crin, antes → después (0–255) | Error RGB en todo el interior del animal, antes → después |
| --- | ---: | ---: | ---: |
| Facóquero del estuario, golpe 9 | 101 | 181,05 → 6,55 | 9,52 → 8,59 |
| Hiena de Sabana, golpe 75 | 117 | 156,01 → 15,44 | 15,13 → 13,27 |

Tras la corrección ningún píxel sólido de ambos materiales de crin alcanza 170 en los tres canales, igual que en los recortes WebGL. El pelo del cuerpo sigue algo oscuro. En el facóquero los 25.537 píxeles del material principal dan una luminancia media de 0,01292 frente a 0,01843. El promedio de todo el animal antes de reparar la crin incluía píxeles blancos que disimulaban esta diferencia. Los trípticos muestran la referencia, la primera corrección de color y la copia de superficie corregida. Los recortes conservan las oclusiones interiores y las diferencias de pose. [Facóquero](subjects/actor-surfaces/warthog.webp) · [Hiena](subjects/actor-surfaces/hyena.webp) · [Mediciones, colores de identificación y envíos](subjects/actor-surfaces/measurements.json)

En la cosecha diurna del trabajador joven, el mismo encuadre pasó de 30,66 a 28,63 de error RGB en 3.198 píxeles. La luminancia media pasó de 0,05832 a 0,06060, frente a 0,08812 en WebGL. Entre las dos tomas también cambió el material del cultivo de esta escena. Quedan por separar postura, sombra y material de la piel antes de dar por recuperado el brillo del trabajador. [Comparación del trabajador](subjects/actor-surfaces/worker.webp)

### Relieve de los cultivos durante el crecimiento

El material de cultivos de WebGPU entregaba una normal local como normal final del fragmento. Así se perdían el cambio de espacio de la cámara y el detalle del atlas normal. El material ordinario ahora deforma la normal junto al vértice, como hace `crop-batch.js` en WebGL. Three aplica después la transformación de instancia y el mapa normal con escala 0,48. Se conserva el programa de crecimiento, el viento y la geometría de cada fase. En el brote de dos segundos, antes de esta corrección ya coincidían 3.227 de los 3.245 píxeles de la unión de las siluetas (99,45 %). [Siluetas y guardado del brote](subjects/crop-normals/sprout-contours.json)

| Mijo de Desierto, desde Continuar | Píxeles interiores comunes | Error RGB antes → después (0–255) | Luminancia WebGL | Luminancia WebGPU antes → después |
| --- | ---: | ---: | ---: | ---: |
| Joven, 9,40 s | 3.636 | 8,78 → 5,39 | 0,08533 | 0,07072 → 0,07546 |
| Cambio de modelo, 32,35 s | 3.907 | 8,71 → 5,48 | 0,08522 | 0,07391 → 0,07569 |
| Encuadre de cosecha con mijo maduro | 4.002 | 8,93 → 6,86 | 0,07832 | 0,06826 → 0,06672 |

Los trípticos muestran WebGL, WebGPU tras la primera corrección de color y WebGPU con el relieve recuperado. Se distingue mejor la tierra granulada alrededor del tallo y el dibujo de las hojas. El mijo maduro continúa algo más oscuro en promedio. En esa toma también difieren la postura del trabajador y las oclusiones. Durante la transición de 32,35 s, la referencia dibujó el material del puente con su atlas normal de 1.024 píxeles. En ambas versiones de WebGPU se exigieron dos envíos sucesivos con el mismo puente 20 activo y sin ninguna etapa estática. Se usa una máscara de material por motor en cada encuadre. Los tres pares son diurnos. [Mijo joven](subjects/crop-normals/young.webp) · [Cambio de modelo](subjects/crop-normals/bridge.webp) · [Cosecha](subjects/crop-normals/harvest.webp)

El material vuelve a muestrear el mapa normal en el fragmento. Usa la textura que ya poseía cada lote y los mismos pases de color y sombra. Quedan sin medir el coste GPU aislado y el resultado nocturno. Las cifras se reproducen con `node tools/experiments/compare_visual_subjects.mjs docs/qa/visual-parity-20261203/subjects/crop-normals`. [Condiciones, guardados y envíos](subjects/crop-normals/measurements.json)

## Guardián, despertares y magias

| Componente | Referencia que se cotejará en partida | Comprobación pendiente |
| --- | --- | --- |
| Guardián | Modelo, materiales y pose de invocación | Guía diurna comprobada. En un despertar nocturno se cotejaron el borde del revelado, el cuerpo y su disolución en cuatro fases. Quedan la invocación de las otras magias y el contacto con sus blancos. |
| Despertares | Ritual, filamentos, raíces y revelado del objetivo | Verificados el giro, los 24 huesos de viento y la luz de filamentos y motas a 0,40, 1,00 y 2,05 s en un mijo de Desierto. El cuerpo y las hojas se compararon también de noche. Las raíces persistentes y las auras del mijo de Desierto quedaron a menos de un nivel RGB de media en las dos distancias. El resplandor de pantalla del mijo coincide a ambas distancias. Las raíces persistentes están integradas y contrastadas en los seis biomas. Se corrigió también el moteado de las hojas del plátano justo al revelar la bendición. La secuencia viva de la muralla de Desierto verifica el pulso y el crecimiento de las raíces. Queda la oclusión de las hojas del ritual. |
| Partículas y VFX de las magias | Emisores de mano, recorrido, impacto y efecto persistente de cada magia disponible | Alinear el evento y su edad en los dos motores. Comparar color, brillo, tamaño, densidad y fundido de las partículas en secuencia, con fondos claros y oscuros. Registrar las fases que todavía carezcan de un equivalente ordinario. |

**Guía diurna en Desierto.** La madera, las cuentas y las placas del tocado estaban mucho más oscuras en WebGPU. El modelo lleva un atlas de metalicidad variable. WebGL ilumina el albedo completo y convierte a sRGB después de sumar el brillo espiritual. WebGPU partía del difuso reducido por la metalicidad, iluminaba desde otra dirección y enviaba el resultado lineal al canvas directo. Ahora comparte el albedo de personaje, la dirección solar y el valor día/noche del mundo. En la salida directa aplica la transferencia sRGB después de componer el brillo. En una salida que ya hace esa conversión la delega en Three. Se mantienen los mismos recursos de modelo y pases de dibujo. El coste temporal aislado está pendiente.

Desde **Continuar** se usó la partida de cosecha a t=19,40 s, calidad media. El arnés activó la guía sobre su trabajador, conservó la colocación calculada por el planificador WebGL y fijó un segundo de animación en ambos motores. La partida guardada ya había terminado el tutorial. Se usó el controlador de guía como control del material, con el modelo admitido y visible en Draw. Dos máscaras de identificación aíslan el interior dibujado en ambos motores. En 25.860 píxeles, el error medio RGB baja de **47,38 a 1,61** sobre 255. La luminancia lineal pasa de **0,06652 a 0,16875**, frente a **0,16822** en WebGL. El tríptico muestra WebGL, WebGPU anterior y WebGPU corregido. Se puede recalcular con `node tools/experiments/compare_visual_subjects.mjs docs/qa/visual-parity-20261203/subjects/guardian`. [Comparación en partida](subjects/guardian/guide.webp) · [Máscaras](subjects/guardian/guide-masks.webp) · [Guardado, cámara, cuadros y medición](subjects/guardian/measurements.json)

El perfil WebGL usado en esta captura dibujó las cuatro mallas visibles sin el atributo opcional de oclusión ambiental. El catálogo del laboratorio conserva una cobertura geométrica del guardián de 17.733 bytes para probar por separado. Los filamentos, las partículas y la luz que las magias añaden al fondo tienen materiales y mezclas propios. Su comparación requiere recortes alineados por edad del evento y una secuencia en movimiento. [Invocación](../../../src/rendering/guardian-summons.js) · [Ritual](../../../src/rendering/guardian-ritual.js) · [Material del guardián en WebGPU](../../../src/rendering/webgpu-guardian-material.js) · [Efectos de despertar en WebGPU](../../../src/rendering/webgpu-blessing-vfx.js)

Al continuar en Desierto, el diálogo «No confundas silencio con paz» podía aparecer mientras el Worker del avatar aún cargaba. En la preimagen el canvas seguía vacío en la observación a 1,5 s. Al preparar el avatar durante el jardín de carga, el Worker ya había dibujado el modelo al aparecer ese mismo diálogo. El contraste usa el recorrido ordinario a 1280 × 788, con 51 pruebas de carga, ciclo de vida y narración. [Muestras del arranque](subjects/guardian/tutorial-avatar-startup-20261205.json)

### Despertar confirmado sobre un cultivo

Se cargó la misma partida de Desierto por Continuar a t=19,40. El control preparó una carga de despertar al 100 % y bendijo el mijo joven `plant-900098` mediante el comando de Game en WebGL y el puerto Hosted en WebGPU. Se fijaron el origen y el contacto seleccionados por WebGL, el encuadre y la edad visual. La comparación evalúa el ritual después de la confirmación. La elección ordinaria de la posición provisional y el paso del tiempo durante un gesto del jugador quedan fuera de esta medición.

Antes, WebGPU orientaba el guardián hacia un punto fijo a diez metros y entregaba una lista vacía al animar el manto. Ahora Surface pasa la cámara de dibujo al ritual y el modelo comparte con WebGL las ligaduras de viento de sus 24 huesos de tela y adornos. A la misma edad de 1 s el giro al oeste y al este dio −68,20° y +68,20° en ambos motores. El control anterior quedó a 0° en ambos encuadres. Draw presentó los cuadros 56, 67 y 78 con tres versiones de cámara distintas. El error RGB medio sobre un recorte fijo de 160 × 204 píxeles bajó de 26,13 a 1,52 al oeste y de 24,46 a 3,17 al este. En el pulso a 2,05 s pasó de 25,62 a 2,85. El recorte incluye el cuerpo, los efectos y parte del fondo. La imagen muestra WebGL, WebGPU con la cámara y el viento anteriores reproducidos por la sonda, y WebGPU corregido, de arriba abajo. [Escenas completas](subjects/guardian/ritual/orbit.webp) · [Recortes sin pérdida](subjects/guardian/ritual/orbit-crops.webp) · [Poses, confirmaciones y envíos](subjects/guardian/ritual/pose.json)

Se midió también la luz que añaden los tres filamentos y las 96 motas al cuadro. Para cada edad y motor se ocultó un solo pase manteniendo la bendición, cámara y pose. Se restaron los cuadros en un recorte de 345 × 345 píxeles y se sumó la diferencia de luminancia lineal donde al menos un canal aumentó en cinco códigos de 8 bits. Una segunda captura con ambos pases activos acota la deriva del fondo. Su mayor diferencia integrada fue 1,01, frente a señales entre 443 y 2.921. En esta escena los filamentos conservan su intensidad y su color turquesa durante la concentración y el pulso.

| Edad del ritual | Luz de filamentos WebGL / WebGPU | Luz de motas WebGL / WebGPU |
| --- | ---: | ---: |
| 0,40 s | 2.920,4 / 2.919,7 | 1.048,3 / 1.044,8 |
| 1,00 s | 1.752,3 / 1.745,6 | 447,6 / 442,7 |
| 2,05 s | 1.135,7 / 1.142,0 | 811,3 / 813,9 |

La cobertura a 1 s todavía difiere. Sobre el umbral medido aparecen 6.548 / 6.198 píxeles de filamentos y 3.277 / 3.040 de motas. La lámina de diferencias amplifica por tres los canales positivos. De arriba abajo muestra filamentos y motas WebGL, seguidos de los mismos pases WebGPU. Quedan por contrastar el recorrido de las hojas ante obstáculos, el tamaño según el cultivo, el revelado del objetivo bendecido, la disolución desde 2,35 s y los efectos individuales de las cuatro magias. En este mijo la altura usada por WebGL fue 0,641 m y WebGPU usó 1 m. [Contribuciones por pase](subjects/guardian/ritual/vortex-delta.webp) · [Mediciones de brillo, color y cobertura](subjects/guardian/ritual/vortex.json) · [Trayectoria de referencia](../../../src/rendering/guardian-ritual-path.js)

**Tamaño de las hojas y del pulso en Gran Río.** La misma prueba se llevó al plátano `plant-3` de la partida nocturna a t=370,50. El dueño de cultivos de WebGPU proporciona ahora la altura de los modelos admitidos a la presentación del despertar. Se conserva la primera altura disponible durante la animación y al restaurar un ritual confirmado. En ambos motores la planta midió 1,407045 m y el radio inicial del anillo fue 0,844227 m. Antes el radio quedaba en el mínimo de 0,80 m. El error máximo de posición de las 48 hojas a 1,14 s bajó de 4,42 cm a cero a la precisión de las matrices de instancia. En la fase del pulso, el contorno turquesa pasó de 138 × 63 a **146 × 67 píxeles**, las mismas dimensiones que en WebGL. [Recorte del pulso WebGL, WebGPU anterior y WebGPU actual](subjects/guardian/ritual/river-pulse.webp)

La lámina nocturna compara la órbita a 1,14 s, el pulso a 2,05 s y la disolución a 2,46 s. Se conservó la colocación calculada por WebGL y el trayecto entre guardián y planta estaba despejado. El giro, la escala y las hojas ya se pueden comparar sobre el mismo trayecto. Quedan la ruta que requiere rodear obstáculos, el revelado del cultivo con su reloj ordinario y el brillo durante toda la disolución. En este encuadre también difieren la cobertura aparente y el tono de la hierba alrededor del plátano. [Escenas comparadas](subjects/guardian/ritual/river-height.webp) · [Mediciones, cámara y criterio de recorte](subjects/guardian/ritual/river-height.json)

Para el aspecto y el ritmo del despertar se conservaron catorce capturas WebGL y un vídeo de seis segundos con la transformación y la desaparición. El informe de entrega también cotejó las variantes de cultivos y murallas con las imágenes artísticas. Estas referencias permiten elegir las fases del efecto para la próxima captura alineada desde partida. [Perfil WebGL verificado](../despertares/README.md) · [Secuencia de referencia](../despertares/look-final/awakening-motion.webm) · [Comparación artística](../despertares/delivery-report.md)

**Revelado y disolución nocturnos en Desierto.** Desde Continuar se confirmó el despertar del mismo mijo a la hora nocturna 400, con el origen y contacto de la referencia. Para comparar la animación se fijó su edad visual y se fotografió cada fase con y sin el cuerpo del guardián. La coincidencia de cobertura es la intersección dividida por la unión de los píxeles en los que ocultarlo cambia al menos seis niveles RGB. El error compara el color final en esa unión. La repetición de cada toma con el cuerpo visible permitió excluir los píxeles inestables.

| Edad | Fase | Coincidencia de cobertura | Error RGB medio sobre 255 |
|---:|---|---:|---:|
| 0,24 s | Aparición del borde luminoso | 99,45 % | 1,37 |
| 1,00 s | Guardián visible entre las hojas | 98,79 % | 1,64 |
| 2,52 s | Disolución desde la base | 99,09 % | 1,40 |
| 2,68 s | Últimos fragmentos | 97,46 % | 2,18 |

Las hojas turquesas tenían un color distinto aunque el mismo modelo salía de las manos. El lienzo directo de WebGPU mostraba el tinte lineal del material sin la transferencia sRGB que aplica WebGL. El preparador ahora convierte una sola vez el color constante de estas hojas al crear el ritual para ese destino. Sobre 3.922 píxeles visibles en las tres tomas, el error medio RGB baja de 31,72 a 4,90. En los 2.723 píxeles del interior con el color de referencia baja de 30,79 a 0,24. Se conservan diferencias de borde y superposición. La secuencia cubre cuatro edades de un despertar confirmado en Desierto. [Hojas antes y después](subjects/guardian/ritual/night-leaves.webp) · [Cuatro fases, WebGL arriba y WebGPU debajo](subjects/guardian/ritual/night-dissolve.webp) · [Guardado, cámaras, envíos y máscaras medidas](subjects/guardian/ritual/night-dissolve.json)

**Cultivo después del despertar.** Se abrió el mismo guardado de Desierto por Continuar a t=19,40 con el mijo joven ya bendecido. Los dos motores presentaron el mismo origen, la misma altura de planta (0,6411 m), 16 chispas y tres auras. Se aisló la contribución de cada capa ocultándola con el reloj detenido. El material WebGPU usa ahora el diámetro en píxeles de la referencia a la profundidad de cada partícula y aplica la transferencia sRGB al color en el lienzo directo.

| Capa | Error RGB antes → después a 5,15 m del blanco | Error RGB antes → después a 15,56 m del blanco |
|---|---:|---:|
| Tres auras sobre el cultivo | 3,52 → 0,47 | 3,61 → 0,82 |
| Chispas | 42,29 → 9,42 | 36,49 → 9,67 |

El error se mide sobre 255 en la unión de los píxeles donde la capa cambia algún canal en cinco niveles. En la vista cercana, WebGL dio 157 píxeles de chispas y WebGPU pasó de 340 a 157. En la lejana pasó de 31 a los 52 de la referencia. La repetición de cada cuadro completo fue estable dentro de ese umbral.

Antes de integrar las **raíces turquesa sobre el terreno**, se midió su ausencia. Desactivar su máscara en WebGL cambió 13.238 píxeles en el encuadre cercano y 1.314 en el lejano. El mismo cultivo carecía de ese dibujo en WebGPU. La comparación del posprocesado de brillo queda abierta porque las raíces también aportan luz a su entrada. Las columnas muestran WebGL, WebGPU anterior y WebGPU corregido. Las filas muestran el efecto completo, la escena sin posprocesado y la escena sin posprocesado ni auras. [Cultivo en los tres recorridos](subjects/guardian/ritual/resting-blessing.webp) · [Cámaras, envíos y contribuciones por capa](subjects/guardian/ritual/resting-blessing.json)

**Raíces recuperadas en Desierto.** La arena recibe la máscara en el color lineal, antes de la transferencia de salida. WebGL y WebGPU comparten las curvas, la resolución y la composición de los dos canales que permiten fundir el dibujo anterior con el nuevo. WebGPU prepara la máscara por región en un Worker. El material la recibe cuando la cola de GPU confirma el orden de la subida. El horizonte usa su propio material sin esta máscara.

| Vista del mijo | Píxeles de raíces WebGL / WebGPU | Error medio RGB de la capa | Error medio RGB de las chispas |
|---|---:|---:|---:|
| A 5,15 m | 13.238 / 13.230 | 0,73 | 0,00 |
| A 15,56 m | 1.314 / 1.316 | 0,87 | 0,02 |

La prueba abrió la partida pausada por Continuar. En las dos posiciones, las doce capturas acreditan un nuevo envío de Draw con la cámara solicitada. Se subió una máscara de 2 MiB. En esta apertura instrumentada transcurrieron 240 ms entre encargar el cálculo y recibir los bytes, y otros 186 ms hasta la confirmación de la subida. Son latencias de preparación que incluyen colas. El coste por cuadro requiere una medición de cadencia. En CPU se cotejaron ambos canales byte a byte a través de una costura y se comprobó el descarte de una subida tardía al retirar la región o recuperar un ritual pendiente.

La comparación de las raíces aísla el suelo sin partículas ni posprocesado y muestra también el efecto completo a distancia antes de recuperar el filtro de pantalla. Este guardado comprueba el dibujo asentado. La prueba de la muralla, más abajo, sigue la transición en vivo. [Comparación en partida](subjects/guardian/ritual/desert-roots.webp) · [Cuadros, cámaras, tiempos y máscaras](subjects/guardian/ritual/desert-roots.json)

**Resplandor del mijo bendecido.** En el recorrido ordinario WebGPU, el filtro extrae el cian y lo difumina primero en horizontal y luego en vertical sobre dos texturas RGBA8 a media resolución. Al sumarlo de nuevo a la escena desaparece el segundo contorno alrededor de las raíces. A 5,15 m el error medio de la contribución luminosa bajó de 5,53 a 0,28 niveles RGB sobre 255. A 15,56 m bajó de 8,71 a 0,30, y la extensión pasó de 6.734 a 3.752 píxeles frente a 3.719 en WebGL. El suelo aislado antes y después coincide byte a byte a las dos distancias. Las capturas muestran WebGL, WebGPU anterior y WebGPU integrado, de cerca y de lejos. [Comparación del resplandor](subjects/guardian/ritual/desert-glow.webp) · [Mediciones, guardado y cuadros enviados](subjects/guardian/ritual/desert-glow.json)

A 832 × 512 los dos destinos de filtrado ocupan 832 KiB adicionales. WebGPU copia el color dentro de un pase de canvas con escritura de color y profundidad desactivada. Ese pase termina antes de leer la copia desde el filtro horizontal. La primera prueba física, que intentó copiar desde el callback previo a abrir el pase, fue rechazada por Draw. La prueba final confirmó doce cuadros desde Continuar. El coste en milisegundos sigue sin medir.

### Raíces persistentes sobre los terrenos regionales

El suelo cercano de los seis biomas aplica el mismo dibujo en su color lineal, antes de convertirlo a sRGB. En Gran Cañón la niebla se aplica después. En Manglares el suelo y el material del borde de barro comparten la textura de la región. El interior del parche mezcla su propio color por encima, en el orden que usa WebGL. El suelo lejano y la geometría de unión al horizonte conservan su material sin máscara local.

En cinco guardados regionales se bendijo un plátano existente con Game y se abrió la partida por **Continuar** en ambos motores. La cámara, la hora y el cultivo coinciden en cada pareja. Se aisló la contribución de las raíces restando el cuadro de suelo con la máscara desactivada. El error medio se calcula sobre la unión de las dos siluetas, con un umbral de 5 niveles sobre 255. La repetición de cada encuadre no cambió ningún píxel por encima del umbral. La fila de Desierto procede del mijo del contraste anterior.

| Bioma | Error RGB de raíces, cerca | Error RGB de raíces, lejos | Píxeles visibles cerca, WebGL / WebGPU |
|---|---:|---:|---:|
| Desierto | 0,73 | 0,87 | 13.238 / 13.230 |
| Gran Río | 0,30 | 0,42 | 11.692 / 11.688 |
| Manglares | 4,15 | 4,64 | 12.372 / 12.474 |
| Gran Cañón | 0,23 | 0,47 | 11.973 / 11.975 |
| Sabana | 0,64 | 1,46 | 13.883 / 13.879 |
| Volcanes | 0,27 | 0,36 | 11.623 / 11.614 |

En Manglares el fondo también difiere. En los 5.247 píxeles cercanos donde ambos motores muestran un trazo fuerte, el color final difiere en 1,50 niveles de media y el suelo bajo esos mismos píxeles difiere en 7,52 al ocultar el trazo. En el encuadre lejano son 1,77 y 8,27 respectivamente. Las tomas también revelaron un moteado oscuro en las hojas bendecidas del plátano, especialmente visible en Gran Río aun con la máscara desactivada. El contraste siguiente aísla ese defecto del cultivo. El coste temporal del pase de suelo sigue pendiente de medición. [Comparación en cinco biomas](subjects/guardian/ritual/regional-roots.webp) · [Guardados, cámaras, cuadros y mediciones](subjects/guardian/ritual/regional-roots.json)

**Moteado del plátano en Gran Río.** La bendición se confirmó a 370,4999999999774 s. Al volver por Continuar, el reloj del dibujo usaba 370,499969482421875, mientras el atributo del cultivo se había redondeado a 370,5. Además el shader interpolaba esa fecha sobre la superficie de cada triángulo. En un dibujo diagnóstico de 9.577 píxeles de hojas, la misma planta dio 5.546 píxeles con la bendición encendida, 3.075 apagados y 956 valores intermedios. Cambiar solo la interpolación dejó los 9.577 apagados.

El material ahora transmite los datos del despertar sin interpolación. El lote escribe la hora de un revelado confirmado con el mismo redondeo inferior que usa el reloj del dibujo. Una hora que aún está en el futuro se redondea hacia arriba. El control de CPU comprueba ambos lados del umbral. Desde Continuar el color de las hojas pasó de 23,81 a **3,80** niveles RGB de error medio frente a WebGL, y el segundo cuadro del mismo encuadre reprodujo el primero píxel a píxel dentro de la máscara. [Detalle de las hojas en Gran Río](subjects/guardian/ritual/banana-reveal.webp) · [Medición, reloj y cuadros enviados](subjects/guardian/ritual/banana-reveal.json)

### Pulso del guardián y raíces de una muralla en partida

El guardián conserva hasta 0,65 s del gesto de invocación cuando llega la confirmación. En WebGPU, las raíces, la vid de la muralla y sus partículas volvían a contar los 2,05 s completos desde la confirmación. Ahora toman el instante del pulso del mismo guardián si coinciden el comando y el blanco. Si el hecho llega primero, la presentación conserva la hora del evento. Al cargar una bendición ya asentada se conserva su apariencia desde el primer cuadro.

Una sección de Zarzas de Desierto cruza el límite entre dos regiones de suelo. En un campo vacío ambas preparan la máscara durante la invocación confirmada. La textura empieza a contribuir con el reloj de dibujo al cruzar el pulso. Al quitar la última fuente, el mismo material desvanece el canal rojo residente durante 0,65 s y libera la textura al vencer el plazo. Un alta cancelada antes del pulso nunca hace visible el campo futuro.

| Medición desde Continuar | WebGL | WebGPU anterior | WebGPU integrado |
| --- | ---: | ---: | ---: |
| Primer cuadro con el fundido iniciado en las dos regiones, relativo al pulso | +0,067 s | +1,350 s | +0,050 s |
| Cambio de verde hacia medio segundo del pulso, niveles sobre 255 | +53,6 | 0,0 | +42,0 |
| Error RGB medio de ese cambio respecto a WebGL | — | 46,3 | 8,8 |

Se midieron 772 píxeles de suelo donde la referencia presenta raíces al asentarse. El error residual del campo asentado fue **0,9 niveles RGB**. La selección de cuadros se hizo por edad del gesto y el recibo conserva los desfases de la captura del navegador. La lámina muestra WebGL arriba, WebGPU anterior en el centro y el integrado abajo. Las cuatro columnas recorren el pulso desde −0,15 s hasta el campo asentado. El anillo del ritual también cruza el suelo durante el fundido. [Secuencia comparativa](subjects/guardian/ritual/live-root-pulse.webp) · [Cuadros, reloj y máscara de medición](subjects/guardian/ritual/live-root-pulse.json) · [Guardado de Desierto](subjects/crop-normals/desert-millet-bridge.json.gz)

**Retirada en vivo.** En Desierto se observaron 19 cuadros con el fundido en WebGL y 12 al probar la reutilización de la máscara en WebGPU. En el estuario, el trabajador llegó a Idle y se retiró su Empalizada comprada a 49,75 s. El paquete 203 ya tenía la hora de retirada correcta al capturarse a 50,00 s. Su primer dibujo ocurrió a 51,15 s, después del final del fundido a 50,40 s. El cuadro anterior todavía mostraba el campo previo. En este recorrido queda pendiente presentar la transición a tiempo. En otra partida de Desierto, retirar el tramo de Zarzas sin portón produjo un fallo de frontera nativa después del despertar; se conservó como incidencia de jugabilidad. [Eventos y cuadros de retirada](subjects/guardian/ritual/live-root-removal.json)

### Sprites y efectos de los microeventos

**Paridad cercana del color del atlas y del halo.** En Desierto las aves salían casi negras y la base de las nubes se volvía gris. En Gran Río el espíritu nocturno perdía su tono claro. Los dos motores recibían exactamente los mismos datos de posición, animación, tinte y transparencia. Al fragmento WebGPU le faltaba la transferencia sRGB que WebGL aplica después de iluminar el sprite y antes de mezclarlo con el fondo. El material compartido ahora la aplica cuando escribe directamente al canvas del mundo. [Comparación de color anterior a la corrección de profundidad](subjects/microevent-sprites.webp) · [Material de producto](../../../src/microevents/webgpu-billboard-material.js)

| Efecto en partida | Píxeles visibles comunes | Error RGB medio de la contribución del efecto, antes → después (0–255) |
| --- | ---: | ---: |
| Aves en vuelo, Desierto de día | 5.878 | 53,05 → 0,92 |
| Nubes con gotas de lluvia, Desierto de día | 26.208 | 49,33 → 1,21 |
| Espíritu con halo, Gran Río de noche | 14.784 | 13,52 → 1,17 |

Se abrió cada partida desde **Continuar** en calidad media. Para alinear la animación se inició el generador visual del controlador sobre el mismo cultivo y se avanzó hasta 0,75 s con la misma semilla. Cada foto final muestra el material de producto y un cuadro enviado por Draw. Dos observaciones auxiliares con tinta blanca y negra permiten medir la contribución de los sprites sobre fondos que todavía difieren entre motores. En la imagen del espíritu, por ejemplo, el suelo WebGPU tiene un grano más marcado. Incluyendo el fondo, el error medio en la zona del espíritu es 6,77/255. La primera trayectoria de Desierto dejaba visibles apenas 162 píxeles del halo. El guardado nocturno de Gran Río proporciona una vista despejada. La verificación cubre tres efectos representativos del material que usa el catálogo de 40 eventos. [Cámaras, guardados, datos de instancias y mediciones](subjects/microevent-sprites.json) · [Catálogo artístico](../microevents/visual-polish-integral/README.md)

**Profundidad de la nube frente a las copas lejanas.** Los árboles en transición a impostor tenían prioridad fija en el pase transparente. Three los dibujaba después de la nube incluso cuando estaban detrás. Al conservar el orden del objeto original, ambos participan en la ordenación por profundidad de la cámara. En la partida de Desierto, los 470 píxeles opacos de la nube que cambiaban más de 12 niveles al quitar la prioridad quedaron a un nivel o menos de la referencia WebGL. El error RGB medio sobre los 22.238 píxeles opacos pasó de 2,37 a 0,40 sobre 255. En el control inverso, el terreno siguió ocultando la nube al bajarla bajo el suelo. [Detalle del solapamiento](subjects/microevent-cloud-depth.webp) · [Medición y cuadros enviados](subjects/microevent-cloud-depth.json)

### Emisión de las rocas y orilla de lava en Volcanes

Desde Continuar se aisló el brillo del material en tres instancias del guardado 712. En cada pareja se mantuvieron la cámara, la hora y el tiempo de simulación. Se desactivó solo la emisión del sólido y se restauró antes de medir. En la tabla entran los píxeles de WebGL que perdieron al menos cinco niveles en algún canal y recuperaron su valor con una tolerancia de un nivel.

| Objeto y hora | Píxeles emisivos WebGL | También emisivos en WebGPU | Error medio RGB con emisión, sobre 255 |
|---|---:|---:|---:|
| Afloramiento, día | 329 | 310 | 5,23 |
| Cono, atardecer | 638 | 637 | 1,98 |
| Roca que rodea la poza, noche | 4.955 | 4.936 | 1,26 |

La lámina del modelo de poza incorpora en WebGPU la distancia al contorno de su malla y la escala horizontal de cada instancia. En los 94 píxeles estables que cambian al menos cinco niveles, el error medio RGB baja de 66,56 a 15,46. En ese primer contraste, ocultar las láminas de los modelos cambiaba 16.194 píxeles en WebGL y 15 en WebGPU. La comparación siguiente aísla la malla de fluido del terreno que también cubre la poza.

Las tres primeras filas de la imagen muestran WebGL, WebGPU y la máscara de emisión compartida en amarillo. La última amplía una zona del borde y muestra WebGL, WebGPU anterior y WebGPU con el contorno. [Comparación en partida](regional-ground/volcanes-emission.webp) · [Mediciones, guardado, cámaras y envíos](regional-ground/volcanes-emission.json)

### Profundidad y orden de la lava de Volcanes

En la misma poza se dibujan la lava regional del terreno y una lámina pintada que pertenece al modelo. El material regional WebGPU carecía de la profundidad y la distancia a la orilla que gobiernan la transparencia en WebGL. El preparador gráfico de regiones reconstruye ambas a partir de la geometría y los asentamientos confirmados. En las 25 regiones del encuadre nocturno había 15 con líquido. Sus mapas ocupan 104.368 bytes y coinciden byte a byte con la receta de referencia.

La profundidad por sí sola redujo el error medio RGB de 70,03 a 1,90 sobre 255 en 3.274 píxeles estables del borde. En el interior, ocultar la lámina del modelo en ambos motores dejó solo 0,25 niveles de diferencia entre las dos superficies del terreno. Con ambas visibles, los renderizadores ordenaban las transparencias usando centros distintos. WebGPU proyectaba el centro de la geometría en el origen del lote. Ahora el lote de la poza sitúa allí el centro de sus instancias y compensa las matrices para conservar las posiciones del modelo, el recorte regional y el volumen de selección.

| Comparación en partida | Píxeles estables que cambian | Error medio RGB anterior | Error medio RGB final |
|---|---:|---:|---:|
| Noche, encuadre original frente a WebGL | 19.383 | 34,77 | 0,52 |
| Día, vista desde la orilla opuesta frente a WebGL | 13.601 | 26,81 con orden fijo | 0,39 |

En la primera fila, el error sobre los 16.194 píxeles de la lámina identificada por WebGL bajó de 27,70 a 0,28. En la segunda, colocar siempre el terreno detrás falló al invertir la cámara. Las dos primeras filas de imágenes muestran WebGL, el estado anterior de cada contraste y el producto. La tercera compara el cauce al atardecer y su máscara de superposición en amarillo. En los 59.990 píxeles identificados por WebGL, el error medio RGB del cauce es 0,40 sobre 255. En el encuadre completo es 12,61. La copa y la base del árbol en primer plano aparecen más oscuras en WebGPU. [Poza y cauce en partida](regional-ground/volcanes-lava.webp) · [Mediciones, envíos y orden observado](regional-ground/volcanes-lava.json)

### Texturas HD de árboles en primer plano

El catálogo de primer plano aporta 20 árboles y cuatro arbustos repartidos entre Sabana, Manglares, Gran Río, Gran Cañón y Volcanes. Desierto conserva sus texturas originales. WebGPU consulta el catálogo del bioma durante la partida y carga la textura cercana cuando entra en rango. Para los árboles, el atlas HD cubre por completo hasta 18 m de distancia a sus límites y se mezcla con el original entre 18 y 26 m. Para los arbustos, la transición va de 6 a 10 m. [Catálogo y distancias](../../lighting/tree-near-retexture/README.md) · [Material de primer plano](../../../src/rendering/webgpu-near-tree-material.js)

Desde **Continuar** en Sabana, la acacia paraguas a 7,72 m se dibujó en el cuadro 88 con el atlas sRGB de 1024 × 1024 en UV1. Un control alternó el atlas original y el mejorado sobre el mismo árbol. En la corteza la diferencia media fue de 13,28 niveles RGB sobre 255 y en la copa fue de 41,30. En ambas zonas el material ordinario reprodujo exactamente los píxeles del control HD. Esta comparación en hardware cubre la acacia. La cobertura de las demás especies procede de los catálogos de producto. [Comparación sobre la acacia](subjects/foreground-tree-hd.webp) · [Cámara, material, cuadros y catálogo por bioma](subjects/foreground-tree-hd.json)

**Acacia de ladera volcánica al atardecer.** Al mover la cámara con la partida en pausa, la copa permanecía oscura aunque WebGPU ya tenía la textura de detalle de 1024 × 1024. En 880 puntos de la copa se comparó el albedo dibujado con los dos atlas en las coordenadas del mismo triángulo. WebGL coincidía con el HD y WebGPU con el original. El fundido de 0,35 segundos acababa de empezar y el reloj estaba detenido.

Cuando la textura termina de cargar en pausa, el árbol muestra ahora el detalle que corresponde a su distancia. En marcha se conserva el fundido de 0,35 segundos. Una textura admitida antes de pausar conserva su progreso al reanudar. En el mismo guardado y encuadre, el error medio RGB frente a WebGL bajó de **43,90 a 1,12** en los 7.800 píxeles de la copa y de **50,50 a 2,20** en los 3.640 del tronco. La cobertura de la sombra medida en cada recorte fue idéntica antes y después del cambio. Una segunda apertura con el material de producto reprodujo los dos recortes píxel a píxel. Tras reanudar la partida, el dibujo 262 y la referencia WebGL a la misma hora dieron 0,92 en la copa y 2,16 en el tronco. [WebGL, WebGPU anterior y WebGPU corregido](subjects/volcanes-acacia.webp) · [Mediciones, cámara y material](subjects/volcanes-acacia.json)

### Niebla sobre árboles lejanos de Sabana y Gran Río

En las dos partidas diurnas, los árboles del fondo destacaban demasiado sobre el paisaje. WebGL mezcla el color del atlas con la niebla después de convertirlo a RGB de pantalla. WebGPU ya hacía esa mezcla en Manglares. Ahora el material de árboles lejanos recibe el color atmosférico de la región tanto al fundirse con el árbol 3D como al dibujar la copa opaca. Las distancias de transición de cada bioma conservan su propio cálculo.

| Partida desde Continuar, calidad media | Píxeles interiores estables de copa opaca | Error RGB medio antes → después (sobre 255) | Píxeles finales a un nivel o menos de WebGL en los tres canales |
|---|---:|---:|---:|
| Sabana | 16.839 | 8,56 → 0,57 | 15.930 |
| Gran Río | 22.807 | 9,23 → 0,16 | 22.136 |

Se mantuvieron la cámara, la partida y la hora. Una segunda lectura del material WebGL marcó los píxeles de la copa opaca; la medición excluye su borde y exige color estable en dos cuadros de cada serie. En los recortes aún se ve más decoración en el suelo de WebGPU. En el cuadro completo el error queda en 7,01/255 en Sabana y 4,72/255 en Gran Río. La medición específica de esta tabla cubre la copa opaca de día. [WebGL, WebGPU anterior y WebGPU final](horizon/regional-atlas-fog.webp) · [Cámaras, envíos y mediciones](horizon/regional-atlas-fog.json)

### Hierba continua de Gran Río

En un encuadre de partida, 15.624 píxeles interiores pertenecían a la hierba en ambos motores. Recuperar la transferencia de pantalla del fragmento WebGL redujo el error medio RGB de 36,50 a 9,27 de día y de 29,00 a 3,90 de noche. La luminancia lineal diurna queda en 0,06500 frente a 0,06520 en WebGL. Persiste una diferencia de distribución. En la zona cercana se encontraron 105 matas en WebGPU y 418 en WebGL. Las 105 posiciones son comunes. En el control CPU de esa zona, aplicar las islas de aldea de Gran Río a la máscara de desgaste devuelve las 418 posiciones. El contraste de color usa solo píxeles comunes y no mide esa pérdida de cobertura. [Recortes de color](regional-ground/grass/river-transfer.webp) · [Cobertura](regional-ground/grass/river-coverage.webp) · [Mediciones](regional-ground/grass/river-grass.json)

En la partida detenida de Gran Río se aplicaron en una variante de prueba las dos operaciones del terreno WebGL, las islas de aldea y el desgaste de ribera. Las 418 posiciones visibles coinciden al milímetro en esa cámara y el error RGB de toda la imagen baja de 22,85 a 11,93 sobre 255. Esta variante se midió antes del cambio artístico de las casas de trabajo. [WebGL, WebGPU publicado y variante de prueba](regional-ground/grass/river-mask-candidate.webp) · [Mediciones](regional-ground/grass/river-mask-candidate.json)


**Cobertura en la partida ordinaria.** En Gran Río, el terreno y la hierba comparten ahora la máscara de patios y riberas. Desde Continuar, a t=100 y t=400, coinciden las 418 posiciones de las matas cercanas con WebGL al milímetro. En la misma versión de las casas de trabajo, desactivar solo la máscara deja 105 matas y un error medio RGB diurno de 23,87/255. Con la máscara el error de toda la escena queda en 12,94 de día y 6,22 de noche. Se recupera el tapiz de hierba a la izquierda del poblado. El camino junto a las casas conserva una diferencia de sombra. El error en los 27.140 píxeles interiores comunes de hierba es 9,30 de día y 3,71 de noche. [Capturas alineadas del control, día y noche](regional-ground/grass/river-mask-product.webp) · [Mediciones por captura](regional-ground/grass/river-mask-product.json)

En las 25 regiones del encuadre, los 30.625 valores de desgaste coinciden con la receta WebGL; 3.368 cambian respecto a los datos nativos de partida. La prueba de fundación de otra aldea incluye un estanque entre dos regiones. Se comprueba la máscara propuesta, la conservación de la anterior al rechazar la fundación y la publicación de los datos adquiridos. [Prueba de fundación](../../../tests/native-village-foundation.test.js)

### Tierra y sombra de la casa de trabajo en Gran Río

El perfil WebGL mezcla el material Ground079S donde la máscara indica desgaste y atenúa el relieve del césped en esa franja. WebGPU ya recibía esa máscara. Faltaban los mapas de color, normal y oclusión/rugosidad de la tierra. El material ordinario de Gran Río incorpora los tres mapas del catálogo que utiliza WebGL. Se preparan una vez por proveedor de terreno y se muestrean dentro de la franja de desgaste. Suman 6.005.341 bytes de imágenes codificadas en el paquete. El coste por cuadro queda sin medir.

La malla de la casa de trabajo intacta también quedaba fuera del pase solar. Ahora la instancia que se prepara para colocar o restaurar el edificio proyecta su sombra con la geometría existente. La previsualización de compra mantiene su material provisional. Los tres pasos de la tabla mantienen el mismo guardado, cámara, 25 regiones y 418 matas en el área comparada.

| Error medio de canal RGB frente a WebGL (0–255) | Anterior | Con tierra | Con tierra y sombra |
| --- | ---: | ---: | ---: |
| Día, camino al sol (800 píxeles) | 16,05 | 0,08 | 0,08 |
| Día, bajo el alero (750 píxeles) | 69,93 | 64,94 | 0,26 |
| Día, escena completa | 12,94 | 11,54 | 9,90 |
| Noche, camino al sol | 11,27 | 0,05 | 0,05 |
| Noche, bajo el alero | 16,71 | 11,20 | 0,09 |
| Noche, escena completa | 6,22 | 5,28 | 4,79 |

El control inverso en WebGL, que desactiva únicamente el sombreado específico de la tierra, cambia en 15,76 niveles el tramo diurno al sol. La última columna recupera también la forma de la sombra al pie de la casa. El contraste se hizo en el centro Mapungubwe intacto; las fases de daño y derrumbe usan otra geometría. [Recortes de día y noche, de izquierda a derecha WebGL, WebGPU anterior, tierra, tierra con sombra](regional-ground/grass/river-soil-shadow.webp) · [Mediciones, rectángulos y mapas](regional-ground/grass/river-soil-shadow.json)

### Sombra del centro suajili dañado en Manglares

La partida del estuario anterior a la quinta incursión conserva el centro suajili a 185/600 de vida. Se abrió desde Continuar en los dos motores a su hora guardada, con la misma cámara y el terreno visible junto al edificio. En WebGL la malla exterior dañada proyecta sombra por ambas caras y descarta los fragmentos arrancados. En WebGPU el modelo intacto cedía su sitio a una malla de daño que seguía fuera del pase solar. Esta malla ahora proyecta su propia geometría deformada y el pase solar comparte con el de color el campo que delimita los agujeros. Las partículas y la ceniza mantienen su tratamiento original.

| En el recorte de suelo de 195 × 102 píxeles | Sin sombra del edificio | Silueta opaca | Silueta con los agujeros |
| --- | ---: | ---: | ---: |
| Error absoluto medio RGB frente a WebGL, sobre 255 | 6,87 | 1,32 | 0,76 |
| Coincidencia de la sombra por intersección sobre unión | 0 % | 85,9 % | 91,3 % |

La máscara de sombra se obtuvo en cada motor comparando con una segunda toma en la que solo se desactivó la proyección del edificio. Se exige una caída media de al menos cinco niveles RGB. Los huecos dejan pasar luz en 2.843 píxeles más que la silueta opaca, con ese mismo umbral. El control desactivado se repitió después de detectar que la primera sonda conservaba la proyección activa.

En la versión que recuperó la sombra, el error de la fachada era de 47,50/255. En WebGL ya se distinguían el yeso quemado, el borde incandescente y el interior ennegrecido detrás de los huecos. [WebGL y tres variantes WebGPU, en orden de lectura](sabana-center/suajili-damage-shadow.webp) · [Mediciones y envíos de Draw](sabana-center/suajili-damage-shadow.json) · [Partida original](saves/manglares-centro-danado.json.gz)

### Hollín y brasas en las casas de trabajo

La fachada dañada conserva la paleta de su poblado como color de base. El material del centro mezcla carbón y grietas con el color de la pared antes de iluminarla. Los bordes incandescentes siguen el mismo volumen de los boquetes y pulsan con el tiempo confirmado de la partida. El resplandor se compone sobre el color iluminado con la transferencia de pantalla del shader WebGL. Se reutilizan la textura tridimensional del edificio, su malla deformable y el material ya admitido. En el WGSL, el color necesita cinco lecturas de esa textura por fragmento de fachada y la sombra conserva dos. Falta medir el tiempo de GPU de ese material por separado.

| Recorte de la fachada suajili | Píxeles | Error RGB antes | Error RGB después |
| --- | ---: | ---: | ---: |
| Antes del derrumbe, 185/600 de vida | 49.707 | 47,50 | 18,42 |
| Zona donde se distingue el quemado en WebGL | 19.215 | 48,01 | 16,98 |
| Zona donde se distingue la emisión de las brasas en WebGL | 4.771 | 53,73 | 18,13 |
| Durante la caída, a 1,57 s de la ruina | 49.707 | 75,50 | 68,75 |

Cada fila compara capturas del mismo guardado suajili desde Continuar, con cámara fija y calidad media. Los errores son diferencias absolutas medias por canal sobre 255. Para localizar el quemado y las brasas se volvió a dibujar WebGL con cada contribución desactivada y se seleccionaron los píxeles que cambiaron al menos ocho niveles de media. Las dos máscaras se solapan. En el recorte de suelo que recibe la sombra del centro, el error quedó en 0,76 antes del derrumbe y en 0,97 durante la caída.

La primera fila de la imagen muestra la fachada a 185 de vida y la segunda su estado durante la caída. Las columnas muestran WebGL, WebGPU antes de recuperar el quemado y WebGPU con el quemado integrado. En la primera fila todavía se ve terreno a través de huecos donde WebGL dibuja la cara interior. Al ocultar únicamente esa cara en WebGL cambiaron 20.254 píxeles del recorte en al menos ocho niveles.

En la segunda fila, una nube clara de polvo cubre gran parte del edificio al reanudar el guardado en WebGPU. WebGL inicializa el emisor con el daño actual. WebGPU reconstruye las ráfagas desde el inicio de la caída hasta la edad guardada y presenta 53 partículas de humo y 214 fragmentos en esta toma. Queda por comparar la emisión y la persistencia en una caída continua antes de decidir si corresponde ajustar el polvo. [Comparación ampliada](sabana-center/suajili-facade-burn.webp) · [Mediciones y reloj de cada captura](sabana-center/suajili-facade-burn.json) · [Guardado durante la caída](saves/manglares-centro-en-caida.json.gz)

### Ceniza en el suelo del centro suajili

Antes del derrumbe, una mancha negra sobresalía por las escaleras. La malla de ceniza se dibujaba a tamaño final desde que aparecía y usaba un color uniforme. El material WebGPU ahora hace crecer el depósito con el daño confirmado, recorta el contorno con el radio y el ruido del modelo, y reproduce los grises y las ascuas del suelo con la gradación del shader de destrucción WebGL. Se usan el volumen de ruido, la luz solar y el cielo residentes. El envío del último instante de la caída conserva la edad de las ascuas, también al repetirse o cancelarse la preparación. El cambio añade tres muestras de ruido por fragmento de ceniza y emplea la reflexión de entorno existente en el mismo pase. Falta aislar su coste en milisegundos.

Se abrió la misma partida en tres momentos desde Continuar, con cámara fija y calidad media. Para medir solo los píxeles en los que se distingue el depósito, se dibujó además cada encuadre ocultando la ceniza en cada motor. La máscara incluye píxeles cuya diferencia media al ocultarla alcanza cinco niveles RGB sobre 255. En la primera prueba de control, modificar el texto del shader WebGL invalidó la preparación del pase de profundidad. Se descartó esa ejecución y se repitió ocultando su malla.

| Estado del centro | Píxeles visibles de ceniza en WebGL | Error RGB en esos píxeles, antes → después | Coincidencia de las máscaras, antes → después |
| --- | ---: | ---: | ---: |
| Dañado, 185/600 de vida | 19 | 17,09 → 3,09 | 0,14 % → 1,40 % |
| En caída, quedan 1,57 s | 2.339 | 21,64 → 3,17 | 15,68 % → 37,00 % |
| En ruinas, con el rinoceronte en retirada | 33.490 | 31,43 → 1,25 | 72,57 % → 95,16 % |

Con el suelo a la vista, ambos motores dibujaron exactamente los mismos 17.280 vértices y la misma matriz de la malla. En los 31.927 píxeles comunes el error quedó en 0,55/255. Con la misma geometría y la gradación de las casas daba 6,60/255. Todavía se distinguen fragmentos marrones sobre la ceniza en WebGPU. Con la fachada en pie se distinguen 1.289 píxeles de ceniza en WebGPU frente a 19 en WebGL. Falta aislar cuánto ocultan la cara interior del edificio y los escombros en cada motor.

Las tres filas muestran la casa dañada, la caída y la ruina final. Las columnas muestran WebGL, WebGPU anterior y WebGPU con el material integrado. [Capturas alineadas](sabana-center/suajili-ash.webp) · [Mediciones, huella de la malla y tiempos](sabana-center/suajili-ash.json) · [Partida con la ruina completa](saves/manglares-centro-en-ruinas.json.gz)

### Fragmentos sobre la ceniza del centro suajili

En el mismo guardado de Manglares, los fragmentos se veían dorados y sobresalían de la ceniza. WebGPU iluminaba su color de instancia con un sol fijo. Al aplicar la gradación WebGL con el sol y el entorno de la partida, el color se acercó a la referencia, pero quedaron demasiados fragmentos negros a la vista. Los dos motores situaban el poblado a la misma altura. WebGL apoyaba cada fragmento en el triángulo de terreno bajo su posición y WebGPU heredaba los 2,5 cm de elevación de la base del edificio. Esa diferencia bastaba para que se vieran partes que en WebGL quedaban enterradas.

| Misma ruina desde Continuar, calidad media | WebGL | WebGPU anterior | Con material corregido | Con material y apoyo corregidos |
| --- | ---: | ---: | ---: | ---: |
| Píxeles donde se distinguen los fragmentos | 843 | 2.674 | 3.114 | 837 |
| Error medio RGB8 en los 843 píxeles de referencia | 0 | 20,15 | 9,25 | 2,61 |
| Error medio RGB8 en la unión de las cuatro máscaras (3.274 píxeles) | 0 | 13,46 | 15,82 | 0,89 |

El umbral de visibilidad es un cambio medio de cinco niveles RGB8 al ocultar el pase de escombros en cada motor. El cuadro final contiene los mismos 175 fragmentos y los 2.100 valores de posición, rotación, escala y color coinciden byte a byte con WebGL. WebGPU usa la malla de terreno visible y conserva las alturas mientras se mantengan esa malla y la transformación del centro. Reutiliza el mismo dibujo instanciado. Falta medir el tiempo GPU de la gradación, comparar la trayectoria de los fragmentos que aún caen y aislar el humo en movimiento. [Comparación en el orden de la tabla](sabana-center/suajili-debris.webp) · [Mediciones y huellas de los dos búferes](sabana-center/suajili-debris.json)

Pasaron 88 controles de presentación y tres de la retirada durante el derrumbe. La selección adicional de destrucción y audio pasó 13 de 15. Los dos fallos se reprodujeron también con el módulo anterior a este cambio (`5ad03a9e3`). El manifiesto de DEST conserva una huella antigua del módulo. En la primera casa, con daño 0,65 y un avance de 0,7 s, el primer penacho de humo difiere en 0,1004 unidades de posición X respecto al simulador de laboratorio. Ambos renderizadores de juego comparten el núcleo actual. La comparación del humo en movimiento debe tomar también una partida continua como referencia.

## Capturas de partida

[Guardado original, WebGL / WebGPU inicial / WebGPU actual](before-after.jpg) · [Seis biomas de día](day.jpg) · [Al atardecer](twilight.jpg) · [De noche](night.jpg) · [Métricas por escena](metrics.json) · [PNG y recibos individuales](scenes/)

Se utilizó Edge sobre NVIDIA GTX 1660, canvas de 832 × 512 y FOV de 42°. Se ocultó el HUD y se fijó la cámara, incluyendo el control de cámara de incursión. Los originales comprimidos están en [saves](saves/). El tríptico del guardado original incluye el último ajuste del agua en los cuatro biomas acuáticos. Los paneles de las tres horas documentan el hito de materiales de edificios, árboles y rocas; durante esa serie se sustituyó el color provisional del agua. La serie posterior de radiancia del terreno incluye cinco pares diurnos y el control independiente de Manglares en tres horas. [Comparaciones y diferencias pendientes por bioma](terrain-sky/README.md). Las comparaciones conservan semilla, geometría del guardado, cámara, objetivo, calidad y tiempo de simulación para ambos motores. Las tres horas son copias de la misma partida con el tiempo visual 100, 300,3 y 400, cargadas por el repositorio público con la simulación pausada. Los contratos de Farm activos del guardado original de Sabana y Desierto impedían cambiar de turno. Para las tres horas se usaron otros dos guardados auténticos de esos biomas, identificados por el sufijo `-fases`. Los controles a la hora original también se conservan.

Las columnas de luminancia usan Rec. 709 después de convertir cada canal sRGB a lineal. MAE RGB y percentil 95 usan diferencias absolutas entre bytes. El cálculo comprueba el SHA del guardado, cámara, hora, calidad y errores de ambos navegadores. Las diferencias de escena incluyen los objetos visibles y la extensión del terreno. La serie registra el aspecto de una recarga en pausa. La maduración de reflejos y transiciones dependientes del reloj requiere además una partida en marcha. El ensayo no mide tiempos de fotograma.

Para repetir una pareja, sirve la rama en Vite una vez en cada perfil, indica el origen correspondiente mediante `QA_BASE_URL` y pasa una instalación de Playwright en `PLAYWRIGHT_MODULE` si no está instalada en el árbol. Desde la raíz:

```text
node tools/experiments/capture_visual_parity.mjs gl docs/qa/visual-parity-20261203/saves/manglares.json.gz .cache/paridad/manglar-gl twilight
node tools/experiments/capture_visual_parity.mjs gpu docs/qa/visual-parity-20261203/saves/manglares.json.gz .cache/paridad/manglar-gpu twilight .cache/paridad/manglar-gl.json
```

En la captura de referencia se fijaron los tres archivos locales de WebGL con modificaciones concurrentes (`scene.js`, `character-preload.js`, `destruction-native.js`) a sus versiones publicadas en `dfe1b3b22`. Las correcciones de la migración se probaron en la superficie ordinaria con su preparación y su consumidor remoto.

## Por qué cambiaban brillo y color

| Etapa | WebGL aprobado | WebGPU integrado y resultado |
|---|---|---|
| Entrada | El atlas de albedo de modelos lleva sRGB. Normales, ARH (oclusión, rugosidad, altura), pesos y máscaras codifican datos. El panorama RGBE codifica radiancia. | La interpretación depende de la textura. El material de terreno lee valores de atlas y hace su conversión explícita. El atlas sRGB de edificios ya llega decodificado a `diffuseColor`. Etiquetar todos los mapas como sRGB alteraría normales, pesos y curvas. |
| Luz | `SRGBColorSpace` y `ACESFilmicToneMapping` son la configuración del renderer. Varios materiales calculan luz, curva fílmica y gradación dentro del propio shader. El agua tiene `toneMapped=false`. | La superficie configura `LinearSRGBColorSpace`. En el camino directo estudiado Three escribe al canvas UNORM sin añadir una conversión sRGB de presentación. Cada `outputNode` que escribe color ya graduado debe entregar los valores que espera ese destino. Una textura HDR intermedia requiere considerar su semántica por separado. |
| Salida del suelo | La curva artística y la conversión final de Three forman una cadena en el shader generado. | Los suelos nativos ya aplicaban explícitamente `sRGBTransferOETF(pow(filmic,2.2))`. La dominante residual variaba por material, orientación y máscara. Se recuperaron los parámetros diurnos y nocturnos efectivos del perfil y la respuesta a la sombra en los proveedores mapeados. |
| Salida de fluidos | El shader toma color graduado, lo pasa a lineal y el fragmento final lo codifica para presentación. | Agua y lava terminaban tras el primer paso. Ahora devuelven el color graduado al destino directo. Se conservaron entradas, exposición, mezcla de noche y especular. |
| Cielo | Panoramas RGBE con muestreo angular, máscara de nube, gradación de horizonte, tinte nocturno y estrellas. | Los mismos panoramas daban otro azul al faltar parte de esa receta. La altura de muestreo diurna se comparte ahora con los reflejos de entorno. La noche conserva su propio muestreo. |
| Edificios | La aldea usa `artLighting416` con superficie 5. Lleva bandas de luz, tinta de borde, sombra, saturación y paleta por bioma. | Se aplicó la rama equivalente al atlas progresivo de las unidades de aldea. Centros destructibles, muros y personajes tienen dueños propios. |

El control sobre **píxeles físicos** usa el error medio absoluto de canales RGB de 8 bits con la misma orientación de lectura. El cielo aislado tiene 256 × 256 píxeles por hora. La prueba de agua y lava usa 256 × 192, una superficie, la misma cámara y luz, semilla 712 y entorno uniforme. Esa última condición permite aislar el contrato de salida. La cobertura de orillas, el reflejo del paisaje y las sombras de actores solo se pueden juzgar en la partida.

| Control | Antes | Después |
|---|---:|---:|
| Cielo de día | 15,656 | 0,0064 |
| Cielo en transición | 9,916 | 0,1844 |
| Cielo de noche | 7,174 | 0,0034 |
| Agua, material regional | 65,644 | 0,00012 |
| Lava, material de Volcanes | 37,931 | 0,1572 |

[Cielo antes](sky-before/) · [Cielo después](sky-after/) · [Fluidos antes](fluids-before/) · [Fluidos después](fluids-after/)

## Medición en la partida ordinaria

En el tríptico del guardado original, la columna central ya incluye el nuevo cielo. Sirve de control anterior a los cambios de arena, edificios, objetos y fluidos. Los controles aislados anteriores sí comparan el cielo antiguo con el nuevo.

| MAE RGB de la escena completa, sobre 255 | WebGPU inicial | Tras los ajustes de cielo, fluidos y aldea |
|---|---:|---:|
| Desierto | 19,67 | 13,29 |
| Sabana | 29,43 | 12,80 |
| Gran Río | 19,98 | 18,14 |
| Manglares | 22,65 | 13,63 |
| Gran Cañón | 21,99 | 16,48 |
| Volcanes | 20,21 | 13,63 |

La forma de las dunas se lee ahora desde la aldea. En el rectángulo de arena desnuda, la diferencia media pasó de 7,55 a 5,38 y la diferencia absoluta de luminancia lineal de 0,0348 a 0,0106. En el recorte de edificios pasó de 28,19 a 6,63 niveles RGB. En Gran Cañón, el rectángulo interior del cauce pasó de 21,70 a 3,37. Hubo un resultado intermedio importante: corregir solo la transferencia de salida dejó el cauce en **94,27** durante la pausa porque la previsualización todavía reflejaba blanco. El control de los panoramas originales descubrió y permitió corregir ese segundo defecto.

En esa primera serie se distinguían los estratos ausentes de las paredes de Gran Cañón, las manchas de suelo y orillas de Manglares y la silueta lejana en varios biomas. Los controles posteriores de estratos, horizonte y sustrato figuran en la matriz. La silueta negra a la derecha de la aldea de Sabana correspondía al centro Mapungubwe dañado. Su material conservaba la deformación pero había perdido la mezcla de color y textura de su fuente progresiva. Al registrarlo como réplica en ese mismo propietario, recupera el color del modelo incluso al cargar la partida con 580/600 HP. En los 6.742 píxeles antes negros del recorte, ninguno sigue negro y el MAE frente a WebGL baja de 103,74 a 48,69. Los tejados siguen demasiado oscuros y rojizos en esta etapa. [WebGL, antes y después](sabana-center/comparison.png) · [Mediciones](sabana-center/metrics.json)

Al recuperar la textura quedó expuesta una segunda diferencia. El material estándar del centro entregaba su iluminación en lineal al canvas WebGPU configurado para recibir el color de pantalla. El centro aplica ahora la transferencia sRGB después de la iluminación. La réplica dañada hereda esa salida y el resto de materiales conserva su propia salida. Sobre la misma máscara de 6.742 píxeles, el error medio RGB baja de 48,69 a 13,68 de día, de 48,83 a 12,75 al atardecer y de 37,12 a 13,54 de noche. En el recorte de un centro intacto de Gran Río baja de 27,17 a 15,38 de día. Aún se distinguen diferencias en las sombras de las puertas, el relieve y la luz nocturna de los tejados. Las cuatro filas muestran Sabana en los tres horarios y Gran Río de día. Las columnas muestran WebGL, WebGPU con la textura recuperada y WebGPU con la salida corregida. [Cuatro comparaciones](sabana-center/center-transfer.png) · [Mediciones por encuadre](sabana-center/center-transfer.json) Las medias incluyen toda la imagen y no bastan para identificar el material responsable de cada píxel.

**Tono de las casas de trabajo.** La referencia artística del centro pasa a ser el poblado de su cultura. El centro comparte con las viviendas el grafo de iluminación, la sombra solar y la transición nocturna. Cada una de las cinco culturas ajusta su albedo a partir del color mediano de los tejados, ponderado por superficie y muestreado en las UV originales. La curva conserva el negro, el blanco y el orden tonal por canal. En Gran Río se comparó la misma partida Mapungubwe desde Continuar, de día, con las texturas ya cargadas. Las diez piezas del poblado y el centro usaron el mismo grafo al dibujarse. Las otras cuatro paletas se comprobaron sobre el modelo y los atlas en CPU. [Antes y después en Gran Río](sabana-center/work-house-tone.webp) · [Paletas y datos de captura](sabana-center/work-house-palette.json)


## Inventario y decisiones por componente

| Trabajo histórico y referencia elegida | Equivalente y alcance en WebGPU | Diferencia observable o condición de cierre |
|---|---|---|
| Iluminación global estilizada, perfil por bioma y `finalDaylight`. Selección histórica en `907c399f6`, integración en `325e2d6b2`, luz diurna en `0fe27b052`. | Cielo, terrenos mapeados y aldea usan ahora la gradación efectiva. La luz direccional y hemisférica de escena conservan las intensidades ligadas a la hora. | Una luz del mismo valor produce resultados distintos entre PBR estándar, terreno pintado y siluetas de follaje. Comparar por familia de material. |
| Cielo con nubes y entorno, `1954f39a8`. | Gradación y coordenadas del HDR diurno en `webgpu-native-sky`, agua y terrenos. Reutiliza instalación, mezcla y retirada de los recursos del cielo. | El fondo pasa la prueba aislada. El horizonte y la niebla también dependen de la geometría lejana, su máscara y el rango visible. |
| Suelo y vegetación continua, máscaras residentes y variación regional. | Proveedores de Sabana/Gran Río, Manglares, Volcanes y Desierto. El dueño de hierba consume los recursos que presta el terreno. | Deben conservarse UV, normales, exposición y máscaras de uso por separado. Ver matriz de biomas. |
| Holly cercano y lejano, `cb9ce9a27`, `e612c37df`. | Cuatro frondas, 32 triángulos, escalado y atlas originales. Ganancia nocturna en `b2035bef8`, selector de WebGL y corona/sombra por mata en `00123a3db`. La corona codifica el color al canvas después de aplicar el tinte del atlas. | NVIDIA confirmó los dos umbrales sobre la misma mata en la partida. En baja se mantiene la corona a ambos lados del umbral. El control aislado confirma la salida de color de día y de noche. Queda comparar los píxeles de la sombra individual. [Recibo](holly-lod.json) |
| Agua regional de dos frecuencias y reflexión ambiental, `11476b640`. Cañón atenúa la normal según el ángulo. | Grafo de agua ordinario, dos pendientes y reflejo del entorno, mezcla de noche, corrección de salida. Material de lava independiente. | Antes del fundido, el agua usaba la misma radiancia blanca de día y de noche. Se sustituyó por la media del hemisferio superior de cada panorama publicado, ponderada por ángulo sólido y comprobada contra los dos HDR. El fundido de entorno depende del reloj de presentación. Un arranque con partida pausada no demuestra por sí solo el reflejo maduro en movimiento. |
| HiSSR, `802e6b1b8`. Captura de opacos, profundidad jerárquica, muestreo de pantalla y retorno a entorno al fallar el rayo. | Existe en `webgpu-water-reflection-capture`, `webgpu-hissr-trace` y `webgpu-water-hissr`. La opción actual `qa-webgpu-water-hissr` es de desarrollo. | La captura añade un pase de escena y reducciones de profundidad. Además, el target conserva sus dimensiones iniciales al cambiar el viewport. La readmisión completa de los dos materiales y de las mallas visibles sigue pendiente. Hay que medir la transferencia del color capturado al mezclarlo con radiancia de entorno, coste con cámara móvil y ausencia de realimentación. El agua aprobada de producto emplea entorno. |
| Rebote de iluminación y oclusión ambiental geométrica en `cinematic-lighting` y `globalAO`. | Contactos residentes del terreno, sombras solares y receptores nativos. Los experimentos de rebote, visibilidad de sólidos y contactos de edificios tienen alcance propio. | Hay evidencia visual para subconjuntos de objetos. Faltan pares equivalentes para unificar rebote, autooclusión de follaje, edificio y piel animada. |
| Texturas de árboles cercanos, atlas por especie y transición a originales. | `webgpu-near-tree-material` y `webgpu-biome-props` gestionan geometría, albedo, normales, LOD y atlas residentes. | El GLSL de referencia construye una normal de copa y mezcla la iluminación según altura, humedad y máscara de hoja. Se portó esa rama al material ordinario de instancias. Los límites de la especie provienen de LOD 0 y viajan por objeto. Los lotes siguen compartiendo el material. El atlas regional recupera la transferencia de salida en las copas distantes. Faltan oclusión ambiental geométrica y equivalencia de cobertura entre los árboles 3D y sus siluetas lejanas. |
| Trabajadores y fauna. Antibrillos, pelaje y ojos, ajustes `bcaf2a00a` y `1310f236b`. | Los rosters nativos gestionan rigs y variantes de actividad, color y sombra. | Las poses lejanas en las capturas de biomas no permiten acreditar pelo, ojos ni respuesta del rostro. Hay que comparar material y pose estables en primer plano antes de cambiar variantes que comparten animación o picking. |
| Aldeas y arquitectura. `assets`, `artLighting416`, variantes de taller y materiales de ruina. | Aldea por perfil, sobre el mismo atlas y material preparado. Centro, murallas, cúpula y escombros conservan grafos específicos. | Separar poblado de centro y de puerta móvil en la evaluación. Conservar buffers y preparación en daños y recuperación. |
| Sombras, contacto y profundidad de efectos | Sombras solares y contactos en el suelo. Algunos recortes de alfa de bioma y receptores auxiliares requieren selección de QA. | Holly usa en la referencia mapa de sombra 2048 frente a 1024 en la superficie medida. Una subida global de resolución no recupera la sombra precalculada de coronas. Falta comparar humo y partículas sobre profundidad en combate. |
| Distancia, niebla y horizontes | Los módulos `webgpu-far-coverage` y `webgpu-far-impostor` cubren vegetación distante. El horizonte de terreno se verifica en Gran Cañón (25 regiones cercanas) y Desierto (12). | El relieve vuelve a aparecer en ambos biomas. Quedan diferencias de niebla y vegetación, y falta comprobar en movimiento el empalme con el terreno cercano. |

[Decisión del sustrato de Manglares](../global-visual-lab/MANGROVE-FIXED512-DECISION.md) · [Árboles de cerca](../../lighting/tree-near-retexture/RESULTADOS.md) · [AO geométrica](../../lighting/global-ao/README.md) · [Comparación de paletas de agua](../global-visual-lab/biome-water-palette-review-20261022/README.md)

## Matriz de los seis biomas

| Bioma | Referencia artística | Integración ordinaria medida | Diferencia que queda |
|---|---|---|---|
| Desierto | Duna con normal aérea, microdesgaste residual, mesorrelieve y bandas suaves. | Mismo recurso `aerial_beach_01-normal.png`, escala 1/30, amplitud 0,65 y desgaste 0,55. La arena cercana y la del horizonte comparten la niebla del perfil. | Paridad cercana del suelo comprobada de día, al atardecer y de noche. Quedan diferencias en vegetación, sombras y portones que se miden por separado. [Máscara y mediciones](terrain-sky/desert-dune-fog.json) |
| Sabana | `savannaGround=fine`, hierba continua con máscara y detalle en árboles cercanos. | Luz diurna del suelo y de la hierba, luz nocturna 1,55 y aldea graduada. El centro dañado recupera la textura y su transferencia de pantalla. El suelo regional prolonga el cauce y el terreno detrás de la aldea. | Persisten diferencias de árboles, distribución visible de cobertura y suelo en zonas de desgaste. |
| Gran Río | Suelo fino, islas de aldea, ribera terrosa, agua regional. | Suelo, luz nocturna de hierba, aldea y superficie lejana integrados. El cauce cercano usa la profundidad y la distancia al borde de la referencia. La transparencia y el reflejo del cielo se cotejaron de día, al atardecer y de noche. | Quedan la unión con el agua lejana y la continuidad del reflejo durante un movimiento sostenido. |
| Manglares | Sustrato completo, musgo en dos orientaciones, mezcla con tierra y sedimento por distancia a agua, Holly con dos rangos y caché `fixed512`. | El terreno ordinario combina tierra y musgo con su caché regional de cobertura, orientación, oclusión y rugosidad. Se verificaron 25 regiones y tres horarios desde Continuar. Holly tiene iluminación nocturna y dos rangos validados en NVIDIA. El suelo recupera la radiancia del cielo al entrar y la gradación del musgo del perfil Holly. [Comparación en tres horarios](mangrove/lighting/comparison.jpg). | El lecho óptico y la transparencia recuperan la orilla del agua regional en los tres horarios. En el estuario distante se verificaron la lámina reflectante y su recorte. Quedan el detalle del reflejo, el sedimento en la orilla cercana, los contrastes en los helechos y las sombras. [Agua antes y después](mangrove/water/comparison.jpg). Queda medir el coste al entrar nuevas regiones en cámara. [Suelo, barro y orilla](mangrove/README.md) |
| Gran Cañón | Suelo cálido en sombra, estratos y normales suavizadas, ribera equilibrada, núcleo de agua opaco, horizonte, reflexión diurna calmada. | Pared de roca proyectada en su eje dominante, arena de depósito con normal y rugosidad propias, suelo cálido y agua corregida. | El cauce cercano, la grava y la sombra proyectada por el relieve se compararon desde dos orillas en tres horarios. El error RGB medio del agua es inferior a 0,02/255 en las seis vistas. En la pared iluminada diurna queda una diferencia local de unos tres niveles RGB. Siguen pendientes la vegetación distante y el empalme en movimiento. [Cauce y pared en tres horarios](terrain-sky/gran-canon-near-shadows.webp) · [Mediciones](terrain-sky/gran-canon-near-shadows.json) |
| Volcanes | Ceniza con máscara, roca estratificada, noche de espectro frío y lava aprobada. | El suelo cercano recupera el tinte carbón, la escala y el relieve de la roca, con depósitos de ceniza. El recorte de primer plano alcanza paridad cercana a las tres horas de la prueba. | Emisión contrastada en tres sólidos y superposición de la poza comprobada desde dos orillas. Queda la transición en movimiento hacia el horizonte. [Comparación en tres horarios](regional-ground/volcanes-layered.webp) |

El control de Holly parte del guardado de Manglares del informe, con el reloj pausado de día. Encuadra una mata y cambia el FOV. En media, 69 → 61 → 59 → 66 → 69 px produce frondas, frondas, corona, corona y frondas, con el mismo anclaje y los 4.825 clumps del lote. En baja, la misma mata de su malla de menor densidad presenta la corona a 80,87 y 58 px. Los siete pasos llegan a Draw en paquetes distintos. La prueba aislada de la corona compara los mismos píxeles con incidencia del atlas original y deja el error medio de 53,74 a 0,001 niveles RGB de día y de 35,45 a 0 de noche. [Cámara, secuencias y píxeles comparados](holly-lod.json)

## Volcanes · roca y ceniza

El catálogo base de Rock035 usa escala 0,12 y relieve 0,22. El perfil WebGL aprobado cambia esos valores a 0,06 y 0,44, tiñe el albedo de carbón y suaviza las normales y el relieve donde se deposita ceniza. WebGPU ya cargaba los mismos tres atlas. Ahora usa también esos parámetros, la máscara regional de ceniza del suelo cercano y la interpolación del cruce de altura entre capas. En el suelo lejano la ceniza se calcula en coordenadas del mundo. Ambos materiales pasan por la iluminación y la presentación existentes.

| Misma partida desde Continuar, calidad media | Error RGB del recorte de roca y ceniza, antes → después | Error RGB del cuadro completo, antes → después |
|---|---:|---:|
| Día | 24,06 → 0,04 | 14,49 → 2,33 |
| Atardecer | 19,76 → 0,03 | 12,05 → 2,02 |
| Noche | 15,54 → 0,02 | 9,36 → 1,67 |

El recorte mide 180 × 96 píxeles y contiene tanto roca desnuda como ceniza. Los errores son diferencias absolutas medias por canal sobre 255. En los tres horarios se conservaron la cámara, el guardado y las 682 instancias de decoración. La prueba incluye dos cuadros por variante, con la secuencia de cámara y el reloj verificados en Draw. [WebGL, WebGPU anterior y WebGPU integrado](regional-ground/volcanes-layered.webp) · [Mediciones del primer plano, fondo y cuadro completo](regional-ground/volcanes-layered.json)

La preparación calcula la máscara una vez por material de región y utiliza el canal rojo de la textura de contexto existente. En este sobremesa, 25 máscaras de 35 × 35 ocuparon una mediana de 31,21 ms de CPU en 12 lotes de prueba. En el shader cercano se añade una lectura de altura antes del bucle de relieve. El coste de GPU por fotograma queda sin medir.

## Gran Cañón · paredes y depósitos de arena

Las tres columnas muestran WebGL aprobado, WebGPU anterior y WebGPU con el material de cañón. Las filas corresponden al día, al atardecer y a la noche. Se abrió el mismo guardado desde Continuar, con la misma cámara, calidad media y 25 regiones residentes. Los JSON de cada captura conservan la huella de la partida y los valores comparados. [Capturas alineadas](canyon/comparison.jpg) · [Mediciones y coordenadas](canyon/metrics.json)

| Recorte | Día, antes → después | Atardecer | Noche |
|---|---:|---:|---:|
| Pared izquierda | 19,94 → 4,56 | 18,53 → 1,85 | 14,95 → 0,55 |
| Arena de la ribera derecha | 19,86 → 6,32 | 19,99 → 5,05 | 17,79 → 2,69 |

Los valores son errores absolutos medios de canal RGB de 8 bits frente a WebGL. Se aprecia la veta de piedra entre estratos y la transición entre arena fina y grava. La pared retoma la proyección vertical y el contraste de bandas del original. La arena usa el mapa de color y la normal de Aerial Beach, con el mismo peso de depósito por pendiente y distancia, rugosidad y atenuación de reflejo. Una captura intermedia de día aísla el cambio de la pared. El fondo todavía corta el río al terminar el terreno cercano. La métrica del fotograma completo mezcla esta diferencia con agua y sombras. [Control intermedio de la pared](canyon/gran-canon-gpu-day-wall.png)

El material vuelve a usar tres imágenes compartidas por los 25 terrenos, 8.815.139 bytes de archivos fuente en conjunto. Cada imagen pasa por la preparación de texturas existente. El control de filtrado verifica los seis mapas del cañón y la variante separada de cada bioma. Estas capturas con la partida pausada miden apariencia; queda por medir el coste de carga y de dibujo en movimiento.

## Horizonte de Gran Cañón y Desierto

**Niebla sobre las dunas de Desierto.** En el material WebGL que dibujó la arena, la niebla mezcla el color de pantalla con la paleta atmosférica entre 90 y 480 m de profundidad de cámara. WebGPU omitía esa mezcla. En el encuadre diurno, desactivar solo la niebla en la arena WebGL redujo de 32,58 a 1,46 niveles la diferencia con el WebGPU anterior en las dunas más lejanas. Reactivarla reprodujo exactamente la imagen inicial. El material ordinario de las dunas usa ahora el mismo cálculo de niebla que el Cañón, después del color del suelo y de las raíces. El horizonte y las regiones cercanas comparten el color atmosférico de la hora presentada.

| Hora | Píxeles de duna con al menos un 25 % de niebla | Error RGB medio en esos píxeles tras el ajuste | Error de la escena completa |
|---|---:|---:|---:|
| Día | 24.862 | 0,68 | 0,95 |
| Atardecer | 18.315 | 0,33 | 1,38 |
| Noche | 18.323 | 0,28 | 1,12 |

Las parejas entraron por Continuar. De día se usó la partida de semilla 983. Para las otras dos horas se usó la partida de semilla 712 con el trabajador ya refugiado. La prueba conservó cámara, hora y guardado dentro de cada pareja. Una apertura del guardado de dos trabajadores agotó el plazo de recursos y cambiar el horario de otro guardado civil invalidó su turno. Ninguna de esas aperturas aportó píxeles a la medida. Se reutilizan las mismas mallas y el mismo pase de color. [Escenas y recortes de las dunas](terrain-sky/desert-dune-fog.webp) · [Máscaras, controles inversos y datos de cada envío](terrain-sky/desert-dune-fog.json)

En Gran Cañón, el hueco azul al final del cauce correspondía a terreno ausente. Desde **Continuar**, la partida WebGPU dibuja las paredes y el río más allá de las 25 regiones cercanas. En la partida de Desierto, el área cercana tiene 12 regiones en un rectángulo de 4 × 3. La forma que delimita el horizonte se obtiene de las regiones efectivamente presentadas. [Imágenes comparadas](horizon/comparison.jpg) · [Mediciones y coordenadas](horizon/metrics.json)

| Escena | Error RGB8 antes → después |
|---|---:|
| Fondo de Gran Cañón, día | 64,69 → 21,09 |
| Mismo recorte, atardecer | 45,94 → 11,87 |
| Mismo recorte, noche | 37,24 → 8,08 |
| Desierto, fotograma diurno completo | 19,81 → 10,35 |

Las columnas son WebGL aprobado, WebGPU sin horizonte y WebGPU con horizonte. Cada tríptico conserva huella de partida, cámara, hora y calidad. El recibo de Desierto verifica la forma rectangular tras ampliar la primera implementación, que esperaba una cuadrícula cuadrada. Las tres capturas de Gran Cañón se hicieron con el rectángulo de cinco por cinco. Los controles posteriores comprueban además la sustitución entre dos rectángulos distintos.

En las cámaras diurnas de Sabana, Gran Río, Manglares y Volcanes, el perfil aprobado de WebGL muestra suelo regional generado con `nativeFarRegionRequest` y `buildFarSceneData`. El material recorta el área residente y dibuja una costura separada. Una sonda de identificación conserva geometría, descarte, profundidad y cámara y cambia el último RGB del fragmento. A 832 × 512 se distinguen respectivamente **44.130, 33.327, 39.544 y 49.612 píxeles** de suelo y **2, 5, 0 y 30** de costura. Son píxeles de color sólido. El antialias y la vegetación cubren parte del borde. Las columnas muestran el WebGL de referencia, el suelo identificado en magenta y el WebGPU anterior a recuperar esta superficie. Para Manglares y Volcanes la última columna usa el encuadre diurno archivado `gpu-day-art`. [Imágenes alineadas](regional-ground/coverage.jpg) · [Mediciones, guardados y huellas de geometría](regional-ground/coverage.json)

El Worker regional original, con las recetas de los cuatro guardados, reproduce los recuentos de triángulos observados en el dibujo de WebGL (9.424, 10.018, 3.686 y 8.418). El puerto visual de WebGPU entrega ahora esas recetas bajo la revisión confirmada. El control comprueba el rechazo de una revisión que cambia durante la entrega y de una receta del otro tipo de horizonte. Los cuatro biomas ya consumen la receta en el horizonte de WebGPU. En Manglares dibujan además el lecho y el agua como dos superficies distintas. La comparación de identificación se repite con `QA_FAR_GROUND_IDS=true` en la captura WebGL. [Control del puerto](../../../tests/far-horizon-terrain.test.js)

En **Sabana y Gran Río**, el suelo lejano y la costura ya siguen la admisión de la partida WebGPU. El Worker original genera los vértices, las uniones con los árboles y la máscara de agua. La abertura usa los límites efectivos del terreno cercano. Las raíces preparadas para otra revisión o cobertura se descartan. Al mover la abertura dentro de una misma cuadrícula regional se reutilizan geometría y textura de la cuadrícula.

| Error medio RGB8 en la zona de suelo lejano identificada de día | Día | Atardecer | Noche |
|---|---:|---:|---:|
| Sabana, 44.130 píxeles | 40,92 → 27,81 | 38,06 → 23,38 | 32,40 → 14,52 |
| Gran Río, 33.327 píxeles | 47,91 → 32,61 | 22,62 → 23,53 | 13,21 → 12,25 |

Las seis escenas se abren desde **Continuar** en calidad media. En Gran Río al atardecer, el cauce y su margen vuelven a tener continuidad, el error de la imagen completa baja de 27,33 a 26,85 y el de la zona medida sube 0,91. El suelo distante sigue más oscuro y con más grano, y en WebGL se ven árboles más allá de la aldea que faltan en WebGPU. [Comparación en tres horarios](regional-ground/savanna-river.jpg) · [Mediciones por región y fotograma](regional-ground/savanna-river.json)

En Sabana se movió la cámara 55 m al oeste y se volvió a la posición inicial con el reloj de juego detenido. Los dibujos WebGPU 69, 76 y 83 llevan las versiones de cámara 47, 63 y 79. En la ida y vuelta se contrastó la versión del paquete de Draw con la última efectivamente enviada por el cliente. La imagen de regreso reproduce la primera con un error medio inferior a 0,01 RGB8. WebGL desplazó también el rectángulo cercano. En el recorrido WebGPU se mantuvieron las mismas 25 regiones confirmadas. El cambio de abertura y la retirada del terreno anterior tienen cobertura de prueba por CPU. El dueño de árboles distantes estaba activo en las tres observaciones, pero aún no había admitido ninguna región distante en esos instantes. La sonda se reproduce activando `QA_REGIONAL_CAMERA_TRACK=true`; para el encuadre WebGPU se añaden `QA_REQUIRE_HORIZON=true` y `QA_HORIZON_CHUNKS=25`. [Movimiento comparado](regional-ground/sabana-motion.jpg) · [Poses, envíos y límites](regional-ground/sabana-motion.json)

En una ejecución de Node 20 por guardado, el Worker original tardó 1,89 s en preparar la cuadrícula de Sabana y 1,09 s en la de Gran Río. La costura tardó 114 y 60 ms respectivamente. La cuadrícula y costura juntas ocupan 447.276 y 468.192 bytes de atributos e índices. La máscara RGBA añade 250.452 bytes por bioma con sus niveles mip. Estas medidas de preparación y tamaño excluyen el tiempo de dibujo y los demás recursos de la escena.

El canal regional transporta semilla, bioma y huellas de asentamientos bajo la revisión confirmada. El generador WASM existente crea el horizonte en un Worker, suaviza las normales de Gran Cañón y recorta la lámina de agua fuera de la zona cercana. Surface instala el grupo tras la admisión del material y comprueba la revisión y los límites otra vez antes de dibujarlo. No añade terreno al conjunto jugable. La malla de suelo lejana aporta 34.404 triángulos en Gran Cañón y 42.708 en el Desierto de esta partida. Queda medir el coste de preparación y dibujo en movimiento.

En **Volcanes**, WebGPU presenta el terreno regional con la geometría, la costura y la máscara del mismo Worker que WebGL. El material lejano aprobado usa las normales de la malla, los atlas de color y rugosidad de la roca y calcula la ceniza en coordenadas del mundo. En la partida normal, los canales de lava continúan detrás del terreno cercano. En 49.612 píxeles identificados con la referencia diurna, el error medio RGB8 baja de 60,41 a 32,85 de día, de 31,04 a 23,17 al atardecer y de 13,85 a 12,49 de noche. En la imagen completa pasa respectivamente de 30,23 a 26,16, de 21,11 a 20,13 y de 13,24 a 13,13. Los tres dibujos del candidato se tomaron con las mismas 25 regiones y revisión 3. La cuadrícula tiene 8.418 triángulos y la costura, 2.008. En una ejecución de Node 20 durante la compilación, el Worker tardó 2,32 s y 99 ms respectivamente. Atributos e índices suman 411.872 bytes y la máscara con mipmaps ocupa otros 250.452 bytes. Los tiempos corresponden a preparación fuera del dibujo. En primer plano la roca continúa más oscura y granulada; al fondo aún difieren la distribución de los árboles y la textura del terreno. [Fotografías en los tres horarios](regional-ground/volcanes.jpg) · [Mediciones y envíos de Draw](regional-ground/volcanes.json)

En **Manglares**, WebGPU dibuja el suelo regional bajo el estuario y una lámina transparente a la misma altura que en WebGL. El suelo combina los atlas de musgo y barro con la mezcla de la variante lejana aprobada. El agua lee profundidad, cobertura y distancia a la orilla en las muestras del Worker, usa los reflejos y el reloj del agua cercana, y recorta la zona cercana ya residente. En las tres imágenes se confirmaron 25 regiones y sus 25 cachés de suelo cercano. En la zona de suelo lejano de referencia (39.544 píxeles), el error RGB8 es 46,50 → 37,44 de día, 22,32 → 26,62 al atardecer y 14,72 → 13,66 de noche. En el fotograma completo es 23,94 → 22,16, 16,87 → 16,92 y 10,99 → 10,50 respectivamente. Las palmeras distantes, la densidad de vegetación y el tono del terreno siguen difiriendo. [Tres horarios desde Continuar](regional-ground/manglares.jpg) · [Mediciones](regional-ground/manglares.json)

Al teñir solo la salida de color del agua regional de verde, conservando su opacidad y la profundidad de escena, quedaron 5.189 píxeles verdes sólidos en WebGL y 6.127 en WebGPU. Coinciden 4.488. En esos píxeles el error diurno frente al agua original baja de 16,28 a 8,73. En los 5.189 de la referencia completa baja de 18,73 a 12,19. Las dos escenas tienen distinta cobertura de árboles y distinto rectángulo de terreno cercano. El ensayo se reproduce con `QA_FAR_WATER_IDS=true`; la primera columna muestra las imágenes ordinarias y la segunda identifica los píxeles de agua lejana. [Identificación de superficie](regional-ground/manglares-water.jpg) · [Cobertura, cámara y envíos](regional-ground/manglares-water.json)

Con la receta de ese guardado, la cuadrícula tiene 3.686 triángulos, la costura 2.064 y la lámina ocho alrededor del rectángulo cercano. En Node 20 el Worker tardó 1,92 s en generar la cuadrícula, máscara y lecho y 37 ms en la costura. La máscara con mipmaps ocupa 998.676 bytes y la textura óptica 749.956 bytes. Dos rectángulos dentro de la misma cuadrícula comparten el lecho hasta la retirada del último dibujo. [Control de recorte y retirada](../../../tests/webgpu-regional-ground.test.js)

En la imagen de Desierto, el fondo de WebGL pierde contraste con la distancia. En Gran Cañón, las formas grandes de agua y sombra siguen siendo más uniformes en WebGPU. El horizonte solo se instala con una cobertura cercana rectangular completa. Durante una transición con cobertura parcial se oculta la malla anterior si su abertura ya no coincide; queda por acreditar la continuidad visual de ese cambio en una partida en marcha. Al mover 54 m la cámara hacia el oeste de Gran Cañón y regresar, WebGL trasladó una columna la cuadrícula. En WebGPU cambió la zona de navegación solicitada, mientras los 19 cuadros distintos enviados conservaron las mismas 25 regiones y el horizonte de la revisión 11. El extremo oeste pierde la vista del paisaje en ambos motores. Queda por comprobar el empalme durante un cambio efectivo de regiones residentes. [Recorrido y regiones de cada motor](horizon/gran-canon-camera-travel.json)

El control del puerto rechaza revisiones caducadas. En la prueba de recorte, el área de los triángulos del agua lejana que queda dentro de la zona cercana es cero. [Controles de terreno confirmado](../../../tests/far-horizon-terrain.test.js) · [Controles de geometría y admisión](../../../tests/webgpu-horizon.test.js)

**Decoración de Gran Cañón durante el movimiento.** Desde una cámara situada por encima de la pared se veían rocas, matas y agujas sobre una franja que WebGL dejaba despejada. WebGPU aplica ahora a esa decoración el radio del perfil aprobado, una región alrededor de la cámara en calidad media y dos en alta. Las dos acacias del catálogo conservan su transición propia. Las mallas siguen residentes al salir del radio y vuelven a mostrarse al regresar.

El contraste abrió el mismo guardado por **Continuar**, con el reloj de dibujo detenido a 367,65 s. En la primera vista, 24.827 píxeles cambiaron más de 12 niveles RGB de media al alternar solo la cobertura de decoración. El error respecto a WebGL en esos píxeles bajó de 88,17 a 8,38 sobre 255. En el fotograma completo bajó de 11,06 a 6,40. A 54 m al oeste el error bajó de 76,25 a 6,96 en los 677 píxeles afectados. Al volver, WebGPU reprodujo el primer encuadre píxel por píxel. En un recorte despejado de 192 × 84 píxeles de la meseta occidental, la diferencia media de luminancia entre vecinos horizontales fue 1,07 en WebGL y 6,95 en WebGPU, tanto antes como después del ajuste. El contraste del filtrado se recoge a continuación. Las 25 regiones cercanas de WebGPU permanecieron residentes durante este recorrido. [Comparación en las dos posiciones](horizon/gran-canon-overlook.webp) · [Cámaras, reloj, regiones y métricas](horizon/gran-canon-overlook.json)

**Grano y brillo de la meseta occidental de Gran Cañón.** El atlas de 1024 × 1024 ya tenía sus once niveles de detalle. En el shader generado, el cálculo de las coordenadas del atlas quedaba dentro del bucle de relieve. Los píxeles distantes se saltaban ese bucle y perdían las derivadas que el filtro necesita para elegir el nivel apropiado. Ahora el material calcula ambas derivadas antes de la bifurcación. En los 16.128 píxeles de la meseta, la variación media de luminancia entre vecinos pasó de 6,95 a 1,06 frente a 1,07 en WebGL.

Quedaba un reflejo más claro sobre la arena. Al igualar el mínimo de rugosidad de 0,86 del perfil seco, el recorte difirió en 0,013 niveles RGB8 de la referencia WebGL con la niebla desactivada. El material de Cañón aplica ahora la misma niebla de escena que la referencia a partir de 90 m de profundidad de cámara, con la mezcla de día y noche del perfil. El error RGB medio diurno del recorte bajó de 8,78 a 0,011 sobre 255. En el cuadro completo bajó de 8,55 a 2,74. En este punto de la comparación todavía difería la distribución de piedras y matas por delante de la meseta. [Recortes y vistas de la partida](terrain-sky/gran-canon-plateau-filter.webp) · [Cámaras, envíos y contribuciones del material](terrain-sky/gran-canon-plateau-filter.json)

| Hora de la partida | Error RGB medio en la meseta (sobre 255) | Mayor diferencia por canal | Píxeles con diferencia superior a 2/255 |
|---|---:|---:|---:|
| Día, 100,60 s | 0,0112 | 1 | 0 de 16.128 |
| Final del atardecer, 303,00 s | 0,0112 | 1 | 0 de 16.128 |
| Noche, 371,65 s | 0,0115 | 1 | 0 de 16.128 |

Cada pareja utiliza el mismo guardado, cámara y reloj de dibujo en ambos motores. A los 303 s la mezcla nocturna ya alcanzaba el 99,93 %. La captura de este recorte acredita esa parte final de la transición. La corrección de derivadas también se verificó en el shader compilado de Sabana, Gran Río y Volcanes. La comparación de píxeles de este apartado corresponde a Gran Cañón.

**Piedras y vegetación baja en el mirador de Gran Cañón.** El perfil WebGL selecciona la malla de cada objeto por distancia a sus límites y por calidad. La vegetación baja deja de dibujarse a partir de 64 m en calidad media. WebGPU ya aplicaba esa selección a los árboles y arbustos. Ahora usa el mismo selector para la vegetación baja, las piedras y los restos de Gran Cañón. La sustitución de mallas pasa por la preparación que ya gestiona la decoración de cada región.

En la cámara occidental, los 123 ejemplares de hierba, áloe y suculenta de WebGL ocupaban los mismos lugares en WebGPU, que además mostraba 340 ejemplares más allá de su alcance visual. Tras el cambio, coinciden las 426 identidades y el número de índices de la malla seleccionada para cada una (todas las especies observadas, ranuras 2–16). La geometría de esa selección pasó de 1.216.744 a 576.815 triángulos antes del recorte de cámara, la misma cifra que en WebGL. Es un recuento de geometría presentada por las regiones visibles; estos fotogramas no miden tiempo de GPU. [Comparación desde ambos encuadres](horizon/gran-canon-plateau-decor.webp) · [Identidades, selección y diferencias de píxeles](horizon/gran-canon-plateau-decor.json)

| Encuadre diurno desde Continuar | Instancias WebGL / WebGPU anterior / final | Error RGB del fotograma anterior → final, sobre 255 |
|---|---:|---:|
| Salida | 268 / 621 / 268 | 1,73 → 0,58 |
| 54 m al oeste | 426 / 766 / 426 | 2,74 → 0,89 |
| Regreso | 265 / 621 / 268 | 1,73 → 0,58 |

En el regreso coincidieron las 265 identidades y mallas de la referencia. WebGPU retuvo tres plantas adicionales. En la vista occidental, 11.844 píxeles cambiaron más de 12 niveles RGB de media al corregir la selección y su error medio frente a WebGL pasó de 66,61 a 2,01.

De los 425.984 píxeles de la vista occidental final, 389.253 quedaron a dos niveles o menos por canal de WebGL (91,4 %). En la salida fueron 400.008 (93,9 %). Durante el desplazamiento, el registro enlazó 15 posiciones intermedias de cámara en la ida y 19 en la vuelta con envíos de Draw antes del cambio. Con las mallas corregidas observó 9 y 11. El mayor intervalo entre dos paquetes **nuevos** en esos dos tramos pasó de 433/432 ms a 800/667 ms. La sonda omite los dibujos repetidos de un mismo paquete y los extremos incluyen el asentamiento del encuadre. Queda abierta la medición del coste de preparar las sustituciones durante el movimiento.

**Cobertura en los otros biomas.** Se reconstruyeron desde cada guardado las nueve regiones centrales y se compararon las instancias que seleccionan el LOD WebGL y el proveedor WebGPU para las mismas cámaras diurnas. En las plantas, piedras y restos examinados, WebGPU preparó 1.136 instancias adicionales en Manglares, 804 en Sabana, 600 en Volcanes, 246 en Gran Río y 12 en Desierto. En este control de Gran Cañón coincidieron las 227 instancias y las 227 mallas. El recuento incluye modelos que quedan fuera del encuadre. Manglares presenta la mayor diferencia de población y queda pendiente de localizar en la imagen las especies afectadas. [Censo por bioma y límites de la medición](horizon/gran-canon-plateau-decor.json)

### Decoración ordinaria de los seis biomas

Las matas, piedras y restos de los seis biomas usan ya el radio de decoración y el nivel de detalle por distancia del perfil WebGL. En Sabana el exceso se apreciaba sobre todo detrás del poblado, donde piedras y arbustos ocupaban la orilla. Se abrió la misma partida por Continuar en calidad media, con cámara y hora fijas. Cada censo de las categorías 7 a 16 se repitió en dos cuadros. En los tres encuadres de la tabla coinciden el identificador de cada instancia y el número de índices de su malla.

| Encuadre | Instancias WebGL | WebGPU anterior | WebGPU integrado | Error RGB medio del cuadro, antes → después (sobre 255) |
|---|---:|---:|---:|---:|
| Sabana, día | 843 | 4.994 | 843 | 7,01 → 2,67 |
| Gran Río, día | 338 | 1.914 | 338 | 4,72 → 3,28 |
| Volcanes, atardecer | 682 | 3.849 | 682 | 13,13 → 12,05 |

Las tres columnas de imágenes muestran WebGL, WebGPU con la niebla ya corregida y WebGPU con la selección de decoración integrada. En Volcanes aún se aprecia una diferencia extensa en la roca y la ceniza del primer plano. El control de CPU también cotejó los seis catálogos con las nueve regiones centrales de cada guardado. Para Desierto queda pendiente la comparación de píxeles de esta modificación. [Capturas comparativas](horizon/regional-decoration.webp) · [Mediciones y censos](horizon/regional-decoration.json)

**Desplazamiento en Sabana.** Al mover la cámara 54 m hacia el oeste, WebGL mostró 850 instancias y WebGPU 788. Al regresar se recuperaron las mismas 843 del inicio. Al reconstruir las nueve regiones para la posición occidental exacta, ambos selectores producen 851 instancias. Las 63 que faltan en WebGPU respecto a esa reconstrucción pertenecen a tres regiones occidentales, con 16, 33 y 14 instancias. Las 788 restantes conservan la malla esperada. Queda abierta la cobertura de decoración al cruzar el borde del terreno residente. [Ida y vuelta](horizon/regional-decoration-motion.webp) · [Cámaras, envíos y error por posición](horizon/regional-decoration-motion.json)

## Criterios de promoción de variantes

La caché de Manglares se eligió por comparación específica. Su decisión histórica incluye ensayos ABAB en baja con ahorros de 2,33–3,10 ms GPU frente al cálculo sin caché. Añadir ese cálculo completo por fragmento al material ordinario de WebGPU ignoraría la razón de la solución aprobada. La evaluación del reemplazo debe incluir admisión por región, invalidación de máscara, bordes y mipmaps, día/noche y una cámara que cruce regiones. [Resultados originales](../global-visual-lab/MANGROVE-FIXED512-DECISION.md)

Las pruebas de paleta de agua documentan que la variante intermedia de Manglares resultaba demasiado gris. Los experimentos de bandas regulares de reflejo y de costra de lava tampoco constituyen por sí mismos una mejora aprobada. El punto de comparación es la selección final y su imagen, con los reflejos opcionales ensayados por separado. [Paleta y valoración por bioma](../global-visual-lab/biome-water-palette-review-20261022/README.md) · [Evaluación de lava](../global-visual-lab/volcanic-lava-art-approval-20261023.md)

La paridad de una escena completa sigue abierta. Los resultados acreditan la transferencia del cielo y de fluidos, y la presencia de varios materiales portados en partidas normales. La revisión de los siguientes cambios puede reutilizar las mismas partidas y cámaras, con recortes específicos de hojas, cauce, horizonte o actor y el mismo reloj de presentación.

### Arbolado regional y radio de decoración de Manglares

El barro de la aldea ya alcanza paridad cercana en los tres horarios de la cámara fija. Tras recuperar el reflejo del cielo y la mezcla del parche con el musgo, el error medio RGB8 en 1.450 píxeles bajó de 23,16 a 2,31 de día, de 21,11 a 2,10 al atardecer y de 18,97 a 1,67 de noche. [Comparación ampliada](mangrove/mudblend.webp) · [Mediciones por zona](mangrove/mudblend.json)

En la vista del poblado de semilla 123, WebGPU preparaba al máximo detalle las piedras, plantas y restos dentro del radio de decoración. La partida ordinaria aplica ahora también la selección por distancia a esos modelos. Al abrir el mismo guardado en cada motor coincidieron las 1.059 instancias y el número de índices de cada malla a mediodía, al atardecer y de noche. Las nueve regiones centrales preparaban 4.621.526 triángulos para estos modelos y ahora preparan 515.978. Son recuentos anteriores al recorte de cámara. La comparación no midió tiempo de GPU.

En la vista diurna, 185 de los 425.984 píxeles cambiaron más de 12 niveles RGB8 de media. Los 185 se mantuvieron estables al repetir las capturas. Su error medio frente a WebGL bajó de 44,10 a 2,34. La fila inferior de la imagen amplía la zona de 96 × 64 con más píxeles cambiados. Las medias finales del fotograma completo son 4,29 de día, 3,51 al atardecer y 2,67 de noche. En el rectángulo de barro de la aldea persisten errores de 23,16, 21,11 y 18,97 respectivamente. El material WebGL ordinario mezcla el barro con el sustrato mediante la distancia al contorno e interpola las normales del terreno. El material WebGPU aún dibuja el parche por separado con su propia iluminación. [Comparación diurna](mangrove/trees/decoration-lod.webp) · [Mediciones, cámara y envíos en los tres horarios](mangrove/trees/decoration-lod.json)

En los seis guardados y cámaras de la matriz, las dos réplicas generaron los mismos 4.109 árboles en 1.018 regiones consultadas. Coinciden la identidad, el modelo, la posición, la rotación y la escala por eje de cada árbol. En la partida de Manglares, la preparación de WebGPU fue progresiva. Una primera observación pasó de 9 a 133 regiones admitidas y el paisaje aún cambiaba. El capturador admite `QA_REQUIRE_TREE_COVERAGE=true` para esperar a que el conjunto solicitado esté admitido, se mantenga la revisión y haya dos envíos de Draw. [Huellas por bioma](mangrove/trees/population.json)

A calidad media, WebGL dibuja los arbustos, rocas y plantas decorativas hasta una región alrededor de la región de la cámara. WebGPU dibujaba también los de la segunda fila de regiones residentes. Con las 170 regiones de árboles admitidas en ambos controles WebGPU, una sonda que ocultaba únicamente esa decoración exterior recuperó el claro detrás del poblado. El dueño de los modelos en WebGPU aplica ahora en Manglares el radio del perfil aprobado a la imagen, las sombras de escena y la oclusión de las selecciones. Los árboles y los modelos de orilla recortados conservan su propio tratamiento. El radio pasa a dos regiones en calidad alta. [Comparación diurna](mangrove/trees/comparison.jpg)

Desde Continuar, con la misma cámara, hora y guardado, el error medio RGB de la escena diurna bajó de 23,38 a 20,95 sobre 255. En la franja horizontal de paisaje entre las filas 30 y 154 bajó de 40,34 a 32,10. Las capturas finales de día, atardecer y noche alcanzaron 170/170 regiones, con 25 regiones de terreno residentes. Al atardecer y de noche persisten el exceso de verde del terreno y las copas distantes más oscuras. El tiempo de aparición del arbolado al entrar sigue pendiente de mejora. [Mediciones y envíos](mangrove/trees/measurements.json) · [Atardecer](mangrove/trees/after-twilight.png) · [Noche](mangrove/trees/after-night.png)

### Color del atlas de árboles distantes

El atlas contiene RGB lineal premultiplicado por alfa y almacenado en sRGB. Ambos motores lo decodifican, mezclan las vistas y las dos horas de iluminación y dividen el RGB por alfa. El material WebGL aprobado aplica después `colorspace_fragment` con `toneMapped=false`. En el canvas WebGPU ordinario, configurado con `LinearSRGBColorSpace`, faltaba esa última transferencia. El material de árboles la aplica después de la división, conservando alfa, y deja la conversión a Three cuando el renderizador ya tiene salida sRGB. El WGSL mantiene ocho lecturas de textura. [Recortes de las copas, día y noche](mangrove/trees/atlas/comparison.jpg)

Con la cámara del poblado de Manglares se marcó en magenta únicamente el color de las tarjetas de árboles, conservando geometría, alfa y profundidad, en cada backend. En los 13.840 píxeles sólidos comunes de día, el error medio RGB bajó de 57,81 a 24,90 sobre 255. El brillo medio ponderado pasó de 58,79 a 120,37, frente a 124,71 en WebGL. De noche, en 16.881 píxeles comunes, el error bajó de 38,12 a 15,39 y el brillo pasó de 17,09 a 64,62, frente a 64,42. El error de la imagen completa también bajó en los tres horarios. Todas las capturas WebGPU comparadas tenían las 170 regiones admitidas. La sonda se reproduce con `QA_FAR_TREE_IDS=true` y, en WebGPU, `QA_REQUIRE_TREE_COVERAGE=true`. [Imágenes, máscaras y mediciones](mangrove/trees/atlas/measurements.json)

Tras corregir el atlas aún se veía una trama en las palmeras a distancia intermedia. WebGL usaba la transición suave del perfil aprobado y WebGPU repartía píxeles entre las dos representaciones mediante una matriz de 8 × 8. De día, las máscaras de tarjetas cubrieron 16.690 píxeles en WebGL y 19.465 en WebGPU. Estas cifras miden la salida de las tarjetas, incluidos los recortes y la composición con la escena. El coste temporal del cambio de color aún no se ha aislado.

### Fundido de las copas con la distancia

En Manglares, el atlas sigue la base del árbol rotada y escalada. La distancia al mismo punto y la elevación de la cámara gobiernan la mezcla en ambos dibujos. En la vista media, el recorte de palmeras mide ahora 4,65 / 3,50 / 2,31 de error RGB8 frente a WebGL de día, al atardecer y de noche. La niebla de las copas enteramente lejanas también está verificada en esta partida. En el interior de las máscaras opacas, 41.497 de 41.499 muestras coinciden con WebGL a un nivel por canal o menos. Quedan diferencias de sombra al mirar desde arriba. [Niebla de las copas](mangrove/trees/atlas-fog.webp) · [Mediciones por hora](mangrove/trees/atlas-fog.json). [Tres horas](mangrove/trees/atlas-distance.webp) · [Cámara elevada](mangrove/trees/atlas-distance-high.webp) · [Mediciones](mangrove/trees/atlas-distance.json)

En el recorrido ordinario WebGPU, el árbol 3D y su silueta lejana se mezclan ahora por opacidad durante el cambio de distancia. La geometría plenamente visible conserva la escritura de profundidad. En cada lote se ordenan de atrás hacia delante las instancias en transición, usando la cámara que va a dibujar. La selección por rayo conserva los índices de la geometría fuente. Solo el modelo 3D proyecta sombra. El mismo propietario prepara las cuatro variantes de color antes de sustituir la fuente.

Se cargó la misma partida de Manglares desde Continuar en los tres horarios, con las 170 regiones de árboles admitidas y 25 de terreno. En el recorte de las palmeras delanteras (340 × 97 píxeles), la diferencia cruzada media en cuadros de 2 × 2 detecta la trama visible en hojas y troncos. Una textura natural también contribuye a la cifra. La comparación conserva ese detalle mediante el recorte WebGL de referencia. De arriba abajo, el tríptico muestra WebGL, WebGPU con trama y WebGPU con el fundido integrado. [Comparación diurna](mangrove/trees/transition/day-comparison.jpg)

| Hora | Trama WebGL | WebGPU anterior | WebGPU actual | Error RGB del recorte, antes → después (0–255) |
| --- | ---: | ---: | ---: | ---: |
| Día | 6,15 | 14,62 | 7,20 | 31,34 → 30,32 |
| Atardecer | 4,82 | 12,51 | 5,88 | 23,89 → 22,96 |
| Noche | 3,55 | 9,59 | 4,20 | 14,82 → 14,04 |

A la hora nocturna se desplazó la cámara 55 m al oeste y se volvió a la posición inicial. Draw presentó las versiones de cámara 45, 61 y 77 con la simulación detenida en el mismo instante. Los dos últimos cuadros aún estaban recibiendo árboles (143 y 141 de 170 regiones), por lo que sirven para comprobar el movimiento y el envío. Las mediciones de imagen se calcularon sobre las tres vistas fijas con residencia completa. [Desplazamiento nocturno](mangrove/trees/transition/night-travel.jpg) · [PNG, mediciones y condiciones de captura](mangrove/trees/transition/measurements.json)

El coste adicional potencial son dos dibujos transparentes por lote en transición. En el encuadre fijo 27 lotes estaban en esa franja. Un par consecutivo de 5,6 s diurnos sobre la GTX 1660, a 30 Hz, dio 169 y 171 muestras. La mediana de tiempo de pared de la función de dibujo pasó de 8,83 a 6,81 ms y el percentil 95 del intervalo de presentación pasó de 38,09 a 39,75 ms. El par incluye repeticiones del cuadro y hubo distinta carga de CPU durante el arranque. Un tiempo de GPU aislado y la cadencia en movimiento a 60 Hz siguen pendientes.

El verde del suelo, las siluetas de algunas copas y la forma de sus sombras aún difieren. El cambio conserva la distancia conservadora al borde de cada árbol que utiliza el propietario WebGPU para mantener cobertura 3D. También queda por comparar el fundido en otros biomas en movimiento.

## Orilla y reflejo del cielo en Gran Río

Cerca de la cámara, la lámina opaca de WebGPU tapaba la tierra hasta el borde de los triángulos. La partida ahora calcula la profundidad y la distancia a la orilla con la misma función que WebGL. El Worker de terreno aprovecha el campo que ya tiene para esa región y entrega el mapa junto con la máscara de suelo. En las imágenes se aprecia la tierra bajo el agua somera en primer plano y se distinguen los mismos brillos del cielo al cambiar de orilla. En el encuadre A sigue habiendo una diferencia visible en los árboles y el suelo del fondo. [Comparación desde Continuar](terrain-sky/gran-rio-water-bank.webp)

| Hora y vista | Coincidencia de la superficie de agua, antes → después | Error RGB medio en agua y margen, antes → después (0–255) | Píxeles clasificados como agua solo en WebGPU, antes → después |
| --- | ---: | ---: | ---: |
| Día A | 83,98 % → 99,04 % | 7,97 → 0,41 | 36.728 → 62 |
| Día B | 94,81 % → 99,87 % | 2,53 → 0,08 | 13.138 → 20 |
| Noche A | 83,80 % → 99,07 % | 3,28 → 0,12 | 37.124 → 7 |
| Noche B | 94,75 % → 99,87 % | 1,18 → 0,02 | 13.280 → 13 |

La coincidencia es la intersección dividida por la unión de las máscaras del agua. El error RGB usa toda la unión. Cada pareja parte del mismo guardado y compara cámaras y relojes efectivos del dibujo alineados. La columna anterior recupera el material opaco en el arnés. Las sesiones anterior y posterior alcanzaron la pausa en instantes ligeramente distintos, por lo que cada una tiene su propia referencia WebGL. En las zonas que ambos motores identifican como agua, el mayor error medio tras el cambio es de 0,0133 niveles RGB sobre 255. [Tiempos de dibujo, cámaras, luz y mediciones](terrain-sky/gran-rio-water-bank.json)

Quince regiones húmedas producen exactamente los mismos 176.200 bytes de lecho que WebGL. Las otras cinco regiones están secas y prescinden del mapa. En dos regiones húmedas, calcular el lecho añadió medianas de 4,61 y 11,25 ms durante la preparación en CPU, medidas en diez pares alternos por región con el campo WASM ya creado. La región seca varió 0,01 ms. Falta medir el coste GPU del material transparente. La comparación cubre el reflejo del cielo del perfil aprobado. El experimento HiSSR tiene además un pase de escena pendiente de validación.

**Reflejo al atardecer en Gran Río.** A los 300,25 s, los dos materiales mezclaban los panoramas de día y noche con el mismo peso nocturno del 45,12 %. En el encuadre A, la coincidencia del área de agua fue del 99,05 % y el error RGB medio sobre la unión de las máscaras fue de 0,28/255. La vista cenital B mostraba solo agua. Allí los 425.984 píxeles entraron en ambas máscaras, con un error medio de 0,002/255. Desde la orilla opuesta C, la coincidencia fue del 99,87 % y el error 0,064/255. Se distinguen los mismos reflejos de las nubes y la misma forma de la orilla en primer plano. Al fondo de A aún falta vegetación en WebGPU. [Tres vistas WebGL y WebGPU](terrain-sky/gran-rio-water-twilight.webp) · [Hora, luz, cámaras y mediciones](terrain-sky/gran-rio-water-twilight.json)

El primer intento de detener el reloj desde el navegador llegó a los 366,50 s y quedó en noche cerrada. Para tomar el atardecer, el arnés suministró pasos de 50 ms a la entrada de reloj del juego y usó la pausa ordinaria. Se cotejaron la hora efectiva de Draw y la del material WebGL en cada posición. Estos son tres encuadres estáticos de un mismo atardecer.

## Franja somera de Gran Cañón

Desde **Continuar**, con la hora original del guardado y su reloj en marcha, la escena WebGPU de Gran Cañón presentaba inicialmente un borde recto y azul donde WebGL deja ver la grava. Se detuvo la partida a 370,25 s tras la preparación del entorno. Las dos vistas nocturnas comparten cámara, hora de simulación y reloj efectivo de material. En la primera, WebGPU cubre 32.171 píxeles adicionales con agua; en la segunda, 53.863. Todos los píxeles clasificados como agua en WebGL están dentro de la máscara WebGPU. La coincidencia de áreas es del 85,27 % y el 82,32 %. La máscara se obtuvo con un segundo dibujo de identificación que conserva la profundidad y la transparencia del agua. [Dos vistas de la orilla](terrain-sky/gran-canon-water-bank-baseline.webp) · [Dibujos, coberturas y errores RGB](terrain-sky/gran-canon-water-bank-baseline.json)

El perfil aprobado de Gran Cañón emplea un interior opaco que escribe profundidad y una orilla translúcida con umbrales de profundidad propios. WebGPU ya reproduce la atenuación diurna de la normal del reflejo, y ahora prepara el mapa del lecho cercano en el mismo Worker visual que usa Gran Río. En la cuadrícula de 25 regiones del encuadre del Cañón, ocho tienen agua. Consultar el campo WASM por cuadrícula recuperó exactamente los 93.064 bytes del lecho WebGL de esas ocho regiones. De sus 23.266 muestras, 2.384 tienen una profundidad entre 9 y 40 cm. En cada región húmeda se admite una malla adicional para el interior. Ambas partes comparten la geometría y la textura del lecho. [Máscara de la referencia](../../../src/rendering/natural-water-edges.js) · [Separación del interior opaco](../../../src/rendering/water-opaque-core.js) · [Material WebGPU](../../../src/rendering/webgpu-water-material.js)

En la partida corregida, los dibujos 62 y 74 corresponden al reloj pausado de 370,602 s. Se observó el material opaco que escribe profundidad en el cauce y el transparente que deja ver la grava en la orilla. De los 32.171 y 53.863 píxeles de agua adicionales quedan 400 y 620. En ambas vistas la máscara de WebGPU contiene todos los píxeles de agua de la referencia. El error RGB medio sobre la unión de las máscaras bajó de 6,94 a 3,54 y de 7,59 a 4,50 sobre 255. En el área común el agua todavía tiene unos 3,0 y 3,8 niveles de luminancia adicionales. El primer intento tras el cambio capturó en la vista A un dibujo de un instante previo a la pausa. Las medidas publicadas exigen el mismo reloj de dibujo en ambas vistas, incluida la máscara. El contraste posterior incluye día y atardecer. El movimiento sostenido queda pendiente. [Referencia y producto antes y después](terrain-sky/gran-canon-water-bank.webp) · [Mediciones y materiales observados](terrain-sky/gran-canon-water-bank.json)

## Sombra del relieve sobre el cauce y la grava de Gran Cañón

Las regiones cercanas del terreno del Cañón ya proyectan sombra en la partida WebGPU. La pared de roca vuelve a oscurecer el agua y la grava a sus pies. En las dos vistas nocturnas originales, repetir el dibujo anulando solo la sombra direccional en el material de agua de ambos motores redujo el error medio de 3,41 a 0,005 y de 4,45 a 0,008 sobre los píxeles sólidos comunes del agua sin recorte. El contraste usó la misma partida en pausa, cámara, fase del reflejo y textura. [Orillas antes de integrar la sombra](terrain-sky/gran-canon-water-hours.webp) · [Métricas originales](terrain-sky/gran-canon-water-hours.json)

Una primera adaptación que dibujaba ambas caras en el mapa de sombras oscureció la pared que debía seguir al sol. Para ese terreno WebGL usa un material frontal y su pase PCF escribe las caras traseras. Three WebGPU toma por defecto la cara del material de color. La receta del Cañón fija ahora la cara trasera en el pase de profundidad. En un recorte diurno de 180 × 44 píxeles de la pared, el error RGB medio fue de 1,93 antes del cambio, 42,84 en el candidato a dos caras y 2,94 en el definitivo. En la grava del mismo encuadre pasó de 26,86 a 2,13.

| Hora | Error RGB anterior A / B | Error RGB final A / B | Coincidencia de superficie A / B | Píxeles con algún canal a más de 2/255, A / B |
|---|---:|---:|---:|---:|
| Día | 5,39 / 6,69 | 0,0123 / 0,0095 | 99,943 / 99,967 % | 134 / 102 |
| Atardecer | 4,23 / 5,31 | 0,0104 / 0,0070 | 99,964 / 99,980 % | 38 / 58 |
| Noche | 3,54 / 4,50 | 0,0036 / 0,0021 | 99,990 / 99,995 % | 0 / 4 |

Cada valor de error corresponde a la unión de las máscaras de agua de una pareja WebGL/WebGPU a igual reloj. Las cuatro columnas de la imagen reúnen la pareja anterior y la pareja final. El guardado original conserva su hora de noche. Para día y atardecer se varió la hora inicial conservando la partida y el tiempo transcurrido. Al atardecer las dos parejas captaron distintas fracciones de luz nocturna (69,9 % antes y 45,1 % después). [Seis pares antes y después](terrain-sky/gran-canon-near-shadows.webp) · [Cámaras, envíos, regiones, recortes y controles](terrain-sky/gran-canon-near-shadows.json)

En cada una de las seis vistas finales, el último pase de sombra observado dibujó 22 regiones y 101.376 triángulos de las mallas ya residentes. El color y la sombra usan las mismas posiciones e índices. Estas capturas fijas miden la imagen y la geometría enviada. Quedan por medir el coste temporal del pase y la continuidad al cambiar las regiones visibles en movimiento.

### Gran Cañón al abrir una partida pausada

En la captura diurna anterior al ajuste, el río aparecía demasiado uniforme. Draw presentaba el guardado a los 367 s. El panorama y el mapa de normales de las olas ya estaban subidos y confirmados. La activación estaba fechada a esos mismos 367 s, por lo que ambos recursos tenían peso cero al comenzar su fundido de medio segundo de simulación. La pausa mantiene ese peso.

Se mantuvieron fijos el reloj, la geometría y la cámara, y se varió únicamente el peso de cada recurso en el shader del agua. En los 74.938 píxeles de agua opaca, el error medio RGB frente a WebGL fue **13,63** con el material ordinario, **13,67** con solo las normales de ola, **2,26** con solo el panorama y **1,32** con ambos. Al restaurar los pesos de producto se reprodujeron exactamente los píxeles iniciales del agua. El color depende principalmente del panorama y las normales recuperan el detalle de las ondulaciones. [Comparación en el cauce](terrain-sky/gran-canon-paused-reflection.webp) · [Cuadros, relojes y medidas](terrain-sky/gran-canon-paused-reflection.json)

En la partida ordinaria, las texturas que terminan de cargarse en la misma pausa de apertura muestran ahora el panorama y las ondulaciones en cuanto se confirma su publicación. Si la partida ya avanzó, conservan el fundido de medio segundo. La elección queda en el registro de recuperación para que una sustitución de Draw respete el aspecto que ya se había mostrado. El primer intento comparaba el reloj del shader, redondeado hacia abajo, con el de la partida. En hardware se mantenía el agua plana. La comparación definitiva usa los dos instantes de publicación con la precisión original.

Al reabrir el guardado en NVIDIA, el error medio frente a WebGL bajó de **13,63 a 1,32** niveles RGB en el agua opaca y de **3,66 a 1,24** en la escena. En 71.683 de los 74.938 píxeles de agua, los tres canales difieren como máximo en dos niveles. Se recuperan la variación de azul y las ondulaciones que se ven junto a las casas. La sustitución durante el fundido se comprobó en pruebas deterministas. [WebGL, WebGPU anterior y WebGPU integrado](terrain-sky/gran-canon-settled-opening.webp) · [Medidas y condiciones de captura](terrain-sky/gran-canon-settled-opening.json)

### Agua de los poblados al abrir en pausa

Se repitió la apertura diurna desde Continuar con el panorama y las ondulaciones confirmados. El error medio absoluto se expresa en niveles por canal RGB de 0 a 255. La muestra se seleccionó por el color del agua en WebGL antes de comparar los dos dibujos de WebGPU.

| Poblado | Píxeles de agua cercana | Error anterior | Error integrado | Error de escena antes → después |
|---|---:|---:|---:|---:|
| Sabana | 1.637 | 11,68 | 0,30 | 2,67 → 2,60 |
| Gran Río | 1.664 | 12,31 | 0,21 | 3,28 → 3,19 |
| Manglares | 2.006 | 11,56 | 0,07 | 1,87 → 1,79 |

Los tres recortes recuperan el dibujo de las ondulaciones al mismo reloj de apertura. [Capturas antes y después](terrain-sky/water-paused-villages.webp) · [Medidas y guardados](terrain-sky/water-paused-villages.json)

En Sabana, una fila de regiones de 48 m separaba los límites del suelo cercano en los dos motores. De los 1.419 píxeles de agua seleccionados al fondo, 801 pertenecían al suelo regional en ambos y diferían en **0,05** niveles RGB. En otros 547, WebGL dibujaba suelo regional y WebGPU dibujaba la superficie de agua cercana. Ahí la diferencia seguía en **37,44**. Los colores de diagnóstico identifican las superficies que llegaron a pantalla. [Detalle del fondo y marcas de superficie](terrain-sky/water-paused-villages-distance.webp)

El arnés conserva ahora la comunicación de la cámara fijada con navegación y registra el rectángulo cercano que usa cada motor. Al repetir la cámara original, Main registró la nueva vista y el horizonte siguió rodeando las regiones residentes. Con el ojo en z=23, los dos dibujos abarcaron el mismo rectángulo y el error medio de la escena fue **2,11**. Esta segunda cámara permite comparar materiales con la misma distribución de suelo cercano y lejano. La transición de cobertura al mover la cámara sigue abierta. [Cámaras, límites y cuadros presentados](terrain-sky/water-paused-villages.json)

### Orilla del río en Sabana

La partida WebGL dibuja la orilla según la profundidad del lecho y la distancia al borde de la geometría. En WebGPU el río cercano terminaba en una línea recta incluso donde el perfil aprobado dejaba ver la ribera. Ahora el Worker regional prepara el mismo mapa a partir de la semilla, los asentamientos confirmados y los triángulos de cada región húmeda. Al fundar un poblado, la preparación usa los asentamientos propuestos y la adquisición vuelve a comprobar el resultado con el terreno confirmado.

| Hora | Píxeles de la orilla que cambiaron | Error medio en esos píxeles antes → después (RGB8) | Error del recorte completo de río, árboles y terreno (18.700 px) |
|---|---:|---:|---:|
| Día | 1.166 | 38,04 → 1,11 | 6,56 → 4,26 |
| Atardecer | 1.165 | 34,56 → 0,92 | 5,48 → 3,38 |
| Noche | 1.151 | 20,47 → 0,55 | 3,11 → 1,88 |

Cada pareja conserva la cámara, la hora, el guardado y los límites reales del terreno cercano. El panel incluye el río a resolución original y un detalle ampliado al doble. El recorte del estanque junto al poblado se midió aparte. Allí sigue visible una diferencia en el agua y las plantas del modelo. [Comparación a las tres horas](terrain-sky/savanna-river-shore.webp) · [Recortes completos, capturas y máscaras de cambio](terrain-sky/savanna-river-shore.json)

**Malla del estanque de Sabana.** En el guardado de Continuar, el modelo `spatial:6:21:-39` ocupa la región `(0, −1)`. A la distancia de esa cámara, WebGL usa la malla sólida de 840 índices. Antes del cambio, WebGPU seguía dibujando los 4.548 índices de la malla cercana. Los rayos de la comparativa identificaron 373 píxeles en los que la malla de 840 índices queda por delante del agua. Ocultar solo el sólido en WebGL cambia esos píxeles en 47,97 niveles RGB de media. Al ocultar las superficies de agua, el cambio medio es 1,46.

El sólido usa ahora el selector por distancia y calidad de WebGL. La superficie de agua conserva un lote por región, con su material, colocación y recorte. El control de publicación mantiene el par anterior mientras se admite el sustituto, conserva ambos recursos al repetir una revisión compatible y oculta sólido y agua al suprimir la instancia.

Desde Continuar en NVIDIA, el error medio del recorte completo baja de **14,33 a 3,37** de día, **13,84 a 2,82** al atardecer y **12,22 a 1,70** de noche sobre 255. En los 373 píxeles identificados por profundidad queda entre 0,72 y 0,84 en los tres horarios. Siguen pequeñas diferencias de silueta y sombra en la orilla. Pasaron 186 pruebas seleccionadas y la compilación empaquetada. [WebGL, WebGPU anterior y WebGPU corregido](terrain-sky/savanna-pool-lod.webp) · [Medidas y envíos](terrain-sky/savanna-pool-lod.json)

En este guardado, 15 de las 25 regiones contienen agua y sus mapas suman 104.368 bytes de texeles RGBA8. Generarlos en una pasada CPU de referencia llevó unos 83 ms en total. El cálculo de producto se ejecuta en el Worker de preparación de terreno. El coste temporal sobre la primera presentación y sobre los cambios de residencia sigue sin medir. [Preparación, tamaño y alcance](terrain-sky/savanna-river-shore.json)
