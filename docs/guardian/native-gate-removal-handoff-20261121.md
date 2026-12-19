# Retirada preparada de una puerta nativa

La orden `removeWall` retira el mecanismo y sus tres proxies en la transacción de mundo kind2. El espejo adopta la retirada antes de ejecutar las consecuencias existentes de Game. Los muros sólidos, las puertas no registradas y la ruta antigua conservan el mismo recorrido de Game. La cotización rechaza una puerta con reparación adquirida y comprueba las familias de parada antes de detener los cuerpos.

## Frontera de autoridad y dibujo

WASM localiza las rutas que aún dependen del mecanismo. La autoridad usa Stop24 para las rutas Farm que lo requieren y deja avanzar los demás cuerpos durante la preparación. El comprobante identifica la entidad, el mecanismo y el triplete ordenado de proxies. La confirmación de Game mantiene el reembolso, la pérdida de bendición y la idempotencia. El Worker entra a esta confirmación en el mismo punto de la cola que las compras.

El dibujo preparado omite la puerta junto con su reloj. La captura oculta el grupo de forma temporal, al igual que la retirada de un lote de bioma. El participante comprueba la identidad del propietario gráfico en la confirmación y lo retira por el fence existente. El Host rechaza un fotograma que aún referencia el reloj de la puerta retirada. Los demás relojes pueden seguir en ese fotograma.

Cancelar o invalidar la retirada conserva el portón, su saldo y sus proxies. La ruta siguiente usa el mismo cuerpo y respeta la espera real de la hoja. El origen de esa ruta conserva la posición y las fases exactas del dueño detenido. Una espera que empieza a menos de una unidad de precisión del origen había añadido `8,27 × 10⁻¹⁶ m` a la primera muestra y alterado un bit de la fase de marcha. El muestreo nativo fija la distancia en cero para el tiempo inicial y conserva las esperas interiores.

## Stop24 con un motor en movimiento

El preparador mantiene la raíz y las geometrías de la puerta y prepara el uniforme escalar de apertura. Su selector identifica la plantilla de Stop24 y el mecanismo. El Host exige el uniforme en el paquete antes de READY, toma la apertura final del recibo de WASM y escribe ese valor antes de enviar el primer dibujo. La selección lee esa misma muestra presentada. El paquete posterior de retirada exige que ya no figure el uniforme preparado ni el reloj del motor anterior.

Cuando la hoja termina su recorrido durante READY, WASM conserva la proyección para ese uniforme si coinciden el mecanismo, la malla y las revisiones del mundo. También comprueba que una ruta afectada conserve la reserva exacta y que la hoja haya alcanzado su destino sin movimiento pendiente. El recibo conserva el propietario y publica su apertura final. Esto permite confirmar el dibujo preparado incluso cuando el motor ya no necesita una mutación. Los cambios de los actores preparados o de la identidad del mecanismo siguen requiriendo otra preparación.

## Puerta cerrada fuera del corredor

Edge con NVIDIA Turing retuvo el READY del ticket 3 durante 613,6 ms con 18 dibujos. La puerta conservó sus mallas y siguió sin abonarse el reembolso mientras el cuerpo 1 avanzaba con el ticket Farm 2. El ticket 4 retiró el mecanismo 1 y los proxies 116, 117 y 118. Game abonó una vez 10 monedas y el dibujo confirmó la ausencia sin reloj de puerta.

La traza registró una llamada a `destroy` por cada uno de los cuatro buffers exclusivos de la puerta. Se conservaron 795 buffers entre 859 vínculos comparables, con cero sustituciones. El trabajador mantuvo la raíz y las geometrías mientras seguía avanzando sobre la misma ruta. El drenaje terminó sin errores. El primer dibujo de la retirada registró 33,4 ms. Las 240 oportunidades se enviaron y superaron el presupuesto C4 de 16,67 ms a 30 Hz, con p95 de 33,6 ms, p99 de 34,4 ms y máximo de 35,5 ms en el arranque.

## Puerta que se abre para Farm

La orden entró con la hoja al 13,25 %. El READY de Stop24 se retuvo 620,8 ms y hubo 18 dibujos mientras el trabajador seguía en movimiento. Los contadores de fábricas se mantuvieron durante esa espera. La hoja acabó de abrirse y el ticket 4 publicó la apertura nativa en 1 para el mecanismo 1. El fotograma presentó ese valor en el uniforme preparado y Game mostró la misma apertura. El cuerpo 1 quedó detenido en z=10,342 durante otros 616,8 ms y 18 dibujos, hasta confirmar la retirada.

El ticket 6 presentó la ausencia de la puerta, de su reloj y del uniforme de parada. Game abonó 10 monedas una vez. El ticket 8 reanudó Farm sobre el cuerpo y la malla originales y cruzó el lugar de la puerta retirada. La traza registró un `destroy` por cada uno de los siete buffers exclusivos. Se conservaron 760 buffers entre 824 vínculos comparables, con cero sustituciones y drenaje sin errores.

Durante la segunda espera los contadores del productor aumentaron en 18 buffers, tres texturas, tres samplers, nueve bind groups, cuatro layouts de grupo, dos layouts de pipeline, dos shaders y dos pipelines asíncronos. La traza cuenta esas altas y deja abierta su atribución por objeto. Los primeros dibujos de los tickets 4, 6 y 8 registraron 33,3, 33,3 y 33,5 ms. Las 240 oportunidades se enviaron y superaron el presupuesto a 30 Hz. El p95 fue de 34,1 ms, el p99 de 35,0 ms y el máximo de 35,8 ms quedó sin atribución.

Quedan la restauración de Repair en curso, las retiradas con otros consumidores del mecanismo y C4. [Recibos de ambos recorridos](performance/native-gate-retirement-20261121.json).

Pasaron 722 pruebas en 51 archivos. Los binarios standalone y pthread conservan los imports y añaden seis exports de retirada. El build de producción con WebGPU Worker y dibujo remoto terminó en 48,46 s.

