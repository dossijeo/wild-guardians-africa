# Aldea viva · Grow

Estado: **completado**.

## Cierre de la prueba de Grow · SDL3

Sobre `9e2d193df`, `Meadow::gather` reduce gradualmente el tamaño de hierbas y flores en los 1,35 m contiguos al borde despejado de los cultivos. Usa los objetos de la celda y el mínimo de las influencias para que parcelas solapadas no multipliquen la reducción. Solo modifica las copias visibles de vegetación. Se distingue mejor la regadera y el terreno donde llegan las dos cintas.

Release: pasaron `wild-world-render-test` y `wild-visual-view-test`, y las ocho combinaciones de `--grow`, `--grow-field`, `--grow-crowd` y `--grow-input` con biomas 0 y 1. Evidencia local en `.cache/close-<modo>-<bioma>/` y registros `.log` del mismo nombre. Comparativas `.cache/grow-comparison/close-{0,1}.png`: izquierda antes y derecha final; las dos primeras filas comparan con `b553ba1e9` a 9 y 24 m; la tercera compara el riego con la captura del cuarto incremento. Secuencias finales `close-{0,1}.mp4`, 640×360, 25 fps. En Gran río, cuadros 1121, 1131 y 1141: disolución del guardián, continuidad del riego sin guardián y retirada de la regadera.

Medición final con el protocolo del tercer incremento (GTX 1660, 5×, ocho trabajadores cercanos, 360 cuadros por pasada a 640×360, misma pose). Sabana, 9 plantas: p50/p95 sin magia 3,613/3,949 ms y con magia 3,664/4,010 ms, memoria privada 1023,79 → 1005,08 MiB. Gran río, 10 plantas: 3,330/3,647 → 3,377/3,743 ms, 1075,60 → 1059,40 MiB. Son muestras del proceso de render con recursos calientes, no una estimación de ahorro ni de FPS de la ventana.

Límites: campaña real con render fuera de pantalla y eventos SDL inyectados. Queda sin comprobar la entrada física en ventana. La huida se verificó en proyección; no se forzó una incursión en las tomas. Las miradas usan cabeza y cuello, sin animación ocular independiente; para dirigir pupilas harían falta controles faciales de trabajador expuestos al runtime. El cierre corresponde a la prueba agrícola, no a otras magias.

## Quinto incremento · mirada ligada al esqueleto

Desde `5087e6ab5`, `readActorPackage` resuelve `mixamorigNeck`, `mixamorigHead`, `mixamorigHeadTop_End` y `headfront` por nombre. En la pasada de validación de vértices estima el centro del cuello en espacio de enlace, ponderando al cubo las influencias. Un umbral fijo del 50 % dejaba sin reacción a `youngFemale`. `actorVS` sigue el pivote animado usando la paleta Idle y los pesos de cada vértice; `ActorPose` reutiliza el espacio de la inversa que el shader no leía. Sin cuello o cabeza se omite el giro. La mirada sigue siendo corporal: no hay control independiente de pupilas en esta capa.

Release SDL3/D3D12: pasaron `wild-world-render-test` y `wild-visual-view-test`. Con `WG_ACTOR_CAPTURE` apuntando a un directorio vacío, el primer test guarda reposo y giro de 0,56 rad con elevación de 0,22 rad a 4 m. En los cuatro perfiles el retorno al mismo instante de Idle fue idéntico píxel a píxel. Cambiaron 3850, 6443, 8237 y 6090 píxeles respectivamente al girar. Comparativa revisada `.cache/grow-comparison/glance.png`: reposo, máscara antigua, pesos de esqueleto; filas `youngMale`, `youngFemale`, `olderMale`, `olderFemale`. Menor deformación de ojos y sombrero. Son poses aisladas; además, `--grow` en campaña registró observador en los biomas 0 y 1 (`.cache/glance-live-{0,1}`).

## Cuarto incremento · controles y repetición

