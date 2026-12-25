# Expresividad de los habitantes · SDL3

Estado: **completado**.

## Memoria emocional temporal

`actors/emotions.mjs` conserva por persona activa la alegría al recoger o entregar (4,5 s), cansancio acumulado durante el trabajo y transporte, preocupación por heridas cercanas (7 s) y alivio al terminar una incursión (8 s). El descanso reduce el cansancio. La afinidad amplía el alcance de la preocupación. La memoria usa el reloj de la campaña y se descarta al cargar. `WorldActor::expressMood` modula la expresión según el temperamento; la postura corporal solo cambia en reposo, fuera de incursiones.

Release SDL3/D3D12: pasaron `wild-world-render-test`, `wild-visual-view-test`, `wild-village-contacts-test`, `wild-live-test` y `wild-defense-test`. Comparativa local `.cache/emociones.png`: cuatro perfiles, poses controladas con `WG_ACTOR_CAPTURE` a 2,25 m. El proceso de campaña registró alegría y cansancio en `sabana712-cargo-evacuation` y preocupación en `sabana-d51-worker-contact`. Al terminar la incursión nocturna no quedaban actores visibles. Alivio comprobado en proyección y render controlado; pendiente observarlo en una incursión diurna. Los dos fixtures diurnos de Desierto ensayados no completaron la reproducción de la autoridad (recuperación y corredor de aproximación).

## Afinidad entre habitantes

`actors/familiarity.mjs` conserva hasta 256 vínculos recíprocos por `personId`. Cada segundo de campaña se consideran vecinos del mismo centro entre 0,8 y 3,6 m, con un máximo de ocho personas por celda y un compañero por persona en cada muestra. La afinidad crece más deprisa si alguien está trabajando. Una respuesta mantenida un segundo refuerza el vínculo una vez. Las pausas, incursiones y saltos de reloj no acumulan proximidad. `VillageContacts` favorece el reencuentro y `LiveWorld` modula el retraso, la sonrisa y la inclinación de cabeza. El campo opcional `villageBonds` se separa del estado antes de abrirlo en la autoridad. Se guarda la familiaridad, no el saludo en curso.

Release SDL3: `--neighbours 0 <directorio vacío>` registró un encuentro de afinidad 0 en Sabana y `--friends 1 <directorio vacío> 2.35` uno de afinidad 0,14 en Gran río. Ambas partidas aceptaron la siembra y recuperaron sus tres vínculos tras guardar y reabrir una copia temporal. Registros `.cache/bonds-final0.log`, `.cache/bonds-friends1.log`; vídeo `.cache/reencuentro.mp4`. Pasaron `wild-world-render-test`, `wild-visual-view-test`, `wild-village-contacts-test`, `wild-live-test` y `wild-defense-test`. La recontratación y los gestos con afinidad alta se comprobaron con casos controlados.

## Temperamento individual

`actors/temperament.mjs` deriva tres rasgos estables de `personId`, codificados en 24 bits para ambas proyecciones. La sociabilidad influye en la iniciativa, las pausas, la sonrisa y el retraso de respuesta (0,30–0,60 s). La curiosidad modula la atención a la magia y la sorpresa; la energía ajusta el reposo, el movimiento de hombros y el gesto de esfuerzo. La selección compara hasta 66 parejas en reposo. Las tareas y tiempos de campaña conservan la autoridad.

Release SDL3: pasaron `wild-world-render-test`, `wild-visual-view-test`, `wild-village-contacts-test`, `wild-live-test` y `wild-defense-test`. Los tests cubren recontratación, orden de la plantilla y respuestas reservadas y abiertas. `--neighbours 0` y `--neighbours 1` con ángulo 2,35: dos campañas de 12 contratados. Iniciaron el gesto vecinos de sociabilidad 0,84 y 0,51 frente a 0,21 del interlocutor. Ambas aceptaron la siembra. Vídeo local `.cache/temperamentos.mp4`, registros `.cache/temperament{0,1}.log`.

## Actuación facial y mirada anticipada

Los cuatro perfiles comparten la apertura de boca `mouthOpen` de sus modelos, con desplazamientos de posición y normal en los paquetes WGA. Recompilar los actores junto al ejecutable. `actorVS` combina esta forma con las comisuras, las cejas y la identidad. Como los ojos están pintados, una deformación local desplaza la zona del iris bajo los párpados, atenuada durante el parpadeo. No hay globos oculares articulados. `LiveWorld::lookAt` empieza a dirigir la vista antes que la cabeza. Las sonrisas acompañan a la respuesta entre vecinos, la sorpresa a la magia agrícola, el esfuerzo a la cosecha, reparación y carga y la alerta a la carrera durante una incursión.

Release SDL3/D3D12: `WG_ACTOR_CAPTURE` produce seis muestras por perfil a 2,25 m. Comparativa local `.cache/expresiones.png`. Pasaron `wild-world-render-test`, `wild-visual-view-test`, `wild-village-contacts-test`, `wild-live-test` y `wild-defense-test`. `--neighbours 1 <directorio vacío> 2.35` en Gran río produjo la secuencia `.cache/mirada-social.mp4` con respuesta de la pareja y siembra aceptada a 150,15 s. Las columnas de la comparativa son poses de prueba, no eventos simultáneos de campaña.

