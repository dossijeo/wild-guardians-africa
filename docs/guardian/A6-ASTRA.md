# A6 · Generalización y relevo

> **Registro histórico.** El criterio operativo vigente es
> [A6 · Alcance y cierre vigentes](A6-CIERRE-VIGENTE.md); los pendientes y las
> restricciones de esta entrega no prevalecen sobre él.

## Estado a la entrega

[Resumen de la rama y evidencia por familia](A6-RELEVO-ASTRA.md).
Fases 0 y 1 documentadas en la referencia y el primer rechazo de G2.
Fase 2 en admisión, barreras y participantes (G1–G5). Fase 3 en
persistencia y relevo (G5–G7). Fase 4 verificada con G8, regresiones,
ambos WASM y pruebas físicas seleccionadas. La tabla inicial es histórica.
Los pendientes de cada incremento se actualizan en los apartados posteriores.
Siguen abiertos e-R3, e-R4 y f-R4.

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

### G3 y G4 · Participantes y sucesores

Apliqué la separación entre censo y participantes de
[DetourCrowd 1.6](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourCrowd/Source/DetourCrowd.cpp#L664-L675).
Allí el conjunto activo alimenta la búsqueda por posición y radio. Aquí
un trabajador sin cuerpo también puede ser dueño de una reserva. Game
exige que cada refugiado esté inactivo en su centro, sin ruta ni regreso.
El testigo se elige por identidad estable. Wild Engine comprueba el censo,
los cuerpos y las intenciones por separado. La aproximación usa el perfil
de navegación del animal y su radio. Dejó de cambiar al perfil de Sabana
con radio de facóquero. La hoja y los barridos siguen siendo vinculantes.

Gran Río 712, apertura de campaña, dos contratos youngMale, plátano en
(86,5 m, 10 m), portón 5 pagado en (86,5 m, 13 m), trabajadores 18 y 20
refugiados a 363,2 s. El guardado comprimido está en
`tests/fixtures/gran-rio712-two-sheltered.json.gz`. Antes de modificar
admisión, con WASM de a52c1e78d y la primera unificación de recuperación,
las seis pruebas de transiciones con dos contratos fallaban al nacer la
incursión con `Native task game cohort contains an unsupported mover`.
Después pasan 6/6. La misma batería se aplica al guardado anterior de un
contrato. Las pruebas incluyen 80, 60 y 40 HP, recarga, retirada de
colisión y los sucesores muro → muro, muro → portón y portón → muro.

Se retiraron la variable global del último cambio muro → portón y las dos
ramas de recuperación del golpe terminado según región. El puente deriva
la transición del ataque adquirido por el actor y su siguiente solicitud.
Game proyecta el daño y usa la selección de objetivo vigente. La autoridad,
Surface y Draw cotejan al dueño, el cuerpo, el destino, el golpe, la posición
y el reloj del comprobante `strikeSuccessor`. Este dato de la sesión permanece
fuera del formato de disco. La salida hacia el centro con Home activo aún
necesita validar la reserva y la huella retirada. Sigue habiendo una vía
especializada en Desierto para esa comprobación.

La selección de Gran Río con standalone privado pasó 20/20 y la selección
instalada con los dos destinos pasó 25/25 (22 omitidos). Se usó Host
determinista. El empaquetado Worker de Vite en `.cache/astra-worker-g3`
incluye exactamente los dos binarios instalados.

- standalone 420789f264bc74eeebe9858897eb426ee4c3e29b2f83ae9731ec73282ff1946e
- pthread c48e734da9e07690ac4de5d5f4e4e012cb63ca2cc29a79bd88b1c1279f732ece

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 --test-name-pattern 'second center approach|the delayed Desert Home|lost Draw submits the exact center|A delayed center Strike|shelter witness|Barrier transitions|Great River|Palisade' tests/native-desert-second-night-gate-ruin.test.js tests/native-great-river-palisade-attack.test.js
& .cache/tooling/node20.exe --test --test-concurrency=2 --test-name-pattern 'the pending center approach|the finished wall strike' tests/native-desert-second-night-gate-ruin.test.js tests/native-great-river-palisade-attack.test.js
```

La tanda ampliada de referencia pasó 97/97 en orden serial, en 1343,36 s.
Solo los dos primeros archivos arrancaron con la referencia intacta.
Se conserva como regresión entre revisiones.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=1 tests/native-desert-second-night-gate-ruin.test.js tests/native-desert-gated-flight-checkpoint.test.js tests/native-great-river-palisade-attack.test.js tests/native-raid-encounter.test.js
```

Sigue abierto G3 con otro participante en movimiento. Con la misma compra,
pasos de 32 y avance rápido nocturno, el trabajador 20 aún está de camino
al nacer el animal. La admisión de los dos refugiados no resuelve ese caso.
Quedan por verificar los cortes físicos y los grupos con más de un agresor
que comparten la misma barrera. Los tres controles de cambio de dueño
durante la recuperación rechazaron la solicitud adulterada (3/3).

### G3 · Participantes y conflicto en el relevo de un portón

En la misma compra con dos empleados, la entrada
`gran-rio712-returning-peer.json.gz` conserva al 20 volviendo y al otro
refugiado. Antes, la ruta con Home en movimiento se limitaba a la receta del
león del estuario. El primer extremo elegido en el río tampoco pasaba el
barrido. La nueva admisión consulta radio del catálogo, estado de los demás
trabajadores, motor, cruce y objetivo vigente. WASM comprueba el cuerpo,
el arrendamiento del paso y el terreno con el perfil del animal. Ante
un extremo inseguro (-6) se prueba la siguiente muestra por el mismo
procedimiento que con todo el poblado refugiado. Continúa siendo un
programa Home y un atacante con una hoja asentada en este protocolo.

El arranque readquiere Home antes del primer avance. En el recorrido de
16 pasos se observó un conflicto real de preparación. El paquete de
llegada con secuencia 9 seguía pendiente al retirarse el golpe (10).
Antes Draw cerraba el canal por un límite de quiescencia inseguro.
Ahora la autoridad vuelve a consultar la vigencia tras esperar la
oportunidad de envío. Se abortó ese paquete y se adquirió la llegada
posterior. Una petición pendiente (11) puede conservar el cuerpo del
golpe retirado únicamente con ese predecesor y ese Home, sin otro reloj
adquirido. Se llegó a 120 → 100 → 80, dos identificadores de golpe, una
retirada, ambos trabajadores en casa y un RaidEnded. El orden de READY
puede cambiar entre ejecuciones y no se usa como regla de juego.

- Dos agrupaciones (1 y 16) repetidas seis veces y una de 32, positivas.
  Selección privada 6/6 con el estuario y el sucesor de Desierto. Instalados
  10/10 con ciclo civil de Sabana. Host con GPU determinista, sin medición física.
- La tanda ampliada de la entrega anterior terminó 102/102 en 1001,92 s.
  Incluye versiones anteriores a la extracción de nativeBarrierRetarget.
- Vite Worker pasó con ambos binarios idénticos a los de prueba.
  SHA-256 standalone `b72ce049538c14f07b6c3f3aa0795280d2100d2ef0b148472a8659b41eb03a96`,
  pthread `7974c274cd7bd6dabeb736372055142654888e5e0b0d309438a8fda455e1d0ce`.

```powershell
& .cache/tooling/node20.exe --test --test-name-pattern 'returning worker and a sheltered peer|paid civilian returns after the actual RaidEnded|a moving Farm and a new crop' tests/native-great-river-palisade-attack.test.js tests/native-farm-raid-flight-savanna.test.js
```

El conflicto anterior demuestra la competencia por la mutación, no prueba
por sí solo el cruce de dos trabajadores que reclaman el mismo paso.

### G6 · Formato del encuentro y primera imagen de la retirada

Antes, el código de formato también elegía una de cuatro entradas nativas
para restaurar el golpe. Ahora solo el adaptador de lectura entiende los
ordinales de v6 a v11. El escritor emite v12 con `confirmedCenterHits`,
origen del contacto, plazos de caída e incorporación, golpe con su plazo
y último impacto cuando procede, programa Home y retirada si existen.
La reserva y la cuota siguen en Game. La salida aún pendiente se distingue
por la ausencia del hecho de partida (`departure: 0`). No se importan tickets.
El contador viaja también hasta Draw y sustituye los booleanos del segundo
y tercer golpe. La entrada única `nav_restore_farm_birth_strike` recibe
el contador y la longitud del programa acompañado. WASM certifica otra
vez el corredor y los límites temporales. Sigue vigente la regla de este
contacto de Desierto con un impacto al trabajador y tres al centro.
Este cambio no amplía las ventanas de contacto que admite la simulación.

Se conservaron los bytes históricos de la aproximación v6 y se capturaron
los estados v7–v11 con el escritor y WASM de cdeda2afb antes de usar
el nuevo lector. Los seis pasan carga fría, primer dibujo y nueva escritura.
Se rechazan contador alterado, campos extra, ticket de otra sesión, formato
desconocido y los negativos previos de origen, horario, trayecto y daño.
La primera prueba de v11 usaba el grupo exclusivo de animales y omitía
el reloj del trabajador. Se corrigió el montaje del Host del test para usar
la presentación conjunta de Home y retirada ya existente.

- Antes 7/7. Selección de encuentro y golpes terminados con ambos WASM
  23/23, antes de sustituir los dos booleanos del transporte. Con el
  transporte final, encuentro y control de rutas 28/28.
- Vite Worker y binarios instalados idénticos, SHA-256 standalone
  `4271ff28398ef59c5c30680e0a219b3a4edbdaeb51c6e53807cbcf0c9e26597a`,
  pthread `91516b46c54dfcea2fc256ce2f7fb3678f6938fb695383679f3e499a0cebc682`,
  módulo pthread `06c8c7198fb5dc1db17826573dea46baf291c01f8b0759910c4b128492ce14b6`.
- [Comparación física](performance/astra-encounter-v12.json) de Continuar,
  mismo estado v11 y normalizado a v12. Se añade WorldVersion al importar
  en la ranura de prueba. WebGPU Worker NVIDIA, standalone. Cuadros 105
  y 114 con ambos cuerpos a edad cero en 21,06 s, retirada 21,08 s,
  RaidEnded 22,01 s e Idle sin ambos programas. Dos 404 de favicon en cada
  apertura. Sin errores GPU. Espera al par 43,45 y 47,13 s con las suites
  CPU concurrentes, intervalo mediano 33,34 ms y máximos de 3,80 y 3,83 s
  incluyendo carga. No es tiempo GPU ni comparación de cadencia aislada.
  El observador detiene la producción al final, no acredita drenaje.

```powershell
& .cache/tooling/node20.exe --test tests/native-farm-birth-approach-checkpoint.test.js tests/native-route-control.test.js
& .cache/tooling/node20.exe --test tests/native-animal-finished-strikes.test.mjs
# PLAYWRIGHT_CORE puede señalar otra instalación de playwright-core.
$env:QA_HISTORICAL='1'
$env:QA_OUTPUT='.cache/astra-cut-old.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
$env:QA_HISTORICAL=''
$env:QA_OUTPUT='.cache/astra-cut-current.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
```

### G1 · De cultivo a centro con el mismo propietario

Sobre 767668c39, el piloto con dos plátanos comprados y una contratación
ya terminaba en Sabana y Desierto, aunque ambos daban falso en la admisión
que usaban los otros cuatro biomas. La prueba reveló rutas duplicadas.
Ahora `nativeShelteredCropRaid` comprueba la huella contra el catálogo,
la identidad en la incursión, la cuota de cultivos, la ausencia de
trabajadores activos y un único centro. Si hay defensas durante la
introducción se exige que estén intactas y las hojas móviles cerradas.
La autoridad verifica los motores al reloj de nacimiento. Game sigue
eligiendo y reservando el destino. WASM comprueba el cuerpo y el recorrido.
El puente y Draw comprueban la misma pertenencia al reanudar. Se retiraron
`nativeShelteredSavannaCropRaid` y `nativeDesertIntroductoryRaid`.

Cada partida de `native-sheltered-night-crops` presentó los cinco
programas 26/27 de cultivo, 26/27 de centro y 26 de retirada con un solo
cuerpo, todos a edad inicial cero. READY retenido conservó la pose.
Solo desapareció plant-3, plant-5 siguió viva, el centro pasó de 600
a 580 y hubo dos golpes distintos y un RaidEnded. Tiempos de simulación
en segundos, con el Host determinista y WASM instalado de 767668c39.

| Bioma | Semilla | Cultivo | Centro | Tickets (paso 2) |
|---|---:|---:|---:|---:|
| Sabana | 712 | 397,752 | 407,952 | 57–65 |
| Desierto | 712 | 407,852 | 418,652 | 57–65 |
| Gran Río | 712 | 397,752 | 407,952 | 57–65 |
| Volcanes | 712 | 400,352 | 410,552 | 57–65 |
| Manglares | 123 | 560,370 | 567,670 | 50–58 (pares) |
| Gran Cañón | 712 | 376,052 | 390,452 | 41–49 |

La interrupción por magia y los escudos aún tienen el límite nativo
de `guardianInterruptBoundary` y `shieldCropBiome` en dos biomas.
Los relevos de portones con motor en movimiento conservan su prueba
temporal específica. Ninguno acredita por sí solo una reserva de cultivo.

### G3 · Conflicto físico entre trabajadores

Se ejecutó el control positivo heredado sobre el motor instalado, junto
con el caso sin competidor. En los dos órdenes del cruce opuesto, la
llegada del primero queda a más de 0,56 m del eje. Ambos cuerpos pasan
por el mismo portón abierto y alcanzan Idle. Solo, el trabajador vuelve
a la llegada central. Una reserva futura impide ocupar el paso aunque el
otro cuerpo no esté allí todavía, tanto en standalone como en pthread.
La entrada ocupada mantiene al recién contratado esperando y lo admite
una única vez al quedar libre. 6/6 seleccionados, 41 omitidos por filtro.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=1 --test-name-pattern 'opposed Farms|a Farm alone|future reservation|occupied entry' tests/native-intent-production-authority.test.js tests/native-farm-birth-admission.test.js
& .cache/tooling/node20.exe --test --test-concurrency=2 tests/native-sheltered-night-crops.test.js tests/native-center-ruin.test.js tests/native-great-river-palisade-attack.test.js tests/native-raid-shield-reroute.test.js tests/native-guardian-route-handoff.test.js
```

La segunda selección pasó 134/134 en 611,47 s. Los tiempos de Sabana
y Desierto coinciden con el piloto previo. La regresión ampliada que
arrancó sobre cdeda2afb terminó 253/253 en 2062,45 s. Cargó también
archivos posteriores durante la ejecución, así que no se atribuye
íntegramente a una revisión.

### G5 · El punto de servicio y los dos relojes

Se retiraron `firstRepeat/getUpRepeat` y los dos pares de tickets
ordinales. Wild Engine conserva una fuente estacionaria y la identidad
del golpe adquirido. En cada entrega coteja cuerpo, dueño, reloj, fase
del trabajador y frontera. En el acercamiento hay que poder terminar
antes del final de la caída. En el punto de servicio el ataque puede
dejar tiempo para otra petición o seguir adquirido en la salida de
GetUp. El margen de 21 ms protege el subpaso de hasta 20 ms y se
conserva el tope de 5 s del contrato de solape. El lector y Draw
comprueban la misma ventana con los datos propios. El regreso civil
proyecta el recorrido ordinario según distancia, velocidad y paso, con
rechazo si no avanza. Antes se cortaba al llegar a 500 iteraciones,
independientemente del tiempo transcurrido.

Reproducción desde el primer ataque histórico de centro. Se fija el
estado del generador en 58 para elegir dos clips del catálogo, sin
alterar duración, cuota ni eventos. Paso 10 ms. Antes se perdía el
sucesor a 14,30 s, aunque el golpe siguiente ya cabía antes de terminar
Fall a 14,341667 s. Tras corregirlo apareció el segundo corte del
regreso a 19,82 s. Con ambos cambios, impactos a 12,73, 14,30 y 18,87,
retirada a 18,88, fin a 19,82 e Idle a 28,05. Recarga a 14,32 y
continuo dan exactamente los mismos eventos pendientes, posición, fase
de marcha y RNG 3918426367. Una lesión, centro a 540, animal ausente.

El control Game independiente consume el mismo estado lógico sin la
autoridad de rutas guardada. Tras el primer impacto vuelve a pedir una
ruta, recibe AnimalRouteUnavailable a 12,74 y espera hasta 20,74.
Los dos impactos restantes llegan a 22,62 y 27,18 y la retirada a
27,19. A 28,13 termina la incursión en Idle. Coinciden los efectos,
el destino y el RNG. Difieren los puntos de servicio, los IDs
posteriores y los instantes porque el nativo conserva el punto ya
certificado. La ejecución de referencia no produjo recursos nativos.
El ensayo de referencia se ejecutó por separado del lote siguiente.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 tests/native-farm-birth-approach-checkpoint.test.js tests/native-farm-raid-flight-source.test.js tests/native-raid-encounter.test.js
& .cache/tooling/node20.exe --test --test-name-pattern 'Game reference with' tests/native-farm-birth-approach-checkpoint.test.js
```

Vite Worker con ambos binarios recompilados y hashes SHA-256 cotejados
entre instalación y paquete. Standalone
`02417f6300d017c22634db31dec06d556ceaf4fc7256aaab24a7fc5f396dfe15`,
pthread `8c0e30f766b77da6d132309f950f40c8428fb4bc561de76344e62b3c43273bee`.

Regresión instalada 104/104 en 526,99 s. Control Game 1/1 adicional.

### G7 · Pérdida de Draw y coste observado

Se retuvo el mensaje real `presented` del Host de prueba para la
secuencia de retirada, con los dos relojes ya sometidos y la promesa
del cliente todavía pendiente. Tras acoplar el sustituto, se entregó
ese acuse a su destinatario antiguo. La promesa se resolvió pero el
nuevo Draw aún no pudo soltar la retención. Hubo que someter en él
Home y Retreat al mismo tiempo guardado con cuerpo y asignación
propios. Los otros cortes del mismo control retiran la preparación
antes de READY, tras la adquisición de Home sin publicación, al
preparar Retreat y durante la marcha. Continúa hasta una sola retirada
(o ninguna adicional si ya salió), un RaidEnded y el regreso a Idle.
El corte **tras GO y antes del primer envío** también se ejecutó en
la ruina adquirida del portón con un compañero aún en movimiento
(`Moving peer retains the acquired gate ruin`, tanda de 253).
Los cortes son de transporte y cola deterministas con WASM real.
La medición física siguiente es de presentación, sin pérdida inducida.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=1 --test-name-pattern 'Desert reload during Retreat|acknowledgement|an obsolete' tests/native-farm-birth-approach-checkpoint.test.js tests/native-intent-control-publication.test.js tests/native-intent-control-cohort.test.js
# Se requieren rutas de salida nuevas. Una apertura cada vez.
$env:QA_HISTORICAL='1'
$env:QA_TIMESTAMPS='1'
$env:QA_OUTPUT='.cache/astra-active-11.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
if($LASTEXITCODE){exit $LASTEXITCODE}
$env:QA_HISTORICAL=''
$env:QA_TIMESTAMPS='1'
$env:QA_OUTPUT='.cache/astra-active-12.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
if($LASTEXITCODE){exit $LASTEXITCODE}
```

3/3 seleccionados, 36 omitidos. Incluye acuse de otra sesión y reloj
inicial falsificado. [Costes medidos](performance/astra-encounter-timing.json)
con código de juego b46aba091, Edge headless, GTX 1660, Vite templado,
perfil Worker con Draw remoto, WASM standalone. Sin suites simultáneas.
El instrumento opcional del arnés marca comienzo y fin de cada pase
con timestamp-query, sin esperar readback en Draw. Cuatro ranuras.
Tramo de juego (21,060001, 26,000001] s. CPU es tiempo transcurrido
del Host en draw, GPU suma las duraciones de pases. El intervalo es
entre envíos e incluye esperas. Cifras en ms, mediana / p95 / máximo.

| Lectura | CPU Draw | GPU pases | Intervalo | Espera al par |
|---|---|---|---|---|
| v11 | 5,37 / 10,85 / 11,97 | 6,30 / 11,32 / 13,57 | 33,34 / 142,29 / 3232,70 | 31,52 s |
| v12 | 4,59 / 8,31 / 9,22 | 10,26 / 14,27 / 17,82 | 33,36 / 275,18 / 3199,77 | 29,83 s |

67 y 43 envíos en la ventana, 66 y 41 muestras GPU. Se perdieron
una y dos lecturas respectivamente por falta de ranura. Ambos abrieron
en el cuadro 95, edades cero, y terminaron sin errores GPU con los
mismos tiempos de eventos. Las colas alcanzaron cuatro publicaciones.
Una ejecución por formato, con costosas esperas y lecturas GPU
instrumentadas. No permite atribuir la variabilidad al formato ni
acreditar 60 FPS. Investigar los intervalos largos por separado.

### G4 · Daño anterior y saldo de golpes

La comprobación del paso de una hoja dañada al centro ya no reconoce
la segunda noche del Desierto por especie, día ni región. Game obtiene
la cuota al nacer la incursión, enlaza cada daño físico con el golpe
lógico y comprueba la última pérdida de HP de esa misma puerta en su
incursión de origen. El golpe letal consume una unidad. El centro solo
puede consumir el saldo restante, con su reserva real y sin duplicados.
La autoridad, el puente, el registro de animales y el lector de la ruta
usan esa procedencia. Se mantiene la distinción entre hoja dañada de
antes y daño producido en la incursión actual porque la evidencia de
la primera pertenece a otro actor y otra incursión. Hace falta historial
suficiente para validarla, un solo atacante y el estado de Home o refugio.

En el recorrido original la hiena derriba la hoja y deja el centro
en 575 y luego 550 HP. La prueba de dependencia cambia solo la etiqueta
de bioma en la copia del testigo y comprueba que la decisión se mantiene.
No acredita una segunda simulación en ese terreno. Alterar radio, HP
anterior o cuota de origen invalida el testigo.

La regresión con dos solicitudes de ataque y una aún en espera detectó
un rechazo en standalone y pthread. Tras aislar al actor autorizado,
la ruta del centro exigía el tope de cultivos de la introducción también
fuera de ella. El plan de presión posterior no escribe ese campo.
El selector sigue comprobando la elegibilidad del cultivo. La segunda
selección pasó 64/64 con la corrección. La primera pasó 96/96 en
880,68 s y había arrancado antes de ese ajuste.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 tests/native-desert-second-night-gate-ruin.test.js tests/native-great-river-palisade-attack.test.js tests/native-desert-gated-flight-checkpoint.test.js tests/native-sheltered-night-crops.test.js tests/native-intent-control-cohort.test.js tests/native-intent-control-publication.test.js
& .cache/tooling/node20.exe --test --test-concurrency=1 tests/native-animal-finished-strikes.test.mjs tests/native-route-control.test.js tests/webgpu-native-startup.test.js tests/early-native-startup.test.js tests/native-pressure-wave-admission.test.js
$env:VITE_PRESENTATION_BACKEND='webgpu-worker'
$env:VITE_WEBGPU_REMOTE_DRAW='true'
$env:VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE='true'
& .cache/tooling/node20.exe node_modules/vite/bin/vite.js build --outDir .cache/astra-worker-quota-final
Get-ChildItem .cache/astra-worker-quota-final -Recurse -Filter '*.wasm' | Get-FileHash
Get-FileHash .cache/astra-worker-quota-final/wild-engine/spatial-threaded.mjs
```

Vite terminó y las huellas SHA-256 del paquete coincidieron con los
dos WASM de G5 y su cargador pthread (06c8c7198fb5dc1db17826573dea46baf291c01f8b0759910c4b128492ce14b6).

### G2 y G7 · Dos controles físicos adicionales

Con el perfil Worker de G7 y una regresión de CPU concurrente. Se usó
el WASM de G5, antes de la corrección del tope de cultivos para un actor
aislado. Controles de presentación y consecuencias, fuera de la serie
de tiempos. Usar un proceso PowerShell nuevo y rutas de salida libres.

```powershell
& {
$env:QA_WAVE='1'
$env:QA_OUTPUT='.cache/astra-wave-release.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
if($LASTEXITCODE){exit $LASTEXITCODE}
$env:QA_WAVE='0'
$env:QA_LOSE_DRAW='1'
$env:QA_OUTPUT='.cache/astra-lost-release.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
}
```

- [Oleada](performance/astra-pressure-wave.json). El guardado
  `tests/fixtures/desert-pressure-purchased.json.gz` viene de la entrada
  de G2 en Desierto al día 6 tras la compra de Zarzas a (20,5) → (23,5).
  Checkpoint a 140,40 s antes del nacimiento. Desde Continuar hubo cuatro
  cuerpos a la vez, 22 programas presentados inicialmente a edad cero,
  nueve identificadores de golpe sobre nueve cultivos, cuatro retiradas
  y un RaidEnded a 218,558 s. Sin animales en la secuencia 215.
- [Pérdida](performance/astra-encounter-device-loss.json) y
  [repetición](performance/astra-encounter-replacement.json). En la
  recarga v12 se destruyó el dispositivo por la entrada de QA tras
  presentar ambos programas a 21,06 s con la pausa de carga. El cuadro
  1 del sustituto mantuvo a 900011/cuerpo 1 y 1000000/cuerpo 2 a la
  misma hora y edad cero. Tickets 1 → 2 y 3 → 4, finales a 24,489620
  y 22,005503 s. Una retirada a 21,08, un fin a 22,01 y solo el civil en
  Idle en ambas repeticiones. Se observó el aviso esperado de dispositivo
  destruido. En los dos controles hubo 404 de favicon y cero errores GPU.

### G8 · Dos reservas de la fase 0

Congelé producción en 6e36de8802c1dee74bca46c99b23ade8ea2154f8.
Las dos reservas declaradas en 6d1ec5db5 pasaron al primer intento
sin cambiar código de juego. Pruebas sobre el Host determinista.

1. Día 6 de Desierto, misma granja y vista de G2. Se compró Empalizada
   entre (21,−7) y (24,−7) en el lado opuesto al tramo de Zarzas.
   Mismos efectos que el control Game y dos ejecuciones nativas idénticas
   en IDs, objetivos e instantes. Se comprueban cuatro cuerpos, reservas,
   una consecuencia por ataque, retirada de cada animal y cierre.
2. En la serie de G6 se intercaló un guardado 18 pasos de 20 ms después
   del arranque de Retreat, a 21,42 s, con Home aún activo. Tras cargar
   se retuvo 550 ms la preparación de Home durante la pausa de carga.
   El avance rápido solicitado no movió el reloj ni adquirió el ticket.
   El reemplazo requirió ambos programas. No se repitió la salida,
   hubo un RaidEnded, volvió el civil a Idle y quedó el centro a 540.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 --test-name-pattern 'reserved|Desert reload during Retreat' tests/native-pressure-wave-admission.test.js tests/native-farm-birth-approach-checkpoint.test.js
```

Dos pruebas seleccionadas de 21, 66,68 s. En paralelo, la repetición
de G1 tras el ajuste del tope pasó 6/6 en 275,79 s y reprodujo las seis
parejas de tiempos anotadas arriba.

### G3 · Compañero refugiado y otro en movimiento en WebGPU físico

[Recibo del portón y el civil](performance/astra-river-pair.json).
Código de producción 6e36de880. Edge headless, GTX 1660, WebGPU Worker
y WASM standalone. La prueba toma el guardado de dos contratos a 368 s,
añade WorldVersion al importarlo y envía el ojo de navegación del control
de CPU a 85° por el canal de cámara. Conserva la vista gráfica del guardado.
La partida se abre desde Continuar.

```powershell
$env:QA_GATE='1'
$env:QA_OUTPUT='.cache/astra-river-observed.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
```

El trabajador 20 apareció en el cuadro 474 a edad cero. En el cuadro
730 su cuerpo 1 y el animal 24 con cuerpo 2 compartieron Draw. El otro
trabajador estaba refugiado. Los cinco programas del animal comenzaron
a edad cero. Dos golpes distintos (29 y 33) al portón 5, de 120 a 100 y
80 HP. Salida única, RaidEnded a 404,642 s y secuencia 137 sin programas
activos. Cero errores GPU. Hubo dos 404 de favicon.

La primera ejecución llegó también al fin de incursión a 406,942 s,
pero al pedir la parada del productor para extraer contadores ya había
otra preparación pendiente. El auditor lee ahora los contadores de ese
caso sin parar la producción civil. El recibo incluye los dos recorridos.
No acredita drenaje ni igualdad de tiempos entre aperturas físicas.

### G1 y G4 · Preparador retenido en las fronteras de objetivo

El menú consume comandos de avance aun con el mundo en pausa. La primera
versión de la prueba de G1 exigía erróneamente cero pasos consumidos y
falló en las seis filas (4 frente a 0). Se comprobó directamente el efecto
del avance rápido con la preparación bloqueada 550 ms. La pausa se mantiene,
sin eventos, con tiempo, incursión, trabajadores, estructuras y cultivos
idénticos. Después de reanudar, el animal no cambia de pose hasta recibir
READY. Las seis partidas terminaron con los mismos instantes de impacto.
Los tickets pueden cambiar al publicar la pausa y la reanudación.

En el segundo ataque al centro tras el derrumbe, se retiene la nueva
preparación durante 550 ms antes de perder Draw. El registro aún no
se había adquirido y el avance seguía pendiente. El mismo recorrido
completó el relevo y comprobó los dos golpes al centro y la salida.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=1 tests/native-sheltered-night-crops.test.js
& .cache/tooling/node20.exe --test --test-name-pattern 'second night carries' tests/native-desert-second-night-gate-ruin.test.js
```

6/6 en 318,95 s y 1/1 seleccionado en 48,89 s con 26 omitidos. Las dos
pruebas cambiaron solo las condiciones de espera y sus observaciones.
