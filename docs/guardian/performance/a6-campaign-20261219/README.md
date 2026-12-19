# Campaña integrada A6 · 19 de diciembre

## Condiciones

Nueva partida en la aplicación empaquetada con WebGPU Worker y Draw remoto.
Sabana, Mapungubwe, semilla 1797673238643, Edge, GeForce GTX 1660
(NVIDIA Turing, adaptador de hardware), ventana de 1280 × 800.
Se guardan todos los intervalos entre envíos correctos de Draw, incluidos los
cuadros repetidos. No equivalen a tiempos de presentación del monitor.
Cada CSV comprimido incluye las filas de carga. Para reproducir las cifras de
juego usar las filas con `utcMs - frameMs >= READY` y `frameMs > 0`.

| Pasada | READY (ms Unix) | Cuadros en juego | FPS | p50 / p95 / p99 (ms) | Más de 100 ms | Máximo (ms) |
|---|---:|---:|---:|---|---:|---:|
| 20 · reloj normal sin límite, antes de a7abd321f | 1797675926630 | 2579 | 40,71 | 23,33 / 38,06 / 60,04 | 7 | 351,75 |
| 21 · mismo perfil, con a7abd321f | 1797676209912 | 2606 | 42,55 | 21,76 / 38,27 / 70,29 | 12 | 497,87 |
| 23 · campaña acelerada con refresco del escritorio a 30 Hz, fd7661173 | 1797676785931 | 23677 | 27,48 | 33,61 / 61,77 / 88,12 | 128 | 745,59 |

Las pasadas 20 y 21 coincidieron con compilaciones. La mediana de escrituras
por cuadro bajó de 209 a 86 al reutilizar cámara y reloj entre pases. El
tiempo de CPU dentro de Draw bajó de 15,26 a 13,69 ms de mediana, pero
los picos persistieron. Hubo cuatro consultas de visibilidad de microeventos
caducadas por pasada. La referencia de 60 FPS sigue sin acreditarse.

La 23 completó 19 noches. La noche 20 permaneció en el límite del calendario
aunque la autoridad avanzó hasta 16114,87 s y Draw siguió enviando cuadros.
Sin errores de dispositivo. Se canceló una petición de voz es_09.ogg.
En el peor intervalo hubo 284 creaciones, dos subidas de textura y 26,58 ms
de CPU en Draw. Solo 32 de los 128 picos de más de 100 ms coincidieron con
creaciones o subidas. Esta correlación no atribuye el resto del intervalo
a la GPU. La columna queueCallbackMs incluye la espera de la cola y del
callback asíncrono.

Al cargar el guardado del amanecer de la noche 20 se descubrió otro fallo.
La restauración colocaba varios contratados en la misma entrada. Con
2f4c66b60 la admisión física coincide con la de contratación y el Worker
completó esa noche. El muestreo de CPU de dos repeticiones de ese guardado
antes y después de reutilizar el programa de espera en 712058c97 pasó de
51 218 / 133 274 a 361 / 100 590 muestras en nativeIdleCycleExecution.
Son controles de simulación. No cuentan como victoria con WebGPU.

## Repetición

Ejecutar `tools/guardian/audit-webgpu-campaign.mjs` con Node 20 y la ruta
del paquete de producción, con WG_SEED igual a la semilla anterior.
Usar `--normal-speed --uncapped` para la muestra corta sin sincronización
vertical. Conservar la salida de consola y el archivo indicado en TRACE.
Ejecutar `node tools/guardian/webgpu-campaign-frames.mjs <log> <prefijo>`
para generar el resumen, los recursos y el registro completo.
