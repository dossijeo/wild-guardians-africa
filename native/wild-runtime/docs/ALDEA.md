# Aldea viva · mecánicas de partida SDL3

Estado: **en ejecución**.

Gabriel amplió el encargo tras cerrar [Grow](GROW.md) en `33469ba56`. Aplicar el criterio del `Wild_Guardians.md` del ZIP de la raíz a todas las mecánicas visibles de campaña. Partir de las poses, contactos y efectos existentes. La autoridad conserva reglas, tiempos, resultados y guardados. Sin cámara automática, voces nuevas ni escenas. La decoración cede al trabajo, caída, recuperación y huida. Mantener límites por cuadro y caducidad en tiempo de campaña.

## Hitos

1. Magia agrícola y atención común: extender a Multiply, distinguir la bendición persistente de un lanzamiento nuevo. Conservar la lectura propia de cada hechizo.
2. Trabajo cotidiano: siembra, riego, cosecha, recogida, transporte, entrega y caída de cajas. Usar los contactos confirmados que ya proyectan `sow-audio-projection.mjs`, `water-audio-projection.mjs` y `harvest-audio-projection.mjs` antes de retirar el audio de la publicación visual. Nada depende de que se escuche sonido.
3. Poblado: centro, contratación y llegadas, construcción de muros, reparación y bendiciones. Usar posiciones y eventos confirmados en `live-engine.mjs`, sin repetir al restaurar o rechazar órdenes.
4. Defensa: transición día/noche, incursión, animales, escudo, ataque, impactos, daño y derrumbe, huida y recuperación. Respetar paletas de física y el contacto real; aprovechar `defense-test.cjs` y las capturas de incursión.
5. Revisar cobertura de comandos y tareas de campaña, continuidad entre situaciones y retorno al trabajo. Medir población alta y velocidad 5×, probar dos biomas, presentar comparativas y límites. No marcar terminado sin comprobar lo integrado.

## Evidencia · magia agrícola

Tras `33469ba56`, Multiply comparte con Grow la selección del observador, enfriamiento y respuesta del follaje. Conserva los seis rayos y utiliza violeta. Se admiten hasta cuatro pulsos simultáneos. `defenseView` distingue las bendiciones permanentes por su anillo dorado, sin activar repetidamente el follaje. Pendiente captura de bendición al probar el poblado.

Release SDL3/D3D12: pasaron `wild-world-render-test`, `wild-live-test`, `wild-visual-view-test` y `wild-defense-test`. `wild-world-render-test.exe --multiply 0 <directorio-vacío>` y con 1: campaña a 34,05 s, una mirada y otro trabajador en marcha. Revisadas `.cache/aldea-multiply-0/step-5-near.png` y `.cache/aldea-multiply-1/step-5-wide.png`. Siguiente: hito 2, trabajo cotidiano. Para ubicar contactos, `farmLookup` ya indexa objetivos por id. Conservar el contrato de `defense.effects` para áreas y usar un campo visual opcional separado para acontecimientos breves.

## Operación

Usar esta rama y compilación Release `.cache/grow-build`, con las herramientas existentes indicadas en `GROW.md`. Registrar por hito pruebas, resultados, recursos faltantes y próximo paso. Publicar solo cambios propios en `origin/codex/wild-native` después de comprobar rama e índice. Mantener el ZIP sin seguimiento. El continuador existente `.cache/grow-auto.mjs` lee este documento; conservar el límite y no reinstalarlo. Ante pausa, bloqueo real o cierre, detenerlo y deshabilitar únicamente la tarea `WildGuardiansGrow-…` de esta sesión. Al completar marcar el estado como completado.
