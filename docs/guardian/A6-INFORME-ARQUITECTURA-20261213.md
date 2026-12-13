# Wild Guardians Africa · Informe de arquitectura A6

**13 de diciembre de 2026 · Astra · Rama `codex/guardian-3d-animation`**

| Referencia | Revisión |
|---|---|
| Rama recibida de Sol | [`fc947ff2f`][base] |
| Fin de la primera intervención | [`5f4848ad9`][first] |
| Corte de producto examinado | [`92e41edf9`][g2] |
| Comparaciones | [Intervención completa][total] · [Ampliación][extra] |

**Estado general: en curso. Relevo aplazado.** En el ataque nocturno a cultivos con los trabajadores refugiados, los seis biomas ya utilizan una misma regla de admisión. Las oleadas pueden incorporar dos rinocerontes y atacar estructuras. Queda un bloqueo reproducido en una incursión de 26 animales. Mientras una partida legal pueda quedar así, no se puede dar por terminada la generalización.

El código de producto creció **88 líneas netas** desde la recepción de la rama. De ellas, 50 corresponden a la ampliación. Las dos unificaciones de esta etapa se compensan entre sí. Las 50 restantes se reparten entre el soporte de estructuras compartidas y la gestión de un golpe que llega tarde.

## 1. Mecánica generalizada · Ataque nocturno a cultivos

### Antes

Con la misma combinación de un facóquero, un trabajador contratado y refugiado, dos plátanos comprados y un centro, Sabana y Desierto podían terminar la incursión. Ambas partidas daban falso en la admisión usada por los otros cuatro biomas. Otros predicados les daban paso y varias fases reconstruían esa decisión por separado.

```text
Ataque a un cultivo
├── Sabana      → nativeShelteredSavannaCropRaid()
├── Desierto    → nativeDesertIntroductoryRaid()
└── Otros cuatro biomas → admisión de una noche con centro único
```

[Consultar el código anterior][oldcrop] · [Ver las eliminaciones en el diff G1][g1]

### Después

```text
Ataque a un cultivo
└── nativeShelteredCropRaid()
    ├── Identidad del animal y radio de catálogo
    ├── Plan nocturno y cuota aplicable
    ├── Trabajadores refugiados y estado de las estructuras
    └── Game selecciona y reserva el destino
        ├── Wild Engine comprueba el recorrido físico
        ├── Draw presenta el mismo cuerpo en el instante confirmado
        ├── Game vuelve a evaluar los objetivos elegibles
        └── Ataque al centro y retirada al agotar la cuota
```

El [punto de entrada común][crop] acepta la disposición de un solo centro y la disposición introductoria con defensas compatibles. En este último caso debe comprobar también las estructuras y los portones. La diferencia relevante es la presencia de obstáculos físicos. En ambas partidas del ejemplo se concede un ataque de cultivo. Después, `nativeShelteredCropCenterSuccessor` comprueba si queda algún cultivo elegible. El segundo plátano sigue vivo, pero la cuota ya se gastó.

La [misma prueba parametrizada][testcrop] ejecuta los seis biomas con WASM y un Host de dibujo determinista. Cada cuerpo obtiene cinco programas consecutivos: aproximación al cultivo, golpe, aproximación al centro, golpe y retirada. Las cinco primeras presentaciones tienen edad cero. El ensayo comprueba además dos identificadores de golpe distintos, una sola finalización y el saldo tras las compras.

| Bioma | Semilla | Golpe al cultivo (s) | Golpe al centro (s) | Plantas destruidas | Salud final del centro | Retirada |
|---|---:|---:|---:|---:|---:|---|
| Sabana | 712 | 397,752 | 407,952 | 1 | 580 | Sí |
| Desierto | 712 | 407,852 | 418,652 | 1 | 580 | Sí |
| Gran Río | 712 | 397,752 | 407,952 | 1 | 580 | Sí |
| Volcanes | 712 | 400,352 | 410,552 | 1 | 580 | Sí |
| Manglares | 123 | 560,370 | 567,670 | 1 | 580 | Sí |
| Gran Cañón | 712 | 376,052 | 390,452 | 1 | 580 | Sí |

