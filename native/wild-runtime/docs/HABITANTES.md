# Habitantes · comportamiento natural en SDL3

Estado: **completado**.

Gabriel pide centrar la continuación de [Aldea viva](ALDEA.md) en los habitantes. Base `0c799dddc`. Priorizar gestos corporales que se entiendan en silencio durante una partida. Conservar el control, las reglas, los guardados y la prioridad de tareas, huida y recuperación. No añadir voces, escenas o partículas para simular comportamiento.

1. Miradas espontáneas entre vecinos ociosos, con pausa, respuesta diferida y retirada suave. Acotar candidatos y evitar que grupos enteros reaccionen juntos. La magia y las alertas tienen prioridad.
2. Dar ritmo individual al reposo y las transiciones. Revisar las poses de los cuatro perfiles y evitar sincronía sin desplazar pies ni soltar herramientas. Usar huesos y clips disponibles.
3. Verificar estos gestos en campaña, con secuencias cercanas y estratégicas de dos biomas, órdenes simultáneas, alta velocidad y población grande. Registrar capturas, coste y límites artísticos. Cerrar al verificar.

## Cierre · encuentros en campaña (turno 11)

Desde `4a2afce10`, se exige que a ambos vecinos les queden al menos 2,1 s de reposo confirmado antes de iniciar la mirada. En Gran río el primer encuentro de prueba se cortaba a los 0,75 s por una transición programada. La orden de trabajo sigue pudiendo interrumpir la respuesta. No se modifican posiciones, orientaciones ni duración del descanso.

Reproducir en `.cache/grow-build/bin/Release` con `wild-world-render-test.exe --neighbours 0 <directorio-vacío>` y `--neighbours 1 <otro-directorio-vacío> 2.35`. El argumento opcional es el ángulo de siembra de la primera parcela en radianes; los vecinos y el momento los elige la campaña. Se contratan 12 trabajadores y se espera hasta 292,5 s. Una disposición sin pareja compatible puede no producir encuentros. Dos cámaras de prueba fijas a 4,7 y 24 m. Vídeos locales `.cache/rest-pair0.mp4` y `.cache/rest-pair1.mp4` a 25 fps, 66 muestras por cámara; registros `.cache/rest-pair{0,1}.log`. Comparar `near-off.png` con `near-1025.png` y `wide-off.png` con `wide-1025.png` dentro de cada carpeta.

Sabana: encuentro a 98,25 s entre worker-8 y worker-10 a 2,72 m. Gran río: a 148,95 s entre worker-6 y worker-10 a 2,45 m. En ambos, giro inicial a +0,40 s y respuesta visible a +1 s. Siembra aceptada a +1,20 s: en Sabana el gesto decayó hasta +2 s y en Gran río cedió antes de +1,40 s. `wild-visual-view-test` verifica omisión a 5× y vuelta a 1× sin repetir la respuesta. También pasaron `wild-world-render-test`, `wild-live-test`, `wild-defense-test` y `wild-village-contacts-test`.

GTX 1660, SDL3/D3D12, 640×360. A +1 s se midió la misma pose estratégica sin/con gestos (30 cuadros de calentamiento y 360 medidos sin lectura de píxeles). Sabana p50 2,798 → 2,802 ms, p95 3,573 → 3,198 ms, memoria privada 1033,44 → 1030,94 MiB. Gran río p50 2,747 → 2,747 ms, p95 3,460 → 3,001 ms, 947,10 → 940,95 MiB. Una pasada por caso, sin atribuir ahorros a la animación. El coste excluye la simulación y la ventana. La mirada se aprecia sobre todo en primer plano y se apoya en cabeza y cuello, sin pupilas independientes ni un clip de saludo. Doce contratados no implica doce simultáneamente en pantalla.

## Segundo incremento · ritmo individual

Sobre `5945a77c8`, `restPose` da a cada trabajador una fase y una frecuencia estables. Usa el tiempo confirmado de descanso para entrar en 0,52 s y salir en 0,42 s. El giro de cuello alcanza 0,095 rad y la inclinación 0,047 rad. `LiveWorld` interpola los ángulos y `WorldRenderer` reduce su peso al dirigir la mirada. El clip Idle de 3,8 s conserva su tiempo original. Solo participan `idle` y `waiting` en modo `rest`, sin tarea, caja, puerta, caída o recuperación. Se omite el gesto a 5×.

Release: pasaron `wild-world-render-test`, `wild-visual-view-test`, `wild-village-contacts-test`, `wild-live-test` y `wild-defense-test`. En `.cache/habitantes-poses.png`, izquierda Idle y derecha una muestra controlada a 0,09/−0,04 rad, cámara a 4 m. Los cuatro perfiles cambiaron entre 3031 y 6983 píxeles, con el cuarto inferior idéntico. `--grow-crowd` en Sabana y Gran río confirmó entre uno y tres descansos simultáneos en muestras previas a Grow y el observador de magia a 5×. Registros `.cache/habitantes-rest-{0,1}.log`. No se registró `EXCHANGE` en esas dos pasadas.

## Primer incremento

`VillageContacts` elige una sola pareja de vecinos en reposo, separados entre 0,85 y 3,6 m y orientados uno hacia otro. Considera hasta 12 candidatos cada 0,75 s, con una pausa de más de ocho segundos entre encuentros. `LiveWorld` usa los huesos de cabeza y cuello para una mirada y una respuesta 0,45 s después. Las tareas interrumpen a ambos. Se omite el intercambio a 5×.

Release: pasaron las cinco pruebas de `village-contacts.test.mjs` y CTest `wild-visual-view-test`, `wild-world-render-test`, `wild-live-test` y `wild-defense-test`. La pareja y su respuesta se probaron mediante estados controlados; falta observar su frecuencia y aspecto en campaña real. Siguiente: comprobar los estados de descanso reales, ajustar la selección si hace falta y trabajar el ritmo individual.

Usar `.cache/grow-build` y el procedimiento de `GROW.md`. Publicar solo cambios propios y validados en `origin/codex/wild-native`. El continuador existente `.cache/grow-auto.mjs` conserva su límite de 12 turnos. Al terminar, ante pausa, bloqueo o límite, detenerlo y deshabilitar solo `WildGuardiansGrow-…` de esta sesión. No reinstalarlo ni intervenir en la migración web.