### Pérdida de Draw antes de adquirir Stop24

La retirada comparte el mismo traspaso de Recovery que Task14 cuando la
reserva pertenece a una Farm23 vigente. Si Draw se pierde durante el primer
READY de Stop24, la autoridad retiene la ruta y el programa de su portón.
El sustituto debe acreditar los dos relojes antes de que pueda reanudarse
la simulación. En CPU se ejercitaron los dos órdenes de retiro. Tras cancelar
el Stop24, el mismo cuerpo cruzó sin otra adquisición Farm23 ni abono.

Desde «Continuar», NVIDIA destruyó Draw durante el READY del ticket 3 a
10,40 s. Los dos fences conservaron el ticket 2, el cuerpo 1 y la apertura
del 4,92 %. El cuadro ordinario entre fences permitió seleccionar al
trabajador. Tras reanudar, el cuerpo cruzó el portón original, que alcanzó
el 100 %. Se pudo guardar y el sustituto drenó al volver al menú.
[Recibo y límites](performance/native-farm-before-stop-gate-recovery-20261203.json).

### Pérdida de Draw con Stop24 adquirido y retirada pendiente

La autoridad conserva el cuerpo suspendido de Farm23 y el motor de Stop24
mientras cancela la propuesta de retirada. El sustituto debe acreditar los
dos antes de reanudar. Si Farm23 y Stop24 adquirieron sus tickets a la misma
hora, el origen de la pose detenida tiene edad cero. El orden de los tickets
y la revocación del handle anterior siguen siendo obligatorios.

Desde «Continuar», NVIDIA destruyó Draw durante el READY 5. Los dos fences y
el cuadro ordinario intermedio conservaron el mundo 4, el cuerpo 1 y el motor
al 4,92 %. El cuadro intermedio permitió seleccionar al trabajador. Tras
reanudar, Farm23 adquirió el ticket 6 sobre el mismo cuerpo y cruzó el portón
original sin abono. La partida volvió a quedar guardable y el Draw sustituto
drenó al salir al menú.
[Recibo y límites](performance/native-farm-stop24-before-removal-recovery-20261203.json).

### Pérdida de Draw después del GO de retirada con Farm detenido

El recibo de retirada identifica el motor y sus tres proxies. El reemplazo
combina esa retirada adquirida con la pose y las fases del Stop24 anterior.
El fence exige el mundo nuevo y la ausencia del motor retirado. Game
conserva el abono ya registrado. Farm23 prepara el corredor siguiente
desde la misma pose y sobre el mismo cuerpo.

En NVIDIA, Game adquirió la retirada en el mundo 6 mientras Draw todavía
mostraba el cuadro 39 del mundo 4. El dispositivo se destruyó con el cuadro
40 pendiente. Los dos fences y el cuadro ordinario intermedio del sustituto
acreditaron la pose detenida de edad cero a 10,40 s y la ausencia del motor.
El trabajador fue seleccionable y readquirió Farm23 en el ticket 7. Cruzó
el lugar del portón a 15,05 s, conservó el único abono de 10 monedas y el
sustituto drenó al volver al menú. En CPU se probaron ambos órdenes respecto
a la liberación del FIFO y se rechazaron el mundo anterior, el motor
retirado y una prueba con otro mecanismo.
[Recibo y límites](performance/native-farm-stop24-after-removal-recovery-20261203.json).

### Retirada de uno de los dos portones de Farm23

Desde el mismo guardado con dos portones, NVIDIA repitió la pérdida después
del GO y antes del primer envío del mundo nuevo. Al retirar el portón que
se estaba abriendo, el sustituto conservó el otro al 0 %. Al retirar el
portón todavía cerrado, conservó el primero al 4,92 %. Ambos fences y el
dibujo ordinario intermedio acreditaron la pose de Stop24, el mismo motor
superviviente y la ausencia del otro.

El mismo trabajador fue seleccionable y readquirió Farm23 sobre el cuerpo 1.
El motor superviviente llegó al 100 %, el trabajador llegó a Idle y la partida
volvió a quedar guardable. Cada ejecución mantuvo un solo abono de 10 monedas
y drenó al salir. En CPU, omitir el motor superviviente impide tanto acreditar
el primer dibujo como validar el fence posterior si falta en el último cuadro.
[Recibo y límites](performance/native-farm-stop24-two-gate-removal-recovery-20261203.json).

## Reserva de Carry16 y del paseo posterior

Game y WASM reproducen una orden diurna de retirada cuando la hoja del segundo
portón está al 33,33 % y Carry16 lleva una caja sobre el cuerpo 1. La consulta
nativa devuelve el actor que tiene reservado el paso. La autoridad ahora entrega
un rechazo ordinario de la orden si el actor tiene esa reserva en Carry16 o
Idle22. No prepara la retirada ni detiene a otro miembro del grupo. La caja, el
saldo, la pose y ambos mecanismos permanecen como estaban.

El mismo Carry16 termina la entrega a t24,40 y cobra una sola vez. Su sucesor
Idle22 vuelve a necesitar ambos portones y mantiene la orden rechazada. A t34,70
el paseo ya ha liberado el paso. Repetir el mismo ID de orden retira el mecanismo
2 y los tres proxies 119, 120 y 121. El otro portón permanece instalado y Game
abona 10 monedas una sola vez. El control usa el Host con cola GPU determinista.
La prueba falla en la revisión anterior durante la preparación de la orden.
Pasaron 64 pruebas de retirada, cruce y recuperación. El build de producción
con WebGPU Worker y Draw remoto terminó en 54,61 s.
Este fue el primer control de rechazo y reintento. El caso Carry16 ya tiene la
continuación descrita abajo. [Prueba del reintento desde Idle22](../../tests/native-terminal-worker-task-recovery.test.js).

## Retirada durante Carry16