Desde `ba9682bb1`, `wild-world-render-test.exe --grow-input 0 <directorio-vacío>` y repetir con 1. Secuencia cercana de 176 PNG por bioma, 640×360 a 25 muestras/s, tiempo de campaña 27–34 s. Vídeos locales `.cache/grow-comparison/input-0.mp4` e `input-1.mp4`, registros `.cache/input-d-{0,1}.log`. Se inyectaron pulsación y liberación de E y rueda en `WorldControls::event`, con `update` por cuadro, mientras se renderizaba la cámara de juego fuera de pantalla. El giro pasó de 0,35 a 0,83 rad y la distancia de 9 a 10,147 m sin recentrado. No se ensayó la entrega física de eventos por la ventana.

En ambos biomas `worker-6` pasó de siembra a riego durante Grow. Primer lanzamiento confirmado a 30 s; la campaña rechazó el solapamiento a 30,8 s sin reiniciar el gesto ni duplicar emisor o guardián. Tras expirar el área se confirmó otro lanzamiento a 60,10 s, fuera de la grabación. La prueba detectó en el cuadro 130 un redondeo prematuro al retirar el guardián; `LiveWorld::summon` ahora compara en doble precisión como el productor. Pasaron ambos recorridos, compilación Release y CTest `wild-world-render-test` y `wild-visual-view-test`.

## Tercer incremento · población y velocidad 5×

Desde `d9c44c840`, ejecutar `wild-world-render-test.exe --grow-crowd 0 <directorio-vacío>` y repetir con 1. La campaña contrata 12 personas de cuatro perfiles y siembra 13 plantas. El ensayo espera a que ocho trabajadores estén a menos de 11 m; en una primera toma descartada diez aún coincidían en el punto de llegada. Al lanzar, la proyección pasa a velocidad 5 y recibe 30 avances de 5/60 s con interpolación de 1/60 s. En ambos biomas se observó una sola mirada a la vez, y a +2,5 s ya no quedaban gesto ni mirada. Se revisaron las vistas estratégicas `.cache/crowd-c-{0,1}/peak-wide.png` y la cercana del 0. Registros `.cache/crowd-c-{0,1}.log`. Pasaron CTest `wild-world-render-test` y `wild-visual-view-test`.

GTX 1660, D3D12, Release 640×360. `profileFrames` reutiliza las dos vallas de la órbita. A +0,75 s se conservan las poses y la cámara de 24 m y se compara primero sin guardián, mirada ni efectos y después con ellos, 30 cuadros de calentamiento + 360 medidos por pasada, sin leer píxeles. Las cifras incluyen actualización y envío con espera de valla. No miden entrada, Node, carga inicial ni FPS interactivos.

| Bioma | Cercanos / plantas | p50 ms sin → con | p95 ms sin → con | MiB privados al final sin → con |
|---|---|---|---|---|
| 0 | 8 / 9 | 3,625 → 3,676 | 3,928 → 4,007 | 992,99 → 979,01 |
| 1 | 8 / 10 | 3,349 → 3,396 | 3,674 → 3,752 | 977,26 → 963,04 |

Ningún cuadro medido superó 16,67 ms. Una pareja de pasadas por bioma con recursos ya residentes; la bajada de memoria del proceso no demuestra ahorro por la magia.

## Segundo incremento · parcela avanzada y orden concurrente

Desde `fecbed999`, `guardianBeams` ajusta el grosor de Grow según la distancia de cámara (factor 1,15–3) y añade cinco trazos breves en el contacto confirmado al llegar las cintas. Comparativas revisadas en `.cache/grow-comparison/field-0.png` y `field-1.png`: izquierda presentación anterior, derecha nueva, arriba 9 m y abajo 24 m, a +0,75 s. A distancia se distingue mejor el recorrido; la hierba y los cuerpos aún pueden ocultar la base del destello.

Repetir con `wild-world-render-test.exe --grow-field 0 <directorio-vacío>` y con 1. En ambos biomas el mijo alcanzó `crop:mijo:4` a 135,00 s. A 135,30 s se confirmó una planta adicional y el mismo gesto, sin observador disponible (ambos en alerta al lanzar). Los registros de actores y gesto coincidieron antes/después en `.cache/field-before-<i>.log` y `.cache/grow-field-after-<i>.log`. También pasó `--grow` con observador en ambos biomas. Ambos modos comprueban la retirada a +2,40 s. Release nativo y CTest `wild-world-render-test` y `wild-visual-view-test` correctos; este último cubre además incursión, carrera y publicación tardía simuladas.

