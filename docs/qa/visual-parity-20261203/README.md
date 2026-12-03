# Paridad visual de Wild Guardians

## Qué recibe el jugador

La referencia de arte es el perfil aprobado de cada bioma en la rama `codex/guardian-3d-animation`. `main.js` construye la escena WebGL con `approvedVisuals`. `approvedVisualSearch(biome)` compone el perfil que usa el material. Un parámetro explícito `visualLab` puede sustituirlo por otra receta. Esto importa especialmente en los informes históricos donde «main» designa una revisión anterior a la selección artística. [Perfil aprobado](../../../src/rendering/approved-visual-profile.js) · [Comparativa histórica de 36 pares finales](../global-visual-lab/accepted-main-review-20261023/README.md)

Las capturas actuales entran por **Continuar**, con calidad media y el perfil de migración `VITE_PRESENTATION_BACKEND=webgpu-worker`, `VITE_WEBGPU_REMOTE_DRAW=true`, `VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE=true`. Los ajustes de este cambio están en los materiales que crea ese perfil. El usuario de la partida no tiene que añadir parámetros visuales. En particular, el campo de diagnóstico `ground.experimental` conserva su nombre histórico aun cuando el perfil integrado ha seleccionado ese proveedor. [Selección de capacidades](../../../src/app/webgpu-world-options.js) · [Creación de la escena](../../../src/rendering/webgpu-world-surface.js)

## Capturas de partida

[Guardado original, WebGL / WebGPU inicial / WebGPU actual](before-after.jpg) · [Seis biomas de día](day.jpg) · [Al atardecer](twilight.jpg) · [De noche](night.jpg) · [Métricas por escena](metrics.json) · [PNG y recibos individuales](scenes/)

Se utilizó Edge sobre NVIDIA GTX 1660, canvas de 832 × 512 y FOV de 42°. Se ocultó el HUD y se fijó la cámara, incluyendo el control de cámara de incursión. Los originales comprimidos están en [saves](saves/). El tríptico del guardado original incluye el último ajuste del agua en los cuatro biomas acuáticos. Los paneles de las tres horas documentan el hito de materiales de edificios, árboles y rocas; durante esa serie se sustituyó el color provisional del agua. Las comparaciones conservan semilla, geometría del guardado, cámara, objetivo, calidad y tiempo de simulación para ambos motores. Las tres horas son copias de la misma partida con el tiempo visual 100, 300,3 y 400, cargadas por el repositorio público con la simulación pausada. Los contratos de Farm activos del guardado original de Sabana y Desierto impedían cambiar de turno. Para las tres horas se usaron otros dos guardados auténticos de esos biomas, identificados por el sufijo `-fases`. Los controles a la hora original también se conservan.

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
| Texturas de árboles cercanos, atlas por especie y transición a originales. | `webgpu-near-tree-material` y `webgpu-biome-props` gestionan geometría, albedo, normales, LOD y atlas residentes. | El GLSL de referencia construye una normal de copa y mezcla la iluminación según altura, humedad y máscara de hoja. Se portó esa rama al material ordinario de instancias. Los límites de la especie provienen de LOD 0 y viajan por objeto. Los lotes siguen compartiendo el material. Faltan detalle lejano, oclusión ambiental geométrica y equivalencia de cobertura. |
| Trabajadores y fauna. Antibrillos, pelaje y ojos, ajustes `bcaf2a00a` y `1310f236b`. | Los rosters nativos gestionan rigs y variantes de actividad, color y sombra. | Las poses lejanas en las capturas de biomas no permiten acreditar pelo, ojos ni respuesta del rostro. Hay que comparar material y pose estables en primer plano antes de cambiar variantes que comparten animación o picking. |
| Aldeas y arquitectura. `assets`, `artLighting416`, variantes de taller y materiales de ruina. | Aldea por perfil, sobre el mismo atlas y material preparado. Centro, murallas, cúpula y escombros conservan grafos específicos. | Separar poblado de centro y de puerta móvil en la evaluación. Conservar buffers y preparación en daños y recuperación. |
| Sombras, contacto y profundidad de efectos | Sombras solares y contactos en el suelo. Algunos recortes de alfa de bioma y receptores auxiliares requieren selección de QA. | Holly usa en la referencia mapa de sombra 2048 frente a 1024 en la superficie medida. Una subida global de resolución no recupera la sombra precalculada de coronas. Falta comparar humo y partículas sobre profundidad en combate. |
| Distancia, niebla y horizontes | Los módulos `webgpu-far-coverage` y `webgpu-far-impostor` cubren vegetación distante. El horizonte de terreno se verifica en Gran Cañón (25 regiones cercanas) y Desierto (12). | El relieve vuelve a aparecer en ambos biomas. Quedan diferencias de niebla y vegetación, y falta comprobar en movimiento el empalme con el terreno cercano. |