La misma transacción kind2 puede retirar un portón que Carry16 tiene reservado.
WASM identifica los cuerpos, asignaciones y generaciones que conservan el
corredor. Revalida el conjunto en READY y antes de quitar el mecanismo y sus
tres proxies. El corredor retiene su calendario. Draw conserva el reloj de
Carry16 y los motores que siguen instalados, y rechaza paquetes tardíos que
quieran volver a usar el motor retirado. El roster actualiza la prueba de
puertas que usará Settlement17 cuando liquide la caja original.

Con Game, WASM y cola GPU determinista, la retirada se preparó con la hoja al
33,33 %. Pasaron el commit en ese corte, el READY revalidado después de avanzar
0,05 s y la cancelación seguida de un reintento. El cuerpo 1 y su crate conservaron
el origen de 14,50 s. En los tres órdenes la entrega abonó 14 monedas una vez a
24,40 s, además de las 10 monedas de la retirada. Otro control recargó el Carry
desde su guardado público, conservó el rig residente y preparó Settlement17 con
el único motor superviviente. Se rechazó el READY que omitía el reloj Carry y
el que cambiaba el cuerpo. El guardado posterior a la retirada conservó caja,
pose y fases. El primer dibujo tras recargar empezó en la edad cero de su nueva
admisión y solo incluyó el motor superviviente.

En NVIDIA Turing se solicitó la retirada con la hoja al 8,33 %. Mientras se
retuvo READY, la hoja original seguía visible. El paquete adquirido cambió del
ticket preparado 11 al efectivo 12 a los 21,80 s. El dibujo 92 presentó el
mismo Carry con edad 1,30 s y solo el motor `1000000`. El preparador omitió la
hoja retirada también durante las publicaciones anteriores a la confirmación
de la ausencia. Settlement17 presentó la entrega del cuerpo 1 a los 31,10 s
y Draw drenó. El mayor intervalo entre las muestras inspeccionadas fue de
78,60 ms. Siguen abiertos la pérdida de Draw durante la retirada y los
criterios generales de puertas y cadencia.
[Recibo y alcance](performance/native-gate-retained-carry-removal-20261202.json).

## Retirada durante Idle22

La misma transacción puede retirar la hoja reservada por el paseo adquirido.
El recibo distingue los paseos de las entregas. WASM mantiene cuerpo,
asignación, fases y calendario, y retira del corredor solo la dependencia del
portón retirado. Surface y Draw comprueban esa asignación en el paquete. El
control cubre READY revalidado, cancelación y reintento, y rechazo del paquete
sin reloj Idle22. La recarga desde un guardado posterior a la retirada
recupera la pose y las fases con solo el motor que queda instalado.

En NVIDIA Turing, el ancla del paseo estaba al otro lado de ambos portones.
La hoja que se iba a retirar seguía visible durante la espera de READY. El
primer envío de la retirada fue el dibujo 187, a 33,25 s. Presentó el cuerpo 1
en el mismo paseo Idle22 y conservó el motor `1000000`. El dibujo 283 presentó
al sucesor Idle21 del mismo cuerpo a los 43,55 s. La única entrega previa y el
reembolso se mantuvieron en 14 y 10 monedas. Draw drenó. El mayor intervalo
entre las muestras inspeccionadas fue de 39,20 ms.

La pérdida de Draw con ambos portones instalados ya conserva Idle22. En
Edge con NVIDIA Turing, el sustituto presentó el cuerpo 1 y los motores
`1000000` y `1000001` a 25,10 s, todos con el ticket 2. Un segundo dibujo
en pausa permitió seleccionar a `worker-900011` antes de reanudar. Game
avanzó a 25,30 s y el sustituto drenó al salir. En CPU se rechaza omitir
cualquiera de los motores y el paseo concluye en Idle21 en el mismo cuerpo.
[Recibo y alcance](performance/native-gated-idle22-terminal-recovery-20261202.json).

## Pérdida de Draw después de retirar un portón

La autoridad conserva el comprobante kind2 con la frontera anterior y la
final, los tres proxies retirados y los propietarios que mantuvieron su
asignación. El sustituto reconstruye el corredor desde WASM y conserva el
origen de los relojes del cuerpo y del motor superviviente. El primer dibujo
y el fence ya acreditan el mundo posterior a la retirada. Se rechazan el
cuerpo ajeno, el ticket anterior, la falta del reloj superviviente y la
reaparición del motor retirado.

Edge con NVIDIA Turing verificó dos pérdidas reales en Desierto. El
portón `1000001` se retiró con el ticket 4. Idle22 y Carry16 conservaron el
cuerpo 1, su asignación del ticket 2 y el motor `1000000`. El sustituto
permitió seleccionar a `worker-900011` antes de reanudar en ambos casos.
Carry16 entregó `crate-1000004` una sola vez a los 25,35 s. El saldo recibió
14 monedas por la entrega y 10 por la retirada. Ambos Draw drenaron.
Los ensayos físicos cubren un trabajador, dos portones iniciales y una
retirada. A6-07 sigue abierto para las demás combinaciones del plan.
[Recibo y comprobaciones](performance/native-terminal-gate-removal-recovery-20261202.json).

## Pérdida de Draw con la retirada preparada antes del FIFO

La recuperación toma la suspensión del productor cuando la retirada aún
espera entrar en el FIFO de la autoridad. Cancela la propuesta y espera
tanto el cierre de los callbacks del preparador como la retirada del Draw
original. Un READY tardío permite liquidar la orden cancelada sin despacharla.
El sustituto debe acreditar el mundo anterior, el corredor de Idle22 y
los dos motores antes de reanudar.

Edge con NVIDIA Turing confirmó este orden desde Continuar en Desierto.
El primer dibujo del sustituto conservó el mundo 2, el cuerpo 1 y los
dos motores a 26,55 s. Dos fences acreditaron ese instante y el picking
seleccionó a `worker-900011` antes de liberar la suspensión. El reintento
retiró solo el portón `1000001` y devolvió 10 monedas una vez. El sustituto
dibujó el mundo 5 y drenó al salir. Los controles de CPU además cubren
la pérdida anterior a READY y la cancelación desde la cola del Host.
[Recibo y comprobaciones](performance/native-gate-removal-ready-loss-20261202.json).