Medición previa a este segundo cambio, GTX 1660, 640×360, órbita de 360 cuadros, cuatro actores sin lanzamiento: base original frente a primer incremento p50/p95 2,629/2,905 → 2,707/3,176 ms; memoria privada tras cargar warthog 1500,74 → 1518,72 MiB. Una pasada, sin atribuir las diferencias a Grow.

## Primer incremento verificado

La campaña emite `SpellActivated` en `live-engine.mjs`; `defenseView` conserva el radio y `LiveWorld` selecciona al trabajador en la pasada de proyección de actores. El shader usa una máscara de altura sobre la pose Idle y dos campos libres de `ActorPose`. Es un gesto corporal, sin control de pupilas. Las plantas visibles usan el componente libre de su instancia. `guardianBeams` genera dos cintas de 18 tramos; el círculo de área aparece desde el contacto. No se acumulan emisores y el enfriamiento visual de la mirada es de 3,5 segundos.

Release local `.cache/grow-build/bin/Release`, SDL3 D3D12, GTX 1660. Pasaron `wild-visual-view-test` y `wild-world-render-test` (seis biomas). Para repetir el lanzamiento usar `wild-world-render-test.exe --grow 0 <directorio-vacío>` y repetir con 1. Usa `LivePipe`, centro, siembra y contratación reales, pasos de 0,15 s, dos trabajadores y un cultivo. Las capturas a 640×360 usan cámaras fijas de prueba a 9 y 24 m. En los dos biomas se observó un trabajador en reposo y otro caminando; el gesto se retiró antes de la muestra de 2,4 s. Comparativas locales `.cache/grow-comparison/biome-0.png` y `biome-1.png`, antes a la izquierda y ahora a la derecha, en el mismo instante 0,75 s. La referencia usa los fuentes de presentación `b553ba1e9` con el mismo arnés, recursos y estructura de actor ampliada. El render es fuera de pantalla, no valida la interfaz.

Para recompilar, `WG_FFMPEG` debe apuntar a `../wild-guardians-africa/.cache/sdl3-phase3/tools/node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe` mediante ruta absoluta.

Encargo de Gabriel: `Wild_Guardians.md` en `Wild Guardians Referencias.zip` de la raíz. Base `codex/wild-native` en `b553ba1e9`. Las tres hojas se consultaron en orden y están en `.cache/grow-reference`. La presentación es SDL3/SDL_GPU (D3D12 en Windows). La simulación de campaña conserva la autoridad.

Primera prueba: Grow con trabajadores y cultivos reales. `defense.mjs` proyecta los efectos confirmados, `live-world.h` reúne el gesto, `Spell_Grow` y los actores; `WorldRenderer::Impl::defensePrepare` lee ambas manos para `guardianBeams`. Priorizar señal del objetivo, estelas finitas y follaje, una mirada breve con prioridad de tarea y recuperación suave, sin mover la cámara. Validar repetición, alta velocidad, huida, órdenes durante el gesto y segundo bioma. Comparar antes/después a cámara cercana y estratégica, memoria y fotogramas. Distinguir pruebas de geometría de partida real.

Compilación local: herramientas LLVM-MinGW, Ninja, SDL3 y CMake en `../wild-guardians-africa/.cache/sdl3-phase1`; caché de referencia `../wild-guardians-africa/.cache/sdl3-phase3/menu4`. Mantener los ensayos y perfiles en directorios privados. No reutilizar el continuador web. La tarea local `WildGuardiansGrow-…` usa `.cache/grow-auto.mjs` y se detiene al marcar este documento completado, ante bloqueo o tras 12 turnos. Si Gabriel solicita una pausa, deshabilitar la tarea. No intervenir en otros lotes ni ramas.