[Decisión del sustrato de Manglares](../global-visual-lab/MANGROVE-FIXED512-DECISION.md) · [Árboles de cerca](../../lighting/tree-near-retexture/RESULTADOS.md) · [AO geométrica](../../lighting/global-ao/README.md) · [Comparación de paletas de agua](../global-visual-lab/biome-water-palette-review-20261022/README.md)

## Matriz de los seis biomas

| Bioma | Referencia artística | Integración ordinaria medida | Diferencia que queda |
|---|---|---|---|
| Desierto | Duna con normal aérea, microdesgaste residual, mesorrelieve y bandas suaves. | Mismo recurso `aerial_beach_01-normal.png`, escala 1/30, amplitud 0,65, desgaste 0,55 y base geométrica de borde/especular. | Se recupera el relieve en el suelo desnudo. Las dunas lejanas ya están presentes. Persisten diferencias de atmósfera a distancia, vegetación y materiales de portón. |
| Sabana | `savannaGround=fine`, hierba continua con máscara y detalle en árboles cercanos. | Luz diurna del suelo y de la hierba, luz nocturna 1,55 y aldea graduada. El centro dañado recupera la textura y su transferencia de pantalla. El suelo regional prolonga el cauce y el terreno detrás de la aldea. | Persisten diferencias de árboles, distribución visible de cobertura y suelo en zonas de desgaste. |
| Gran Río | Suelo fino, islas de aldea, ribera terrosa, agua regional. | Ajustes de suelo e iluminación nocturna de hierba, aldea y salida del agua. Las constantes diurnas de hierba ya recibían el reemplazo regional. La superficie lejana y la costura se dibujan en las tres fases. | Validar orilla de cauce, transición tierra/agua y acción del reflejo en movimiento. |
| Manglares | Sustrato completo, musgo en dos orientaciones, mezcla con tierra y sedimento por distancia a agua, Holly con dos rangos y caché `fixed512`. | El terreno ordinario combina tierra y musgo con su caché regional de cobertura, orientación, oclusión y rugosidad. Se verificaron 25 regiones y tres horarios desde Continuar. Holly tiene iluminación nocturna y dos rangos validados en NVIDIA. | El lecho óptico y la transparencia recuperan la orilla del agua regional en los tres horarios. Quedan el detalle del reflejo, el sedimento, los contrastes en los helechos y las sombras. [Agua antes y después](mangrove/water/comparison.jpg). Queda medir el coste al entrar nuevas regiones en cámara. [Suelo, barro y orilla](mangrove/README.md) |
| Gran Cañón | Suelo cálido en sombra, estratos y normales suavizadas, ribera equilibrada, núcleo de agua opaco, horizonte, reflexión diurna calmada. | Pared de roca proyectada en su eje dominante, arena de depósito con normal y rugosidad propias, suelo cálido y agua corregida. | El horizonte nativo prolonga el canal y las paredes. Persisten diferencias de sombra en la ribera, detalle del agua y vegetación distante. [Comparación en tres horarios](canyon/comparison.jpg) |
| Volcanes | Ceniza con máscara, roca estratificada, noche de espectro frío y lava aprobada. | Luz nocturna del suelo, salida de lava, aldea graduada y suelo regional con lava y ceniza. | Queda comprobar mezcla ceniza/roca, emisión de los sólidos y su transición hasta fondo. La lava aislada no cubre esas superficies. |