## Pérdida de Draw con la retirada admitida y su fence pendiente

Cuando la retirada ya ocupa una secuencia, la autoridad publica su
rechazo en esa misma secuencia antes de entregar la suspensión a Recovery.
El corte conserva ambos portones y el productor queda suspendido mientras
el sustituto prepara y presenta el corredor. El reintento conserva el ID
del comando y sigue la admisión ordinaria.

Edge con NVIDIA Turing confirmó este orden al retener brevemente el recibo
auténtico de retirada del Draw destruido. La publicación 118 rechazó la
orden sin eventos a 25,55 s. Los dos fences del sustituto acreditaron el
mundo 2, el cuerpo 1 y ambos motores a ese instante. El picking seleccionó
al mismo trabajador antes de reanudar. El reintento retiró el portón con
un solo reembolso y el sustituto drenó. Una primera pasada llevó el rechazo
ordinario a la autoridad antes de que Recovery solicitara la suspensión.
[Recibo y comprobaciones](performance/native-gate-removal-fifo-loss-20261202.json).

## Pérdida de Draw entre GO y el primer envío

En Desierto con Idle22 y dos portones, la publicación 139 retiró el
portón `1000001` y devolvió 10 monedas una vez. Edge con NVIDIA Turing
retuvo el paquete 40 tras aplicar GO4. El último envío del Draw original
seguía siendo el 39 del mundo 2. El primer envío del sustituto presentó
el mundo 4 con el cuerpo 1 y solo el motor `1000000`. Ambos fences
acreditaron el mismo instante, el picking devolvió a `worker-900011` y
el sustituto drenó. El control de CPU también exige que el paquete
antiguo se rechace y que el trabajador termine en Idle21 en el mismo
cuerpo. [Recibo y comprobaciones](performance/native-terminal-gate-removal-recovery-20261202.json).

## Recuperación de Carry16 durante la retirada

Tres pérdidas reales en NVIDIA Turing cubren READY retenido, la retirada
admitida en FIFO con el fence pendiente y GO aplicado antes del primer
envío. El sustituto presentó ambos motores en los dos primeros cortes.
En el tercero presentó directamente el mundo 4 con el motor superviviente.
En los tres conservó el cuerpo 1, el programa adquirido y
`crate-1000004`. Los dos fences y el picking comprobaron el mismo
trabajador antes de reanudar.

El reintento tras los dos primeros cortes retiró una sola vez el portón
`1000001`. En el tercero se conservó la retirada ya adquirida. Hubo un
reembolso de 10 monedas y un abono de 14 por la entrega de la caja original
en cada partida. Los tres sustitutos drenaron. Game y WASM también
pasaron el corte anterior a READY con la primera hoja en movimiento.
[Recibo y datos por corte](performance/native-carry-gate-removal-recovery-cuts-20261202.json).

## Retirada tras Stop25 de una Task14

Con Stop25 adquirido y la retirada todavía sin GO, la autoridad cancela
la orden de retirada y conserva el cuerpo y su asignación. El sustituto
debe presentar la pose detenida y los motores que siguen vigentes. Tras
comprobar ese envío y restablecer el puerto de preparación, la autoridad
publica la misma Task14 pendiente antes de pedir sus recursos. La nueva
ruta usa el mismo cuerpo y una generación posterior.

Desde «Continuar» en NVIDIA Turing, el arnés destruyó Draw con el READY
de retirada retenido y lo entregó tarde. Los dos fences acreditaron
Stop25 a 12,60 s. Entre ambos, un dibujo ordinario permitió seleccionar
`worker-900011`. Task14 volvió a adquirir el cuerpo 1 y entregó una sola
caja por 14 monedas. La retirada cancelada dejó los portones instalados,
sin reembolso. El sustituto drenó. Game y WASM también pasaron los cortes
antes de READY y con la retirada ya en cola.
[Recibo y límites](performance/native-task25-gate-removal-recovery-20261202.json).

Después de GO, el corte conserva el mundo con el portón retirado y el
reembolso ya abonado. WASM verifica que la nueva solicitud de Task14 aún
posee el cuerpo, la pose y las fases de Stop25. El sustituto presenta esa
pose en el mundo nuevo con los motores supervivientes. Su fence también
acredita el ID del portón retirado y el Host mantiene su motor revocado
en los dibujos posteriores. El control determinista cubre los dos
órdenes de pérdida respecto a la liberación del FIFO.

En NVIDIA, el Draw anterior seguía en el ticket 4 tras adquirir la
retirada del portón `1000000` en el ticket 6. El sustituto presentó el
cuerpo 1 en la pose de Stop25 con el motor `1000001`. Dos fences y el
picking acreditaron el relevo. Task14 readquirió el mismo cuerpo y la
partida registró un único reembolso de 10, una entrega de 14 y el
drenaje del sustituto.
[Recibo después de GO](performance/native-task25-gate-removal-post-go-20261202.json).

Con un segundo trabajador en Idle21, el primer envío del sustituto debe
acreditar los dos cuerpos. Los fences verifican la pose de Stop25 y el
reloj original de Idle21. NVIDIA pasó con READY retenido y después de
GO, antes del primer envío del mundo nuevo. Task14 conservó el cuerpo 1,
Idle21 conservó el cuerpo 2 y ambos recorridos registraron una sola
entrega de 14 monedas. La retirada cancelada quedó sin reembolso y la
adquirida conservó su único abono de 10.
[Recibo de los dos trabajadores](performance/native-task25-gate-removal-idle-peer-20261202.json).

## Dos Task14 sobre el mismo motor

