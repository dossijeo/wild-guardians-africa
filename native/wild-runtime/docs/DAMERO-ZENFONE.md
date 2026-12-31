# Resolución del mundo y damero espacial en Zenfone 9

31 de diciembre de 2026 · Wild Guardians Africa · sesión física Android

## Decisión sobre el damero

Descartado para producto. En las dos escenas la máscara de píxeles alternos mantuvo buena parte de la nitidez, pero costó más que el nativo. En E3 añadió 2,96 ms de GPU frente al nativo y 15,15 ms frente al bilineal. En la incursión añadió 3,13 y 13,34 ms respectivamente.

## Ensayo principal

ASUS Zenfone 9 (ASUS_AI2202), Android 14 API 34, ARM64, SDL GPU con Vulkan, salida 2400 × 1080 a 60 Hz. Solo el paquete privado de QA. Referencia de contenido y renderizado 591fe5c46, con niveles de detalle por distancia y optimización de iluminación 113. Se empleó una copia de laboratorio con telemetría y control de cámara, sin tocar las ramas compartidas. Las comparaciones principales proceden de una sola compilación 115. SHA-256 del conjunto de APK `1a95df21cbcd870994de996598e3b11ac0d881c5b27c1dc32b50594c94021698`.

- E3 parte del día 102 con 192 cultivos y 16 trabajadores. Se aplicó la misma secuencia táctil de desplazamiento, zoom y giro durante 17 s a ×5. El inicio medido varía de 72,70 a 77,96 s de partida sin límite y de 78,40 a 78,70 s con tope. Es una repetición de gestos, no un determinismo de poses entre fotogramas. SHA-256 del archivo de partida `1dcde3b11059056c59cc3b1650a240d0364a47237fe9caf91f71a208ec421ef9`.
- E1 parte de la noche 51, sabana y cultura Mapungubwe. Ocho bestias, 20 s a ×1, escudo cerca de (84, 6) a los 1,8 s y ataque a la primera bestia elegible a los 4,5 s por la ruta de órdenes del juego. Comienzo estabilizado en torno a 404,05 s de partida. Dos solicitudes registradas en cada pasada y respuesta visible. SHA-256 `fa49062b8486cd3135a9dbed07ee16f4cd7dc2d0bed97b9686f38b18bfcaed5e`.
- Calentamiento de al menos 30 s por prueba. Cada ejecución abrió una copia nueva de la misma partida. En E1 se suspendió el reloj mediante el mismo mecanismo que la tarjeta de información. En los pilotos 114 el bloqueo solo visual acumulaba deuda y hacía terminar la incursión antes de las magias. Se excluyeron esos pilotos y todas las cifras exploratorias de 114 de la tabla.
- Tres repeticiones por modo sin límite de la aplicación. En E3 el orden fue N/B/D, D/N/B y B/D/N. En E1 fue N/D/B, D/B/N y B/N/D. Se hizo además un control por modo con el limitador de QA a 30 FPS, sin extrapolarlo a una media de varias pruebas. La batería estuvo entre 31 y 33 °C, no se midió la temperatura del silicio. Android indicó nivel térmico 0 de principio a fin.
- N es nativo, B es bilineal con mundo de 1600 × 720 y D es damero por bordes con máscara real a tamaño de salida. Sin escala dinámica, historial, enfoque añadido ni vectores de movimiento. El bilineal procesa el 44,44 % de las posiciones y el damero conserva el 50 %. El HUD se compone después a tamaño de salida.

## Tiempos

Los FPS derivan de las presentaciones de la superficie del juego en SurfaceFlinger. Los tiempos de la tabla están en ms. Se tomó la mediana de las cifras de cada recorrido, incluidos sus percentiles 95. GPU usa consultas Vulkan diferidas y se lee al cerrar el recorrido. CPU mide tiempo activo del hilo que prepara y envía el fotograma, no todos los hilos ni la espera bloqueada. Las capturas de vídeo se hicieron aparte.

