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
