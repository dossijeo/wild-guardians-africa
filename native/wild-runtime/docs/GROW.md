# Aldea viva · Grow

Estado: **en ejecución**.

## Segundo incremento · parcela avanzada y orden concurrente

Desde `fecbed999`, `guardianBeams` ajusta el grosor de Grow según la distancia de cámara (factor 1,15–3) y añade cinco trazos breves en el contacto confirmado al llegar las cintas. Comparativas revisadas en `.cache/grow-comparison/field-0.png` y `field-1.png`: izquierda presentación anterior, derecha nueva, arriba 9 m y abajo 24 m, a +0,75 s. A distancia se distingue mejor el recorrido; la hierba y los cuerpos aún pueden ocultar la base del destello.

Repetir con `wild-world-render-test.exe --grow-field 0 <directorio-vacío>` y con 1. En ambos biomas el mijo alcanzó `crop:mijo:4` a 135,00 s. A 135,30 s se confirmó una planta adicional y el mismo gesto, sin observador disponible (ambos en alerta al lanzar). Los registros de actores y gesto coincidieron antes/después en `.cache/field-before-<i>.log` y `.cache/grow-field-after-<i>.log`. También pasó `--grow` con observador en ambos biomas. Ambos modos comprueban la retirada a +2,40 s. Release nativo y CTest `wild-world-render-test` y `wild-visual-view-test` correctos; este último cubre además incursión, carrera y publicación tardía simuladas.

Medición previa a este segundo cambio, GTX 1660, 640×360, órbita de 360 cuadros, cuatro actores sin lanzamiento: base original frente a primer incremento p50/p95 2,629/2,905 → 2,707/3,176 ms; memoria privada tras cargar warthog 1500,74 → 1518,72 MiB. Una pasada, sin atribuir las diferencias a Grow.

## Primer incremento verificado

La campaña emite `SpellActivated` en `live-engine.mjs`; `defenseView` conserva el radio y `LiveWorld` selecciona al trabajador en la pasada de proyección de actores. El shader usa una máscara de altura sobre la pose Idle y dos campos libres de `ActorPose`. Es un gesto corporal, sin control de pupilas. Las plantas visibles usan el componente libre de su instancia. `guardianBeams` genera dos cintas de 18 tramos; el círculo de área aparece desde el contacto. No se acumulan emisores y el enfriamiento visual de la mirada es de 3,5 segundos.

Release local `.cache/grow-build/bin/Release`, SDL3 D3D12, GTX 1660. Pasaron `wild-visual-view-test` y `wild-world-render-test` (seis biomas). Para repetir el lanzamiento usar `wild-world-render-test.exe --grow 0 <directorio-vacío>` y repetir con 1. Usa `LivePipe`, centro, siembra y contratación reales, pasos de 0,15 s, dos trabajadores y un cultivo. Las capturas a 640×360 usan cámaras fijas de prueba a 9 y 24 m. En los dos biomas se observó un trabajador en reposo y otro caminando; el gesto se retiró antes de la muestra de 2,4 s. Comparativas locales `.cache/grow-comparison/biome-0.png` y `biome-1.png`, antes a la izquierda y ahora a la derecha, en el mismo instante 0,75 s. La referencia usa los fuentes de presentación `b553ba1e9` con el mismo arnés, recursos y estructura de actor ampliada. El render es fuera de pantalla, no valida la interfaz.

Siguiente: mayor población, cámara interactiva y velocidad alta, medir Grow sin readback y memoria. Revisar la máscara de mirada por perfil y sustituirla por huesos si es posible. No dar por terminada la aldea viva. Usar siempre rutas de este worktree nativo explícitas si cambia el directorio del agente. Para recompilar, `WG_FFMPEG` debe apuntar a `../wild-guardians-africa/.cache/sdl3-phase3/tools/node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe` mediante ruta absoluta.

Encargo de Gabriel: `Wild_Guardians.md` en `Wild Guardians Referencias.zip` de la raíz. Base `codex/wild-native` en `b553ba1e9`. Las tres hojas se consultaron en orden y están en `.cache/grow-reference`. La presentación es SDL3/SDL_GPU (D3D12 en Windows). La simulación de campaña conserva la autoridad.

Primera prueba: Grow con trabajadores y cultivos reales. `defense.mjs` proyecta los efectos confirmados, `live-world.h` reúne el gesto, `Spell_Grow` y los actores; `WorldRenderer::Impl::defensePrepare` lee ambas manos para `guardianBeams`. Priorizar señal del objetivo, estelas finitas y follaje, una mirada breve con prioridad de tarea y recuperación suave, sin mover la cámara. Validar repetición, alta velocidad, huida, órdenes durante el gesto y segundo bioma. Comparar antes/después a cámara cercana y estratégica, memoria y fotogramas. Distinguir pruebas de geometría de partida real.

Compilación local: herramientas LLVM-MinGW, Ninja, SDL3 y CMake en `../wild-guardians-africa/.cache/sdl3-phase1`; caché de referencia `../wild-guardians-africa/.cache/sdl3-phase3/menu4`. Mantener los ensayos y perfiles en directorios privados. No reutilizar el continuador web. La tarea local `WildGuardiansGrow-…` usa `.cache/grow-auto.mjs` y se detiene al marcar este documento completado, ante bloqueo o tras 12 turnos. Si Gabriel solicita una pausa, deshabilitar la tarea. No intervenir en otros lotes ni ramas.