| Escena | Tope | Modo | FPS | p95 presentación | GPU mediana / p95 | CPU mediana / p95 | Batería |
|---|---|---|---:|---:|---:|---:|---:|
| E3 | Libre | N | 26,07 | 50,17 | 37,74 / 44,17 | 7,78 / 10,84 | 32–33 °C |
| E3 | Libre | B | 38,49 | 33,45 | 25,55 / 30,51 | 6,15 / 10,42 | 32–33 °C |
| E3 | Libre | D | 24,07 | 50,19 | 40,69 / 47,39 | 7,91 / 10,87 | 32–33 °C |
| E1 | Libre | N | 35,56 | 33,45 | 27,92 / 32,82 | 6,88 / 18,15 | 31–33 °C |
| E1 | Libre | B | 53,59 | 33,44 | 17,71 / 21,71 | 6,00 / 14,81 | 32–33 °C |
| E1 | Libre | D | 32,26 | 33,46 | 31,05 / 35,65 | 7,19 / 19,68 | 31–33 °C |
| E3 | 30 | N | 25,66 | 50,18 | 37,93 / 45,10 | 7,88 / 10,70 | 33 °C |
| E3 | 30 | B | 29,99 | 33,46 | 27,87 / 31,06 | 7,34 / 10,68 | 33 °C |
| E3 | 30 | D | 23,78 | 50,17 | 40,90 / 47,95 | 8,05 / 10,84 | 33 °C |
| E1 | 30 | N | 30,00 | 50,16 | 29,53 / 32,88 | 8,20 / 20,68 | 33 °C |
| E1 | 30 | B | 30,00 | 50,16 | 25,12 / 27,43 | 8,42 / 20,74 | 33 °C |
| E1 | 30 | D | 29,43 | 50,16 | 31,85 / 36,39 | 7,87 / 20,63 | 33 °C |

Bilineal ahorró 12,19 ms de GPU en E3 y 10,21 ms en E1 sin limitador. Los incrementos de FPS medidos fueron 47,6 % y 50,7 % respectivamente, calculados como 100 × (FPS de B / FPS de N − 1). A 30 FPS la ganancia de cadencia en E1 desaparece y el p95 de las tres rutas ronda los 50 ms. El resultado depende del dispositivo, la carga y el límite de presentación.

Los intervalos de las marcas 3 a 6 abarcan mundo, máscara y efectos. Sus medianas en E3 fueron 36,97 / 24,91 / 39,81 ms (N/B/D). Las marcas 6 a 8 abarcan composición y HUD con 0,50 / 0,41 / 0,66 ms. En E1 dieron 27,14 / 17,07 / 30,18 ms y 0,50 / 0,42 / 0,67 ms. No se puede aislar fiablemente máscara, VFX o reconstrucción por marcas internas. En nativo se midieron 28,49 ms en un tramo que no emite máscara. La decisión usa el intervalo de GPU completo. Los CSV conservan las marcas brutas para auditoría.

## Comprobación del muestreo

En la prueba A se conservó el mundo completo y se ignoró media imagen al componer. En B un dibujo sin salida de color ni escritura de profundidad inicializó el bit 0 de stencil en D32_FLOAT_S8_UINT. Las tuberías del mundo exigieron igualdad con ese bit y conservaron el estado del resto. El mapa de sombras solar quedó separado. Se usó un destino de color UNORM sin decodificación sRGB automática. El filtro trabaja sobre el RGB que iba a pantalla, antes de la interfaz, sin una segunda conversión de gamma.

El prototipo intercambia fase tras codificar un mundo nuevo y conserva la fase al volver a presentar ese mundo. Lee cuatro texeles exactos de mip 0 con reflexión hacia dentro. Usa Y = (R + 2G + B) / 4 y estabilizador (12 / 255)². En CPU los controles dieron 80, 100, 40,193 y 40,193. Los bordes, tamaños impares incluidos 575 × 323, dimensiones degeneradas y ambas fases pasaron el control de referencia. El dispositivo trabajó a dimensiones pares.

En el teléfono se compararon ambas fases fijas con y sin huecos magenta. Cero píxeles distintos en los cuatro pares, incluidos los bordes. Al volver al modo nativo se recuperó la captura inicial. En E3 de 114 la máscara real coincidió con la virtual salvo cinco píxeles con cambios de hasta dos niveles en una fase. En E1 de 115 hubo 9584 y 9586 píxeles diferentes sobre 2.592.000. En el área central de la fase 0 hubo 448, con diferencias de hasta 82 niveles. No se presupone equivalencia de cobertura en transparencias.

