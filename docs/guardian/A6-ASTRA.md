# A6 · Generalización y relevo

## Referencia recibida

El 12 de diciembre de 2026 la rama local y origin/codex/guardian-3d-animation
coincidían en fc947ff2f1f4c70f3538215c61aa314e7231cd48. Sol terminó su turno
tras identificar Home18 en la recuperación de la ruina. Índice vacío, 13
modificaciones previas y artefactos locales excluidos del trabajo de Astra.
Sin limpieza de caché. GTX 1660 de 6 GiB, controlador 581.29. Emscripten 3.1.64.
Node 24.24.0 falla al analizar las importaciones JSON con assert. Usar
`.cache/tooling/node20.exe` (20.19.0). La cola de tests/helpers/native-production-authority.js
es determinista con WASM standalone, autoridad y Host reales. El perfil físico
requiere VITE_PRESENTATION_BACKEND=webgpu-worker, VITE_WEBGPU_REMOTE_DRAW=true
y VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE=true.

SHA-256 de los binarios recibidos

- standalone 9b4bb7e5a6ef4a3a0aefd82a946ab8764145098450d523b214f04997cc1dec77
- pthread c0ecc372fa68110544c1864978c88521a27eb8cf0711bf1550a49d3560a7fca0

Controles iniciales con Node 20

```powershell
& .cache/tooling/node20.exe --test --test-name-pattern '80 HP|Moving peer retains' tests/native-great-river-palisade-attack.test.js tests/native-desert-second-night-gate-ruin.test.js
```

Dos aprobados y 36 omitidos por patrón. La tanda ampliada se registra aparte.

| Familia | Evidencia propia inicial en fc947ff2f | Estado |
|---|---|---|
| G1 | Incursiones ordinarias en los seis biomas | Por medir |
| G2 | Día 6, semilla 712. Cuatro facóqueros. Sabana sin defensa adquiere el primer recurso. Con compra, y en Desierto con o sin ella, tick rechaza un actor sin ejecutor al nacer la oleada. | Reproducido |
| G3 | Refugiado y conflicto físico | Por medir |
| G4 | Gran Río 712, 80 HP, nuevo intento desde un punto de servicio libre | Control positivo |
| G5 | Desierto, segundo centro y recargas en huida | Control positivo parcial |
| G6 | Formatos de encuentro históricos y escritura nueva | Por medir |
| G7 | Desierto, ruina adquirida antes del primer envío con compañero en marcha | Control positivo parcial |
| G8 | Reservas independientes sin usarlas en el diseño. G2 con otra geometría y material de defensa fija. G6 con otro instante interior en un solapamiento guardable. | Sin ejecutar |

### Primer rechazo de G2

Partida de prueba derivada de raid-pressure-v3-saved-night6, reloj diurno
299,95, sin plan nocturno previo para que Game genere presión vigente.
La compra de Zarzas (20,5)–(23,5) emitió WallChainBuilt. Intentarla a 600
es ilegal según permission. Vista [-120,-120,120,120], ojo (1,19), objetivo
(0,0), 25 regiones centradas en el origen y demanda adicional atendida.
Sin fijar cámara, el ensayo preliminar con regiones desplazadas al este no
encontró entrada con defensa en ninguno de los dos ejecutores y no permite
atribuir ese resultado a A6.

Con cámara fijada, el control Game elige plant-3/5/7/11 en Sabana y
plant-3/5/9/11 en Desierto, igual antes y después de comprar. En los tres
negativos nativos el último corte observado es 140,40 s. En
prepareShelteredRaidWave el filtro previo impide declarar los cuerpos.
El siguiente tick produce Native task game cohort contains an unsupported mover
con cero preparaciones. En la frontera de WASM hay otra condición independiente
de bioma en la declaración de cuerpos, tanto al nacer como al recargar.

Contraste local con Godot 4.3, scene/3d/navigation_agent_3d.cpp,
_update_navigation (consulta de navegación y distancia al segmento, líneas
758–787 de la copia). Se conserva la consulta por origen, destino y capas
del mundo. La presencia de una pared por sí sola no prueba intersección.
Wild Engine conserva el barrido y la vigencia de la ruta completa, el reloj
y las reservas. No se traslada la consulta al bucle de dibujo.

