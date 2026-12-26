# A6 · Ampliación de arquitectura antes del relevo

> **Criterio operativo actualizado (15 de diciembre de 2026):** consultar
> [A6 · Alcance y cierre vigentes](A6-CIERRE-VIGENTE.md). Este documento prevalece sobre
> los requisitos arquitectónicos y de aceptación anteriores que entren en
> conflicto con él. Los registros históricos son evidencia, no una lista
> acumulativa de obligaciones ni una orden de reactivar el objetivo.

Gabriel amplió el encargo el 13 de diciembre. El [primer corte](A6-RELEVO-ASTRA.md)
y [G1–G8](A6-ASTRA.md) siguen siendo evidencia de regresión. El relevo está
aplazado. Referencia local y remota 5f4848ad9c8366d01bc7741d887eac3028c3e16f,
13 modificaciones ajenas presentes, índice libre. Sin reactivar a Sol.

## Criterio de Gabriel · 13 de diciembre

El criterio de esta fecha se conserva como antecedente. Su desarrollo operativo y las simplificaciones posteriores están en [A6 · Alcance y cierre vigentes](A6-CIERRE-VIGENTE.md).

La equivalencia es funcional. El control decisivo es que las acciones sean legales,
las cuotas y los costes se apliquen una sola vez, los contactos y las reservas
respeten la geometría y los plazos del juego y la partida progrese. Dos trayectorias
válidas, turnos diferentes, objetivos igualmente válidos y tiempos de ejecución
distintos son admisibles. Las comparaciones de trazas anteriores sirven para
diagnosticar. La coincidencia exacta con WebGL deja de ser condición de aceptación.
En particular, W19 se debe evaluar por legalidad, progreso y posibles esperas
indefinidas, sin imponer que el mismo animal llegue a golpear el mismo centro.

**La simulación nunca espera a la presentación.** La autoridad concede acciones
y publica su estado y reloj. Draw consume la última información válida, calcula
la pose a su hora y descarta preparaciones vencidas. La pausa, un cambio de
velocidad, una interrupción o un destino revocado invalidan el plan afectado.
Los controles periódicos sirven para corregir desfases. Su intervalo puede
medirse en segundos si la acción lo permite. Ningún impacto, coste ni guardado
depende de que el cliente alcance un fotograma. La pérdida de dispositivo obliga
a reconstruir la representación desde el estado vigente.

El criterio se aplica también con el cliente conectado. El modo sin presentación
es una prueba necesaria y parcial. La integración sigue abierta mientras una
preparación gráfica retenida pueda detener el reloj de la partida.

## Inventario abierto

Inventario histórico para diagnóstico, no listado obligatorio de cierre. La simplificación de portones y la persistencia lógica prevalecen sobre los requisitos detallados de abajo. No iniciar una nueva familia de variantes si no demuestra un bloqueo real de los hitos vigentes.

| Área | Regla por demostrar y primer control |
|---|---|
| Interrupciones | El dueño de un cuerpo adquirido, su destino y el volumen del hechizo determinan si hay que detenerlo. Escudo en Gran Río, luego impacto del guardián y reanudación. Validar geometría, permiso, caducidad, recarga y pérdida de Draw. |
| Barreras compartidas | Repetir la compra de G2 hasta cerrar por construcción legal el acceso. Registrar la decisión real de Game. Exigir reservas en competencia, desvío o espera acotada, una mutación y sucesores correctos cuando varios atacan la misma pieza. |
| Tránsito | Varios programas Home y hojas. Certificar el conjunto de cruces y arrendamientos por recurso y por intervalo, incluida cancelación, cambio de pose y hueco liberado. |
| Plan y participantes | Contrastar límites de catálogo, número de centros, especie, población, topes de presión y cuotas de contacto con las reglas efectivas. Evitar que el primer miembro de un array otorgue capacidad a otro. |
| Trabajo y huida | Desacoplar porte, huidas, retorno diurno, encuentros y destinos de la región. Conservar las pruebas de apoyo, suelo, líquidos y espacio. |
| Continuidad | Rastrear usos de legacy y dueño de la siguiente acción, incluidos programas simultáneos, disco, preparación y pérdida de dispositivo. Probar identidad, generación, reloj y acuses tardíos. |
| Coste y cierre | Separar las esperas de Continuar de los costes de Draw. Contrastar el cierre público cuando vuelve la tarea civil en Gran Río. e-R3, e-R4 y f-R4 abiertos hasta completar la integración y sus recorridos físicos. |

Las variantes de regresión ya documentadas se conservan. Congelar la
selección de aceptación y corregir únicamente fallos que impidan cumplir el
criterio vigente. No renovar reservas de pruebas indefinidamente ni ampliar
el alcance por cada combinación descubierta.

## Interrupciones · Referencia de Escudo

Prueba nueva con partida real generada con las dos compras y la contratación
de G1, semilla 712. Reloj guardado 368,50 s, antes del nacimiento. En el
continuo, a 370,801816 s, el actor 15 ya tiene el destino plant-3. La primera
noche desbloquea el Escudo según balance. Mismo mando dirigido a la planta.
Sabana prepara y adquiere. Gran Río devuelve shieldPreparationSkipped y luego
«El Escudo necesita preparar la presentación de la incursión». El guardado
reproduce el rechazo tras cargar y presentar la aproximación con el rig
original. También hay comprobaciones independientes en WASM al interrumpir
y al restaurar la ruta y el ataque.

```powershell
& .cache/tooling/node20.exe --test --test-name-pattern 'Gran Rio' tests/native-raid-shield-reroute.test.js
```

### Interrupción en el cuerpo ya adquirido

Game, autoridad, bridge, roster, checkpoint y arranque usan el mismo
predicado de incursión sobre cultivo. En Wild Engine se suprimió la lista
de regiones de Escudo y del impacto del guardián. Se siguen comprobando
dueño, reloj, hechizo, acercamiento y geometría. La autorización del tramo
sigue pasando por executionSegmentClear. Con solo el cambio JS, el mismo
binario anterior sigue rechazando la operación.

Gran Río, prueba de disco y rig de la especie. Un golpe absorbido a
390,55 s, escudo retirado a 390,80 durante el golpe siguiente, fallo por
caducidad a 395,25, retirada a 395,27 y RaidEnded a 403,64. La planta
sobrevive y la falsificación de 15 cm del punto de contacto se rechaza.
En las otras dos ejecuciones el guardián interrumpe marcha o golpe y
recupera el cuerpo original tras la caída en Rapier, sin duplicar la magia.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 tests/native-raid-shield-reroute.test.js tests/native-guardian-route-handoff.test.js tests/native-animal-finished-strikes.test.mjs tests/native-route-control.test.js tests/webgpu-native-startup.test.js
```

132/132, 227,03 s de suite a concurrencia dos. Build Vite WebGPU Worker
con Draw remoto y ciclo nativo. SHA-256 cotejados en el paquete.

* standalone 942897F0137D5F6C3333835AF69646E77CF2B7B5D2708E2F014A1656BFE6112B
* pthread 33FC847308E314655C4A8956A6CF9E80464EF2220F899E6D291B90CF9AC012F6

Pendientes la pérdida física y las intervenciones con más participantes.

## Oleadas · Recinto cerrado y defensa fija

Prueba nueva a partir de la geometría de G2. La compra de Zarzas forma un
rectángulo de (1,−7) a (17,7), con 28 piezas, un portón automático en
(x = 1, z = 0,5) y saldo 550 → 270. Se deja a Game elegir el plan de la sexta noche.
Los cuatro facóqueros tienen cuotas 3, 2, 2 y 2. Antes, Game seleccionaba
piezas 83, 84, 82, 81 en Sabana y 83, 2, 2, 2 en Desierto. El tick nativo
rechazaba ambos grupos en el nacimiento por la mera presencia del portón.

Una estructura necesita centro operativo y destino vigente. En una
defensa fija se coteja la barrera espacial con su huella y rotación. El
registro de cuerpos, el lote de reservas y el control de Draw siguen siendo
comunes con las rutas a cultivos y centros. Una hoja quieta no impide
registrar el lote. Se comprueban reservas y programa de cada hoja en WASM.
En un golpe repetido el recorrido vacío solo vale si se ha adquirido la
misma intención a destino, con duración cero y terminal en el cuerpo.
La misma pieza tiene un dueño por vez. El centro permite sitios separados.

En ambos terrenos coinciden con Game las posiciones de nacimiento, especies,
cuotas, primeros objetivos y daño agregado. Nueve impactos con IDs distintos,
cuatro retiradas, un fin y cuadro vacío. En la referencia de Desierto la
primera pieza alternaba con la 84. El nativo encadena los golpes sobre el
puesto admitido. Queda por contrastar la reevaluación de oportunidades y el
cambio de pieza tras daño. No se afirma igualdad del reparto final con Game.

Guardado durante un golpe a la muralla, con otros cuerpos en aproximación.
Se rechaza transferir la reserva a un compañero. La recarga con adquisición
del ataque al reloj de disco conserva el primer impacto con hora, destino
e identidad. Coinciden los destinos y las cantidades tras completar y las
dos repeticiones de cada recarga coinciden exactamente. Sabana a 151,80 s
coincidió también con la ejecución continua en la prueba inicial. En
Desierto a 155,80 s el golpe 95 cae a 158,22 en ambas pero el siguiente
pasa de 164,62 a 166,22. Al reabrir, las rutas solicitan permisos nuevos en
orden de actor y la 94 queda bloqueada si nadie se mueve. Pendiente
conservar el orden y las horas de los programas ya adquiridos sin bloquear
los que estaban esperando. La prueba de disco compara por separado el
primer compromiso, las consecuencias y la repetibilidad de la recarga.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 tests/native-pressure-wave-admission.test.js tests/native-great-river-palisade-attack.test.js tests/native-route-control.test.js tests/raid-desert-wall-target.test.js tests/raid-pressure-plan.test.js tests/raid-pressure-lifecycle.test.js tests/raid-pressure-budget.test.js tests/native-animal-crop-roster.test.mjs tests/native-animal-finished-strikes.test.mjs
$env:QA_ENCLOSURE='1'
foreach ($mode in 0,1) {
  $env:QA_RETREAT_THREADS="$mode"
  $env:QA_OUTPUT=".cache/astra-enclosure-$mode-$([guid]::NewGuid()).json"
  & .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
  if ($LASTEXITCODE) {throw "Falló el recorrido $mode"}
}
```

84/84 en la selección, incluidos cruces y golpes con ambos runtimes.
Build Vite WebGPU Worker con SHA-256 de standalone, pthread y cargador
iguales a los del [registro físico](performance/astra-pressure-enclosure.json).
Dos recorridos Edge en NVIDIA GTX 1660 desde Continuar, 140,40 s, con
wildEngineThreads solicitado a 0 y 1. El parámetro por sí solo no prueba
qué motor usó el Worker. Pico de cuatro cuerpos, 22 primeras presentaciones
con edad cero por recorrido. Muralla 100 → 83 → 66 → 49, centro 600 → 498,
RaidEnded, cuadro sin cuerpos, sin error GPU. Dos avisos del favicon por
recorrido. No se midió rendimiento con esta carga concurrente.

Quedan abiertos los ataques a la hoja en oleada, colapso compartido,
pérdida de Draw y la continuidad temporal descrita arriba.

## Composición de oleadas y huellas

La receta de presión divide el plan en lotes de 16. Ahora los consumidores
de la regla actual comparten ese valor y la comprobación del radio del
catálogo. Se comprueba cada participante contra su entrada en el plan y
se exige que los de tandas anteriores hayan salido. El número de miembros
históricos ya no consume plazas simultáneas. Se conserva el máximo de
64 entradas activas en el transporte de checkpoint y las recetas históricas.
La prueba aislada de dos rigs reducía las ocho filas a dos conservando el
plan completo. Ahora selecciona también las dos entradas del plan.

Control reproducible en tests/native-pressure-wave-admission.test.js.
La finca del día 18 usa capital de prueba (+3000), 20 compras por el
canal normal y llamadas consecutivas a planNight, sin jugar cada día.
La noche 79 genera dos tandas de 16 y 10. Antes rechazaba dos rinocerontes
a la vez. Ahora 5428 y 5430 se presentan cada uno con su identidad, radio,
origen y asignación, entre 16 cuerpos distintos. También se admiten dos
rinocerontes en el lote futuro. Negativos con radio falso, especie ajena al
plan, especie desconocida y lote de 17. El control de admisión por sí solo
no certifica el final de la incursión.

La selección de la sección anterior con tests/raid-wave-entry-readiness.test.js
añadido pasó 104/104, incluida la prueba de revocación del cultivo en Draw. Build Vite WebGPU Worker correcto. En la base anterior a este
cambio también terminó tests/native-animal-crop-cohort-control.test.mjs
(75/75). La prueba dirigida de la misma suite con la especie repetida pasó
en la nueva admisión.

En el recorrido largo se preparó un golpe de 5417 sobre el cultivo 4526
a 3848 s. A 3848,56 se retiró la aproximación por pérdida del cultivo y a
3849 llegó el mensaje anterior a Draw. El cuerpo en espera conserva ahora
la misma prueba de retirada que en el colapso del centro. Solo la solicitud
del mismo cuerpo, ruta, destino, asignación, pose y generación se clasifica
como obsoleta. Las falsificaciones siguen siendo errores. Prueba dirigida
en tests/native-route-control.test.js.

Resultado parcial del ensayo con terreno por MessageChannel y pasos de
1 s en 10 avances. Primera tanda con 85 golpes y 16 salidas, dos regiones
nuevas y segunda tanda física en el Host determinista. A 130 golpes y
19 salidas en total, 7 animales dejaron de progresar. El ensayo se detuvo
sin RaidEnded tras 2200 iteraciones. No se califica como determinista la
espera de preparación asíncrona de ese ensayo ni se cierra la segunda tanda.

## Balance de arquitectura al corte 92e41edf9

### G1 · Misma decisión con dos biomas

Antes, con dos plátanos comprados, un trabajador contratado y refugiado
y el primer facóquero, tanto Sabana como Desierto podían terminar. En
[la base anterior a G1](https://github.com/dossijeo/wild-guardians-africa/blob/767668c39dc5da5c8adf5c881ee134b982be671b/src/simulation/raids.js)
el permiso para una planta se reconstruía con
`nativeShelteredSavannaCropRaid` o `nativeDesertIntroductoryRaid`.
Las comprobaciones de publicación y de retirada repetían las alternativas.
[El cambio G1](https://github.com/dossijeo/wild-guardians-africa/commit/d325bcc21d2e1e231a7051e190b466763b6f4182)
quita los dos métodos, la lista de especies para esa noche y las
alternativas regionales de selección del siguiente objetivo en esa vía.
`nativeShelteredCropRaid` usa el mismo predicado para ambos. La vía con
centro único comprueba identidad, radio de catálogo, cuota válida y
refugio de todos los trabajadores. Game reserva un destino. Una vez
consumida la cuota, `nativeShelteredCropCenterSuccessor` verifica que no
haya otro cultivo elegible. El puente y Draw comprueban respectivamente
la ruta física y la asignación vigente. El montaje y la prueba de
[los seis biomas](../../tests/native-sheltered-night-crops.test.js)
conservan una sola identidad de cuerpo durante los cinco programas.
[Resultados originales](https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/docs/guardian/A6-ASTRA.md#L296-L324).

### G2 · Dos rinocerontes y el progreso de los demás

[Admisión por radio y plan](https://github.com/dossijeo/wild-guardians-africa/commit/92e41edf9080fea90c5f4df7e9ee7d16926ace09).
Antes se rechazaba una segunda aparición de la misma especie pesada.
Ahora la huella se obtiene del catálogo para cada entrada. El límite de 16
lo aplica el generador de la receta a los cuerpos simultáneos. El recuento
de las tandas ya salidas no consume ese presupuesto. Los límites de la
transmisión de cuerpos siguen separados de la regla de composición.

En otra ejecución del ensayo de 26 animales con distinta cadencia de
preparación, la segunda tanda entró en la iteración 712 y hubo 138
impactos, 26 salidas y un RaidEnded. En el ensayo atascado la segunda
entró en la 401. El contraste obliga a seguir investigando el progreso.
Ninguna de las dos pasadas privadas sustituye una regresión con el orden
de preparación fijado. El rojo de siete participantes queda abierto.

### Qué retirar y cuándo

| Paso | Vía activa | Condición de retirada o permanencia |
|---|---|---|
| Fase 2, G2 | `nativeShelteredWaveProfile`, objetivo retenido y reintentos tras el golpe | Quitar filtros globales de hechizos y refugio cuando se pueda atribuir a cada participante la reserva o efecto que comparte. Demostrar progreso bajo ambos órdenes y comprobar que el animal que pierde su cultivo no gasta cuota extra. |
| Fase 2, G3–G4 | `nativeShelteredPalisadeRaid`, `nativeShelteredPalisadeBirthTarget` y `nativeShelteredSolidWallTarget` | El requisito de una sola Empalizada es temporal. Mantener el barrido y el reloj de toda hoja móvil. El muro fijo solo ocupa su huella. Probar colapso, sucesor y cancelación con más de una reserva. |
| Fase 2, G3–G5 | `nativeDesertCarryRaid`, `nativeShelteredDesertCarryCrop`, `nativeMovingHomeCropRaid` | Sustituir región, especie y trabajador único por evidencia de carga soltada, refugio asignado y rutas en conflicto real. Conservar causalidad de la entrega y de la huida. |
| Fase 2, G2–G5 | `targetForImpl`, contador `legacyFallbacks` y límite de golpes del encuentro | Verificar procedencia de la elección en todas las llamadas. Retirar el recurso alternativo en producción al cubrir el selector nativo los destinos legales. Conservar una referencia de prueba. Sustituir las cuotas artificiales por hechos de daño y saldo. |
| Fase 3, G6–G7 | `legacyCropWave`, importación anterior al checkpoint y ramas de recuperación | Transformar los datos históricos al entrar y usar el mismo ejecutor. Mantener lectores compatibles. Acreditar que las rutas ya adquiridas recuperan sus tiempos y que las pendientes mantienen sus dependencias. |
| Fase 4, G8 y e-R3/e-R4/f-R4 | Verificación independiente | Repetir variantes reservadas sin cambiar producto, comprobar pérdida de Draw y cierre con preparación pendiente. Esta fase verifica la retirada, no justifica mantener excepciones. |

### Coste de código

Corte inmutable hasta 92e41edf9. Se mide texto de producto en src, sin
contar binarios como líneas. Los bloques de unificación incluyen también
las nuevas validaciones que sustituyeron comprobaciones antiguas.

| Alcance | Altas | Bajas | Neto |
|---|---:|---:|---:|
| Base de Sol fc947ff2f a primera entrega 5f4848ad9 | 745 | 707 | +38 |
| Ampliación 5f4848ad9 a 92e41edf9 | 176 | 126 | +50 |
| Entre extremos fc947ff2f y 92e41edf9 | 901 | 813 | +88 |

En la ampliación se separan conjuntos de cambios sin solapamiento neto.

| Cambio de producto | Altas | Bajas | Neto |
|---|---:|---:|---:|
| Unificar Escudo y revocación del guardián, 5dafd0ec4 | 23 | 30 | −7 |
| Unificar composición, radio y tamaño de tanda, 92e41edf9 excepto native-route-control.js | 38 | 31 | +7 |
| Ampliar la oleada al ataque de muros y centro compartido, 1d18b440a | 109 | 62 | +47 |
| Descartar el golpe tardío tras desaparecer el cultivo, native-route-control.js de 92e41edf9 | 6 | 3 | +3 |

En la primera intervención, G1 (d325bcc21) aporta +79/−87 y la
restauración común de golpes (767668c39) +58/−59. Hay entregas mixtas,
por ejemplo 8d970fa3f comparte la admisión y añade sucesores. No atribuir
cada línea borrada a duplicación. Sumar diffs sucesivos cuenta ediciones
intermedias. Entre los extremos completos hay además +648/−40 de pruebas,
+348/−0 de herramienta de ensayo, 910 líneas de Markdown, 1845 de datos
JSON y dos sustituciones de una línea en build y cargador. Se excluyen del
recuento textual dos WASM y seis fixtures binarios.

```powershell
git diff --numstat fc947ff2f 92e41edf9
git diff --shortstat 5f4848ad9 92e41edf9 -- src
git diff --numstat 1d18b440a 92e41edf9 -- src
git diff --shortstat 1d18b440a 92e41edf9 -- src ':(exclude)src/rendering/native-route-control.js'
```

Desglose de los +38 de la primera intervención por alcance de los commits.
Esta tabla mide trabajo por revisión, incluidas las líneas retocadas de
nuevo dentro del intervalo. El saldo coincide con el diff entre extremos.

| Trabajo de producto | Revisiones | Altas | Bajas | Neto |
|---|---|---:|---:|---:|
| Unificar admisión y llamadas de restauración | d325bcc21, 767668c39 | 137 | 146 | −9 |
| Simultaneidad de Home y agresor con reconfirmación | cdeda2afb | 113 | 92 | +21 |
| Mixto, retirar atajos y admitir oleadas, barreras, sucesores y solapamientos | a52c1e78d, 8d970fa3f, b46aba091, 6e36de880 | 525 | 499 | +26 |

Comprobación del recuento por revisión mediante `git diff --shortstat <padre> <sha> -- src`.

## Validación durante el desarrollo · 13 de diciembre

Por indicación de Gabriel, Astra mantiene la responsabilidad de la arquitectura,
la integración y el cierre. Los subagentes Terra prueban los cambios a medida
que se construyen. Las pruebas se reparten entre el movimiento físico con
ambos WASM, la continuidad de guardados y la aceptación o rechazo de órdenes
por Draw. Trabajan con archivos de ensayo privados e identifican la versión
probada. Astra revisa las diferencias e incorpora los controles que se puedan
repetir en el repositorio. La GPU física se usa en serie. Se mantienen aparte
las variantes reservadas de G8. La validación final sigue a cargo de Astra.

### Dos tandas de 16 y 10 animales

El rodeo anterior intentaba volver a un tramo corto de la ruta original.
Cuando la ruta volvía a cruzar un mismo cuerpo o había otro cerca del destino,
un animal podía repetir indefinidamente una petición bloqueada. El grafo de
visibilidad usa ahora los giros del corredor y los contornos de los cuerpos
cercanos. El motor vuelve a comprobar el recorrido completo y su reserva
temporal antes de concederlo. No cambia la huella ni el destino.

En otra cadencia un cuerpo inmovilizado durante el ataque de un rinoceronte
invalidó el camino de un animal que ya salía. El motor conservaba el cuerpo
pero dejaba la intención sin petición de movimiento. Ahora tanto la aproximación
a cultivo como la retirada vuelven a solicitar el tramo pendiente desde la pose
adquirida. El cultivo conserva su reserva y la retirada conserva la salida sin
adquirir un cultivo. Si el obstáculo es consecuencia de un derrumbe de centro,
el permiso sigue dependiendo del evento que libera a los afectados por la caída.

- El recorrido de presión con el terreno residente completó 26 salidas, un solo
  final y conservación de las cuotas en avances de ocho y diez pasos de 0,1 s.
  El de ocho exige además que ocurra la revocación en plena retirada.
- En la variante con incorporación de sectores durante la marcha se observaron
  135 aciertos, 26 salidas y un final con ocho pasos. En una segunda ejecución
  Terra desplazó un metro la salida al entregar la revocación 316 del cuerpo 5
  a 3.745,62 s. Draw rechazó el cambio antes de adquirir otra ruta.
- Terra reprodujo el bloqueo de un destino ocupado en el caso geométrico de
  dos cuerpos estacionarios. El control integrado exige que el estado nativo
  y la reserva del cultivo se conserven y permite reintentar la misma solicitud
  al liberar el destino.

**Pendiente de continuidad.** En Desierto, el segundo golpe de la oleada
sobre la defensa se retrasa al volver a cargar. Terra comparó los dos primeros
elementos de `replay` con los de `remaining` en la prueba de defensa cerrada.
Con el nuevo WASM el primer ataque 95 llegó a la estructura 83 a 153,42 s en
ambos casos. El ataque 98 llegó a la misma estructura a 161,42 s en continuo
y a 162,22 s tras recargar. La prueba existente exige igualdad del primer
impacto, igualdad de destinos y repetibilidad entre recargas. Esas tres
condiciones pueden cumplirse aunque el segundo golpe se retrase. El recorrido
de 26 y este control de guardado usan un Host de dibujo determinista.

Control de esta corrección con Node 20.19 y los dos WASM instalados.
Los dos ensayos largos se ejecutaron también con el mismo standalone en
una ruta privada antes de instalarlo. El paquete WebGPU Worker conserva
los SHA-256 de los dos binarios, con cargador y Worker de pthread sin cambios.

| Motor | SHA-256 |
|---|---|
| Standalone | `aedaaf9608f46b3a6849937be24ff863349fae712ef997edf9c6d5a7ed1a7597` |
| Pthread | `0d73d12322925a45f940d8e316861880619f4b1a758d192659dfc0edb1679791` |

Para repetir los controles de progreso de las oleadas, geometría en los dos
motores y validación de la retirada se pueden usar estas selecciones.

```powershell
& .cache/tooling/node20.exe --test tests/native-pressure-wave-admission.test.js
& .cache/tooling/node20.exe --test tests/native-animal-finished-strikes.test.mjs
& .cache/tooling/node20.exe --test --test-name-pattern='a stopped wave retreat|a reservation stop retires' tests/native-animal-crop-cohort-control.test.mjs
```

Selección final de 168 pruebas superadas sin contar repeticiones. Terra
ejecutó 70 de geometría, reservas y tiempos y 85 de Draw, presión y
preparación de oleadas. Astra comprobó los 11 casos de admisión y recorrido
y dos casos de revocación del conjunto de cohortes. La diferencia de la
segunda hora tras recargar pertenece al control exploratorio independiente.
No se ha verificado todavía esta incursión de 26 animales en WebGPU físico.

### Continuar durante una oleada con permisos ya concedidos y pendientes

Terra reprodujo una deriva tras el primer golpe. Al cargar cuatro facóqueros
de Desierto a 151 s, el golpe 95 contra Zarzas conservaba su hora, pero el
siguiente pasaba de 161,42 a 162,22 s. El orden de solicitudes al reconstruir
los cuerpos daba ventaja a un animal que aún esperaba. En Sabana también
podía cambiar el destinatario. Comparar solo el primer impacto y el conjunto
de destinos ocultaba la diferencia.

El formato interno `cropWave` v4 para el centro intacto ordena por concesión
los identificadores de los programas adquiridos. Guarda ese orden sin llevar
los tickets de una sesión a otra. La autoridad reconstruye el censo completo,
da prioridad a esos programas, publica cada concesión al reloj de disco y
admite a los pendientes desde la publicación de la última. El avance conserva
su resto en la cola existente. El lector conserva v1, v2 y v3, sin atribuirles
un orden que nunca guardaron. Se rechazan duplicados, ajenos, un golpe
omitido y el uso de la lista con una versión anterior.

En Sabana y Desierto cada traza continua coincide con las dos recargas en
los nueve tríos de ataque, objetivo y hora, en orden. Se comparan por
separado dos protocolos, con y sin esperar al reposo de la preparación
antes de cada avance. Terra también repitió el corte a 152,60 s y volvió a
guardar al cargar, antes de conceder la primera acción. El nuevo guardado
conservó el checkpoint original y los nueve impactos. La prueba permanente
usa el guardado de 151 s. Se mantienen los controles de cuerpos distintos,
cancelación de una retirada pendiente, reserva sin confirmar y relevo de
Draw. En las pruebas de desvío se comprueba la distancia mínima al cuerpo en
todos los segmentos y el destino intacto, en vez de exigir copias de largas
secuencias de muestras que el grafo puede simplificar.

Terra señaló que el arranque podía revelar el mundo antes de presentar
todas las acciones. La [captura de Continuar](performance/astra-pressure-continue.json)
en Edge y GTX 1660 lo confirmó al retirar la cubierta de carga. El cuadro
de secuencia 28 no acreditaba ninguna. Con la espera de un único cuadro
conjunto, la secuencia 27 de **otra ejecución** acredita las marchas de
92 y 94 y el ataque de 91, todos a edad cero y 151 s. El 93 conserva su
cuerpo y puede necesitar que un compañero se mueva. Esperarlo habría
impedido comenzar. Se reutilizan el sondeo cancelable de arranque y las
pruebas de origen de movimiento y golpe. El control de navegador toma la
lectura asíncrona de Draw desde `onSky`, sin detener el reloj desde la sonda.

```powershell
$env:QA_RESTORE_WAVE='1'
$env:QA_RETREAT_THREADS='1'
$env:QA_OUTPUT='.cache/continue-wave-check.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
```

La partida procede del control de compra y guardado de Desierto de
`native-pressure-wave-admission.test.js`. El arnés añade la procedencia
WorldVersion de la sesión a la copia de navegador antes de guardarla en
IndexedDB. El selector de hilos indica lo solicitado. Las dos ejecuciones
llegaron a nueve golpes, cuatro retiradas y un RaidEnded sin enlaces de
animal residuales ni errores GPU. Hubo dos avisos de favicon por ejecución.

**Límite abierto.** Las dos pasadas físicas coinciden en el ataque 95 a
153,42 s. El segundo se observó a 174,47 y 161,07 s respectivamente.
Cambiaron tanto el arranque como los tiempos de preparación. Estas pasadas
no permiten asignar la causa a uno de ellos. Falta aislar la dependencia
de la cadencia y comprobar el cierre real con preparación pendiente.

Terra aisló el siguiente negativo en **dos recorridos continuos** de Sabana.
Basta omitir la primera espera de preparación a 151 s. Los tres primeros
impactos coinciden, pero `attack-104` pasa de 94 contra estructura 81
(concesión a 158,20 s, impacto a 161,42) a 92 contra estructura 84
(159,00 y 162,22). Es la primera divergencia observada entre las acciones
de golpe. Falta instrumentar los desplazamientos que las preceden. No se
atribuye este defecto a la serialización.

Validación de esta entrega con Node 20.19 y Worker empaquetado. Pasaron
168 pruebas de presión, navegación, admisión y reservas y 45 de arranque y
revelado. La ejecución inicial de cohortes de Terra dio 71/76. Después de
corregir los controles, Astra repitió los cinco fallos y el relevo de grupo
afectado por el manejo de la cola, 6/6. No se repitieron los otros 70.
En particular se toma el reloj de selección del cuadro en el que aún
existía el golpe, se deja terminar el cuadro anterior al auditar la
cancelación y se comprueba la recuperación con ocho permisos, con siete y
una retirada pendiente, y desde el formato anterior. Se comprobó el ataque
152 a 92,55 s en las tres recuperaciones. Los dos WASM empaquetados
coinciden con los hashes del apartado anterior.

### Reloj durante la preparación de una acción de la oleada

Sobre `601e29347`, Terra reprodujo en Sabana un cambio de autor y destino
del cuarto golpe. A 151 s el mismo animal 94 ya pedía caminar hacia la
muralla 81. Al omitir una espera de prueba, el comienzo pasó de 151 a
151,80 s. El cuarto impacto pasó de 94 sobre 81 a 92 sobre 84. El tiempo
que empleaba Draw en preparar alteraba el reparto.

El Worker ejecuta el avance por `executeWithDrawClock`. Libera antes
los permisos que puede necesitar Draw y conserva el comando mientras
la preparación activa de movimiento o golpe de la oleada se resuelve.
Un rechazo espacial acaba la operación. El productor puede probar otro
participante en la misma publicación. Agotadas las opciones, el reloj
sigue para que se despeje el corredor. Una pausa ya efectiva, la lectura
de estado y las demás órdenes no adquieren esta espera. Una pausa en
cola mantiene su posición tras el avance. Las pruebas que fuerzan una
mutación de la autoridad fuera de la cola conservan esa posibilidad.

En CPU se comparan identificador de ataque, actor del permiso, objetivo,
instante y orden en `tests/native-pressure-wave-admission.test.js`.
Se cruzan esperas explícitas y despacho normal en las recargas de
Desierto y Sabana, incluido el disco anterior a 151 s. Terra repitió en
Sabana el control, la omisión de una espera y una demora de pared de
750 ms tras guardar. Coincidieron los nueve impactos. Con el cambio,
el primer corte apto llegó a 149,40 s en las tres ejecuciones.

Una segunda sonda de Terra detectó que perder Draw antes de READY
consumía 0,10 s antes de la sustitución. La misma recuperación de la
oleada conserva ahora el pedido pendiente y la última frontera
adquirida, que puede ser anterior a la hora de interrupción. En
`tests/native-animal-crop-cohort-control.test.mjs` se cubren la cola
vacía y ambos órdenes entre la retirada y la reclamación de la pérdida.
El avance interrumpido devuelve cero pasos, la reanudación prematura se
rechaza y el nuevo dibujo acredita los tres cuerpos a 3439,80 s.
Después se consumen dos pasos de 0,05 s. El control de
`tests/worker-game-runtime.test.js` prueba el reencolado y la pausa
posterior. Esta pérdida es de Host determinista.

**Límite abierto.** [Dos recorridos desde Continuar en NVIDIA](performance/astra-pressure-fifo.json)
con el mismo guardado recuperaron las tres acciones juntas a edad cero,
registraron nueve impactos, cuatro retiradas y un único fin de incursión
a 187,49 s. Los impactos 114 y 115 cambiaron de orden. Los dos recorridos
se hicieron sin inducir pérdida, el primero antes del ajuste de recuperación.
El control independiente de CPU con pasos de 0,05 s agrupados de uno en
uno y de dos en dos localizó la primera diferencia de concesión del
animal 91 a 153,45 y 153,50 s. Falta separar el momento de publicar una
nueva petición del tamaño del lote. La igualdad al variar la latencia
con lotes fijos no acredita determinismo entre lotes.

Selección de regresión de oleadas, transporte, autoridad y reloj, 234/234.
De la selección dirigida adicional, las tres pruebas de pérdida de la
preparación son distintas y las dos de cola ya están en las 234.
Vite Worker terminó con ambos binarios WASM idénticos a los del
[recibo](performance/astra-pressure-fifo.json).

### W8 · La primera solicitud de movimiento fija el límite del lote

La autoridad consulta el mismo selector de animales que prepara el movimiento.
Si aparece una solicitud antes del último paso de una oleada, publica ese
paso y el Worker devuelve al frente de la cola los pasos pendientes con su
duración original. El receptor valida la identidad, el reloj y el progreso
del lote y consume la marca antes de entregar la publicación. La carga de
regiones pendientes conserva su precedencia.

En la recarga de Desierto a 151 s se encolaron 40 s a pasos de 0,05 s y
una pausa detrás. Se ejecutaron 800 pasos sin saldo pendiente. Los cuatro
tamaños de lote dieron las mismas 21 concesiones, nueve impactos y fin a
187,39 s. Para lotes de 1, 2, 7 y 16 se observaron respectivamente 803,
441, 181 y 123 envíos de avance, con 0, 38, 63 y 70 cortes por demanda.
Las [dos partidas en NVIDIA](performance/astra-pressure-batches.json)
coincidieron en los nueve impactos, sus destinos e instantes, las cuatro
salidas y el final pese a recibir 152 y 140 paquetes. Se corrigió el
desacuerdo entre los ataques 115 y 114 documentado en el corte anterior.

Las 242 pruebas dirigidas pasaron (226 más 16 de presión). Vite Worker
conservó ambos SHA-256 del recibo. En Sabana con 26 animales los lotes de
ocho y diez pasos de 0,1 s terminaron en 4064,62 s con 139 impactos en
CPU. Costaron 3171 avances para 4649 pasos y 3134 para 4655, incluidos los
últimos lotes. La prueba independiente de pasos de 0,8 s mantuvo el caso
de salida revocada, una nueva ruta y 139 impactos en 579 avances. Se acota
tiempo simulado, pues una petición legítima puede partir un lote tras el
primer paso. Aún hay coste por reintentos ante reservas físicas. El instante
de una colisión prevista no certifica cuándo quedará libre el paso.

La validación gráfica de 26 sigue abierta. Dos arranques llegaron al juego
y se detuvieron a distintas horas. En el segundo, a secuencia 370, la
ruta del animal 5432 encontró otra propuesta en Surface con presentación
retenida y el terreno al día. No se cuenta como éxito de integración.

### W9 · Una preparación cancelada aún puede retener la imagen

El receptor retira el identificador de una preparación cancelada antes de
que termine el trabajo asíncrono que tenía en curso. Durante ese intervalo
Surface aún posee la imagen retenida. En 2fcc7969e un segundo pedido ya
aceptado por el receptor encontraba la presentación ocupada y fallaba con
`Native gate resource surface unavailable`, incluso sin portón.

`waitNativeSource` usa la espera de publicación existente para las rutas y
los cambios directos del mundo. Solo espera al dueño concreto en adopción
o con señal de cancelación. No concede el turno por el mero hecho de que
la secuencia esté aplicada. Se siguen comprobando la disponibilidad del
terreno, las barreras requeridas y la ausencia de otra propuesta viva.

Control CPU en `tests/native-gate-preparation-readiness.test.js` con el
receptor real y las funciones de Surface, reteniendo el rig en un doble
y simulando la GPU. Antes fallaban dos de tres pruebas nuevas. Ahora el
siguiente READY llega tras la liberación, cancelar a su vez la espera no
deja suscripciones y la competencia entre propuestas vivas sigue fallando.
La selección siguiente pasó 133/133. El doble de entrada directa omitía las
funciones de Escudo de jornada, reproducido también sobre la revisión
anterior. Se enlazaron las implementaciones reales y se mantuvieron las
seis comprobaciones de parada, barrera y escudo.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=1 tests/native-gate-preparation-readiness.test.js tests/native-resource-retirement.test.js tests/native-resource-retirement-failure.test.js tests/native-resource-retained-flush.test.js tests/native-resource-preparation-channel.test.js tests/native-resource-flush.test.js tests/confirmed-timeline-pump.test.js tests/native-build-surface-entry.test.js
```

Vite Worker conservó los dos hashes de W8. El fallo provocado en CPU es
compatible con el rechazo de la secuencia 370, pero ese registro no
incluía la señal del dueño anterior. No demuestra el origen exacto del
rechazo en NVIDIA ni cierra el recorrido de 26.

### W10 · Conservación del puesto de ataque tras un golpe

Comparar solo el daño total ocultaba una divergencia. En el recinto de Desierto, el actor 91 golpeaba la pieza 83 y el puente de referencia borraba su camino ya recorrido al finalizar la acción. El siguiente paso le hacía perder el puesto y alternar entre las piezas 83 y 84. El motor con ciclo nativo conservaba el puesto. Dos comparaciones por pieza fallaron antes del cambio.

En `reconcileWorkerRoutes` la misma regla de fin de acción vale ahora para cualquier estructura intacta. Requiere el golpe sin escudo en ese instante, cuota, vida, posición exacta, camino llegado con navegación vigente, destino y reserva propia, sin revocación del trayecto. Game mantiene la comprobación de cada golpe posterior. El selector de sucesor hacia el centro comprueba primero si hay destino operativo. Queda pendiente eliminar el supuesto del índice del centro en las cohortes que aún lo usan.

- 4/4 comparaciones del recinto comprado de Desierto y Sabana, esperando las preparaciones y dejando a la cola avanzar. Se comprueba cada objetivo por animal y en orden, la cuota completa y la vida final por estructura.
- 108/108 de intención, reservas, diferencial y ataque de Gran Río. En dos dobles obsoletos se actualizan las identidades reservadas y la época de la ruta, con rechazo de la época ausente, y la dependencia real del relevo de ruina. Ambos controles dirigidos pasaron.
- Build WebGPU Worker verificado con los mismos SHA-256 de ambos WASM que W7. En NVIDIA el arranque previo al nacimiento y su variante con demora registraron nueve golpes y cuatro cuerpos a lo largo del recorrido. La comprobación de cuatro movimientos simultáneos se detuvo en tres en ambos casos. Se mantiene abierta hasta distinguir espera física y presencia en el dibujo.

### W11 · Espera de un participante y vencimiento de la primera preparación

Dos partidas de Edge con WebGPU físico en GTX 1660 sobre 17dfd35e3. El [registro](performance/astra-pressure-retry.json) recoge hashes de los resultados originales y de los controles sin retención, solicitudes, primeros envíos por animal, identificadores, destinos y tiempos. Este cambio afecta a la prueba. Se mantiene la política de producto de un reintento para la misma petición viva.

- En la partida previa al nacimiento, al pedir ruta el cuerpo 4 del animal 94 a t140,6575, el resultado nativo identifica un cruce futuro con la trayectoria de 93, cuerpo 3, a t150,56056. El envío 36 contenía movimientos de 91, 92 y 93. En la grabación de esa misma secuencia se observaron cuatro mallas por animal en la cámara principal, con 94 en la posición retenida. Se acredita la inclusión en el dibujo, sin contar píxeles tras pruebas de profundidad. El cuarto obtuvo ruta después, con su mismo cuerpo. El control de W10 suponía que todos debían moverse a la vez. Ahora ese recinto exige tres movimientos simultáneos, el conflicto del cuarto y los cuatro modelos presentes en la misma secuencia enviada. Los otros recorridos conservan el máximo completo.
- En la recarga de t151 el actor 92 conservó hora y petición, con ticket nuevo 2 tras agotar el 1. La primera sonda esperaba el reintento después de aplicar una publicación retenida por la propia sonda. Al observar la entrada antes de esa espera se libera la retención artificial y se recuperan los tres movimientos en la apertura. Pico posterior de cuatro.
- En **cada** pareja con y sin retención coinciden los nueve identificadores de golpe, destinos, instantes y final de la incursión (184,847512 y 187,39 respectivamente). Las dos pruebas con demora confirmaron edad cero al adquirir, cuatro retiradas y ausencia de movimientos animales al final, sin errores GPU. No se infiere que las dos partidas diferentes deban tener el mismo recorrido.

Para reproducir, elegir una sola de las dos variables de escenario y usar un archivo de salida nuevo por ejecución.

```powershell
$env:QA_CANCEL_RIG='1'
$env:QA_RETREAT_THREADS='1'
$env:QA_ENCLOSURE='1'
$env:QA_RESTORE_WAVE='0'
$env:QA_OUTPUT='.cache/astra-live-retry.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
$env:QA_ENCLOSURE='0'
$env:QA_RESTORE_WAVE='1'
$env:QA_OUTPUT='.cache/astra-saved-retry.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
```

El control de apoyo del recinto de 430 se mantiene separado. Lo compró la autoridad de referencia sin certificador de hoja y el instalador nativo detectó un desnivel de 1,62 m en la caja de barrido. La compra nativa preparada rechazó antes la cotización. El recinto de 280 sí restauró la hoja sobre suelo plano. Queda por resolver la admisión coherente de guardados y de hojas atacadas en grupo. Las variantes de cámara probadas no eligieron la hoja como objetivo inicial.

### W11 · Contraste físico de la presión máxima ensayada

Con producto 8fd4d4a1c y ambos WASM de 7fced2921, la partida de Sabana 712 del día 79 recorrió Continuar y ambas oleadas en Edge sobre GTX 1660. [Recibo resumido por actor](performance/astra-pressure-26.json). La partida se preparó con la función `largePressureField` de la regresión de presión, con capital y calendario de QA, cultivos comprados y plan de Game. La sonda privada amplió el observador de `audit-astra-encounter` al segundo nacimiento, los fallos lógicos y la cuota restante. Se pidió el perfil de hilos 1, sin inferir por ello qué módulo terminó instanciado.

- Acreditados 16 + 10 animales en las dos oleadas, máximo simultáneo de 16. Las 313 primeras presentaciones de órdenes observadas tenían edad cero. Cada actor conservó su cuerpo. Hubo 139 ataques distintos, 137 impactos, dos fallos lógicos y 26 retiradas. Un único RaidEnded a 4058,498 s. Cero vínculos en el cuadro terminal, cero errores de página o GPU y dos 404 de favicon.
- Una corrida anterior había agotado el plazo de publicación a 4001,458 s. La repetición con trazas ampliadas superó ese instante. No se ha demostrado una corrección causal de ese plazo.
- Las últimas 4096 muestras de intervalo dieron mediana 33,34 ms, p95 45,35 ms y máximo 2828,81 ms. Hubo carga de CPU concurrente. La corrida acredita continuidad funcional, no cadencia ni ausencia de bloqueos ocasionales.

### W12 · Un portón cerrado como objetivo de la oleada

El día 6 de Gran Río se construye a partir de `gran-rio712-direct-palisade-before-night`, que conserva el pago y el trabajador refugiado. Sólo se avanza el calendario para obtener el plan de Game. En 8fd4d4a1c la autoridad rechazaba el nacimiento completo al intentar asignar la hoja a uno de los cuatro animales.

- Se usa `nav_animal_plan_wave_structure` tanto para una hoja cerrada como para los paños. La diferencia física exigida al primero es el mecanismo registrado, asentado, sin cruces y con aproximación certificada. El paño exige su obstáculo fijo. Ambos comparten el corredor que se guarda, la admisión del grupo y la prueba de fin del golpe (cuerpo, posición, reloj, titular de la reserva y daño). Sigue aparte la transición que necesita probar una huida o un derrumbe.
- En la referencia y en el motor nativo, los actores 22, 23, 24 y 25 eligen respectivamente las piezas 6, 7, 5 y 8. La 5 es el portón. Hay 2, 3, 3 y 2 golpes. La variante independiente de Terra del día 7 conservó destinos y 11 golpes, pero el reloj de referencia difiere del nativo. No se afirma paridad temporal entre ambos motores. En la variante de desarrollo la partida nativa continua y la restaurada con el mismo paso de 0,1 s sí igualan la secuencia restante, incluidos ID y tiempo, tanto en aproximación como durante el golpe.
- Se rechazan la hoja abierta y la reserva usurpada al leer la oleada. Cambiar sólo el material o mover la pieza 10 cm atraviesa ese lector, pero la reconstrucción espacial nativa lo rechaza antes del primer GO en ambos cortes. El control de pérdida exige que el sustituto presente el golpe al portón y las dos órdenes de los paños en el mismo cuadro. Omitir el golpe bloquea la reanudación. Tras admitirlo se llega al final con los ocho ataques restantes sin repetir ninguno.
- El guardado de prueba `gran-rio712-pressure-gate-strike.json.gz` procede del mismo plan, con avances de 16 pasos de 0,1 s sujetos a las publicaciones intermedias, al adquirir el primer golpe del portón. Contiene un animal en retirada pendiente de ruta y tres órdenes adquiridas. La prueba de navegador aporta la versión del mundo si falta en el guardado de CPU.
- Quedan fuera de esta prueba los cruces simultáneos de hojas móviles, varias reservas sobre una misma defensa, los ataques que destruyen la hoja durante la oleada y el regreso desde un Home recién adquirido. El refugio aquí es previo al comienzo.

**Contraste físico**. [Gran Río con y sin pérdida de Draw](performance/astra-pressure-gate.json). En NVIDIA, a 437,4 s, la apertura de Continuar y el primer cuadro del sustituto acreditaron al actor 25 en aproximación y a 23 y 24 golpeando, los tres a edad cero. Ambos recorridos dieron los mismos ocho destinos y horas de impacto, las mismas salidas y un RaidEnded a 479,44 s. Cero vínculos terminales. El primer intento del arnés de pérdida llamó antes de instalar la recuperación y no llegó a destruir el dispositivo. La sonda definitiva espera a que el juego la haya instalado.

Una diferencia queda abierta en la numeración. En el primer par de capturas el golpe de 460,05 s se llamó `attack-60` y `attack-59`. El corte instrumentado adicional muestra al aviso `mechanic.first-raid` intercalarse antes y después del impacto de 458,40 s, a 458,25 y 458,45. El aviso consume la misma secuencia que los ataques. En este segundo par ambos últimos ataques fueron 60, por lo que la traza demuestra que cambia el número del evento de impacto anterior, pero no prueba la causa del 59 original. La hora del tutorial depende de visibilidad y narración. Con los mismos comandos de CPU y paso 0,05, Terra obtuvo `attack-58` tanto en lotes de 1 como de 16 sin el tutorial de la aplicación.

```powershell
$env:QA_WAVE_GATE_STRIKE='1'
$env:QA_RETREAT_THREADS='1'
$env:QA_LOSE_DRAW='0'
$env:QA_OUTPUT='.cache/astra-river-pressure.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
$env:QA_LOSE_DRAW='1'
$env:QA_OUTPUT='.cache/astra-river-pressure-loss.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
```

WASM standalone `b271d789d1624d936b36d8733721c7e6538f5f4fcad0558b9546199246105804`, pthread `3655fef73b9e0169a62529532aa20d8ed621e1df7448887b3c4bbf120f795e61`. Ambos SHA-256 coinciden con la compilación privada y el paquete Worker. Los dos módulos JS generados no cambiaron.

Selección con los binarios instalados, 243/243, incluyendo golpes terminales en ambos runtimes y tres recorridos de 26 animales. El caso nuevo de sustitución en `native-animal-crop-cohort-control.test.mjs` pasó por separado con el mismo standalone. La selección larga adicional de derrumbes de Desierto sigue en ejecución al registrar este corte.

La selección adicional de W12 terminó con 83/83 y sin omisiones en los binarios de ese corte.

### W13 · Varios centros operativos en una misma oleada

Antes, el perfil de Game solo admitía el primer centro. El puente enviaba su identidad incluso al atacar otro edificio. La reconstrucción nativa esperaba un único centro, y Draw y Recovery rechazaban un par de centros separados. En Sabana, semilla 712, la compra real en (−6, 6) se aceptaba y la primera oleada se detenía antes de moverse.

Ahora se usa el blanco elegido por Game. Cada ataque de centro identifica ese edificio y el motor valida el polígono, la separación entre puestos y los corredores. Un cultivo agotado puede dar paso a otro centro operativo. Cuando hay trabajadores refugiados en una oleada, se verifica el refugio de cada uno. El contrato individual de portón que declara un refugio concreto sigue comprobándolo. La misma validación de IDs y coordenadas se usa en el nacimiento, el guardado, la espera y la recuperación. Quedan rechazados un mismo ID con dos posiciones y dos IDs en la misma posición. La alteración de 10 cm en el segundo centro de la partida guardada se rechaza al cotejar su polígono.

**Pruebas de Game y Draw.** La finca se prepara con capital de prueba y cero o un cultivo vivo. La compra descuenta 800. Se contrastan objetivos y daños con Game ordinario, y la secuencia de impactos y horas con el recorrido nativo continuo. En (−6, 6) se ensayan el reparto entre centros y el paso de cultivo a centro con dos animales en espera. En (8, −4) los tres cuerpos tienen programa adquirido antes del primer impacto. La prueba de reemplazo rechaza el primer cuadro incompleto y continúa con el censo íntegro. El generador de este último corte en `tests/native-pressure-wave-admission.test.js` contrasta el estado de cada animal y el orden de adquisición con el [guardado de prueba](../../tests/fixtures/savanna712-pressure-centers.json.gz).

Selección de regresión inicial con ambos binarios instalados, 251/251. Después de añadir el tercer encuadre y reutilizar el control de pérdida para ambos tipos de estructura, selección específica de seis pruebas, 6/6. Terra comprobó además los dos pares positivos y cuatro inconsistencias de identidad en una sonda independiente de Draw y Recovery.

**Aplicación.** En las [dos aperturas de Continuar](performance/astra-pressure-centers.json) en GTX 1660 se recuperan a 155,60 s el golpe de 64 sobre 2 y los acercamientos de 65 a 2 y de 66 a 63. Tras destruir el dispositivo, los tres reaparecen a edad cero en el primer cuadro del sustituto. Con y sin pérdida coinciden los siete ataques, sus identificadores, horas, blancos y daños, las tres retiradas y RaidEnded a 178,32 s. Vida final 515 y 566. Cero vínculos animales al terminar y cero errores GPU. Consola con dos avisos de favicon por apertura y la destrucción inducida. Los intervalos se midieron con trabajo concurrente, sin calificar rendimiento.

```powershell
$env:FULL='1'
& .cache/tooling/node20.exe --test --test-concurrency=1 --test-name-pattern='a replacement must present the acquired|pressure across two centers|live and recovered wave members' tests/native-route-control.test.js tests/native-pressure-wave-admission.test.js tests/native-animal-crop-cohort-control.test.mjs
$env:QA_WAVE_CENTERS='1'
$env:QA_RETREAT_THREADS='1'
$env:QA_LOSE_DRAW='0'
$env:QA_OUTPUT='.cache/astra-centers-continue.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
$env:QA_LOSE_DRAW='1'
$env:QA_OUTPUT='.cache/astra-centers-loss.json'
& .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
```

WASM standalone `52245c85b0b3c14e20fb1958582522fce60637347a8b9f1f01d2414500ac8777`, pthread `5eac4a344df50d6e4d9d385fc49e6f992a267f9629dc91f88a9a0bdbe00e8c84`. SHA-256 cotejados con el paquete Worker. La opción de hilos en el navegador indica la petición y la regresión de Node ejercita ambos motores.

**Pendiente.** Con el segundo centro a 140 de vida antes de empezar, el primer impacto de 66 provoca derrumbe. Game ordinario conserva el otro edificio y reasigna al atacante. En el control de Game se registró a 66 sobre el segundo centro a 162,50 s y sobre el primero a 178,96 s. El recorrido nativo todavía rechaza la continuación. Es una limitación reproducida de la gestión del derrumbe, fuera del resultado positivo de centros operativos.

### W14 · El derrumbe solo invalida los programas del edificio afectado

**Antes.** En el mismo terreno de W13 el centro comprado que caía cortaba la partida. Si el primer centro caía, el control nativo perdía dos impactos. Terra reprodujo la retirada de 65 con cuota 2 bajo el motivo «sin objetivo alcanzable» aunque Game ordinario encontraba el centro que seguía en pie. También se comparaba el giro de marcha contra la orientación del golpe en curso.

**Regla.** El pronóstico de daños agrupa por destino y sigue el orden de los actores. El atacante conserva su último golpe como origen y los compañeros que se acercaban conservan el cuerpo y su pose. Cuando queda otro centro, la cola común vuelve a consultar el selector de objetivos. Draw coteja la revocación y el nuevo destino tanto al preparar como al sustituir la ruta. El motor y el registro de ruina permiten que en la misma operación sobrevivan retiradas, aproximaciones y golpes contra otro centro. Para el golpe se compara la orientación de la acción. La retirada por falta de objetivos se conserva si se agotan los centros y no queda cultivo elegible.

**Controles.** Sabana 712, sin cultivos, compra de un segundo centro por 800 y vida inicial de uno de los dos reducida a 140 antes del nacimiento como preparación de prueba. En dos disposiciones de daño y dos encuadres se comparan tres recorridos ordinarios y nativos por actor, destino y daño, con siete impactos en cada uno. En el encuadre adicional que aisló Terra, ojo (19, 0), los tres van al edificio comprado, dos aproximaciones pierden su destino en el mismo paso y los tres acaban atacando al superviviente. La recarga desde el primer golpe en curso iguala la traza nativa de ID, destino y tiempo. La prueba rechaza duplicar actor, cuerpo o posición de ruta, contradecir coordenadas, volver al edificio caído u omitir una aproximación del recibo. Se comprueba que las dos entradas de navegador, con la vida inicial elegida, coinciden íntegramente con los guardados producidos en las pruebas.

**WebGPU.** [Recibo de los dos derrumbes](performance/astra-pressure-center-collapse.json). Desde Continuar a 155,60 s en GTX 1660, al caer el primer centro a 159,55 s los dos golpes de 65 alcanzan el superviviente a 190,10 y 191,75 s. En el segundo recorrido se pierde Draw al abrir y se recuperan los tres cuerpos en el primer cuadro. El centro comprado cae a 167,15 s y 66 alcanza el superviviente a 179,20 s. En ambos recorridos se observa una ruina, siete impactos, tres retiradas, un único final de incursión, cero relojes de animal pendientes y cero errores GPU. Consola con favicon ausente y aviso de destrucción provocada en el segundo recorrido. El ensayo con carga concurrente no califica cadencia.

```powershell
$env:QA_WAVE_CENTERS='1'
$env:QA_RETREAT_THREADS='1'
foreach ($i in 0,1) {
  $env:QA_WAVE_COLLAPSE="$i"
  $env:QA_LOSE_DRAW="$i"
  $env:QA_OUTPUT=".cache/astra-centers-collapse-$i.json"
  & .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
}
```

WASM standalone `6e64f8c5ce0cd2339fd4767050788b6beb29fabf4b3321881d2e673e9099c081`, pthread `2a041762302c834eeb33ed7beace936b8b3880186d00005e1f523f151d811315`. Los dos SHA-256 coinciden con el paquete Worker. La regresión con los binarios instalados pasó 254/254 y el encuadre adicional pasó por separado. La selección de un solo centro pasó 11 pruebas, incluidas aproximaciones ya llegadas, revocación con READY tardío y golpe simultáneo.

**Pendiente.** El guardado anterior al derrumbe se distingue de guardar durante o después. Con el primer centro en ruinas, la captura aún clasifica la oleada como exclusivamente de retirada. Tras quitar el polígono, la reconstrucción en frío además debe conservar el terreno y la identidad de las huellas restantes. Se mantiene abierto el corte exacto de pérdida de Draw durante la mutación, así como la concurrencia con defensas móviles y cultivos.

### W15 · Guardar durante y después de perder uno de los centros

**Origen.** La captura decidía si todos tenían que retirarse mirando el primer centro. El cambio usa la existencia de cualquier centro operativo. Los polígonos conservan su propietario al retirar una huella anterior, también con un solo poblado. El terreno del poblado se instala al fundarlo. Las compras posteriores añaden polígonos y las ruinas los retiran. Durante la reconstrucción se cotejan las superficies derivadas del poblado y de los centros que podían existir entonces. Se conserva la validación del estado espacial completo. En el estuario con parcela planificada se mantiene esa parcela fija.

**Orden.** En el corte a 156,4 s, 66 ya marchaba, 65 esperaba el siguiente turno y 64 el posterior. Al recargar se invertían los dos últimos y sus impactos variaban en sentidos opuestos 0,10 s. El control que cambió exclusivamente el primer turno recuperó los seis tiempos. El checkpoint de oleada v4 conserva ahora, si hay varios aspirantes, un identificador opcional `nextPending`. Lo valida contra los miembros pendientes y recupera ese turno después de reconstruir los programas adquiridos. Se prueba el segundo guardado antes de adquirir nada. Los archivos anteriores sin el identificador conservan el orden anterior de recuperación. No se pueden deducir de ellos turnos que nunca guardaron.

**Espacio y tiempo.** A 159,56 s, 65 encontraba inmóvil a 64 sobre su corredor porque todavía no había recuperado su permiso. El desvío recto llegaba a 171,516965 s en lugar de 185,545233 s y bloqueaba después a 64. Wild Engine coteja en conjunto los programas residuales adquiridos mediante la misma prueba continua de separación que usa para las reservas. Conserva las referencias de las solicitudes durante la admisión en serie. Hasta que se adquiere la última no permite adelantar el reloj. Los pendientes y los que golpean siguen ocupando su espacio físico. Coste adicional al restaurar varias marchas, una comparación por pareja sobre los cambios de velocidad y los vértices. No se copia una tabla de marcha por fotograma.

**Controles.** Para el derrumbe de cada uno de los centros a 140 de vida inicial se guardó durante la caída y ya en ruinas. En los cuatro casos la recarga con paso de 0,1 s igualó la secuencia restante de la partida nativa continua, incluidas horas, IDs y actores. También se invirtió el orden de adquisición de los tres en el guardado de 159,56 s. Sustituir solo el corredor de 65 por la recta al mismo extremo supera el barrido estático individual y se rechaza por conflicto temporal del conjunto (−4). Un turno inexistente o ya adquirido se rechaza. La compra nativa preparada del centro (8, −4) seguida de guardado inmediato conserva la semiextensión 3,289077 m y añade el polígono. Antes la recarga intentaba ampliarla a 7,289077 m. Alterar la dimensión un metro falla.

**NVIDIA.** [Recibo de los tres recorridos](performance/astra-pressure-center-reload.json). Continuar durante el derrumbe muestra 66 a edad cero, luego seis golpes, tres retiradas y fin a 199,79 s. Con la ruina asentada, a 159,56 s, se recuperan los tres cuerpos a edad cero en el primer cuadro del sustituto. Con y sin pérdida de dispositivo coinciden los seis golpes, sus IDs, daños y tiempos, las tres retiradas y el fin a 199,75 s. Cero vínculos terminales y cero errores GPU. Solo se observaron el 404 del favicon y el aviso de pérdida inducida. La comparación temporal usa el mismo guardado y reloj en cada pareja. No se equiparan los pasos de CPU a los de navegador ni se acredita cadencia aislada.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=1 tests/native-center-placement-authority.test.js tests/native-pressure-wave-admission.test.js
$env:QA_WAVE_CENTERS='1'
$env:QA_RETREAT_THREADS='1'
foreach ($mode in 'collapsing0','ruined0','ruined1') {
  $env:QA_CENTER_PHASE=$mode.Substring(0,$mode.Length-1)
  $env:QA_LOSE_DRAW=$mode.Substring($mode.Length-1)
  $env:QA_OUTPUT=".cache/astra-w15-$mode.json"
  & .cache/tooling/node20.exe tools/guardian/audit-astra-encounter.mjs
}
```

WASM standalone `f1c96127ad0148540cf70fc6dd16c3cf771d8205cd8c81d0f939e024d9657f84`, pthread `4fbebc37aed8ebd130bd737cda904e228fe59b6825a80d9cd34f72dfc1255f86`. Ambos SHA-256 cotejados con el paquete WebGPU Worker. El parámetro de hilos en el navegador es una petición. La prueba de ejecución de ambos motores es independiente.

**Regresión.** 324/324 en la selección ampliada con los motores instalados. Además se repitió la selección de compra y reconstrucción (18/18) con la regla de incorporación posterior a la fundación, y la de golpes y rutas (14/14) añadiendo un control en cada motor que cancela el último permiso, comprueba el rechazo del avance y lo readquiere en el mismo reloj. Las selecciones comparten pruebas.

**Pendiente.** Al caer ambos centros, el segundo impacto aún encontraba una comprobación de historial ligada al primero. Otra variante deja una petición de acceso al segundo centro mientras se retira la huella del primero. Ninguna de las dos se acredita con W15. Sigue abierto el corte exacto de pérdida de Draw durante la mutación.

### W16 · Último centro y peticiones sin marcha al retirar una huella

Con dos centros comprados o fundados en Sabana 712, tres facóqueros y ambos edificios predispuestos a 140 de vida, la admisión rechazaba el segundo derrumbe. El historial de cada animal ahora descuenta los impactos acreditados en los distintos centros de la partida. La retirada consulta el impacto que causó el derrumbe y su destino. En la propuesta de ruina, `pendingRoutes` incluye la petición pendiente contra un edificio superviviente igual que la de salida. Draw exige el censo de pendientes separado de los relojes adquiridos y contrasta cuerpo, secuencia y pose. Se conserva el formato de disco, incluido `pendingRetreats` de v2. El motor ya admitía ese censo. Los binarios son los de W15.

- `tests/native-pressure-wave-admission.test.js`, filtro `losing center both`. Con cámara a 3,75π/8 los dos recorridos dan los mismos autores, destinos y cuotas. Con cámara a 7π/8 la solicitud 11 del 64 contra el 63 coincide con la retirada del primer polígono. Se acreditan los otros dos programas, y el 64 sale desde el mismo cuerpo y posición que tenía al esperar. Se rechazan el destino eliminado, posición de centro contradictoria, cuerpo duplicado y fase adulterada. Pasan ambos casos, 16/16 de control de rutas y la selección de 11/11 de ruina y censo.
- [WebGPU físico](performance/astra-pressure-last-center.json). `tools/guardian/audit-astra-encounter.mjs` con QA_WAVE_CENTERS=1, QA_WAVE_COLLAPSE=both, QA_RETREAT_THREADS=1, QA_LOSE_DRAW=1 y QA_OUTPUT nuevo. Continuar a 155,60 s, pérdida antes del primer impacto, sustituto con tres cuerpos, golpes del 64 y 66, ruinas a 159,55 y 167,15 s. Quedan dos, dos y un golpe sin gastar. RaidEnded a 171,09 s, cero vinculaciones finales y cero errores GPU. Hubo un intervalo de 4,03 s durante la prueba con sustitución y carga CPU concurrente. Esta prueba funcional no certifica cadencia.
- **Abierto**. A 7π/8 el 65 golpea segundo en nativo y el 64 en la referencia. La traza nativa sitúa al 64 bloqueado en (−13,426, 3,522) mientras el 65 alcanza su posición. La referencia mueve al 64 hacia un punto distinto. Queda determinar si existe un corredor seguro alternativo, además de probar la pérdida en plena mutación y la siguiente oleada cuando solo sobrevive un centro distinto del fundacional. La prueba física corresponde al primer encuadre.

### W17. Censo físico de una oleada regional

- **Rechazo reproducido**. Gran Río, tres animales y ningún trabajador en movimiento. El compromiso de la propuesta de marcha devolvía −2 en bucle al interpretar la presencia de varios cuerpos como una huida civil. También se reprodujo con el trabajador en casa y la Empalizada comprada. El golpe ya distinguía quiénes eran los demás cuerpos mediante `liveAnimalWaveBody`. La marcha comparte esa prueba de identidad y cardinalidad. Un cuerpo adicional fuera del censo sigue sujeto a las validaciones de Home.
- **Alcance**. En los seis biomas se compara el efecto con Game sin cultivos vivos. Para el Cañón se usan las coordenadas del valle del guardado y su cámara. En la variante con trabajador se avanza el plan al día seis y se verifica el estado guardado completo a los 452 s. Es un montaje de prueba con un pago real, no seis días jugados en continuo.
- **Dos motores y distribución**. En Node, con pasos de 0,1 s en lotes de ocho, standalone y pthread con memoria compartida produjeron exactamente los mismos ocho impactos, tres salidas y fin a los 489,44 s. Vite Worker conservó los SHA-256 de ambos módulos de [la evidencia](performance/astra-pressure-regional.json). La solicitud de hilos en el navegador por sí sola no certifica el runtime.
- **NVIDIA**. `tools/guardian/audit-astra-encounter.mjs`, QA_RIVER_CENTER=1, QA_RETREAT_THREADS=1, QA_OUTPUT nuevo, sin pérdida y con QA_LOSE_DRAW=1. Al abrir se ven los cuerpos 22 y 23 en marcha y el 24 golpeando, todos con edad cero. Ambos recorridos completos (el segundo con diagnóstico de cancelaciones) coinciden en los ocho impactos y RaidEnded a 489,24 s con reloj normal. No se comparan identificadores de eventos del tutorial contra el control de Node. No se certifica cadencia.
- **Corte independiente abierto**. En un primer intento con sustitución al arranque, el avance de los 466,80 s falló durante la cancelación de la retirada. No consta una segunda pérdida de dispositivo. El mismo error se reproduce en CPU retirando la preparación cuando los tres cuerpos tienen solicitudes de salida y ninguno tiene aún un programa adquirido. La petición 38 del actor 23 sigue a la misma hora, pero la recuperación exige al menos una ejecución o una prueba de inmovilidad que no reconoce ese conjunto. Tampoco se integra el prototipo de desvío de W16, que cambiaba otras partidas y en una de ellas impedía el derrumbe.
- **Regresión instalada**. 157/157 entre native-animal-finished-strikes, native-farm-raid-flight-source, native-great-river-palisade-attack, native-pressure-wave-admission, native-center-ruin-moving-gates y native-route-control. Incluye las tres variantes de paso de la oleada de 26.

### W18. Recuperar una oleada cuando todas las salidas siguen pendientes

- Gran Río, t = 466,80 s. Los tres cuerpos se mantienen inmóviles sin un programa adquirido mientras esperan sus salidas. Se acepta ese estado si el censo físico está completo, cada solicitud de retirada es vigente y cada destino corresponde a la salida del animal. Se rechazan el cuerpo omitido, el extremo alterado y el primer dibujo sin la prueba de las poses. El caso con golpe todavía adquirido conserva su validación anterior.
- La preparación del sustituto podía instalar la marcha antes de que terminase de admitirse el ataque anterior del mismo animal. Ahora comparte la espera de los clips pendientes con la preparación ordinaria. La prueba retiene el ataque y comprueba el orden ataque, marcha, carrera, así como la invalidez de una posición desplazada.
- **Dos fallos de entrada distintos**. Con Draw determinista y sin pérdida, el plazo real cancela la preparación, se vuelve a presentar la misma petición y se consume una vez el paso de 50 ms. Hay tres retiradas y un RaidEnded. Con pérdida física inducida en NVIDIA, el nuevo Draw acredita las tres poses en su primer cuadro y la petición 38 se readmite a la misma hora con otro ticket. Coinciden con el control intacto los ocho golpes y RaidEnded a 489,24 s. [Evidencia](performance/astra-pressure-departures.json). Ejecutar audit-astra-encounter con QA_RIVER_CENTER=1 y QA_LOSE_DEPARTURES=1. La retención deliberada solo afecta a la primera preparación de salida original. No se atribuye al primer fallo de W17 una segunda pérdida de dispositivo sin evidencia.
- **Controles**. 7/7 dirigidos en native-animal-crop-cohort-control, 231/231 en la selección de autoridad, Surface, rutas, Worker, roster, portón y escudo, y compilación Worker. La selección de 200 incluida en los 231 se repitió aparte. En el commit anterior fallaban 13 pruebas de roster con animales sin radio, oleadas sin filas de plan o estado incompleto. Se corrigieron los datos de las pruebas con radios de catálogo, sin retirar las comprobaciones de admisión. Mismos WASM de W17. Sigue pendiente el desvío de W16.

### W19 y W20. Pérdida de destino durante una oleada

W19 sigue abierto. En la variante de W16 con ángulo 7π/8 los dos destinos están separados 3,17 m, con radios que suman 2,20 m. La colisión predicha está en el trayecto. Seis alternativas descartadas no demuestran que sea imposible llegar. La prueba que amplió los desvíos cambió también la asignación inicial y rompió el derrumbe de la otra orientación. No se instaló.

**W20. Censo en el instante del derrumbe**. El primer centro podía perder su polígono con un animal detenido fuera de los programas de marcha, golpe o retirada. Ahora la espera se acredita con el cuerpo nativo, el origen de la oleada, la salida, la cuota y la pose. Cuando se revoca una aproximación, la última pose puede ser del subpaso anterior al impacto. Surface coteja el motivo y la cuota con Game y Draw coteja los cuerpos contra su propio registro. Un golpe ya adquirido que llega tarde consume una sola unidad. El animal puede volver a elegir el otro centro igual que el autor del derrumbe si encuentra plaza. Se conserva la lectura de fallos antiguos sin identidad cuando todavía se puede demostrar el ataque activo.

**Prueba reproducible**. En `tests/native-pressure-wave-admission.test.js`, patrón `a stopped animal waits`, se avanza el plan al día 100, se retiran los cultivos de la prueba, se compra el centro por 800 con capital de prueba y se deja el primero con 140 de vida. No se jugaron cien días. Se contrasta el guardado entero antes del nacimiento con `tests/fixtures/savanna-pressure-wait.json.gz`. El 70 vuelve a obtener reserva sin perder sus cuatro golpes y el 66 pierde un golpe sobre el primer centro. El test rechaza cambiar cuerpo, actor, cuota, posición, instante o causa. El control de Draw también rechaza omitir al que espera. En Node, ocho pasos de 0,1 s por lote produjeron exactamente la misma secuencia en standalone y pthread hasta 56,52 s. El paquete Worker conserva ambos hashes. La selección de cuatro suites pasó 106/106 antes de extender el origen a la pose de una aproximación revocada. Se repitieron después el caso de once, los dos motores y la compilación.

**WebGPU**. Ejecutar `tools/guardian/audit-astra-encounter.mjs` con `QA_WAVE_WAIT=1`, `QA_RETREAT_THREADS=1` y `QA_OUTPUT` nuevo. El arnés usa Continuar y la vista de navegación del caso CPU (ojo 1,19 hacia 0,0). El parámetro de hilos no certifica el runtime del navegador. [Trazas y hashes](performance/astra-pressure-wait.json). Dos ejecuciones en GTX 1660, la segunda con el arnés del repositorio, coinciden en la traza de 21 impactos, dos fallos, dos ruinas, once retiradas y RaidEnded a 55,298 s. Cero relojes animales residuales y cero errores GPU. Hubo carga concurrente de CPU. No se califica cadencia.

**Límites**. El tiempo y el reparto de impactos difieren entre perfiles. El control de Game sin adquisición nativa derriba el primer centro con el 66 y termina a los 68,54 s. Con otro encuadre del menú, el 69 no encontró un sucesor tras fallar su ataque. El caso de 26 reveló la misma falta de espera tras terminar un golpe y la retención de dos relojes de aproximaciones revocadas. Se mantienen abiertos estos casos y la prueba de pérdida de Draw durante la espera. La ejecución de W20 no acredita todos los órdenes de admisión.

### W21. Espera del dueño de un golpe y reasignación de plaza

**Antes**. El animal que terminaba un golpe tras perder su primer centro pedía otro destino inmediatamente. Si estaba ocupado, la autoridad interrumpía la partida. Si acababa obteniendo una reserva, Draw podía rechazarla por tardar más de 21 ms en llegar. En el derrumbe, dos aproximaciones revocadas conservaban relojes antiguos. La segunda oleada solo podía nacer para retirarse si encontraba exactamente un centro arruinado.

**Ahora**. `selectStrikeSuccessor` comparte entre cultivos y centros la espera por revisión de reservas, identidad de golpe y plazo de reintento. El cuerpo queda parado en la última pose. El golpe ya terminado debe pertenecer al mismo actor, cuerpo y turno para aceptar el relevo diferido. El motor distingue el derrumbe de la retirada ya completada del polígono. Acepta cualquier número positivo de centros arruinados al retirarse sin objetivos, con el mismo veto ante un blanco vivo. El Host solo deja de exigir un reloj revocado cuando se acredita el cuerpo en espera o la solicitud que lo reemplaza. Continúa rechazando una búsqueda estática fallida sin competidor acreditado.

**Prueba de dos oleadas**. En `tests/native-pressure-wave-admission.test.js`, el campo de 26 animales compra otro centro y pierde ambos. Las dos ejecuciones en Node con los WASM standalone y pthread, ocho pasos de 0,1 s por lote y conservación explícita del resto, coinciden en 13 impactos, tres fallos, dos ruinas, 26 retiradas y un RaidEnded a 3676,90 s. El segundo grupo sale con sus diez presupuestos originales. El control adverso conserva indebidamente el reloj del cuerpo detenido y el Host rechaza la entrega. La selección de cuatro suites dio 107/108. Falló la comparación de un guardado antiguo sin `poseAt`. El caso repetido coteja ahora también el recorrido desde los dos archivos antiguos sin modificarlos y verifica por separado el subpaso de la pose nueva. Ese caso y el negativo del reloj pasaron individualmente.

**NVIDIA**. [Pruebas, trazas y hashes de los dos motores](performance/astra-pressure-retarget.json). Usar el arnés de W20 con `QA_FREE_CAMERA=1` para dejar la vista del menú o con `QA_NEAR_CAMERA=1` para reproducir el encuadre cercano por el canal de navegación. La vista del menú dio dos formaciones distintas según la cámara aplicada al nacimiento. En la cercana, el animal 69 falla en 12,758 s y sale al segundo centro en 24,458 s con su cuerpo 6. La primera verificación terminó la incursión y falló al exigir once relojes simultáneos. El máximo eran nueve. El arnés distingue ahora rutas activas de mallas visibles. En la repetición con el encuadre fijado, el envío 69 contiene los once modelos a 0,208 s, con cuatro relojes de ruta. Ambos recorridos cercanos tienen la misma secuencia de 20 impactos, dos fallos, dos ruinas, once retiradas y RaidEnded a 42,208 s. Cada actor conserva cuerpo, edades iniciales cero y saldo de golpes. Ningún reloj animal al terminar ni errores GPU. La otra formación terminó en 55,298 s. No se califica cadencia con carga concurrente.

**Límites**. La partida de 26 es una prueba de autoridad con Host determinista y dos motores. Las ejecuciones físicas usan el guardado de once de W20. Siguen abiertos el relevo de Draw durante la espera, la elección de ruta de W19 y la combinación de cultivos elegibles y objetivos estructurales. La compilación Worker cotejada corresponde al cambio de oleadas anterior al refuerzo independiente del validador de recuperación.

### W21. Pausa y recuperación durante la preparación

Una pausa puede invalidar la preparación antes de recibir su respuesta. Si ya se reanudó, el avance vuelve a solicitarla solo con el mismo origen, los dos canales vigentes y sin retirada ni pérdida en curso. El reintento por plazo agotado sigue limitado por separado. `tests/native-wave-pause.test.js` retiene la primera respuesta y acredita una sola décima consumida, con el mismo actor, cuerpo, destino y solicitud.

El control de pérdida antes del primer READY del rinoceronte seguía agotando el plazo incluso a solas. El corte de avance coincide ahora con el nacimiento a 3709,15 s. Enviar el reloj actual como prueba alterada suponía enviar la hora correcta a un consumidor ausente. La prueba exige la coincidencia y altera el instante en un subpaso. Apareció además una laguna de validación real. Al copiar un grupo de recuperación de oleada se compara ahora la frontera que declara con la adquirida, aunque coincidan los tiempos. Se rechazan el ticket cancelado 3 y la sustitución del cuerpo. El sustituto retoma la frontera 2, adquiere el ticket 5 y presenta el cuerpo 2 a edad cero, seguido de un solo impacto `attack-9828`. Selección Node de pausa, pérdida, recuperación y reintentos en `native-animal-crop-cohort-control.test.mjs` y `native-wave-pause.test.js` con 14/14 ejecutadas. Sin nueva medición de cadencia.

### W22. Origen de la oleada activa

**Historial acotado**. Una partida larga con 75 cultivos expulsaba del historial el nacimiento 9592 cuando aún quedaban cuerpos activos. La reserva de aproximación al derrumbe buscaba además solo el nacimiento de la primera oleada. Game conserva ahora el origen del grupo actual al expulsarlo de los 200 eventos públicos y lo libera al entrar el siguiente. `pressureWaveBirth` contrasta el grupo con el plan, sus cuotas originales, perfiles de daño, orden de identidades y coordenadas. Lo usan partida activa, guardado y preparación de la revocación en el motor. Los guardados con el hecho aún en el historial usan directamente ese hecho. La partida anterior que ya hubiera perdido el hecho sin conservar una copia no aporta evidencia para reconstruirlo.

**Regresión**. En `tests/native-pressure-wave-admission.test.js`, la prueba `wave origin survives public event rotation` lee el guardado real de dos centros con un golpe adquirido. Tras 215 eventos añadidos conserva los 200 últimos, escribe y vuelve a leer y llega al mismo fin de incursión con los mismos actores, destinos y tiempos de golpe. Los eventos sintéticos consumen números de secuencia. Se rechazan origen doble, cuota inflada, cambio de perfil, identidad, orden, hora futura, secuencia futura, otra oleada y desplazamientos de entrada o salida. Node 20 pasó 29 pruebas de presión y pausa y ocho dirigidas de oleadas, recarga y pérdida de Draw. Esta entrega no altera WASM y no certifica por sí sola el recorrido mixto.

### W22. Ataque a los centros con cultivos aún vivos

La suma del daño potencial de toda la oleada impedía atacar un centro mientras quedara un cultivo elegible, incluso si otros animales tenían ocupada la cosecha. La admisión usa el centro elegido y el estado del grupo. La predicción de derrumbe contabiliza los ataques adquiridos cuyo impacto vence en el subpaso. Tras la pérdida del primer centro la selección ya puede usar el superviviente. Un animal ausente no condiciona la segunda caída. Se mantiene la comprobación de ausencia nativa.

En el relevo de una aproximación revocada a espera, Wild Engine retira el golpe anterior del mismo dueño solo tras insertar la espera. Draw retira la misma referencia. El causante del derrumbe conserva su comprobante. Cuando una espera termina en retirada, queda constancia del cultivo perdido o del corte del centro. Para validar las cargas gastadas después de rotar los eventos se conserva por animal el prefijo de impactos agrícolas expulsados, contrastado con sus identificadores. Se computa una carga por golpe central, aunque afecte a varias plantas. Este resumen no conserva por sí solo todos los hechos antiguos de derrumbe o pérdida.

- Node 20, `tests/native-pressure-wave-admission.test.js`, `a mixed wave transfers`. Capital, calendario hasta el día 79, existencias tras calcular la presión y vida inicial del fundador controlados. La compra del segundo centro por 800 se hizo con las 75 plantas vivas. El primer daño estructural de un atacante que ya golpeó un cultivo llegó con 18 plantas vivas. Dos centros caídos, 16 + 10 animales, 65 aciertos, dos fallos, 26 salidas únicas y un fin a 3874,80 s. Rechazo de alteraciones en el origen de la espera y del último golpe agrícola. El negativo `a revoked strike clock` vuelve a incluir el golpe previo del mismo cuerpo en el paquete de ruina y exige rechazo del Host antes de la adquisición.
- Dos ejecuciones diagnósticas con los WASM instalados, mismo escenario con plantas restituidas tras la compra. Los 96 hechos seleccionados coinciden, incluidos tiempos, objetivos y cuotas de retirada. Huellas y alcance en [el registro](performance/astra-pressure-mixed.json). Selección de presión y pausa 29/29, prueba mixta 1/1, selección de continuidad y pérdida 18/18. El build WebGPU Worker conserva las dos huellas. Los módulos de pthread no cambiaron.
- En Edge WebGPU físico con GTX 1660 se contrastó por separado la partida de 11 animales desde Continuar, con la planta más alejada viva. La captura privada usa el guardado generado durante la compra y el verificador de oleadas con control del impacto agrícola. `QA_WAVE_MIXED=1` en `tools/guardian/audit-astra-encounter.mjs` reproduce la entrada a partir de `savanna-pressure-wait`, cuyo único dato distinto era el campo `alive` de esa planta. Hubo 11 mallas visibles en el mismo envío, 23 golpes iniciados a edad cero, dos derrumbes y ningún reloj animal al final. Dos 404 de favicon. Sin medición aislada de rendimiento ni certificación física del caso de 26.

**Pendiente W23**. Si se reduce también a 140 la vida del segundo centro del escenario de 75 plantas, cae cuando aún hay cultivos. El siguiente objetivo elegido es una planta y la continuación de centro la rechaza. Una sonda privada llega después al rechazo de la ruina con programas agrícolas adquiridos. El recorrido sigue abierto.

### W23. Del centro derribado a un cultivo durante la misma oleada

Al bajar a 140 la vida inicial del segundo centro en la prueba anterior, Game rechazaba la sucesión porque esperaba otro centro. Ahora el planificador agrícola usa el cuerpo que terminó el golpe y un centro de referencia operativo. `lostStrikeCenter` comprueba la caída anterior tanto al buscar otro centro como al buscar una planta. Durante el derrumbe el centro aún puede tener vida positiva. Tras retirar la geometría se exige vida cero y el mismo cuerpo registrado en la oleada.

El derrumbe conserva las aproximaciones y los golpes de cultivo con su reserva y su centro de referencia vigentes. Los ataques previos se comprueban contra el cuerpo, la pose, el objetivo y el impacto. Cuando ya no quedan objetivos, un animal que gastó parte de su cuota en cultivos puede retirarse si los hechos de la oleada justifican esa cuota. Se mantiene la exclusión de cambios de escudo y de barreras con movimiento pendiente en este corte.

- `tests/native-pressure-wave-admission.test.js`, caso `a center falls during leased crop routes`. Mismo montaje controlado de W22, con compra del segundo centro mientras las 75 plantas siguen vivas. Se comprueba que al derrumbarse ese centro hay aproximaciones y golpes contra plantas, que el atacante obtiene otra ruta al cultivo con el mismo cuerpo y que se rechazan alteraciones de hora, ataque, coordenadas y referencia de centro. Ambas variantes de vida inicial completaron dos oleadas, incluidas las 26 salidas únicas y la conservación de las cuotas.
- En la réplica de diagnóstico había 17 plantas vivas al retirar la primera geometría. El búfalo 5419, cuerpo 2, pasó de la asignación 197 contra el centro 5417 a la 230 hacia la planta 4401. Perdió el cultivo por competencia antes de llegar. La prueba acredita la adquisición y la espera, no un golpe sobre esa planta. Ambos motores coincidieron en los 86 hechos seleccionados. Se registraron 55 aciertos, 2 fallos, 2 derrumbes y un fin a 3825,60 s. [Comparación de las dos ejecuciones y huellas del paquete](performance/astra-pressure-return-to-crop.json).
- Controles finales con Node 20 y WASM standalone. Presión y pausa 29/29, derrumbe y recuperación de Draw 17/17, las dos oleadas mixtas 2/2. Vite WebGPU Worker empaquetado. El módulo JS de pthread incorpora el argumento del centro de referencia. El archivo auxiliar del trabajador no cambió.
- Límites de la evidencia. No hay validación en GPU física para las 75 plantas. La finalización de un golpe agrícola en el subpaso exacto de la ruina tiene una comprobación aislada en Draw con 7/7 controles. Sigue pendiente provocar esa coincidencia con el Host completo y pérdida de dispositivo, así como el caso en que desaparece el propio centro de referencia de las rutas agrícolas activas.

### W24 · La referencia de carrera no es el destino

En 8b8154ef8, al aplicar el primer golpe estructural a 3652,42 s, el animal 5426 perdió en JS la referencia del centro 2 mientras avanzaba al cultivo 4647. El selector tomaba el primer centro operativo, que ya era el 5417. Conservarla solo en JS dejó visible el segundo rechazo, en la comprobación de la trayectoria de WASM a 3654,30 s.

La asignación existente conserva el centro que fijó el paso de carrera a marcha a 25 m. La retirada del polígono no revoca la reserva del cultivo. Se cotejan identidad del animal y cuerpo, centro registrado, posición y destino. La siguiente petición se resuelve con los sitios operativos. Un cuerpo parado por la pérdida de un centro puede buscar también un cultivo. Draw sigue exigiendo la misma pose, una reserva nueva, y que ni el sitio ni el destino sean el centro perdido.

La misma prueba detectó un fallo al justificar la cuota gastada. El búfalo destruyó la planta 4658 en 3654,32 s y el ataque 9847 del rinoceronte terminó en vacío 0,40 s después. Game descontaba el intento, pero al caer el último centro faltaba en la comprobación de gasto. El fallo ahora identifica al animal y el hecho que retiró el cultivo durante el golpe. Cuando rota el historial de 200 eventos, se conserva por participante el recuento y el último hecho agrícola de cada tipo. Se mantienen los campos anteriores para guardados sin ese detalle.

- Prueba reproducible en `tests/native-pressure-wave-admission.test.js`, filtro `keeps its pacing`. Capital, calendario, vida del fundador y existencias controlados. La compra de 800 en (83,16) se ejecuta con 75 cultivos presentes. En la primera ruina, a 3655,62 s, tres recorridos conservaban el centro 2 y un golpe usaba el 5417. Se rechazan coordenadas, centro y causa falsos, también después de rotar el historial. Dos oleadas, 16 y 10 animales, cuotas conciliadas y 26 salidas únicas.
- [Comparación Node 20 con Host determinista y huellas del paquete WebGPU Worker](performance/astra-pressure-pace.json). Standalone y pthread coincidieron en 105 hechos seleccionados, 72 impactos, cuatro fallos, dos ruinas, 26 retiradas y un fin a 3716,40 s. El empaquetado incluye los dos WASM medidos. Presión y pausa 29/29, focal y rotación 2/2. Selección ampliada 20/20 iniciada antes del último cambio de retención de fallos agrícolas. No se midió cadencia ni se verificó este montaje en GPU física.
- Comprobación adicional de Terra sobre W23 en CPU. Con una duración artificial del derrumbe de 3,74 s, la pérdida tras el primer envío coincidente con el golpe 9835 conservó cuatro programas y cuatro cuerpos estacionarios. Se rechazaron dos cuadros alterados antes del primer cuadro válido. Llegó a la segunda ruina y al fin a 3825,60 s. Quedan fuera el corte anterior al envío y el dispositivo físico.
- Pendientes comprobados. El guardado v4 a 3655,80 s se acepta, pero al volver a declarar las rutas sustituye tres centros 2 por 5417. El primer desfase de impacto se observa en otro animal, con solicitud pendiente. El ataque 9874 se resuelve 0,10 s antes y la incursión termina 0,90 s antes. La inversión artificial de las estructuras de W23 permitió detectar el golpe 9605 que salió del historial y el relevo de un centro hacia una planta. Tras ambos arreglos queda el rechazo -2 de retirada del animal 5431 a 3820,60 s en ese diagnóstico. No se ha acreditado la inversión como orden de compra jugable.

### W25 · Una sola trayectoria por cuerpo al recargar durante y después del derrumbe

Sobre `26e3b2aa6`, la recarga de W24 a 3655,80 s cambiaba el centro de referencia de tres recorridos adquiridos. Restaurar esos centros dejó intacto el desfase de 0,90 s. En el recorrido continuo, tras retirar la huella a 3655,62 s, la ejecución conservaba la certificación de la trayectoria de 5428 hacia el cultivo 4667. Su sello inicial ya era anterior al cambio. Al reservar la salida de 5423, el motor comprobaba la trayectoria y además trataba al mismo 5428 como un disco fijo. Este segundo obstáculo ficticio provocaba un desvío inmediato. Al cargar, el sello era reciente y solo se detectaba el cruce previsto a 3655,86646 s.

Ahora la comprobación de reservas usa la certificación vigente del mundo en ejecución para las rutas que sobrevivieron a una mutación validada. Mantiene el enlace del cuerpo, la posición exacta y el cálculo de separación en todo el recorrido. Los cuerpos detenidos conservan su espacio. Sigue siendo obligatorio verificar el sello individual al iniciar la ejecución. El golpe 9874 llega a 3659,26 s y la incursión acaba a 3715,50 s en los tres recorridos. Cambió el continuo anterior, que terminaba a 3716,40 s.

Cuando coexisten referencias distintas, el formato de oleada 5 guarda el centro original de cada cultivo y lo contrasta con el del acercamiento lógico. El resto sigue escribiendo el formato anterior. Los dos guardados nuevos rechazan una referencia omitida, otro cultivo, coordenadas alteradas o la sustitución conjunta por otro centro real. El lector sigue aceptando el guardado 4 de W24, que carece del dato histórico para reconstruir siempre esa referencia. Al recargar durante la caída, un golpe ya iniciado al que un compañero le destruye el cultivo usa la misma prueba de pérdida que en continuo y termina en vacío una sola vez.

- La prueba `keeps its pacing` en `tests/native-pressure-wave-admission.test.js` usa la compra y el escenario controlado de W24. Compara los hechos y sus instantes hasta el final desde dos guardados reales del ensayo. Los 47 hechos a partir de 3652,60 s y los 43 a partir de 3655,80 s coinciden también entre standalone y pthread, incluidos los fallos. [Trazas y hashes del paquete](performance/astra-pressure-pace-reload.json).
- Prueba dirigida 1/1 y selección de presión, pausa, reservas y mutaciones estáticas, de terreno y decoración 92/92. El WASM standalone instalado coincide con la compilación privada. Vite WebGPU Worker empaquetó los dos WASM con sus hashes. Prueba de CPU y Draw determinista. Sigue pendiente el recorrido físico de este conjunto, junto al caso de orden invertido de W24.
- Terra repitió el contraste independiente de W23 con la duración artificial de 3,74 s. A 3650,56 s coincidieron la ruina y el ataque 9835. Tras la pérdida de Draw, el sustituto conservó cuatro programas y cuatro golpes terminados. El tercer cuadro fue el primero válido tras dos negativos deliberados. A 3825,60 s terminó la incursión con ambos centros en ruinas.

### W26 · Golpes de una misma oleada fuera del historial visible

En el contraste de W23 con el orden de las dos estructuras invertido, el facóquero 5426 gastó un golpe en el centro 5417 y otro en la planta 4391. Al caer el centro 2 a los 3930,32 s, los 200 eventos visibles ya no contenían el primer daño. El control de aproximaciones contaba un golpe de los dos y rechazaba al grupo. Se reproduce en `726ac3faf`.

Game conserva por animal el número y el último contacto estructural descartado junto a las pruebas agrícolas de la misma oleada. `waveStructureContact` coteja el daño y el golpe lógico consecutivos, tanto en el historial visible como al retirar el primero de los dos. La retirada vuelve a contrastar el total y la última acción. No cambia la cuota, la prioridad de los centros ni el tamaño del historial.

- Prueba reproducible `a structural hit outside the journal` en `tests/native-pressure-wave-admission.test.js`. Compra del segundo centro, 75 cultivos, dos centros con 140 puntos de vida, orden invertido deliberadamente. Comprueba también el instante con el daño ya descartado y el golpe todavía visible, las referencias alteradas, 26 salidas únicas, el saldo y un solo fin. Es un contraste de orden, sin exigir que ambos órdenes elijan idénticos objetivos.
- Terra comparó en CPU ambos WASM instalados de W25 sobre la candidata JS. Coincidieron 93 eventos seleccionados completos, incluidas las ruinas a 3668,72 y 3933,52 s y el final a 3965,60 s. SHA-256 del JSON compacto de esos eventos `73de0c9569e960650f322e2363d52adf2f92232bbf5c0060a5f1bf60df41ad69`. Se gastaron 58 impactos y 2 fallos de los 139 golpes disponibles. Quedaron 79. Se compararon además las 26 desapariciones con sus tiempos. La prueba integrada 1/1 refuerza el cotejo del evento aún visible y confirma los mismos 60 ataques resueltos y final a 3965,60 s.
- Selección de presión, pausas, reservas y mutaciones 92/92 y build WebGPU Worker con los mismos dos hashes de W25. El contraste usa Draw determinista. Quedan fuera la GPU física y la caducidad de pruebas de fallos sobre centros. En W25 el cambio aislado de centro se rechaza. Si se alteran coherentemente las dos copias del identificador y coordenadas del centro de carrera, Terra consiguió llegar a la adquisición con la referencia sustituida. No se demostró divergencia de posición en esa prueba.

### W27 · Salida transitable y reanudación tras perder una reserva

- En la partida de presión del día 100 con tres plantas, el animal 72 perdía su aproximación al centro aún válido al detenerse otro cuerpo. El motor lo enviaba a la planificación antigua sin una ruta ejecutable. El 74 podía seguir esperando después de 2074 s por una esquina sumergida de su rectángulo, fuera de su radio. En el otro encuadre se ofrecía a una hiena una salida con agua dentro de su huella. Los dos problemas requerían correcciones distintas.
- Wild Engine comprueba el disco barrido contra la curva de nivel de cada triángulo del terreno. Conserva el umbral de agua y distingue terreno ausente. El selector de entrada usa la misma prueba física para el trayecto de salida, incluida la comprobación al cargar regiones pendientes. Los controles cubren un punto seco con una esquina mojada, dos extremos secos con agua entre ellos en ambos sentidos, la salida mojada de la hiena y la falta de terreno residente.
- Una aproximación a un centro todavía disponible sigue la misma solicitud de ruta sucesora que una aproximación a cultivo interrumpida por una reserva. Se comprueba el propósito junto con cuerpo, destino, reserva, reloj y generación. Tras el derrumbe se recoge la pose antes del turno del siguiente animal. Se mantiene la retirada cuando el destino ha dejado de existir.
- En `tests/native-pressure-wave-admission.test.js`, las vistas 6π/8 y 7π/8 del guardado `savanna-pressure-wait` tienen que terminar con las once salidas, dos ruinas y un fin. Se comprueban origen, fase y dirección de la nueva ruta, y rechazo de propósito, generación o cuerpo falsos. Terra comprobó además en Draw el rechazo de la generación 4 en lugar de la 3 y el paso válido de la generación 3 a la 6 del cuerpo 9, de 50,32 a 51,60 s. Una petición cambiada a portón falló al validar su estructura. Eso no prueba un portón íntegro.
- La comparación de Terra de la vista 6π/8 sobre los dos WASM instalados y la candidata JS dio 63 eventos seleccionados idénticos al omitir el identificador aleatorio de autoridad. SHA-256 del JSON compacto `912988bc94ee83821eea8321e87e664e078b90de9bd530b667cf1ec3071bce02`. Se registraron 23 impactos, 3 fallos, derrumbes a 53,52 y 85,42 s, once retiradas, `RaidEnded` a 102,62 s y cierre del lote a 103,10 s. Coincidieron por separado las once desapariciones. Es una prueba de CPU con Draw determinista. Las dos vistas convergen en la misma disposición válida.
- Sigue abierta la divergencia W19 de tres animales. El 64 adquiere la solicitud 11 a 173,06 s antes de que el 65 golpee a 173,12 s. El control exige la retirada de la asignación adquirida, su pose y su impacto causal. En la referencia el segundo centro lo golpea el 64.
- Selección de orilla y derrumbes 5/5. Regresión de reservas, presión y mutaciones 92/92. En la selección de entrada 94/98, los cuatro fallos de serialización se reprodujeron también en 6c32b5491. Tras corregir el plan nocturno del entorno de prueba en cfb8e1fe7 pasaron los 7/7 de cámara sobre ambas versiones. Build WebGPU Worker con los mismos SHA-256 instalados de standalone `990529a6176c688457dba520852f35301be8f58018a1d684a76bd6ccfa7c26b7` y pthread `c6b1832e773f67855e8d76ffb2c9414332f6f7271da939520ae972269af8f07a`. Queda pendiente el contraste físico de esta orilla.

### W28 · El centro de carrera se contrasta con las reservas al caer el edificio

En W25 se podía cambiar a la vez el centro físico de una ruta y la copia lógica de su identificador. Ambas procedían del mismo movimiento nativo. Terra reprodujo la adquisición del centro sustituido, sin acreditar una divergencia de posición.

Game registra en el golpe que inicia el derrumbe del centro de carrera qué animales conservaban un cultivo, cuál y con qué saldo. La comprobación de guardado y recarga reconstruye el primer centro perdido durante esa reserva. Un nuevo golpe cambia el saldo y una nueva planta cambia el destino. Cuando el impacto sale del historial, se conserva como máximo un resumen por miembro de la oleada. Se retira de la autoridad la copia del identificador desde el movimiento en el momento de guardar. La versión 6 de `cropWave` exige el contraste de la reserva con la adquisición. Las versiones anteriores siguen siendo legibles.

- En `tests/native-pressure-wave-admission.test.js`, selección `keeps its pacing`, la partida continua y las dos recargas a 3652,60 y 3655,80 s conservan la misma secuencia posterior de impactos, fallos, derrumbes, retiradas y fin con sus tiempos. La prueba rechaza tanto el centro falso como la sustitución coordinada de W25. Se fuerza la salida del evento con 201 entradas, se verifica el mismo conjunto de reservas heredadas y se rechaza una secuencia futura en el resumen.
- Terra arrancó los dos guardados originales v5 y volvió a obtener un checkpoint disponible al mismo reloj, manteniendo el orden pendiente y el centro del 5426 en 2. El 5429 conserva el 2 en el primero y el 5417 en el segundo. Los registros antiguos sin reservas de derrumbe siguen en v5. No se pueden autenticar retrospectivamente ni se pretende detectar una reescritura completa de los hechos de una partida.
- 1/1 recorrido de presión y recargas, 92/92 de presión, pausas, reservas y mutaciones. El empaquetado WebGPU Worker conserva los dos hashes de W27. No se instalaron los ensayos privados de modificación del recorrido. W19 sigue abierto. Al priorizar las nuevas solicitudes pendientes en una copia se recupera el tercer punto seleccionado por Game, pero el encuentro con el cuerpo 66 aún retrasa la llegada. Permitir cualquier desvío de un cruce futuro cambia incluso el primer golpe y rompe la otra vista del derrumbe.
- Control adicional de W27 con Draw determinista. A 51,60 s el sustituto recupera seis miembros, el 72 pendiente con la misma pose y el 74 en espera. Tras rechazar cuadros incompletos acepta el tercero y llega a `RaidEnded` a 102,62 s. La adulteración específica de la pose no se ejecutó. No se acredita GPU física en este control.

El control negativo con un guardado original v5 confirma el límite de compatibilidad. Al sustituir ambas referencias del animal 5426, la autoridad concedió el movimiento 26 con el centro 5417 a 3655,80 s. El formato v5 carece del registro de reservas durante el derrumbe. La prueba de rechazo de la misma sustitución corresponde a v6.

### W29 · El primer dibujo acredita también los cuerpos sin concesión

- Antes de este cambio Terra alteró en CPU el mensaje de recuperación que recibe el Host. A los 51,60 s el actor 72 pendiente sumó un metro en X. El cuadro pasó y el error apareció al pedir la siguiente ruta. El test de la oleada viva también reprodujo la aceptación indebida. La reproducción no prueba que ese metro llegase a verse en pantalla.
- La recuperación coteja ahora las poses pendientes y en espera aunque convivan con programas de marcha y ataque adquiridos. Se usa el mismo validador del grupo. Solo la comprobación de la proyección sin los relojes omite exigir miembros activos. La admisión conserva identidad, exclusividad y límites del mundo completo. Surface prepara las poses pendientes sin cambiar el clip de un ataque guardado y comprueba su dibujo junto con quienes ya acabaron. El Host solo exige cero programas de movimiento si todo el grupo está parado.
- La alteración de la petición vuelve a probarse a 51,60 s y se rechaza antes de reactivar. Con la fuente correcta se rechazan cinco envíos incompletos o alterados y se admite el sexto. Se mantienen seis adquiridos, tres peticiones, un cuerpo en espera y otro con golpe terminado. La incursión acaba a los 102,62 s.
- [Recibo del Host y de dos pérdidas físicas en GTX 1660](performance/astra-pressure-mixed-loss.json). Con `QA_LOSE_WAVE_REQUEST=opening` o `retarget`, `QA_OUTPUT` nuevo y Node 20, ejecutar `tools/guardian/audit-astra-encounter.mjs`. En apertura, cuadro 1 a 0,108 s con un programa y diez pendientes. La petición de 65 conserva cuerpo 2 y pasa del ticket interrumpido 3 al 10. Durante el derrumbe, cuadro 1 a 49,008 s con cinco programas, 72 pendiente, cuatro en espera y 69 terminado. El censo es el de los vivos en la petición.
- La inspección del segundo sustituto llegó 1,885 s de pared después del evento de fin de incursión. Los 127,774 s desde el registro anterior incluyen las esperas y la inspección. No miden el primer píxel visible. Un intento anterior terminó sin acreditar el corte de 65,958 s porque la sonda salió al recibir el evento. Se conserva esa limitación. Queda por aislar el tiempo de publicación y de la cola de recuperación.
- Las pruebas de espera acotan tanto el tiempo lógico como los intentos, ya que el lote puede entregar un único subpaso. Se exige el envío real antes de provocar la pérdida posterior. La variante con una retirada pendiente quita solo la última concesión de un guardado con dos retiradas, una marcha y un ataque. Así conserva el orden de las dependencias. Se sigue comprobando también la versión de disco anterior.
- Pasaron 313/313 de Host, perfiles y recuperación, 19 controles de oleada y el recorrido de centro repetido por separado tras ajustar la selección del guardado. En este último, ataque 162 a los 147,42 s y marcha sucesora a 147,75 s en las tres variantes. WebGPU Worker empaquetado sin cambiar WASM. Queda una diferencia reproducida en otra captura privada, a 170,80 s. El ataque 187 cae en las tres a 171,62 s, pero al quitar la última concesión de retirada en la variante sintética el sucesor se registró a 319,95 en vez de 172,05. Pendiente aislar la espera y contrastar el mismo instante sin modificar el guardado. W19 y el objetivo ampliado siguen abiertos.

### W30 · Independencia entre autoridad y presentación para una partida online

**Estado abierto.** La comprobación de W29 publicada en `b0a271dcc` mejora el dibujo de un estado recuperado. No demuestra una autoridad sin cliente. Para cerrar la independencia hacen falta dos pruebas separadas.

1. Un único ejecutor de Game y Wild Engine debe resolver las mismas entradas y pasos sin conectar Draw, con presentación inmediata, lenta o perdida. Comparar por paso elecciones, propietarios físicos, cuotas, impactos, tiempos, saldo y estado guardable. Los identificadores de dispositivo son locales. El primer envío y la espera de texturas o clips no pueden decidir cuándo empieza un movimiento, si puede golpear o si la partida se puede guardar. La autoridad sí debe esperar información lógica necesaria, por ejemplo una prueba física del corredor.
2. El cliente debe poder presentar varias veces el intervalo confirmado y válido, interpolando poses con su reloj de presentación mientras no recibe más lógica. Mantener el límite de tiempo ejecutado, la validez de recursos, revocación, velocidad y pausa. Una vez agotado ese intervalo, retener la última pose válida. Medir por separado envíos, progreso de animación, latencia y cadencia en dispositivo físico con retrasos controlados. Repetir una imagen no prueba movimiento.

#### Control reproducible de partida sin consumidor

Desde la raíz, con Node 20, ejecutar [audit-astra-draw-dependency.mjs](../../tools/guardian/audit-astra-draw-dependency.mjs). El primer recorrido carga el WASM standalone y la autoridad con ciclo nativo, instantánea inicial, manifiesto de prueba y física sin bestias activas. No instala puertos de Draw. El segundo y el tercero usan el mismo motor y el Host de producción en CPU con una cola determinista. No se crea un dispositivo físico en ninguno. Se observan los actores, los tipos de evento y el tiempo a dos instantes. No es una comparación de partida completa.

| Entrada | Sin conectar Draw | Con el Host de prueba |
|---|---|---|
| Sabana, once animales, 0,10 s | Nace la incursión. El 64 elige el centro 2 | Misma muestra de los once |
| Mismo avance hasta 0,20 s | El 64 sigue en (1,163, 22,096) y permanece ahí incluso a 2 s. El productor no informa error | El 64 ya ocupa (0,968, 21,769) |
| Petición de marcha retenida 650 ms | No hay preparador conectado | El avance sigue pendiente. Tras liberarlo coincide con el control inmediato, concesión a 0,10 s |
| Gran Río, recarga a 452 s | El primer avance devuelve `Saved wave requires its acquired programs before advancing` | Readquiere 22, 23 y 24. Publica el corte con cero pasos y luego alcanza 452,10 s |

El productor de [intenciones](../../src/simulation/native-intent-production.js) no inicia la petición si carece de publicación coherente y preparación de recursos en ejecución. [El avance del Worker](../../src/simulation/advance-draw-clock-boundary.js) espera la admisión pendiente de la oleada. [La autoridad](../../src/simulation/simulation-authority.js) espera también presentaciones ya comprometidas antes de otros avances y exige readquirir los programas guardados. Suprimir las esperas sin separar la concesión lógica dejaría cuerpos inmóviles con el tiempo en marcha, como se observa arriba.

En sentido inverso pasaron seis casos de [remote-webgpu.test.js](../../tests/remote-webgpu.test.js) con Host determinista. Durante el bloqueo del pipeline se enviaron tres cuadros desde un paquete, dos repetidos. Otra prueba retuvo la muestra en 10,25 s aunque el tiempo confirmado llegara a 12 s. No acredita rendimiento físico ni autoriza extrapolar impactos.

**Orden de corrección.** Separar primero la concesión de movimiento y sus sucesores del acuse de representación, partiendo de esta oleada. La autoridad confirma cuerpo, ruta, reservas y época lógica. El cliente materializa la publicación en el instante válido correspondiente. Después aplicar el mismo contrato a restauración, mutaciones, comandos pendientes y recuperación. Conservar los controles negativos del cliente. Simular respuestas READY en un servidor u omitir controles no satisface el criterio.

Control adicional de W29 en CPU. El guardado privado de 170,80 s repitió el golpe 187 a 171,62 s y la retirada del dueño 69 a 171,95 s con y sin los ensayos previos y con observaciones periódicas. No reprodujo la espera hasta 319,95 s. La modificación sintética de la retirada de 65 no permite asignar una causa a aquel retraso.

## W31 · Primera ejecución nativa de oleadas sin Draw

[Pruebas reproducibles](../../tests/native-simulation-without-draw.test.js) con
`node --test tests/native-simulation-without-draw.test.js` en Node 20.19.
El cliente y el Worker de autoridad admiten `presentation: 'none'` explícito con
ciclo nativo. Una sesión creada así rechaza conectar consumidores de Draw.
Un puerto roto en una sesión gráfica no activa esta opción.

El [productor](../../src/simulation/native-intent-production.js) sigue eligiendo
las peticiones de los propios actores. [La admisión](../../src/world/native-resource-admission.js)
conserva la propuesta WASM, el reloj, las reservas, la revalidación de la fuente
y la adquisición física. Marchas, golpes y retiradas usan esa misma regla sin
preparar recursos gráficos, simular READY ni crear un dispositivo. La recarga
de los programas pendientes no publica un cuadro de cero pasos por cada
concesión. Un lote puede resolver peticiones nativas entre pasos sin devolver
el resto al cliente para dibujar. El derrumbe consume la misma propuesta
nativa de retirada del polígono, con los mismos cuerpos y permisos vigentes.

* Sabana con once animales. Sin puertos, manifiesto gráfico ni GPU se ejecutan
  lotes de ocho pasos de 0,1 s. Dos centros se arruinan una sola vez, los once
  animales se retiran y la incursión acaba. Antes se detenía al requerir
  preparación gráfica del primer derrumbe. Control adicional con pausa a 1,6 s,
  veinte impactos y dos fallos en una ejecución. Los recuentos de fallos
  pueden variar por la competencia entre actores.
* Gran Río desde disco con tres animales, uno en pleno golpe. El mismo control
  de reglas se aplica al Host determinista conectado, a la autoridad sin
  presentación y al Worker de producción empaquetado con esbuild en Node,
  sin canales gráficos. Las ocho cargas consumidas reducen el centro de 600
  a 472, el ataque guardado se contabiliza una sola vez y cada actor se retira
  una vez. Pausa y reanudación cubiertas también en el Worker. El control de
  Terra observó diferencias temporales sin alteración de estas reglas.
* Regresión intermedia de 337/338. El control de cosecha pausada agotó su
  espera bajo carga concurrente. Pasó en la selección final serial de 9/9,
  junto a los controles de oleada, pausa, recarga y ruina. Sin cambio de WASM.

**Pendiente con cliente conectado.** W30 sigue siendo el control de acoplamiento
del cliente actual. La arquitectura final debe enviar cada programa vigente
con su intervalo de validez y reemplazarlo al invalidarse. Probar reteniendo
el preparador y el envío de Draw de forma independiente, exigiendo avance
y efectos legales durante la retención, y adopción de la pose vigente al
volver. Medir el número de publicaciones y el coste de ajustar el reloj sin
imponer una frecuencia fija. Siguen abiertos los demás perfiles de admisión,
mutaciones, guardado y recuperación. Este corte no certifica una partida
completa sin Draw ni la cadencia en hardware.

## W32 · El visor se conecta a una partida en marcha

El Worker nativo de W31 ofrece `observeAnimalMotion(port)` con
`presentation:'none'`. La autoridad conserva el programa inmutable ligado
al cuerpo mientras la ejecución nativa sigue vigente. Envía al nuevo observador
la lista actual con las trayectorias y los ataques en curso. Cada cambio de
programa, salida, pausa o velocidad se publica en el siguiente estado confirmado.
Si la acción sigue igual se corrige el reloj cada tres segundos lógicos en
marcha y cada segundo si hay un golpe activo. No hay temporizador en reposo.
Los intervalos solo ajustan la presentación.

El puerto limita el tráfico a un mensaje en tránsito y la última actualización
pendiente. Su acuse confirma lectura y solo libera espacio en el puerto. Al
reemplazar al lector se envían los programas aunque el lector anterior nunca
contestara. La preparación de un programa vencido se cancela y su resultado
tardío se desecha. El visor evalúa el reloj hasta el final del programa y
reutiliza la misma transformación y fase de clip que el roster WebGPU.

- Gran Río, Worker real desde el guardado a 452 s. Se retuvo al lector, se
  retrasó el recurso del golpe más allá de su vigencia y se cambió de lector
  durante un avance. Sin respuesta del nuevo lector hubo ocho impactos y un
  único final de incursión. Al contestar recibió directamente la lista vacía.
- [Lectura de WebGPU en Edge](performance/astra-motion-webgpu.json).
  `node tools/guardian/audit-astra-motion.mjs`, con Playwright Core y Node 20.
  El visor se creó después del primer avance. Con una publicación a 452,50 s,
  las muestras del shader a 0 y 100 ms dieron 29,80 y 29,90 de marcha y
  1,30 y 1,40 del clip de ataque. Tras cerrar el visor se completó la incursión.
  Son muestras de fase en textura flotante sobre NVIDIA, sin medir cadencia
  ni dibujar el personaje completo.
- Contraste CPU independiente de Sabana. En lotes de 0,8 s, dos centros en
  ruinas, once retiradas distintas y lista vacía a 57,60 s. En la repetición
  con correcciones espaciadas hubo 34 publicaciones frente a 38 con intervalo
  único de un segundo. El número depende de la lectura del puerto.
- 308 pruebas seleccionadas y build Worker. Tras proteger el alta concurrente
  se repitieron los dos controles del Worker y el ensayo NVIDIA. Sin cambios
  de WASM.

**Límite.** El cliente de juego habitual aún usa la admisión ligada a Draw.
El visor pasivo está disponible para los programas animales 26 y 27 del
perfil de W31. Quedan la presentación de escena completa, demás acciones,
cambios de terreno y eliminación progresiva de las esperas del cliente.

## W33 · Jornadas civiles sin preparación gráfica

**Antes.** En el perfil sin Draw, contratar en Sabana o reanudar la marcha de
Manglares fallaba al exigir el preparador de Farm. Los dos contratados del
guardado de Sabana fallaban ya en la primera solicitud de Idle. Después de
habilitar la marcha, una Empalizada quedaba siempre abierta porque el cierre
desatendido aún exigía el puerto gráfico.

**Cambio.** La comprobación de preparación de movimientos se comparte entre
las entradas del puente. En el perfil autónomo el productor atiende a los
trabajadores en los pasos lógicos del lote y usa la misma propuesta, cuerpo,
revalidación y compromiso del motor nativo. Una negativa espacial deja turno
a los demás. Se valida el curso de la hoja antes de confirmar el movimiento,
también sin preparador. El cierre conserva las comprobaciones de ocupación,
geometría, reloj y turno del trabajador.

**Comprobación.** En [Edge sin GPU](performance/astra-civil-worker.json),
`node tools/guardian/audit-astra-motion.mjs --civil` ejecutó 512 pasos de
0,1 s en bloques de 64 y de uno. Desde el contrato de Sabana en t1200 ambas
partidas recolectaron una caja, la entregaron una vez, abonaron 321 monedas
y alcanzaron Idle. Los costes incluyen mensajes y copias con otras pruebas
activas. No son un presupuesto de fotograma. En Node, la recarga desde
disco durante Carry conservó la misma caja, incluida una pausa. El guardado
con portador ajeno fue rechazado.

Dos contratos de Sabana completaron Home. El contraste independiente volvió
a cargar al trabajador 8 en tránsito y al 6 en Idle a t260,40. Ambos estaban
refugiados en t342. En Manglares el primer avance reanudó una hoja en marcha,
se atravesó abierta, se detuvo el reloj durante el cierre y se llegó a
WaterSatisfied e Idle. Pasaron 8/8 pruebas de simulación autónoma y control,
513/513 de regresión de movimiento civil y producción, el build Worker y la
lectura de fases de W32 en NVIDIA. Sin cambios binarios.

**Pendiente.** Al continuar la jornada hasta la incursión, fuera de las
oleadas aún influía el final del lote en la solicitud del siguiente movimiento
animal. Siguen abiertos el cliente gráfico habitual, los cruces más complejos,
cierres con varios cuerpos, mutaciones y la presentación pasiva de trabajadores.

## W34 · El siguiente movimiento nace en el paso de simulación

**Caso reproducible.** En `tests/native-simulation-without-draw.test.js`,
el caso `a sheltered raid` parte de `sabana714-d1-two-paid-workers-before-home`.
Con los dos trabajadores a cubierto y dos cargas de ataque disponibles se
ejecuta una sola orden de 256 pasos de 0,2 s. Al cargar los dos módulos de
76b024976 la orden daba cero impactos. El animal dependía del final del lote
para solicitar la siguiente acción. Con la corrección se registran dos
identidades de ataque distintas, la reducción de vida del centro conforme
al catálogo, una retirada y un único fin de incursión. Los 256 pasos se
completan sin un visor, intercambio de recursos ni publicación intermedia.

**Cambio.** En el perfil autónomo, `settleStep` usa el mismo selector de
solicitudes nativas para animales y trabajadores. Cada actor puede intentarlo
una vez por paso. Una negativa espacial deja turno a los demás. Se retiran
`afterPublication`, `settleWorkers` y la continuación exclusiva de oleadas
`continueAfterAdmission`. Permanecen la validación física, el reloj del juego
y las comprobaciones del objetivo, los costes y las cuotas.

**Presentación.** En Gran Río la primera entrega ya contiene los tres actores.
La prueba retiene esa entrega, ejecuta medio segundo y pide una pausa. Al
leerla, el siguiente mensaje contiene la pausa vigente. El rig lento se
descarta si termina después de invalidarse el golpe. La prueba WebGPU de
`tools/guardian/audit-astra-motion.mjs` en Edge con NVIDIA Turing volvió a
muestrear marcha y golpe con 100 ms de separación sobre un solo paquete,
con ocho impactos en la partida y sin errores. Se miden fases del shader.
La ruta habitual de la aplicación aún conserva la espera de preparación
gráfica, incluida la de oleadas. Sigue pendiente conectar el visor pasivo
a los modelos completos y retirar esas esperas en el cliente de juego.

Pasaron 41 controles de simulación, producción y visor, seis de pausa y el
build WebGPU Worker. Sin cambios en los binarios WASM.

## W35 · Modelos originales en el visor pasivo

El canal de W32 llega a `createWebGpuAnimalRoster` por la opción `motionFeed`.
La carga del cuerpo pertenece al visor y dura mientras se conserve su identidad.
La variante del material pertenece al programa. Una invalidación retira la
variante y permite usar el mismo cuerpo para el siguiente movimiento. Reponer
un trozo del suelo puede volver a preparar el material localmente. El visor
usa el mismo montaje de clips, shader y transformación de selección que la vía
con preparación previa. La vía pasiva deja especies, objetivos, costes y
validez del ataque en la autoridad. El estado inicial incluye los datos de
la animación de ataque para el intervalo de carga.

**Prueba física.** [Lecturas del dispositivo](performance/astra-animal-motion-rig.json)
en Edge, Worker WebGPU con NVIDIA y Worker de simulación. Ejecución con
`node tools/guardian/audit-astra-motion.mjs --rig` y `--cold-rig`. En Gran Río
se mantiene cerrada la carga de los tres modelos mientras el reloj avanza
de 452,50 a 452,60 s. Con la escena activa se dibujan 65.536 píxeles de
terreno en ese intervalo. En frío se exige que el primer dibujo de modelos
parta de cero llamadas de render previas. En ambos controles el paso de pausa
a reanudación a igual edad conserva las siluetas. Con un avance de 100 ms
sobre el mismo mensaje cambian 3.123 píxeles de marcha y 571 de ataque.
La prueba cuenta cambios de alfa superiores a 64 sobre 255. En cada recorrido
187 de 187 rayos con impacto coinciden con píxeles cubiertos, incluidos 35 del
ataque siguiente del cuerpo 3. El cambio de malla de terreno mantiene 15.827
píxeles cubiertos sin otro mensaje. La partida termina con tres cargas de
modelo, ocho impactos, un fin de incursión y cero cuerpos residentes.

**Regresiones encontradas.** En frío se registraron 12 llamadas de dibujo y
66.780 triángulos con lectura vacía en el primer cuadro. Un borrado de la
textura dejaba el fallo. En Three r180, `compileAsync` y el primer dibujo
compartían el identificador 1 de actualización de uniformes. El ensayo aislado
separó esas identidades y recuperó el primer cuadro. 9c91d917a aísla solo la
compilación inicial de color y restituye el identificador antes de esperar,
sin modificar contadores ni gastar un dibujo. La prueba de Nodes reproduce
la colisión y comprueba la recuperación incluso tras una excepción. 1b9af242d
restituyó el diagnóstico de preparación retenida que ocho controles de la vía
gráfica exigían tras W33. Pasaron 310/310 controles de admisión y Draw remoto,
113/113 de simulación y modelos y el build WebGPU Worker. Sin cambios WASM.

**Alcance.** Estos controles usan el roster del juego con render WebGPU
directo. No cubren la grabación y reproducción remota del cliente habitual,
el menú Continuar, la pérdida real del dispositivo ni las poses de física.
Queda integrar la conexión en el cliente y sustituir las esperas que aún
dependen de Draw. La cadencia observada en esta prueba dirigida no acredita FPS.

### W36. Draw remoto anima entre publicaciones y acepta la pausa tardía

El observador comparte una referencia temporal por publicación. Cada uniforme
relativo y la consulta de pose limitan su edad al final de su programa de
marcha o golpe. El último programa fija el horizonte común. Dibujar un estado
ya confirmado no solicita una nueva adquisición al motor. La vía de observación
solo corrige una extrapolación si llega una publicación posterior en una
generación nueva y la hora confirmada no retrocede. Una repetición de la misma
generación, un cambio de modo o una mutación con mínimo causal no autorizan la
corrección. Las sesiones con control de intenciones conservan sus guardas.

**Prueba física.** En Edge con NVIDIA, ejecutar
`node tools/guardian/audit-astra-motion.mjs --remote-rig` con Node 20.
La página aloja los Workers de escena y Draw por separado y lee el canvas
transferido. Un Draw anidado en otro Worker carecía de RAF en este navegador.
La simulación de Gran Río se conecta por el observador de W32. Se retienen
los modelos durante un avance, se publica la escena en pausa y se reanuda
sin emitir pasos lógicos durante la comparación. El mismo paquete remoto
alimentó cinco envíos adicionales de Draw en cada encuadre. Cambiaron 4.391
píxeles de silueta en marcha y 480 en ataque. Tras el aviso de pausa a 452,6 s,
los dos contornos volvieron al original con cero diferencias de alfa mayores
de 32/255. En la primera marcha quedaron 829 canales de color distintos tras
volver a la misma pose. La prueba inicial que exigía igualdad RGB falló.
No se atribuye esa diferencia a la pose. Entre dos repeticiones en pausa
ningún canal cambió sobre el umbral. Tras cerrar el visor la autoridad
terminó la incursión con ocho impactos y un RaidEnded. Véase el
[registro](performance/astra-motion-replay.json).

Pasaron 207/207 pruebas de reloj, publicación, simulación y Draw, 123/123
de modelos, ejecución y reloj con solape entre selecciones, y se repitió
el caso del suscriptor tardío con los límites de tiempo compartidos. Pasó
también el control directo `--cold-rig` y el build WebGPU Worker. Sin cambios
WASM. La prueba remota no mide cadencia de producto, selección interactiva
durante la extrapolación ni pérdida física del dispositivo. Sigue pendiente
conectar la suscripción al arranque ordinario y extenderla al resto de la
escena. El perfil predeterminado aún depende de Draw.

### W37. Temporizador Hosted independiente y publicaciones espaciadas

La suscripción de movimiento cruza el host una vez. El puerto enlaza
directamente al observador con el Worker que posee la simulación. El host
no reserva una orden pendiente ni espera a ese visor. Las sesiones autónomas
que agrupan las publicaciones a Main y no usan el canal gráfico antiguo
conservan como máximo el último avance tranquilo durante un segundo lógico,
aprovechando la cola y la comprobación de secuencias existentes. Se comunican
sin esperar al intervalo los comandos, impactos, invalidaciones, cambios de
terreno, física activa, cambios de capacidad de guardado y pausas. Un cambio
incompatible conserva el orden de las comunicaciones anteriores.

**Reproducción.** `node tools/guardian/audit-astra-motion.mjs --hosted` con
Node 20 abre Edge con GPU desactivada, restaura Gran Río y usa el temporizador
real del host. No se inyectan avances. El primer visor dejó sin leer su primer
mensaje a 452,75 s. El segundo recibió los tres actores al reloj de pausa
de 453,8 s y mantuvo bloqueadas todas las preparaciones. Las 13 quedaron
canceladas al sustituirse o desaparecer las acciones. Hubo ocho impactos y
un fin de incursión. Los 712 números de secuencia de autoridad dieron lugar
a 48 entregas a Main. El segundo visor recibió 33 publicaciones, 13 programas
completos. Son canales distintos. No se ha eliminado la generación interna
de los 712 resultados. [Registro](performance/astra-motion-hosted.json).

Pasaron 228/228 pruebas de colas, transporte, temporizador, simulación y
publicaciones y se repitió la selección de transporte con un control adicional
del cupo de órdenes (220/220, con solape). Build WebGPU Worker correcto.
El canal histórico de presentación, su diario y el transporte de terreno
aún pueden frenar el despacho cuando se saturan. El menú normal todavía
conecta ese canal y la preparación obligatoria. Esta prueba no acredita
esa ruta ni la sustitución física de un dispositivo.

### W38. La escena completa de Gran Río consume programas de animales

Con `node tools/guardian/audit-astra-motion.mjs --world` se ejecutan Game,
Hosted, el productor de escena y Draw remoto en Edge. Se cargan el guardado
de Gran Río, el terreno y los tres modelos originales. La alternativa
explícita `animalMotionPort` entrega los programas directamente al productor.
Si falta suelo, solo la preparación local de ese actor espera la publicación
de la malla. Una sustitución del terreno durante la compilación descarta el
material obsoleto. La retirada cancela incluso una petición que aún no
tenía suelo. La cola agrupa las consultas por época del terreno.

Draw aplica la fecha de observación a los uniformes de esos programas.
Mantiene el reloj del resto del mundo y limita cada acción a su duración.
El ensayo de dos intervalos con un mismo paquete cubre una corrección por
pausa. La prueba física exige una escena realmente enviada a la GPU para
ambos extremos, porque una lista local vacía todavía podía corresponder
al envío anterior en Draw.

* Pausa manual a 452,45 s con tres animales visibles y 16 enlaces de reloj
  observados en los comandos enviados. Al reanudar, en un mismo fotograma
  se leen 452,50 s del mundo y 454,00 s del reloj de animación. Este último
  es una predicción local que se corrige al recibir actualizaciones.
* Ocho impactos y un fin de incursión. Segunda pausa manual a 489,60 s.
  El envío de la generación 175 ya usa la observación 33 y quedan cero enlaces de
  animación de esos animales en los comandos enviados. Cero errores GPU.
  [Registro NVIDIA](performance/astra-observed-world.json).

El menú ordinario sigue usando la preparación obligatoria. Este ensayo
usa la escena real con la conexión pasiva explícita, sin activar el
historial ni la recuperación. No acredita todavía el conjunto de actores
ni el comportamiento ante saturación de los otros canales.

Pasaron 417/417 pruebas de relojes, transporte, escena, actores y terreno
y la compilación WebGPU Worker. En la primera ejecución el test de
reintentos de carrera dependía de que el temporizador no venciera durante
la retirada. Se controla ahora el reloj del test igual que en marcha, sin
alterar las demoras de producción.

### W39. Un consumidor de escena que deja de leer

El canal de programas ya era pasivo, pero la cola de publicaciones generales
aún podía detener el despacho de Hosted. En la base `66bcac026`, al retener
la primera confirmación gráfica y solicitar 132 instantáneas de la partida
en pausa, solo se atendieron 122 antes del plazo de 20 s del ensayo. La
cola tenía un umbral de 128 publicaciones contando los mensajes previos.

Para una simulación sin consumidor obligatorio y sin diario de recuperación
ni línea temporal histórica, la cola visual deja de controlar el despacho
de Game. En este perfil se agrupan también las actualizaciones tranquilas
a un segundo lógico, incluso con la escena conectada. Los hechos, las
invalidaciones, los comandos y las poses físicas conservan sus cortes.
La memoria sigue limitada. Si no caben más hechos, el canal visual emite
`presentationFailure` y se cierra. El juego puede continuar. Queda por
automatizar la reconstrucción de ese consumidor desde el estado vigente.

En Edge con GPU desactivada, `node tools/guardian/audit-astra-motion.mjs --hosted --stall-world` mantuvo retenido el primer mensaje de escena
durante las 132 consultas, la reanudación y el resto de la incursión.
Las trece preparaciones de animación quedaron pendientes hasta su
cancelación. A los 489,25 s la autoridad ya había resuelto ocho impactos
y un fin de incursión. Solo entonces empezó a confirmar la escena.
Recibió los ocho impactos y un fin, en orden hasta la publicación 857,
con 153 entregas de escena. Se mantuvo separado el canal de movimiento.

Con NVIDIA, la pausa de `--world` llegó a 452,80 s. El control de W38
exigía tres programas a cualquier hora y agotó su plazo. En la autoridad
sin Draw, avanzando de 0,05 en 0,05 s desde el mismo guardado, el 24 había
dejado el ataque 27 entre 452,70 y 452,75 s y aún no tenía otra ruta.
Se miden ahora por separado los cuerpos, los programas solicitados y los
instalados. Al repetir a 452,80 s se presentaron los tres cuerpos y ambos
programas solicitados. Tras reanudar, el tercer programa se solicitó con
los otros dos ya instalados. Ocho impactos, fin y retirada confirmada en
Draw a 489,35 s. [Ambos recorridos](performance/astra-passive-scene.json).

Pasaron 231 controles de transporte, reloj y simulación y dos de
observación. Compilación WebGPU Worker correcta antes de añadir el contador
de programas solicitados a la inspección. No se midió cadencia. El diario
histórico del juego ordinario y la presión del canal de terreno con
revisiones retenidas quedan fuera de este cambio.

### W40. La autoridad compra y retira defensas sin esperar a Draw

Antes, aun sin presentación, una compra válida necesitaba recursos visuales y otra entrada de la cola para confirmar. Ahora, con `presentation:'none'`, la orden conserva la cotización, el examen de obstáculos y rutas, la transacción WASM y la adopción contable de Game. Resuelve la preparación dentro de la propia orden, sin pedir el manifiesto visual, retener un callback para otro turno ni esperar la inactividad de la GPU. Si cambia un corredor se detiene y se vuelve a planificar en la simulación. El perfil gráfico anterior conserva sus dependencias mientras dure la migración.

- `node --test tests/native-simulation-without-draw.test.js`, 11/11. Empalizada de Manglares con tres cuerpos, cargo de 20, guardado y retirada por el Worker, sin pago duplicado, sin solapes y respetando pausa. En Sabana, 13 tramos por 130, 15 identificadores nativos, retirada parcial y persistencia de los propietarios restantes. Los controles adicionales de Terra sin visor cubrieron un vano fijo de Adobe y el cruce de Desierto tras comprar durante Farm, con reserva de la hoja y devolución de 20 al retirarla tras el regreso.
- [Control WebGPU](performance/astra-passive-barriers.json) con `node tools/guardian/audit-astra-motion.mjs --barriers`. La escena observadora incorporó 0, 13 y 12 tramos seleccionables. Se exigió la secuencia aplicada de cada orden de pausa y un reloj distinto en cada envío de Draw. Tres generaciones distintas en NVIDIA, sin errores GPU. Estas pausas son puntos de lectura de la prueba. El juego no las necesita para comprar. No es una comparación de píxeles.
- Selección de barreras y relevos, 186/189 inicialmente. Los tres controles restantes pasaron después de atender el Draw de prueba durante el avance, distinguir un cierre entre tareas del cierre al volver al refugio y actualizar el nombre de la dependencia de ruina del doble de Surface. Build WebGPU Worker correcto. Sin cambios de binarios WASM.

Quedan por separado la recarga de la reserva civil en Desierto en plena apertura, la reproducción visual autónoma de trabajadores y motores, y el reemplazo del perfil ordinario que todavía espera a la presentación.

### W41. El guardado del cruce civil depende de la reserva efectiva

Con el mismo trabajador en Desierto, comprar una Empalizada sobre su ruta y guardar a 10,35 s daba guardado válido pero perdía el programa de la hoja parcialmente abierta. Dos listas de biomas excluían ese suelo tanto al capturar como al validar. Eliminadas ambas, `captureCivilFarmGateCut` exige la reserva de la ruta nativa, el dueño de la hoja y la vigencia del motor. El formato de disco sigue siendo el mismo. Un viaje con reserva y un retorno civil sin ella siguen teniendo datos diferentes.

En `tests/native-simulation-without-draw.test.js`, el caso de compra en tránsito falla antes del cambio por ausencia de la reserva. Ahora recarga desde un 3,58 % de apertura, avanza en la primera orden, permite guardar de nuevo con el mismo programa, cruza con la hoja abierta, alcanza Idle y admite la retirada y un reembolso de 20. Se rechaza una apertura falsificada. Al desplazar la compra 5 m fuera del corredor, la misma partida carga con la hoja cerrada y sin inventar ninguna reserva. Ambos controles de CPU pasaron sin Draw. Permanece la restricción del formato civil a un trabajador, pendiente de generalización para reservas concurrentes.

### W42. Retirar a un participante no invalida el movimiento de los demás

El publicador comparaba por posición en la lista. Cuando salía un animal, el receptor descartaba y volvía a preparar las trayectorias que habían cambiado de índice. Ahora busca la identidad en el último envío recibido y reutiliza el programa solo si coinciden cuerpo, especie y programa inmutable. La baja, la reaparición y los cambios de programa siguen comunicándose. Una entrega nueva sustituye la anterior sin requerir el permiso del visor para avanzar.

- [Medición](performance/astra-motion-membership.json) de la oleada de Sabana. En ambos recorridos, 39 entregas, 11 retiradas, 2 derrumbes. De 59 a 49 llamadas a preparar en el visor CPU, 49 programas únicos en ambos. Es una cuenta de preparaciones evitadas, no una medición de tiempo de GPU.
- El nuevo control de `tests/animal-motion-publication.test.js` reproduce la retransmisión antes del cambio. La prueba con Worker en `tests/native-simulation-without-draw.test.js` exige que no se vuelva a preparar un programa vigente y que se vacíe el grupo al final. No exige una traza concreta. Selecciones solapadas de 115/115 (guardado, portones, huida, arranque y simulación) y 167/167 (suscripciones, colas, Hosted, simulación), más el nuevo recorrido de once con Worker, todos verdes. Build WebGPU Worker correcto.
- Control independiente en Gran Río con Edge y NVIDIA mediante `node tools/guardian/audit-astra-motion.mjs --world`. Tres animales visibles, dos programas activos durante la pausa, reanudación, ocho impactos, una retirada completa de la oleada y cero errores GPU. No mide la cadencia ni cubre aún los relojes de todos los actores de la aplicación.

### W43. Una sola suscripción para corredores civiles y animales

El puerto interno `observeAnimalMotion` se generaliza a `observeSceneMotion(port,{workers:true})`. El visor especializado de fauna puede pedir solo animales. La autoridad desacoplada conserva por trabajador una referencia débil a su tabla de movimiento ya emitida por WASM. La recoge del resultado común de la orden, incluida la trayectoria de cada hoja reservada, sin generar otro plan. Solo publica una ruta para el mismo cuerpo vivo con ejecución vigente y dentro de su intervalo. El fin de la ruta, el cambio de orden y la llegada al refugio invalidan el material anterior. El visor usa el mismo buzón, reloj y código de retirada para ambos tipos de actor.

- Manglares, Worker real de Node y visor tardío. El movimiento de la hoja y la posición predicha del trabajador coinciden al avanzar la partida 200 ms. La pausa congela ambos, un material que termina tarde se desecha y la marcha posterior sigue sin esperar. En Desierto se recarga tras la compra, la incursión cancela Farm, el mismo cuerpo adquiere Home, y el animal conserva su propio programa cuando el trabajador desaparece en el refugio.
- [Lecturas WebGPU de cinco muestras](performance/astra-observed-worker-route.json) mediante `node tools/guardian/audit-astra-motion.mjs --worker-route`, Edge/NVIDIA. Un paquete a 0,8 s y cinco instantes de prueba entre 0 y 3 s relativos. La curva de la hoja y la textura de movimiento del trabajador alimentan el mismo shader de comprobación. Tras avanzar Game se contrastan fase y apertura a 3,8 s. Se midieron valores en un render target de coma flotante, sin montaje del modelo ni pared. No es una medición de cadencia ni de calidad final de la escena.
- Esta entrega lleva las rutas y hojas vinculadas al visor. Falta integrar ese consumidor en los modelos reales de la partida, extender los programas independientes de la ruta (ej. cierre libre y acciones estacionarias) y retirar la dependencia del perfil gráfico ordinario. El consumidor de prueba conserva activación explícita. Sin nueva ABI ni cambio del WASM.
- Regresión de movilidad y presentación 211/211, compilación del producto WebGPU con Worker completada.

### W44. El modelo original y el portón en la escena observada

La opción interna de World pasa a llamarse `sceneMotionPort`. El visor dirige cada orden a su modelo, comparte el reloj y reutiliza los materiales, clips, apoyo, selección y pases de la ruta nativa. El consumidor espera localmente al trabajador y a sus portones. Al retirar una ruta, devuelve la geometría y la selección a la pared confirmada antes de liberar la memoria de GPU. Un reemplazo del recurso durante la carga permite un segundo intento con el mismo programa vigente, incluso en pausa. Si vuelve a fallar, solo reintenta tras otra publicación. La baja de un programa cancela la espera.

- [Escena física de Manglares](performance/astra-observed-worker-world.json), Edge y NVIDIA con `node tools/guardian/audit-astra-motion.mjs --worker-world`. Partida pausada a 0,70 s. Apertura en Game 0,168817029 y en el selector de la malla activa 0,168817028. Tras reanudar, el reloj de animación en Draw llegó a 1,732 s mientras la escena general conservaba 0,70 s. La siguiente lectura local de la malla dio apertura 1. Los diez enlaces del movimiento desaparecieron al quedar Idle. Sin errores GPU. La inspección del selector es una muestra local a su hora, no una lectura de píxeles. La captura es anterior a añadir el reintento local en caso de cambio de propietario.
- Terra contrastó 313 muestras de la apertura del portón durante Farm. Sin desacuerdos mayores de 0,000001. El cierre de 41,4 a 42,0 s es independiente del trabajador. En este corte se ve la apertura final confirmada por Game, pero aún no se transmite el programa de cierre libre.
- 275/275 en la primera selección y 245/245 en la selección solapada posterior, build Worker. Terra reprodujo una preparación cancelada por sustitución de propietario con el programa todavía vigente. Tras el ajuste, control específico de esa cancelación con Farm, Home y animal en Desierto, y nueva incursión de Gran Río con tres animales, ocho impactos y salida completa sobre NVIDIA. No cambia el modo predeterminado del juego.

### W45. Cierre del portón sin trabajador en marcha

El motor puede seguir moviendo una hoja cuando el trabajador ya no tiene una ruta. Se publica la curva nativa activa con el identificador de la estructura, sin crear un actor ficticio. Se comprueba que siga correspondiendo al mecanismo vivo. El primer envío incluye la curva, las actualizaciones de reloj solo repiten su identificador y ticket. La sustitución de una hoja y el fin del movimiento invalidan el material anterior. El visor usa el mismo reloj y la misma geometría de apertura que para una reserva en marcha.

- [Manglares, portón en apertura y en cierre](performance/astra-observed-gate-motor.json). `node tools/guardian/audit-astra-motion.mjs --worker-world` usa Edge y NVIDIA. Para observar los 600 ms de cierre, el arnés desactiva la agrupación de mensajes generales y pide una pausa del juego. A 41,50 s, sin ninguna ruta del trabajador, Game da 0,83333333 y la muestra de selección de la malla activa 0,83333413. Draw registra dos enlaces en ese punto y cero al terminar. El arnés no mide cuántos cuadros alcanza a mostrar un equipo que reciba tarde el cierre sin pausa.
- En el Worker sin GPU, un visor se conecta a mitad del cierre, evalúa la curva hasta su extremo, pausa, reanuda y retira el recurso sin pedir de nuevo los datos. El primer ensayo supuso que 51 lotes de ocho pasos bastaban para caer a mitad del cierre. Se corrigió el ensayo para buscar el estado real de apertura parcial. También se ensayan la sustitución entre dos motores y el rechazo de una referencia sin datos al conectar un visor nuevo.
- Regresión dirigida 276/276, cinco pruebas de publicación (dos nuevas) y empaquetado WebGPU Worker. El puente JS lee datos existentes del motor. No cambian los binarios ni la ABI. La escena observada sigue siendo optativa. Quedan la presentación de las acciones estacionarias y el traspaso de los consumidores ordinarios de la aplicación, incluida recuperación.

### W46. Mostrar una tarea ya en curso y volver al reposo

Una acción estacionaria ya tiene en Wild Engine el cuerpo, el comienzo, el tiempo consumido antes de guardar y el plazo. El suscriptor de escena recibe esos datos al incorporarse o cambiar la tarea. No hay un segundo planificador ni un reloj de tarea iniciado por el modelo. Sin suscriptor la autoridad no pide una copia de ese programa para Draw. Al cambiar el programa se retira el anterior y se ignoran los resultados de carga atrasados. Se conservan las comprobaciones de identidad del cuerpo, vigencia de la orden, soporte sobre el terreno y material utilizable en el dispositivo.

- Dos guardados jugables nuevos. Sabana, cosecha a 1,20 de 2,40 s. Manglares, riego a 0,10 de 2,267 s. En ambos se conectó el visor después de arrancar la simulación sin presentación obligatoria, se avanzó la fase visual 200 ms con un solo mensaje y se verificó la pausa y el final. Un segundo consumidor recibió una copia con el plazo alargado 1 s. La rechazó sin impedir el resultado de la partida. Pruebas en `tests/native-simulation-without-draw.test.js`.
- El primer arranque en frío de Harvest pudo llegar sin el clip base de marcha. Draw completa esa preparación local si aún falta. Una espera incondicional también impedía preparar la variante cuando el clip base ya estaba presente y el de riego seguía pendiente. Se quitó esa espera y se probaron ambos órdenes. Al recoger la caja apareció un error real de WebGPU. `Prop_FruitCrate_geometry_13` se hacía visible antes de compilar el material «Verde hoja». El registro inicial del modelo incluye ahora también sus herramientas ocultas, sin alterar su visibilidad.
- [Escena observada en Edge y NVIDIA](performance/astra-observed-stationary.json). `node tools/guardian/audit-astra-motion.mjs` con `--harvest-world`, `--water-world` y `--worker-world` por separado. El arnés pide pausas de menú para inspeccionar materiales en frío. La cosecha observada a 1,35 s produjo una recogida y una entrega. El riego observado a 0,20 s completó un único riego. Ambos volvieron a Idle. En Manglares a 41,50 s el trabajador lleva 0,10 s de Idle y el portón sigue al 83,33 %. El primer control podía leer el nombre del clip antes de que su reloj llegara a Draw. La repetición exigió también la fase y los diez enlaces de reloj en el envío. A 43,05 s quedan ocho, la hoja ya está cerrada y el mismo reposo lleva 1,65 s. La comprobación de la hoja es sobre la geometría de selección. No mide cadencia ni coteja píxeles.
- 412/412 controles dirigidos y compilación WebGPU Worker. Sin cambios WASM. Quedan la ruta ordinaria de la aplicación, la recuperación del consumidor, la cobertura de las demás acciones y la retirada del protocolo de espera antiguo. Las pausas del arnés no son necesarias para que termine el trabajo en la simulación.

### W47. Continuar con el visor todavía sin descargar

En la aplicación WebGPU Worker con Draw remoto y sin historial de presentación, el arranque entrega los puertos a Hosted antes de esperar al dispositivo. Hosted publica el estado inicial, permite observar los programas vigentes de trabajadores y animales y activa el reloj. El menú puede seguir mostrando la carga hasta que haya una imagen válida. La cámara de entrada deja de emitir pausa y reanudación. Se mantiene la pausa de visibilidad del documento. Los guardados usan el mismo punto de entrada sin comprobar la especie, acción ni bioma para elegirlo.

En el primer intento, un riego terminaba antes de que terminase de cargar su modelo. La espera de material ya cancelada conservaba la reserva del trabajador y rechazaba su siguiente reposo. Draw retira ahora la reserva del programa observado al abortarlo. Cuando termina la descarga, cada operación libera solo sus propios recursos. La regresión con el modelo original retiene una descarga, la invalida y prepara el sucesor antes de liberar la primera. También se ensayan la cancelación en el menú, el fallo del cliente y el orden inverso de los dos arranques.

- [Continuar y cancelar con la descarga de Surface retenida](performance/astra-live-startup.json). `node tools/guardian/audit-astra-live-startup.mjs` con `manglares712-mid-water`, con esa misma partida y `--cancel` y con `gran-rio712-pressure-center-strike`. Vite, menú e IndexedDB reales, sin parámetros de diagnóstico en la URL. El arnés observa la aplicación y aplaza la respuesta HTTP del módulo gráfico. No altera la partida, el reloj ni los mensajes. Antes de descargar Surface, Manglares avanzó de 96,40 a 99,60 s y Gran Río de 452 a 455,50 s. En GPU NVIDIA se comprobaron respectivamente ocho y dieciséis enlaces con el reloj de la escena. El botón de cancelar volvió al menú con el Host cerrado y cero lienzos de juego antes de liberar la descarga. Las dos respuestas HTTP 404 de la sesión correspondían al icono de pestaña.
- El tiempo transcurre también antes de entrar en la interfaz. Con la retención artificial, la primera observación en juego fue a 104,05 y 460,85 s respectivamente. El recorrido comprueba que la simulación sigue y que Draw se incorpora. No acredita la latencia hasta poder intervenir ni la visibilidad de todos los actores al levantar la pantalla de carga. Falta asegurar una entrada jugable en frío y observar los efectos ocurridos durante la carga sin condicionar el reloj a los recursos gráficos.
- El perfil histórico continúa siendo el predeterminado. `manglares712-mid-water --historical` sigue fallando con `Native publication boundary did not arrive` durante la entrada. También se reprodujo al servir los tres módulos de producto desde `e5f83d1c4`. No se añadió un caso de arranque para el riego ni se amplió el plazo. Quedan la presentación de terreno y eventos con historial, la sustitución tras pérdida de Draw y el cambio del perfil predeterminado. La rama de integración usa las opciones existentes `VITE_HISTORICAL_PRESENTATION_RECOVERY=false` y `VITE_HISTORICAL_EVENT_BOUNDARIES=false`, sin seleccionar partidas concretas ni desactivar el historial automáticamente al fallar.
- 394/394 pruebas dirigidas de arranque, cancelación, publicación, reloj, tareas, modelos y cliente. Sin modificaciones de WASM. Compilado el perfil sin historial antes del cambio de cancelación y el predeterminado con ese cambio. Las pruebas de navegador se ejecutaron sobre los módulos de Vite.

### W48. Preparación regional sin retener la simulación

El visor en vivo del menú usa las mismas recetas y la misma preparación gráfica de barro, ribera y lecho que la presentación histórica. La capa de presentación prepara la región recibida y devuelve el acuse por ese canal. Mientras tanto, cada región conserva solo su última revisión en cola. El acuse limita el envío de mallas. No autoriza avances, cambios de terreno ni acciones. El visor descarta el recurso si se cierra o si se instala un estado posterior que ya cubre la revisión. El barro respeta la desactivación explícita de `VITE_WEBGPU_MUD_PRESENTATION`.

- En `tests/live-regional-terrain.test.js`, con capacidad de tres regiones y preparación detenida de la primera, el productor confirmó 500 cambios de una misma región y conservó una sola actualización pendiente. El visor recibió 1 y 500. Los controles de cierre, error y sustitución verifican el descarte de geometría y que el productor siga disponible.
- [Dos recorridos de Continuar en Edge con NVIDIA](performance/astra-live-regional-terrain.json). El arnés de W47 sigue reteniendo la descarga del Worker gráfico los primeros tres segundos simulados. Ahora también cuenta las mallas visibles en Surface. En Manglares las nueve regiones tenían la receta y la geometría preparada, en Gran Río las nueve tenían su máscara regional. Ningún error GPU en las lecturas. El recuento no certifica igualdad de píxeles, coste ni todos los biomas.
- Pasaron 562/562 pruebas de terreno, historial, arranque, órdenes, programas, materiales y ejecución, y el empaquetado WebGPU Worker sin historial. Mismos binarios WASM. Las observaciones de navegador se hicieron con Vite.
- Sigue pendiente reemplazar el historial obligatorio de la configuración predeterminada. Quedan la reconexión de la escena completa desde la partida en curso, las invalidaciones y efectos de corta duración entre publicaciones y la entrada del jugador en frío. La coalescencia del terreno no resuelve por sí sola el límite de la cola de publicaciones generales.

### W49. Sustituir el visor mientras la misma partida sigue en curso

En la configuración en vivo de W47, la pérdida real del dispositivo abre una suscripción nueva. El host solicita un snapshot en la cola ordinaria. En esa publicación el Worker de autoridad inicia el terreno residente y los programas actuales en canales nuevos. La presentación general empieza con el estado completo en esa misma secuencia. No hay reconstrucción por reproducción de las acciones, guardado obligatorio ni orden de pausa. Solo la sustitución del lienzo espera un envío con la cámara y el tamaño vigentes. La solicitud de observación no consume una plaza del cupo de órdenes del jugador.

[Mediciones con Edge y GTX 1660](performance/astra-live-rejoin.json) en los módulos de Vite. El arnés destruye el dispositivo real y espera el aviso de pérdida.

- En Gran Río el visor se perdió a 452,75 s y la suscripción nueva se abrió a 455,50 s, sin necesitar respuestas del anterior. El visor nuevo mostró los tres animales. La autoridad registró ocho impactos y un fin de incursión. Los tres se retiraron. El instante de la suscripción y el primer dibujo listo son distintos. Durante la preparación en frío pueden terminar acciones antes de que el jugador las vea.
- Con el riego de Manglares en pausa a 96,50 s, el nuevo dispositivo recibió el riego en la fase de la partida. Al reanudar se completó una vez. En la aplicación, por Continuar, el reemplazo automático conservó la misma sesión, un solo lienzo y nueve regiones con barro preparado.
- La pausa de la guía reveló que el reloj de ejecución solo se corregía entre pasos para órdenes explícitas de pausa y reanudación. Antes de corregirlo, el estado permanecía a 125,35 s mientras la animación llegaba a 141,19 s. Ahora se publica también cualquier cambio efectivo de suspensión. Las ocho lecturas posteriores a la sustitución de la nueva prueba dieron 126,65 s en estado, escena y actor. El control de Worker reproduce la ausencia de esa publicación antes del cambio y verifica la pausa anidada del menú y la salida de la guía sin volver a enviar la animación.
- Los dos recorridos directos de escena verifican la sustitución, el último control de aplicación incluye el ajuste posterior de la guía. Las lecturas son asíncronas y no miden cadencia. El perfil histórico predeterminado sigue pendiente, igual que las invalidaciones cortas y el límite de cola del visor lento. Ningún cambio de WASM.
- 492/492 pruebas dirigidas con Node 20. WebGPU Worker empaquetado en la configuración histórica antes de la corrección de la guía y en la configuración en vivo después de ella.

### W50. Nacimiento de oleada en partidas anteriores al sello general de tiempo

La prueba de efectos de Manglares del día 10 fallaba al salir el nacimiento de la ventana de 200 eventos. El reloj original seguía en `raidFacts.elapsed` (6065,29826241038 s), pero al conservar el origen se copiaba un `simulationTime` que aquella partida nunca escribió. El lector del evento y el de su rotación comparten la misma normalización. El historial original se mantiene intacto. Un tiempo explícito inválido o contradictorio no se sustituye.

- `tests/confirmed-scene-receiver.test.js` reproduce la pérdida del origen y prueba el guardado y la recarga después de 201 hechos, las identidades y los rechazos por hora ausente, nula, contradictoria, futura o posición alterada. El control de efectos vuelve a encontrar el impacto y el escudo después de la rotación.
- Pasaron 52/52 controles de escena, presión y entrada de oleadas, y la prueba dirigida de continuación de la defensa tras rotación de `tests/native-pressure-wave-admission.test.js`. Sin cambio de versión de guardado ni de binarios.

### W51. Recuperar la escena actual sin reproducir toda la cola

Mientras el visor en vivo mantiene una entrega pendiente, el emisor puede sustituir las instantáneas completas consecutivas por la última. Se mantiene la secuencia inicial cubierta y se conservan los eventos con sus identificadores y tiempos, las retiradas, los hechos económicos, los cambios de orientación y la invalidación de terreno. El codificador incremental usa como base el último estado enviado. La respuesta a cada orden del jugador sigue su curso por separado.

- Antes, con 400 solicitudes y el primer acuse del visor retenido, el canal visual fallaba por `Host publication capacity exceeded`. La partida seguía activa. Ahora, en el [control de Gran Río](performance/astra-live-scene-catchup.json) sin GPU con el reloj de Hosted, se registraron 1.142 publicaciones de autoridad y dos entregas de escena. Se comprobó el orden de los identificadores frente al receptor de Game y se confirmaron ocho impactos y un fin de incursión. Los programas de los actores y la interfaz tienen canales distintos.
- En la GTX 1660 se retuvo el acuse real de Surface en la secuencia 193. Se pidieron 300 instantáneas con el menú abierto, se reanudó la partida y se dejó acabar la incursión. Los actores avanzaron mientras el escenario aún marcaba 452,85 s. Al liberar el canal llegó una sola actualización de la 194 a la 1.034 con los 18 eventos posteriores a los dos ya entregados y 21 hechos de ciclo de vida. El dibujo de la escena y los actores alcanzó 489,35 s, sin animales ni enlaces de movimiento residuales ni errores GPU. Una primera versión del control había comparado solo esos 18 eventos contra los 20 del recorrido. La comparación final incluye los dos iniciales y exige el mismo orden sin omisiones ni repeticiones.
- En el control incremental se verificaron los tiempos originales de los eventos y el retiro intermedio, la revisión de terreno y la liberación de memoria. El lote se corta tras acumular 512 hechos para limitar el coste de copiar listas. Los 601 eventos del control largo conservan orden y los siete cambios económicos. Las entradas interactivas con respuesta propia, cambios de identidad de orientación, trazas de movimiento, checkpoints y campos desconocidos conservan su entrega separada. Una saturación real de hechos o de memoria aún puede cerrar ese canal sin detener Game. El perfil histórico y la cola de Main conservan sus contratos.
- 523/523 controles dirigidos de transporte, eventos, actores, superficies, recuperación y efectos. Las pruebas de navegador se hicieron con Vite y en el perfil en vivo. Este control no acredita la visibilidad de cada efecto transitorio ni la cadencia. Se completó el empaquetado WebGPU Worker sin historial. No cambian los WASM.

### W52. El perfil nativo remoto de A6 arranca con presentación independiente

Con `VITE_PRESENTATION_BACKEND=webgpu-worker`, `VITE_WEBGPU_REMOTE_DRAW=true` y `VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE=true` basta para abrir la partida en vivo. Antes había que desactivar explícitamente dos opciones históricas para evitar que la cámara de carga y las preparaciones gráficas controlasen el reloj. El modo histórico sigue disponible si se solicita expresamente. Los perfiles anteriores sin estos componentes conservan sus valores. Falta retirar el protocolo antiguo de los recorridos que aún lo emplean.

- El primer intento del paquete con Manglares perdió la vista antes de la cámara de entrada. El depurador mostró la causa anterior al mensaje de revelado. Vite preview entregaba `preview.glb.gz` con `Content-Encoding: gzip`. Para youngMale los 1.602.850 bytes almacenados llegaban al Worker como 3.018.340 bytes. Desde b5d69c69f el banco se sirve con sufijo binario y se descomprime en el Worker. Nueve bancos por HTTP, 14.221.073 bytes, sin codificación HTTP adicional y con tamaños y SHA-256 finales correctos. La lectura del formato previo sigue admitida con entrega opaca.
- Sobre la salida real de Vite, `node tools/guardian/audit-astra-live-package.mjs <directorio>` inicia Sabana mediante el selector. Con `manglares712-mid-water` como segundo argumento continúa desde 96,40 s. En ambos casos se entró en el juego, se usó Guardar y volver al menú y se leyó el guardado con versión de mundo 1 y checkpoint 3. Se comprobó la actualización de la misma ranura de Manglares hasta 104 s y la retirada del canvas.
- Con `audit-astra-live-startup.mjs`, reteniendo la descarga del Worker de escena, avanzaron Manglares de 96,40 a 99,55 s y Gran Río de 452 a 455,45 s antes de liberarlo. NVIDIA confirmó 9/9 regiones en ambos, sin errores GPU. La primera observación con interfaz de juego llegó a 108,30 y 465,30 s. Este margen de juego sin interacción durante la carga queda abierto. El muestreo no mide el instante exacto en que se habilitó el control.
- 502/502 controles de autoridad, entrada, recuperación y presentación, 24/24 de paquetes de personaje. [Evidencia de ambas pruebas](performance/astra-live-product.json). Sin cambios en los binarios nativos.

### W53. Aplazar la lectura de poses que el visor aún no puede recibir

El emisor de movimiento mantiene una entrega en vuelo. Si hay otra confirmación lógica mientras esa entrega sigue pendiente, conserva la referencia a la autoridad y el instante de la confirmación más reciente. Al quedar libre el canal materializa una sola lista de actores y motores. Si la lectura coincide con una orden asíncrona en curso, la próxima confirmación publica el estado ya resuelto. Desconectar al visor descarta la referencia pendiente. La simulación no espera respuesta.

- En `tests/animal-motion-publication.test.js`, antes de este cambio hubo 501 lecturas de poses al retener el recibo inicial durante otras 500 publicaciones. Ahora hay una hasta liberar el canal y otra al liberar, con la secuencia 501 y su anclaje original. Se prueba también que el acuse a mitad de una operación no accede al estado parcial. Se mantienen los avisos por cambio de acción, pausa, velocidad o retirada y las correcciones periódicas del reloj. Con canal libre todavía se examina el estado en cada publicación para descubrir cambios.
- [Dos recorridos independientes](performance/astra-motion-latest.json) en Gran Río. Al retener el canal de mundo, 1.133 publicaciones internas, dos entregas de mundo y 32 de movimiento, 12 programas y ocho impactos. Con pérdida real de dispositivo NVIDIA a 452,85 s, se solicitó otra vista a 455,55 s, se observaron tres cuerpos en el sustituto y ninguno al terminar a 489,35 s. Ocho impactos. El instante de la primera inspección no mide el primer dibujo.
- 529/529 controles de canales, recepción y recuperación, 21/21 de `tests/native-simulation-without-draw.test.js`. Sin cambio de guardado, formato del canal ni WASM.

### W54. Incursión sobre cultivos en el estuario y ampliación del terreno sin visor

En Manglares 712, estuario 2, el guardado a 370,50 s contiene dos plátanos comprados, un trabajador refugiado y nueve regiones. La primera elección válida de cultivo fallaba en `nav_animal_plan_crop_birth` con −2 porque la variante de terreno vale 8 y el planificador exigía 0–5. Corregida esa entrada, al incorporar la región 1,2 durante la aproximación fallaba la exigencia de preparación gráfica.

- El nacimiento y el cambio de cultivo a centro usan la selección y la geometría reales. El barrido sigue comprobando soporte, agua, barreras y cuerpos. Si hay huida en el segundo tramo se valida la misma asignación Home vigente. Queda por generalizar la admisión inicial con Home en movimiento.
- Con `presentation:'none'`, la región entra en la misma orden mediante la propuesta nativa de mundo. Se verifica la región pedida y se conserva la asignación aplicable. La publicación no solicita un recibo de presentación. La ruta histórica sigue usando su confirmación gráfica.
- `node --test --test-name-pattern="estuary raid adds" tests/native-simulation-without-draw.test.js` pasó de dos fallos a dos éxitos. Dos Workers por prueba, con guardado y recarga caminando sin portón o atacando con Empalizada. La solicitud duplicada de región no produce otra adquisición. Un cultivo perdido, centro de 600 a 580, resto de estructuras y saldo intactos, una sola retirada de la incursión.
- [Evidencia de WASM, NVIDIA y Continuar](performance/astra-estuary-crop.json). La fábrica de prueba con memoria compartida también completó la incursión. `audit-astra-motion.mjs --world --estuary-crop` observó un animal visible y el final sin cuerpos, con dos impactos y cero errores GPU. En otra apertura del paquete A6 de Vite, Continuar y Guardar y volver al menú actualizaron la misma ranura a 378,80 s. Este control de menú termina antes del primer impacto.
- Se cotejaron los binarios empaquetados con el standalone `680975351c9a4db2aa265edd9ff328b4ae8448d159b718cdd6b97e2bdfda22e5` y pthread `b6b9f477af664e6a75ae259dd6487f2c9595f6e81e094b0effcfb9c0a054b570`. La prueba con memoria compartida usa su fábrica de forma explícita y no determina qué variante seleccionó el navegador.

### W55. Plantación, centros y poblados con la autoridad nativa como único comprador

En el perfil sin dependencia gráfica, el Worker ya no instala el preparador de terreno de Draw. La compra del centro pasa por el mismo despacho local de construcciones que la muralla. La ampliación de región, la supresión de vegetación y las fundaciones aprovechan la propuesta de mundo existente, la validación del polígono y la adquisición nativa. El visor recibe sus consecuencias al publicar. El perfil histórico conserva sus controles independientes.

- `node --test --test-name-pattern="simulation-only terrain purchases" tests/native-simulation-without-draw.test.js`. Los dos casos fallaban en 51de5839a. El montaje de postcampaña con saldo de prueba permite pagar 800 por el centro, rechazar otra compra encima y pagar 50.000 por el segundo poblado. En el segundo caso se planta un plátano de 150 tras construir el recinto, retirando solo `spatial:3:15:2` en la región 5,1. Al recargar se cotejan la geometría persistida en JSON, el saldo y las entidades, se rechaza repetir la misma orden y se avanza.
- [Control NVIDIA](performance/astra-live-terrain-purchases.json) mediante `node tools/guardian/audit-astra-motion.mjs --barriers`. La escena confirmó 0, 13 y 12 tramos y después tres cultivos activos frente a los dos iniciales. Sin errores GPU. Los cortes de pausa son del observador de prueba. Se midió el registro de mallas activas, sin comparar píxeles. La compra de poblado y centro se validó en CPU.
- 108/108 en once suites de terreno, compras y simulación sin visor. Vite A6 compilado, sin cambios de WASM ni del formato de guardado.

### W56. Escudo en el reloj de juego

La hiena ya tenía una ruta adquirida al cultivo en Sabana 714, día 2, a 957,60 s. En el mismo guardado y posición, el perfil conectado aceptaba Escudo y el independiente lo rechazaba por exigir la presentación de la incursión. Al retirar esa condición, la caducidad todavía trataba de reanudar una preparación gráfica inexistente.

El lanzamiento y la retirada del polígono usan la misma propuesta nativa de Escudo y sus comprobaciones de huella, asignación e identidad. El perfil independiente no solicita la malla, no drena el control gráfico ni espera la entrega de una imagen. El plazo del hechizo y la resolución de los golpes siguen en Game. La ruta histórica mantiene el contrato de presentación para sus pruebas.

- `tests/native-simulation-without-draw.test.js` comprueba dos lanzamientos con la hiena en marcha. Si la protección vence antes del ataque el cultivo cae. En el lanzamiento tardío se guarda y restaura con Escudo activo, los tres impactos llegan bajo protección y el cultivo sobrevive. Repetir la orden no crea otro hechizo. En Desierto se controla también la caducidad civil a 31,925 s y el siguiente avance con el mismo trabajador.
- [Control WebGPU en NVIDIA](performance/astra-live-shield.json) con `node tools/guardian/audit-astra-motion.mjs --shield`. Activación a 974,05 s, un único efecto visible con 15 sprites y 5.568 vértices de geometría, tres impactos protegidos y cultivo vivo. Al terminar a 1.009,60 s no quedan efectos ni cuerpos observados. El estado del efecto y el reloj del último envío son lecturas distintas.
- La cobertura del lanzamiento sobre un cultivo se limita a la aproximación admitida con los trabajadores refugiados. Quedan abiertas otras combinaciones de actores y fases de incursión. El caso civil comprueba la caducidad de un hechizo ya existente.
- Pasaron 88/88 controles de Escudo y simulación sin visor. Vite A6 conservó las dos huellas de WASM de W54. En apertura independiente con el paquete compilado, Continuar y Guardar y volver al menú actualizaron la ranura del estuario hasta 378,00 s. La regresión ampliada iniciada en W54 terminó con 224/224, incluidas las oleadas de presión. Las suites se solapan y se informan por separado.

### W57. Escudo civil sin exigir una pose gráfica

Con dos contrataciones al comenzar el tercer día, el lanzamiento seguía la ruta directa de Game porque la admisión de Escudo exigía un único trabajador en llegada o reposo. La orden se aceptaba y el siguiente guardado fallaba con `Native world changed outside its committed resource boundary`. En el perfil independiente, la modificación de la geometría pasa por la misma operación nativa al lanzar y al expirar, con independencia del número de trabajadores y de sus animaciones. WASM comprueba que la operación conserva las rutas y los portones. La captura de las poses de los trabajadores antes y después de esperar al visor queda limitada al perfil histórico.

- En `tests/native-simulation-without-draw.test.js`, dos trabajadores llegan al poblado, se guarda y se vuelve a abrir con la misma protección. Un segundo lanzamiento durante la recarga se rechaza sin cobro. La protección vence a los 20 segundos de juego y se recoge y entrega una sola caja. Una comprobación adicional local sin contrataciones también llegó al guardado sin polígono.
- [Control WebGPU en NVIDIA](performance/astra-live-civil-shield.json) mediante `node tools/guardian/audit-astra-motion.mjs --civil-shield`. El efecto se observa con los dos trabajadores aún pendientes de preparación gráfica. Se recoge la caja a 1.233,50 s y se entrega a 1.237,60 s. Al pausar a 1.237,70 s ambos trabajadores están listos, sin efecto ni errores GPU. En 37,70 s el último mensaje de movimiento lleva el número 19. Esta cifra excluye las otras publicaciones y los fotogramas.
- La política de `scene-motion-publisher.js` reenvía el reloj al cabo de tres segundos lógicos en marcha o uno si hay un golpe activo. Reemplazos, cambios de velocidad, pausas, salidas e invalidaciones de programas se comunican en cuanto el canal está disponible. Con el receptor ocupado se conserva el último estado. Pasaron 56/56 controles de movimiento y cola de publicaciones. El paquete Vite A6 conserva las huellas de ambos WASM de W54.
- Queda abierta la admisión durante incursiones con varios actores. El control de Gran Río con tres animales y un escudo alejado del objetivo exige comprobar también la continuidad de la oleada después del lanzamiento.
- La selección de Escudo y simulación sin visor terminó con 89/89 pruebas correctas (las ocho suites de W56 con la nueva prueba civil).

### W58. Escudo en una incursión sin desplazar las reservas válidas

- El lanzamiento en la simulación independiente comprueba la geometría con Wild Engine. La mera presencia de un hechizo ya no invalida toda la oleada o la huida. El guardado vuelve a comprobar las dos asignaciones activas, los cuerpos distintos y que el mundo del corte cubra sus asignaciones. Caducar el escudo sin contacto propio tampoco exige escoger al primer animal.
- La protección se decide al aplicar el impacto. Una cúpula puede cubrir al objetivo y dejar fuera la posición de ataque. Si el objetivo directo sigue vivo y quedan golpes, cultivo y centro pasan por `requestNativeStrikeSuccessor` y la misma adquisición nativa desde el sitio vigente. Se conserva el símbolo WASM `nav_animal_plan_finished_center` por compatibilidad. Un atacante apoyado en el perímetro del escudo necesita acreditar el contacto o volver a acercarse si ese perímetro desaparece.
- Cuatro partidas con guardado y recarga en `tests/native-simulation-without-draw.test.js`. Gran Río, tres animales, con el escudo apartado o sobre el centro. Cañón, trabajador en huida y facóquero golpeando un plátano, con la cúpula apartada o descentrada sobre el cultivo. En esta última se absorben los dos golpes y sobrevive el plátano. En la otra se destruye un cultivo y se daña el centro. Los cuatro casos rechazan el solape con el animal, la identidad de polígono nula y el desplazamiento del hechizo guardado.
- [WebGPU en NVIDIA](performance/astra-live-wave-shield.json) mediante `node tools/guardian/audit-astra-motion.mjs --wave-shield --rejoin`. Pausa explícita para observar tres animales y el efecto, reanudación, pérdida provocada a 452,05 s y nueva suscripción a 454,45 s. Dos de los ocho impactos absorbidos se resolvieron sin visor a 452,75 y 454,40 s. El centro mantuvo su salud. Al final a 489,30 s no quedaban animales ni escudo. En otra apertura del paquete A6 con `audit-astra-live-package.mjs`, Continuar en Cañón y la salida al menú guardaron la misma ranura a 382 s.
- Vite A6 empaquetó los dos WASM compilados, SHA-256 standalone `bef8a14af1910f0fab3e5052059123290da2a9a2413d4ce8026a243cce64ec2b` y pthread `39f9091ca28aab173a1241cec327a7b907697cdb5173b793d900c2d8622ac2eb`. El standalone de la copia privada coincide con el canónico. El contraste pthread de autoridad pasó los cuatro casos en memoria compartida, creando una instancia nueva por autoridad. Reutilizar la instancia anterior sin retirarla al recargar provocaba el rechazo de generación del mundo en el primer arnés.
- **Pendiente**. En Gran Río, lanzar en (88, 3) cruza dos rutas reservadas. La preparación genérica exige conservar todas las rutas y rechaza la orden. Hay que invalidar solo las afectadas, comprobar las nuevas posiciones y renovar sus reservas. No se cuenta ese rechazo como una regla del juego.
- Regresión de W58 con Node 20.19.0. Pasaron 118/118 pruebas de Escudo, huida de Cañón, recarga de Desierto, pausa de oleada y simulación sin Draw. En otra selección pasaron 53/53 de publicación de movimiento y huida desde Farm. El segundo guardado de diagnóstico del plátano protegido, entre impactos a 376,70 s, también completó la retirada tras recargar.

### W59. Contrato histórico y reconexión de la presentación

- [29 de octubre, campaña de Despertares](https://github.com/dossijeo/wild-guardians-africa/blob/a2983ea1e15d47005d1e60c10ee86153582eb992/docs/qa/despertares/balance-review.md). La política competente de Sabana 712, Mapungubwe, superó 100 noches con 16 cargas ganadas y 15 aplicadas. El control de Sabana perdió tras 47. El [jugador de entonces](https://github.com/dossijeo/wild-guardians-africa/blob/a2983ea1e15d47005d1e60c10ee86153582eb992/tools/native-campaign-runner.mjs) usaba directamente Game.tick y las compras de Game con navegación nativa. Demuestra simulación sin visor. Ejecutarlo hoy por esa misma entrada dejaría sin probar la autoridad de WebGPU.
- [Plan del 5 de noviembre](https://github.com/dossijeo/wild-guardians-africa/blob/a33aac028066fd897a7c428376c43069715f5d41/docs/guardian/integrated-gpu-migration-plan-20261104.md). El Worker y Wild Engine deciden el reloj, las reservas, la economía, las colisiones y los daños. El Host ordena y transporta. La presentación consume intervalos y hechos. La versión histórica contemplaba una posible pausa de seguridad por saturación extrema. La instrucción vigente de Gabriel obliga a desconectar o renovar al consumidor sin detener la simulación.
- [9 de noviembre](https://github.com/dossijeo/wild-guardians-africa/commit/6394feec94f9f3d0d9de6ad1b264c31304a882d4). En `prepareNativeGateMotionAfterGpuFence` se condicionó el commit de un motor a `await source.fenceGpu()`, con secuencia y hora iguales a la propuesta. En esa revisión solo el puente exponía el método en src. Un [segundo cambio](https://github.com/dossijeo/wild-guardians-africa/commit/139a1c14a6de7abf2932a809cc294f9d6b997aa2) trasladó la condición a barreras. La dependencia se observa en la autoridad de [murallas del 21 de noviembre](https://github.com/dossijeo/wild-guardians-africa/commit/53ca24120d8c158be0d4ddae053c6141ba15fbd5) y [recarga del 28](https://github.com/dossijeo/wild-guardians-africa/commit/62f9098b63516686d68111bdde629053dff5aca1). Se conservan las comprobaciones de ocupación, poses, propiedad y vigencia. En el [perfil independiente](https://github.com/dossijeo/wild-guardians-africa/commit/fbad8280f43407a286176b0751400d3896897076), el consumidor carece de voto sobre el commit. El perfil histórico de diagnóstico aún conserva esperas.
- Terra recuperó la apertura del jugador y encontró una partida nueva legítima que falla en la primera incursión. Ocho contratos, 44 plantas y seis trabajadores de regreso a 370 s. Al nacer el animal a 370,50227 s la transición pierde las asignaciones de regreso. Recargar el corte anterior también expone que se exige la misma asignación de paso aunque otro trabajador haya ganado la reserva. **La campaña de 100 noches por la autoridad de producto es obligatoria y queda abierta**. Comprobar política competente, origen del dinero, progresión, contactos, consecuencias únicas, continuación tras pérdida y retorno del visor. Las cifras de octubre son referencias, no objetivos de reproducción exacta.
- Terra reprodujo además la pérdida de un destello de contacto al sustituir al visor después de rotar los 200 hechos de Game en 0,1 s. Es una prueba sintética de capacidad. El Host mantiene ahora los contactos y reparaciones por su tiempo visual, separados del anillo y de las publicaciones de juego. El visor nuevo recibe estos datos al tiempo de la suscripción y deduplica por ID. No se repiten audio, órdenes ni daño. Los efectos ya vencidos se descartan.
- [Prueba física](performance/astra-live-wave-rejoin-effects.json) con `node tools/guardian/audit-astra-motion.mjs --wave-shield --rejoin`. Pérdida a 452,05 s y nueva suscripción a 454,40 s, con event-30 y event-32 una vez cada uno. Se comprueba el contenido recibido y los ocho impactos lógicos. El primer destello de 0,9 s ya había vencido. El control sintético de rotación comprueba el tiempo de presentación y la ausencia de duplicados. Pasaron 254/254 controles dirigidos, la compilación Vite A6 y Continuar desde el guardado de Cañón con salida al menú.

### W60. Continuar con varios regresos a una entrada disputada

Terra generó el guardado `tests/fixtures/sabana712-campaign-home.json.gz` mediante órdenes de partida, sin inyectar trabajadores. En Sabana 712 a t370 hay ocho contrataciones, seis de regreso. La restauración exigía que quien tenía la reserva antes de guardar volviera a adquirirla de inmediato. El planificador había concedido ya la entrada a otro cuerpo y la autoridad fallaba con «Saved Home requires an acquired route before advancing».

Sin consumidor obligatorio, una reserva bloqueada en el regreso civil se vuelve a intentar por planificación ordinaria solo si el cuerpo pendiente sigue acreditado en su posición por el motor. No se fuerza el orden del guardado ni se salta una colisión. Se mantienen los errores de identidad, pose y relevo de incursión. El caso del Worker de producto guarda, recarga, avanza y repite, conservando identidades y desplazamientos legales. Pasan 105/105 en native-simulation-without-draw, animal-motion-publication y worker-game-runtime. La primera incursión encuentra un segundo límite al cambiar la actividad de estos trabajadores. Este corte no acredita una noche.

### W61. Jugador de campaña por la autoridad de producto

El corredor base de octubre no lanzaba el ataque del guardián. El [envoltorio de balance](https://github.com/dossijeo/wild-guardians-africa/blob/a2983ea1e15d47005d1e60c10ee86153582eb992/tools/check_awakenings_campaign.mjs#L78-L80) sí elegía una bendición. Se recupera esa decisión para la política competente, con preferencia por muralla tras pérdidas reiteradas y en otro caso por los vecinos agrícolas. También se consulta la disponibilidad del gesto y el blanco del guardián en cada decisión. Las órdenes pasan por `createSimulationAuthorityClient` y el Worker de producción. El jugador usa coordenadas e identidad de la bestia en el estado confirmado y el origen de ataque predeterminado. Esto no comprueba el picking de pantalla.

- Ejecutar con Node 20 desde la raíz, `node tools/guardian/audit-astra-campaign.mjs`. Definir `WG_CAMPAIGN_OUTPUT` para elegir la salida y `WG_CAMPAIGN_RESUME` para reanudar su checkpoint con estado, decisiones y contadores. `WG_CAMPAIGN_MAX_ADVANCES` limita una sonda y una campaña incompleta sale con error. No hay inyección de carga, avance directo de Game ni confirmaciones de Draw.
- Se exige victoria de Game tras 100 noches, Despertar ganado en evaluación y consumido con cambio de ordinal y carga, ataque con daño conforme al perfil y hechos únicos. La última carga puede quedar sin gastar al obtener la victoria. Una decisión denegada no puntúa. Los cambios de orden o tiempos no se comparan con octubre.
- En `tests/guardian-campaign-player.test.js`, la hiena de la segunda noche de Sabana 714 recibe dos ataques legales separados por recuperación, cae y se retira, con fin de incursión. El mismo identificador y el gesto prematuro no repiten efectos. La prueba aislada de bendición usa una copia con carga de diagnóstico tras comprobar el rechazo sin carga. No cuenta como carga ganada. Pasan 116/116 en guardian-campaign-player, awakenings, native-simulation-without-draw, animal-motion-publication y worker-game-runtime.
- Resultado de campaña en este corte **incompleto**. Nueva Sabana 712 con 8 contrataciones y 44 cultivos, y reanudación del checkpoint a t365, alcanzan t370. Al nacer la incursión quedan seis personas fuera del poblado y se rechaza el conjunto de actores. Cero ataques y cero cargas en esas dos ejecuciones. La política de gasto y construcción sigue siendo una adaptación, aún no hay evidencia de balance.

### W62. Entrada compartida al refugio civil

La partida pagada de Sabana 712 (ocho contrataciones y 44 cultivos) dejó a varios trabajadores fuera al nacer la primera incursión. Una reserva de vuelta retenía indefinidamente el punto final, incluso cuando Game retiraba el cuerpo al entrar al refugio. El caso reproducible parte del guardado de 305 s en `tests/fixtures/sabana712-concurrent-home.json.gz`.

* Para una vuelta civil con retirada lógica al llegar, Wild Engine compara las dos trayectorias y sus relojes hasta la primera llegada más el margen de un paso lógico de 100 ms. Mantiene el rechazo de contacto antes de ese límite. Si el primer contacto ocurriría más tarde, el propio motor impide cruzarlo mientras siga vinculada la reserva anterior. Los cuerpos estacionados conservan su prueba física.
* Game consume la llegada y la retira dentro del avance de la autoridad independiente. La cadencia de Draw y el tamaño de lote del cliente no deciden cuándo desaparece el cuerpo. No se pospone la incursión. Siguen abiertos los casos de incursión que sí alcanza a trabajadores en el exterior.
* El test `campaign Home arrivals` de `tests/native-simulation-without-draw.test.js` comprueba concurrencia, separación de cuerpos observada, ausencia definitiva y los ocho regresos antes de la incursión, alternando lotes a velocidad nocturna. Pasó en standalone y pthread. Selección de simulación sin visor, publicaciones, runtime, jugador, Home y huida Farm 171/171.
* SHA-256 de standalone `2ae39d4766d8479387d5da37178b613b001deb2753b1aa215e81322af0efedc0`, pthread `7e2ac4b052072bccc603c499aade1c05642a02a2a2637737f8e1492b09259c92` y módulo de enlace `baa5f3721ea4dbf6f685128dadcf1ec311171a6db25381fc858b7efab855a9dc`. Se regeneraron los dos binarios por el argumento adicional del plan de vuelta.

### W63. Ataque del guardián antes del primer paso

El jugador virtual puede encontrar al animal en el momento en que la autoridad acaba de adquirir la aproximación. Si faltaba terreno, solicita las regiones indicadas y vuelve a decidir en el estado confirmado, sin repetir pasos parciales. La autoridad acepta la tangente inicial acreditada y conserva orientación y fase al entregar el cuerpo a la física. Antes, Game podía dar por lanzada la magia, perder la ruta durante el relevo y fallar en el avance siguiente.

- El caso de Sabana 712 en `tests/guardian-campaign-player.test.js` parte del mismo t305, pide terreno y golpea al facóquero aún en el origen. Comprueba los tres golpes, un nacimiento, el fin de incursión y los ocho trabajadores en casa. Continúa la cobertura separada de hiena.
- 46/46 en el jugador y `native-guardian-route-handoff`, más build de WebGPU Worker. En la primera ejecución ocho casos del doble de Surface fallaron por omitir la variable local `observedTerrain`. El doble ya declara el mismo valor inicial nulo que Surface. Se repitió la selección completa.
- La ejecución de investigación desde partida nueva registró tres impactos, un amanecer con 10,605745 puntos de Despertar y 40 entregas en el segundo turno. El final del segundo turno reveló otra limitación con tareas sin adquirir. Esta ejecución no acredita todavía una carga ganada y gastada ni la campaña completa.

### W64. Fin de turno con tareas provisionales y una entrega tardía

Una ruta calculada para una tarea todavía puede estar bloqueada por otro cuerpo. Tras la recarga se perdía la pose previa si se podía calcular esa ruta. Sin recarga tampoco se admitía el saldo de una entrega como origen estacionario. Además, una entrega que iniciaba el regreso se confundía con una ruta ajena que ocupaba la posición cero del vector de rutas.

- El puente declara la pose guardada antes de planificar. El motor usa la misma transición para una espera restaurada y para la espera que retiene el cuerpo de una entrega o de un paseo. Verifica tarea, asignación, destino, pose y posición física antes de retirar la tarea. Una vuelta ya adquirida exige el estado de marcha y la prueba de su propio cuerpo. La espera de un recurso visual no interviene.
- Reproducción desde t827, guardado real en `tests/fixtures/sabana712-shift-delivery.json.gz`. Antes fallaba al terminar el turno. Con el cambio hay cobros distintos antes y después del límite, los ocho trabajadores llegan al refugio y no quedan asignaciones huérfanas. La prueba nueva y la de W62 pasan también con pthread. El caso de pose manipulada en `native-idle-home` conserva la denegación y la pose correcta permite volver con el mismo cuerpo y sin nuevo pago.
- Selección de 121 pruebas de jugador, Idle, Home, ciclo de producción y simulación sin visor. Primera pasada 119 correctas, un caso que exigía el bloqueo eliminado y un plazo agotado en la cosecha pausada. Tras actualizar el contrato, 13/13 de Idle y el caso de cosecha aislado pasaron sin cambiar el plazo. Queda independiente la falta de progreso de las tareas que se estorban durante la jornada.
- SHA-256 standalone `7e63b6875d1d27681f180961141856f21d690fc962a9d6d11f32f729a3b99e15` y pthread `b583b6e0d1ea45762eb079064eb53f6dcfc10634ca52e9387f356acf0f308dc1`. Módulo de enlace y Worker sin cambios.

### W65. Objetivo de magia agrícola

Al empezar el tercer día, una orden con coordenadas y sin identificador pasaba la previsualización, pero llegaba al compromiso con un identificador nulo. La autoridad ahora interpreta igual la selección omitida en ambos pasos. El jugador comprueba el destino con `previewSpell` y envía la identidad de la planta, como la interacción de producto.

El control desde la partida de t1177 de Sabana 712 confirma contratación y lanzamiento en el día 3. Rechaza una posición que no pertenece a la planta seleccionada sin hechos, acepta tanto coordenadas solas como identidad explícita y no repite los efectos de una orden duplicada. Antes se interrumpía al procesar las coordenadas. Pasaron 77/77 en jugador, física del Worker, colocación de magia, Despertares y ataque WebGPU.

### W66. Retirada física entre incursiones

El primer avance de la incursión siguiente podía fallar tras un ataque del guardián. En la reproducción de t1692,191 el mapa no tenía cuerpos y los ocho trabajadores ya estaban en casa, pero la física todavía anunciaba a la hiena de la incursión anterior cuando nacía el búfalo. Recargar entre ambas ocultaba el defecto.

El paso físico retira los actores que han salido del grupo tras liberar las caídas y recuperaciones. Desvincula el modelo y su mezclador y libera los recursos del actor. Leer las poses no muta la simulación. El control `a scheduled impact` en `tests/worker-beast-physics-init.test.js` conserva la admisión hasta el paso, verifica las dos tablas y admite otro animal de la misma especie. Antes la identidad seguía activa tras el paso. Pasan la selección de 77 controles de W65 y el empaquetado WebGPU Worker.

Terra repitió desde cero en la misma autoridad y sin Draw. Al cuarto día, con tres noches completadas, sumó diez impactos contra tres especies y 42,697063 puntos de Despertar de juego, sin carga completa aún. Es un resultado intermedio.

### W67. Otra posición de trabajo cuando un compañero ocupa el destino

Prueba nueva en `tests/native-simulation-without-draw.test.js`, guardado `sabana712-stationary-water` de la primera jornada, t274, ocho trabajadores y 44 cultivos. La comparación de 25 segundos con los mismos cuerpos dejaba ocho esperas y ningún riego. El destino provisional coincidía con el apoyo de un compañero, o la reserva no acreditaba un intervalo libre. Rodear el obstáculo manteniendo ese destino no resolvía el ciclo.

Wild Engine vuelve a consultar los puntos de servicio de la misma tarea solo si su destino provisional está obstruido o falla la prueba temporal. Cada alternativa necesita camino, barrido y las mismas reservas de puertas. Sin alternativa conserva el rechazo. El ensayo pasó a siete riegos de cuatro trabajadores. No garantiza que toda distribución tenga salida.

Regresión Node 20.19 con `--test --test-concurrency=1` sobre native-task-start-traffic, native-simulation-without-draw, native-idle-home y guardian-campaign-player, 67/67. En pthread también pasaron los tres controles de entrada compartida, cambio de turno y riego. SHA-256 standalone `ac45168f0342caf6ed7545ad16b72b25bacf9e812994f45da72bd8f33b5628bf`, pthread `539e8cb860b6677d5b952d5ed0c8aa99a08ecfe5d1ffbdc102c6cc08014b2c0d`. Cargador y worker sin cambios.

### W67b. El cultivo bendecido que sobrevive al primer golpe conserva al atacante

Terra continuó el censo de Sabana 712 con una política de diagnóstico que deja actuar a las oleadas múltiples sin lanzar escudo ni ataque contra ellas. Parte de las primeras cinco noches con los 20 impactos del guardián. Al amanecer del día 8 se emitió `AwakeningReady` tras pasar de 97,262457 a 100 y se consumió la carga con `campaign-bless-3920` sobre el mijo plant-1857. Quedaron progreso cero y una aplicación de ordinal 1. No se inyectaron puntos.

`tests/fixtures/sabana712-blessed-millet.json.gz` conserva la partida de t4700,26256. A t4707,38256, attack-4566 dejó la planta viva con un daño de dos. El puente solo reconocía un golpe con escudo y el siguiente paso rechazaba al actor. Ahora reconoce además el impacto agrícola central confirmado con el mismo atacante, ataque, destino, hora y contador sobre el cultivo vivo. La segunda acción consumió el punto restante a t4710,78256. Hubo un aviso de amenaza y una destrucción, sin duplicados. Terra alcanzó el límite diagnóstico de diez noches. La campaña completa con defensa activa en las oleadas sigue abierta.

El control nuevo en guardian-campaign-player falló antes y pasó después. Node 20.19, `--test --test-concurrency=1` sobre guardian-campaign-player, awakenings, awakening-authority-outcome y native-awakening-task-handoff, 24/24.

### W68. Ataques del guardián sobre una oleada y primer Despertar en la misma partida

El guardián ya podía revocar una aproximación o un golpe adquirido contra un único animal. El primer ataque de la sexta noche dejó una orden aceptada y un movimiento sin dueño. El segundo animal aún no había obtenido un corredor. Otro, durante la octava noche, ya había llegado pero seguía sobre el último punto.

* Wild Engine conserva las interrupciones por actor y cuerpo. Comprueba la referencia que existe, bien la secuencia de una solicitud todavía sin ejecutar, bien la asignación y generación de una ruta, bien el ticket del golpe. Una llegada asentada puede preceder al reloj actual si el cuerpo sigue en su extremo certificado. Al levantarse, el mismo planificador de cultivos vuelve a comprobar posiciones, ocupación y reservas. La salida requiere una petición nueva del mismo cuerpo aunque haya acciones de compañeros entre medias.
* Game comprueba cada participante. El impacto vigente de un animal no certifica el estado de otro. El control de pertenencia a la oleada ya no excluye al grupo por una caída. El protocolo gráfico histórico de recuperación de un golpe individual continúa separado del visor pasivo de producto.
* En las pruebas de desarrollo con los guardados reales de Sabana 712, la sexta incursión terminó con cuatro retiradas y 12 impactos. La séptima terminó con cinco retiradas y 15 impactos. En `sabana712-wave-awakening.json.gz`, progreso 98,715288 en t3945, guardian-campaign-player verifica caídas concurrentes, fin de incursión, carga acreditada al amanecer, contratación, bendición, rechazo de la misma orden y avance posterior. En el control de octava noche desde t4530 hubo 18 impactos y seis retiradas, incluido el actor ya en destino. No acredita la campaña continua. Hay lanzamientos de Escudo rechazados durante las caídas pese a ser admisibles para Game.
* El inicio desde cero de Terra con la nueva geometría de trabajo alcanzó dos noches y cinco impactos. Al nacer el búfalo seguían dos solicitudes de regreso en bloqueo mutuo. La transición de incursión borró las marcas de Home. No se cuenta una victoria ni se suman tramos de recorridos distintos.
* Los dos binarios producidos con la receta canónica tienen SHA-256 `d24c87252c379f3d210a1ca49a839eb997f643b17f5a254a7d5118403734afc4` (standalone) y `e8ada2bf577b57144a1c842e7b2308a49519a910a6a30f3e421343150fd79907` (pthread). El cargador de pthread queda en `6b4cf1a923f1447368de2c51ff3ab024bc0f2e54eac02f534f8e5b19922e47bf`. En el mundo con memoria compartida pasaron tanto el cultivo bendecido que admite un segundo ataque como el control combinado de la séptima noche.
* WebGPU Worker empaquetado con las tres opciones de A6. En NVIDIA, `audit-astra-live-package.mjs .cache/astra-worker-w68 sabana712-wave-awakening` abrió por Continuar y guardó en la misma ranura con WorldVersion 1 y checkpoint 3 a 3957,1056. La prueba de pérdida independiente `audit-astra-motion.mjs --wave-shield --rejoin` en Gran Río volvió a conectar el visor a 454,45 con los efectos 30 y 32, sin errores GPU finales. Estos controles miden reanudación y visualización. Es la prueba de autoridad sin visor la que ejecuta los ataques y la bendición.
* Node 20.19.0, 139/139 en `guardian-campaign-player`, `worker-beast-physics-init`, `spell-placement`, `awakenings`, `webgpu-guardian-attack`, `guardian-native-interruption`, `native-pressure-wave-admission` y `guardian-combat`. Pasaron además 43/43 en `native-guardian-route-handoff`.

### W69. Una ruta de regreso puede rodear a otro trabajador

* En el guardado real de la tercera tarde de Sabana 712, dos civiles que se dirigen al mismo refugio cortan mutuamente su salida. Antes, en los 50 avances del control, ninguno recorría un metro. Los dos quedaban a la espera de que se despejara el mismo paso. La prueba no cambia el lugar de trabajo, el instante de la incursión, las órdenes ni las posiciones.
* Wild Engine aplica a tareas y regresos la misma búsqueda local tras encontrar un obstáculo inmóvil. Exige el mismo destino y las mismas reservas de puertas y vuelve a comprobar tiempo, terreno y espacio para todo el recorrido. Si el destino está ocupado, el recorrido está fijado por un guardado o se está reconstruyendo una apertura guardada, no lo sustituye. El rodeo conserva fases y orientación de salida. El primer rechazo sigue disponible si no se puede certificar la alternativa.
* En `native-simulation-without-draw`, `sabana712-return-blockade.json.gz`, los dos civiles avanzan y se verifica separación en cada muestra. El mismo caso pasa con memoria compartida. SHA-256 standalone `89997eaa6ac68a245494300599d48d99faa4c23f49f60a9f9d4e60524b8bab4f`, pthread `8fc670ea3d8ab6747ad57eca54515b784b2e78eb6184113d7f7b718430625a1a`, cargador `ec8a4a7a2c78ab5eabee39c3287bc630f4e22069c695e09644e2e98307c2c3cc`. Cambió el orden de símbolos del cargador al extraer el algoritmo común. Conserva los nombres de las funciones y las firmas.
* El recorrido nuevo de Terra desde cero superó el búfalo. Cuatro noches cerradas, 14 impactos verificados y 62,96692 puntos de Despertar. La quinta encontró siete regresos en curso al nacer el rinoceronte a 2727,5047. Desde el guardado anterior de la tercera noche también hay dos regresos al nacer el búfalo. Sigue abierto el traspaso de varios cuerpos entre caminar y huir. El rodeo solo resuelve el bloqueo anterior.
* 71/71 de autoridad sin Draw y Home (juego, propuestas, reloj y control). Compilación Vite WebGPU Worker y Continuar desde `sabana712-concurrent-home` en NVIDIA, salida guardada a 341,75 sin errores. Esa escena valida regresión de regresos concurrentes, el bloqueo mutuo se contrasta en ambas ejecuciones WASM.

### W70. Una incursión interrumpe los regresos en curso, incluido el regreso tras entregar una caja

El jugador de campaña llegó a una noche con dos regresos y a otra con siete. Game borraba el propietario de un regreso al soltar una tarea ya terminada. Convertir cada ruta por separado tampoco basta. Al soltar la tercera de siete, el barrido de reservas consideraba inmóviles a sus compañeros camino de la misma entrada y les retiraba el corredor antes de leerlo.

* La autoridad comprueba las ejecuciones en la misma hora de nacimiento. Wild Engine coteja el conjunto completo de actores, cuerpos, reservas y poses antes de retirar una sola ruta. El mismo cálculo de pose y el mismo cambio a huida sirven para un regreso y para varios. Se recalculan los conflictos una vez sustituido el conjunto. Los nuevos corredores requieren sus propias reservas. Se mantiene la comprobación de proximidad del animal y la retirada del trabajador que alcanza su refugio.
* La prueba desde cero de Terra falló en la quinta noche a 2727,5047 s, con el trabajador 1560. Reiniciar a 2715 s pasaba porque restaurar Home generaba una solicitud nueva. Reiniciar a 2680 s permite ver la entrega real de mijo a 2713 s. El lector de la entrega perdía los indicadores de cuerpo del campo 19 del encabezado WASM. Ahora los valida, los conserva y rechaza cambiarlos durante la adquisición.
* En el siguiente intento el quinto ataque al rinoceronte coincidió con una ruta recién adquirida, ya dentro del radio de marcha. Game todavía decía que corría. La interrupción coteja la marcha que realmente ejecuta el cuerpo y la proyecta en Game desde el primer instante. Se conserva el control nativo de titular, generación, reloj y marcha. Desde 2680 s se comprobó la retirada y el hecho RaidEnded a 2791,48 s. Ese diagnóstico terminó por su límite de 90 avances.
* La campaña distingue una reanudación externa, incluso con contadores que afirman haber completado el objetivo, de una ejecución completa desde cero. Solo esta última puede emitir `CAMPAIGN_SUCCESS`. La estrategia trata las pérdidas de un historial antiguo sin desglose como desconocidas y mantiene una elección de Despertar válida.

Pruebas reproducibles con Node 20 en `tests/guardian-campaign-player.test.js` y `tests/native-task-settlement-proposal.test.js`. Los guardados comprimidos proceden de la campaña, sin adelantar la carga de Despertar. El de 2725 s cubre el corte próximo al nacimiento. El de 2680 s cubre el transporte, la entrega y los ataques posteriores con el intervalo del jugador. Se comprueba que los participantes se refugian y que los ataques cambian la salud según las reglas.

SHA-256 del WASM independiente `4b7c3d558993abb7e6c0280acfbe3ced695c13e67643402face6240f3e981f29`, del pthread `4dbeb04737cec10efe4f5a998da55e039b259ea4ad8a19f71b8058938bc2238c` y del cargador `6ce85ca38ae5370d84c2242324d3cc7985a9ff14993eb92698bf42db160db433`.

En la primera selección de regresión pasaron 192/192 con encuentros, contactos próximos, portones y viajes de vuelta. Tras corregir también la entrega y la marcha pasaron 124/124 de campaña, impacto del guardián, encuentros y recursos de entrega y Home. En el control local con el núcleo compartido pthread pasaron los tres recorridos y las dos comprobaciones del jugador. La primera copia de ese control omitió dos importaciones de las pruebas nuevas. Se repitió con ambas presentes.

La build WebGPU Worker del último cambio abrió en NVIDIA mediante `audit-astra-live-package.mjs .cache/astra-worker-w70b sabana712-delivery-return-birth` y guardó en la misma ranura a 2690,25 s con versión de mundo 1 y checkpoint 3. Es una verificación del transporte, anterior a la incursión. El intento anterior desde 2725 s también abrió la partida, pero «Guardar y volver al menú» durante la huida quedó bloqueado. El mensaje de caída física es genérico. El formato de vuelo solo puede acreditar una pareja y hay varios Home. Queda abierto el guardado de ese conjunto, además de huida ante una oleada, encuentros en corredores cruzados y composición con otras estructuras. Esta prueba acredita una incursión nocturna con un atacante, un centro y regresos con espacio de paso. No acredita la campaña completa.

### W71. Lanzar Escudo con otros cuerpos en caída

Desde el guardado de 4530 s, cuatro ataques legítimos del guardián dejan cuatro animales en caída mientras otros dos mantienen objetivos. La comprobación de Game acepta el terreno libre y rechaza el disco ocupado. Antes, la autoridad sin visor respondía a ambos con una exigencia de presentación. Ahora reconoce las interrupciones físicas vigentes por actor y conserva la comprobación de ocupación y reservas de Wild Engine.

En `tests/guardian-campaign-player.test.js`, el Escudo libre en (83, −9) se activa una sola vez. No gasta dinero, sí inicia el enfriamiento, respeta las caídas, no se duplica al repetir la orden y caduca con la simulación. El control primero exigía un débito inexistente y se corrigió de acuerdo con `cast`. Pasaron 66/66 entre jugador, colisiones, autoridad, caducidad civil y en incursión, redirección y guardián.

Queda abierto el Escudo válido en (81,5, 12). En el corte de 4564,285 s el actor 2707 aún tiene una solicitud pendiente (modo 1) y el 2708 una ruta adquirida (modo 2). Ambos objetivos quedan cubiertos y las dos aproximaciones directas entran en la nueva huella. La autoridad llega ya al control espacial, que rechaza cambiar esos corredores. La existencia de otras caídas no justifica ese rechazo.

### W72. Fin de turno cuando el disco de parada afecta a una entrega

En el sexto día de la campaña, desde Sabana 712 a 3291 s, la parada del trabajador 1950 suspendía por proximidad el corredor de 1949. El segundo conservaba una caja pero ya no podía acreditar su movimiento ni un traspaso. El siguiente avance de reloj fallaba en Wild Engine, incluso sin Draw. El guardado previo reproduce el fallo con los binarios de W71.

Se evalúa el conjunto de paradas antes de adquirirlo. Si el cierre de conflictos arrastraría una entrega ajena sin la transferencia de su caja se descarta la propuesta provisional. Ambos movimientos conservan su validez y el paso siguiente puede volver a solicitar la parada. No se ampliaron radios ni se alteró el reloj. El error de una publicación incongruente identifica el tipo de solicitud también en ausencia de un visor.

* `tests/native-simulation-without-draw.test.js`, `sabana712-shift-overlap`. Entregas únicas de tres cajas, conservación del porte y de la separación, siete trabajadores en casa sin tareas asignadas. 398/398 en la selección de simulación, jugador, parada de transporte, llegada y paseo. El mismo caso pasa además en pthread.
* SHA-256 standalone `07aa1674e2977d41ddafe9400dae4f955582d8d24c0c1322fa99c2d533a54001`, pthread `7d1d6ab0e6e878d9de2d149811f30d195a21e51640d68e9c0e8307caa51f5e25`. Cargador y worker sin cambios. Vite WebGPU Worker y menú del paquete en NVIDIA desde el mismo guardado, salida con nueva escritura a 3296,95 s y cero errores. La salida precede a la parada; la verificación posterior es de simulación.
* En otra ejecución desde cero se alcanza la sexta incursión. Dos animales en retirada se quedan sin avanzar tras los impactos del guardián. El reloj global sigue corriendo y la noche no termina. Investigación abierta.

### W72b. Evidencia de progreso auténtico en el jugador

El validador exige una secuencia de balances desde el progreso de entrada, la historia añadida por cada evaluación de día y una única carga al pasar del umbral, sin comparar los recorridos con octubre. Coteja la hora del hecho dentro de esa misma evaluación de Game. El control de tres amaneceres agrupados es sintético. Rechaza saldo final, procedencia, historia u hora adulterados, un identificador repetido y cargas omitidas o extra. La prueba con Worker reproduce el amanecer real, contratación y bendición después de una serie de ataques. 13/13 en `tests/guardian-campaign-player.test.js`.

Terra comprobó además desde una partida guardada de la sexta noche que el jugador completa las noches sexta y séptima, alcanza la carga a 4200 s y la gasta en plant-1857. En la octava reaparece el rechazo espacial al Escudo sobre las rutas de acercamiento. Esta continuación diagnóstica no se suma a la campaña desde cero.

### W73. Huella de cada animal tras el impacto del guardián

En una campaña desde cero que superó el cambio de turno de W72, la sexta incursión no terminaba. El tiempo de partida superaba 4200 s, pero el reloj diario se quedaba en 600. De cuatro facóqueros, dos seguían en retirada y sus raíces distaban 1,84 m frente a 2,20 m de radio combinado. La partida de 3500 s reproduce el fallo de separación con el primer gesto.

La validación de la raíz en el paso de Rapier se aplicaba únicamente en Desierto, con el primer animal. Se toma ahora cada cuerpo que conserva una interrupción nativa por impacto. El prefijo físicamente admisible debe respetar el terreno, los discos vecinos y los corredores adquiridos. Se publica en el índice de Wild Engine para el siguiente cuerpo. Se conserva la pose resuelta por Rapier. No se suprime el veto de colisión, ni se impone el resultado de una trayectoria anterior.

* Rojo previo en `sabana712-wave-landing`, cuerpos 2275 y 2278 a 3519,58 s. En verde la misma rutina del jugador verifica impactos, caídas simultáneas, separación en las muestras, retirada de todos, fin de incursión y cambio de día. También cubre la oleada anterior al primer Despertar. 50/50 en jugador, interrupciones nativas del guardián, inicialización de física, combate y checkpoint de caída.
* Vite WebGPU Worker y paquete en NVIDIA. Continuar desde 3500 s y salida con nueva escritura de la misma ranura a 3521,98 s, sin errores. La campaña sin Draw verifica las retiradas. No se atribuye al menú la secuencia de ataques del jugador virtual.

### W73b. Primer Despertar de una campaña iniciada desde cero

[Registro parcial del jugador](performance/astra-campaign-first-awakening.json). Terra inició Sabana 712 en el Worker de autoridad con física nativa, sin Draw ni GPU. Los dos módulos utilizados en copia coinciden por SHA-256 con los publicados en 9ed1d087a. El hash del WASM es el de W72. No es una comparación binaria de todo el programa.

* Antes de gastar la primera carga se confirmaron 47 impactos del guardián. Al evaluar el día siete la progresión pasó de 97,27542 al máximo de 100. Tras la contratación, Game emitió BlessingApplied para plant-2103 en el mismo amanecer. Se comprobaron los siete informes diarios, la carga y el gasto frente al registro del Worker.
* Siete incursiones completas. El último estado publicado a 4645,101614 s acumula 55/55 ataques verificados y una carga ganada y usada. En la octava incursión hubo un Escudo rechazado sobre una ruta y otro aceptado tras el siguiente impacto. El avance siguiente falló en la ejecución nativa. La ejecución se mantiene incompleta. Ninguna continuación de diagnóstico puede cerrar las cien noches.

### W74. Varias aproximaciones al cultivo al lanzar y retirar el Escudo

En el guardado real de Sabana 712 a 4530 s, cuatro impactos del guardián dejan dos destinos bajo un Escudo legal centrado en (81,5 m, 12 m). Uno conservaba marcha adquirida y el otro su solicitud pendiente. El veto a la segunda ruta era artificial. En el control previo la orden fue rechazada.

* Wild Engine obtiene el conjunto de cultivos cubiertos y las reservas afectadas por la huella. Valida origen, poses y reloj antes de modificarlos, detiene juntos los corredores y conserva las solicitudes por su secuencia, sin fabricarles una reserva. El puente mantiene el contacto por actor hasta su retirada y reutiliza la regla de llegada al escudo o al cultivo. Caducar el escudo durante otras caídas tampoco exige que todos los animales compartan fase.
* En las pruebas de campaña se conservan los objetivos, las reservas y las raíces, la repetición no tiene efecto, los impactos protegidos usan la identidad correcta y la oleada termina tanto con nuevos ataques del guardián como sin ellos. El control de suelo ocupado sigue rechazando la orden. Pasaron los tres recorridos con el núcleo pthread compartido.
* SHA-256 standalone `8bba0866eb27930ef2e820afee1a1b6e65d5725262bb77febf294358aea042f3`, pthread `33f71aa301e81e8d138ff434e1da3c166b7fe33168280ad47a6901a95b30f982`. El cargador generado añade la exportación de contactos. Vite WebGPU Worker y NVIDIA abrieron el guardado desde el menú y guardaron a 4553,25 s sin error. Esta prueba precede a la orden y a la corrección del relevo antiguo que se describe debajo.
* En el recorrido desde cero, Terra confirmó la primera carga y su gasto sobre plant-2103, el Escudo aceptado a 4634,10 s y nueve noches completas. No certifica cien. En otra reproducción se omitió ese primer lanzamiento y a 4645,10 s el siguiente escudo reveló otra causa de invalidación. Un camino pendiente hacia un cultivo exterior puede atravesar el borde del hechizo. También sigue rechazado el caso de Gran Río con dos aproximaciones a centro. Ambos quedan separados del control de cultivos cubiertos.
* En la regresión amplia pasaron 107 de 109. Los dos fallos del relevo anterior durante una caída ya se reproducían con el binario W72 y las fuentes de W73b. La publicación anticipada de la huella de W73 invalidaba la revisión reservada para caducar el escudo. En ese subpaso de un solo cuerpo sin otros corredores se comprueba el terreno y se publica la raíz inmediatamente después de consumir el cambio, antes del sucesor. No se relaja la comprobación de revisión nativa. Con la corrección pasaron 9/9 dirigidas de `native-raid-shield-reroute` y `guardian-campaign-player`, incluidas las dos fallidas y la revocación adulterada. No se repitió aquí la selección completa.

### W75. El Escudo también corta el acceso a cultivos exteriores

La campaña desde cero, con el candidato anterior a fa3baa36d, completó diez noches, 115 impactos verificados y un Despertar ganado y consumido. En la undécima, al activar el Escudo cerca de (83,16.5), entró en espera un cuerpo que aún no tenía primera muestra de rumbo. Otro orden de lanzamiento en la octava dejaba una solicitud de acceso rota. En ese caso el centro del cultivo distaba 2,12 m del centro del Escudo de radio 1,95 y su punto de servicio quedaba dentro.

- `mutationBlocksSuffix` verifica los segmentos pendientes con el disco del animal tanto para recorridos reservados como para solicitudes que todavía no figuran en el índice. La autoridad recoge las paradas efectivas de WASM. Se conserva origen, cuerpo y solicitud. Solo en entrada sin muestra se usan el rumbo y la fase iniciales.
- Si queda bloqueado el punto de servicio pero el cultivo sigue fuera, Game propone otro mediante `reachableApproach`. WASM comprueba la huella viva, el alcance y el trayecto. El cultivo no hereda la protección. Si un compañero reutilizó la ranura revocada, la nueva reserva adquiere otra libre. Si aún no hay salida se conserva la espera.
- `tests/guardian-campaign-player.test.js` repite las dos oleadas con los guardados de t4620 y t6525,339. Exige nueva aproximación válida o espera física, impactos y fin de incursión. Los dos casos también pasaron en pthread. El paquete WebGPU Worker desde Continuar llegó en NVIDIA a guardar t6544,339 en el segundo caso, antes del lanzamiento. Las oleadas completas se comprobaron en CPU.
- SHA-256 standalone `0dc6db4f366c7d691a371f19252fbfc74e129217a78c0f574ffbfc876c2eb1b1`, pthread `5518a973c6152674d58ce034ffdf49ad17601032155eed7d3fb4559cee107ff2`. Cargador sin cambios.
- La reanudación diagnóstica desde la noche 11 llegó a 14 noches y 213 impactos acumulados antes de una derrota económica. No acredita cien noches. Se mantienen aparte el ataque contra un cuerpo en espera y el Escudo que invade varias reservas de centro.
- Regresión 111/111 con Node 20.19 y concurrencia 2 en `tests/shield-placement-collision.test.js`, `tests/native-shield-authority.test.js`, `tests/native-civil-shield-expiry.test.js`, `tests/native-raid-shield-expiry.test.js`, `tests/native-raid-shield-reroute.test.js`, `tests/guardian-native-interruption.test.js`, `tests/guardian-campaign-player.test.js`, `tests/native-simulation-without-draw.test.js`.

### W76. Interrumpir una aproximación detenida

Terra atacó al animal 4091 en t6547,289 mientras esperaba ante el Escudo, antes de que recuperara una aproximación. Game admitía el golpe y el siguiente paso de 20 ms fallaba. El disco seguía vivo pero la reserva había sido revocada. La autoridad buscaba únicamente la trayectoria ejecutable o una solicitud pendiente.

`interruptibleAnimalApproach` recupera también la fuente detenida. El mismo `nav_animal_guardian_interrupt_request` contrasta el cuerpo, la sesión, la secuencia de origen, la marcha y, si está parado, el polígono y la vigencia de la parada. Una petición vieja sin el polígono no tiene autorización para interrumpir esa fuente. En ambos estados `retainGuardianInterruption` entrega la física al mismo cuerpo. No se asigna un corredor ficticio ni se espera a Draw.

La prueba «Guardian interrupts an animal waiting for Shield access» falla sobre W75. Exige inmovilidad previa, objetivo válido, baja de la reserva de Game, un impacto adicional, avance de 20 ms y final íntegro de la incursión. Pasa con WASM standalone y pthread, sin simular confirmaciones. Paquete nuevo con los tres indicadores de WebGPU Worker en NVIDIA, Continuar desde t4620 y guardado t4633,552 sin errores. Este último es un control de integración. El golpe en espera corresponde al recorrido del Worker en CPU.

SHA-256 standalone `6357b6a69b1a01b84164155003e768dc3e891d275f1bf6388a0d553881b4258a`, pthread `ef204d4c742c30d230b4d8c08d4f1c6e257efacb9d05a4dbf94c99a9899a637b`, cargador `84e48b2b5ae711f3e9cc23b5b4dfce88435c508e7be6efb661fa1118fbd32032`. El cambio del cargador es el argumento de polígono.

Regresión 52/52, Node 20.19 con concurrencia 2 en `tests/guardian-native-interruption.test.js`, `tests/guardian-campaign-player.test.js`, `tests/native-raid-shield-reroute.test.js`.

### W77. Coste del terreno en los reintentos de una reserva

El perfil del Worker en la mañana del día 2 atribuyó el 88 % de las muestras a la comprobación continua de segmentos al preparar rutas de trabajo. Los cuerpos ya se habían movido y había que volver a comprobar sus conflictos. La pendiente se calculaba de nuevo incluso en tramos con idéntica geometría.

Se guardan hasta 2048 resultados positivos del cálculo de pendiente, unos 160 KiB por módulo. Para reutilizar un resultado se comparan los cuatro extremos ordenados, radio, margen de error, cota de vadeo, prueba de cauce seco y revisiones de terreno y residencia. Una colisión de índice solo provoca recálculo. No se guarda ningún resultado desconocido. Las pruebas de obstáculos, cauces de interior, puertas, cuerpo, reserva y reloj se ejecutan como antes.

Desde el primer guardado regular del día 2 del piloto con previsión salarial (t611, ocho trabajadores, 46 plantas), mismo Worker, 100 órdenes de avance de diez pasos de 0,1 s y 105 respuestas en total hasta t711. Comparación CPU local en Node 20.19 con otros procesos activos. Son observaciones de ese intervalo, no una proyección al resto de la campaña.

| Magnitud | b2b9df349 | Con reutilización |
|---|---:|---:|
| Comprobaciones de segmento | 1.185.183 | 1.185.183 |
| Muestras de pendiente | 88.972.905 | 1.075.945 |
| Duración observada en segundos | 93,19 | 21,42 |

La prueba de reintentos de `tests/spatial-execution-clearance.test.js` repetía 3.200 muestras adicionales en W76 y ahora ninguna. Cambiar el destino 1 mm obliga a recalcular, retirar el terreno da desconocido y reponerlo vuelve a muestrear. La prueba contigua de intrusión entre puntos sigue comprobando un polígono nuevo sobre un tramo ya recorrido.

WASM SHA-256 standalone `df8fa977c7157dba1eee0d107b780e49c9dc4876219ca1084036f21caddfa30e`, pthread `5b710678236ad08f99834968fc57aee602f33ba5564a0a0c9e0f777cee616540`. Cargador conservado. El paquete WebGPU Worker llegó por Continuar a t4556,835 desde `sabana712-wave-guardian-shield` con guardado y sin errores en NVIDIA.

Regresión conjunta W77 y W78, 121/121 en Node 20.19 con concurrencia 2, `tests/spatial-execution-clearance.test.js`, `tests/spatial-native-route-execution.test.js`, `tests/spatial-native-route-timing.test.js`, `tests/spatial-native-route-reservations.test.js`, `tests/spatial-native-gate-sweep.test.js`, `tests/spatial-native-gate-transactions.test.js`, `tests/spatial-native-gate-mechanism.test.js`, `tests/spatial-native-gate-multiwaits.test.js`, `tests/spatial-native-gate-waits.test.js`, `tests/spatial-native-gate-route-acceptance.test.js`, `tests/guardian-campaign-player.test.js`.

### W78. Un jugador que conserva la siguiente jornada

El recorrido continuo de W75 (Sabana, Mapungubwe, semilla 712) superó los dos cortes del Escudo y terminó en derrota tras 14 noches. Verificó 213 ataques del guardián, una carga ganada y una bendición. El día 14 había 69 cultivos y 122 de saldo. El jugador contrató cuatro personas por 120. Hubo 39 riegos y 12 maduraciones, sin recogida ni entrega. Al siguiente amanecer Game aplicó la derrota con saldo 2 y progreso de Despertar 95,105. No se modifica la prioridad de las tareas ni se garantiza la victoria.

El jugador de prueba usa el precio real de contratación y reserva en siembra y defensa el mayor de dos importes, el salario de la plantilla actual y el previsto para los cultivos vivos (incluida la nueva semilla). Al amanecer preserva `dawnMinimum(state)` antes de contratar refuerzos, manteniendo un primer trabajador si lo puede pagar. No se inyectan monedas, daños ni progreso.

- Solo cambiando contratación, desde el guardado al final del día 13, contrató tres y llegó con saldo 32 al día 15. Verificada la primera siembra a t8469,339.
- Con ambas medidas desde t6525,339, el día 14 entregó por 364, pagó 185 de salarios y 110 de siembra. En el siguiente amanecer se confirmó la segunda carga y se consumió sobre `plant-4619`. El diagnóstico se detuvo tras 20 noches, con saldo 273, 34 cultivos, 338 ataques y dos Despertares verificados acumulados. Ningún rechazo registrado en esas dos mecánicas. No atribuir el resultado a una sola medida.
- Las reanudaciones se conservan como diagnóstico. Solo una salida desde cero con victoria en 100 noches mediante `node tools/guardian/audit-astra-campaign.mjs` puede certificar el objetivo. La campaña usa el Worker de autoridad, sin Draw ni GPU.
- El piloto independiente con previsión de siembra y defensa pero contratación anterior llegó desde cero a once noches, 128 impactos y una carga consumida. Interrumpido en t6952,778 al rechazar un participante durante el avance. Se investiga por separado. Regresión conjunta 121/121 en W77.

### W79. Separar protección del centro e intersección del Escudo con las rutas

En Gran Río, el primer animal estaba ejecutando su ataque. El Escudo a (88,3) cortaba las rutas de los otros dos y dejaba el centro a (83,0) fuera del radio. Wild Engine omitía estas rutas al preparar el cambio de obstáculos y el contrato para sustituir el punto de ataque solo reconocía el radio de un cultivo.

* Se conserva el mismo camino de retirada de la reserva, oferta de otro punto o espera y recuperación. En el centro, al descontar el radio y la separación del animal en la dirección de la aproximación, el apoyo tiene que quedar en el contorno del centro registrado en Wild Engine. En el cultivo se conserva la distancia a su posición. La colisión del recorrido y la protección del objetivo se comprueban por separado. El ataque ya válido conserva su identidad. La postura inmóvil conserva el tipo de objetivo.
* `tests/native-simulation-without-draw.test.js`, casos `divert` y `cover-and-divert`, incluyen la adquisición del Escudo, el cruce previo y posterior, el guardado con el efecto vivo, el rechazo de un origen modificado, Continuar, la caducidad y los ocho golpes sin réplica gráfica. Ambos pasaron también con el núcleo compartido pthread. Terra probó (89,4), reanudó con 19,8 s restantes y terminó con 472 puntos de 600. Dos colocaciones sobre animales fueron rechazadas.
* `tools/guardian/audit-astra-motion.mjs --divert-shield --rejoin` en la GTX 1660 perdió el dispositivo a 452,05 s y recibió a 454,45 s los efectos vigentes 31 y 34. Hubo ocho impactos distintos y el centro acabó con 472. En el control `--wave-shield --rejoin` el visor faltó de 452,00 a 454,50 y los ocho impactos fueron absorbidos. Ambas lecturas terminaron sin errores gráficos adicionales. Con las tres opciones de producto de W52, `tools/guardian/audit-astra-live-package.mjs .cache/astra-worker-w79 gran-rio712-pressure-center-strike` abrió Continuar y guardó a 457,70 s en la misma ranura con mundo 1 y checkpoint 3. Esta última comprobación es del paquete y no lanza el hechizo.
* SHA-256 independiente `1ca7345b15da8ab6da400a95bfb610aabb1959a29db280bd0059578f503306b2`, pthread `e7349eb759a2c719f681317cc264f85cb082cf951bbc98b2e2cdfcbf760f729a` y cargador sin cambios `84e48b2b5ae711f3e9cc23b5b4dfce88435c508e7be6efb661fa1118fbd32032`.

Pasaron las nueve comprobaciones de Escudo y guardado sin visor de `tests/native-simulation-without-draw.test.js` con `--test-name-pattern="Shield retains existing leases|shield survives a save|shield is"`. La selección ampliada de seis módulos sigue en curso. Los límites de barrera y hoja del replanteo permanecen abiertos.

### W80. Nacimiento de oleada durante los regresos al refugio

Una estrategia de Terra encontró el primer caso el día 12, dos regresos de ocho trabajadores y siete facóqueros. Otra partida, desde cero con el presupuesto de W78, superó 21 noches y llegó a la misma frontera el día 22. En este último caso regresaban dos de siete trabajadores y nacían siete facóqueros y una hiena. El último estado publicado antes del error estaba a 12.973,044 s. No hubo derrota económica. El registro acreditó 348 ataques con daño, tres cargas ganadas y tres bendiciones consumidas, sin rechazos de estas órdenes. Sigue siendo un resultado parcial.

Game y Wild Engine exigían que no quedaran civiles fuera del refugio, aunque se conservaran sus rutas Home. La conversión de regreso a huida usa ahora la misma operación para un atacante y para una oleada. Se comprueba cada actor contra su cuerpo y su permiso en la hora de nacimiento. El censo físico de la oleada cuenta las identidades declaradas y los regresos al refugio con origen válido en la misma incursión. Los demás cuerpos impiden la admisión. La elección de destinos y los barridos siguen siendo responsabilidad de Game y Wild Engine. El guardián comprueba el mismo conjunto de trabajadores antes y durante la interrupción. El visor no interviene.

* Las dos partidas se conservan como `sabana712-return-wave` y `sabana712-return-wave-mixed` en los fixtures de campaña. El ensayo del día 12 llegó al 13 con 21 impactos del guardián y un solo RaidEnded. Se detuvo por el límite diagnóstico de 170 avances. Con un intervalo de 0,05 × 4 y sin atacar, Terra comprobó que los dos trabajadores 4361 y 4366 alcanzaban el refugio, que el reloj seguía cinco segundos más y que no se solapaban los cuerpos muestreados. Desde el guardado del día 22, la campaña reanudada ya superó 25 noches. Ninguna reanudación externa acredita el cierre.
* Pasaron 12 pruebas seleccionadas de campaña, oleada, retorno, espera y entrega sin visor en `guardian-campaign-player.test.js`, `native-animal-crop-cohort-control.test.mjs` y `native-simulation-without-draw.test.js`. El negativo añade un cuerpo ajeno sin Home, comprueba el rechazo, lo retira y consigue la admisión. Con memoria compartida pthread pasó el regreso simultáneo de la noche 12. La primera ejecución privada encadenó dos cargadores Node y no llegó a cargar el JS candidato. Se confirmó con la función realmente importada y se repitió con un único cargador.
* El paquete WebGPU Worker se compiló con el perfil de W52. La primera apertura de `sabana712-return-wave-mixed` alcanzó la partida y agotó el plazo al buscar «Continuar» tras guardar. Una segunda apertura sobre el mismo paquete con lectura adicional de los textos de salida leyó el guardado de la misma ranura a 12.983,403 s, mundo 1 y checkpoint 3. No prueba la salida en cualquier punto del regreso. Siguen abiertos el guardado durante regresos simultáneos, el solape con el movimiento de hojas y los contactos físicos entre varios participantes.
* SHA-256 independiente `fc32952810ffe969371b55226be7f38faaf36b919aee82ecd5096cb6ae9a538f`, pthread `20b6cd7296dfdaf9986037667e7bd1549a3b2dc4aee685727c578c8a5d4d563f`, cargador `84e48b2b5ae711f3e9cc23b5b4dfce88435c508e7be6efb661fa1118fbd32032`.

### W81 · Guardar y continuar los regresos interrumpidos por una incursión

* En los guardados de campaña de W70 y W80 una huida de varios trabajadores seguía por las rutas generales en vivo, pero el checkpoint anterior solo describía el vuelo de un participante con sus compañeros a cubierto. El censo de `shiftReturns` guarda la incursión, nacimiento y los participantes aún fuera con sus destinos y fases. El lector cruza estas filas con Game. No guarda asignaciones GPU, corredores ni identificadores físicos caducados. Recupera las peticiones de regreso desde las posiciones confirmadas y vuelve a comprobar el paso. La postura de carrera del instante guardado no autoriza a avanzar hasta tener corredor.
* `homeReturnCensus` comprueba también la restauración de la oleada y exige que cada cuerpo adicional pertenezca a un regreso de esa incursión. Los regresos independientes no son el transporte de una caja. En ausencia de Draw, Terra reabrió las dos muestras y el lector rechazó 8/8 alteraciones de posición, identidad, número de participantes o nacimiento. El corte de 2.727,604 s tenía tres regresos en curso, dos pendientes y tres personas ya a salvo. La prueba `tests/native-shift-return-checkpoint.test.js` parte de esa jornada y de las oleadas de siete y ocho animales. Exige guardar, recuperar posiciones y fases, guardar de nuevo y llegar al refugio sin repetir el nacimiento. Ninguna prueba exige la misma trayectoria posterior.
* La regresión ampliada que quedó corriendo sobre W79 acabó 139/139. La continuación diagnóstica sobre W80 llegó a 34 noches, después falló una mutación de terreno el día 35. No acredita 100 noches ni una partida continua.
* Pasaron 15/15 seleccionadas en Worker y los tres recorridos con memoria compartida pthread. Build de W52 y dos aperturas desde «Continuar» en NVIDIA con guardados de esta prueba. Al guardar y salir se leyó la misma ranura con mundo 1 y checkpoint 3 a 2.731,604 y 12.979,753 s. Quedan por acreditar los cortes con contacto físico, hojas simultáneas y otras fases de la incursión. No se infiere su validez de estas aperturas.
* SHA-256 independiente `6d4fea1ad80c381c9ab47a821d03733e140cc16ed3ea072d410d11a6519d348a`, pthread `5c03664b01ac1adfc4c699d367423151f12378c27417aa7801428bed938fbb3d`, cargador `b68be2f75d012de6b26332eff2798f051500571caeb97de4ffeef9f7c1ac2178`. El cargador añade la exportación `nav_intent_restore_return_flight`.

### W82 · Contratar y plantar en el mismo instante

* En la continuación del día 35 una contratación adicional generó una petición de llegada sin espacio inmediato para otro cuerpo. La secuencia de intenciones cambió, pero el reloj solo se actualizaba al instalar un cuerpo. El siguiente cambio de terreno devolvía `unsupported`. Una compilación privada separó los predicados de la guarda nativa y confirmó `clockIntentSequence != intentSequence` en la propuesta de tipo 9 con siete cuerpos. Se conserva esa guarda. Al registrar nuevas llegadas, la autoridad confirma cualquier declaración pendiente en el mismo instante lógico, incluida una llegada que deba esperar sitio.
* `tests/native-shared-clock-admission.test.js` parte del checkpoint de campaña a 20.714,062 s, contrata después de 21 avances, exige el rechazo de la parcela obstruida, siembra mijo en la parcela libre con retirada de una decoración y comprueba la repetición de la orden y el avance siguiente. Antes fallaba al plantar. Ahora pasa con el Worker normal sin Draw. Son 86/86 pruebas de ingreso de trabajadores, terreno, siembra y reservas. La continuación ya pasó la noche 35. El build de W52 arrancó este guardado en NVIDIA y leyó el mismo slot al salir a 20.718,262 s. Esta apertura comprueba Continuar, la secuencia completa de órdenes se verificó en Worker.
* No cambian los WASM. Se corrige el orden de las dos huellas en la anotación de W81, cotejadas directamente con los blobs de `bbd6903e8` y los dos archivos instalados. La prueba nueva de 100 noches comienza con el JS de esta revisión y el WASM independiente de W81, sin progreso importado.

### W83 · Ataque y despertar con pérdida de Draw durante la oleada

* El jugador de campaña comparte las decisiones de ataque y bendición entre Node y navegador en `tools/guardian/campaign-actions.mjs`. La prueba `node tools/guardian/audit-astra-motion.mjs --campaign` abre el corte ordinario de la séptima noche, con progreso 98,715288. Usa la autoridad de producción sin puerto obligatorio y un visor WebGPU conectado como observador. El cierre de cien noches sigue exigiendo partida nueva.
* Antes, la ruta nueva podía adelantarse a la última pose de caída y provocar `Native animal variant unavailable`. El visor conserva el último programa y pospone el cambio de animación hasta que la pose deja de ser física o de estar en reconciliación. Comprueba también ese estado después de preparar los recursos. La regresión reproduce 200 consultas mientras está ocupado, un solo reintento al liberarse y ninguna publicación adicional. La simulación no recibe una barrera nueva.
* Edge y NVIDIA GTX 1660. Se provocó la pérdida a 3954,00 s. El segundo de 15 impactos con daño se confirmó a 3956,85 s (evento 4073), antes de conectar la escena nueva a 3958,50 s. En el envío de 3982,55 s había cinco animales visibles y tres poses físicas aplicadas. Se controla pose física o ruta activa porque exigir una ruta durante la caída descartaba una imagen válida. El recuento atañe al estado enviado al renderizador, sin atribuir trayectorias idénticas ni comparar píxeles.
* Una sola carga ganada y una bendición sobre `plant-1857` a 4200,05 s, progreso devuelto a cero y repetición rechazada. Dibujo del sustituto a 4201,20 s y reloj de movimiento a 4202,49 s. Sin errores WebGPU del sustituto. Tras destruir el dispositivo se registraron tres avisos del cargador sobre PNG de 1×1 embebidos.
* 147/147 controles de publicación de movimiento, registro de animales, jugador y simulación sin Draw. Sin cambios de WASM en este corte.

### W84 · Caducidad del escudo tras retiradas parciales

* Una campaña nueva desde cero con el Worker de W82 falló en la noche 12. Se redujo al guardado real de 7115 s. Al vencer el escudo a 7175,142 s quedaban siete filas en la oleada, dos de ellas ya retiradas y una en caída. Los registros de física conservaban las dos salidas hasta terminar la incursión. Se omitía instalar la expiración nativa, Game retiraba el escudo al avanzar y el siguiente snapshot detectaba el cambio ajeno a la frontera. Una sonda privada separó las revisiones y confirmó que divergía la de obstáculos. El snapshot solo revelaba la incoherencia.
* Después de actualizar la incursión se liberan los registros físicos de quienes ya salieron, aunque sus compañeros continúen. Se conserva el rechazo si aún hay una caída o recuperación física con dueño. El Worker independiente evalúa la propiedad al vencer el escudo, sin decidirla según los cuerpos presentes al comenzar un lote de avances. No se relaja la validación del mapa.
* `tests/guardian-campaign-player.test.js` reproduce la situación mediante ataques legales, una compra de escudo y el reloj normal del jugador virtual. Antes fallaba al consultar el terreno. Ahora pasa antes y después, retira el escudo una vez y alcanza RaidEnded. En el instante de la caída la respuesta de guardado sigue siendo `physics-active`, que es una limitación de persistencia, aunque la partida continúa.
* 23/23 pruebas del jugador, incluida la nueva comprobación del vencimiento. También se verificó la misma partida con el núcleo pthread de la corrección siguiente. Sin cambios de binarios en W84.
* Ampliación de W84. 78/79 inicialmente. Al mover la liberación tras el avance de la incursión, un paso aislado de física que encontraba una incursión ya retirada había dejado de recoger los registros. Se conserva la liberación al detectar ese cambio al entrar en física, siempre tras el paso del solver. La repetición incluye 8/8 de física y poses, más el caso completo del escudo tras retiradas parciales. Se mantuvo la prueba original del paso aislado.

### W85 · Fin de contrato de una tarea asignada antes de la entrada física

* El turno del día 38 se detenía con una contratación adicional y siete compañeras. Se redujo al guardado real de 22514 s, 25 avances de un segundo y contratar. La entrada ocupada dejó la llegada sin cuerpo. Asignar una cosecha conservó la pose inicial y una reserva provisional. El fin del contrato exigía un cuerpo incluso para declarar la vuelta al refugio.
* La misma validación de la tarea sigue exigiendo turno, sesión, persona, destino, asignación, pose, solicitud previa y ruta pendiente vigentes. Si la pose procede de una llegada aún sin cuerpo se conserva su secuencia en la declaración de regreso, se devuelve la tarea y se libera la ruta provisional. El lector separa esa declaración de una solicitud ejecutable. Con cuerpo se siguen exigiendo la identidad, el disco vigente y la ausencia de otras reservas.
* `tests/native-shared-clock-admission.test.js` observa la tarea asignada, su devolución, el regreso pendiente sin desplazamiento y la llegada al refugio sin perder a las otras siete trabajadoras. Antes se rechazaba el avance del fin de turno. El explorador privado identificó una pose retenida válida y sin cuerpo. Ninguna identidad de la partida interviene en la decisión.
* SHA-256 independiente `013655c437c916417cc01f1ea09b9e333d4b35ded95239dd34100299d7d15578`, pthread `4effcacf34a9dc8b90b141e1f7c9f73f8b7e80374ddbc8d9800e8890e5d601a2`, cargador sin cambios `b68be2f75d012de6b26332eff2798f051500571caeb97de4ffeff9f7c1ac2178`.
* 129/129 pruebas del Worker independiente, llegada, cambios del terreno y conservación de dueños. Ambas regresiones W84 y W85 pasaron también con el núcleo pthread instalado. En una primera prueba directa el auditor llamaba erróneamente a la preparación de estructuras para contratar. Corregido según el despacho del Worker y repetidos ambos casos. Terra pasó desde el día 35 al 40 y siguientes, incluyendo el turno que fallaba. Esa continuación no certifica una partida desde el inicio.
* Build de producto con las tres opciones de W52. Desde Continuar, el paquete abrió el guardado de 22514 s, guardó a 22519,362 s y se leyó el mismo slot, versión de mundo 1 y checkpoint 3. La compra adicional y el fin del turno se comprobaron en las pruebas del motor, no en esta apertura breve.

### W86 · Salida pública al cambiar el turno en Gran Río

* `node tools/guardian/audit-astra-live-package.mjs .cache/astra-worker-w84 gran-rio712-returning-peer --tag-legacy --next-shift` en la distribución Worker de W85 y NVIDIA. El archivo comprimido anterior al etiquetado se importa con versión de mundo 1 explícita, sin tocar su cámara ni el lector de producto. La prueba rechaza añadir esa etiqueta a un archivo ya versionado.
* Desde Continuar a 368 s, dos golpes en la empalizada (120 → 80), una retirada, un fin de incursión, amanecer y contratación por la interfaz. Al salir por el menú y consultar la misma ranura en IndexedDB, día 2, 601,20 s, centro 600, trabajador 27 en ruta y 28 con entrada pendiente, mundo 1 y checkpoint 3. Sin errores ni identificadores duplicados. Otra pasada obtuvo el mismo resultado funcional a 601,25 s. Se verifican el orden y las admisiones, sin fijar identidades, hora ni número de fotograma.
* Cierra el punto 3 de la lista del relevo para este recorrido. La entrada pendiente es física. El consumidor gráfico lento se comprobó aparte reteniendo las confirmaciones en W51.

### W87 · Coste del apoyo durante los impactos del guardián

* Se reutiliza el muestreador exacto de piel en las tres formas de adquirir el modelo físico (directo, prestado y clon). Calcula las filas de huesos una vez por malla y pose. No se conserva la altura de una pose anterior ni se reduce el número de puntos de apoyo. Se mantiene la vía original para mallas no compatibles.
* El perfil de CPU en el tramo del guardado de 7115 s redujo la fracción de muestras que incluían `groundAnimal` de 5679/37211 (15,3 %) a 2748/33403 (8,2 %) con el mismo WASM de W85. Los dos ensayos llegaron a 7208,14 s con 21 ataques del guardián y un Escudo. La carga simultánea de las campañas impide inferir una mejora estable de tiempo real. Son tramos acotados, sin victoria acreditada.
* Las siete pruebas de `skin-sampler.test.js` y `qa-ground-exact-cache.test.js` comparan el cálculo con los vértices originales, incluidas las cinco especies. En la copia de prueba pasaron los cuatro controles dirigidos de oleada, hiena, primer despertar y expiración de Escudo.
* 79/79 con el Worker (incluido el caso aislado de W84), 2/2 con pthread. `audit-astra-motion.mjs --campaign` en NVIDIA con pérdida a 3957,05 s y nueva vista a 3959,10 s. Cinco animales, tres poses físicas simultáneas, carga ganada y bendición aplicada en el siguiente amanecer. Sin errores de GPU.

### W88 · La caja se suelta en el instante de la incursión, incluso sin visor

* `finishCarryRaid` exigía preparador y consumidor aunque la autoridad fuera independiente. La distribución del Worker sin canales gráficos daba `Native Carry raid requires its exact prepared stop` al tercer avance. Ahora la misma propuesta nativa de parada conserva su ruta, cuerpo, reserva, reloj, caja y secuencia de nacimiento. El perfil independiente no solicita preparación gráfica ni espera un envío. Solo el perfil histórico conserva la pausa y las dos comprobaciones del consumidor.
* `tests/fixtures/desierto-carry-moving-gate.json.gz` contiene una cosecha de prueba con dos portones en el recorrido de vuelta, mundo 1, checkpoint 3, 14,60 s. La prueba de `native-simulation-without-draw.test.js` programa la incursión diurna a 0,65 s, con y sin el cultivo restante. Verifica una sola caja libre y sin abono, la huida, la llegada al refugio, los impactos, la retirada y el consumo del resto del avance. Es un caso programado independiente de la campaña.
* `node tools/guardian/audit-astra-motion.mjs --carry-raid` en NVIDIA. Se pausó para inspeccionar la entrega inicial a 14,60 s y se destruyó el dispositivo. La orden de reanudar se envió sin visor. Se soltó la caja a 15,25 s y se abrió una vista del estado de 16,75 s. A 32,90 s se observó en Draw con una sola caja suelta lista y sin errores de GPU. Un golpe al cultivo y tres al centro, una retirada y un final de incursión. Sin simular acuses.
* Pasaron las dos pruebas nuevas en el Worker sin visor. El grupo histórico de 15 variantes agotó el plazo agregado de 120 s con las campañas en paralelo. Se repitió completo con 480 s de margen en copia privada, sin tocar las aserciones ni el plazo del repositorio. Pasaron el grupo y las 15 variantes, incluidos los dos órdenes de retirada y los portones cruzados.

### W89 · La entrega detenida conserva su cuerpo con y sin portones

* Terra partió de la contratación y la cosecha de Sabana 714, con una sola persona, centro operativo y ningún portón. Restaurar el transporte con una incursión diurna programada dejaba una caja incoherente al publicar. Aceptar el evento solo en JS daba una parada bloqueada en el motor.
* La adquisición conserva la entrega para detenerla sin consultar el nombre del terreno. Antes de crear la incursión, cuando todavía no existe `raid`, se comprueban el centro operativo del transportista y los cultivos. La parada y la petición de regreso verifican sesión, asignación, ruta, generación, cuerpo ejecutado, caja y evento. Se retiraron los dos vetos territoriales en WASM. El corredor y los portones continúan sujetos al barrido.
* Las tres variantes de W88 y Sabana pasaron tanto con el Worker independiente como con pthread. La prueba de contratación se corrigió para leer el hecho `HiringConfirmed`, ya que la respuesta del comando lleva valor nulo. Pasaron 33/33 de parada local y remota, incluido el rechazo de otra caja. Build de producto con las tres opciones de W52 y hashes de ambos módulos verificados.
* En otra ejecución de la prueba de NVIDIA de W88, usando el guardado de Sabana obtenido por el mismo procedimiento, pérdida a 1234,40 s, caja suelta a 1235,05 s y nueva vista desde 1236,55 s. Una caja visible, tres golpes al centro y un solo fin de incursión. Los dos planes de amenaza son controles programados. Sigue abierto el caso con mijo vivo en Sabana, así como las composiciones diurnas de mayor presión.
* SHA-256 independiente `d298345d4ba516eb96ee2bfa3a28b55386a410224e95e127ee3c6fde05fd2ef6`, pthread `9ed19f91018e9a8e58def2515402f169d041c926f0bf7901deadb2d3d98e5ce0`, cargador sin cambios `b68be2f75d012de6b26332eff2798f051500571caeb97de4ffeff9f7c1ac2178`.

### W90 · Portador y cultivo en pie

* Una contratación y una orden de plantar mijo en Sabana antes de cosechar el plátano reproducían el transporte inválido de W89. Tras permitir la preselección, el primer segmento de (76,09, 33,10) a (76, 33) devolvía −2. El barrido genérico solo admitía el suelo de Desierto. El de ataque de animal distingue ya suelos secos y vadeables. Se usa ese barrido con el radio y el perfil reales, incluido el punto de servicio alternativo cuando hace falta.
* Se eliminó la prueba de región en la identificación del portador y su refugio. El origen, la solicitud pendiente y el contacto reconocen el vínculo de la entrega detenida. Se comprueba la misma fuente de regreso en la propuesta de movimiento y al armar el golpe. Cuando ya llegó al refugio se exige la retirada de su cuerpo. El reconocimiento de la ruta anterior a la entrega sigue separado de un regreso sin carga.
* `native-simulation-without-draw.test.js` combina plantación viva o agotada con los recorridos con y sin portón. Las cuatro pasaron en Worker y pthread. El grupo dirigido de parada y caja dio 10/10. La partida de prueba usa una entrada diurna programada. En la copia privada el ataque al mijo fue seguido de dos al centro, una retirada y un final de incursión.
* SHA-256 independiente `36644e3d569beeabaf1ed3a16609fc07e3ddff42166f16ca61469a3e6f93ec6e`, pthread `e852be6b38e31ef9b681197d3aeafe2395e9b08022cf5a7c3a29bc809efbe5cf`, cargador sin cambios `b68be2f75d012de6b26332eff2798f051500571caeb97de4ffeff9f7c1ac2178`.
* El paquete de producción conserva ambos hashes. En NVIDIA, misma prueba de desconexión de W88 con la nueva cosecha comprada en Sabana. Dispositivo perdido a 1262,40 s, caja en el suelo a 1263,05 s, nueva vista desde 1264,55 s y una sola caja lista al inspeccionarla a 1277,15 s. Un impacto en el mijo, dos en el centro y un final de incursión, sin errores de GPU.

### W91 · Varios cultivos vivos durante una entrega

El muestreo de la campaña no acreditaba incursiones diurnas. Se programa su nacimiento en un guardado con entrega real y se exige consumir el resto del avance. Con dos siembras pagadas de mijo, antes se rechazaba el segundo cultivo incluso antes de seleccionar objetivo. Ahora se consulta el selector de Game y se valida la planta elegida, su protección y el acceso. El ensayo recorrió los dos cultivos y el centro hasta RaidEnded, con una sola caja en el suelo. No presupone orden entre plantas ni una traza de referencia.

Pasaron 11 controles seleccionados de entrega y parada, incluidos los cinco recorridos sin Draw (con y sin hoja móvil), y los cinco sobre pthread. Sin cambios binarios respecto a W90. La amenaza programada de facóquero es un control de mecánica, no prueba de sorteo natural del grupo diurno.

### W91b · Procedencia del jugador de cien noches

El informe de arranque de audit-astra-campaign identifica desde la primera línea si hay restauración, el reloj, las noches previas y el número de órdenes anteriores. Registra hashes de la instantánea inicial, el checkpoint si existe, el módulo de autoridad empaquetado y el WASM. El Worker recibe los mismos bytes de WASM que usó el arranque para que una compilación en paralelo no cambie la prueba a mitad de inicialización. No se atribuyen estos campos retroactivamente a las campañas iniciadas antes del cambio.

Control acotado a un avance. Partida nueva a cero y restauración en día 46 con 26.120 órdenes anteriores se clasificaron como incompletas, con procedencias distintas. Un archivo cuyo contenido era null fue rechazado antes de iniciar la campaña. Una restauración sigue sin poder certificar continuidad.

### W92–93 · Entrega interrumpida por especie con huella acreditada y guardado durante la huida

El sorteo de día puede producir un león o un rinoceronte solos. El camino de la entrega exigía un facóquero y radio 1,1. Se usa el radio del cuerpo que valida flightCropOriginClear, la identidad de especie y el hecho de nacimiento con la caja soltada al mismo reloj. Se retira el pronóstico de supervivencia del centro como requisito para elegir una planta. Game aplica los daños, incluido el desenlace si el último centro cae. La admisión y restauración del animal con el trabajador ya refugiado reutilizan el caso de cultivo. La recarga con ambos en marcha reconstruye la propiedad de la entrega a partir de los hechos, sin inferirla del bioma.

* Casos de entrega con amenazas explícitas. 15 pruebas seleccionadas, 9 recorridos también con pthread. Sin cultivos el rinoceronte causó la derrota y con dos cultivos ambos atacantes llegaron hasta retirada. La prueba de león guarda en la marcha hacia la primera planta con el trabajador huyendo, cierra el Worker y restaura por el mismo cliente. Un segundo control local guardó y volvió a abrir cuatro veces con el trabajador ya en casa. Una caja y un RaidEnded. Se trata de amenazas de prueba, sin atribuir al jugador de cien noches el sorteo.
* Edge/NVIDIA con el león y dos cultivos, utilizando audit-astra-motion --carry-raid y sustituyendo únicamente el guardado y la especie de la amenaza. Destrucción a 1272, caída de caja a 1272,65, suscripción nueva a 1274,10, una caja lista y seis impactos hasta el fin de incursión. Este recorrido fue continuo con pérdida del dispositivo. La validación añadida después de esta captura permite guardar el par en marcha y se probó en CPU.
* Build WebGPU Worker. SHA-256 standalone c2f14e8f77365bce32b84e218224f3e0fd2770f97da5d86747f3df3b228df20c, pthread d1f02c68db8bb41e3b23dd8a0ca099237fb93eb7b8e2a4d28a9d5e51ec5ae4e6. Cargador y ABI intactos.

### W94–95 · Una salida al refugio para vuelta civil, trabajo y transporte

En las 100 noches con el jugador ampliado, la partida nueva de Terra sobre la base W85 se interrumpió el día 48 (47 noches, 996 impactos y 6 despertares). La cosecha de worker-13992 ya había terminado pero seguía sin un corredor de entrega. Una recarga anterior al final de turno intentaba además avanzar con la vuelta de otras trabajadoras antes de recuperar la acción. En otro recorrido, reanudado, apareció una segunda variante el día 79 con carga. Son diagnósticos independientes. No se suman noches ni se acredita aquí la victoria.

La autoridad restaura las acciones pendientes del mismo instante antes del primer avance. Al nacer la oleada, usa la baja efectiva de la tarea o el depósito real de la caja para reconocer qué hacía cada civil. Wild Engine coteja titular, cuerpo, secuencia y objetivo de carga, y calcula el origen con la pose y el reloj actuales. Valida a todo el grupo antes de liberar rutas. Reutiliza el cuerpo al volver al refugio y mantiene la comprobación de reservas y barridos. La prueba privada sobre el segundo transporte sustituyó por separado cuerpo, actor, caja y secuencia por los de la primera trabajadora. Los cuatro intentos dieron −2 y el conjunto original fue admitido a continuación sin reconstruir el mundo.

- Los dos guardados comprimidos son el estado de campaña, sin cambiar hora, oleada, tareas o recursos. En el primero, siete civiles y diez animales, no se inventa una caja al interrumpir una cosecha. En el segundo, nueve civiles y doce animales, la recarga produjo dos CrateDropped al nacer la incursión en t47575,78594, cada caja en su posición y sin entrega. El reparto de trabajos de una continuación independiente puede variar.
- `node --test --test-name-pattern="a wave releases work" tests/guardian-campaign-player.test.js` pasó 2/2 con la autoridad de WebGPU sin visor, incluidos ataques del guardián, RaidEnded y el grupo refugiado. Repetición local con núcleo pthread 2/2. Vite Worker empaquetado. SHA-256 standalone `84760b94027f5873c67574a3d9db46bdd8125fc0fed34ed89bdc344c67ff79b6`, pthread `6a2ce46ca126a01913c803f7d09f8b8373c5439cab66bfefc4f16da0ec76754d`, módulo `871290831c0ab154e578d630ede79f8ef02ffce17a442ed9497825b1be17624f`.
- Pendiente independiente. La primera desconexión de NVIDIA antes del nacimiento permitió seguir jugando, pero una secuencia posterior de ataques dejó sin sucesor a un animal golpeado al reanudar su marcha a un centro. La sonda local observó −2 a t47702,19. La repetición de CPU a 0,05 s por paso y grupos de cuatro pasos completó la incursión con otro orden de ataque. El positivo headless no cierra este caso.

### W96 · El guardián desplaza un animal que esperaba el corredor de su siguiente ataque

El primer ataque ya produjo su daño. Mientras el animal esperaba el corredor siguiente, Wild Engine guardaba el final del golpe para autorizar el inicio de la siguiente marcha. Un impacto del guardián revocaba la ruta pero dejaba vivo ese permiso. Tras el desplazamiento físico la petición contra el centro fallaba al comparar su posición actual con la anterior al derribo.

Se localizó en requestAnimalRoute al distinguir los rechazos del WASM privado. En NVIDIA y al repetir las 585 órdenes sin visor coincidió el rechazo a t47690,04068 con animal-22869 en (93,37432, 27,92803). Al pasar a física, retainGuardianInterruption comprueba sesión y cuerpo del permiso anterior y lo retira únicamente para ese actor. Conserva la cuota y el daño ya contabilizados. En la repetición sin visor se alcanzó RaidEnded a t47750,42068. El control de regresión usa únicamente las oportunidades de ataque, deja elegir al jugador y cambia la agrupación de pasos. Antes del ajuste también falló, a t47695,74068.

SHA-256 standalone `f35b7eb64e97f396b987b10dcc0cc730383bf57cd17a486c395d31de3604485c`, pthread `484abb203da34208bfe788965972eb5ed33a42a8735171f6d267436f74e5eb24`. Módulo pthread sin cambios. En la primera comprobación del navegador tras el ajuste faltó la geometría física de proximidad del centro. Se incorporó al arnés la opción authoredCenterTemplates de early-worker-options y de la campaña.

Prueba focal `node --test --test-name-pattern="Guardian hit during the approach" tests/guardian-campaign-player.test.js`, positiva con el Worker y repetida sobre pthread. [Evidencia WebGPU física](performance/astra-evacuation-guardian.json) de `node tools/guardian/audit-astra-motion.mjs --evacuation`. Se detiene a petición del usuario simulado para inspeccionar el primer estado, se destruye el dispositivo y se reanuda sin visor. Entre la pérdida a t47562,22 y la nueva conexión a t47577,72 nacen doce animales y se sueltan dos cajas. El observador a t47610,22 muestra los doce animales, dos poses físicas y ambas cajas listas. Llegaron los nueve civiles al refugio. Hubo 36 daños únicos del guardián, un único final de incursión y ningún error adicional a la pérdida inducida. No se exige una cantidad fija de golpes para aceptar otra ejecución.

### W97 · Grupos de día durante una entrega

En la misma entrega, dos hienas rompían la cohorte al aparecer. El primer ensayo privado confirmó por qué sería incorrecto añadir un plan nocturno a la partida. Persistencia rechazó «Wave without pressure plan». Se identifica el grupo diurno por el nacimiento único, el cuerpo de cada especie y su cuota inicial sorteada dentro del intervalo de Game. No se crean datos de presión ni una oleada futura. Se conserva la validación del plan generado para las noches.

Flujo compartido con W94–95 y las oleadas nocturnas. Se usa el origen de la carga al declarar la huida, se admite el conjunto de animales en prepareShelteredRaidWave y se comprueba la reserva de cada objetivo. Al terminar el turno de combate, el cuerpo retirado del refugio aporta su constancia de llegada para volver al centro si sigue en horario laboral. Antes, esa readmisión dependía de la referencia a un animal único. Se probó que otro avance después de RaidEnded fallaba tanto con una planta como sin plantas.

En tests/native-simulation-without-draw.test.js se programa dayPlan.group tras la contratación, la cosecha y el guardado real de la entrega. Dos hienas con una planta o sin ella y facóquero más búfalo con dos plantas. Solo el último caso incluye guardar y reabrir durante la huida. Se comprueban identidad, objetivos, caja, golpes, refugio, fin de la incursión y regreso a la finca. En una copia se desplaza el nacimiento fuera de los 200 eventos, se conserva su información y se rechaza una cuota inicial por encima del máximo de la segunda especie. Son pruebas dirigidas y no certifican el umbral ni el resultado del sorteo diurno de una campaña.

Selección de transporte y parada 18/18 (native-simulation-without-draw, native-task-route-stop-source y native-task-route-stop-remote). Repetición local de grupos sobre pthread 3/3, sin cambiar el WASM de W96. Vite Worker completo. Sonda local de audit-astra-motion --carry-raid con el guardado civil de dos cultivos y grupo facóquero y búfalo. NVIDIA perdió el dispositivo a t1272,00, la caja 22 quedó en (87, −6,406) a t1272,65 y el visor sustituto se incorporó a t1274,10. Una sola caja visible a t1289,75, dos golpes a los cultivos 19 y 17 y siete contra el centro. Un RaidSpawned y un RaidEnded. Quedan fuera de esta evidencia las entregas con varias hojas en movimiento y la salida conjunta de tareas ambulantes.

### W98 · Una entrega, un atacante o varios

El censo diurno registra la cuota original también con un solo animal. En terreno sin motores, la entrega interrumpida aporta el mismo cuerpo y la misma caja al grupo de retornos. Desaparece para ese caso la necesidad de predecir el número del evento, seleccionar el cultivo en una copia previa y parar la entrega mediante una transacción aparte. En el arranque autónomo desde un grupo guardado se ofrece una vez el recorrido de cada civil que huía antes de readquirir los programas animales. Así se comprueba el cruce contra el corredor del civil si ya está disponible. Si no puede moverse sigue pendiente. No interviene el visor.

Prueba dirigida en native-simulation-without-draw, caso «species=lion, Guardian». El mismo jugador de la campaña lanza su ataque tras Continuar con dos cultivos y una caja suelta. En la base anterior el avance siguiente rechazaba un actor. Con el cambio solo del censo, la carga rechazaba el acceso al tratar al civil en marcha como estacionario. Con ambos cambios se verifica un SpellActivated y un GuardianMagicHit para el león, caja única, refugio, impactos distintos y fin de incursión. Los casos sin motor invalidan además una cuota manipulada tras rotar 201 eventos y comprueban la vuelta. Selección de transporte y parada 19/19, repetición sobre pthread 6/6. Piloto adicional de evacuación y vuelos diurnos 27/27. Vite WebGPU Worker completo. Binarios de W96 sin cambios.

Sonda local de audit-astra-motion --carry-raid sobre la entrega de W97, forzando grupo diurno de un león y una decisión del jugador durante la pérdida. NVIDIA perdió el dispositivo a t1272,00, CrateDropped de crate-22 a t1272,65. El jugador obtuvo los eventos 64 y 65 para animal-23 antes de abrir el visor sustituto, incorporado a t1274,20. Caja única visible a t1292,60, dos golpes agrícolas y cuatro al centro, RaidEnded 87. Sin errores del sustituto. La activación diurna es dirigida. El caso con motores aún conserva la parada anterior y requiere comprobar el paso de cada hoja y el acceso al centro tras el cultivo.

### W98b · Despertares y ataques del día 79 al 100

[Recibo del tramo](performance/astra-resume-100.json). Terra reanudó desde la partida exacta del inicio de la prueba de cajas de W95. Se cotejó byte a byte el estado del checkpoint con el JSON descomprimido de tests/fixtures/sabana712-cargo-evacuation.json.gz. Ejecución con el Worker aislado de W95 y su WASM standalone, sin visor. El piloto traía 78 noches, 2.013 ataques y 10 Despertares. Ganó la campaña a t60674,18649, día 101, con saldo 335. Es diagnóstico de Continuar, no certificación desde cero.

Recuento del tramo nuevo a partir del registro de Terra. 13.346 comandos consecutivos, 8.153 eventos sin identificadores repetidos, 22 RaidSpawned y 22 RaidEnded, 21 Dawn y un CampaignWon. Cada uno de los 830 castAttack tuvo respuesta afirmativa, un SpellActivated del comando y un GuardianMagicHit de daño positivo sobre el mismo objetivo. Las tres cargas ganadas y aplicadas dejaron las parejas de eventos en el recibo. El contador al terminar fue de 2.843 impactos y 13 Despertares. Los totales incluyen las noches anteriores al guardado. La prueba continua desde cero se evalúa de forma independiente.

### W99 · Huida diurna con hojas en movimiento

Con la autoridad independiente, el transporte al comenzar la incursión usa el mismo relevo de grupo aun con portones. El modo histórico con Draw conserva su diagnóstico de Stop25. El perfil nativo exige el mecanismo y la geometría registrados, examina el barrido de cada hoja contra los cuerpos y cada corredor nuevo mientras queda movimiento, y solo admite como objetivo una hoja cerrada, asentada y sin reserva. Para el derrumbe del centro se comparte la comprobación de portones con el caso individual. Se conservan el radio y el objetivo al buscar un acceso alternativo si el anterior no cabe.

La retirada del filtro de portones por sí sola dejó dos bloqueos observados. El león y las dos hienas no podían iniciar el corredor asignado al cultivo, y el rinoceronte encontraba un rechazo al derrumbar el centro por la mera existencia de hojas. La planificación del cultivo con portones comprueba ahora el recorrido físico y la del centro vuelve a probar puntos de servicio con la misma regla. En los seis controles con portones de `tests/native-simulation-without-draw.test.js` terminaron el facóquero con y sin cultivo, león, dos hienas, facóquero y búfalo, y rinoceronte con una ruina. Son composiciones dirigidas sobre guardado de transporte, no un sorteo de presión observado durante la campaña.

- 40/40 en transporte, cese, incursiones, recuperación y admisión de hojas. 6/6 con pthread. Build WebGPU Worker y `node tools/guardian/audit-astra-motion.mjs --carry-raid` en NVIDIA con pérdida intencionada, nueva observación y RaidEnded sin errores.
- SHA-256 standalone `4f13b0a4046c099702301b0f6bf00d6e581bc7d190790317a96301c66b43ada8`, pthread `b426da2ede67164fe7b16d4d65aa1bda8db536eb527009ef00844ef0daebeff8`, módulo `9bb34d7cecabf5d064d891437b7d42e8f4e2a4702cf685aa4b045133b006da24`. Sin cambio de interfaz.
- Queda separado el caso de recarga durante el refugio tras la huida. El arranque confundía el grupo de un solo animal con el formato de incursión anterior.

### W100–101 · Volver a trabajar tras guardar en el refugio o durante la huida

El grupo se identifica por su declaración nativa y su guardado, independientemente de cuántos animales lo integran. La autoridad obtiene el corredor con `waveCorridor` incluso para una sola aproximación al centro. De otro modo la falta de cultivo cortaba el guardado con `physics-active` y la recarga en el refugio esperaba el formato individual. Las comprobaciones de correspondencia del destino permanecen.

Cada trabajador guarda su pose de retiro mientras permanece ausente. Se elimina el registro de retorno único y la lectura del último resultado global de Home. La llegada y la recarga alimentan el mismo estado. El retorno exige identidad, época, centro activo y cuerpo ausente. Admite las demás declaraciones de retorno del mismo instante y espera un origen físicamente libre para cada cuerpo. El bioma no decide el permiso.

- 45/45 controles seleccionados de transporte, cruce, incursiones, recarga y retorno. Incluyen Sabana y Desierto al guardar antes de llegar al refugio y Desierto con y sin cultivo después de entrar. Control adicional de cardinalidad dirigido con un segundo trabajador añadido en el refugio a la instantánea, con otra fase de marcha. El binario anterior lo rechazaba en la segunda declaración, ahora ambos recuperan su turno. No se contabiliza como contratación jugada. Dos contrataciones reales con una entrega y una llegada a Farm, o ambas en Idle, aún fallan al nacer la amenaza.
- 8/8 pthread. Build WebGPU Worker y pérdida NVIDIA en `--carry-raid` hasta fin de incursión. SHA-256 standalone `c7e3aa687520b5dde456d278ece7d20ea6c11eea433717bfbe30799bcf23aac8`, pthread `779cdb371d3536e9516b43734ea4cf9f48ca49a037056eb47e166963fa3d217b`, módulo sin cambios.
- Criterio actualizado de Gabriel para el resto de A6. Priorizar resultado jugable y CPU. La hoja se anima, solo se pasa con apertura completa y la ocupación impide cerrar. Se retiran los barridos durante el giro, incluidos los añadidos en W99. Al cargar una caída de animal se mostrará ya en el suelo manteniendo consecuencias y estado lógico. No exigir reproducciones de trayectorias visuales.

### W102 · Paso abierto, ocupación y coste de portones

- La hoja conserva su reloj y la animación de 0,6 s. La ruta espera la apertura completa antes de cruzar. El motor conserva las reservas y respeta el cuerpo que ocupa el vano al decidir el cierre. La salida por el mismo lado solo requiere dejar libre el trayecto y respetar los obstáculos fijos. Un trabajador junto a la salida ya no mantiene abierto el portón por estar dentro de un círculo de giro.
- Wild Engine retira la búsqueda adaptativa de ángulos y los barridos contra cada cuerpo durante el giro. Se comprueban marco y hoja estacionada para los cruces, posiciones extremas para la instalación y la barrera animal según sus reglas. No se promete colisión exacta con una punta que gira. Se conserva la API de consulta, con comprobación del obstáculo fijo en el extremo solicitado.
- La primera simplificación dejó pasar una ruta por la hoja aparcada. Se recuperó esa comprobación fija. La prueba de cosecha con la salida bloqueada también detectó que el compañero no podía apartarse si el destino quedaba dentro del antiguo círculo. La solución usa el espacio que realmente necesita. Se verifican el paso a 0,60 s frente a 0,59, la espera solo en el portón ocupado, dos entregas y recargas desde espera, ida, acción y vuelta.
- Coste local con `node tools/guardian/audit-astra-gate-cost.mjs 150000`, mediana de siete lotes tras calentamiento. Una preparación de cierre con cuatro cuerpos cercanos, CPU de proceso en µs por llamada. Contra 0c6ef1050 (15.000 por lote), Zarzas 34,4 → 1,15, Empalizada 26,07 → 1,56 y Reforzado 37,47 → 1,25. Pasan de cuatro pares y 16/20/26 evaluaciones a cero. No mide la partida completa, el trazado de rutas ni FPS.
- 123/123 en `spatial-native-gate-*` y `native-task-start-traffic`, ocho recorridos de evacuación con pthread. SHA-256 standalone `0d38b68d82162189ededd51d89e7f4e19b28a7c897963bc880e6f6821601765a`, pthread `f7f88003f822c8b053ae775ef2016acd8da077865f9184f03f2a375f354c8d33`. Cargador sin cambios. Pasaron empaquetado WebGPU Worker y pérdida física NVIDIA en `--carry-raid` hasta `RaidEnded`.

### W103 · Guardar el impacto y reanudar en el suelo

- Si el animal ya cayó o está cayendo, se conserva su posición lógica, salud, carga de ataques y marca del impacto consumido. El Worker prepara la pose final de caída de su especie sobre el suelo local y enlaza con la recuperación. Una nueva carga durante esa incorporación conserva la fracción realizada. No se serializan ni restauran el mundo Rapier, velocidades, contactos ni huesos. El lector conserva la envoltura antigua y toma el impacto consumido de los registros v1. Conserva bajo el reloj del juego los impactos futuros.
- Al reconstruir una oleada, un cuerpo bajo física participa en el censo y vuelve al dueño de la interrupción. No obtiene una ruta ficticia ni una nueva carga. La primera prueba de Sabana detectó una discontinuidad al incrementar el contador de órdenes sin publicar el cambio. La versión definitiva usa el mismo registro de transiciones de Wild Engine y el mismo sucesor al reanudar.
- `node tools/guardian/audit-astra-fall-cost.mjs` mide captura y codificación de una hiena, mediana de cinco lotes con calentamiento, excluyendo carga de recursos, disco y resto del mundo. En 1a59c8f79 el mismo ensayo dio 446.099 bytes y 19.060 µs de CPU (100 por lote), ahora 110 bytes y 18,8 µs (10.000 por lote). No extrapolar a duración de Guardar ni rendimiento de fotogramas.
- 23/23 controles de física y guardado, 4/4 Worker sin Draw, recarga equivalente con pthread y ocho evacuaciones, Vite WebGPU Worker. En Sabana se ejecuta el ataque mediante castAttack, se guarda durante la caída y se comprueba que retoma el movimiento con el mismo daño. En Edge, `tests/browser/worker-active-fall-checkpoint.html` normal, multi, rolling y recovering pasaron con Workers reales en Manglares (132/204/132/150 bytes de registro). La compatibilidad del lector v1 se comprueba con un registro de formato anterior en la prueba de unidad, sin exigir un trazado anterior.
- `node tools/guardian/audit-astra-motion.mjs --grounded` sobre NVIDIA con el Worker normal, pausa explícita de inspección y reanudación. Hiena 21 con salud 28, un cuerpo visible con pose física en t957,90 y de nuevo visible con movimiento a t1007,60, ningún segundo impacto ni aviso de GPU. Estas dos observaciones no miden el primer fotograma de marcha. No acreditan todas las combinaciones de hechizos y evacuación.
- SHA-256 standalone `c0520b610ef07eaa89cd2a1b1daead2b4ddfee0e0154f8d96292a5a0621fc83d`, pthread `7921fd7c1a1a07f0f7c34ae9aacec07d0c16f5030d56aa1268b4743633e1868c`, cargador `b4699293074020763bfb4f901b415e3e8e8a1a025a3f6b084dd7d6155a832399`. Un export nuevo para registrar el cuerpo al restaurar.

### W104 · Contacto de paso y continuidad de la evacuación

En la noche 59 de la campaña independiente, un animal alcanzó al trabajador a 2,194 m sin choque de cuerpos. La primera herida invalidaba incluso la admisión hacia un cultivo de **otro** animal y publicaba un cambio de planificación sin cambio real de posición. El primer rechazo observado fue «Native crop action lost the current game source».

La regla común conserva el impacto, el gasto, el daño y la notificación de juego. Un golpe sin choque que permite seguir de pie conserva la ruta, sin emitir una actualización espacial ni interrumpir la marcha. El choque o la incapacitación sí la interrumpen. Un herido móvil sigue siendo un participante válido. No cambia la exclusión de una segunda aplicación del mismo contacto. La diferencia visible es intencionada, ya no se cae por el primer roce.

- 28/28 controles directos, incluyendo los tres de `tests/frontal-contact.test.js`. 53/53 en aceptación frontal y encuentro nativo sobre la misma candidata JS. Sin cambios de WASM.
- Con la autoridad de campaña instalada sin Draw, el guardado de 35.272,5945 s superó los dos puntos que fallaban y llegó al fin real de la incursión en 35.390,5315 s (evento 30386). Es una continuación de diagnóstico, no acredita cien noches nuevas.

### W105 · Volver a guardar tras levantarse y conservar a quien sigue caminando

- Al guardar una oleada se comprueban también sus interrupciones por magia al obtener los recorridos. En Gran Río dos animales caídos ya no eliminan la ruta del tercero. Una captura de física aislada sin una oleada restaurable no autoriza por sí sola el guardado de ese grupo nativo.
- La disponibilidad para guardar una marcha o un ataque considera la actividad real de la caída. Conservar el modelo cargado después de levantarse no vuelve físico el resto del recorrido. La admisión de una oleada restaurada comparte la misma regla con su captura, incluso para un único animal que ya reanudó la marcha.
- `tests/native-simulation-without-draw.test.js`, filtros `campaign Worker restores a falling|two grounded animals`, 3/3 con Worker de producto y 3/3 con pthread. Sabana, guardado de la marcha después de levantarse tanto en continuo como tras recarga, nueva apertura y movimiento sin daño adicional. Gran Río, dos impactos distintos en 452,00 y 453,80 s, dos animales incorporándose y un tercero con objetivo y progresión propios, sin nueva orden del jugador. Otros 13/13 en persistencia, pausa y codec. Sin recompilar el motor.
- Una regresión ampliada descubrió que la comprobación de W102 rechazaba seis restauraciones de defensas cerradas por una posible posición futura de la hoja. Seguimiento separado del guardado de animales.

### W106 · Recargar el portón que realmente existe

- La recarga de la defensa de Desierto rechazaba el portón 87 por la barrera 24 de la muralla 86. El portón estaba cerrado. El binario anterior a W102 aceptaba el mismo guardado. Cambiar únicamente el extremo de apertura en una copia también evitaba el rechazo. La carga ahora valida la posición estacionada. Una orden de movimiento comprueba su destino y el origen vigente, sin buscar contactos a ángulos intermedios.
- El nuevo control coloca obstáculos a ambos lados de la hoja cerrada y comprueba una sola evaluación por objeto. Se conserva el rechazo de un destino bloqueado. 123/123 pruebas de portones y tráfico con la candidata, más el nuevo control. 47/47 en objetos, paso y giro con el binario instalado. Los seis fallos de `native-pressure-wave-admission.test.js` pasaron con sus guardados originales en el binario final, incluidos Sabana y Desierto con y sin espera. La ejecución amplia iniciada antes de sustituir el binario no sustituye este contraste.
- Repetición del microensayo W102 con 150.000 preparaciones por lote y otras campañas en curso. Cero barridos, medianas de CPU para Zarzas, Empalizada y Reforzado de 1,67, 1,87 y 1,87 µs. No extrapolar a tiempo de cuadro.
- SHA-256 standalone `612a3da90322b2c541390188e669eea7235282d72f6ef24aa923e7c2e1175048`, pthread `00f7cafa42829a5d489ed20c36486835cae54d33965d8a80e648461ba7518859`, cargador sin cambios respecto de W103.

### W107 · Victoria continua con la autoridad de WebGPU sin visor

[Recibo desde cero](performance/astra-fresh-100.json). Terra ejecutó `node tools/guardian/audit-astra-campaign.mjs` en Node 20.19 con `WG_CAMPAIGN_OUTPUT` nuevo y sin `WG_CAMPAIGN_RESUME`. Copia congelada de W95 (referencia be0d58548, hashes de módulo, WASM y estado inicial en el recibo). Manifiesto de 2.519 archivos idéntico tras la prueba. Dependencias de Node externas. La campaña empieza sin partida previa, con el tutorial de Sabana 712, y no abre canales de Draw. Emplea el mismo simulation-authority-worker que el perfil WebGPU independiente. El piloto decide sus órdenes a través del cliente.

- 61.362 órdenes consecutivas desde la primera. Día 101, 100 noches completas, 100 incursiones iniciadas y terminadas, 99 amaneceres y una victoria, saldo 338. El reloj final t60514,39729 difiere de W98, que es otra partida.
- 39.299 identificadores únicos de evento. Se emparejaron 2.920 castAttack distintos con su SpellActivated y con daño positivo de GuardianMagicHit en el objetivo. 100 evaluaciones y 13 cargas ganadas y aplicadas. El recibo incluye los 13 pares y su objetivo. Cero rechazos o errores de esas dos acciones. El piloto comprobó las consecuencias con el estado del Worker. La lectura independiente del registro comprueba órdenes y hechos, sin inferir estados intermedios que el registro no contiene.
- Esta victoria no acredita oleadas diurnas, pérdida de dispositivo, todos los biomas ni cambios posteriores de portones y caída. Las pruebas dirigidas de cada mecánica y el visor se contabilizan aparte. El criterio es respetar las reglas de juego, sin exigir estos mismos conteos en otra partida.

### W108 · Evacuar desde la ocupación real y volver a un acceso libre

- Dos trabajadores pagados en Sabana. Uno lleva una caja mientras el otro va a la finca, o ambos descansan. La prueba declara la hora de una incursión diurna y su especie. Antes no se aceptaba la segunda fuente. La autoridad entrega los programas actuales al mismo lote de WASM que ya acepta acciones y cajas, con cuerpo, secuencia y destino propios. Si todos descansan se permite ejecución de rutas inactiva. Se comprueba cada fuente antes de retirar ninguna. Tras guardar en plena huida, ambos se refugian y vuelven. Una sola caja cae si había porte y ninguna si descansaban.
- Terra alteró solo la segunda fila antes de entrar en WASM en ambos lotes. Cuerpo ajeno, secuencia caducada e identidad duplicada devolvieron −2, sin cambios de propietarios ni censo, y después pasó el lote real en los dos casos. Son controles instrumentados, aparte de los del repositorio.
- Al regresar, el primer cuerpo puede quedarse en la entrada. Si un cuerpo detenido obstruye el final, se prueban puntos vecinos dentro de la misma zona de llegada. Se valida el recorrido completo y se conservan las reservas de hojas. Si no hay paso, el reintento de esa llegada se espacia al menos 250 ms de simulación. El reloj y los demás participantes siguen. No se toca el reloj de animación.
- El día 76 de la variante reanudada de W104 dejó el último trabajador justo entre entregar una caja y salir a casa al empezar la incursión. El lote reconoce ahora esa posición de entrega con su destino de refugio. El guardado real en `tests/fixtures/sabana712-after-shift.json.gz` contiene ocho empleados antes de esas dos entregas. Comprobados cobro de las dos cajas distintas, ninguna caída de caja, ocho refugiados y un solo fin de incursión.
- NVIDIA, `node tools/guardian/audit-astra-motion.mjs --after-shift`. Pérdida provocada a t45536,6764. El sustituto tomó la secuencia 281 a t45553,4764. A t45565,9764 tenía tres actores visibles, uno con pose física. Dos entregas, cero cajas abandonadas, 36 impactos del guardián verificados, ocho refugiados y RaidEnded, sin errores adicionales. La aparición del dispositivo sustituto no interviene en la decisión.
- 47/47 en la selección de evacuación, entregas, pérdida de Draw y portones con el binario instalado. 4/4 en pthread, incluidos los tres casos nuevos. SHA-256 standalone `96b26b289010e89350385be36a62206f02dfd780ac8db9febc24c5d3a1a75d02`, pthread `ae12e0a634686b6b3d08a26f81652aa5b9eda0478fe6a3e36f7380d686722636`. Cargador y Worker de pthread sin cambios.
- Coste dirigido. En el caso de reposo y recarga se observaron los 80 s lógicos posteriores a RaidEnded, con los mismos avances. Para el segundo empleado, desde t1296, se sumó process.cpuUsage antes y después de cada llamada de propuesta Farm al WASM. Orden anterior, nueva, nueva, anterior. El control ya incluía la huida, sin el destino alternativo ni la espera entre reintentos. Anterior 1.580 llamadas y 671/811 ms de CPU acumulada. Nueva 103 llamadas y 32/16 ms. Es una medición aproximada por la resolución del contador y la concurrencia. CPU total de la ventana instrumentada 9,234/9,125 s en el control frente a 10,844/10,328 s en la nueva. La segunda persona solo termina el trayecto en la nueva, así que las cargas de trabajo difieren. No se acredita un ahorro global.

### W109 · Continuar tras un impacto del guardián con personas camino del refugio

El guardado de W108 llega a una oleada con seis trabajadores en movimiento. Tras el hechizo, el escritor rechazaba la combinación de la caída y las huidas. El lector hacía lo mismo. Al aceptar ambos programas faltaba todavía reconocer el cuerpo caído cuando el planificador iba a admitir el movimiento de otro animal. Ese control fallaba con «Saved wave requires its acquired programs before advancing».

- Lectura y escritura comparten validateRaidPrograms. Un cuerpo derribado requiere el registro de su oleada, y viceversa. Se valida aparte el censo Home. El planificador consulta la misma autorización de impacto que Game. No reconstruye la trayectoria ni depende de que Draw haya enseñado la caída.
- El nuevo control carga durante la caída, verifica animal en recuperación con salud y cuota intactas y comprueba la llegada de los trabajadores sin repetir golpe, pago, abandono de caja o nacimiento. Rechaza quitar la oleada o la física del guardado. Con el código instalado pasaron los 13 controles de persistencia, reloj y mundo, los 10 recorridos de huida y física en el Worker standalone y el caso combinado en pthread. Mismos binarios que W108.
- NVIDIA con `node tools/guardian/audit-astra-motion.mjs --grounded --after-shift`. El primer ensayo alcanzó la pose física y agotó 80 s de espera del control posterior de marcha (seis actores visibles, sin uniformes observados en ese corte). Una sonda por identidad confirmó animal-22062 visible durante recuperación, de pie y caminando, sin consumir otra vez el daño. Repetición instalada sin sonda a t45553,227 con una pose física y nueve visibles, después a t45592,927 sin pose física, once visibles y ocho uniformes observados. 56 de salud, ningún GuardianMagicHit repetido y cero errores GPU. Pasó también `--grounded` sin compañeros. No se afirma un límite de latencia de dibujo.

### W110 — Paso ocupado por dos cuerpos

- El segundo trabajador entra en el vano antes de que salga el primero. El motor mantiene la apertura completa hasta que sale el último. El cierre acaba a los 0,60 s. Durante la decisión y 30 lecturas de la animación se mantienen a cero los dos contadores de barrido.
- Control de ocupación con dos cuerpos nativos y tiempos fijados en la prueba, independiente de la planificación del itinerario. El arco visual puede pasar junto a un actor ajeno al vano, sin bloquearlo. La posición aparcada de la hoja conserva su comprobación física.
- `node --test tests/spatial-native-gate-sweep.test.js tests/spatial-native-gates.test.js` pasó 22/22 con el WASM standalone de W108. Sin cambios en los binarios.

### W111 — Continuar con una herida leve entre otros animales

- El guardado de Sabana procede de la campaña con semilla 712. Se dejó pasar un lanzamiento de escudo. En t35304,67 se guardaron seis huidas, un trabajador ya retirado y diez animales, cuatro bajo efectos del guardián. El roce conserva un golpe. Sigue corriendo quien puede hacerlo. La segunda herida o el derribo conservan sus propias consecuencias.
- Al cargar en la autoridad de juego se restauran los ataques ya empezados con su daño pendiente. El resto vuelve a pedir el paso hacia su objetivo desde el estado actual. No se exige que todas las antiguas rutas se puedan reservar al mismo instante. Antes, a 0,32 s de la recarga, dos trayectorias competían por el mismo punto y la partida rechazaba el primer avance. Las pruebas del protocolo histórico con Draw acoplado siguen leyendo la lista antigua. No se ha modificado el formato de disco.
- La prolongación del caso detectó que un búfalo atacando un cultivo perdía la autorización del grupo al interrumpirlo con el guardián. Marcha y ataque usan ahora la misma comprobación del grupo. La prueba comprueba llegada, herida, movimiento del animal, ausencia de daño de los ataques interrumpidos y un solo fin de incursión. Los centros se cargan con las plantillas físicas de la campaña, sin Draw.
- 16/16 en la selección de `tests/native-simulation-without-draw.test.js` y `tests/native-shift-return-checkpoint.test.js` (incluye las dos variantes de la oleada mixta). El caso nuevo también pasó en pthread con las plantillas del juego. En control independiente de Gran Río se volvió a guardar con un ataque iniciado y dos aproximaciones. Con comandos individuales y en lotes de siete, el ataque 28 produjo un solo impacto, ocho en total y tres retiradas. Binarios de W108.
- Incidencia separada aún abierta en la variante con escudo. Al acabar un golpe y quedar el siguiente objetivo pendiente, la captura puede rechazarse. Un animal que espera puede recibir una selección sin petición nativa cuando hay un escudo activo en otra parte de la finca.

### W112 — Escudo local y guardado durante el derribo

- Con la misma partida de Sabana desde t35272,59, el jugador lanza el escudo en (104,15) y defiende el poblado. Antes, cualquier escudo impedía al buscador nativo conseguir una petición válida incluso en el otro extremo de la finca. En t35318,11 la selección de una planta sin protección dejaba al cuerpo que esperaba sin petición nativa.
- Al preparar los destinos ordinarios se descartan las plantas protegidas junto a las reservas y la cuota introductoria. Los contactos ya dirigidos a un escudo mantienen su interacción de borde. La física sigue teniendo su polígono. El filtro utiliza la consulta de Game. No se ofrece la parcela como si estuviese descubierta.
- En la misma variante, un guardado con retorno y derribo en fase de rodadura se validaba antes de adjuntar el marcador de aterrizaje. Se ha adelantado su asignación. Sigue siendo obligatorio validar el censo, la física y los retornos. En t35312,67 se conservó la herida, el guardado pasó al primer intento, los siete trabajadores acabaron en casa y terminó la incursión, sin duplicar daños. En la selección W111 más escudos pasaron 19/19 en standalone y la prueba nueva en pthread. Vite WebGPU Worker empaquetado. Mismos binarios que W108.
- Medida dirigida con Worker en frío. Ventana lógica de 35298,68 a 35318,11, antes del fallo, con las órdenes de la campaña, dos parejas en orden A/B/B/A. Llamadas a targetFor 11/8/8/11, de ellas 6/0/0/6 volvieron al selector JS. Suma de tiempos de pared dentro de targetFor en ms 25,2/40,5/46,6/29,7. CPU del proceso 16/63/63/47 ms, resolución gruesa y otros hilos en paralelo. Se resuelve la jugabilidad, pero hay un sobrecoste. En B la búsqueda de un solo recorrido de unos 98 m consumió 25,8 y 27,9 ms. Se mide aparte la posibilidad de acortar la búsqueda de caminos ya válidos.

### W113 — Cuándo merece la pena acortar un camino

- El buscador ya ordenaba los posibles enlaces entre el origen, el destino y la cuadrícula. Si el primer camino transitable daba un rodeo grande, repetía la consulta para otras parejas de enlaces. Una vez comprobado el paso completo del animal, se acepta. Si falla un tramo, se sigue buscando. No cambia la comprobación de ocupación, permisos, portones ni la resolución del daño.
- Se descartó la variante que hacía lo mismo para los trabajadores. En el guardado de fin de turno de Sabana la segunda caja se soltaba a unos 65 cm de su entrega cuando empezó la incursión. Los civiles mantienen la comparación de alternativas para los rodeos grandes. Con el cambio final se entregan las dos cajas una sola vez, los ocho trabajadores alcanzan el refugio y la incursión termina.
- Reproducible con `node tools/guardian/audit-astra-route-cost.mjs [anterior.wasm actual.wasm]`. Se utiliza el terreno real de la oleada de W112, sin proyectar cuerpos en movimiento ni simular los efectos del escudo, para medir la búsqueda estática sin caché de camino completo. El punto de origen y el destino proceden de una consulta real del facóquero. Con cinco calentamientos y cinco muestras de 50 consultas, mediana por consulta de CPU de proceso 19,68 → 1,24 ms, tiempo de pared 19,50 → 1,15 ms. Cada segmento se comprobó a radio 1,10. La longitud pasó de 98,15 a 98,57 m, con el mismo destino. Es una ruta cara, no una media de partida.
- Dos verificaciones independientes en NVIDIA con `tools/guardian/audit-astra-motion.mjs`. Con `--after-shift --grounded`, recarga a 45553,227 con animal-22062 en recuperación y 56 de vida. Con `--after-shift`, pérdida provocada a 45536,676 y reincorporación a 45553,326, cuatro actores visibles a 45566,276, dos con física, sin errores ni cajas perdidas. Se recibieron crate-22060 y crate-22061.
- 144 pruebas de rutas, portones y circulación, más cinco con binario explícito, dos de reservas y recarga en retirada, cuatro recorridos de Sabana en Worker standalone y el caso del escudo y herida también en pthread. Build WebGPU Worker correcto. SHA-256 standalone `7018808d4f0f4c02ede7b6af5636b6075e4ef6f9f67594bd04cf2182d68e35cf`, pthread `d555685ecee24d9753d26d7af071990da3f9358503246d9bf4d61eb0aafd3ee8`, adaptador `b4699293074020763bfb4f901b415e3e8e8a1a025a3f6b084dd7d6155a832399`.

### W114–115 · Entrada libre, contacto y vuelta al refugio

- Una formación calculada con antelación puede dejar de ser válida si llegan trabajadores. Game comprueba el alcance frontal desde el borde de los trabajadores presentes antes de crear animales. Si hay ocupación vuelve a seleccionar la formación completa con la misma condición, también en Cañón. Conserva los controles de suelo, exterior, reserva y salida. Con cámara (−16, 0,4) y pasos de 20 ms, las separaciones con el candidato anterior eran 2,196 y 2,217 m según se agruparan pasos. La segunda dejaba al trabajador y al animal esperando durante 60 s lógicos. Ahora ambas eligen un acceso libre.
- Un golpe frontal de paso que no derriba ni desplaza sigue gastando salud y un ataque. Se conserva la carrera. Antes se revocaba la ruta sin que hubiera una caída que iniciara la recuperación. Con cámara (−16, 1) y cuotas 2 y 3 se observa un golpe al trabajador, seguido de uno o dos al centro respectivamente, sin incapacitación y con fin de incursión. Los cuatro controles sin contacto aplican todos los golpes al centro. Las cuotas se declaran en el plan de prueba. No se altera el balance de campaña.
- La partida independiente resuelve las intenciones con su planificador normal. Quitado el protocolo específico de confirmación de dibujo de la parada Farm por los dos extremos, incluida la prueba de envío en Host. Si el visor de diagnóstico se pierde después de detenerse pero antes de verlo, la fuente ya es la petición de refugio del mismo cuerpo. Antes de parar sigue siendo la marcha. El visor pasivo del Worker recibió ambas poses al aparecer el animal y después los programas actuales sin enviar confirmaciones. Este último control es de suscripción en CPU.
- En partidas nuevas no se crea el recorrido especial de contacto al aparecer. Los guardados antiguos que lo contienen todavía se leen, incluido el caso de la versión 10 sin ruta viva al recargar el ataque. Siguen abiertos los límites en el permiso nativo de cruce durante la marcha, entre ellos dos cuerpos, bioma, encuentro con menos de dos ataques disponibles y el caso de incapacitación con saldo restante. No generalizar a estos cortes los resultados del golpe sin choque.
- Validación por etapas en Node 20. Se obtuvieron 105/105 en native-farm-raid-flight-source, native-farm-birth-approach-checkpoint y native-raid-encounter tras quitar la espera. En controles de recursos y parada pasaron 251 y se corrigieron aparte los 2 del relevo a Task. En entradas y exterior pasaron 94 y se corrigió el caso restante de la vista de Volcanes, que podía admitir una entrada legal aun con la cámara desplazada. En ambos grupos se repitieron los tres afectados con éxito. Tras el ajuste de alcance y de golpe sin choque pasaron 17/17 dirigidos, incluidos los seis de `clear entrance beside Farm` en native-simulation-without-draw. Los controles de riego preparan el primer cultivo ya regado y plantan el segundo después de adquirir la marcha. Así el relevo ocurre de verdad.
- Coste aislado del filtro de ocupación. Ocho orígenes y ocho trabajadores visibles, la última pareja alterna libre y ocupada. Tras 30.000 calentamientos por variante se alternó el orden en cinco series de 150.000 formaciones. Mediana de CPU de proceso de 0,31 µs por formación con distancia cuadrada y 3,33 µs para la misma regla con Math.hypot. No mide la búsqueda de una formación alternativa ni el coste global. Empaquetado Vite WebGPU Worker correcto. Sin cambios en los binarios de W113.

### W116 · La capacidad de actuar y la separación física son reglas distintas

- En una incursión de día el primer contacto puede derribar a la persona y el siguiente incapacitarla sin agotar los golpes disponibles. En ese caso se perdía la recuperación y, tras levantarse, se exigía dejar libre todo el alcance de ataque. Game ya excluye de nuevos ataques a una persona incapacitada. Wild Engine sigue comprobando la separación de ambos cuerpos sobre el trayecto restante. Con una persona aún vulnerable conserva también la separación de ataque. No se modifica la cápsula física ni se reproduce el golpe.
- La marcha al refugio continúa con la misma identidad y limitación de salud. La retirada consulta al participante que realmente tiene una marcha activa, como la continuación del ataque. Se eliminó el filtro que ignoraba al participante de día. El visor y el juego comparten la comprobación de salud durante el regreso.
- En tests/native-simulation-without-draw.test.js, familia «clear entrance beside Farm», el caso con empujón y segundo impacto se ejecutó con cuotas de 3 y 4. En Worker, contacto a 12,02 s e incapacitación a 12,48 s. Llegó al refugio con dos golpes, se gastaron respectivamente uno y dos en el centro y hubo fin de incursión en ambos. Las dos partidas posteriores al fin de incursión se volvieron a abrir y conservaron el daño. Los cortes intermedios aún rechazaban guardar y se contrastan por separado.
- Las ocho entradas pasaron en standalone y se repitieron los dos contactos mediante el módulo pthread y memoria compartida. Los SHA-256 respectivos son 62b146a95308304ff4b8dc1b21652b301cf76888a3ccdd81abaec68b46691fc2 y bda7598d447d77a98278fd4bedf3d2938304fd2cfec01ac8d1a4b7b20678ac0d. Adaptador pthread 68aaf34730065ff290812dbd0a535f7672801ae1a9ad47632ec80da5f12d7146. La declaración de retorno tras recuperación recibe la incapacitación como último argumento (0 o 1). El nuevo dato solo modifica el margen entre rutas durante esa declaración.

- Regresión sobre los binarios instalados, con Node 20.19 y --test-concurrency=2 en native-raid-encounter, native-farm-raid-flight-source, native-ordinary-worker-recovery-pair, native-home-arrival-graphics, native-home-restoration y native-simulation-without-draw. Primera pasada 206/209. El doble de Surface omitía observedTerrain y dos casos del observador exigían una ruta desde el primer paquete cuando llegaba solo el ataque. Se incluyó la dependencia y se comprobó la ruta una vez adquirida, con el horizonte de los programas vigentes y el reintento de pose sin otro mensaje. Repetidos los tres afectados, 3/3.
- En Edge sobre NVIDIA, tools/guardian/audit-astra-motion.mjs --grounded --after-shift recuperó a animal-22062 a 45553,227 s con 56 de salud, una pose física aplicada, sin réplica de la caída ni errores de GPU. Es control de la presentación de caída de animal. El contacto con el trabajador se verificó en la autoridad sin visor.

### W117 · Continuar mientras la persona se levanta

- El guardado original exigía una sola herida, dos golpes de nacimiento y una hoja de Zarzas para reconstruir la marcha después de levantarse. El saldo se contrasta ahora con la cuota de nacimiento y los golpes acreditados sobre el trabajador. El adaptador de disco conserva las versiones anteriores. El marcador de aproximación sin portón puede guardar la recuperación en curso.
- Wild Engine toma un único destino de refugio con o sin paso. Se elimina nav_restore_gated_first_fall_approach y se amplía nav_restore_encounter_approach. Al llegar, el cuerpo conserva su pose final, cuya hora de adquisición puede ser anterior a la hora actual. La llegada del trabajador consume su propia marcha validada aunque el animal haya terminado la suya y esté atacando o retirándose. En la autoridad independiente la reconstrucción en frío se inicia antes del primer avance sin necesidad de conectar un puerto de Draw.
- Regresión. 43/43 en native-raid-encounter y 14/14 dirigidas en native-simulation-without-draw y native-ordinary-worker-recovery-pair. Los dos contactos continuos y dos recargas pasaron también con pthread. Se rechazan tanto recuperar un ataque ya gastado como perder el hecho de incapacitación. Paquete Vite WebGPU Worker generado. SHA-256 standalone 931031cd061a2b84985a292d4370aa67061d7ae70c469ece175580c12b38e8c0, pthread 907fcabdcb58bd18556d8d0aa4be473ba04d45f21a49d982afc298dc43266616, adaptador 8b09bb97e146e9bc676043b6fe9ba1b25301312cc42b5b2f39a96aef6ded4b0d.
- Comprobación independiente de Terra con el Worker empaquetado en memoria. Cuotas 3 y 4, recarga tanto durante la caída del trabajador como al levantarse. En los cuatro casos se conserva saldo 163, dos golpes y trabajador incapacitado en el refugio, con salud del centro 600 → 580 y 600 → 560 respectivamente. Fin de incursión confirmado. Pendiente el tramo en el que ambos actores siguen activos durante la vuelta y el trabajador ya ha completado la recuperación.

### Segunda campaña independiente de cien noches

- [Registro de la campaña](performance/astra-second-100.json). Terra partió de día 1, tiempo 0, semilla 712 sobre 76aaf97b0 con material de ejecución congelado. Se comprobaron los 2.521 archivos del manifiesto sin diferencias. Es una segunda ejecución sin Draw, GPU ni guardado inicial. Es anterior a los ajustes de portones y caída en W109–W117.
- Verificación de 61.362 órdenes consecutivas y 39.299 identificadores únicos de eventos. Se contaron 100 inicios y finales de incursión, 100 evaluaciones y una victoria. Cada uno de los 2.920 ataques del guardián tuvo una activación y daño positivo sobre su objetivo. Se acreditaron las 13 cargas antes de las 13 bendiciones correspondientes. Los criterios son los efectos y las reglas de la partida. No se comparan las trayectorias con WebGL.

### W118 · Guardar con el trabajador ya a salvo

- La validación del refugio admite al incapacitado que se levantó y llegó mientras seguía la incursión. Usa la salud que controla la vuelta en Game. En este registro de un solo animal se comprueba la cuota de nacimiento contra impactos personales y ataques ya gastados, incluidos los fallidos. Se consulta el historial al admitir el guardado o la recarga. No añade consultas por paso de movimiento.
- Dos regresiones adicionales en `tests/native-simulation-without-draw.test.js` (`from refuge`). Rechazan incrementar el saldo de golpes o borrar la incapacitación. Con tres y cuatro ataques se mantienen la vida del centro y la condición del trabajador. Terra repitió las seis lecturas con el Worker de campaña a 24,10, 24,12 y 24,32 s (`.cache/terra-w122m/scan.log`). Un único segundo golpe al centro si quedaba cuota, ningún efecto duplicado y 163 de saldo. Fin de incursión 20 ms después en las recargas. Es una diferencia aceptable.
- Pasaron 16 controles dirigidos, los 43 de `tests/native-raid-encounter.test.js` y los seis de caída y refugio con el WASM multihilo instalado. Binarios de W117 sin cambios.

### W119 · El regreso del trabajador y la retirada del animal tienen destinos propios

- Conservar una orden al refugio depende de su actor, su ruta y su estado de salud. La salida del animal puede preceder a la llegada del trabajador. El control de llegada ya no exige que el animal siga en la incursión o tenga todavía asignada la ruta del impacto. Si vuelve a guardarse durante un ataque se conserva su fase activa y la autoridad sin Draw adquiere la orden pendiente al avanzar.
- El motor retira el requisito de una hoja de Zarzas abierta para restaurar el regreso. La retirada desde un centro usa el cuerpo real y la reserva en el tiempo. Cuando las cajas envolventes son disjuntas basta esa comprobación barata. Cuando se solapan se consulta el mismo cálculo de conflicto de reservas usado por los demás recorridos. Al retirarse, el animal ya no golpea al trabajador y el radio físico es el que importa.
- Medida sobre la entrada de Farm, x −16, z 1,4, tres ataques. Cuatro recorridos por versión sin visor, con reloj monótono alrededor de la llamada a `nav_flight_crop_proposal_clear` durante la retirada. Antes se ejecutaban 174 comprobaciones fallidas por partida (0,876, 0,880, 0,791 y 1,045 ms acumulados). Después se ejecutan tres comprobaciones válidas (0,127, 0,075, 0,056 y 0,058 ms). Las tres comprobaciones pertenecen a la misma adquisición. Datos locales en `.cache/astra-w98reg654.log` y `.cache/astra-w98reg659.log`. Las muestras incluyen la llamada JS/WASM y el reloj. El instante de final de la incursión cambia, así que los tiempos de la partida completa no aislarían esta mejora.
- En `tests/native-simulation-without-draw.test.js` se espera el resultado de ambos actores. La recarga con tres ataques ocurre durante la retirada. Para guardar tras el último golpe con el trabajador ya dentro se usa la cuota de cuatro, pues con tres ahora puede marcharse el animal antes. Se comprueban el saldo de golpes, la vida del centro, la incapacitación, la llegada y una sola finalización. Terra comprobó cuatro encuadres con retirada simultánea y separación mínima muestreada de 4,08 m a intervalos de 20 ms. Dos encuadres más no produjeron el mismo encuentro y no cuentan como negativos.
- SHA-256 standalone `3af860fe44c8a77bacb93ba217448b44bf82338fa72d95e57067f3590f53dc10`, pthread `5a8c561e27ee9c5cd51301552c102e39c278e71dd4f825140fb91f6a17db9642`, adaptador sin cambios. Pasaron 17 controles dirigidos, los ocho recorridos de incapacitación con pthread y el empaquetado WebGPU Worker.
- Pasaron los 43 encuentros y los 22 controles nativos de reservas y portones. El mismo cruce geométrico se bloquea al coincidir los cuerpos y se admite al llegar en tiempos distintos. La campaña de comprobación anterior W121d se detuvo el día 17 al atacar a un animal delante de otro que iba a un cultivo protegido. Este cambio de retirada no resuelve ese problema.

### W120 · Un derribo delante de una ruta protegida

- El día 17 de la campaña con el binario de W117 falló en la secuencia 9298 tras lanzar un ataque del guardián. Al continuar desde 10130 s, el jugador automático eligió otro blanco y siguió avanzando. Al repetir la elección original con las posiciones actuales, el Worker instalado de W119 devolvió `Native crop route lost its reserved source`. Se perdió el dueño de la ruta del animal 5279 hacia plant-4855 cuando cayó el 5278 delante. El error de la partida larga se detectó en el siguiente avance. La prueba corta detecta el problema al consultar la reserva.
- El motor ya retenía destino y tramo pendiente ante un cuerpo detenido, pero descartaba el trámite si había un escudo. Ahora reutiliza el mismo trámite para el contorno protegido mientras siga vigente su polígono. No cambia la elección del objetivo, no concede un ataque gratuito ni hace atravesar al animal caído. La consulta del polígono está en la invalidación de una ruta, fuera del avance de las rutas normales.
- Prueba reproducible con Node 20, `--test --test-name-pattern="protected crop remains reserved" tests/native-simulation-without-draw.test.js`. Parte del guardado real de Sabana 712 antes de la noche 17, siete animales, cuatro trabajadores, escudo y nueve ataques del guardián. Se verifica el destino protegido durante la caída, desplazamiento posterior del compañero, golpe único sobre el caído y fin de incursión. En las mismas condiciones falló antes y pasó después (`.cache/astra-w98reg665.log` y `666`). La ejecución de comprobación terminó a 10256,02 s. También pasó en multihilo con memoria compartida.
- SHA-256 standalone `e5e8e7de140386dc0a71b21054d7fe3a0a274a3144ef6cff65d5296b71ae0ae4`, pthread `55d6785a319712c35fc09f2ca0f5388a2c323da3f48e1f9e34acd206f9664b0f`, cargador sin cambios.
- En la instalación pasaron los dos controles de escudo con Worker, 22 de reservas y portones y el build WebGPU Worker. El cierre de las cien noches de esta revisión se mide aparte. Las victorias publicadas pertenecen a revisiones anteriores.

### W121 · Gran Río desde el golpe al portón hasta el turno siguiente

- Sobre `7e0ca31d7`, Vite WebGPU Worker y Edge con la GPU física, `node tools/guardian/audit-astra-live-package.mjs .cache/astra-worker-w120 gran-rio712-pressure-gate-strike --hire`. El paquete se sirve directamente. Solo se instala el guardado con versión de mundo 1 en IndexedDB. El control abre Continuar, comprueba los Workers, contrata, cierra desde el menú y lee la misma ranura.
- La primera prueba, `--next-shift`, llegó a ese menú, pero exigía un trabajador pendiente y otro adquirido a la vez. Se conserva esa comprobación en el control de plantilla mixta. `--hire` verifica la contratación y la actividad sin exigir dos trabajadores. Ambos comprueban que hay un único HiringConfirmed posterior al amanecer, la fecha de pago y el número de contratos del nuevo día.
- Del día 6 a 437,4 s al día 7 a 601,35 s. Ocho impactos lógicos y ocho daños sobre tres estructuras. El portón 5 pasó de 120 a 69, los muros 7 y 8 de 200 a 149 y 166. Centro a 600. Fin de incursión, amanecer y contratación únicos y en orden. `worker-28` en marcha con tarea nativa, contrato pagado para el día 7. Checkpoint 3, cero errores de página y sin canvas al cierre. Registro local `.cache/astra-w121hire.log`. Este cierre no fuerza una pérdida de dispositivo ni una preparación bloqueada.

### W122 · Encuentro de un trabajador en fuga con cualquier especie de la incursión diurna

- En la prueba de Farm en Desierto (un trabajador activo y cuatro ataques), el observador de huida tomaba la tarea del facóquero y dejaba pasar a las otras cuatro especies al regreso de grupo. El criterio compartido usa el origen de la tarea, el objetivo, el cuerpo de catálogo y el estado del trabajador. En la continuación, el guardado y la lectura de la presentación se retiran los filtros por nombre. Los cinco perfiles pasan por el mismo punto de entrada para este caso. Hay límites de grupo, terreno y transporte aún en estudio.
- La primera prueba de unificación reveló una espera circular. El león llegó a su puesto tras una colisión, el trabajador se levantó y el camino al refugio fue rechazado una y otra vez. Las cajas de ambos recorridos se solapaban. El motor usa ahora la prueba de reservas que ya calcula la separación entre cuerpos en movimiento, contando también al que ha llegado. Se elimina la copia de puntos del trayecto pendiente. Se conserva el alcance de encuentro para quien puede recibir otro golpe y el radio físico para quien ya no puede.
- Medida local con el mismo cambio JS de admisión, el mismo encuadre y los mismos 20 segundos lógicos desde t10 hasta t30. Se instrumentó la llamada de preparación Home después del golpe con `process.hrtime.bigint`. WASM anterior, 547 llamadas, ninguna propuesta, 103,20 ms acumulados. Nuevo, una llamada, una propuesta y 1,05 ms. Una muestra por versión, tiempo local acumulado en esa llamada, sin extrapolar al coste del fotograma. Fuentes privadas `.cache/astra-w22priv680` y `684` y registros `.cache/astra-w98reg680.log` y `684.log`. Estos diagnósticos acotan el tiempo y conservaban una expectativa de incapacitación falsa para el león. El primer intento apuntaba al cargador de campaña y no sustituyó el binario que carga el test directamente. Se descartó.
- `tests/native-simulation-without-draw.test.js` arma el plan, nunca el resultado. Con la misma semilla y el mismo encuadre, hiena, búfalo y rinoceronte incapacitan al trabajador y gastan dos golpes en el centro. El león causa una caída, gasta tres golpes en el centro y el trabajador puede retomar su turno. Se comprueba cada daño contra el catálogo, la cuota, la identidad de los ataques, la retirada y el cierre. Se incluyen recarga en caída frente a la hiena y durante el regreso frente al búfalo, con rechazo de cuota manipulada y pérdida del hecho de incapacitación. Terra confirmó el contacto frontal y los programas de marcha y ataque de las cuatro especies en el puerto del visor pasivo. Es un plan de prueba.
- SHA-256 standalone `2323243195d3a4dfa385206b57965a41c73081db39eb0ea25ae62c014218d3d9`, pthread `3f135210d736a8ea4a60904829b224959f71b99f27b444bd0375fc6001ffacec`, adaptador sin cambios. Pasaron 23 controles dirigidos y 14 recorridos en multihilo.
- La restauración independiente prepara los cuerpos al crear la autoridad. El visor puede pedir la primera escena antes de que haya un solo avance. Se repitieron los 23 controles y los 14 de pthread tras ese cambio. Se verifican ambos identificadores y la hora con el reloj parado. En la selección ampliada apareció además una expectativa anterior incorrecta sobre la ruina del centro de Sabana. Se reprodujo sobre la versión previa a W122 y se corrigió en 84d28e5ef.

### W122b · El visor reanuda una huida con una pose de caída o de recuperación

- Las poses físicas y la marcha pueden compartir el estado lógico de huida. El visor pasivo usa el clip de marcha ya disponible y espera localmente a que termine la pose que aún se ve en ese cuerpo. No solicita otra orden al motor ni obliga a la autoridad a esperar. Las pruebas físicas previas hallaron dos rechazos sucesivos por materiales de marcha y por intento de activar la variante durante la pose de levantarse.
- Edge/NVIDIA, `node tools/guardian/audit-astra-motion.mjs --contact`. El Worker prepara la partida mediante órdenes, guarda tras el contacto del león y recarga. Dos cuerpos en la primera lectura a 12,40 s, pérdida real del dispositivo por la prueba. Se avanza sin visor, se pausa explícitamente la partida a 14,50 y se comprueba la escena del sustituto. El león ya estaba en el destino. Se exige presencia y reloj, sin imponer que aún esté caminando. Al continuar, un golpe al trabajador, ataques 29210, 29213 y 29216 al centro (560, 520, 480), RaidEnded y trabajador de vuelta en su turno a 27,75. Cero errores gráficos fuera de la pérdida provocada. La prueba coteja los identificadores de AnimalLogicalHit con el destino y la hora del daño StructureHit, que aporta el autor.
- 88/88 en `native-task-action-graphics`, `native-home-route-graphics` y `webgpu-worker-roster`. Build WebGPU Worker con los tres indicadores de producto y sus bancos completado.

### W123 · Salida pública mientras sigue pendiente la descarga gráfica de un trabajador

- `node tools/guardian/audit-astra-live-package.mjs .cache/astra-worker-w122c gran-rio712-pressure-gate-strike --hold-walk` en Edge con el paquete de producción W122b. La opción de prueba retiene en la red el banco de animaciones del trabajador, sin modificar los Workers ni la aplicación. La primera sonda apuntaba a un clip suelto antes de contratar y no detectó una descarga válida. Se descartó.
- Dos recorridos desde Continuar, fin de la incursión, contratación y pulsación en el menú con `content/baked-animations/youngMale.bin` retenido. En ambos, la petición se canceló durante la salida. Se volvió a Continuar sin liberar los bytes, sin errores ni canvas de juego restante. La misma ranura en IndexedDB conservó el día 7, un contrato pagado y worker-28 caminando en una tarea nativa.
- El primer sondeo midió 5576 ms de pared desde pedir el clic hasta completar el clic siguiente en Continuar. En el segundo se separaron los hitos. Desde el evento de clic, 79,16 ms hasta montar el iframe del menú (incluye la espera del guardado y la retirada del mundo) y 3560,18 ms hasta detectar el botón visible. Son mediciones locales con carga concurrente. El montaje acota el tiempo de guardado por arriba. La preparación de la animación retenida no intervino en ese plazo. La apertura gráfica del Santuario tiene su propia carga.
- La selección amplia iniciada antes del ajuste de arranque W122 terminó con 231/232. La única discrepancia fue el control de ruina de Sabana descrito en W122, positivo en su repetición individual tras 84d28e5ef.

### W124 · El portón fuera del recorrido no concede inmunidad al contacto

- En la misma prueba de W122, un portón cerrado en (-12, 7) hacía esperar al león al nacer mientras el trabajador huía. No había ninguna reserva sobre la hoja. La disponibilidad del encuentro consultaba si existía un portón en cualquier parte del mundo. En la copia de control anterior el león seguía en la entrada a 13,10 s y el trabajador llegaba ileso al refugio. En la nueva hubo contacto a 12,40 s. El plan de prueba y la estructura se fijan en la preparación, no se acredita la compra.
- Wild Engine consulta los cruces reservados por esa ruta. Con reserva se comprueba la apertura completa, su vigencia y que el cuerpo y el desplazamiento del golpe hayan abandonado el vano. La readmisión del regreso pasa por la validación común de la ruta. Se retira el bucle adicional sobre el círculo de giro de una única hoja de Zarzas. La recarga identifica los cruces por el historial de la orden y comprueba los mecanismos del mundo. No se exige que todas las puertas del mapa estén abiertas. Los formatos anteriores con una hoja conservan el testigo de la primera. Queda fuera de este control una recarga de la caída con un motor en movimiento.
- Guardado y vuelta desde la caída del trabajador, su recuperación y la marcha posterior. Se rechazan la cuota alterada y la desaparición del hecho del golpe. `tests/native-simulation-without-draw.test.js`, selección «a raid finds a clear entrance», 23/23, y 17/17 sobre pthread para el encuadre frontal. 7/7 con el binario candidato en `native-desert-pending-second-home.test.js` incluido el cruce previo con portón, la lectura de las versiones 4 y 5 y los negativos. Vite WebGPU Worker y bancos pasaron. SHA-256 standalone `0e0a339c371959f6586f20b342cbde38fc5f50ce7e501cb217ffb530e4342ac9`, pthread `eb1b2f51a393171e0c9909a82188276d055a129d65ddac347888469cba4e66b0`, adaptador sin cambios.
- El primer `node tools/guardian/audit-astra-motion.mjs --contact-gate` descubrió un error de textura al destruir Draw. En el Host, la petición de destrucción adelantaba a una subida en cola antes de resolverse lost. Reproducción dirigida en `tests/remote-webgpu.test.js` y corrección en 86bfbc74a, 188/188. La petición pendiente recibe ahora el fallo real por el mismo mecanismo que las demás solicitudes. Se conserva el rechazo de texturas inválidas en uso normal.
- Repetición Edge/NVIDIA. Pérdida a 12,40 s, sustituto a 14,55 con el portón presente, 116 muros frente a 115 en W122b. Ataques 29210, 29213 y 29216, vida 560, 520, 480, fin y turno retomado a 27,75. Cero errores adicionales.

## W125 · Apoyo en los postes y paso de altura constante

Sabana 714, guardado de dos contratos antes de Home. En (110,20) Zarzas
tenía 9,42 cm de desnivel de un extremo al otro. Antes del cambio, el Worker
rechazaba la compra sin cobrar porque el cuadrado completo del giro debía
ser plano a una micra. Se conserva la raíz visual central a +2,5 cm. Al
instalar se comprueban los apoyos fijos. Se ha adoptado como criterio de
montaje el margen de 12 cm respecto al centro de las cimentaciones de
`spatial-placement.js`. Es una decisión de montaje. El relieve fuera del
marco no altera la altura libre. Un desnivel superior a un metro entre postes
y un terreno ausente siguen rechazados. El caso (9,-18) del Cañón se rechaza
por falta de espacio de la hoja, sin coste ni instalación parcial.

El primer candidato admitía la compra pero reconstruía recortes de la malla
por cada segmento sobre terreno irregular. Rechazaba el paso con la hoja
abierta. Ahora se reutilizan las cuatro huellas del marco calculadas en el
montaje. `node tools/guardian/audit-astra-gate-ground-cost.mjs 150000` mide
el segmento de 1 m a x=110,05 con radio 0,28. Medianas de siete series tras
calentar, CPU por consulta: 2.970 µs en el candidato intermedio (300, bloqueo
incorrecto), 6,77 y 8,13 µs en la corrección (150.000, libre). El ensayo
también mueve un cuerpo por el paso en 41 posiciones de 10 cm. Es una
comprobación física aislada. En la partida, el trabajador enviado al cultivo
cercano lo rodeó. No se cuenta como cruce de tarea en pendiente.

- `native-simulation-without-draw`, caso «a gate rests on its posts»,
  compra 480 → 470, una colocación, recarga y avance en Worker. Repetido
  con memoria compartida y ambos arranques pthread. Pasa el control de
  mecanismos (10), apertura tardía y dos ocupantes del vano.
- `audit-astra-motion.mjs --slope`, NVIDIA. Envíos con 0 → 1 → 1 muros.
  Pérdida provocada a 249,10 s, reconexión 251,30 s, confirmación a 254,50 s.
  Cero errores gráficos y una sola compra. Build WebGPU Worker completada.
- SHA-256 standalone `913aca1c1f27cba2bd0ae9a3cc95c4ea0066b7dc6e16faee18118c8240a4a2ee`,
  pthread `a1915b388d9b774213c750ee465d5d0a96ea810ba4e8d7a508257ef2a6e0d531`.
  La selección amplia dio 374/393 en la primera ejecución. Los controles
  de hashes con CRLF y de Surface se repitieron 22/22 tras 468a61637.
  Se separan las regresiones de arcos fijos y de dos tareas con hoja
  compartida de la medición del suelo.

## W126 · Liberar un paso compartido sin consultar el saldo del ataque

En la prueba de compatibilidad con presentación acoplada, al salir hacia
el refugio por Piedra o Adobe, el planificador podía aceptar el inicio del
trámite y devolver `blocked` al reservar la ruta. Se exigía inmediatamente
una aproximación por tener dos golpes disponibles. En su lugar se deja
avanzar Home si el planificador está libre y la petición pendiente sigue
siendo la del mismo nacimiento. El planificador decide la admisión una vez.
A6 en juego independiente ya deja avanzar a los demás en ese caso.
Se comprobaron los arcos fijos con compra, primera incursión, recarga y
espera deliberada, además del caso nocturno con los dos cuerpos y el
rechazo de Cañón. Pasaron los cuatro.

La prueba de detención de dos tareas daba una sola reserva en 27a61248f
y 2fe0f849a. El primer trayecto pasaba por fuera. Se acercó su origen al
paso y se separó la entrada de ambos conservando los destinos. Se siguen
exigiendo dos reservas de la misma hoja, una detención común, cancelación
sin efectos y retirada sin mover los dos cuerpos. Los siete controles de
`native-gate-removal-native` pasaron con los dos binarios instalados y al
repetir usando el standalone anterior.

Repetición completa de la selección de portones con concurrencia dos,
393/393 en 310,7 s. Se usaron los archivos de tests que empiezan por
`spatial-native-gate`, `native-gate-`, `spatial-desert-compound-gate`,
`gate-articulation`, `gate-passages`, `gates.`, `spatial-worker-gate` o
`native-farm-restored-gate`. Incluye los usos de paso abierto, cierre
diferido por ocupación, reanudación, daño, reparación y retirada.

### W126b · El desnivel del negativo también debe ser real

Con el apoyo por postes de W125 el lugar de los controles de compra de
Sabana ya es legal. Terra comprobó otro punto del mismo suelo, (114, −32)
sin giro, con 1,126 m de caída en el primer metro. La orden llega a la
admisión física y se rechaza por apoyo. El control de compra anterior
sigue comparando el saldo, las estructuras y el trabajador antes de
completar los cruces legales. Pasaron 4/4 en la copia y en el árbol con
`native-farm-raid-flight-savanna` y el filtro
`a paid fixed passage in Savanna|a paid Savanna .* opens for Farm`.

### W128 · Girar ante un cultivo protegido y guardar la oleada

La nueva partida de Sabana 712 sobre el Worker congelado de W125m (7e0ca31d7) se detuvo al pedir el checkpoint en t53450,80279, tras 88 noches. Se reprodujo desde el guardado real t53419,84496, ahora en `tests/fixtures/sabana712-shield-turn.json.gz`. El rumbo del facóquero 21804 difería en π al girar. Posición, reloj, fase y los siete puntos de la ruta eran correctos. La ruta ya aporta su orientación. Se conserva con la comprobación de finitud y se elimina la comparación con la pose anterior.

El segundo rechazo ocurría al volver a abrir. El guardado del cultivo 21568 con el escudo 21808 exigía un único cuerpo. Restaurar usa ahora el mismo registro por actor que el juego en marcha y conserva la identidad del escudo, del cultivo y del cuerpo. Ya no hay una segunda variable para el último contacto restaurado.

Control reproducible con Node 20, `--test --test-name-pattern="a change of direction at a shield" tests/native-simulation-without-draw.test.js`. Worker real sin Draw, cuatro ataques y un escudo. Guardar con física habilitada, rechazar el cambio de identidad del escudo, recargar, comprobar la reserva y la salud de los cuatro derribados, esperar recuperación y caducidad sin nuevos impactos. Pasa con standalone y con el núcleo pthread en la misma autoridad. También pasan los cinco relevos de escudo, dos derribados con otro corredor, reserva con caída simultánea y objetivos alternativos al escudo. Build Vite WebGPU Worker correcta. La repetición larga desde el checkpoint con el cambio de rumbo aislado es diagnóstica, no una campaña nueva del conjunto instalado.

SHA-256 standalone `043eeea2f8af768b7011196cfd197c623394ca0897946c24d25e22927776dca7`, pthread `068b495c958086302bd19b20e0d56065e2aa359aabe704a18b86b0186d9eeb76`, módulo JS sin cambios `8b09bb97e146e9bc676043b6fe9ba1b25301312cc42b5b2f39a96aef6ded4b0d`.

### W127 y W129 · La primera incursión usa el mismo planificador que la oleada

Antes, con un facóquero y una Empalizada comprada en Gran Río 712, la autoridad ensayaba de antemano la secuencia de blancos en una función exclusiva. Comprar además Zarzas en (76, 0), fuera del corredor, bastaba para recibir `Native task game cohort contains an unsupported mover` después de NightStarted. Ahora la declaración de cuerpos, el objetivo, el acceso, la reserva, la reconsideración tras cada golpe y la retirada entran por `prepareShelteredRaidWave` para uno o varios animales. Se elimina `prepareShelteredRaidAttack`, el pronóstico duplicado `nativeBarrierApproachAvailable`, la devolución de llamada de ensayo de la puerta y la entrada externa sobrante de cultivo. Se mantienen los productores internos del planificador. La cuota se lee del plan si existe y de la especie para el lote diurno o un plan anterior al sistema de presión. El cupo inicial de cultivos sigue siendo regla de selección.

Una puerta ya elegida puede abrirse durante la vuelta del trabajador. Para elegir una puerta nueva debe estar cerrada. La propiedad de un golpe ya aplicado depende del mecanismo, no de que la hoja siga intacta tras el daño. Los formatos anteriores de corredor y ataque siguen sirviendo cuando ya describen el corte completo. La plantilla de grupo conserva la información adicional cuando se necesita. El derrumbe no exige que un rinoceronte haya agotado sus golpes por el mero hecho de que queden cultivos.

- `native-simulation-without-draw`, filtro `the first raid attacks its chosen palisade`, tres casos en cada WASM. Una y dos puertas pagadas, y un caso construido al retirar del plan las propiedades posteriores al formato antiguo. Guardar entre golpes y recargar da 120 → 100 → 80, dos identificadores distintos, segunda hoja a 60 y cerrada, centro a 600. En el overlay también se comprobó la continuación desde aproximación y retirada. Los tramos vecinos 6 y 16 están a la misma distancia. La prueba exige que se conserve el vecino elegido y los daños, y valida la distancia real de contacto en lugar de una coordenada de servicio única.
- `tools/guardian/audit-astra-motion.mjs --two-gates --rejoin`, Edge/NVIDIA. Pérdida provocada a 370,65 y sustituto unido a 372,85. Dos impactos sobre structure-5, retirada, RaidEnded y cero errores GPU a 404,45. La autoridad avanza sin visor.
- Coste local de la llamada de preparación en el Worker, mismo guardado de una puerta, reloj monotónico, seis arranques por versión, primero descartado. Antes 19,94 / 20,28 / 20,26 / 17,76 / 15,15 ms y ahora 19,12 / 22,75 / 16,77 / 17,05 / 16,07 ms. Hay solapamiento. No se infiere aceleración del juego ni se incluye todo el coste de la incursión. Los cinco archivos fuente del motor eliminan 99 líneas y añaden 38.
- SHA-256 standalone `3af6b11a79b8a1db90a0857a671b9857344bb31cd4e859a31764f3f37134526c`, pthread `970240ed42054ba98f635fe8ac6b055a996d1351b85c77cb4fc9d6e8cb092771`. Módulo JS sin cambios.

Sigue abierto el grupo de regresiones de oleadas densas de `native-pressure-wave-admission`. Hay diferencias de cobertura por selección de otra ruta y rechazos reales en la frontera de derrumbe y en una comprobación de cohorte. Se reprodujeron por separado en la base anterior.

Controles instalados adicionales, 80/80 en ruina de centro, empalizada, escudo, pausa y entrada de oleada, 7/7 Worker sin Draw, 3/3 pthread y build WebGPU Worker. El diagnóstico de W128 reanudado tras la noche 88 llegó a CampaignWon con 2445 ataques verificados y 13 despertares en el acumulado. Terra inició desde cero otro control congelado en 207329012.

### W131 · Evitar censos innecesarios al consultar la espera

En `nativeAnimalWaveWait` se conservan primero las dos retenciones nativas de ruta. A continuación una reserva, un objetivo o un camino bastan para descartar una espera ordinaria. Solo se consulta el perfil de oleada al entrar o esperar. La retirada ya lo valida en su propio testigo.

Contraste local en la partida de 16 participantes de `native-pressure-wave-admission`, caso de cultivos próximos al centro. En una copia privada se ejecutaron ambas funciones sobre los mismos objetos y se compararon sus resultados durante los primeros 35 segundos lógicos. Sin divergencias. Doce cortes desde 3600,01 hasta 3633,02 espaciados al menos 3 s, con 12–15 actores con objetivo. Por corte, nueve pares en orden alterno de cien pasadas completas de 16 consultas, descartando los tres primeros. Mediana de las medianas por grupo con `process.hrtime.bigint`, 53,84 → 4,95 μs de tiempo transcurrido en hilo de CPU. No mide duración de fotograma ni de la partida. Los identificadores y la comparación A/B no entran en producto.

Instalado, 12/12 en dos vistas de ribera, rotación del registro, cola, seis biomas, defensas y Continuar con y sin preparación previa.

### W130 · Cambiar de objetivo una vez al caer el centro

Durante el derrumbe en t3648,12, el golpe 9816 ya concluido contra el cultivo 4550 figuraba entre los cuerpos acreditados para el cambio de mundo. El animal 5425 pidió el cultivo 4222 antes de cerrar esa misma operación y el cambio rechazó la secuencia 230 en lugar de 229. La reserva de ese paso lógico se consultaba únicamente al retirarse. Ahora la misma regla se evalúa antes de elegir cualquier sucesor. Cuando Game vuelve a pasar por el actor, el cambio de mundo ya ha concluido. No se añade ninguna espera de presentación.

Los cortes fijos 3652,6 y 3655,8 ya no caen a ambos lados del derrumbe en la partida actual. Terra recuperó los dos guardados públicos de W105 (dc330332c) con el montaje original en `native-pressure-wave-admission.test.js`. Son `pressure-leases-{collapsing,ruined}.json.gz`. Se valida la referencia concedida, se rechazan cambios de identidad y coordenadas, se restaura con la autoridad instalada y se exige conservación de la cuota, una retirada completa, un solo desenlace y ningún ataque duplicado. Se observaron 23 y 22 impactos tras los cortes. En el recorrido actual se verifican las concesiones vivas del centro perdido y los golpes nuevos sobre cultivos en el superviviente. Se conserva la prueba negativa de publicación.

`pressure-cut-{approach,wait,nearby}.json.gz` son estados de diagnóstico y su evento, no guardados. Se tomaron respectivamente al certificar la retirada con historial estructural, la espera por pérdida de cultivo y la pérdida previa a la retirada del centro en W105. Las falsificaciones de identidad, cantidad, saldo, reloj y secuencia se ejecutan siempre, sin depender de repetir un cruce en la misma trayectoria. Seis controles instalados pasan, incluidos los dos guardados, los tres estados y la oleada en vivo.

### W132 · Retirar en conjunto los cultivos destruidos por un mismo impacto

El rinoceronte 5428 había avanzado desde su golpe anterior hasta una ruta al cultivo 4560. El golpe 9939 de otro participante destruyó varios cultivos en t3847,76. Al resolver cada pérdida por separado se invalidaba primero su camino para recalcular y luego se cancelaba el recálculo. Game no recibía el paso legítimo a espera. El lote nativo ahora conserva las posiciones de todos los cuerpos afectados y al final procesa una sola vez los bloqueos pendientes. Se reutiliza el tratamiento de la caída de un centro. Desaparece su bloque particular. No hay un adaptador gráfico para corregir eventos a posteriori.

Con el mismo montaje, 5428 conserva el cuerpo 12 y solicita el cultivo 5271 en 3847,90. Las tandas de 16 y 10 animales terminan con 139 impactos, saldo conservado y retirada de todos. Pasos 1 × 0,8 s hasta 4129,80 y 8 o 10 × 0,1 s hasta 4096,38. No se exige igualdad entre esos tiempos. Repetición instalada de 8 × 0,1, 3754 avances y 4967 pasos.

Terra conservó un checkpoint público W105 a 3744,80, justo antes del corte de retirada (`pressure-before-retreat-stop.json.gz`). En el control de admisión con Draw de prueba todavía fuerza la parada y se verifica salida y progreso. En el Worker sin Draw el actor 5421 llega directamente a su destino. Se exige que no se gaste de nuevo la retirada, que no haya daños repetidos y que se pierdan los cultivos alcanzados. Los dos últimos perfiles están en `native-pressure-wave-admission` y `native-simulation-without-draw`. 3/3 instalados, control de salida también en pthread y build Vite WebGPU Worker.

SHA-256 standalone `fb33c9e95d40b7f1d902e729203b700c5744014a9382867b31507d9162ef3499`, pthread `d9a96e366405165a888ff01b1b9e62f4ac815a19318f60f339e3675e6410c5d3`. Módulo JS sin cambios.

### W133 · Derrumbe de un portón con el visor ausente

Un portón pagado de Gran Río se daña antes de la incursión mediante `hitStructure`. Con 40 o 60 PV, con y sin una segunda hoja de Zarzas intacta, los cuatro casos en el Worker sin Draw fallaban antes del cambio. La validación de la retirada de la barrera exigía el preparador de recursos de Draw. También se elegía la única hoja del mapa en lugar del portón golpeado y la readmisión de la ruta nativa rechazaba la existencia de otro motor.

El mismo cambio de topología consume ahora la reserva de WASM en el subpaso de Game, con independencia del dibujo. El perfil gráfico anterior conserva sus comprobaciones de publicación. La pareja de impacto y daño identifica el portón. El resto de mecanismos continúa participando en el control físico del corredor y se exige que el hueco quede libre. Al guardar se admite la dirección inicial de una ruta con el giro ya acreditado y se comprueba la pose de todas las hojas instaladas.

En `tests/native-simulation-without-draw.test.js` pasan los siete casos con recarga entre golpes, incluidos el plan antiguo y el derrumbe ya iniciado (7/7 standalone y 7/7 pthread). Si la hoja cae con el primer golpe, el segundo se aplica a una muralla maciza vecina. Si cae con el segundo, se retira el atacante. El centro conserva 600 PV, el portón ajeno permanece cerrado con sus 60 PV y solo se publica una ruina. 80/80 en la selección de empalizadas, escudos, pausa, admisión y centros. Empaquetado Vite WebGPU Worker. En la simulación sin visor se omiten la preparación gráfica, la copia de las entidades para Draw y el acuse de ese cambio. No se añade trabajo al giro de la hoja.

SHA-256 standalone `bc02d43950b3fd199198b2fc4d85ec04455923a443b7f8b78a6f61eef211f597`, pthread `9489b3ac40615738546366c43f911c68c7c9ca9c2c12927453a6d260613ccd68`. Módulo JS sin cambios.

En NVIDIA, `tools/guardian/audit-astra-motion.mjs --two-gates --damaged --rejoin` destruye el dispositivo a 390,05 s durante el derrumbe y vuelve a tomar el estado a 392,50 s. El inspector de desarrollo exige la geometría de ruina visible de structure-5, la selección disponible al final y la escena aplicada. Dos impactos distintos en structure-5 y structure-6, fin a 406,45 s, cero animales pendientes y cero errores GPU. Un primer intento ya había terminado la incursión cuando la prueba todavía pedía ver al animal. Se permite su ausencia una vez constatado RaidEnded. La comprobación de la malla usa el inspector únicamente en desarrollo.

### W134 · El atacante puede abandonar un centro antes de que acabe el derrumbe

El control de dos centros con 75 cultivos aún exigía el instante de reasignación histórico. En el recorrido actual, el cuerpo 2 del actor 5419 concluye el ataque al centro y recibe la aproximación a plant-4687 a 3644,70 s. El derrumbe termina a 3647,86 s. La prueba comprueba ahora el cuerpo, el destino, el orden de las concesiones, la finalización del golpe, la caída de los dos centros y el agotamiento de las oleadas. 60 impactos y fin de incursión a 3734,50 s.

Terra recuperó en W105 la fuente del primer derrumbe con aproximaciones y golpes de cultivo simultáneos y el relevo de 5419 después del derrumbe. La prueba independiente lee ambas concesiones y exige que el validador rechace una coordenada adulterada en las dos referencias de un ataque terminado. Es un testigo de autoridad y de la transición histórica, no un guardado de disco. En W105 el intento de guardar justo antes fue rechazado por `physics-active`. Pasan ambos controles de `tests/native-pressure-wave-admission.test.js`. Sin cambio de producto.

### W135 · Volver a guardar tras retirar la hoja

Conservando otra hoja cerrada, cada corte por separado pasaba. Al encadenar la recarga de la Empalizada intacta, la del derrumbe y la de la ruina, la última devolvía `physics-active`. Se unifica la salida después de la retirada de una muralla y de un portón. El obstáculo debe haber desaparecido de navegación y del conjunto de motores. Las demás hojas deben estar asentadas. Se conserva la comprobación del objetivo golpeado, el cuerpo de retirada y su salida.

Se prueban las tres recargas en orden con 60 PV y las dos últimas con 40 PV. Las siete variantes acumulan 13 recargas sin Draw en cada binario. 7/7 standalone, 7/7 pthread y 19 casos de Gran Río y Empalizada con el consumidor anterior. Sin recompilar WASM.

### W136 · Selección de cultivo o defensa

`targetFor` comprueba reservas, espacio libre y transitabilidad en un único punto para la planta o la defensa propuesta por el planificador nativo. El selector de sucesor hacia el centro comprueba si queda una planta atacable antes de recorrer los actores, estructuras y trabajadores. Se conservan las comprobaciones físicas de aproximación y los criterios específicos de elegibilidad del cultivo.

Medición CPU de `nativeShelteredCropCenterSuccessor` antes y después en Node 20.19 con las mismas instancias deserializadas. En cada proceso se alternaron ambas funciones durante 10 rondas de 1200 pasadas por la lista de animales, descartando 3 rondas y tomando la mediana de 7 en microsegundos por consulta. Dos procesos. En `pressure-before-retreat-stop` (16 animales, 75 cultivos vivos) 1,99→0,080 y 2,07→0,055. En `gran-rio712-pressure-gate-strike` (4 y 1) 1,19→0,087 y 0,70→0,079. En `gran-rio712-pressure-center-strike` (3 y 0) 1,06→1,08 y 0,62→0,57. Mismas decisiones. Son tiempos de la consulta aislada.

85/85 en selección, regiones, movimiento y ataques y 7/7 recargas de portón. El control de escudo en `native-ordinary-animal-crop-host` ya fallaba sobre 115543a3f. Situaba un escudo sin radio en el animal y esperaba que todas las plantas quedasen protegidas. Se comprueba que con el radio de Game y una planta cubierta puede escogerse otra expuesta. Con todas cubiertas, la búsqueda de cultivo queda vacía sin gastar el golpe. La retirada y el rechazo de la concesión caducada siguen comprobándose.

### W137 · Derrumbe y cambio de defensa en una oleada

Se adelanta solo el planificador a la noche 6 en la partida de Gran Río con dos puertas compradas. Es una prueba dirigida. No acredita los cinco días intermedios. El deterioro previo se aplica por `hitStructure`. El caso con la puerta a 40 PV perdía primero la ruta de un animal que atacaba otra defensa. Después rechazaba que el atacante cambiara de objetivo con otros tres cuerpos vivos. Al desaparecer el portón, el segmento de salida se seguía validando contra el mecanismo retirado.

- La oleada distingue la existencia de una estructura de su elegibilidad como blanco. El golpe se coteja con el daño y el atacante que lo produjo. Tanto un atacante solo como un miembro de la oleada pueden buscar otra defensa con los mismos requisitos de cuerpo y de espacio libre.
- En la autoridad independiente, quitar un único obstáculo reutiliza la operación nativa de retirar la barrera. La simulación conserva el control del daño y del evento, sin devolución de compra. La revisión de la ruta deja de consultar la hoja retirada. La transacción conjunta de varias barreras o de expiración simultánea de un escudo sigue separada. El perfil de pruebas con admisión gráfica conserva sus contratos antiguos.
- Ante el rechazo físico de un camino hacia la muralla, `requestAttackAccess` ensaya otro punto de servicio de la misma defensa, igual que hace para el centro. Los demás errores no se convierten en reintentos. La variante con 45 PV fallaba al primer impacto aun reconstruyendo la ruta al mismo punto. La de 60 PV cae al segundo impacto.

Pruebas con Node 20.19 y `--test-name-pattern='a wave finishes|the first raid attacks its chosen palisade'` sobre `tests/native-simulation-without-draw.test.js` en Worker sin Draw, 10/10. Las tres oleadas terminan con diez impactos distintos, cuotas individuales respetadas, una sola ruina, la segunda hoja y el centro intactos. En pthread pasaron esos diez casos y el de pérdida múltiple de cultivos. Vite Worker y 87/87 controles de empalizadas, escudos, pausa, admisión, ruina del centro y retirada pasaron. SHA-256 standalone `7A55D5DB73F3DD278A6B4206C264230A400294413FB6BE0815C499B373E83159`, pthread `6A84CFE32598CE1CD5C56D858B49F5DE6BFBD515F3B045F21FA35CC8736A3729`. Cargador y Worker auxiliar sin cambios.

NVIDIA con `node tools/guardian/audit-astra-motion.mjs --two-gates --rejoin --damaged --wave`. Cuatro cuerpos y cuatro programas en la pausa, pérdida a 441,15 s, conexión nueva a 443,55. Al comprobar el visor nuevo la oleada ya se había retirado. Puerta 5 en ruinas visible y seleccionable, diez impactos únicos, cierre a 479,30 y cero errores de GPU. No certifica un fotograma intermedio de los cuatro cuerpos en el sustituto.

Coste aislado al comprobar la hoja durante su derrumbe. Se tomó el estado del Worker de dos puertas de la primera noche a 390,08 s con 20 PV. Siete series de 50.000 llamadas tras una de calentamiento por versión, con `process.hrtime.bigint`. Mediana anterior 0,879 µs al buscar el golpe en el historial y actual 0,020 µs al consultar vida, umbral y tiempo restante. Ambas aceptaron todas las muestras. Es tiempo transcurrido de esa función bajo carga concurrente. La prueba independiente de Terra reanudó desde la ruina a 442,60, pero a 441,20 la captura durante el derrumbe no se ofrecía. Se mantiene abierto ese corte.

### W138 · Guardar mientras cae una defensa de la oleada

El diagnóstico independiente de W137 rechazó el guardado a 441,20 s y aceptó la ruina a 442,60. El mensaje `physics-active` no identificaba la causa. Se exigía que el corte de una sola ruta acreditara al grupo. Una partida que ya acredita a todos los participantes mediante el registro de la oleada puede guardar una hoja asentada que está cayendo. El estado de la hoja se comprueba por su posición, sin usar el material como permiso. Al restaurar se validan también la vida frente al umbral de derrumbe, el tiempo restante y la identidad del mecanismo. Una apertura a medias sin su programa no se trata como hoja quieta.

- Controles de puerta a 40 y pared a 45 o 60 PV. En cada uno, guardar y reabrir durante el derrumbe y otra vez tras él, terminar la oleada, verificar las cuotas de cada animal, diez impactos únicos, un derrumbe y ningún daño al portón ajeno o al centro. Tres casos positivos en standalone y pthread, más siete de la primera noche en standalone. Tres alteraciones rechazadas en standalone (vida entera, apertura 0,5 y ocho segundos restantes). El control independiente de los dos cortes originales ya pudo cargar y terminar ambos.
- NVIDIA y Vite Worker. `node tools/guardian/audit-astra-motion.mjs --two-gates --rejoin --damaged --wave --reload-collapse` genera el guardado en un Worker sin Draw. Cuatro actores visibles a 442,60 s, ruina seleccionable, pérdida a 442,60, reposición a 444,75. Se ejecutaron los seis golpes que quedaban en ese guardado, ninguno sobre la hoja caída. Final a 479,40 y cero errores GPU. La inspección del reemplazo encontró la oleada ya terminada. Los cinco golpes restantes de la comprobación independiente corresponden a otra cadencia de avance del arnés.
- Primera regresión de compatibilidad 55/57. Con uno y dos trabajadores se ofrecía guardar cuando la nueva aproximación todavía estaba pendiente. Se exige que la ruta haya sido adquirida por la simulación para este corte. Ningún recibo de presentación. Repetidos ambos negativos con éxito, además de los tres positivos y los tres rechazos del Worker en esos casos y dos regresiones de la primera noche de la selección final junto con la captura y el empaquetado. Queda por investigar aparte la espera de algunos cuerpos ante otro encuadre y más de una defensa debilitada en la misma oleada.

### W139–141 · Una ruta aunque cambie la defensa

Dos bloqueos independientes en Gran Río. Pruebas sobre los recintos comprados de una y dos hojas, con el plan de presión del día 6 adelantado. Son cortes de diagnóstico. No representan cinco jornadas anteriores de economía.

- Con dos empalizadas a 45 PV y la puerta a 40, el animal 25 se quedó quieto desde 440,64 hasta 1328 s. Al retirarse la hoja se invalidaba la referencia del itinerario en curso pero sobrevivía la de la solicitud en espera. Ahora también se descarta ese permiso obsoleto y el motor valida el paso según las barreras vigentes. No se cancela el objetivo nuevo. Con todas las murallas debilitadas, el siguiente límite fue el rechazo del centro elegido por el animal 24 tras tumbar una pared. Las alternativas de cultivo o centro quedan disponibles después de romper una defensa. Decide Game. Se verifica el impacto de origen y se reutiliza el acceso físico al nuevo destino. En la última prueba de ese recinto cayeron seis defensas y el centro recibió tres impactos. El otro portón permaneció intacto.
- Con la cámara a x=88 en el recinto intacto, los animales 23 y 24 quedaban permanentemente en el nacimiento. Se planificaba la llegada a una pared sin la comprobación continua de trayecto que ya se hacía para el centro entre portones. Al adquirir la ruta la rechazaba el motor en cada paso. Se usa la misma comprobación inicial para todos los destinos si hay puertas. Terra contrastó la corrección por separado a x=75, 81, 85, 88, 90 y 95. Las seis incursiones terminaron. En x=88 uno de los dos animales tuvo que esperar a otro. Ambos llegaron a su destino, dieron sus tres golpes y salieron.
- Coste en x=88, autoridad directa, desde el guardado hasta 444,8 s, cinco parejas con medición de tiempo transcurrido alrededor de las funciones WASM. Los intentos fallidos antes de la activación pasaron de 408 rechazos permanentes a 106 esperas de tránsito. Se adquirieron 11 recorridos frente a 6. Las cuatro solicitudes iniciales subieron de 5,59 a 23,61 ms de mediana en conjunto. Se midió bajo carga concurrente, sin inferir una mejora global de rendimiento.
- Worker instalado, ocho casos. Pthread, seis positivos de oleada con motor real. Se comprueba que cada participante respeta su cuota y los diez impactos son únicos, sin imponer destinos idénticos entre ejecuciones.
- SHA-256 standalone `0e528ef15a42283ee2d1c0c70e4e62a349212e14f995e77235043495b40bd926`, pthread `69d02e1b0bf5b5f018b462f3de794a2426dcbe62036b9286e8b7b0169cd5c642`. El cargador y las interfaces se mantienen. Build Vite Worker correcto.
- NVIDIA en `tools/guardian/audit-astra-motion.mjs --two-gates --rejoin --damaged --wave --damaged-walls`. Cuatro cuerpos presentados al perder el dispositivo a 440,65 s. La simulación avanzó a 443,10 antes de conectar al sustituto. La inspección a 465,85 ya encontró los cuatro visibles y tres programas solicitados. No se infiere que fuera el primer cuadro. Al finalizar a 502,30 las seis ruinas eran visibles y la selección estaba lista. Diez impactos (seis defensas, una planta y tres al centro), sin daños en el otro portón ni errores GPU.

### W142 · Dar tiempo a despejar un paso ocupado

En la autoridad de juego, una petición de ruta de animal que devuelve «ocupado» espera 0,25 s de reloj lógico antes de volver a comprobar el mismo paso. Es la cadencia que ya se usa para la llegada civil bloqueada. El siguiente paso sigue examinando al resto de participantes. La clave es el objeto y la secuencia de solicitud. Si cambia la orden, se procesa al instante. Es una decisión de frecuencia de consulta, sin cambio en las condiciones físicas para conceder paso y sin temporizador de pared.

- Gran Río, x=88, mismo binario y corte a 444,8 s que W141, tres parejas alternando espera y original. En cada pareja hubo cuatro decisiones iniciales y once rutas aceptadas en cada variante. Intentos bloqueados 106 → 36. Tiempo transcurrido acumulado dentro de esas llamadas WASM, mediana 42,08 → 12,35 ms (30,27 / 42,08 / 44,02 frente a 16,64 / 12,35 / 11,95). Lectura local con carga concurrente. No es tiempo exclusivo de procesador ni una comparación de FPS.
- Prueba de despacho con una orden sustituida a 100 ms y otro animal libre en el mismo paso. Trece pruebas de recintos en Worker aislado y en el instalado. Seis casos de oleadas con pthread. La selección de compatibilidad que se inició tras W141 terminó 57/57. El control de presión con una modificación manual del ángulo requería rechazo en el lector: desde W129 una hoja ya elegida puede abrirse durante la vuelta del trabajador. Se conserva el negativo de media apertura sin programa y de reserva ajena en el lector. La apertura completa falsificada se rechaza al cotejar los cuerpos en el motor y tanto la modificación del material como la de la ubicación al reconstruir la geometría, sin adquirir ningún ticket. Se repitió la prueba completa para marcha y golpe. Regresión ampliada aún en curso al registrar el cambio.

### W143–144 · Continuar con el archivo de animación retenido

`node tools/guardian/audit-astra-live-package.mjs .cache/astra-worker-w143 gran-rio712-two-gates-before-first-night --tag-legacy --hold-beast`. El generador de la caída es común a las dos sondas. Parte del recinto pagado, prepara la sexta noche y reduce la vida del portón hasta 40 antes de arrancar la simulación. El guardado a 442 s se obtiene del mismo Worker que en el juego. La etiqueta de procedencia se añade explícitamente porque el recinto de QA es anterior a la etiqueta. No se altera la aplicación empaquetada.

- Entrada pública Continuar en Edge. Se retuvo `/content/baked-animations/warthog.bin` antes de abrir la partida, se completó el derrumbe y los seis golpes restantes sin repetir el daño de la hoja, amaneció y se contrató a una persona. Seguía pendiente una descarga al pulsar la salida, sin soltarla desde el arnés. El menú se montó después de guardar a los 96,69 ms y Continuar quedó visible a los 4244,18 ms. La solicitud se canceló al cerrar el mundo. Se releyó la misma ranura en el día 7, sin ataque activo. Primera pasada anterior 89,99 y 4613,64 ms, con el control de red antes de abrir el diálogo. Son dos observaciones de la máquina local.
- Contraste separado del visor de W141 con las seis defensas debilitadas y pérdida real provocada. Un observador temporal en el Host después de consumir el reloj, sin alterar los paquetes, registró en el sustituto el primer envío con reloj de mundo a 443,15 s. La primera muestra de programas se envió en el cuadro 5 a 446,35 s, con muestra a 446,30 y estimación 446,542 dentro del horizonte 459,251. Estos dos envíos aún no tenían uniformes de personajes. No se confunde su presencia posterior con una aparición instantánea. Diez golpes, fin a 503 y ningún error GPU.

### W145 · Tres hojas pagadas y solo un atacante

La primera noche en Gran Río se construyó desde semilla 712 Mapungubwe. Plátano (86,5, 10), Empalizada en (86,5, 13), once muros en cadena y dos portones de Zarzas a (76, 0) y (70, −12). Se contrató un joven. El guardado a 368 s se conserva comprimido en `tests/fixtures/gran-rio712-three-gates-before-first-night.json.gz`. El caso daña la Empalizada hasta 40 PV y comprueba la misma regla del paso de una o dos puertas. Después del primer golpe, el motor guarda la aproximación a la pared vecina. En este recorrido el formato de una sola ruta todavía sale del escritor ordinario. La recarga fallaba con `Saved native gate successor rejected: -2`. La partida equivalente con ningún contratado usa el formato de grupo y no reproducía el rechazo.

Se elimina el tope de dos mecanismos en la reconstrucción. Ya se comprueba cada mecanismo instalado, su estado de reposo y las reservas de paso, además de la geometría del recorrido y el objetivo. Se suprime el mismo tope indirecto en el predicado de acompañantes del centro. Se mantienen los requisitos de que las otras hojas estén intactas y asentadas. Dos impactos diferentes, una ruina, cero daño en el centro y los dos portones ajenos cerrados y sin daño. La prueba vuelve a cargar la ruina antes de exigir el fin de incursión.

Se ejecutaron los ocho casos de la primera incursión sin Draw con ambos binarios instalados y seis casos de regresión de Gran Río y Desierto. El lote extenso anterior de producción inicial, disponibilidad del golpe y oleadas cerró 68/69. La prueba sobre una puerta falsificada, corregida en W142, se verificó aparte (1/1). Se mantiene el rechazo al reconstruir la autoridad antes del primer avance. No se atribuye el lote inicial a una sola versión de binarios.

SHA-256 de standalone `892D6DC91DC430709278C52F77405A6502F59165866006BEFBB1FEBE2E8E1E51`, pthread `8322609ECF844D9C2195DB23C963DA101AF3F72AF752A02A41ED1EDD74AF9599` y cargador `8B09BB97E146E9BC676043B6FE9BA1B25301312CC42B5B2F39A96AEF6DED4B0D`.
Compilación WebGPU Worker y empaquetado terminados. Se repitieron también 14 casos de portones y oleadas con standalone y seis de oleadas con pthread, todos correctos.

### W146 · Tercera victoria desde el inicio sin Draw

Terra arrancó el jugador de `tools/guardian/audit-astra-campaign.mjs` en la versión congelada de W128 (`207329012`). Verificados los 2.524 archivos frente al manifiesto y al archivo del commit. La partida de Sabana 712 Mapungubwe empezó a cero sin guardar ni reanudar previamente. Se verificaron 56.167 órdenes consecutivas, 32.361 identificadores únicos de eventos, cien noches, cien incursiones iniciadas y cerradas, cien evaluaciones de despertar y una victoria al día 101 con saldo 198. Los 2.445 ataques del guardián consumados coinciden uno a uno con el objetivo, el daño positivo y el hechizo activado. Las 13 cargas ganadas preceden a sus 13 bendiciones y coinciden con la orden y el destino. Sin rechazos de esas dos mecánicas. El jugador recibió además rechazos válidos de colocación y 35 de escudo por ocupación. En 227 consultas la sonda devolvió `physics-active` y la partida continuó. Esa sonda no pedía el bloque de física que sí solicita Guardar. No se conoce el motivo individual de cada corte ni cuántos habría podido almacenar el juego.

[Recibo con conteos, huellas y emparejamiento de bendiciones](performance/astra-third-100.json). La observación cubre la autoridad compartida con WebGPU sin visor, con anterioridad a los cambios posteriores a W128. La selección en pantalla y los efectos visibles requieren los controles del navegador.

### W147 · Señales del visor tras la pérdida real de dispositivo

Sobre el paquete de W145 se repitió `audit-astra-live-package.mjs` en la partida de Gran Río con tres puertas, `--tag-legacy --hold-beast`. La prueba adelanta el plan al día seis y deteriora el portón. Continuar, el derrumbe y el guardado al día siete funcionaron manteniendo pendiente una descarga del facóquero al ordenar la salida. El menú se montó en 118 ms, Continuar estuvo disponible en 3.874 ms y se guardó un trabajador contratado en marcha. Los dos portones ajenos conservaban 60 PV.

En otro recorrido, `audit-astra-motion.mjs --two-gates --rejoin --damaged --wave --damaged-walls`, se midió en NVIDIA el tiempo a partir de abrir el visor sustituto, después de las esperas deliberadas de la prueba. En una pasada con carga concurrente, primer envío de mundo a +2,32 s, cuatro modelos listos y marcados visibles por Surface entre +13,98 y +14,13 s, primer envío con uniformes de movimiento observados a +24,14 s. Este último usa fuente 467,10 s a 467,95 s y horizonte 472,76 s. Los tiempos de preparación variaron con la carga. Los indicadores no prueban visibilidad en píxeles de cada cuerpo. Se registraron diez ataques distintos, fin a 502,95 s y cero errores. Queda una espera de presentación perceptible en frío. El motor no aguardó la disponibilidad de los modelos.

### W148 · El inventario del guardado no es el programa de una maniobra

Los lectores de Farm, regreso al refugio y huida compartían controles duplicados y cotas de 1.024 puertas o, al heredar un derrumbe, dos. Ahora `validCheckpointGateList` valida cada identidad, unicidad y apertura, y cada lector exige los campos propios del formato. Se mantienen los mínimos de los formatos antiguos de lista frente al campo singular. La pertenencia de las reservas al capturar la huida se consulta en un conjunto. La lectura del inventario y los motores que efectivamente tienen que moverse tienen tamaños independientes.

`tests/native-gate-inventory.test.js` genera 2, 3, 7, 1.024, 1.025 y 2.049 entradas, con un único motor Farm. También rechaza duplicados, aperturas inválidas y una hoja ya destruida que reaparece. Antes pasaba 1/6. Tras instalar, 6/6 y el arranque en frío de Desierto con la hoja abierta pasaron en Node 20 directo. El cargador de sobreposiciones de QA alteró el resultado de esa última espera incluso sirviendo la fuente anterior sin cambios funcionales, por lo que se contrastó sin él. Los tamaños grandes son ensayos de formato, sin inferir capacidad de compra, latencia ni número de cruces simultáneos de una partida real.

### W149 · Cantidad variable desde una apertura jugable

`paidGateEnclosure(t,count)` construye la finca por comandos, paga los portones y contrata después. La primera serie reveló un problema independiente del guardado. Se podía comprar una hoja cerrada sobre el lugar donde nace el trabajador. Al contratar, el cuerpo aparecía dentro y en la recarga el motor rechazaba la ocupación. El control de colocación ahora prueba el radio del trabajador en la entrada contra postes y hoja cerrada o muro macizo. No barre la rotación ni convierte todo el vano fijo en un obstáculo. Se conserva el saldo al rechazar la compra. No se ha intentado reubicar automáticamente a un trabajador de un guardado antiguo que ya solape una hoja.

Node 20 en el árbol, 92/92 entre `wall-placement-native`, `gate-passages`, `fluid-center-placement` y `native-gate-addition-authority`. En `native-simulation-without-draw`, filtro `the first raid attacks its chosen palisade`, 10/10 incluidos el formato anterior y los inventarios generados de 3, 5 y 8 puertas. El deterioro de la hoja de interés a 40 PV se prepara en la prueba. Se verifica el derrumbe y se recarga tanto tras el primer golpe como tras la ruina. El generador está limitado por las ubicaciones y los recursos de esta partida. Ninguna de sus cantidades se configura en el motor.

### W150 · Reservar una defensa mientras un civil vuelve a casa

El censo de nacimiento o de recarga ya valida los cuerpos, incluidos los retornos. Wild Engine volvía a exigir a todos los civiles en el refugio al elegir un muro o portón, y otra vez al restaurar la aproximación. Se retiran esos vetos y se conserva la pertenencia del cuerpo al grupo admitido, el destino, su mecanismo y la comprobación espacial. El caso de Gran Río con siete atacantes (plan adelantado) y el de Desierto (segunda noche natural, dos y tres hojas) fallaban al nacer. Una primera corrección permitió nacer pero no leer el guardado tomado durante la aproximación. La definitiva permite ambas cosas.

Prueba en `native-simulation-without-draw`, `a concurrent return and an attack`. Desde el amanecer de Desierto, se contrata, se compra otra hoja y se guarda con la hiena acercándose al objetivo de 20 PV, otro portón abierto y Home activo. Un Worker nuevo consume el guardado y termina con un derrumbe, dos golpes al centro y la hoja ajena intacta. 7/7 con los grupos `a wave finishes` y `a wave clears`. El caso nuevo también pasó con el núcleo pthread real y memoria compartida en el adaptador de prueba. Vite WebGPU Worker remoto con ciclo nativo empaquetado. SHA-256 standalone `6B8F7AAC6EEE50C9CA53A45CF91539A7B8493D93CA94C41F20A3D03B5D22D163`, pthread `7B0112D4DDB28364DDA82A7660AD478D015104B42056A4C0E2BD583D61780D56`, cargador sin cambio `8B09BB97E146E9BC676043B6FE9BA1B25301312CC42B5B2F39A96AEF6DED4B0D`.

No se certifica el protocolo de Draw histórico. La prueba antigua de segunda noche con el motor anterior fallaba en la reserva. Con este binario y esa integración, el Host histórico rechaza el nacimiento con Home activo. En una variante de diagnóstico sin la exigencia de una segunda hoja reservada, la hiena terminó y el trabajador ya estaba en el refugio al caer la puerta. El primer guardado disponible se observó a 940,80 s y el posterior a 942,15 s. No se cumplió la precondición histórica del cuadro compartido. Se mantiene la comprobación abierta.

### W151–154 · El inventario no elige la ruta de huida

Se elimina en Game la exigencia de una o dos puertas para reconocer el recinto y en la autoridad la búsqueda del “otro” portón entre exactamente dos. La selección de un portón pendiente comprueba la identidad de su objetivo. Con un ataque al portón y un regreso sin reservas de puerta se declara el regreso independiente junto al grupo de ataque. Si lleva reservas, la ruta conserva los cruces y el reloj nativos. No hay un parámetro de mapa, un límite nuevo, ni una condición por tipo de visor para tomar esa decisión.

La proyección en cada paso recorría todo el inventario por cada hoja. Ahora comprueba las identidades en una pasada y solo construye un conjunto de las restantes si aparecen en otro orden. Microprueba en Node 20 sobre la comprobación de identidades aislada, cinco series tras calentar, mediana en µs por llamada, con la misma mezcla de un centro, N puertas y un muro, en orden de alta. N=8 de 0,52 a 0,37, N=64 de 6,08 a 2,54, N=256 de 37,14 a 11,02, N=1.024 de 373,85 a 42,64. También se ensayó la permutación y el rechazo de un propietario sustituido o ausente. No incluye lectura de poses WASM, guardado ni renderizado.

Repetición de producto sobre los WASM W150. Node 20, filtro `a concurrent return and an attack|a wave finishes|a wave clears|the first raid attacks its chosen palisade`, 17/17, incluido el Worker al recargar. El recorrido de la hiena también pasó en pthread y el empaquetado WebGPU Worker remoto terminó. Otros 30/30 en `native-gate-inventory`, `native-desert-gated-flight-checkpoint`, `native-farm-restored-gate` y `native-refuge-closing-gates-recovery`.

Límites de la evidencia. La batería histórica de la segunda noche de Desierto no está verde. El protocolo antiguo de Draw presupone que no hay otro cuerpo activo al recibir el nacimiento del grupo. En la variante privada que mantuvo la pareja antigua, se comprobó además que `nativeAnimalCropPublicationMatches` aceptaba una coordenada del objetivo alterada y una reserva ausente. Tras contrastar esas dos condiciones solo en diagnóstico, el regreso readmitido abrió el motor 14 entre 927,08 y 927,68 y terminó a 929,92. El derrumbe comenzó a 939,95. Ese recorrido ya no prueba simultaneidad. No se suprimieron los controles. Tampoco se ha generalizado aquí el acceso por posición de la estructura en el arranque mixto histórico de Manglares ni se han certificado miles de maniobras simultáneas. El objetivo autónomo de A6 figura en pausa.

## Cierre según A6-CIERRE-VIGENTE · 19 de diciembre de 2026

[Informe de integración, regresiones y rendimiento](performance/a6-campaign-20261219/README.md)
y [registro de las 100 noches con WebGPU Worker y Draw](performance/a6-campaign-20261219/campaign.json).
Victoria en la misma ranura con cuatro continuaciones. El informe separa
las pruebas de recuperación, los picos de arranque y los casos históricos
que siguen sin pasar. A6 terminado con el alcance vigente.