Con la cámara fija, al comparar las dos fases de B cambiaron en más de ocho niveles 71.353 píxeles del área de estudio en E3 y 221.436 en E1. Una fase fija elimina la alternancia espacial. El vídeo del teléfono confirma escudo y ataque, con pérdida de detalle fino en el bilineal y variación en trazos y vegetación en damero. No se separaron los VFX del mundo. En B la profundidad también tiene huecos y trasladar las estelas después de la reconstrucción sin profundidad válida rompería la oclusión. Se descartó añadir otra pasada de profundidad.

## Teaser de Animación

Se usaron los recortes centrales de 576 × 324 del Gameplay V2 a 30 FPS en 9,40–11,40 s, 27,80–29,80 s, 36,70–38,70 s y 75,70–77,70 s. El ensayo sobre el vídeo dio 33,99 dB para damero y 31,37 dB para bilineal en la media de PSNR de luminancia. El error temporal medio, diferencia absoluta entre errores consecutivos de luminancia, fue de 3,43 y 4,32 niveles. No se reprodujeron exactamente las cifras temporales de la especificación. Son simulaciones sobre vídeo comprimido y no miden trabajo de GPU.

## Prueba de rechazo

En el mismo fotograma de E3, t = 14,150572 s, con escena y cámara congeladas, se mantuvieron las tuberías, el formato de profundidad, el dibujo de máscara, la composición y el HUD. Se cambió únicamente qué posiciones permite el stencil. Tres órdenes, ocho ventanas por orden de 2,5 s y dos segundos centrales de medida por ventana. Temperatura de batería 30 °C y nivel térmico 0. Cada fila resume las tres medianas y los tres p95 del tiempo completo de GPU. Los bloques agrupados son controles diagnósticos con huecos visibles, no candidatos de imagen.

| Cobertura | GPU mediana | GPU p95 |
|---|---:|---:|
| Todo permitido | 26,875 | 27,332 |
| Damero 1 × 1 | 27,204 | 27,819 |
| Bloques 2 × 2 | 26,603 | 27,607 |
| Bloques 4 × 4 | 26,504 | 27,395 |
| Bloques 8 × 8 | 26,402 | 27,453 |
| Bloques 16 × 16 | 26,403 | 27,253 |
| Mitad izquierda | 26,154 | 26,743 |
| Nada permitido | 25,760 | 26,381 |

Una serie de fotos separada contrastó 581.801 posiciones distinguibles por patrón entre imagen completa y fondo vacío, en la paridad que la composición conserva. Todas coincidieron con la cobertura prevista. El rechazo total ahorró 1,115 ms. La máscara controla el resultado de color, pero el tiempo medido no demuestra que evite ejecutar los materiales. No se dispone de contador directo de invocaciones. Los grupos de 2 × 2 y el trabajo auxiliar son una explicación posible del damero fino, insuficiente por sí sola para explicar el resultado al rechazar todo.

El resultado de Arm ASR de la prueba histórica 91 tuvo otra descomposición. Balanced reducía el coste del mundo de unos 41 a unos 29 ms, pero después añadía unos 10,4 ms de reconstrucción y 1,08 ms de movimiento y máscara. No se ejecutó ASR en esta serie.

## Implementación y límites

En `native/wild-runtime/world-renderer.cpp`, `WorldRenderer::prepare` decide las dimensiones, `WorldRenderer::Impl::resize` crea los destinos y `wild::render::compose` ordena el mundo. `WorldRenderer::draw` vincula el color con el sampler lineal para la composición final. `shaders/world.hlsl` contiene `screenPS` y en la prueba privada también `checkerMaskPS` y `checkerEdgesPS`. El selector privado y la fase residen en `wild::checker::Frame`. El HUD se presenta después en la ruta de `world-view.h`. WebGPU conserva su ruta previa y no se ha validado en esta prueba física. El adaptador web actual no ofrece la misma tubería de stencil. La implementación experimental de damero queda fuera del producto, incluidas las capturas de ranura previas a la reconstrucción.

La evidencia local está en `.cache/wild-geometry/android/`. Los directorios `q114/teaser`, `q115/clips` y `q115/masks.png` contienen los controles sobre vídeo, las grabaciones mudas y las capturas de cobertura. Los vídeos H.264 del teléfono carecen de marcas de presentación por fotograma. Se conservó su duración de captura a cadencia media y se alineó el escudo por la aparición de su trazo. No sirven para medir cadencia. Los datos sin vídeo se conservan en `q115/runs.csv`, `q115/groups.json`, `q115/coverage.json` y `phys-zen9115*/meter.tsv`. Los datos y las imágenes de QA no se incluyen en el paquete del juego.
