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
| 24 · acelerada, antes de compartir el mapa solar | 1797678445483 | 21792 | 27,60 | 33,67 / 58,27 / 83,88 | 81 | 610,59 |
| 25 · acelerada, mapa solar compartido 6b1172a89 | 1797679254902 | 20333 | 29,50 | 33,32 / 39,98 / 53,08 | 62 | 579,22 |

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

Las dos siguientes partidas superaron la noche 20 y se interrumpieron por
presión de memoria, con 22 y 21 noches completas respectivamente. El cambio
de mapa solar redujo la mediana de CPU de Draw de 18,63 a 8,75 ms. El peor
intervalo de ambas muestras se produjo en el primer amanecer, a los 600 s
del juego. La CPU dentro de Draw solo ocupó 7,00 y 5,72 ms en esos envíos.
El resto incluye la espera entre envíos y el cambio de jornada.
En la 24 hubo 1.843 intervalos de más de 50 ms y 25 de los 81 de más de
100 ms coincidieron con asignaciones, subidas o compilaciones. En la 25
fueron 247 intervalos de más de 50 ms y 26 de los 62 de más de 100 ms
coincidieron con esas operaciones. Solo en 5 y 1 de esos picos,
respectivamente, el despacho de recursos en Draw superó los 16,67 ms.

Se observó en el Worker de escena la vida de los RenderObject de Three
mediante WeakRef y los oyentes de dispose de material. En la primera
muestra del día 7, antes de dadf53891, de 12.393 objetos alcanzables había
10.628 aún registrados en materiales. Tras desenganchar cada objeto al
retirar su geometría, de 4.549 quedaban 1.819 registrados. Son observaciones
en dos partidas independientes (27 y 28), no un contador de memoria de la
GPU. La 28 coincidió al comienzo con la regresión de renderizado de 300
pruebas. El cambio no precarga recursos.

## Repetición

Ejecutar `tools/guardian/audit-webgpu-campaign.mjs` con Node 20 y la ruta
del paquete de producción, con WG_SEED igual a la semilla anterior.
Usar `--normal-speed --uncapped` para la muestra corta sin sincronización
vertical. Conservar la salida de consola y el archivo indicado en TRACE.
Ejecutar `node tools/guardian/webgpu-campaign-frames.mjs <log> <prefijo>`
para generar el resumen, los recursos y el registro completo. El archivo
`-spikes.json` selecciona los intervalos mayores de 50 ms durante la partida,
con su día, reloj, envío, costes y respuestas de recursos observadas en ese
intervalo. El CSV conserva también los picos más breves y la carga inicial.
