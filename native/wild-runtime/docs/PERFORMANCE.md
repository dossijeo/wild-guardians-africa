# Fase 11 · medir una sesión de Windows

## Repetición

Después de compilar, desde PowerShell en la raíz nativa, usar un directorio de prueba nuevo.

```powershell
$qa = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$exe = (Resolve-Path .cache/native-win/bin/Release/wild-native.exe).Path
$process = [Diagnostics.ProcessStartInfo]::new($exe)
$process.UseShellExecute = $false
$process.EnvironmentVariables['WG_NATIVE_PROFILE'] = $qa.FullName
$csv = Join-Path $qa.FullName 'sesion.csv'
$process.EnvironmentVariables['WG_FRAME_TRACE'] = $csv
$game = [Diagnostics.Process]::Start($process)
$game.WaitForExit()
node native/wild-runtime/trace-summary.cjs $csv
```

Ajustar la ruta del ejecutable a la compilación local. Sin la variable de traza no se reserva el anillo ni se lee el reloj de diagnóstico. Se guardan los últimos 16 384 envíos al salir de forma ordenada. Usar un archivo nuevo, el runtime rechaza sobrescrituras. Un cierre forzado puede dejar la sesión sin CSV.

Recorrido corto: entrar en Sabana y Mapungubwe, atravesar el jardín sin saltarlo, pulsar G, B y N, sembrar, contratar dos personas, centrar la cámara, pasar a 5×, guardar copia, pausar y salir. Verificar el checkpoint y los dos trabajadores en la copia. Repetir con caché fría y caliente por separado. El siguiente recorrido debe incluir primera oleada, poderes y varios regresos al menú.

## Interpretación

- El CSV contiene nanosegundos del reloj monótono de SDL. El resumen devuelve milisegundos. `frame_ns` mide el intervalo entre dos envíos correctos a SDL, incluido trabajo anterior al siguiente bucle. No mide duración de GPU ni tiempo exacto en pantalla. El primer envío y el primero tras ocultar la ventana valen cero.
- `input` abarca eventos y estado de ventana. `load` agrupa carga, inicio y recogida del mundo. `session` mide el trabajo del cliente al procesar publicaciones y enviar órdenes. `acquire` incluye la espera de la imagen de intercambio. `prepare` comprende preparar y grabar el dibujo. `submit` mide el envío. El trabajo posterior, por ejemplo completar el jardín, se refleja en el siguiente intervalo y no se atribuye a esas etapas.
- Escenas 0 menú, 1 jardín, 2 mundo, 3 visor. `pending` cuenta actores sin recursos gráficos, no trabajos ni especies. Agrupar por escena y tamaño, separar transiciones y discontinuidades. Los máximos de cada etapa pueden pertenecer a cuadros distintos.
- Guardar equipo, controlador, resolución, modo de presentación, revisión del código y recursos. Usar la misma secuencia y comparar p95, p99, peor racha y eventos sobre 16,67, 33,33 y 50 ms. El resumen marca filas inválidas con salida 2. Evitar inferir carga GPU de una espera de presentación.
- Falta instrumentar tiempos GPU por pase, transferencias, recursos vivos y por retirar, memoria gráfica real, latencia de órdenes y deriva del reloj. Las muestras externas de memoria privada de Windows se anotan por proceso.

## Primera muestra local

Windows, D3D12, GTX 1660, 1280 × 720, audio SDL simulado, día 1. Perfil desechable y órdenes enviadas a la ventana. Una sesión, sin prueba de oleada. Se conservaron 1089 filas con dos transiciones, una inicial y cero inválidas.

| Escena | Intervalos | p50 ms | p95 ms | p99 ms | Máx. ms | Más de 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Menú | 72 | 33,35 | 62,96 | 71,10 | 71,10 | 4 |
| Jardín | 259 | 33,34 | 34,98 | 67,06 | 251,35 | 6 |
| Mundo | 755 | 33,33 | 33,79 | 41,29 | 43,80 | 0 |

El cuadro de 251,35 ms contiene 250,67 ms en carga. El siguiente tarda 149,52 ms con 148,96 ms en adquisición. Separar lectura de paquetes, preparación CPU y envío a GPU antes de atribuir la causa. La mediana cercana a 33,33 ms requiere comprobar la cadencia de presentación y el monitor.

En el mundo hubo 25 intervalos con actores pendientes. Se confirmó una copia en tiempo de partida 19,392 con dos trabajadores. Memoria privada tras guardar: 679,9 MiB del cliente y 153,1 MiB del proceso de reglas. Son muestras de proceso, no VRAM ni una medición de fugas.

## Segunda muestra con tiempos internos

Con `WG_FRAME_TRACE` activo, la salida de diagnóstico incluye una línea `WG_LOAD_FRAME` por carga. Segunda apertura del mismo recorrido a 1280 × 720 con dos contrataciones y copia confirmada. El peor intervalo durante el jardín fue de 242,87 ms. La etapa de carga midió 242,26 ms, de los que 241,37 ms transcurrieron dentro de la preparación del renderer.

| Etapa en el hilo de ventana | ms |
| --- | ---: |
| Lectura de paquetes, cielo y otros datos | 46,38 |
| Preparación CPU restante | 84,91 |
| Creación de recursos por la API gráfica | 35,53 |
| Preparación de la transferencia | 61,97 |
| Grabación y envío | 4,11 |
| Resto y liberación | 8,48 |

Se miden llamadas en CPU, incluidas posibles esperas. La finalización en GPU y el tiempo para adquirir la siguiente imagen son independientes. No se deduce una mejora de rendimiento de la diferencia entre las dos muestras. La segunda sesión tuvo 757 intervalos de mundo, p99 de 41,65 ms y 24 con actores pendientes.

## Lote 11c · carga en segundo plano

Mismo recorrido D3D12 a 1280×720. La tarea de generación del mundo leyó y decodificó los WGL, cielo y entorno en 88,83 ms. Procesó un paquete cada vez. La ventana recibió las tablas por movimiento y mantuvo la creación de recursos gráficos. WG_LOAD_PREFETCH mide la tarea de fondo y puede solaparse con el dibujo del jardín.

