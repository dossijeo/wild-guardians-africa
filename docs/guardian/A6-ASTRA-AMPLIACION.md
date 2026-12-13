# A6 · Ampliación de arquitectura antes del relevo

Gabriel amplió el encargo el 13 de diciembre. El [primer corte](A6-RELEVO-ASTRA.md)
y [G1–G8](A6-ASTRA.md) siguen siendo evidencia de regresión. El relevo está
aplazado. Referencia local y remota 5f4848ad9c8366d01bc7741d887eac3028c3e16f,
13 modificaciones ajenas presentes, índice libre. Sin reactivar a Sol.

## Inventario abierto

| Área | Regla por demostrar y primer control |
|---|---|
| Interrupciones | El dueño de un cuerpo adquirido, su destino y el volumen del hechizo determinan si hay que detenerlo. Escudo en Gran Río, luego impacto del guardián y reanudación. Validar geometría, permiso, caducidad, recarga y pérdida de Draw. |
| Barreras compartidas | Repetir la compra de G2 hasta cerrar por construcción legal el acceso. Registrar la decisión real de Game. Exigir reservas en competencia, desvío o espera acotada, una mutación y sucesores correctos cuando varios atacan la misma pieza. |
| Tránsito | Varios programas Home y hojas. Certificar el conjunto de cruces y arrendamientos por recurso y por intervalo, incluida cancelación, cambio de pose y hueco liberado. |
| Plan y participantes | Contrastar límites de catálogo, número de centros, especie, población, topes de presión y cuotas de contacto con las reglas efectivas. Evitar que el primer miembro de un array otorgue capacidad a otro. |
| Trabajo y huida | Desacoplar porte, huidas, retorno diurno, encuentros y destinos de la región. Conservar las pruebas de apoyo, suelo, líquidos y espacio. |
| Continuidad | Rastrear usos de legacy y dueño de la siguiente acción, incluidos programas simultáneos, disco, preparación y pérdida de dispositivo. Probar identidad, generación, reloj y acuses tardíos. |
| Coste y cierre | Separar las esperas de Continuar de los costes de Draw. Contrastar el cierre público cuando vuelve la tarea civil en Gran Río. e-R3, e-R4 y f-R4 abiertos hasta completar la integración y sus recorridos físicos. |

Se reservan para después de congelar cada mecanismo una intervención sobre
otro suelo con distinto apoyo, un orden de llegada invertido con una
reserva futura y una recarga con otra cuota restante durante un relevo.
Si revelan otro fallo, sustituir la reserva después de corregir la causa.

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