### G2 · Oleada sobre cultivos con obstáculos fijos

Game conserva el plan, los objetivos elegibles y las cuotas. La autoridad
publica el conjunto antes de adquirir cada ruta. El puente comprueba evento,
cuerpos y propietarios. WASM comprueba terreno, cuerpo, reserva, barrido y
vigencia. El mismo predicado de oleada se usa al presentar, relevar y
examinar el guardado. Para probar otro terreno o defensa estática se cambia
la entrada de la prueba sin añadir el nombre a producción.

El primer candidato se detenía en Desierto con defensa tras cinco golpes.
El cuerpo 67 esperaba la aproximación a plant-9, el 65 tenía plant-13 y el
68 esperaba retirarse. prepareAnimalPeerDetour limitaba el rodeo a Sabana.
Ahora decide por conflicto estacionario, identidad del otro cuerpo y ruta
completa admitida. Se mantiene la espera ante un conflicto de horarios.

Con el segundo WASM pasaron los cuatro pares con Game y una repetición con
READY retenido 550 ms, pausa y alternancia de nightFastForward. En cada
par coinciden nacimiento, cuota, primer objetivo por animal, bajas por
especie y HP de las estructuras. Hay nueve golpes únicos y cuatro retiradas
con identidad de cuerpo conservada. Se cotejan reserva y cultivo elegible,
ticket de golpe, primer envío asociado a cada adquisición y cuadro final vacío.
En las dos repeticiones nativas con espera se compara también la transcripción
exacta de ataques, destinos y horas.

El control inicial que exigía el mismo conjunto final de IDs entre el
ejecutor de referencia y el nativo falló en ambos casos de Desierto. Con
defensa, Game alcanzó plant-21 y la ruta nativa plant-19. Sin defensa se
invirtieron. Las admisiones y tiempos de viaje difieren entre ejecutores.
G2 exige selección válida y progreso. No se acredita igualdad de trazas
entre motores. Los dos ejecutores se instancian en pruebas independientes.

Límites de este incremento. La compra aquí no encierra los cultivos.
Continúan pendientes el objetivo de pared en la oleada, hojas y sus
reservas, y grupos con programas de hechizo. El centro único se usa como
origen de ritmo y destino del grupo. No se acredita una población arbitraria.
G3 sigue requiriendo el control del segundo civil y G7 los cortes de pérdida.
e-R3, e-R4 y f-R4 siguen abiertos.

```powershell
& .cache/tooling/node20.exe --test tests/native-pressure-wave-admission.test.js
& .cache/tooling/node20.exe --test --test-name-pattern 'a remote stationary peer|a native retreat can bypass|a native wave waiter retains|an ordinary live crop wave keeps|qualified cold wave still requires|the native animal sweep' tests/native-animal-crop-cohort-control.test.mjs
```

Resultados en la copia de compilación con QA_BARRIER_WASM apuntando a
standalone. 5/5 nuevos y 6/6 regresiones seleccionadas (69 omitidas).
El tiempo de la primera tanda fue 48,09 s en paralelo con la compilación
y otras pruebas. No es una medición de cadencia.

Con los binarios instalados, 86/86 en 45,14 s. Vite 6.4.3 empaquetó el
perfil de arriba en una ruta nueva de C: con la caché existente. Los dos
WASM coinciden byte a byte por SHA-256 entre compilación, árbol y paquete.
Se mantuvieron los dos módulos JS de pthread, idénticos al regenerarlos.

- standalone d5f5c4ba4b5c2fe8918f29dd2d712ba41aea89614c84b26051610859bc6f951a
- pthread 6b40ad4cd0027407d84b734eb46e40d1490a9e9d0fa3a6242bd02ed6bfde8e58

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 tests/native-pressure-wave-admission.test.js tests/native-animal-crop-roster.test.mjs tests/webgpu-animal-roster.test.js tests/webgpu-animal-starting-real-rig.test.js tests/webgpu-world-surface-epochs.test.js
$env:VITE_PRESENTATION_BACKEND='webgpu-worker'
$env:VITE_WEBGPU_REMOTE_DRAW='true'
$env:VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE='true'
& .cache/tooling/node20.exe node_modules/vite/bin/vite.js build --outDir .cache/astra-worker-g2
```