| Medición | 11b | 11c |
| --- | ---: | ---: |
| Tiempo en loadFrame del hilo de ventana | 241,37 ms | 135,66 ms |
| Mayor intervalo del jardín | 242,87 ms | 154,15 ms |
| p99 de intervalos de mundo | 41,65 ms | 42,27 ms |
| Pico de conjunto de trabajo del EXE | 541,03 MiB | 539,95 MiB |

La ventana aún dedicó 37,83 ms a preparación, 36,55 ms a creación gráfica, 48,26 ms a transferencia en CPU, 4,22 ms al envío y 8,79 ms al resto. Hubo 761 intervalos de mundo, 26 con actores pendientes, y un guardado con dos trabajadores a 19,604 s. Una ejecución por versión no establece una reducción sostenida del consumo o del p99. El pico excluye el proceso de simulación y la VRAM.

El control fuera de pantalla compara píxeles de la primera imagen en cada bioma con y sin preparación en segundo plano a tiempo fijo. Comprueba también cancelación solicitada antes de leer y carga posterior. Falta medir cancelación durante una lectura y transferencias con GPU en vuelo.

## Transferencias progresivas durante el jardín · 11i

La ventana inicia la subida cuando el lector termina. En cada vuelta prepara como máximo un lote de 4 MiB y admite hasta dos lotes pendientes. Tras retirar las copias genera los mipmaps y el mapa de sombras. Solo publica el mundo cuando la GPU confirma el último envío. Al cancelar, el menú sigue retirando trabajo pendiente. La simulación no consulta estos estados.

Para comparar, definir `WG_SYNC_WORLD_UPLOAD=1` antes de abrir el EXE y quitar la variable para usar los lotes. Con `WG_FRAME_TRACE`, `WG_LOAD_FRAME` mide la preparación inicial en la ventana. `WG_WORLD_READY` incluye el tiempo transcurrido entre cuadros del jardín hasta la publicación. `max_poll_ms` mide el trabajo en la ventana en una llamada, no tiempo de ejecución de GPU. `WG_SESSION_START` separa la apertura del proceso, la preparación de la solicitud y el envío inicial.

Prueba de día 1 en Windows D3D12 con GTX 1660, 1280×720, tutorial ES, salida de audio simulada, dos trabajadores y guardado. Son muestras individuales.

| Medición | 11h síncrona | 11i por lotes | 11i por lotes sin capturas |
| --- | ---: | ---: | ---: |
| Preparación inicial en la ventana | 141,20 ms | 76,91 ms | 77,12 ms |
| Mayor intervalo del jardín | 142,31 ms | 78,02 ms | 78,30 ms |
| Cuadros del jardín por encima de 50 ms | 11 | 2 | 1 |
| p95 de mundo | 33,91 ms | 33,92 ms | 33,96 ms |
| Mayor intervalo de mundo | 43,44 ms | 1035,46 ms | 43,75 ms |
| Pico de conjunto de trabajo del EXE hasta la muestra de guardado | 541,03 MiB | 446,69 MiB | 428,79 MiB |

La primera pasada por lotes necesitó 51 llamadas y 1,70 s de tiempo transcurrido. La más larga ocupó 9,30 ms de ventana. Persisten 39,28 ms de preparación de CPU y 37,58 ms de creación de recursos en el arranque. La memoria excluye la VRAM y el proceso de simulación. No se ha medido una campaña prolongada.

En el pico de mundo, 1034,11 ms correspondieron a la fase de entrada. La traza no demuestra qué llamada se detuvo. Ese pico no se reprodujo al omitir las capturas. No se puede atribuir a la grabación ni descartar que vuelva a ocurrir.

La prueba D3D12 de los seis biomas cancela después del primer lote, cierra, vuelve a entrar y exige igualdad exacta de la imagen a cámara y tiempo fijos. También comprueba el cierre al solicitar dos animales. La prueba no determina si la primera copia seguía en vuelo cuando llegó la cancelación.

En el EXE, Escape canceló la carga tras 17 consultas sin crear ranura. Al volver a entrar, la escena quedó lista tras 52 consultas. La apertura del proceso ocupó 6,62 ms en esa sesión. De 817 intervalos de mundo, seis superaron 50 ms y el máximo fue 73,17 ms. En los seis predominó la adquisición de la imagen de la cadena de intercambio. El motor reabrió la copia guardada con dos trabajadores y conservó el reloj.

## Geometría y arranque de sesión en segundo plano

Comparación de dos sesiones Windows Release a 1280×720 con capturas, tutorial en español, salida de audio simulada y perfiles temporales. La referencia es a28e11522. La carga inicial en la ventana mide una llamada a loadFrame, no todo el jardín.

| Medida | Anterior | Actual |
| --- | ---: | ---: |
| Preparación inicial en la ventana | 76,91 ms | 37,75 ms |
| Preparación de CPU dentro de esa llamada | 39,28 ms | 2,49 ms |
| Creación de recursos dentro de esa llamada | 37,58 ms | 35,21 ms |
| Intervalo máximo durante la carga | 78,02 ms | 38,63 ms |
| Pico de conjunto de trabajo del EXE hasta el guardado | 446,69 MiB | 446,56 MiB |

La geometría ocupó 38,68 ms en el hilo de lectura. Las transferencias requirieron 52 consultas en 1,74 s, con un máximo de 9,31 ms por consulta. Los 31 PNG de día, noche, giro, cielo y fluidos a tiempos fijos coincidieron byte por byte entre las dos compilaciones.

Al pulsar Jugar, preparar la solicitud ocupó 0,13 ms, despachar el inicio 0,05 ms y encolar el envío 0,10 ms. Abrir el proceso en segundo plano ocupó 6,51 ms. El juego registró 825 intervalos con p95 de 33,82 ms y máximo de 48,42 ms. En el menú cuatro de 75 superaron los 50 ms. Esta muestra no demuestra una mejora de memoria ni descarta que vuelva el pico de entrada.

