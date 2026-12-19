# Campaña integrada A6 · 19 de diciembre

**Victoria en la noche 100.** [Registro por noche](campaign.json) y
[comprobaciones de cierre](#cierre-de-la-partida). Una sola partida de
Sabana, con cuatro reanudaciones desde el menú tras corregir bloqueos.
No fue una ejecución ininterrumpida de una única versión.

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
| 28 · acelerada, liberación de geometría dadf53891 | 1797680494020 | 29463 | 29,86 | 33,31 / 39,71 / 46,89 | 16 | 601,03 |
| 31 · normal sin límite, antes de a7abd321f | 1797681695124 | 2957 | 46,74 | 19,88 / 35,29 / 50,78 | 4 | 190,86 |
| 32 · normal sin límite, con dadf53891 | 1797681776623 | 6787 | 105,43 | 8,36 / 16,56 / 25,44 | 6 | 274,74 |

Las pasadas 20 y 21 coincidieron con compilaciones. La mediana de escrituras
por cuadro bajó de 209 a 86 al reutilizar cámara y reloj entre pases. El
tiempo de CPU dentro de Draw bajó de 15,26 a 13,69 ms de mediana, pero
los picos persistieron. Hubo cuatro consultas de visibilidad de microeventos
caducadas por pasada. Estas dos pasadas no acreditaban la referencia de 60 FPS.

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

La 28 completó 24 noches, 261 entregas, 483 impactos del guardián y cuatro
bendiciones sin eventos duplicados. Al final de la noche 25 un facóquero
derrotado seguía inmóvil en (70,68, 7,29) más de 600 s después del final
del día. La repetición desde el guardado del amanecer terminó con una
oleada distinta. Se encontró una espera sin límite tras la recuperación,
cuando el destino de retirada quedaba bloqueado y el mapa no cambiaba.
El cambio 14bf8c989 permite reintentar cada segundo y reutiliza los 90 s
de búsqueda de salida. En una prueba de fallo inducido en el Worker con
`savanna-guardian-wait`, se devolvió `blocked` en la petición de retirada
tras recuperación. Las cinco bajas abandonaron una sola vez a los 90 s
de espera de cada una y la incursión terminó. Esa prueba aislada no
demuestra que los cinco actores se hubieran atascado en una partida normal.

Las mediciones 31 y 32 se realizaron en serie, sin compilar durante ellas.
Incluyen colocación, contratación y trabajo en la primera jornada hasta los
70 s de juego. En ambas hubo seis avisos de consultas de visibilidad de
microeventos caducadas. En la 32 los seis intervalos de más de 100 ms no
registraron ni creación de recursos ni subidas de textura ni compilación.
El p95 de esta muestra inicial cabe en 16,67 ms. No se extrapola a oleadas
tardías ni a fotogramas mostrados físicamente en la pantalla de 30 Hz.

## Memoria y reinicio

[Muestras de la prueba 30](restart-30.json) de dos partidas nuevas en una
misma página, con vuelta al menú después de dos noches en cada caso. Se
midió el contador de memoria dedicada de Windows del proceso GPU de Edge,
no el total de la tarjeta ni solo la memoria de las texturas. Se usó la
última muestra disponible antes de cada marca. Al volver al menú ya no
había Workers de partida vivos según Playwright. Las dos salidas cancelaron
solicitudes de audio en curso cuando correspondía.

| Pasada | Antes de salir | Al volver al menú | 6,5 s más tarde | Cuadros |
|---|---:|---:|---:|---:|
| Primera | 1303 MiB | 329 MiB | 206 MiB | 879 |
| Segunda | 1315 MiB | 327 MiB | 212 MiB | 947 |

El censo de la primera partida al salir sumó 334,06 MiB RGBA8 lineal y
sRGB, 16 MiB BC7, 8,35 MiB RGBA32F, 15,63 MiB de color multisample y
23,53 MiB de profundidad, entre otros. El par de sombra de 1024² ocupa
8 MiB incluidos en esas cifras. Los 2640 búferes de vértices sumaban
89,1 MiB, los 444 de índices 19,03 MiB y los 4017 uniformes 0,64 MiB.
El formato WebP reduce descarga pero no implica compresión residente. En
el paquete de Sabana el atlas base, normal y rugosidad se abre como imagen.
Los bancos de personajes y el color del árbol cercano que tiene una
variante KTX2 nativa sí admiten BC7. En los recuentos posteriores con
siete sRGB y dos lineales de 2048², los nueve mapas completos con mips
suman unos 192 MiB en RGBA8. Serían unos 48 MiB en BC7, estimación sin
medir descarga ni validar calidad de una conversión.

Los contadores de objetos miden el tamaño lógico hasta destroy o
finalización JS, incluida cualquier demora del recolector. No imputan el
resto de la memoria dedicada a una fuga. No incluyen todas las reservas
internas de Dawn, Three, el controlador y el compositor. Los datos de dos
reinicios descartan retener una partida completa en ese intervalo, pero
no establecen una cota para una campaña prolongada.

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
La opción `--memory` del ejecutor añade una línea MEMORY por jornada con
los tamaños lógicos por descriptor, usos y recuentos actuales y acumulados.
El censo no lee la GPU ni pide esperar a la cola.

## Texturas y horizonte de Sabana

La pasada 44 salió de Nueva partida con 5ffa2b2bc. Desde READY 1797685085067
se midieron 37.243 cuadros, 29,83 FPS con el escritorio a 30 Hz, p50 de
33,29 ms, p95 de 40,09 y p99 de 47,86. De los 31 intervalos mayores de
100 ms, 15 coincidieron con preparación y 16 se produjeron fuera de ella.
El mayor, de 521,71 ms, incluyó una escritura de textura. Esta pasada
coincidió con otras pruebas y compilaciones. Sirve para localizar picos.
En la incursión 28, tras 27 noches completas, el cambio de cosecha a
reposo rechazó el material. La regresión de fbfd4cc25 reproduce ese fallo.

[Mediciones de recursos y aislamiento de capas](worker-world.json).
La suma lógica de texturas RGBA8 en el tercer día fue 62,1 MiB y la de
BC7 fue 76,0 MiB. En el día 28 fueron 64,2 y 94,7 MiB respectivamente.
De 3.181 geometrías registradas, 3.050 usaban instancias. Los índices y
atributos sumaron 154,8 MiB contando cada matriz compartida una vez.
Las columnas de matrices, buffers, texturas y heap de JS se solapan o
pertenecen a espacios distintos y no deben sumarse como VRAM dedicada.

En la pasada 50 se desactivó para los cargadores la detección de BC7 en
la GTX 1660. Se registraron 37 KTX2 distintos y ninguna solicitud a las
150 imágenes originales del catálogo. La versión anterior del decodificador
agotaba su heap al expandir la textura de 2048 × 2048 del guardián.
La versión por franjas abrió el juego y alcanzó el día 2. Falta contraste
en un adaptador físicamente carente de BC7.

Con el reloj a las 12:48 del día 2 y la misma cámara se ocultaron por
separado montañas e impostores. Cada lectura cuenta las llamadas a
onBeforeRender de la cámara principal durante el intervalo anterior.
Los pares de pases de fundido con igual posición no representan árboles
adicionales. Los recuentos de modelos e impostores son muestras de la
zona derecha del encuadre. La cordillera dibujó 96 triángulos por pase.
El anclaje es el poblado inicial. La cobertura de las seis texturas
se verificó en el catálogo, la captura física corresponde a Sabana.

El empaquetado del Worker excluye 149 imágenes y el GLB antiguo del
guardián. Los laboratorios siguen leyendo la textura de murallas y el
modelo de cultivos. En el paquete de prueba anterior al cambio por franjas
se pasó de 1.149.085.820 a 1.011.687.727 bytes. El verificador llegó al
límite de itch.io y falló por volumen y número de archivos (1.219).

## Espera cuando el paso sigue ocupado

Repetición de CPU de la noche 24 del guardado de la pasada 44, con la
autoridad de simulación y el mismo WASM standalone. Se midió cada llamada
a nav_animal_route_proposal_stage desde la primera solicitud (14.375,01 s)
hasta cruzar 14.400 s de partida. La versión anterior hizo 420 intentos,
14 admisiones y 209.947 consultas de terreno sin acierto en caché.
Al espaciar los reintentos de una misma petición ya rechazada dos veces,
se registraron 144 intentos, 14 admisiones y 73.263 consultas sin acierto.
La suma de tiempos de pared dentro de las llamadas pasó de 49,85 a 16,89 s.
Hubo carga concurrente distinta, por lo que la medida de trabajo se basa
en las llamadas y consultas. En ambas partidas completas de esa noche
llegó el amanecer del día 25 con 4.413 monedas y 11 plantas vivas.
La primera espera sigue siendo de 0,25 s. Los siguientes reintentos esperan
un segundo del reloj de juego. Una nueva orden entra de inmediato.
Esta comparación no mide FPS y no cambió el binario de la pasada 48.

## Continuidad de la campaña con Draw

La pasada 48 empezó por Nueva partida. Después de un fallo, la siguiente
pasada carga el último amanecer íntegro mediante Continuar. El parámetro
`WG_CONTINUE` indica el fichero de guardado de IndexedDB. Se copia el texto
sin modificarlo en la misma ranura del perfil vacío de Edge y se pulsa
la opción pública de carga. El piloto reconoce el poblado existente y
continúa la numeración de sus órdenes. Mismo mundo en todos los tramos,
ranura `74d477cb-c5a9-4506-8355-8bc21e747eb7`. Las partes de noche que
se repiten por un fallo no suman noches completadas.

| Pasada | Entrada | Último amanecer comprobado | Evento | Reloj lógico | SHA-256 del guardado |
| --- | --- | --- | --- | --- | --- |
| 48 | Nueva partida | 41 | 11826 | 24693,867807 | `2a2914a16bde39a576491f6fb586b9eca01f299de749c7b1bab1d3c5ce093513` |
| 51 | Continuar 41 | 42 | 12144 | 25293,867807 | `a02978a97b3b11ce86e47b0dfaa79a741c1df2c6f8510918ed4a4556f53f8db3` |
| 52 | Continuar 42 | 43 | 12561 | 25893,867807 | `a45f5ea63b79543326b39edc8704dca1e17b70294d74b67d56b525e27ff3eba6` |
| 52 | Continuar 42 | 86 | 31120 | 53019,584276 | `e5a6342b2436f46dce7b24ad53b3e993e32fe01c5f49623d01fc6086274c0c1a` |
| 53 | Continuar 86 | 99 | 36492 | 61115,907587 | `90c28b954e9375e934b0cf033bc4a5ae15fc3d82bf4fe25d4773de39fce41174` |
| 54 | Continuar 99 | victoria | 37332 | 62315,907587 | CampaignWon |

Las pasadas 48 y 51 se interrumpieron durante las noches 41 y 42,
respectivamente. La primera mostró un rechazo de la comprobación de
movimientos de grupo. La segunda rechazó la ruta de retirada al recibir
magia. En la primera se pudo reproducir la misma excepción con un
facóquero tras completar un golpe, aunque se desconoce el actor exacto
del fallo original. En la segunda se reprodujo el rechazo con una hiena
en el mismo instante lógico de la incursión. Los dos casos en CPU
llegaron al amanecer siguiente al permitir que el guardián interrumpa
la pose final de ataque. Los animales sin golpes que ya esperan
retirada dejan de ofrecerse como blancos. Los efectos de ataques
consumados se conservan.

| Pasada acelerada a 30 Hz | Intervalos | p95 ms | p99 ms | >100 ms | Máximo ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 | 72.684 | 40,48 | 48,06 | 22 | 650,85 |
| 51 | 6.033 | 41,04 | 48,01 | 4 | 756,32 |

En la 48 hubo compilaciones y pruebas concurrentes, incluidas otras
aperturas de Edge durante las jornadas 16 a 19. En el tramo 29 a 33,
sin esos trabajos, tres de 15.025 intervalos superaron 100 ms. El peor
fue de 247,45 ms con 224,44 ms de CPU de Draw, sin altas ni subidas
de recursos. El máximo de la 51 coincide con la reanudación, quince
subidas y una compilación. Estos datos no miden el techo de FPS.

Binarios de la pasada 52, SHA-256 contrastados en el paquete tras compilar

- Standalone `99f11018f925035d45a0b29ed4746bba9699e24038069c6cc7ed9b5abc6f7fef`
- Pthread `7da688bd5cd80ab5fc2097fa7ddffedb9e99c8317bfbcc1f054642b54e918be3`

Las pruebas dirigidas de la pasada 52 cubren 47 casos de combate,
movimiento e interfaz y cuatro de simulación con el Worker. El caso nuevo
de daño ya consumado fallaba con el WASM anterior y acepta la interrupción
una sola vez con el actual. Rechaza cambiar tanto el ataque como el ticket.

Dos correcciones posteriores al empaquetado de la pasada 52 se probaron
por separado y quedan fuera de sus medidas gráficas.

- Se forzó en CPU el rechazo de la salida después de terminar los golpes
  del día 42. Al variar el estado de la muralla, un animal perdido volvía
  a intentar iniciar una retirada sin ruta válida. La retirada utiliza
  ahora el cuerpo y el golpe consumado, sin exigir que el anterior
  objetivo conserve la misma vida. Tres animales agotaron su búsqueda
  tras 90,92, 90,38 y 90,02 segundos lógicos y se alcanzó el día 43.
- El retorno de Gran Río fallaba también en la base 859b264f1 al perder
  la última reserva, con una puerta todavía abierta. Solo un portón
  cerrado permite delegar su ataque en la oleada independiente.
  Pasaron los controles de 1, 16 y 32 pasos. En Manglares se comprueba
  la apertura completa y la procedencia de la incursión en la función
  que valida el portón. El derecho a regresar a casa por sí solo no
  certifica que se pueda cruzar la hoja.

## Entrada de una oleada fuera de la vista del jugador

La pasada 52 completó las noches 42 a 85, con 44 comienzos y finales de
incursión, 2.021 impactos del guardián y nueve bendiciones. La 86 no llegó
a empezar la incursión. Se interrumpió el navegador tras comprobar que
Draw seguía activo y el calendario seguía en el segundo 600 de esa jornada.
El reloj acumulado superó 300.000 s durante el bloqueo. Se descartó ese
intento y se conservó el autoguardado del amanecer 86.

El guardado reprodujo el bloqueo en la autoridad sin Draw. La vista
abarcaba X entre −360 y −120 m. El recinto estaba entre 71,78 y 96,22 m.
La comprobación de salida buscaba una ruta hasta el borde de la zona de
la cámara y la búsqueda distribuida de entradas excluía el recinto.
En 461dce1aa ambas usan el perímetro de las defensas más una región
cuando la cámara no contiene el recinto. Se sigue exigiendo acceso
exterior transitable y espacio para todos los cuerpos. El ensayo con
otro reparto de especies en el guardado del día 11 falla sin el cambio,
admite a los 16 con él y vuelve a rechazar la entrada si se bloquea
la ruta al exterior. Pasaron 56 controles de entrada de oleadas.

[Intervalos de la pasada 52](run-52.csv.gz), READY 1797689999874.
El fichero incluye la carga y el bloqueo, para conservar los picos.
En juego se registraron 131.052 intervalos, con 1.076 sobre 50 ms y
57 sobre 100 ms. Para aislar la partida en curso se usó el intervalo
UTC [1797690002238, 1797693902392) entre la primera muestra del día
42 y la primera del 86. De 116.293 intervalos, 55 superaron 100 ms.
La media fue de 29,82 FPS con el límite de escritorio a 30 Hz, p95 de
41,08 ms y p99 de 49,09 ms. El peor intervalo fue de 472,80 ms, con
21,11 ms en Draw, diez altas de recursos, dos compilaciones y ninguna
subida de textura. La coincidencia no atribuye toda la demora a la GPU.

La memoria dedicada del proceso GPU de Edge pasó de 2.872 MiB al
terminar el día 45 a 4.203 MiB al terminar el 73. Entre los días
74 y 85 osciló entre 4.107 y 4.239 MiB. Es memoria del proceso medida
por Windows, con cachés y asignaciones del navegador. La prueba de
reinicio y las estimaciones por recurso se detallan más arriba.

## Cierre de la partida

| Tramo contabilizado | Noches | Muestras de auditoría | Cuadros acumulados de Draw al último corte |
| --- | ---: | ---: | ---: |
| 48 | 1–40 | 692 | 72.241 |
| 51 | 41 | 55 | 5.697 |
| 52 | 42–85 | 1.068 | 116.535 |
| 53 | 86–98 | 356 | 38.853 |
| 54 | 99–100 | 82 | 8.803 |

Se cotejaron las cuatro continuaciones con ranura, semilla, reloj y
noches del guardado anterior. Cada noche aporta un RaidSpawned y un
RaidEnded, y termina en Dawn o, en la última, CampaignWon. Se exigió que
avanzaran los envíos y que el reloj de dibujo superara el cierre anterior.
En 2.253 muestras de los tramos aceptados, adaptador NVIDIA de hardware,
sin errores WebGPU, pérdida de dispositivo ni fallo de autoridad. Los
242.129 cuadros incluyen arranque y repeticiones. Se excluyeron los
intentos interrumpidos después del último amanecer válido de cada tramo.
Hubo una petición de voz es_05.ogg cancelada en la 48.

La 53 volvió a abrir el día 86 y superó la entrada remota. Durante la 99,
una hiena y un facóquero se estorbaron al salir. Existía camino, pero las
dos reservas seguían pendientes. La prueba en CPU reprodujo el bloqueo
durante más de 185 s. Con 82908974e el mismo límite de 90 s de búsqueda
también cubre la espera de reserva. Se cancela la intención pendiente y se
retira el cuerpo una sola vez. En la repetición con el guardado del 99 se
retiró animal-12304 tras 90,02 s y se alcanzó el día 100. En otro ensayo
se mantuvieron cinco reservas bloqueadas hasta su retirada y el cierre.
La prueba WASM comprueba además el rechazo de la autorización caducada.

La 54 volvió a abrir el día 99 y alcanzó la cinemática final. En el
último muestreo el reloj de Draw era 62.238,82 s y el del juego
62.315,91 s. Se observó el resultado de la victoria, sin exigir al visor
el mismo instante ni verificar la reproducción de toda la cinemática.
El resumen de los dos últimos días incluye 97 impactos, 14 entregas,
12 cultivos destruidos y una reparación. El recuento de esos dos días
no incluye una bendición nueva. Por eso el verificador inicial lanzó
`Pilot interrupted or incomplete` después de registrar `victory`.
Se corrigió la comprobación para leer el total de despertares de la
partida. La condición actual se verificó contra la instantánea final y
cinco controles negativos. Se mantuvo intacto el registro original.

El recuento independiente de los cinco tramos dio 3.826 GuardianMagicHit
y 17 BlessingApplied, el mismo total de bendiciones que almacena el
estado final. Sin identificadores repetidos en los 4.143 eventos
rastreados entre tramos válidos. El contador de duplicados de todos los
eventos del último tramo también quedó a cero.

[Pasada 53](run-53.csv.gz), READY 1797694928397. Incluido el intento
interrumpido hubo 43.640 intervalos y 27 superiores a 100 ms. Entre la
primera muestra del 86 y la del 99 hubo 38.457 intervalos, 29,88 FPS,
p95 de 40,30 ms, p99 de 46,73 ms y 23 intervalos superiores a 100 ms.
El máximo de 467,84 ms en ese tramo incluyó 23,14 ms de CPU en Draw,
sin creaciones, subidas ni compilación en ese envío.

[Pasada 54](run-54.csv.gz), READY 1797696912349. En 8.552 intervalos,
29,90 FPS, p95 de 39,47 ms, p99 de 45,39 ms y cuatro picos superiores
a 100 ms. El peor, de 331,97 ms, coincidió con el cambio de jornada
y solo 25,18 ms de CPU en Draw. Sin altas, subidas ni compilación en los
cuatro. Hubo pruebas de CPU concurrentes. Son mediciones del recorrido
acelerado con refresco a 30 Hz.

## Rendimiento del paquete de victoria

Nueva partida, misma semilla, resolución y GPU. Reloj ordinario con
`--normal-speed --uncapped`. Se evaluó el tramo completo desde READY.
La 55 coincidió con la prueba de oleada en CPU. En la 56 ya había acabado.

| Muestra | READY ms Unix | Intervalos | FPS de Draw | p50 / p95 / p99 ms | ≤16,67 ms | >100 ms | Máximo ms |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| [55](run-55.csv.gz) | 1797697563903 | 6.284 | 98,93 | 8,73 / 17,79 / 28,46 | 93,6 % | 6 | 347,24 |
| [56](run-56.csv.gz) | 1797697701131 | 5.706 | 94,36 | 9,18 / 18,67 / 29,68 | 92,7 % | 8 | 180,92 |

En 13 de los 14 picos el cuadro llegó antes de tres segundos tras READY.
Solo tres de los catorce coincidieron con preparación. El máximo de la
56 incluyó 27 altas, una subida y una compilación. Draw consumió 6,60 ms
de CPU en ese envío. En otro intervalo de 105,70 ms hubo un aviso de
finalización de cola a 171,8 ms. Es una medida asíncrona que incluye
planificación del navegador. La excepción tardía de la 55 duró 171,73 ms
a +13,28 s y la CPU de Draw ocupó 169,13 ms. Hubo seis y siete avisos de
consultas de visibilidad caducadas, respectivamente. Sin errores WebGPU.

La mediana de CPU dentro de Draw en la 56 fue de 5,13 ms. La muestra
inicial supera la referencia de 60 FPS de media, con margen respecto a
la 31. El p95 excede el presupuesto de 16,67 ms en 2 ms. Persisten
tirones perceptibles al comienzo. No se certifican 60 FPS sostenidos,
ni se extrapola la tasa sin límite a las 100 noches o a otros equipos.

## Evaluación del cierre vigente

- **Flujo real y ciclos de juego.** Nueva partida, cuatro entradas por
  Continuar, economía, contratación, cultivos, defensas, reparaciones,
  magia, despertares y victoria en el paquete WebGPU Worker. El
  [reinicio](restart-30.json) y la salida con recursos retenidos se
  comprobaron por separado. La partida larga usó un jugador automatizado
  y reloj acelerado en la autoridad de la aplicación. La instrumentación
  registra el Host y los envíos reales. Los pasos se procesaron en el
  motor, sin adelantar el calendario por edición de estado.
- **Desacoplamiento.** En [W83](../../A6-ASTRA-AMPLIACION.md#L1699)
  el golpe de 3.956,85 s ocurrió tras perder el dispositivo y antes de
  conectar el sustituto. Se rechazó el segundo gasto de la bendición.
  En [W123](../../A6-ASTRA-AMPLIACION.md#L2014) se volvió al menú con la
  animación del trabajador aún pendiente. [W143–144](../../A6-ASTRA-AMPLIACION.md#L2229)
  cubren Gran Río, seis golpes y amanecer sin liberar la descarga del
  facóquero. [W147](../../A6-ASTRA-AMPLIACION.md#L2253) contrasta la
  recuperación gráfica. Son pruebas acotadas independientes de la victoria.
- **Pruebas complementarias.** Pasaron 56 controles de entrada de oleadas.
  La selección adicional de retirada, ataques y grupos dio 107 de 139 en
  la ejecución conjunta. Se contrastaron los 32 fallos con 9dd988690,
  anterior al ajuste de la 99. Se reprodujeron 31. Los casos 1, 5, 59 y
  61 pasaron al repetirlos juntos con el plan de golpes explícito, las
  regiones de contacto requeridas y margen para publicaciones de un
  único paso. En el 61 salieron los ocho cuerpos y se probaron dos
  recargas. Siguen fallando 28 controles históricos de
  `native-animal-crop-cohort-control.test.mjs` en la selección original
  y en el contraste previo. Son los casos 17, 20, 25–45, 47, 50 y 53–55.
  Incluyen el montaje de terreno sin responsable de recursos, secuencias
  de derrumbe, ocupación y sustitución de Draw. No se suprimieron ni
  se dan por validados. Con esos resultados no se ha demostrado otro
  bloqueo general en el flujo de juego de la aplicación.

La evaluación cumple los cinco criterios de integración, experiencia
funcional y medición de A6. Se cierra con los costes anteriores y la
deuda de QA indicada. El límite de distribución de itch.io es
independiente de la ejecución local de WebGPU.