El control de Holly parte del guardado de Manglares del informe, con el reloj pausado de día. Encuadra una mata y cambia el FOV. En media, 69 → 61 → 59 → 66 → 69 px produce frondas, frondas, corona, corona y frondas, con el mismo anclaje y los 4.825 clumps del lote. En baja, la misma mata de su malla de menor densidad presenta la corona a 80,87 y 58 px. Los siete pasos llegan a Draw en paquetes distintos. La prueba aislada de la corona compara los mismos píxeles con incidencia del atlas original y deja el error medio de 53,74 a 0,001 niveles RGB de día y de 35,45 a 0 de noche. [Cámara, secuencias y píxeles comparados](holly-lod.json)

## Gran Cañón · paredes y depósitos de arena

Las tres columnas muestran WebGL aprobado, WebGPU anterior y WebGPU con el material de cañón. Las filas corresponden al día, al atardecer y a la noche. Se abrió el mismo guardado desde Continuar, con la misma cámara, calidad media y 25 regiones residentes. Los JSON de cada captura conservan la huella de la partida y los valores comparados. [Capturas alineadas](canyon/comparison.jpg) · [Mediciones y coordenadas](canyon/metrics.json)

| Recorte | Día, antes → después | Atardecer | Noche |
|---|---:|---:|---:|
| Pared izquierda | 19,94 → 4,56 | 18,53 → 1,85 | 14,95 → 0,55 |
| Arena de la ribera derecha | 19,86 → 6,32 | 19,99 → 5,05 | 17,79 → 2,69 |

Los valores son errores absolutos medios de canal RGB de 8 bits frente a WebGL. Se aprecia la veta de piedra entre estratos y la transición entre arena fina y grava. La pared retoma la proyección vertical y el contraste de bandas del original. La arena usa el mapa de color y la normal de Aerial Beach, con el mismo peso de depósito por pendiente y distancia, rugosidad y atenuación de reflejo. Una captura intermedia de día aísla el cambio de la pared. El fondo todavía corta el río al terminar el terreno cercano. La métrica del fotograma completo mezcla esta diferencia con agua y sombras. [Control intermedio de la pared](canyon/gran-canon-gpu-day-wall.png)

El material vuelve a usar tres imágenes compartidas por los 25 terrenos, 8.815.139 bytes de archivos fuente en conjunto. Cada imagen pasa por la preparación de texturas existente. El control de filtrado verifica los seis mapas del cañón y la variante separada de cada bioma. Estas capturas con la partida pausada miden apariencia; queda por medir el coste de carga y de dibujo en movimiento.

## Horizonte de Gran Cañón y Desierto

En Gran Cañón, el hueco azul al final del cauce correspondía a terreno ausente. Desde **Continuar**, la partida WebGPU dibuja las paredes y el río más allá de las 25 regiones cercanas. En la partida de Desierto, el área cercana tiene 12 regiones en un rectángulo de 4 × 3. La forma que delimita el horizonte se obtiene de las regiones efectivamente presentadas. [Imágenes comparadas](horizon/comparison.jpg) · [Mediciones y coordenadas](horizon/metrics.json)

| Escena | Error RGB8 antes → después |
|---|---:|
| Fondo de Gran Cañón, día | 64,69 → 21,09 |
| Mismo recorte, atardecer | 45,94 → 11,87 |
| Mismo recorte, noche | 37,24 → 8,08 |
| Desierto, fotograma diurno completo | 19,81 → 10,35 |

Las columnas son WebGL aprobado, WebGPU sin horizonte y WebGPU con horizonte. Cada tríptico conserva huella de partida, cámara, hora y calidad. El recibo de Desierto verifica la forma rectangular tras ampliar la primera implementación, que esperaba una cuadrícula cuadrada. Las tres capturas de Gran Cañón se hicieron con el rectángulo de cinco por cinco. Los controles posteriores comprueban además la sustitución entre dos rectángulos distintos.

