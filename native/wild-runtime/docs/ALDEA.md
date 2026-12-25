# Aldea viva · mecánicas de partida SDL3

Estado: **en ejecución**.

Gabriel amplió el encargo tras cerrar [Grow](GROW.md) en `33469ba56`. Aplicar el criterio del `Wild_Guardians.md` del ZIP de la raíz a todas las mecánicas visibles de campaña. Partir de las poses, contactos y efectos existentes. La autoridad conserva reglas, tiempos, resultados y guardados. Sin cámara automática, voces nuevas ni escenas. La decoración cede al trabajo, caída, recuperación y huida. Mantener límites por cuadro y caducidad en tiempo de campaña.

## Hitos

1. Magia agrícola y atención común: extender a Multiply, distinguir la bendición persistente de un lanzamiento nuevo. Conservar la lectura propia de cada hechizo.
2. Trabajo cotidiano: siembra, riego, cosecha, recogida, transporte, entrega y caída de cajas. Usar los contactos confirmados que ya proyectan `sow-audio-projection.mjs`, `water-audio-projection.mjs` y `harvest-audio-projection.mjs` antes de retirar el audio de la publicación visual. Nada depende de que se escuche sonido.
3. Poblado: centro, contratación y llegadas, construcción de muros, reparación y bendiciones. Usar posiciones y eventos confirmados en `live-engine.mjs`, sin repetir al restaurar o rechazar órdenes.
4. Defensa: transición día/noche, incursión, animales, escudo, ataque, impactos, daño y derrumbe, huida y recuperación. Respetar paletas de física y el contacto real; aprovechar `defense-test.cjs` y las capturas de incursión.
5. Revisar cobertura de comandos y tareas de campaña, continuidad entre situaciones y retorno al trabajo. Medir población alta y velocidad 5×, probar dos biomas, presentar comparativas y límites. No marcar terminado sin comprobar lo integrado.

## Evidencia · trabajo cotidiano

Sobre `65b4adba7`, `VillageContacts` comparte los marcadores de actividad y el índice de objetivos de `farmLookup`. Los contactos viajan en `village` con edad de campaña y caducan entre 0,32 y 0,8 s. Máximo 24, con reinicio al cargar. El polvo del transporte exige desplazamiento con la misma caja. `LiveWorld` añade los contactos tras las áreas y gestos; `defenseGeometry` los dibuja sobre el terreno.

Release SDL3/D3D12: `wild-world-render-test.exe --farm 0 <directorio-vacío>` y con 1. Desde la siembra hasta la entrega (178,20 s y 180,30 s), siete pares de capturas a 640×360 en cada bioma. Tierra, semillas, agua, hojas, recogida, pasos y entrega: entre 52 y 470 píxeles distintos al activar los contactos en las mismas poses. Comparativas locales `.cache/aldea-cycle-{0,1}.png` y registros `.log`. El encuadre de prueba cambia entre tareas. La caída de caja y la espera en puerta se comprobaron en proyección, pendientes de captura en incursión. Pasaron CTest `wild-world-render-test`, `wild-farm-cues-test`, `wild-village-contacts-test`, `wild-live-test`, `wild-visual-view-test` y `wild-defense-test`.

Siguiente: hito 3, poblado. Reutilizar `VillageContacts` para acontecimientos confirmados y comprobar construcción, reparación, contratación y bendición en partida.

## Evidencia · magia agrícola

Tras `33469ba56`, Multiply comparte con Grow la selección del observador, enfriamiento y respuesta del follaje. Conserva los seis rayos y utiliza violeta. Se admiten hasta cuatro pulsos simultáneos. `defenseView` distingue las bendiciones permanentes por su anillo dorado, sin activar repetidamente el follaje. Pendiente captura de bendición al probar el poblado.

Release SDL3/D3D12: pasaron `wild-world-render-test`, `wild-live-test`, `wild-visual-view-test` y `wild-defense-test`. `wild-world-render-test.exe --multiply 0 <directorio-vacío>` y con 1: campaña a 34,05 s, una mirada y otro trabajador en marcha. Revisadas `.cache/aldea-multiply-0/step-5-near.png` y `.cache/aldea-multiply-1/step-5-wide.png`.

## Operación

Usar esta rama y compilación Release `.cache/grow-build`, con las herramientas existentes indicadas en `GROW.md`. Registrar por hito pruebas, resultados, recursos faltantes y próximo paso. Publicar solo cambios propios en `origin/codex/wild-native` después de comprobar rama e índice. Mantener el ZIP sin seguimiento. El continuador existente `.cache/grow-auto.mjs` lee este documento; conservar el límite y no reinstalarlo. Ante pausa, bloqueo real o cierre, detenerlo y deshabilitar únicamente la tarea `WildGuardiansGrow-…` de esta sesión. Al completar marcar el estado como completado.