Los tiempos son segundos de simulación de la [serie original G1][g1data]. Se permite que cambien las trayectorias y sus tiempos al variar la geometría. El ensayo compara las reglas y consecuencias de juego. La verificación con una GPU física se documenta por separado.

## 2. Mecánica en corrección · Oleadas y reservas simultáneas

### Antes

El generador de incursiones podía elegir dos rinocerontes en la misma tanda. La admisión comprobaba que apareciera exactamente uno para permitir esa especie. Además, otra función enumeraba las especies válidas.

```javascript
function nativeShelteredWaveHasRhino(animals){
 return animals.length<=16&&animals.filter(animal=>animal?.species==='rhino').length===1;
}
```

### Después

El [diff de composición de oleadas][g2] sustituye el recuento particular por una [consulta al catálogo][radius].

```javascript
export function raidFootprintRadius(species){
 if(typeof species!=='string')return null;
 const radius=ANIMAL_ACTIONS.animals[species]?.presentation?.footprint?.radius;
 return Number.isFinite(radius)&&radius>0?radius:null;
}
```

`nativePressureWaveMembers` coteja cada participante con el plan, exige el radio original y comprueba la salida de los miembros de tandas anteriores. La receta actual divide el grupo en lotes de 16. Los animales que ya salieron dejan de consumir capacidad simultánea. El límite de 64 entradas activas del formato de guardado se controla aparte.

La [prueba de admisión][testwave] parte de una finca del día 18. Se añadieron 3.000 unidades de capital de prueba, se pagaron 20 plantaciones mediante órdenes ordinarias y se adelantó la planificación del calendario. La noche 79 produjo dos tandas de 16 y 10. El ensayo no simula los 61 días intermedios. El generador eligió la composición, las cuotas y las posiciones de aparición.

| Comprobación | Antes | Después |
|---|---|---|
| Dos rinocerontes en la misma tanda | Rechazo | Admitidos |
| Animales 5428 y 5430 | Sin ejecución | Mantienen sus radios, orígenes y asignaciones |
| 16 cuerpos distintos | La admisión impedía comenzar | Confirmados |
| Segunda tanda de 10 | Inaccesible en este caso | Comienza después de la retirada de los 16 anteriores |
| Radio alterado, especie desconocida o lote de 17 | Cobertura desigual | Rechazo verificado |
| Incursión completa | Inaccesible en este caso | Depende todavía del orden de preparación |

### Qué sigue fallando

En dos ensayos privados sobre la misma receta se observaron resultados distintos.

| Ensayo | Inicio de la segunda tanda (iteración) | Impactos | Salidas | Finalización |
|---|---:|---:|---:|---|
| Con bloqueo | 401 | 130 | 19 | Siete participantes sin progreso al detener el ensayo tras 2.200 iteraciones |
| Con otra cadencia de preparación | 712 | 138 | 26 | Un evento `RaidEnded` |

En el ensayo bloqueado, la primera tanda sí completó 85 impactos y 16 salidas. Se incorporaron dos regiones de terreno antes de la segunda tanda. Hay que fijar el orden de preparación, identificar la dependencia de cada participante y probar el progreso y la conservación de las cuotas. La diferencia entre ambas ejecuciones aún no identifica por sí sola la causa.

Sí se corrigió un fallo independiente. El animal 5417 preparó un golpe sobre el cultivo 4526 a los 3.848 s. A los 3.848,56 s se retiró la aproximación por pérdida del cultivo. La solicitud llegó a Draw a los 3.849 s. Ahora solo se descarta como obsoleta si coincide con la ruta revocada. Una solicitud que falsea el destino, el cuerpo, la generación, la fase o la secuencia sigue dando error. [Prueba de regresión de Draw][testlate].

**Seguimiento posterior al informe original.** Dos repeticiones privadas de la receta terminaron con 26 salidas y un solo `RaidEnded` cada una. La que esperaba a que el preparador quedase libre entre avances contó 137 impactos y dejó el centro con 311 puntos. La otra contó 138 y dejó 411 puntos. Esto refuerza la necesidad de comprobar tanto el progreso como los efectos de la cadencia. No se ha aislado cuánto corresponde al orden de preparación y cuánto a otros cambios de temporización.