Dos rutas Task14 adquiridas en Desierto comparten una promesa de apertura. Al
retirar el portón durante la apertura, Stop25 acredita los dos cuerpos y una
sola proyección del motor. El WASM anterior detenía a los dos trabajadores
pero perdía el recibo de la segunda Task14. Cada trabajador conserva ahora su
asignación, objetivo, pose y generación detenida. El control de Draw exige
que el siguiente pedido corresponda al mismo cuerpo en el recibo adquirido.

Game, ambos puertos y Draw determinista presentan la parada, confirman un
reembolso de 10 y readmiten ambas tareas con sus cuerpos originales y sin
el portón. Si se cancela la retirada después de Stop25, se descarta el paquete
preparado y se readmiten ambas tareas con el portón y sin reembolso. El
control de WASM comprueba que cancelar la propuesta de Stop25 conserva los
cuerpos y la topología.

La prueba con Game, WASM y Draw determinista cubre dos pérdidas a los
10,05 s. Con READY retenido, el primer envío del sustituto acredita los
cuerpos 1 y 2 y un motor compartido. Tras GO y antes del primer envío del
mundo nuevo, acredita las dos poses en el mundo que ya retiró el portón.
Los dos casos conservan el picking de ambos actores y readmiten sus tareas
con los mismos cuerpos. El recibo rechaza omitir un cuerpo, cambiar su
identidad, omitir el motor antes de GO o recuperar el motor después de GO.

Desde «Continuar» en NVIDIA Turing, el arnés conservó la pausa del guardado
a 10,05 s hasta readmitir las dos tareas. Con READY retenido, el sustituto
sometió el mundo del ticket 6 con los cuerpos 1 y 2 y un motor al 8,33 %.
Tras GO, Draw todavía mostraba ese mundo al destruir el dispositivo. El
sustituto acreditó el ticket 8, los dos cuerpos y la ausencia del portón
`1000000`. El reembolso fue cero antes de GO y 10 después. En los dos
recorridos el primer envío conservó las poses, ambos trabajadores se
pudieron seleccionar entre los fences y fueron readmitidos sobre sus
cuerpos originales. El sustituto drenó al volver al menú.
[Recibo de los dos cortes en NVIDIA](performance/native-task25-shared-gate-recovery-20261202.json).
[Control de WASM](../../tests/native-gate-removal-native.test.js) ·
[Control integrado](../../tests/native-terminal-worker-task-recovery.test.js).

### Portón completamente abierto

Con la hoja ya al 100 %, cada Stop25 conserva su propia pose, asignación
y ticket adquirido. La autoridad agrupa los dos recibos de la misma
retirada y exige que el último Stop25 acredite la frontera común. El
portón asentado conserva su apertura a través de la escena ordinaria.
Los controles rechazan otro mecanismo, apertura parcial o una frontera
que el grupo no adquirió.

NVIDIA repitió los dos órdenes con el guardado a 10,60 s. Los Stop25
adquirieron los tickets 6 y 8. Antes de GO, el sustituto sometió el mundo
8 con el portón abierto. Después de GO, sometió el mundo 10 con el portón
ausente y conservó un único reembolso de 10. Los dos fences acreditaron
ambos cuerpos y las poses exactas. Se pudieron seleccionar ambos
trabajadores entre los fences, readmitir las dos tareas y drenar Draw.
[Recibo y límites](performance/native-task25-settled-gate-recovery-20261202.json).

### Pérdida entre ambos Stop25

Con el segundo READY aún retenido, el corte contiene el Stop25 adquirido
del cuerpo 1 y la Task14 vigente del cuerpo 2. La autoridad cancela la
propuesta del segundo Stop25, espera el retiro de Draw y conserva el hold
hasta acreditar ambos cuerpos. El portón sigue al 100 %. Su único reloj
en el sustituto pertenece a la Task14 vigente. Se rechazan cuadros que
omiten un cuerpo o el motor y cuadros con el reloj de la asignación revocada.

Los controles deterministas cubren los dos órdenes de llegada del retiro
y el avance del reloj mientras espera el segundo READY. El primer cuerpo
conserva su pose y su fase detenidas. El segundo conserva su asignación y
el tiempo de su ruta. La retirada cancelada no abona un reembolso. Solo
el primer trabajador necesita readquirir Task14 para continuar.

Desde «Continuar», NVIDIA confirmó el corte a 10,60 s y lo repitió a
10,70 s después de avanzar el reloj con el segundo READY retenido. En la
segunda pasada, los dos fences acreditaron la edad de 0,10 s de la Task14
vigente y la misma pose detenida de Stop25. Ambos cortes permitieron
seleccionar a los dos trabajadores y drenaron al volver al menú.
[Recibo y límites](performance/native-task25-between-stops-recovery-20261203.json).

### Pérdida antes del primer Stop25

Con el portón completamente abierto y el primer READY retenido, la pérdida
definitiva de Draw cancela la retirada y conserva las dos Task14 adquiridas.
El segundo trabajador mantiene el único reloj del portón. El reemplazo debe
presentar ambos cuerpos y el motor de esa misma asignación antes de que se
reanude el productor. El control determinista cubre ambos órdenes de retiro y
rechaza la omisión de cualquiera de los trabajadores o la presentación del
motor con la referencia anterior.

NVIDIA verificó a 10,60 s el ticket 5 cancelado, el mundo 4 conservado entre
ambos fences y la selección de los dos trabajadores sobre el mismo dibujo.
Ambas generaciones se conservaron. La autoridad volvió a avanzar y el
sustituto drenó al regresar al menú.

Con el portón en apertura, el primer READY abarca los dos cuerpos en un
solo Stop25. NVIDIA destruyó Draw con esa propuesta retenida a 10,05 s.
El sustituto presentó ambos Task14 originales y mantuvo la apertura del
8,33 % entre fences. Picking identificó a ambos trabajadores y, después
de reanudar, el mismo motor llegó al 25 %. La cancelación tampoco abonó
la retirada en este corte y el sustituto drenó.
[Recibo y límites](performance/native-task25-before-first-stop-recovery-20261203.json).

