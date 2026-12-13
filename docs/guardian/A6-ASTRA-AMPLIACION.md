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