## 3. Qué métodos, rutas y validaciones se retiraron

| Antes | Ahora | Cambio |
|---|---|---|
| `nativeShelteredSavannaCropRaid` y `nativeDesertIntroductoryRaid` | `nativeShelteredCropRaid` comprueba la pertenencia, la huella, la cuota y el refugio. | [G1][g1] |
| Lista `shelteredNightCenterSpecies` y alternativas regionales repetidas al publicar y retirarse | La huella se obtiene del catálogo. La comprobación de objetivo y reserva se hace sobre el actor que los posee. | [G1][g1] |
| `nativeShelteredPalisadeGateCanStart` y `nativeShelteredSolidWallCanStart` | `nativeBarrierApproachAvailable` concentra la decisión de aproximación. Persisten predicados específicos del tipo de objetivo. | [G4][g4] |
| `nativeFinishedPalisadeSuccessorMatches` y `nativeDesertFinishedCenterSuccessorMatches` | `nativeFinishedStrikeSuccessorMatches` comprueba el origen del golpe completado. | [G4][g4] |
| `nav_restore_farm_birth_first_strike`, `nav_restore_farm_birth_second_strike`, `nav_restore_farm_birth_third_strike` y `nav_restore_farm_birth_home_strike` | Una entrada WASM, `nav_restore_farm_birth_strike`. Los lectores interpretan v6–v11 y el formato v12 expresa impactos y programas. | [G6][g6] |
| `nativeShelteredShieldCropRaid`, `shieldCropBiome` y filtro regional en `guardianInterruptBoundary` | Admisión común de cultivo y prueba del cuerpo, la sesión y el reloj adquiridos. | [Escudo][shield] |
| `nav_animal_plan_wave_center` | `nav_animal_plan_wave_structure` permite que la oleada solicite el centro o un muro intacto. | [Estructuras][walls] |
| `nativeShelteredWaveHasRhino`, `nativeShelteredWaveSpecies` y lista paralela de especies para la entrada | Radio de catálogo, identidad en el plan y capacidad simultánea de la receta. | [G2][g2] |

Una función común puede seguir llamando a predicados especializados. Por ejemplo, la [admisión de barreras][barrier] aún distingue cómo certificar una hoja y un muro fijo. Por eso se contabiliza la retirada de las dos entradas antiguas y se mantiene pendiente la eliminación de las restricciones artificiales que hay debajo.

## 4. Qué sigue vivo y cuándo debe retirarse