### Task14 con dos portones antes del primer Stop25

La autoridad conserva el descriptor de recuperación ordinario y las
asignaciones adquiridas antes de ofrecer Stop25. Si se pierde Draw, cede el
hold ya existente a Recovery y cancela el READY. Contrasta de nuevo el
corredor, los cuerpos y sus recibos al adjuntar el sustituto y en el fence
que precede a la reanudación. Los dos motores siguen ligados a la misma
Task14. Si hay un compañero en Idle21, su permiso y fase también forman
parte de la prueba. El pedido de retirada cancelado conserva los dos
portones y carece de efecto en el libro de cuentas.

Los controles deterministas cierran ambos órdenes de retiro con el
compañero y el orden de hold primero con el trabajador solo. Rechazan una
descripción ajena o incompleta y un dibujo sin cualquiera de los motores.
En los tres casos se entrega una sola caja por 14 monedas.

NVIDIA reprodujo ambos recorridos desde «Continuar». El primer portón
estaba abriendo y el segundo estaba cerrado. El sustituto acreditó el
Task14 original y los dos motores en los dos fences, y el picking confirmó
los cuerpos presentes. En la pasada con compañero, Idle21 conservó los
1,10 s de reposo ya transcurridos y los 11,60 s restantes. El trabajador entregó una sola caja
por 14 monedas en cada pasada y Draw drenó al volver al menú.
[Recibos y límites](performance/native-task25-before-stop-two-gates-20261203.json).

La misma prueba solicitó retirar el segundo portón mientras seguía
cerrado. El sustituto mantuvo ambas aperturas a 10,60 s. Conservó el
primer portón al 33,33 % y el segundo al 0 % entre fences. La Task14
continuó con sus reservas originales, el segundo portón abrió y Game
confirmó una única entrega antes de volver al menú. La condición para
recuperar el primer Stop25 pendiente es la identidad de la reserva
vigente y de su programa de motor, cualquiera que sea su apertura.

Detour encola la retirada con la referencia del obstáculo y vuelve a
comprobar su generación al consumirla. Wild distingue igualmente la
propuesta del cambio adquirido y comprueba la generación de la ruta viva.
[DetourTileCache v1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L449-L461)
· [Comprobación de la generación](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L508-L518).

## Regreso civil Home18 con dos portones

WASM acredita la asignación, el cuerpo, el slot y su generación contra la
reserva del portón. El GO retira el mecanismo y sus tres proxies. El corredor,
su reloj y las reservas de los portones restantes conservan su identidad.
Surface oculta el portón en el paquete preparado. Draw verifica el reloj exacto
de Home18 y los motores supervivientes antes de admitir el paquete. Home19
recibe la asignación original con la lista de motores que todavía existen.

En Desierto, el mismo trabajador volvió al refugio al retirar el portón en
apertura (9,56 % al solicitarlo) y al retirar el segundo todavía cerrado.
En ambas pasadas se retuvo 500 ms el READY, con el portón visible y el saldo
intacto, y se confirmó un solo reembolso de 10. Tras GO, los envíos 21 y 23
presentaron la edad de la ruta original y solo el motor superviviente.
Home19 se presentó a 17,85 s y Draw drenó. El control determinista cubre
también cancelación y paquete incompleto.
[Recibo NVIDIA](performance/native-home18-two-gate-removal-20261203.json).

## Pérdida de Draw antes del primer envío de la retirada de Home18

Una partida abierta con «Continuar» puede adquirir Home18 y la retirada v4
desde el perfil que admite solo Home. La autoridad, el puente nativo y el
cliente admiten su recuperación para un único trabajador con la retirada
acreditada. Las comprobaciones de época, cuerpo, asignación, generación,
motor superviviente, reloj y presentación se aplican al sustituto antes de
reanudar. El control determinista rechaza un descriptor de otro cuerpo o un
paquete sin el motor y cubre dos pasos de autoridad entre GO y la pérdida.

En NVIDIA, el GO 4 retiró `structure-1000001` a 11,15 s con un reembolso de
10. Se destruyó el dispositivo con el cuadro 37 pendiente y el 36 todavía
visible bajo GO 2. El primer envío del sustituto presentó el cuerpo 1 y el
motor 1000000 a 11,35 s. Los dos fences comprobaron la edad 1,349999905 s.
Entre ambos, el dibujo ordinario 2 conservó el mismo reloj y permitió
seleccionar `worker-900011`. Home19 retiró el cuerpo a 19,55 s en el envío
77. Se volvió al menú con el drenaje confirmado.

Al retirar el segundo portón, `structure-1000000`, el cuadro 32 seguía
pendiente al destruir Draw. Los dos fences confirmaron la edad 1,049999952 s
del mismo cuerpo y el motor 1000001. El dibujo ordinario permitió seleccionar
al trabajador. Home19 se presentó a 19,40 s en el envío 81, con un solo
reembolso y drenaje confirmado.
[Recibo NVIDIA de recuperación](performance/native-home18-gate-removal-device-loss-20261203.json).

## Retirada durante Home18 con un segundo trabajador en Idle21

El control con WASM y cola determinista retiene READY, confirma la retirada y
destruye Draw antes de su primer envío. El sustituto exige ambos relojes y el
motor superviviente. Rechaza la falta de cualquiera de los dos trabajadores,
un motor ajeno a la frontera adquirida y el motor retirado.

En Edge con NVIDIA, «Continuar» abrió un checkpoint de Desierto con un
trabajador en Home18 y otro en Idle21. Game retiró `structure-1000000` en el
ticket 8 a 11,55 s y abonó 10 monedas una vez. Draw se perdió con el envío 45
pendiente y el 44 aún bajo el ticket 6. El primer envío del sustituto y los
dos fences acreditaron los cuerpos 2 y 1 a 11,80 s. El dibujo ordinario entre
fences conservó el motor 1000001 y se pudo seleccionar a ambos trabajadores
con la autoridad retenida. Home19 retiró el cuerpo 2 en el envío 80 a 19,85 s,
con Idle21 y el motor superviviente todavía dibujados. El sustituto drenó.

