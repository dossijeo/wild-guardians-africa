# Expresividad de los habitantes · SDL3

Estado: **en ejecución**.

## Parpadeo verificado

`convert-actors.cjs` conserva los cuatro pasos originales `blinkL/R` de los párpados de los cuatro perfiles. Los desplazamientos de posición y normal viajan junto a las paletas del WGA; `actorVS` los interpola antes del movimiento de cabeza. `LiveWorld::blinkAt` da a cada trabajador una fase y un periodo estables de 3,2–5,3 s con cierre más rápido que apertura. Se omite a 5× y durante caída y recuperación. Recompilar los WGA junto con el ejecutable.

Release SDL3/D3D12: pasaron `wild-world-render-test` y `wild-visual-view-test`. Comparativa `.cache/blink-poses.png`: reposo, medio cierre y cierre a 4 m. Cambiaron 350, 496, 496 y 453 píxeles y la reapertura recuperó exactamente el fotograma original. `--neighbours 0` conservó la respuesta entre vecinos y aceptó la siembra a 99,45 s (`.cache/blink-pair0.log`). Los modelos exponen también `mouthOpen`, pero no controles independientes de pupilas en esas formas. Pendiente: acompañamiento corporal y revisión en movimiento en ambos biomas durante el último turno.

Gabriel pide continuar desde `3f17c6d12` con expresividad facial y lenguaje corporal. Reutilizar los morphs de párpados originales de los cuatro perfiles, dar variación individual a los gestos y revisar el resultado en campaña. Siguiente hito: acompañar las miradas de reposo con movimientos naturales de hombros y torso, conservando pies, agarres, prioridades y control. Validar de cerca, a distancia y en más de un bioma. No cambiar simulación, guardados ni cámara.

Consultar `HABITANTES.md`, `ALDEA.md` y `GROW.md` para el arnés Release y referencias. Registrar pruebas, imágenes y límites. Publicar solo cambios propios validados en `origin/codex/wild-native`. Continuador existente `.cache/grow-auto.mjs`: al terminar, ante pausa o bloqueo o al llegar al turno 12, detenerlo y deshabilitar únicamente la tarea `WildGuardiansGrow-…` de esta sesión.