En las cámaras diurnas de Sabana, Gran Río, Manglares y Volcanes, el perfil aprobado de WebGL muestra suelo regional generado con `nativeFarRegionRequest` y `buildFarSceneData`. El material recorta el área residente y dibuja una costura separada. Una sonda de identificación conserva geometría, descarte, profundidad y cámara y cambia el último RGB del fragmento. A 832 × 512 se distinguen respectivamente **44.130, 33.327, 39.544 y 49.612 píxeles** de suelo y **2, 5, 0 y 30** de costura. Son píxeles de color sólido. El antialias y la vegetación cubren parte del borde. Las columnas muestran el WebGL de referencia, el suelo identificado en magenta y el WebGPU anterior a recuperar esta superficie. Para Manglares y Volcanes la última columna usa el encuadre diurno archivado `gpu-day-art`. [Imágenes alineadas](regional-ground/coverage.jpg) · [Mediciones, guardados y huellas de geometría](regional-ground/coverage.json)

El Worker regional original, con las recetas de los cuatro guardados, reproduce los recuentos de triángulos observados en el dibujo de WebGL (9.424, 10.018, 3.686 y 8.418). El puerto visual de WebGPU entrega ahora esas recetas bajo la revisión confirmada. El control comprueba el rechazo de una revisión que cambia durante la entrega y de una receta del otro tipo de horizonte. Manglares sigue pendiente de integrar el suelo lejano y su lámina transparente sobre el lecho regional. La comparación de identificación se repite con `QA_FAR_GROUND_IDS=true` en la captura WebGL. [Control del puerto](../../../tests/far-horizon-terrain.test.js)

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

En la imagen de Desierto, el fondo de WebGL pierde contraste con la distancia. En Gran Cañón, las formas grandes de agua y sombra siguen siendo más uniformes en WebGPU. El horizonte solo se instala con una cobertura cercana rectangular completa. Durante una transición con cobertura parcial se oculta la malla anterior si su abertura ya no coincide; queda por acreditar la continuidad visual de ese cambio en una partida en marcha. El control del puerto rechaza revisiones caducadas. En la prueba de recorte, el área de los triángulos del agua lejana que queda dentro de la zona cercana es cero. [Controles de terreno confirmado](../../../tests/far-horizon-terrain.test.js) · [Controles de geometría y admisión](../../../tests/webgpu-horizon.test.js)

## Criterios de promoción de variantes

La caché de Manglares se eligió por comparación específica. Su decisión histórica incluye ensayos ABAB en baja con ahorros de 2,33–3,10 ms GPU frente al cálculo sin caché. Añadir ese cálculo completo por fragmento al material ordinario de WebGPU ignoraría la razón de la solución aprobada. La evaluación del reemplazo debe incluir admisión por región, invalidación de máscara, bordes y mipmaps, día/noche y una cámara que cruce regiones. [Resultados originales](../global-visual-lab/MANGROVE-FIXED512-DECISION.md)

Las pruebas de paleta de agua documentan que la variante intermedia de Manglares resultaba demasiado gris. Los experimentos de bandas regulares de reflejo y de costra de lava tampoco constituyen por sí mismos una mejora aprobada. El punto de comparación es la selección final y su imagen, con los reflejos opcionales ensayados por separado. [Paleta y valoración por bioma](../global-visual-lab/biome-water-palette-review-20261022/README.md) · [Evaluación de lava](../global-visual-lab/volcanic-lava-art-approval-20261023.md)

La paridad de una escena completa sigue abierta. Los resultados acreditan la transferencia del cielo y de fluidos, y la presencia de varios materiales portados en partidas normales. La revisión de los siguientes cambios puede reutilizar las mismas partidas y cámaras, con recortes específicos de hojas, cauce, horizonte o actor y el mismo reloj de presentación.