La comprobación del registro usa la atestación que acompaña a Home19. Vincula
la referencia preparada de Home18, ticket 3, con la referencia adquirida,
ticket 4. La primera comparación del arnés exigía que esos tickets fueran
iguales. Se verificaron ambos extremos y los envíos en el mismo registro.
[Recibo NVIDIA del relevo con los dos trabajadores](performance/native-home18-idle21-gate-removal-device-loss-20261203.json).

## Guardado público de Home18 después de retirar un portón

El guardado conserva la pose y fases del trabajador, la apertura restante y
el único reembolso. Al pulsar «Continuar», la autoridad reconstruye Home18
desde ese origen. El primer envío de la nueva época usa edad cero y solo el
motor del portón superviviente. El control determinista retiene READY y
comprueba que ni la pose ni la hoja avanzan antes de readquirir Home18.

En NVIDIA, al retirar `structure-1000001`, el guardado en IndexedDB quedó a
11,75 s con el portón 1000000 cerrado. «Continuar» presentó de nuevo esa
pose en el envío 17 y Home19 retiró el cuerpo a 19,50 s. El cierre anterior a
«Continuar» y el posterior a Home19 acreditaron el drenaje.

Al retirar `structure-1000000`, el guardado quedó a 11,65 s con el portón
1000001 abierto. El envío 15 de la nueva época recuperó la pose guardada y
Home19 se presentó a 18,85 s. El libro de cuentas conservó un solo reembolso
de 10 y ambas instancias de Draw drenaron.

Para fijar la apertura parcial, el arnés detuvo la captura de pasos de
Hosted antes de la orden. La retirada ordinaria del segundo portón y el
guardado conservaron el motor 1000001 al 50 % a 10,30 s. «Continuar» confirmó
el mismo porcentaje y presentó Home18 a edad cero. Home19 se presentó a
18,80 s y ambos cierres drenaron.
[Recibo NVIDIA de guardado y recarga](performance/native-home18-gate-removal-public-save-20261203.json).

## Task14 y Home18 comparten un portón durante la pérdida de Draw

WASM admite las dos rutas con una reserva sobre el mismo portón. En la
preimagen la autoridad devolvía un descriptor vacío al perder Draw. El
contrato de recuperación asigna un solo motor a la adquisición más reciente
cuando esta coincide con la frontera de mundo retenida. Surface prepara ese
motor y Draw y el fence verifican su origen junto con ambos relojes de ruta.

El control determinista exige el trabajador de Task14, el de Home18 y el
motor de la adquisición más reciente. Rechaza sustituir ese motor por el de
la ruta anterior, añadir un segundo motor y pedir el fence antes de dibujar.

En Edge con NVIDIA, a los 11,00 s se destruyó Draw con Task14 y Home18
adquiridos. El primer envío del sustituto conservó las edades respectivas
de 0,999999940 y 0,049999997 s y el portón 1000000 ligado al ticket 8 de
Home18. Ambos trabajadores fueron seleccionables con la autoridad retenida.
Tras reanudar, Action15 adquirió el cuerpo de Task14 a 19,00 s y Home19
retiró el cuerpo de regreso a 27,00 s. El sustituto confirmó el drenaje.
El arnés condujo los pasos por Hosted con los Workers y Draw de producto.
[Recibo NVIDIA de la reserva compartida](performance/native-home18-task14-shared-gate-recovery-20261203.json).

### Guardado público con las dos reservas

En Edge con NVIDIA, el menú guardó las dos rutas activas en IndexedDB a
11,35 s. «Continuar» recuperó las poses, las fases y la asignación de Task14
en una nueva época. El primer dibujo conjunto, secuencia 18, presentó los
dos cuerpos a edad cero y un solo motor, ligado a la preparación de Home18.
El portón 1000000 conservó su apertura completa. Home19 retiró el cuerpo 2
a 24,80 s en el dibujo 97, mientras el cuerpo 1 seguía en Carry16. Ambos
cierres drenaron. [Recibo NVIDIA de Guardar y Continuar](performance/native-home18-task14-shared-gate-public-save-20261203.json).

### Pérdida de Draw antes del primer avance de la recarga

El Task14 readquirido seguía marcado como pendiente en la publicación que
permitía adquirir Home18. Si Draw se perdía en ese corte, la autoridad
devolvía un descriptor de recuperación vacío. La autoridad ahora proyecta
la ejecución WASM de Task14 al publicar el snapshot de recarga, en el
mismo tiempo guardado. Conserva el emparejamiento entre estado y reloj si
el comando ya capturó un tramo de movimiento.

El control con Game y WASM retiene el READY de Home18 mientras verifica
que el snapshot sigue en la pose guardada y ya acredita Task14. Después
de ambos GO, destruye Draw antes de avanzar. El sustituto acredita los
dos relojes y el único motor. El fence rechaza la recuperación antes del
primer envío real de esa cola. Después del envío, el picking usa las edades
acreditadas y la autoridad vuelve a ejecutar dos subpasos conservando la
asignación y el saldo.

En Edge con NVIDIA, «Continuar» llegó al primer dibujo conjunto a 10,90 s.
El arnés retuvo el reloj automático de Hosted y pidió snapshots ordinarios
durante la carga. Game permaneció sin pausa, en el tiempo del guardado.
Al destruir el dispositivo, el dibujo 1 del sustituto presentó los cuerpos
1 y 2 a edad cero, con el mismo ticket de mundo y el motor 1000000. El
Draw anterior referenciaba los tickets preparados 1 y 3. El sustituto
usó los adquiridos 2 y 4 para los mismos handles. Los dos fences
acreditaron ese envío. Tras liberar el reloj, Home19 retiró el
cuerpo 2 a 24,85 s mientras el cuerpo 1 seguía en Carry16. Draw drenó.
El picking de este corte se comprobó en CPU.
[Recibo NVIDIA de pérdida tras «Continuar»](performance/native-home18-task14-shared-gate-cold-loss-20261203.json).

