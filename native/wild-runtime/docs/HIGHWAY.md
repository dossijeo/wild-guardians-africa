# Wild Engine · Medición de Google Highway en Windows

28 de diciembre de 2026 · Base 1697eb164 · Xeon E3-1270 v2 · LLVM MinGW x64 · [Highway 1.4.0](https://github.com/google/highway/releases/tag/1.4.0), revisión 2607d3b5b0113992fe84d3848859eae13b3b52c1.

**Decisión.** Mantener el código de producción sin la dependencia. La mejora reproducible en este equipo está en la generación de código para la CPU y en descartar pendientes claramente transitables antes de llamar a `hypot`. Cualquier optimización específica de SSE4.2 requiere conservar una vía para los equipos que carecen de esas instrucciones.

## Experimento

Ejecuté el control de campaña C++ `firstWater` desde seis biomas, con dos combinaciones de cultura por bioma, salida de cuatro granjeros, siembra, riego, cosecha, pago y regreso a casa. El recorrido más largo registrado hasta el primer riego fue de 124,344 m. Usé jornadas reproducibles con la incursión desactivada para aislar el trabajo agrícola. Los intervalos de simulación fueron de 250 ms. La medición incluye las comprobaciones y la serialización del control de campaña. Los tiempos de rutas cubren `findWorldRoute` incluidas las comprobaciones de paso. La preparación de la cuadrícula cubre `prepareActiveRaster`.

Los porcentajes indican la mediana de la variación relativa de tiempo por pareja, alternando el orden de ejecución. Cada ronda recorre los seis biomas en el mismo orden para todas las variantes. Un valor negativo indica menos tiempo. Las comparaciones se repiten sobre los mismos 12 escenarios.

| Variante y referencia | Rondas | Jornada completa | Rutas | Cuadrícula | Rondas con rutas más rápidas |
|---|---:|---:|---:|---:|---:|
| -O3 frente a -O1 de Release | 8 | −3,39 % | −0,43 % | −6,21 % | 4/8 |
| C++ por pares frente a Release | 8 | −19,56 % | −29,41 % | −44,20 % | 8/8 |
| Highway frente a Release | 8 | −20,60 % | −26,16 % | −46,56 % | 8/8 |
| Highway frente al C++ por pares | 8 | −2,12 % | −0,30 % | −1,13 % | 4/8 |
| Filtro existente de pendientes frente a Release, ambos -O1 | 6 | −5,47 % | −8,77 % | −16,47 % | 5/6 |
| Solo distancias Highway frente a C++ con el mismo filtro | 6 | −1,34 % | +0,27 % | −1,16 % | 3/6 |
| SSE4.2 frente al destino genérico, originales a -O3 | 6 | −16,69 % | −26,68 % | −36,78 % | 6/6 |
| Filtro existente frente al original, ambos a -O3 y SSE4.2 | 6 | −3,13 % | −1,35 % | −13,70 % | 5/6 |
| Highway frente al original con filtro, ambos a -O3 y SSE4.2 | 6 | −0,09 % | +1,90 % | +5,34 % | 2/6 |

Las dos variantes por pares procesan las distancias de esquinas de ruta en doble precisión tras restar en flotante y descartan pares de pendientes inequívocas mediante la suma de cuadrados. Para el resto se conserva el predicado de pendiente de referencia. Se verificó el uso de instrucciones vectoriales `sqrtpd` en la prueba de Highway. El filtro existente corresponde a `WILD_EXPERIMENT_SLOPE_BOUND`. El parámetro `-msse4.2` se aplicó solo a spatial-savanna.cpp y spatial-route-planner.cpp. Se mantuvieron las operaciones físicas de autorización, las reservas y el orden de candidatos. Se desactivó la contracción de operaciones en todas las variantes del ensayo.

En total, las 552 ejecuciones de jornadas pasaron los controles. Coincidieron por ronda las huellas de los puntos de ruta, celdas, pasos y filas de actores, junto a los recuentos de muestras y consultas. Solo la referencia inicial de ocho rondas abarcó 67 840 avances, 988 búsquedas, 94 788 candidatos y 616 cuadrículas. La igualdad observada se limita a estas partidas. El banco mide CPU en la sesión C++ experimental de Windows. Quedan fuera las GPU, WebAssembly, ARM y los equipos con AVX2 o AVX-512.

## Aplicación posterior al juego · 28 de diciembre

El motor comparte las operaciones de celdas, pendientes y atajos en `spatial-route-simd.h`. En Windows x64, Clang comprueba SSE4.2 antes de redondear las dos coordenadas juntas. El resto del binario conserva el destino genérico. En ARM64 el módulo usa NEON. Para WebGPU y la campaña V8 se compila el mismo planificador a WebAssembly SIMD y se conserva la imagen de referencia para clientes sin soporte. La generación de código concreta en el navegador la elige su motor de ejecución.

El filtro de pendientes solo admite directamente un par si ambas pendientes quedan inequívocamente bajo el límite. Calcula la quinta muestra con el predicado de referencia. Para un atajo se evalúan las dos distancias en paralelo. Se descartan únicamente las propuestas cuyo coste supera con margen el límite de la lista. Los candidatos que compiten conservan `hypot`, ordenación y validación física. La opción de compilación `WILD_SPATIAL_SCALAR` permite aislar la ruta de referencia al probar el código.

### Comprobación en el Xeon E3-1270 v2

Se reutilizó el banco de jornadas de la sección anterior con las funciones de la nueva versión. Cada pareja alterna el orden, con seis rondas de seis biomas por variante. Las huellas de celdas, rutas y actores y los recuentos se contrastaron en cada pareja. El control de publicación conserva los demás objetos espaciales a `-O1` y aplica `-O3 -ffp-contract=off` a los dos archivos del planificador y el terreno.

| Comparación en el banco C++ | Jornada | Rutas | Cuadrícula | Rondas favorables en rutas |
|---|---:|---:|---:|---:|
| Redondeo con detección de SSE4.2 y filtros por pares frente a Release anterior | −14,01 % | −17,46 % | −45,41 % | 6/6 |
| AVX frente a SSE4.2 en las fuentes originales, ambas a -O3 | −1,98 % | −2,62 % | −2,15 % | 5/6 |

El ensayo de AVX usa `-mavx`, sin AVX2. La variación en rutas fue de −8,51 % a +6,72 %. Se mantiene fuera del despacho de producción por el beneficio pequeño y variable. Estos tiempos incluyen el control de campaña C++ del banco. No son mediciones de fotogramas, del anfitrión V8 ni de dispositivos ARM.

El control numérico ejecuta 196 608 casos por destino, con celdas negativas, pendientes próximas al límite y atajos empatados. Se ejecutó en x64, en WebAssembly y en un emulador de instrucciones AArch64 (Unicorn) con el código del NDK 29 para API 29. En móvil físico queda medir el coste de las mismas jornadas alternando optimización y referencia y comprobar el consumo sostenido.