| Código o restricción vigente | Por qué permanece | Trabajo y criterio de salida |
|---|---|---|
| [`nativeShelteredWaveProfile`][members] | Para ciertas oleadas exige todos los trabajadores refugiados y ningún hechizo activo. Garantiza aislamiento a costa de excluir combinaciones legales. | **Fase 2 · G2/G3.** Comprobar la relación de cada trabajador, hechizo y reserva con el actor afectado. Demostrar progreso bajo ambos órdenes de preparación. |
| [`nativeShelteredPalisadeRaid`, `nativeShelteredPalisadeBirthTarget` y `nativeShelteredSolidWallTarget`][barrier] | La primera sigue exigiendo una sola Empalizada cerrada. La prueba de una hoja no acredita dos reservas simultáneas. | **Fase 2 · G3/G4.** Acreditar barridos y reservas de todas las hojas implicadas. Probar muro → muro, muro → portón y portón → muro, incluido el derrumbe compartido. |
| [`nativeDesertCarryRaid` y `nativeShelteredDesertCarryCrop`][carry] | La procedencia de la caja soltada al huir todavía se liga a Desierto, un facóquero y un solo trabajador. | **Fase 2 · G3/G5.** Validar el evento de caída de carga, su hora, el trabajador y su refugio sin filtros regionales. |
| [`nativeMovingHomeCropRaid`][carry] y admisión de un único regreso activo | Se usan combinaciones concretas para excluir cruces sin permiso entre la huida y el agresor. | **Fase 2 · G3/G5.** Resolver varios regresos por conflictos reales de corredores y destinos. Un participante ajeno debe poder continuar. |
| Centro único, un impacto al civil y hasta tres al centro en el encuentro | Hay supuestos de un único propietario y formatos que acotan los impactos reconstruibles. | **Fases 2 y 3 · G3–G6.** Comprobar cada destino por identidad y sustituir las cuotas artificiales por historial de daño y saldo. Conservar los límites de diseño demostrados. |
| [`targetForImpl` y `legacyFallbacks`][legacy] | Algunas selecciones todavía recurren al camino anterior si falta una decisión nativa. El contador permite detectarlo. | **Fase 2 · G2–G5.** Cubrir destinos, esperas, sucesores y retiradas con el selector canónico. Retirar la ejecución alternativa del producto. Mantener una referencia independiente para pruebas. |
| [`legacyCropWave`][cold] | Permite importar ciertas rutas históricas sin checkpoint nativo. | **Fase 3 · G6.** Normalizar los datos al leerlos, conservar la compatibilidad y utilizar el mismo ejecutor que una partida actual. |
| Restauración de rutas simultáneas | Al recargar se solicitan permisos nuevos en orden de actor. En Desierto un golpe posterior pasó de 164,62 a 166,22 s. | **Fase 3 · G6/G7.** Distinguir programas adquiridos y pendientes. Reponer plazos, orden y dependencias sin bloquear el reloj ni reutilizar permisos caducados. |
| Esperas de Continuar y cierre con preparación pendiente | Falta separar el tiempo del preparador, la cola de presentación y la GPU, y comprobar el cierre público cuando vuelve la tarea civil en Gran Río. | **Fase 4 · G7/G8.** Medir el recorrido completo y verificar el cierre ordinario. La parada rechazada por la sonda no demuestra por sí sola un fallo del menú público. |

### Diferencias que sí exige el juego

- **Hoja móvil y muro fijo.** Una hoja tiene un recorrido, un reloj y un volumen barrido. Un muro fijo ocupa una huella estable.
- **Transporte y huida.** La caja soltada debe quedar en el estado correcto una sola vez. La carga y su propietario determinan la consecuencia.
- **Escudo.** Puede absorber el impacto. Hay que comprobar su zona y vigencia al resolver el golpe.
- **Refugio y movimiento.** Un trabajador refugiado carece de cuerpo exterior activo. Uno en tránsito puede compartir una reserva o cruzar una ruta.
- **Cuotas.** El tutorial puede limitar los ataques a cultivos. La presencia de otro cultivo vivo no garantiza que siga siendo elegible.
- **Guardados históricos.** El lector debe interpretar formatos anteriores. La versión del fichero no debe elegir una ruta de ejecución diferente.

Se mantienen las comprobaciones independientes en las fronteras entre Game, autoridad, Wild Engine y Draw. Cada componente debe rechazar una identidad, un instante o un permiso que no coincida con su propia evidencia.

## 5. Cuánto ha crecido el código

### Producto

La unidad es una línea de texto bajo `src/`. Se comparan revisiones publicadas y se excluyen binarios. Una línea reemplazada cuenta como una baja y una alta.

| Periodo | Altas | Bajas | Neto |
|---|---:|---:|---:|
| [Primera intervención][phase1] | 745 | 707 | +38 |
| [Ampliación][extra] | 176 | 126 | +50 |
| **[Entre los dos extremos][total]** | **901** | **813** | **+88** |

Las altas y bajas de los periodos no se suman directamente. Una línea modificada en ambos periodos puede aparecer una sola vez en la comparación final. Los saldos netos sí se suman. Las 813 bajas incluyen reemplazos, por lo que no equivalen a 813 líneas de duplicación eliminadas.

### Ampliación · Separación por finalidad

| Finalidad | Alcance del diff | Altas | Bajas | Neto |
|---|---|---:|---:|---:|
| Unificar Escudo y guardián | [`5dafd0ec4`][shield] | 23 | 30 | −7 |
| Unificar composición, radios y capacidad de tanda | [`92e41edf9`][g2] salvo `native-route-control.js` | 38 | 31 | +7 |
| Capacidad nueva de atacar estructuras compartidas | [`1d18b440a`][walls] | 109 | 62 | +47 |
| Corregir la llegada tardía de golpes revocados | [`92e41edf9`][g2], solo `native-route-control.js` | 6 | 3 | +3 |
| **Total** | | **176** | **126** | **+50** |