El control de cierre rápido comparó el hash de la ranura ya creada al completar el jardín antes de pulsar Jugar y después de salir. Se conservó y no quedó ningún proceso hijo de simulación. La prueba no identifica el instante de apertura. El control unitario sí fuerza la cancelación mientras la creación sigue pendiente.

## Creación progresiva durante el jardín

La ruta normal crea hasta dos recursos por consulta antes de iniciar las transferencias. La vía síncrona recorre el mismo plan de una vez. WG_WORLD_CREATE mide las llamadas de creación en CPU por separado de WG_LOAD_FRAME. Ninguna de las dos métricas representa el tiempo de ejecución en GPU.

En una sesión a 1280×720 con el mismo recorrido y capturas que f1d309f11, la preparación inicial en la ventana ocupó 2,85 ms. Las 27 llamadas de creación posteriores sumaron 41,32 ms y la mayor ocupó 4,00 ms. La consulta más larga durante la creación y subida ocupó 9,25 ms. El mundo quedó listo tras 65 consultas y 2,17 s, frente a 52 y 1,74 s antes. El reparto reduce el trabajo concentrado en el primer cuadro a costa de más tiempo hasta que el mundo está listo.

El máximo de 266 intervalos de carga fue 37,34 ms y el de 824 de juego fue 43,38 ms. Cuatro intervalos de menú superaron los 50 ms. El pico de conjunto de trabajo del EXE hasta el guardado fue 451,28 MiB frente a 446,56 MiB. Son sesiones individuales sin incursión y sin evidencia de ahorro de memoria.

Los 31 PNG de referencia de D3D12 coinciden con f1d309f11. La prueba de los seis biomas cancela tanto en creación parcial como al comenzar la subida, reentra y comprueba la imagen final. El control de inicio de sesión usa un perfil temporal y procesos reales, cancela un arranque, reintenta y construye el centro. No identifica si la cancelación coincidió con la llamada del sistema que crea el proceso.

## Primera incursión y observación de finalización

En Windows Release D3D12 con GeForce GTX 1660, 1280×720, perfil nuevo de Sabana, audio simulado y tutorial desactivado se construyó el centro, se sembró, se contrataron dos trabajadores y se seleccionó 5×. Sin capturas durante el recorrido. WG_FRAME_TRACE incluye en el registro las marcas WG_SPEED y WG_RAID con el mismo reloj de SDL que end_ns. La incursión se marca al recibir el cambio de estado, no al presentar la primera imagen. El primer cambio a activa fue el día 1 a tiempo 442,04 con una bestia.

| Ventana de tiempo real | Cuadros | Mediana | p95 | Máximo | Con actores pendientes |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20 s antes de la marca | 600 | 33,33 ms | 33,69 ms | 49,39 ms | 0 |
| 20 s desde la marca | 600 | 33,33 ms | 33,75 ms | 41,26 ms | 4 |

Ningún intervalo de mundo superó 50 ms en esta sesión. El máximo de todo el mundo incluyó 31,82 ms en adquisición y 17,05 ms en preparación. Los picos del conjunto de trabajo observados fueron 438,59 MiB en el EXE y 183,10 MiB en el proceso de simulación. Se midieron por separado y no incluyen una medida de VRAM. La prueba terminó tras la ventana de 20 s. No acredita la noche completa ni oleadas mayores.

Pasaron 193,59 s entre elegir 5× y recibir la incursión. Incluso suponiendo que el reloj de juego partiera de cero al elegir la velocidad, el ritmo medio no habría superado 2,29×. El tiempo de partida al elegir 5× no se registró. LivePipe encola en send y comienza a escribir en poll. Falta aislar la espera hasta el siguiente ciclo, el coste del motor y posibles pausas.

Para observar la cola, asignar a WG_GPU_FENCE_TRACE una ruta de CSV nueva distinta de la de WG_FRAME_TRACE. Por defecto solo se pide fence en envíos de mundo. Se consulta sin esperar y el fichero se escribe al salir. El intervalo desde la devolución del envío hasta la primera consulta positiva incluye el tiempo hasta esa consulta y posible trabajo en cola. No mide la duración de GPU ni la latencia hasta la pantalla.

Se recogieron 6 895 observaciones únicas con mediana 66,67 ms. Quedaron tres sin observar al salir, sin omisiones por capacidad, sobrescrituras ni relojes inválidos. En los primeros 20 s tras elegir 5× el p95 de cuadro fue 33,78 ms con observación y 33,83 ms en otro recorrido corto sin ella. Un par de sesiones no establece el coste exacto de la instrumentación.

## Primera escritura al encolar la orden

LivePipe intenta una sola escritura sin bloqueo de hasta 32 KiB al recibir una orden. Si la tubería está ocupada o acepta solo una parte, la siguiente consulta continúa desde el primer byte pendiente. El proceso acepta una orden en vuelo. La lectura y la aplicación de la respuesta siguen en el ciclo de la ventana.

En un control con motor real y cadencia simulada de 33 ms, 20 avances de 0,15 s con dos trabajadores produjeron los mismos resultados observados. La mediana desde la puesta en cola hasta observar la respuesta pasó de 67,06 a 33,82 ms al dar oportunidad de escribir inmediatamente. El tiempo incluye la espera entre consultas.

Repetición del recorrido anterior en D3D12 con ambas trazas, sin capturas. Las dos sesiones solicitaron 5× y comunicaron una bestia. No son una reproducción determinista.

| Medida | Envío diferido | Primera escritura inmediata |
| --- | ---: | ---: |
| Tiempo real desde seleccionar 5× hasta la primera incursión | 193,59 s | 96,80 s |
| Reloj del día al recibir la incursión | 442,040 s | 442,074 s |
| p95 de cuadro en los 20 s posteriores | 33,75 ms | 33,71 ms |
| Máximo en los mismos 20 s | 41,26 ms | 41,41 ms |
| Pico de conjunto de trabajo del EXE | 438,59 MiB | 439,16 MiB |
| Pico observado del proceso de simulación | 183,10 MiB | 198,18 MiB |

