# Sabana · prueba de dirección artística en WebGPU

Rama experimental codex/sabana-arte sobre bcd9a6f84. El alcance es el entorno del primer poblado de Sabana. Los modelos de tres gramíneas son del paquete compartido de Sabana. El resto de los biomas mantiene sus recursos.

## Resultado

Se sustituyen 5.325 / 2.922 / 6.411 triángulos de las matas cercanas por 150 / 105 / 177. Las tres distancias reutilizan la zona pintada del atlas original de cada especie. El binario completo baja de 7.844.232 a 6.237.360 bytes. La parte de árboles y arbustos y la de rocas y resto de elementos se conservaron byte a byte. El empaquetado sigue usando los mapas BC7 del juego.

La presentación genera un mapa de 256 × 256 RGBA8 (256 KiB) para un área de 80 m al arrancar. Pinta tierra pisada, tres caminos por huecos entre edificios, sombra de contacto de los cimientos y zonas de pasto. El relieve, la navegación y el uso de los edificios siguen bajo las reglas del juego. Los grupos de hierba, flores y piedras leen la pendiente del triángulo local. Se dibujan en hasta dos lotes instanciados adicionales por región afectada, sin proyectar sombras ni aceptar selección. Se ajustan los reflejos de sol y la bruma de los elementos de Sabana, compartiendo la iluminación de las casas del poblado y de trabajo.

## Comprobación

Dos parejas de aperturas separadas en Edge con adaptador NVIDIA Turing, calidad media, 1280 × 800, semilla de diagnóstico 1797673238643, sin tutorial ni pausas. El recorrido parte de la nueva partida, espera nueve segundos tras omitir el tutorial, mide la plaza, gira con el botón derecho de (700,500) a (850,420) en 95 pasos, mide la vista baja y acerca con la rueda. Cada vista quieta se mide tres segundos. Las capturas son de juego con reloj normal. Los instantes y las decisiones de residencia pueden variar ligeramente.

[Datos de las cuatro sesiones](sabana-arte.json). Control y controlb son la base, yard3 y yard3b el experimento. Triángulos por pase a partir de las llamadas enviadas. Tiempos GPU medianos de cada pase mediante timestamp-query, hasta 128 muestras repartidas entre ambos pases por ventana. El p95 se calcula con intervalos entre envíos de cola mayores que 4 ms para separar los envíos del mismo cuadro. Es un indicador de cadencia, sin medida de presentación física ni de latencia de entrada. La segunda pareja suma dos lecturas de memoria fuera de esas ventanas mediante PrivateMemorySize64 de los procesos de Edge identificados por CDP y los contadores de memoria dedicada y compartida del proceso GPU.

| Indicador | Control | Experimento |
|---|---:|---:|
| Color en plaza, triángulos | 1.130.827 / 1.128.673 | 656.833 / 657.233 |
| Sombras en plaza, triángulos | 1.450.918 / 1.450.918 | 709.158 / 709.158 |
| Giro, intervalo p95 en ms | 32,98 / 32,22 | 33,63 / 32,87 |
| Giro, pase de color en ms | 4,48 / 4,68 | 4,73 / 5,32 |
| Giro, pase de sombras en ms | 1,93 / 1,70 | 1,04 / 1,02 |
| Hasta canvas listo en ms | 6.032 / 5.774 | 6.526 / 6.495 |
| RAM privada en plaza / cerca, MiB | 2.415 / 2.494 | 2.401 / 2.515 |
| Memoria GPU dedicada en plaza / cerca, MiB | 864 / 935 | 848 / 963 |

El ahorro demostrado es de geometría y bytes del modelo. El pase de color puede costar más, especialmente cerca. Los datos no acreditan una ganancia global de FPS ni de memoria. Las dos aperturas del experimento tardaron más. Hay que separar el coste del mapa inicial y la preparación del material del ruido de arranque antes de integrar. El comprobador de distribución de itch.io rechaza también el paquete de escritorio por volumen y número de archivos.

## Reproducción y límites

- Compilar con Node 20 mediante `node tools/build-webgpu.mjs .cache/sabana-prueba` en un directorio de salida nuevo. La prueba parte del paquete WebGPU, sin cambios de lógica. La instrumentación externa fija la semilla y observa los envíos.
- Para regenerar los modelos con Blender 4.5.9, ejecutar `blender -b -t 2 --factory-startup --python-exit-code 1 -P tools/savanna-blades.py -- <public-original-de-bcd9a6f84> <public-de-destino>`. Se necesitan rutas distintas.
- Ejecutar `node --test --test-concurrency=1 tests/savanna-yard.test.js tests/webgpu-savanna-ground.test.js tests/webgpu-biome-props.test.js tests/webgpu-terrain-residency.test.js tests/webgpu-grass-owner.test.js tests/webgpu-world-art.test.js tests/webgpu-ground-contacts.test.js tests/far-vegetation-profile.test.js`.
- Sólo se han comparado en GPU los encuadres de mañana de una semilla. Las cinco distribuciones de edificios tienen control en CPU. El tapiz es estático y parte del poblado inicial. Todavía puede asomar vegetación al situar nuevos cultivos o edificios. No se ha comprobado la edición del asentamiento, una noche completa ni la continuidad de todos los niveles de detalle desde otras cámaras. El río, el allanado y los personajes quedan fuera de esta prueba.