### Primera intervención · Grupos de revisiones

| Finalidad | Revisiones | Altas | Bajas | Neto |
|---|---|---:|---:|---:|
| Unificar cultivos y restauración de golpes | [G1][g1] y [G6][g6] | 137 | 146 | −9 |
| Simultaneidad del regreso al refugio y el agresor | [`cdeda2afb`][home] | 113 | 92 | +21 |
| Trabajo mixto de oleadas, barreras, sucesores y solapamientos | [`a52c1e78d`][peers], [`8d970fa3f`][g4], [`b46aba091`][contact] y [`6e36de880`][breach] | 525 | 499 | +26 |

Esta tabla suma trabajo por revisión, incluidas ediciones intermedias. El último grupo mezcla eliminación de atajos y soporte de nuevas interacciones. Atribuir cada línea a una sola finalidad daría una precisión falsa.

### Resto del repositorio

| Categoría acumulada hasta el corte | Altas | Bajas | Neto |
|---|---:|---:|---:|
| Pruebas | 648 | 40 | +608 |
| Herramientas de verificación | 348 | 0 | +348 |
| Documentación Markdown | 910 | 0 | +910 |
| Evidencias en JSON | 1.845 | 0 | +1.845 |
| Script de compilación y cargador generado | 2 | 2 | 0 |

Dos WASM y seis archivos binarios de prueba quedan fuera de las cifras de texto. Este informe, redactado después del corte, también queda fuera del recuento.

## 6. Verificación y criterio de cierre

La última selección de regresión de esta etapa pasó **104 de 104 pruebas**. La compilación WebGPU Worker terminó correctamente. En [dos pasadas físicas de la oleada de cuatro animales][gpu] en una NVIDIA GTX 1660 se observaron 22 primeras presentaciones con edad cero en cada recorrido, nueve golpes, la muralla a 49 puntos, el centro a 498 y retirada completa. El parámetro de hilos solicitado en el navegador no acredita por sí solo el motor efectivo. Esta prueba física tiene un alcance distinto del ensayo privado de 26 animales.

Quedan abiertos **e-R3** (dependencias de barreras y ciclos de vida), **e-R4** (recorridos ordinarios completos y esperas físicas) y **f-R4** (aplicación coordinada con preparación gráfica bloqueada). La fase 4 debe repetir las variantes independientes G8 con la implementación congelada, probar pérdida de Draw y verificar la continuidad al guardar y cargar. Hasta entonces el relevo sigue aplazado.

### Cómo comprobar las cifras

Ejecutar en la raíz del repositorio con PowerShell. Las revisiones son fijas para que los resultados no cambien al avanzar la rama.

```powershell
git diff --shortstat fc947ff2f 5f4848ad9 -- src
git diff --shortstat 5f4848ad9 92e41edf9 -- src
git diff --shortstat fc947ff2f 92e41edf9 -- src
git diff --numstat fc947ff2f 92e41edf9
git diff --shortstat 1d18b440a 92e41edf9 -- src ':(exclude)src/rendering/native-route-control.js'
git diff --shortstat 1d18b440a 92e41edf9 -- src/rendering/native-route-control.js
```

### Cómo ejecutar las pruebas que sustentan el informe

En una copia preparada del proyecto con Node 20.19 y los binarios del corte, ejecutar G1 por separado y después la selección de 104 pruebas. Los recorridos largos privados de 26 animales son observaciones de diagnóstico. La prueba publicada de dos rinocerontes cubre su admisión y primer dibujo.

```powershell
& .cache/tooling/node20.exe --test tests/native-sheltered-night-crops.test.js
& .cache/tooling/node20.exe --test --test-concurrency=2 tests/native-pressure-wave-admission.test.js tests/native-great-river-palisade-attack.test.js tests/native-route-control.test.js tests/raid-desert-wall-target.test.js tests/raid-pressure-plan.test.js tests/raid-pressure-lifecycle.test.js tests/raid-pressure-budget.test.js tests/native-animal-crop-roster.test.mjs tests/native-animal-finished-strikes.test.mjs tests/raid-wave-entry-readiness.test.js
```