La nueva marca WG_SPEED registró el reloj confirmado del día en 6,558 s al seleccionar 5×. Hasta la incursión avanzó 435,516 s en 96,803 s reales, equivalente a 4,50×. El límite actual de 0,15 s por solicitud y un solo avance por vuelta a 30 cuadros/s es compatible con ese techo. La primera sesión solo permite acotar la media por arriba. Falta desacoplar el despacho de la cadencia visual.

La segunda sesión recibió el fin de la incursión 16,53 s después de su inicio. Un intervalo de mundo alcanzó 50,12 ms antes de seleccionar 5×. Los 20 s posteriores al inicio incluyeron cuatro cuadros con modelos pendientes. No se acredita ahorro de memoria ni continuidad en oleadas mayores.

## Control del guardián y del reloj de sesión

Con WILD_GUARDIAN_FACE_BANK=ON y WG_WORLD_PROFILE=1 en wild-world-render-test (D3D12, 640×360), el primer guardián quedó disponible en 1,16 s. La consulta de actualización más larga durante la espera fue de 0,066 ms. El intervalo máximo con lectura sincronizada de la imagen fue de 94,74 ms. Esa medida incluye esperar a la GPU y copiar píxeles. Falta aislar la primera aparición en una ventana sin capturas. La órbita posterior de 360 cuadros con dos trabajadores y dos animales dio p95 de 3,01 ms y máximo de 3,23 ms. No incluye al guardián ni al simulador.

En el retrato de 138 px, ES_01 y EN_01 a 0,4 s cambiaron respectivamente 96 y 122 píxeles frente al reposo con el mismo reloj visual y un umbral de cuatro niveles en al menos un canal RGB. En vuelo se midieron 104 con ES_01. El resultado al retirar cada muestra coincidió exactamente con el previo. Las 31 capturas de referencia de mundo coincidieron con 4810fad92.

En un prototipo aislado de transporte con el mismo motor, cinco segundos activos a 5× y un segundo de pausa, se observaron 166 respuestas a 166 avances de 0,15 s con consultas simuladas cada 33 ms, cada 100 ms y sin lector. En los tres casos el reloj del juego avanzó 24,9 s y quedaron 0,1 s acumulados. El lector simulado y el envío compartían hilo. No se ha sustituido el reloj de producción ni comprobado la entrega de eventos entre hilos.

## Control de transporte con dos hilos

Con el motor empaquetado anterior y dos hilos reales, el propietario de LivePipe publicó vistas inmutables y separó la respuesta al guardado. El lector hizo 145 consultas útiles con espera de 33 ms, 50 con espera de 100 ms y ninguna en el tercer escenario. No se detectaron mutaciones ni inversiones. Una solicitud de guardado recibió respuesta a los 68,7, 68,2 y 182,4 ms respectivamente. Son tres ensayos breves sin GPU.

En los tres casos se generaron 25 s a 5× con un segundo adicional de pausa sin envíos de avance. Se recibieron 166 respuestas con 24,9 s observados y se cerró con el último avance de 0,1 s en vuelo. Su ejecución quedó indeterminada. El prototipo no conectó la cola de eventos ni los recibos de consumo del motor. El reloj de la aplicación continúa en el hilo actual.

## Ambiente con tutorial

Sesión de Sabana en Windows D3D12 a 1280×720 con el banco facial activado y salida SDL simulada. La mezcla de cuatro capas entregó PCM no silencioso. Se confirmó una sola voz de contratación, su interrupción, la lectura de trabajo y la copia en ranura nueva con dos trabajadores. El motor reabrió basic.work. No se comprobó la audición física.

La traza de 824 cuadros de mundo registró p95 de 33,97 ms, p99 de 39,81 ms y máximo de 47,83 ms, con 45 cuadros con algún modelo pendiente. En el menú hubo cuatro intervalos por encima de 50 ms y en el jardín ninguno. Hubo capturas de la ventana y no se aisló el coste de audio. Los cuatro o cinco bucles residentes añaden unos 8,6 o 10,6 MiB de PCM. El coste real del proceso incluye otros recursos.

## Reloj autónomo con transporte real

Ensayo de CPU, checkpoint del día 10 con dos empleados, SessionThread y LivePipe con variante privada del motor que confirma consumo. Se activó el avance durante tres segundos por caso. Un consumidor independiente retiró los efectos. Tras pedir pausa se esperaron 250 ms sin recibos, se pidió el guardado y se comprobaron otros 250 ms sin avances. Los cuatro casos cerraron sin resultado incierto y reabrieron las copias con el día, tiempo y dos empleados esperados.