## Identidad facial compartida

Desde `0997073a2`, la fila de cada trabajador incluye `personId` al final. `LiveWorld` deriva de esa identidad persistente cuatro coeficientes en un `uint32_t`. Con productores antiguos usa el identificador del contrato. `actorVS` modifica mandíbula, mejillas, franja ocular y longitud del rostro tras el parpadeo y antes del movimiento de los huesos. La misma transformación afecta párpados y boca y corrige las normales. Las alturas de referencia se calculan una vez por paquete. No se duplican geometrías, texturas ni paletas. El bloque de pose crece 16 bytes por envío. Para instancing, los cuatro bytes de rasgos pueden pasar al registro de instancia; `drawActors` sigue enviando cada submalla por separado.

Release: `wild-world-render-test` comprobó 16 variantes en los cuatro perfiles, reapertura idéntica y cuarto inferior sin cambios. Comparativa `.cache/identidades.png` (original y cuatro variantes de prueba). `wild-visual-view-test` comprobó la identidad tras cambiar el contrato. Pasaron también `wild-live-test` y `wild-defense-test`. En `--grow-crowd 0` hubo 12 identidades y 8 trabajadores cercanos. GTX 1660, 640×360, 360 cuadros por pasada, pose fija a 24 m, sin lectura de píxeles: p50 sin/con variación 3,606/3,637 ms; p95 3,987/3,973 ms. Pico de memoria comprometida 1349,80 MiB en ambas pasadas del mismo proceso. Es una muestra de render, no una medición aislada de memoria ni de FPS interactivos.

## Cierre · acompañamiento corporal (turno 12)

Sobre `a85d74306`, `LiveWorld::lookAt` inicia el giro del torso 0,14 s después de la cabeza en el gesto base, con un máximo de 0,16 rad. `actorVS` reparte el giro entre columna, hombros y brazos según los pesos del esqueleto, compensando el cuello para conservar la dirección de la mirada. Solo se activa en reposo. El parpadeo conserva su propio ritmo.

Release SDL3/D3D12: pasaron `wild-visual-view-test` y `wild-world-render-test`. La prueba de proyección verifica el retraso y el corte al cargar una caja. En `.cache/torso-poses.png` se compara la misma mirada con y sin hombros a 4 m (izquierda sin, derecha con). Cambiaron 3273, 4610, 6753 y 5771 píxeles; el cuarto inferior permaneció idéntico en los cuatro perfiles y las capturas de transporte fueron idénticas con y sin los ángulos. Se verificó también el cierre y la reapertura de párpados.

Campaña con 12 contratados: `--neighbours 0 <directorio-vacío>` y `--neighbours 1 <directorio-vacío> 2.35`. Encuentros a 2,72 y 2,45 m; siembra aceptada a 99,45 y 150,15 s. Secuencias locales `.cache/torso-pair0.mp4` y `.cache/torso-pair1.mp4` (66 muestras a 25 fps, arriba a 4,7 m, abajo a 24 m) y registros `.log`. Son capturas fuera de pantalla. La mejora se aprecia sobre todo de cerca. El giro usa un pivote estimado bajo el cuello. No hay control independiente de pupilas ni sonrisa específica en los recursos examinados. Continuador detenido y tarea deshabilitada al alcanzar el límite.

## Parpadeo verificado

`convert-actors.cjs` conserva los cuatro pasos originales `blinkL/R` de los párpados de los cuatro perfiles. Los desplazamientos de posición y normal viajan junto a las paletas del WGA; `actorVS` los interpola antes del movimiento de cabeza. `LiveWorld::blinkAt` da a cada trabajador una fase y un periodo estables de 3,2–5,3 s con cierre más rápido que apertura. Se omite a 5× y durante caída y recuperación. Recompilar los WGA junto con el ejecutable.

Release SDL3/D3D12: pasaron `wild-world-render-test` y `wild-visual-view-test`. Comparativa `.cache/blink-poses.png`: reposo, medio cierre y cierre a 4 m. Cambiaron 350, 496, 496 y 453 píxeles y la reapertura recuperó exactamente el fotograma original. `--neighbours 0` conservó la respuesta entre vecinos y aceptó la siembra a 99,45 s (`.cache/blink-pair0.log`). Los modelos exponen también `mouthOpen`.

Encargo de Gabriel desde `3f17c6d12`: expresividad facial y lenguaje corporal de los cuatro perfiles durante la partida, conservando pies, agarres, prioridades y control.

Consultar `HABITANTES.md`, `ALDEA.md` y `GROW.md` para el arnés Release y referencias. Registrar pruebas, imágenes y límites. Publicar solo cambios propios validados en `origin/codex/wild-native`. Continuador existente `.cache/grow-auto.mjs`: al terminar, ante pausa o bloqueo o al llegar al turno 12, detenerlo y deshabilitar únicamente la tarea `WildGuardiansGrow-…` de esta sesión.
