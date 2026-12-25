# Habitantes · comportamiento natural en SDL3

Estado: **en ejecución**.

Gabriel pide centrar la continuación de [Aldea viva](ALDEA.md) en los habitantes. Base `0c799dddc`. Priorizar gestos corporales que se entiendan en silencio durante una partida. Conservar el control, las reglas, los guardados y la prioridad de tareas, huida y recuperación. No añadir voces, escenas o partículas para simular comportamiento.

1. Miradas espontáneas entre vecinos ociosos, con pausa, respuesta diferida y retirada suave. Acotar candidatos y evitar que grupos enteros reaccionen juntos. La magia y las alertas tienen prioridad.
2. Dar ritmo individual al reposo y las transiciones. Revisar las poses de los cuatro perfiles y evitar sincronía sin desplazar pies ni soltar herramientas. Usar huesos y clips disponibles.
3. Verificar estos gestos en campaña, con secuencias cercanas y estratégicas de dos biomas, órdenes simultáneas, alta velocidad y población grande. Registrar capturas, coste y límites artísticos. Cerrar al verificar.

## Primer incremento

`VillageContacts` elige una sola pareja de vecinos en reposo, separados entre 0,85 y 3,6 m y orientados uno hacia otro. Considera hasta 12 candidatos cada 0,75 s, con una pausa de más de ocho segundos entre encuentros. `LiveWorld` usa los huesos de cabeza y cuello para una mirada y una respuesta 0,45 s después. Las tareas interrumpen a ambos. Se omite el intercambio a 5×.

Release: pasaron las cinco pruebas de `village-contacts.test.mjs` y CTest `wild-visual-view-test`, `wild-world-render-test`, `wild-live-test` y `wild-defense-test`. La pareja y su respuesta se probaron mediante estados controlados; falta observar su frecuencia y aspecto en campaña real. Siguiente: comprobar los estados de descanso reales, ajustar la selección si hace falta y trabajar el ritmo individual.

Usar `.cache/grow-build` y el procedimiento de `GROW.md`. Publicar solo cambios propios y validados en `origin/codex/wild-native`. El continuador existente `.cache/grow-auto.mjs` conserva su límite de 12 turnos. Al terminar, ante pausa, bloqueo o límite, detenerlo y deshabilitar solo `WildGuardiansGrow-…` de esta sesión. No reinstalarlo ni intervenir en la migración web.