| Velocidad | Lectura visual | Recibos | Entrada confirmada (s) | Intervalo nominal × velocidad (s) | Mayor separación entre recibos (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| 1× | Sí | 86 | 2,990872 | 3,001907 | 83,96 |
| 1× | No | 84 | 3,000001 | 3,000015 | 98,98 |
| 5× | Sí | 342 | 14,973807 | 15,003655 | 111,96 |
| 5× | No | 365 | 14,984593 | 15,004725 | 83,97 |

El nominal toma los instantes de envío de reanudar y pausar al buzón. El propietario aplica esos cambios de forma asíncrona. La diferencia máxima de 29,85 ms de entrada respecto al nominal no identifica por sí sola el tiempo pendiente. La separación entre recibos incluye sondeo y planificación del consumidor. No mide duración de cuadro, coste de GPU ni latencia aislada del motor. El ensayo no incluye incursiones.

## Saldo del reloj al final de la jornada

En una prueba CPU con la variante de recibos y dos trabajadores, día 1 desde el segundo 248, la orden 14 confirmó 0,14999999997281974 de los 0,15 s solicitados. El propietario retuvo el resto y detuvo el avance. La autoridad no comunicó pausa ni incursión. Un cálculo separado reproduce el resto al cruzar el segundo 250 con el límite del bucle de advanceReal. El tamaño del resto por sí solo no autoriza reanudar ni redondear a consumo completo.

Con el host y SessionOwner integrados y una variante privada de la autoridad JS, la traza de advanceReal confirmó que la orden 14 salió del bucle con un resto positivo y todos los pasos internos completados. La orden 15 solicitó 0,10000000002718026 s y consumió 0,1 s. La 16 solicitó y consumió 0,07500000002718026 s. El acumulador terminó a cero, con 16 confirmaciones para 16 órdenes. Se usó el transporte real y el módulo WASM en CPU. Un control independiente con un estado preparado al amanecer confirmó 0,049999999999990906 s y abrió la pausa de contratación sin marcar resto numérico. Esta prueba comprueba la contabilidad del reloj. La cadencia del juego y su memoria siguen pendientes de medición con el nuevo hilo activo.

En la misma transición, una pausa local antes de recibir la respuesta 14 mantuvo el saldo de 2,718 × 10⁻¹¹ s durante un segundo de entrada. Dos solicitudes de reanudación consecutivas no duplicaron el envío. El saldo volvió a cero en la orden 16.

En otro recorrido con la misma partida y pasos de 0,15 s, el host y la autoridad privada confirmaron 293 avances. La petición 294 quedó sin confirmar, con 0,06 s registrados al devolver una promesa y 0,15 s al resolverla. El propietario se detuvo sin atribuir consumo ni volver a ejecutar la petición. LiveWorld sigue con el reloj anterior.

La espera de la orden 294 correspondía a la llegada a casa de worker-8. La variante privada certifica únicamente ese retiro civil confirmado, sin avance de reloj durante la espera y con continuación síncrona completa. Las primeras 293 respuestas coincidieron con el control. Con una espera adicional inyectada, la orden 294 quedó de nuevo sin certificar. El control de integración sin sonda con el host que incluye riego llegó a 400 confirmaciones y conservó un saldo de 2,718 × 10⁻¹¹ s. La autoridad de recibos no viene activada en el paquete.

## Audio de riego

La prueba de Manglares usa el guardado manglares712-mid-water, un perfil temporal, LiveWorld, el proceso de campaña y el controlador de audio simulado de SDL. En 35 avances de 0,1 s se abrieron las dos voces. Al pausar se detuvieron, el reloj no avanzó y al continuar se volvió a iniciar solo la regadera. Al terminar el vertido quedaron cero voces. Los dos originales suman 1 234 800 bytes de PCM estéreo de 16 bits a 44,1 kHz en caché, sin incluir las colas de SDL. Al cerrar el mundo la caché dejó de retener los clips. El control no mide la latencia acústica, el pico de memoria del proceso ni la calidad de la mezcla en altavoces.

En la salida simulada, las ganancias de cada voz conservaron el factor 1, 0,5 y 0,2 a distancias de 0, 24 y 48 unidades. En la sesión restaurada de Manglares se desplazó solo el punto de escucha a 24 unidades. SDL informó 0,175 para la regadera y 0,08 para el suelo, con volumen de efectos al máximo. La regadera conservó su ganancia al reanudar.

## Avance independiente hasta la primera incursión

Desde el guardado de Sabana del día 1, segundo 248, el propietario con LivePipe y el objetivo separado wild-live-validation confirmó 864 avances de 0,15 s de presupuesto hasta el comienzo de la incursión. El acumulado confirmado fue 129,59999999997487 s y el saldo pendiente 2,718 × 10⁻¹¹ s. La operación 865 guardó la partida. La copia reabrió en el segundo 377,6 con dos empleados. Coincidieron los registros de envíos, respuestas y tiempo por paso con el control previo de la variante privada. Se rechazaron una raíz idéntica, un lock distinto y otra instalación de Three en el árbol de validación.

Se usó la variante de autoridad con recibos de llegada a casa, aún externa a la rama nativa. El host normal indicó consumo desconocido en el primer avance con identidad. No se jugó la incursión ni se midió el rendimiento gráfico en esta prueba de CPU.

### Continuación de la primera incursión

Se repitieron los 864 envíos y coincidieron respuestas y saldos de reloj con la prueba anterior. Al reabrir la partida con wild-live-validation se transfirieron los 2,718 × 10⁻¹¹ s pendientes. La primera respuesta sin incursión activa fue la 274. Se confirmaron 600 avances adicionales (90 s) sin repeticiones ni consumo incierto. El control terminó por su límite, con dos empleados en el segundo 467,6 del día 1. Se usó el mismo WASM en la compilación aislada y en la prueba. La variante de autoridad sigue siendo privada. Este control de CPU no mide tirones ni memoria.

### Contratación del día 2

La repetición con wild-live-validation confirmó los mismos 600 avances tras la reapertura y otros 883 hasta la pausa de contratación. La solicitud 1 483 consumió 0,1 de 0,15 s. Quedaron 0,05000000002718025 s pendientes en el propietario. La solicitud 1 484 fue un guardado. La copia reabrió en el día 2, segundo 0, con 480 monedas, cero trabajadores y la contratación pendiente. La prueba terminó antes de contratar. Este saldo del reloj no está en la partida. Los registros de envíos, respuestas, saldos y eventos coincidieron con el ensayo instrumentado de la variante privada.

### Transferencia del saldo al contratar

Con la variante privada y el objetivo aislado se repitió el recorrido anterior. Los registros de envíos, respuestas, saldos y eventos coincidieron hasta el guardado del día 2. Tras abrir la copia, el propietario nuevo aceptó 0,05000000002718025 s pendientes en pausa y rechazó un segundo intento. Transferir el saldo no envió órdenes. La única contratación dejó dos empleados y 410 monedas. Tras liberar la pausa y la frontera, un avance sin tiempo nuevo consumió exactamente el saldo. Quedaron cero segundos pendientes. La prueba trasladó el dato en memoria sin modificar el guardado. No acredita restauración automática al reiniciar el ejecutable.

### Contactos de cosecha en SDL

Con SDL_AUDIO_DRIVER=dummy y la campaña real desde sabana714-d3-before-paid-harvest, el trabajador contratado cosechó y entregó la caja. Se inició una voz farm_harvest_pick y ninguna de recogida de caja suelta. Al restaurar sabana714-mid-harvest se verificó la actividad sin repetir el marcador ya pasado. La prueba del receptor cubre los siete WAV, la atenuación, la cancelación, la pausa y el máximo de 8 MiB de PCM residente con datos de control. El máximo no incluye la lectura temporal ni los buffers del dispositivo. No se midió una reducción de memoria total ni la cadencia del juego en este control.

## Proyección de estructuras y cultivos · 22 de diciembre

Mediana por actualización en un Xeon E3-1270 v2, clang 23.1.8, Release con optimización O3. Se alternaron 21 bloques de cada variante, con 200 actualizaciones por bloque pequeño y 20 por bloque denso. La versión anterior copiaba, serializaba y volvía a analizar los datos de colocación. La directa usa el documento ya analizado. Se verificó la igualdad de los elementos visibles con seis piezas de poblado, altura determinista y capacidad de vector reservada.

| Estructuras y plantas | Visibles | Anterior | Directa | Bytes solicitados antes | Bytes solicitados ahora |
| --- | ---: | ---: | ---: | ---: | ---: |
| 12 y 24 | 39 | 191,83 µs | 18,53 µs | 57 455 | 288 |
| 500 y 1 500 | 1 859 | 9 345,19 µs | 990,98 µs | 2 647 407 | 12 384 |

El recuento separado de solicitudes ordinarias de new y new[] excluye malloc directo, asignaciones con alineación especial y sobrecarga del asignador. En la escena densa bajó de 35 430 a 508 llamadas. Son datos sintéticos de esta operación. La memoria residente, el tiempo de GPU y la cadencia del juego completo requieren mediciones propias.

### Espera de imagen en SDL

Usar WG_FRAME_TRACE y WG_ACQUIRE_TRACE con dos rutas de CSV diferentes. El segundo anillo guarda hasta 16 384 cuadros y se escribe al salir. Unir por end_ns. command_ns mide la obtención del búfer de comandos y swapchain_wait_ns comprende la espera de la imagen y las comprobaciones contiguas. Su suma corresponde a acquire_ns. Son tiempos del hilo de presentación. journey_moving y journey_departing indican si había un viaje de cámara.

En dos recorridos de 1280 × 720 coincidieron los 1256 y 1255 registros respectivamente. En cada uno hubo cuatro cuadros de menú superiores a 50 ms, uno en reposo y tres de ida. La espera ocupó entre 65 y 75 ms frente a menos de 0,002 ms para obtener el búfer. El segundo recorrido, con música en salida simulada, registró además un cuadro de carga de 55,30 ms y uno de mundo de 55,51 ms. El envío ocupó 19,83 y 21,75 ms respectivamente. Estas mediciones no aíslan el coste de la GPU ni el de la música.

### Menú y cola de GPU

Activar también WG_GPU_FENCE_MENU_TRACE=1 y ejecutar `node menu-fence-correlate.cjs cuadros.csv adquisicion.csv fences.csv` con los tres CSV de la misma sesión. El análisis cruza end_ns y reconstruye el intervalo de espera. Revisar WG_FENCE_OBSERVATION al cerrar. Los envíos abandonados o sin observación positiva quedan fuera del CSV. Solo se sondea entre cuadros, por lo que un fence puede haberse completado sin que el hilo lo haya detectado.

En dos recorridos de 1280 × 720 con audio deshabilitado mediante controlador inexistente, los 1259 y 1397 cuadros coincidieron con sus tiempos de adquisición. En ambos hubo cuatro cuadros lentos de menú con dos envíos anteriores todavía sin observar. Se abandonaron seis observaciones por recorrido, sin omisiones por capacidad, sobrescrituras ni errores de reloj. En el primero, tres de los picos coincidieron con el acercamiento al tótem. Al retrasar la entrada hasta los ocho segundos, los cuatro ocurrieron en reposo entre 3,54 y 3,74 s del reloj SDL. La espera de imagen fue de 56,19 a 66,12 ms. Esto permite reproducirlos sin iniciar el viaje. No permite atribuirlos a la ejecución en GPU.

En el segundo recorrido, el mundo tuvo 912 cuadros con p95 de 33,98 ms y máximo de 74,59 ms. Hubo tres esperas de imagen de más de 50 ms en el mundo. La instrumentación y la duración del menú variaron respecto a los recorridos previos. No cabe inferir un efecto del audio sobre la cadencia.

### Aislamiento del dibujo del tótem

Solo el ejecutable de validación consulta WG_MENU_NO_3D. Con valor 1 omite suelo, tótem, halos y luciérnagas durante el menú con interfaz visible. Se conservan las dos placas del paisaje, la preparación de CPU, UI, render pass y sincronización. En el mismo ejecutable con las tres trazas, menú quieto a 1280 × 720 y sin dispositivo de audio, se compararon los primeros 120 intervalos válidos de cuatro arranques.

| Dibujo | Mediana (ms) | p95 (ms) | Máximo (ms) | Más de 50 ms |
| --- | ---: | ---: | ---: | ---: |
| Completo | 33,36 | 35,22 | 68,03 | 4 |
| Sin elementos 3D | 33,33 | 34,22 | 66,75 | 4 |
| Sin elementos 3D | 33,34 | 34,14 | 70,27 | 4 |
| Completo | 33,33 | 36,05 | 66,97 | 4 |

Cada cierre abandonó tres observaciones de fence. Sin omisiones por capacidad, sobrescritura ni errores de reloj. Omitir esas llamadas no eliminó los picos. No se midió el tiempo de GPU de cada pasada.

En una partida aparte con sonido simulado, al redimensionar la ventana de contratación se registraron cinco cuadros superiores a 50 ms de 17 en cada tamaño temporal (740 × 360 y 390 × 844). Las capturas y cambios de tamaño impiden usar ese tramo como medida de juego estable.

### Límite de cuadros en vuelo

Con el menú completo en reposo a 1280 × 720, se compararon seis aperturas del mismo ejecutable de validación. Al omitir WG_GPU_FRAMES_IN_FLIGHT o darle el valor default se conserva el comportamiento de SDL. Con 1 o 2, el ejecutable solicita el límite una vez después de asociar la ventana. Se comprobó el rechazo de una opción inválida. El registro confirma que SDL aceptó la solicitud. No hay lectura independiente de la configuración efectiva del controlador.

| Límite solicitado | Mediana (ms) | p95 (ms) | Máximo (ms) |
| --- | ---: | ---: | ---: |
| Predeterminado | 33,33 | 35,26 | 67,72 |
| 1 | 33,34 | 36,79 | 69,34 |
| 2 | 33,34 | 34,84 | 76,61 |
| 2 | 33,35 | 36,13 | 68,41 |
| 1 | 33,33 | 38,60 | 66,95 |
| Predeterminado | 33,35 | 36,22 | 100,01 |

En los primeros 120 intervalos válidos de cada apertura, solo los intervalos 6 a 9 superaron los 50 ms. En los 24 casos, la espera de imagen duró entre 61,68 y 99,36 ms y quedaban dos envíos por observar al iniciarse. En cada cierre se abandonaron tres observaciones, sin omisiones por capacidad, sobrescritura ni errores de reloj. Se descartó un intento anterior por exceder el plazo de cierre del control de ventana. La nueva serie volvió a obtener la ventana activa al cerrar.

Cambiar el límite no evitó los picos en esta máquina. Se conserva el ajuste predeterminado. En dos trazas anteriores sin observación de fences se encontraron los mismos cuatro índices lentos. El contraste de presentación se detalla a continuación.

### Presentación del menú en D3D12 · 22 de diciembre

Solo el ejecutable de validación aislado lee WG_GPU_PRESENT_MODE. Admite default, mailbox e immediate. Para los dos últimos comprueba soporte, aceptación de SDL y conservación del formato de la cadena de intercambio. Una opción inválida impidió el arranque en la prueba. SDL aceptó MAILBOX. No se consultó el modo efectivo del compositor.

Serie consecutiva en GeForce GTX 1660 a 1280×720 con tótem, sin dispositivo de sonido y con el límite de cuadros predeterminado. Primeros 120 intervalos válidos por apertura, numerados desde 1. Tiempos en ms.

| Modo solicitado | Mediana | p95 | Máximo | Intervalos de más de 50 ms |
| --- | ---: | ---: | ---: | --- |
| Predeterminado | 33,33 | 37,34 | 67,34 | 6–9 |
| MAILBOX | 33,32 | 34,96 | 66,72 | 16–19 |
| MAILBOX | 33,32 | 35,65 | 72,12 | 18–21 |
| Predeterminado | 33,34 | 35,34 | 71,97 | 6–9 |

La espera de imagen en los dieciséis picos fue de 62,45 a 71,75 ms. Al cerrar quedaron tres observaciones pendientes por apertura, sin pérdidas de capacidad ni errores del reloj. MAILBOX desplazó la racha sin eliminarla. Conservamos la configuración habitual. La espera en CPU comprende posibles retrasos del controlador, la GPU y el compositor. Estas cifras por sí solas no permiten repartir el tiempo entre ellos.

### Entrada desde el jardín y espera de imagen

En una sesión de validación D3D12 en Sabana a 1280×720 con GTX 1660, audio SDL simulado y capturas de ventana, se registraron 42 intervalos desde el primer cuadro del mundo hasta 1,4 s después, incluido el cambio de escena. Mediana 33,45 ms, p95 38,46 ms, máximo 40,14 ms. La preparación del mundo en el jardín ocupó 2,20 s y su consulta más larga duró 10,69 ms. La sesión continuó hasta contratar a dos trabajadores y guardar. Entre los 874 intervalos interiores del mundo el máximo fue 49,83 ms. Esta muestra corta no acredita fluidez en una campaña larga.

En el menú de ese mismo arranque hubo cuatro esperas de 60,31 a 66,32 ms. En las cuatro se observaron dos envíos pendientes antes de adquirir la imagen y uno después. No hubo desbordamientos ni errores del reloj. Se abandonaron cinco observaciones en cambios de escena y cierre. Que un envío pasase a figurar como completado entre las consultas no establece cuándo acabó la GPU ni identifica por sí mismo el cuello de botella.

El ejecutable aislado acepta WG_GPU_WAIT_FENCE_TRACE con una ruta de CSV nueva y distinta de WG_FRAME_TRACE, WG_ACQUIRE_TRACE y WG_GPU_FENCE_TRACE. Requiere esos tres registros y WG_GPU_FENCE_MENU_TRACE=1. Las consultas adicionales son no bloqueantes y añaden coste al tramo de adquisición. Para delimitar la llamada se resta wait_begin_ns de wait_end_ns. Los registros se escriben al cerrar.

### Continuar de noche · Desierto, día 1

Ejecutable de validación aislado con reglas de 655c3164f, D3D12 a 1280×720 y perfil temporal. Se abrió la misma ranura en plena incursión desde el menú. El jardín terminó con cuatro plantas, el mundo abrió 25 sectores y 14 objetos de noche, y al jugar se registraron el aviso del escudo y la escena de ataque.

| Modo | Mundo listo (s) | Intervalos iniciales | Máximo (ms) | Juego, privada / residente (MiB) | Campaña, privada / residente (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Normal con capturas | 2,00 | 41 | 67,92 | 686,7 / 410,8 | 130,7 / 118,3 |
| Normal sin capturas | 2,04 | 41 | 41,42 | 677,0 / 407,3 | 130,4 / 117,8 |
| Reducido con capturas | 2,04 | 3 | 33,17 | 678,3 / 410,1 | 130,3 / 117,6 |

Se toman los intervalos terminados en los primeros 1,4 s o 120 ms desde el primer cuadro de mundo, sin contar el de entrada. En el de 67,92 ms hubo 33,31 ms en adquisición y 34,45 ms en envío. Una pasada por variante no permite atribuir la diferencia a PrintWindow. Los recorridos usaron las mismas sondas de espera y memoria. No miden una jornada hasta la primera incursión.

En Windows se puede ejecutar `pwsh -File tools/memory-sampler.ps1 -TargetPid 1234 -CsvPath muestra.csv -Seconds 60` con el PID real y un CSV nuevo. El muestreo cada 500 ms más la consulta sigue al juego y al hijo directo node.exe que ejecuta campaign.cjs. Se valida la hora de creación para distinguir PID reutilizados. La tabla muestra máximos observados por columna, que pueden ocurrir en momentos distintos. No sumarlos como pico simultáneo. No incluyen una medición de VRAM ni demuestran ausencia de fugas. Al terminar la observación del padre, un hijo que ya no se puede seguir se marca unobserved.

### Traspaso directo entre cielos · 22 de diciembre

Se repitió el recorrido nocturno con el ejecutable aislado, reglas de d5ea6e25a y el último cuadro del jardín superpuesto al cielo, sin cambiar el tiempo del descenso. En todas las filas son 41 intervalos de mundo dentro de 1,4 s. Las dos últimas columnas se refieren al intervalo más largo y miden llamadas desde la CPU.

| Recorrido | p95 (ms) | Máximo (ms) | Espera de imagen (ms) | Envío con fence (ms) |
| --- | ---: | ---: | ---: | ---: |
| Desierto con fundido negro y capturas | 37,48 | 67,92 | 33,31 | 34,45 |
| Desierto con fundido negro sin capturas | 35,05 | 41,42 | 33,04 | 8,22 |
| Desierto con mezcla de cielos y capturas | 37,47 | 72,00 | 35,46 | 36,34 |
| Desierto con mezcla de cielos sin capturas | 34,42 | 50,65 | 33,91 | 16,55 |
| Sabana nueva de día con mezcla y capturas | 34,92 | 35,60 | 32,77 | 1,01 |

En los cuatro máximos del Desierto quedaba un actor pendiente y en el cuadro siguiente ya no quedaba ninguno. En la Sabana no había actores pendientes durante el máximo del descenso. Más tarde hubo un intervalo de 81,90 ms con dos pendientes, 32,14 ms en adquisición y 47,80 ms en envío. Faltan marcas en el hilo que sube los modelos para relacionar los envíos con cada cuadro. Un recorrido por condición no permite separar el coste de captura, el efecto de la composición o la carga de modelos. Se conserva la sincronización de los recursos.

### Primer jabalí al continuar en el Desierto

Para rastrear la carga de actores, el ejecutable aislado compila su propia unidad world-renderer.cpp con WILD_VALIDATION_PROFILE_ONLY. Con WG_ACTOR_TRACE=1 y WG_FRAME_TRACE activo se emite una línea al recoger el resultado de cada tarea. Los tiempos se expresan en nanosegundos de SDL_GetTicksNS como end_ns. Un campo cero indica una etapa no alcanzada. Si se destruye la escena antes de recoger el resultado puede faltar la línea. La compilación normal no registra estos datos.

Se repitió la entrada nocturna a 1280×720. En las dos pasadas instrumentadas se capturó el tutorial después del descenso. Las tres usaron el mismo ejecutable con reglas de 24432cb87. Se muestran milisegundos. La creación inicial de los pipelines, lectura y espera de la señal de fin del envío ocurren en el hilo de carga. El máximo corresponde a los 41 intervalos iniciales de la vista del mundo.

| Pasada | Preparar pipelines | Leer y validar modelo | Enviar modelo | Esperar señal | Máximo de cuadro | Adquirir imagen | Enviar cuadro |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sin traza de actores | — | — | — | — | 42,80 | 33,01 | 9,59 |
| Español | 689,12 | 14,72 | 3,52 | 49,70 | 52,00 | 33,58 | 18,28 |
| Inglés | 732,48 | 13,56 | 29,43 | 77,39 | 80,43 | 41,57 | 38,70 |

En las dos trazas, el envío del jabalí terminó antes del intervalo más largo. La espera del hilo de carga empezó dentro de ese intervalo y terminó 0,48 y 0,57 ms antes de su fin. El hilo principal recogió el modelo en el cuadro siguiente. El guardián se solicitó después. Estas medidas de CPU no aíslan el tiempo de ejecución de GPU ni prueban por sí solas que el volumen de la subida provoque el retraso. El siguiente contraste consiste en repartir ese mismo trabajo sin bloquear la presentación ni publicar el actor a medio preparar.

## Primera incursión · prueba de dos envíos

Cuatro aperturas D3D12 en Desierto a 1280 × 720 con la compilación de validación. WG_ACTOR_TRACE=1, trazas de cuadros y WG_MUSIC_RAMPS=1. Se alternó WG_ACTOR_SPLIT en orden 0, 1, 1, 0. En la variante dividida se enviaron primero geometría y paletas y después texturas y mipmaps del primer modelo, sin espaciado deliberado. El hilo de carga comprueba la primera señal tras esperar la última. first_ready=1 en ambos casos divididos. No se publica una versión parcial.

| Idioma | Envíos | Preparación inicial | Inicio a publicación | P95 | Máximo | Intervalos > 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ES | 1 | 691,83 | 800,12 | 35,46 | 44,78 | 0 |
| ES | 2 | 773,75 | 943,07 | 40,39 | 50,95 | 1 |
| EN | 2 | 698,09 | 884,18 | 36,19 | 70,99 | 1 |
| EN | 1 | 696,14 | 854,97 | 36,80 | 76,45 | 1 |

Tiempos en ms. Cada fila usa 41 intervalos completos del mundo en los primeros 1,4 s. La preparación inicial termina en pipeline_end_ns e incluye el trabajo anterior a la lectura del jabalí. La publicación se mide en collected_ns desde begin_ns. El primer píxel visible y la terminación exacta de cada envío en GPU quedan fuera de esta medida.

Con dos envíos el modelo se publicó más tarde en las dos parejas. El pico subió en español y bajó en inglés. Una sola muestra por condición y la variación de preparación impiden atribuir una mejora. Se conserva un envío por defecto. Medir por separado la creación inicial de los pipelines antes de aumentar la complejidad de las transferencias.