### Pérdida de Draw con el READY de Home18 retenido

La autoridad conserva la solicitud de regreso junto al Task14 ya adquirido
y publicado. La pérdida cancela la preparación de Home18, incluso si el
preparador se retira antes de que se suspenda la producción. El sustituto
coteja la solicitud con el canal directo y reconstruye el reloj de Task14 y
el portón. Home18 sigue inmóvil hasta su nueva adquisición.

El control con Game, WASM y cola determinista exige el motor y el
testigo de la solicitud en el primer dibujo. Rechaza un cuerpo compartido,
una solicitud alterada, un dibujo sin motor y el fence antes de enviar.
Tras acreditar el dibujo, la autoridad prepara Home18 en otro ticket con
la misma solicitud y retira el cuerpo en Home19 una sola vez. El control
mantiene la asignación de Task14 y el saldo.

En Edge con NVIDIA se destruyó el dispositivo durante la carga de
«Continuar» a 10,90 s, con el READY 3 retenido. El dibujo 1 del sustituto
presentó Task14 a edad cero y el mismo motor 1000000. Ambos fences
acreditaron ese dibujo con Home18 todavía inmóvil. Home18 preparó el
ticket 4, adquirió el 5 y presentó el mismo cuerpo 2 a edad cero. El
arnés pidió snapshots ordinarios mientras retenía el reloj automático de
Hosted. Tras continuar, el dibujo 85 acreditó Home19 a 24,05 s y Draw drenó.
[Recibo NVIDIA del READY retenido](performance/native-home18-task14-shared-gate-pending-home-loss-20261203.json).

### Pérdida de Draw antes de publicar la adquisición de Task14

Si Draw se pierde tras adquirir Task14 y antes de publicar su estado, la
autoridad verifica el corte WASM y la retirada del consumidor original.
Hosted solicita un único snapshot ligado al hold y lo añade al diario con
la siguiente secuencia. El reloj sigue en la hora guardada. El sustituto
debe presentar Task14 y el motor con Home18 todavía pendiente para que
se pueda volver a conectar el preparador y reanudar la simulación.

En Edge con NVIDIA se destruyó el dispositivo en el primer submit de
Task14, cuadro 18 a 10,90 s. El último snapshot confirmado era el 2.
Hosted incorporó el 3 al diario bajo el hold 6. El cuadro 1 del sustituto
presentó Task14 a edad cero y el mismo motor, y dos fences lo acreditaron.
El cuadro 3 presentó Home18 a edad cero. Home19 retiró el cuerpo 2 a
24,10 s en el cuadro 97 y Draw drenó. Las pruebas deterministas rechazan
otro hold, una publicación repetida y la reanudación prematura.
[Recibo NVIDIA de la publicación retenida](performance/native-home18-task14-shared-gate-unpublished-task-loss-20261203.json).

### Pérdida de Draw antes del primer GO de Task14 y Home18

En la recarga pública con ambos trabajadores pendientes, retener el primer
READY de Task14 y perder Draw podía bloquear la producción por cierre del
preparador. La autoridad conserva ahora las dos solicitudes, los cuerpos,
las poses y la apertura del portón en la frontera retenida. El sustituto
debe presentar esa frontera estacionaria antes de volver a conectar el
preparador. Cada ruta necesita su propia adquisición posterior.

En Edge con NVIDIA se canceló el READY 1 a 10,90 s. Dos fences acreditaron
el cuadro 1 del sustituto sin relojes adquiridos. El cuadro 3 presentó
Home18 y el cuadro 4 sumó Task14. Los dos cuerpos empezaron a edad cero
con un solo motor. Home19 retiró el cuerpo 2 en el cuadro 85 a 24,25 s,+mientras el trabajador 1 siguió en Carry16. El consumidor confirmó el
cierre. Las pruebas deterministas cubren ambos órdenes de retirada y
rechazan una fase adulterada en el paquete sustituto.
[Recibo NVIDIA de las dos solicitudes pendientes](performance/native-home18-task14-shared-gate-before-go-loss-20261203.json).

## Implementaciones consultadas

- Detour registra la solicitud de retirada y actualiza los tiles afectados antes de liberar la identidad del obstáculo. Wild prepara la ausencia con el dueño existente y aplica el cambio a los proxies originales. [DetourTileCache v1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp).
- Jolt coordina la retirada de un grupo de cuerpos bajo la misma frontera de escritura. OpenRA limpia la huella bloqueada al retirar la puerta de su mundo. Wild agrupa el mecanismo y sus tres proxies en la transacción de mundo. [Jolt v5.3.0 BodyInterface](https://github.com/jrouwe/JoltPhysics/blob/v5.3.0/Jolt/Physics/Body/BodyInterface.cpp#L187-L196), [OpenRA Gate](https://github.com/OpenRA/OpenRA/blob/release-20250330/OpenRA.Mods.Common/Traits/Buildings/Gate.cs#L118-L121).
- Detour copia la posición exacta al reiniciar o reparar el inicio de un corredor. Wild mantiene la pose detenida en el primer nudo de su propio perfil temporal. [DetourPathCorridor v1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourCrowd/Source/DetourPathCorridor.cpp).
- Three actualiza los uniformes de un grupo de forma independiente de su reconstrucción. wgpu conserva las escrituras pendientes y las envía antes de los comandos que las consumen. Wild aplica la apertura adquirida sobre el uniforme preparado antes de enviar el dibujo, dentro de la cola existente. [Three r180 Bindings](https://github.com/mrdoob/three.js/blob/r180/src/renderers/common/Bindings.js), [wgpu 26.0.1 PendingWrites](https://github.com/gfx-rs/wgpu/blob/v26.0.1/wgpu-core/src/device/queue.rs).
