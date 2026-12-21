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
