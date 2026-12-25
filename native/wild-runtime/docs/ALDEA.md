# Aldea viva · mecánicas de partida SDL3

Estado: **completado**.

Gabriel amplió el encargo tras cerrar [Grow](GROW.md) en `33469ba56`. Aplicar el criterio del `Wild_Guardians.md` del ZIP de la raíz a todas las mecánicas visibles de campaña. Partir de las poses, contactos y efectos existentes. La autoridad conserva reglas, tiempos, resultados y guardados. Sin cámara automática, voces nuevas ni escenas. La decoración cede al trabajo, caída, recuperación y huida. Mantener límites por cuadro y caducidad en tiempo de campaña.

## Hitos

1. Magia agrícola y atención común: extender a Multiply, distinguir la bendición persistente de un lanzamiento nuevo. Conservar la lectura propia de cada hechizo.
2. Trabajo cotidiano: siembra, riego, cosecha, recogida, transporte, entrega y caída de cajas. Usar los contactos confirmados que ya proyectan `sow-audio-projection.mjs`, `water-audio-projection.mjs` y `harvest-audio-projection.mjs` antes de retirar el audio de la publicación visual. Nada depende de que se escuche sonido.
3. Poblado: centro, contratación y llegadas, construcción de muros, reparación y bendiciones. Usar posiciones y eventos confirmados en `live-engine.mjs`, sin repetir al restaurar o rechazar órdenes.
4. Defensa: transición día/noche, incursión, animales, escudo, ataque, impactos, daño y derrumbe, huida y recuperación. Respetar paletas de física y el contacto real; aprovechar `defense-test.cjs` y las capturas de incursión.
5. Revisar cobertura de comandos y tareas de campaña, continuidad entre situaciones y retorno al trabajo. Medir población alta y velocidad 5×, probar dos biomas, presentar comparativas y límites. No marcar terminado sin comprobar lo integrado.

## Cierre · materiales, continuidad y rendimiento

Tras `bee153828` se compararon las cinco especies con WebGL. `convert-actors.cjs` multiplicaba la textura por `COLOR_0` de la previsualización. Ahora restaura `mapping.json:colorAccessor` como `prepareHydration` y conserva `_fur_light` en el alfa no usado de los vértices opacos. `actorPS` recupera la iluminación de `beast-lighting.js` sin el brillo añadido que destacaba las facetas. Recompilar también los paquetes WGA. Comparativas locales `.cache/material-day.png` y `.cache/material-night.png`: SDL3 anterior, WebGL y SDL3 final. WebGL usa `AfricanToon` con materiales originales, fondo liso y la misma paleta de marcha a 0,27 s, cámara a 5,4 m. El entorno y la reflexión aproximada de SDL3 impiden una comparación exacta por píxel.

`--raid-life <sabana712-cargo-evacuation.json> <directorio vacío> cycle`: día 79, caída de caja a 323,80 s, fin de incursión a 529,45 s; día 80, contratación al amanecer y vuelta al riego a 14,10 s sin contactos de combate residuales. Se comprobó también `defend` con los materiales finales. Evidencia `.cache/aldea-final-cycle.log` y `.cache/aldea-final-defend/`. Pasaron los seis CTest citados en trabajo cotidiano.

Release D3D12, GTX 1660, 640×360. `--grow-crowd` con velocidad de campaña 5×, 12 contratados, 8 cercanos. En el instante +0,75 s se mide la misma pose con y sin presentación mágica, 360 cuadros tras 30 de calentamiento, dos vallas, sin lectura de píxeles. Resultados `.cache/aldea-final-crowd-{0,1}.log`:

| Bioma | Plantas | p50 ms sin → con | p95 ms sin → con | MiB privados sin → con |
|---|---:|---|---|---|
| Sabana | 9 | 3,604 → 3,667 | 7,133 → 4,125 | 1025,98 → 1013,20 |
| Gran río | 10 | 3,326 → 3,382 | 3,636 → 3,697 | 940,56 → 925,67 |

Una pasada por caso, sin cuadros por encima de 16,67 ms. Hay variación en la cola de Sabana. No inferir ahorro de memoria ni FPS interactivos. La cobertura incluye las familias de órdenes de campaña de `submit`; centro recomendado y manual y contratación inicial y adicional comparten eventos. Las capturas usan el centro recomendado y contratación inicial. Los controles, guardado y tutorial conservan sus señales propias. La prueba de entrada es inyectada y el render es fuera de pantalla. Pendientes artísticos: clip `Dig` dedicado y control ocular independiente; no se verificó manualmente cada combinación de bioma y tarea.

## Evidencia · defensa e iluminación

Sobre `d77faf558`, `VillageContacts` sigue desplazamientos de huida y animales, salida de recuperación e impactos confirmados. El bloqueo usa el lado del escudo orientado al atacante. La rotura de estructuras exige `StructureRuined`; la ráfaga de ataque reutiliza la edad del impacto mágico. Las entradas se iluminan escalonadamente al anochecer. Los granjeros reciben luz de relleno en sombras y menos oscurecimiento del contorno. Para las bestias se combinan luz oblicua, brillo suave según rugosidad y contraluz frío.