[Registro de G1–G8][book] · [Ampliación y controles pendientes][record] · [Estado del relevo][handoff]

[base]: https://github.com/dossijeo/wild-guardians-africa/commit/fc947ff2f1f4c70f3538215c61aa314e7231cd48
[first]: https://github.com/dossijeo/wild-guardians-africa/commit/5f4848ad9c8366d01bc7741d887eac3028c3e16f
[g2]: https://github.com/dossijeo/wild-guardians-africa/commit/92e41edf9080fea90c5f4df7e9ee7d16926ace09
[g1]: https://github.com/dossijeo/wild-guardians-africa/commit/d325bcc21d2e1e231a7051e190b466763b6f4182
[g4]: https://github.com/dossijeo/wild-guardians-africa/commit/8d970fa3f0f90c7765eb1d8809d3be71aa7e66c6
[g6]: https://github.com/dossijeo/wild-guardians-africa/commit/767668c39dc5da5c8adf5c881ee134b982be671b
[shield]: https://github.com/dossijeo/wild-guardians-africa/commit/5dafd0ec48139a85d62e7a473ce64ef910987cdb
[walls]: https://github.com/dossijeo/wild-guardians-africa/commit/1d18b440a72d71b92872826c5b41e84fe98f95c1
[home]: https://github.com/dossijeo/wild-guardians-africa/commit/cdeda2afb65b26c461a9e5464ab9cbc13ecb301c
[peers]: https://github.com/dossijeo/wild-guardians-africa/commit/a52c1e78d1ef098b7441dd995e065040b17c5ed5
[contact]: https://github.com/dossijeo/wild-guardians-africa/commit/b46aba09105f1039641be8f83d68a3b48cd6a741
[breach]: https://github.com/dossijeo/wild-guardians-africa/commit/6e36de8802c1dee74bca46c99b23ade8ea2154f8
[phase1]: https://github.com/dossijeo/wild-guardians-africa/compare/fc947ff2f1f4c70f3538215c61aa314e7231cd48...5f4848ad9c8366d01bc7741d887eac3028c3e16f
[extra]: https://github.com/dossijeo/wild-guardians-africa/compare/5f4848ad9c8366d01bc7741d887eac3028c3e16f...92e41edf9080fea90c5f4df7e9ee7d16926ace09
[total]: https://github.com/dossijeo/wild-guardians-africa/compare/fc947ff2f1f4c70f3538215c61aa314e7231cd48...92e41edf9080fea90c5f4df7e9ee7d16926ace09
[oldcrop]: https://github.com/dossijeo/wild-guardians-africa/blob/767668c39dc5da5c8adf5c881ee134b982be671b/src/simulation/raids.js
[crop]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/src/simulation/raids.js#L1260-L1264
[testcrop]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/tests/native-sheltered-night-crops.test.js
[g1data]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/docs/guardian/A6-ASTRA.md#L296-L324
[radius]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/src/simulation/raid-wave-profile.js
[testwave]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/tests/native-pressure-wave-admission.test.js
[testlate]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/tests/native-route-control.test.js
[barrier]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/src/simulation/raids.js#L1632-L1688
[members]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/src/simulation/raids.js#L1265-L1311
[carry]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/src/simulation/raids.js#L1061-L1079
[legacy]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/src/simulation/raids.js#L536-L669
[cold]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/src/simulation/simulation-authority.js#L261-L269
[gpu]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/docs/guardian/performance/astra-pressure-enclosure.json
[book]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/docs/guardian/A6-ASTRA.md
[record]: https://github.com/dossijeo/wild-guardians-africa/blob/8cc7b052acd9d8dd653e2b711ff3849985606530/docs/guardian/A6-ASTRA-AMPLIACION.md
[handoff]: https://github.com/dossijeo/wild-guardians-africa/blob/92e41edf9080fea90c5f4df7e9ee7d16926ace09/docs/guardian/A6-RELEVO-ASTRA.md