Release D3D12: `wild-world-render-test.exe --raid-life <JSON descomprimido> <directorio vacío> <modo>` con copias temporales de fixtures de Sabana. `sabana714-d5-center-moving-approach` en `shield`: bloqueo a 372,60 s, centro con 185/185. En `defend`: escudo, impacto mágico a 347,10 s, daño tras expirar la protección y derrumbe a 393,35 s. `sabana712-cargo-evacuation` en `evacuate`: caída de caja a 323,80 s con 21 actores. `sabana-d51-worker-contact` en `observe`: impacto a 445,56 s con 24 actores. Sin miradas durante las incursiones. Capturas y registros `.cache/raid-life-<modo>`. Recuperación y exclusión de fallos probadas en proyección.

Comparativas `.cache/granjeros-luz.png` (evacuación nocturna y dos tareas diurnas) y `.cache/bestias-luz-final.png` (cinco especies a 5,4 m, día y noche, misma pose; `WG_ACTOR_CAPTURE` en la prueba de render). Pasaron los seis CTest del hito agrícola, y se repitió el render de seis biomas tras afinar el brillo de las bestias.

## Evidencia · poblado

Sobre `a803fb404`, `VillageContacts` proyecta la colocación del centro, una bienvenida por entrada al contratar, la salida del estado de llegada, hasta ocho puntos por cadena de muros, la reparación aplicada y la bendición. `LiveWorld` permite que un vecino ocioso mire brevemente hacia una llegada, reparación o bendición dentro de su campo frontal. La prueba de proyección verifica que no se mira a sí mismo y que la tarea `Dig` interrumpe la mirada.

Release SDL3/D3D12: `wild-world-render-test.exe --town 0 <directorio-vacío>` y repetir con 1. Seis pares por bioma a 640×360, entre 88 y 826 píxeles distintos al activar cada contacto. Comparativas `.cache/aldea-town-{0,1}.png` y registros `.cache/aldea-town-town-{0,1}.log`. Se rechazó la cadena duplicada sin repetir el efecto. Para probar las órdenes de reparación y bendición se reabrió una copia temporal en memoria con el centro al 50 % de vida y el despertar al 100 %. La carga no reprodujo contactos; el aviso de reparación apareció al terminar, no al solicitarla. El ejecutable avisa que falta el clip específico `Dig` y usa `Harvest` como sustituto.

Pasaron también `--farm` y `--grow` en ambos biomas y los seis CTest del hito agrícola.

## Evidencia · trabajo cotidiano

Sobre `65b4adba7`, `VillageContacts` comparte los marcadores de actividad y el índice de objetivos de `farmLookup`. Los contactos viajan en `village` con edad de campaña y caducan entre 0,32 y 0,8 s. Máximo 24, con reinicio al cargar. El polvo del transporte exige desplazamiento con la misma caja. `LiveWorld` añade los contactos tras las áreas y gestos; `defenseGeometry` los dibuja sobre el terreno.

Release SDL3/D3D12: `wild-world-render-test.exe --farm 0 <directorio-vacío>` y con 1. Desde la siembra hasta la entrega (178,20 s y 180,30 s), siete pares de capturas a 640×360 en cada bioma. Tierra, semillas, agua, hojas, recogida, pasos y entrega: entre 52 y 470 píxeles distintos al activar los contactos en las mismas poses. Comparativas locales `.cache/aldea-cycle-{0,1}.png` y registros `.log`. El encuadre de prueba cambia entre tareas. La caída de caja y la espera en puerta se comprobaron en proyección, pendientes de captura en incursión. Pasaron CTest `wild-world-render-test`, `wild-farm-cues-test`, `wild-village-contacts-test`, `wild-live-test`, `wild-visual-view-test` y `wild-defense-test`.

## Evidencia · magia agrícola

Tras `33469ba56`, Multiply comparte con Grow la selección del observador, enfriamiento y respuesta del follaje. Conserva los seis rayos y utiliza violeta. Se admiten hasta cuatro pulsos simultáneos. `defenseView` distingue las bendiciones permanentes por su anillo dorado, sin activar repetidamente el follaje.

Release SDL3/D3D12: pasaron `wild-world-render-test`, `wild-live-test`, `wild-visual-view-test` y `wild-defense-test`. `wild-world-render-test.exe --multiply 0 <directorio-vacío>` y con 1: campaña a 34,05 s, una mirada y otro trabajador en marcha. Revisadas `.cache/aldea-multiply-0/step-5-near.png` y `.cache/aldea-multiply-1/step-5-wide.png`.

## Operación

Usar esta rama y compilación Release `.cache/grow-build`, con las herramientas existentes indicadas en `GROW.md`. Registrar por hito pruebas, resultados, recursos faltantes y próximo paso. Publicar solo cambios propios en `origin/codex/wild-native` después de comprobar rama e índice. Mantener el ZIP sin seguimiento. El continuador existente `.cache/grow-auto.mjs` lee este documento; conservar el límite y no reinstalarlo. Ante pausa, bloqueo real o cierre, detenerlo y deshabilitar únicamente la tarea `WildGuardiansGrow-…` de esta sesión. Al completar marcar el estado como completado.
