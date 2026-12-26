# Seguimiento de cierre de A6

> **Criterio operativo actualizado (15 de diciembre de 2026):** consultar
> [A6 · Alcance y cierre vigentes](A6-CIERRE-VIGENTE.md). Este documento prevalece sobre
> los requisitos arquitectónicos y de aceptación anteriores que entren en
> conflicto con él. Los registros históricos son evidencia, no una lista
> acumulativa de obligaciones ni una orden de reactivar el objetivo.

[Astra · entrega y siguientes pasos](A6-RELEVO-ASTRA.md) ·
[Registro de G1–G8](A6-ASTRA.md). Incursiones ordinarias de los seis biomas,
presión con defensas fijas, relevo de barreras, contacto y formato v12.
Hay comprobaciones en WebGPU físico de oleada, actores simultáneos,
recarga y sustitución del dispositivo. e-R3, e-R4 y f-R4 siguen abiertos.
Las entradas inferiores conservan la evidencia y los límites de su revisión.

En la segunda noche de Desierto, el grupo que conserva un derrumbe adquirido vuelve a identificar la ruta del civil como Home18 al recuperar Draw. El Host determinista verificó los tres casos que fallaban en la preimagen: pérdida antes del primer envío del derrumbe, recargas a ambos lados de la caída y recarga con otra pared intacta. El relevo conserva Home18 y Approach26 en el orden esperado. [Pruebas](../../tests/native-desert-second-night-gate-ruin.test.js).

En Gran Río 712, el primer golpe al portón cerrado de Empalizada a 40 HP inicia su derrumbe. Desde el punto de ataque certificado por WASM, Game elige la pieza fija 6 para el golpe restante. Las tres huellas del portón se retiran en el subpaso reservado y la aproximación conserva el mismo cuerpo. NVIDIA verificó el recorrido desde Continuar, la pérdida de Draw antes de READY y después de GO antes del primer envío. Los tres recorridos completaron ambos derrumbes y el drenaje. El Host determinista recargó desde la aproximación a ambos lados de la caída del portón. [Recibo y alcance](performance/native-great-river-palisade-20261212.json#firstHitGateRuin).

En Gran Río 712, el portón de Empalizada a 60 HP comienza a derrumbarse tras el segundo golpe. WASM conserva la retirada del facóquero y elimina las tres huellas del portón en el subpaso de Game. NVIDIA confirmó el primer dibujo de ruina y la sustitución de Draw antes de READY y después de GO antes del envío. En el corte anterior a READY, el sustituto dibujó primero la retirada en el mundo anterior y el reintento retiró el portón en el instante reservado. El Host determinista verificó recargas antes y después del derrumbe, sin repetir daño ni retirada. [Recibo](performance/native-great-river-palisade-20261212.json#terminalGateRuin).

En Gran Río 712, NVIDIA verificó desde Continuar que el facóquero puede atacar un portón de Empalizada ya dañado si sigue en pie tras ambos golpes. El portón quedó cerrado a 40 HP tras empezar a 80 HP. Los dos golpes y la retirada usaron el mismo cuerpo y el recorrido terminó con drenaje. [Recibo y casos de derrumbe pendientes](performance/native-great-river-palisade-20261212.json#damagedClosedGate).

En Gran Río 712, el facóquero puede atacar el centro aunque las piezas fijas de Empalizada ya estén dañadas. Si el primer punto de ataque a un portón cerrado falla la prueba de colisión, WASM comprueba los otros puntos del mismo portón. El Host determinista reproduce los blancos, HP y derrumbes de Game en los 15 rumbos del guardado. NVIDIA verificó dos golpes al centro a 185° y dos al portón cerrado a 85°, con retirada del cuerpo original y drenaje en ambos casos. [Recibo y límites](performance/native-great-river-palisade-20261212.json#damagedStandingEnclosure).

En Gran Río 712, el facóquero puede atacar una segunda pieza fija de Empalizada. WASM retira solo la huella de la primera pieza en el subpaso de Game, tanto durante la marcha a la segunda como durante el siguiente golpe. El Host determinista verificó ambos estados y las recargas a ambos lados del derrumbe con el segundo Strike27 en curso. NVIDIA recuperó la marcha y el golpe en partidas separadas al perder Draw después de GO y antes del primer envío. El reemplazo conservó el cuerpo, el ticket de la marcha o del golpe y el ticket de derrumbe. Las dos partidas terminaron con un golpe por pieza y drenaje. Quedan la medición de cadencia y los demás cortes físicos. [Recibo y alcance](performance/native-great-river-palisade-20261212.json#solidWallRuinNeighborWallReference).

En Gran Río, NVIDIA confirmó la pérdida de Draw antes de READY de la propia ruta al portón. El primer envío del sustituto conservó al facóquero detenido a 387,671816 s, con el golpe anterior confirmado y sin rutas activas. La nueva preparación conservó la solicitud 6, el cuerpo 1 y el instante de adquisición. El primer dibujo de la ruta tuvo edad cero. Hubo un solo golpe por blanco, un derrumbe y drenaje al volver al menú. El Host determinista también rechaza un recibo que cambia el cuerpo, el blanco o el ticket anterior. [Recibo y alcance](performance/native-great-river-palisade-20261212.json).

En Gran Río 712, si el primer golpe derriba la pieza fija de Empalizada, Game puede elegir el portón cerrado para el golpe restante. WASM certifica el corredor al portón y mantiene el mismo cuerpo al retirar la huella de la pieza. NVIDIA completó el recorrido ordinario y dos pérdidas de Draw durante la retirada de la huella, antes de READY y después de GO antes del primer envío. Al recuperar antes de READY, el sustituto dibujó la aproximación a edad cero y el reintento retiró la huella en el subpaso reservado. En los tres recorridos el portón quedó cerrado a 100 HP y la incursión terminó con drenaje. CPU verificó la recarga antes y después del derrumbe, con el ataque restante intacto, y el rechazo en Draw de un relevo atribuido a otra pieza. [Recibo y alcance](performance/native-great-river-palisade-20261212.json).

En Gran Río 712, el segundo golpe del facóquero puede derribar la pieza fija de Empalizada mientras el mismo cuerpo se retira. En la partida de prueba, preparada con la pieza a 80 HP, WASM retiró solo su huella al vencer el derrumbe. NVIDIA confirmó el primer dibujo y la recuperación en dos cortes: antes de READY y después de GO antes del primer envío. Los tres recorridos terminaron con drenaje. CPU también comprobó la recarga con la pieza en caída. [Recibo y alcance](performance/native-great-river-palisade-20261212.json).

Con la cámara inicial de Continuar en Gran Río 712, el facóquero elige la pieza fija de Empalizada. WASM comprueba su barrera y conserva el punto de ataque y el corredor que eligió Game. En NVIDIA los dos golpes bajaron la pieza de 200 a 160 HP y el animal se retiró con el mismo cuerpo. Se repitió desde un guardado en mitad de Strike27 y se confirmó el drenaje en ambos recorridos. CPU verificó la recarga en tres fases, la pérdida de Draw antes de READY y durante la marcha, y el rechazo de la barrera vecina. [Recibo y alcance](performance/native-great-river-palisade-20261212.json).

Con una plantación cerrada en Gran Río 712, cuando Game selecciona el portón de Empalizada la primera incursión conserva su punto de ataque y certifica un corredor con la geometría física de la hoja. En NVIDIA el facóquero asestó dos golpes, dejó el portón cerrado a 80 HP y se retiró con el mismo cuerpo. Se verificó desde antes del nacimiento con la vista guardada y desde Continuar en plena marcha. CPU verificó la recarga en tres fases y la pérdida de Draw antes de READY y durante la marcha. [Recibo y alcance](performance/native-great-river-palisade-20261212.json).

La primera incursión de Gran Río 712 se recupera al perder Draw antes de READY y durante la aproximación, el golpe o la retirada. En el primer caso el sustituto dibuja la escena con el animal inmóvil antes de adquirir un ticket nuevo a edad cero. En los otros tres conserva la asignación y la edad alcanzada. Los cuatro recorridos NVIDIA desde Continuar terminan con el mismo cuerpo, dos golpes al centro, la Empalizada cerrada y el drenaje confirmado. [Recibo y alcance de la recuperación](performance/native-great-river-palisade-20261212.json).

La primera incursión de Gran Río 712 ya nace con la cámara inicial de Continuar. La vista abarca 25 regiones y WASM conserva las nueve del guardado. Si falta un extremo de la cámara, la búsqueda comprueba un camino nativo completo hasta un punto transitable del límite residente que queda fuera del recinto. En NVIDIA el facóquero nació al tiempo programado, golpeó dos veces el centro y se retiró. La Empalizada siguió cerrada y Draw confirmó el drenaje. [Recibo y reproducción de la espera](performance/native-great-river-palisade-20261212.json).

Con el trabajador refugiado y la Empalizada cerrada en Gran Río 712, la primera incursión adquiere el corredor nativo al centro. La autoridad exige que el motor esté detenido. El control determinista recarga durante la aproximación y comprueba la separación de los corredores respecto al vano cerrado. En NVIDIA el facóquero mantuvo el cuerpo 1 durante dos aproximaciones, dos golpes y la retirada, con los cinco programas a edad cero. La vista inicial dejó pendiente el nacimiento. Se pudo completar el recorrido al restablecer la vista del guardado mediante el comando de navegación. [Recibo y negativo de la preimagen](performance/native-great-river-palisade-20261212.json).

En Gran Río 712, NVIDIA recargó el Farm23 de un trabajador con la Empalizada abierta al 27,11 %. Draw presentó el cuerpo 1 a edad cero. El mismo trabajador cruzó el vano con la hoja completamente abierta. Al destruir Draw después de GO del cierre, el sustituto presentó Idle21 y el portón con el ticket 7 a 53,10 s. Después cerró la hoja y confirmó el drenaje desde el menú. El control determinista también acredita la liberación de la reserva y un único reembolso al retirar la estructura. [Recibo](performance/native-great-river-palisade-20261212.json).

En Desierto, Continuar recupera el par pendiente cuando Draw se pierde antes de READY de Home18. En NVIDIA, a 21,06 y 21,36 s, el sustituto dibujó el reloj pausado con ambas rutas pendientes. Home18 conservó su solicitud y pasó del ticket descartado 1 al ticket 2. Home18 y Retreat26 se presentaron juntos a edad cero y la partida volvió a Idle21. El control determinista rechaza una salida del animal alterada. [Recibo y controles negativos](performance/native-desert-overlap-birth-20261207.json).

En Desierto, Continuar recupera también el corte tras el primer envío de Home18 y antes de Retreat26. NVIDIA lo verificó con los guardados a 21,06 y 21,36 s. El cuadro 1 del sustituto conserva Home y el ticket 2. Retreat se admite desde su petición original y el primer cuadro conjunto mantiene los dos cuerpos a edad cero, al reloj pausado del guardado. Si la última publicación aún muestra Home pendiente, Hosted incorpora el Home adquirido en ese mismo instante antes del relevo. Game cierra la incursión una vez y presenta Farm23 e Idle21. El control determinista también cancela la preparación anterior de Retreat. [Recibo y negativo de la preimagen](performance/native-desert-overlap-birth-20261207.json).

Con Home18 y Retreat26 ya en marcha en Desierto, NVIDIA perdió Draw tras el envío a 21,16 s. El cuadro 1 del sustituto presentó los mismos cuerpos, corredores y ticket 4 a 21,21 s. El tiempo de ejecución de ambos corredores avanzó de 0,10 a 0,15 s. La partida confirmó un solo `RaidEnded` a 22,01 s y presentó Farm23 e Idle21. [Recibo del corte en marcha](performance/native-desert-overlap-birth-20261207.json).

Continuar en Desierto recupera Home18 y Retreat26 juntos si Draw se pierde al enviar el primer cuadro de la recarga. En NVIDIA el sustituto presentó ambos cuerpos a edad cero, con el ticket 4 y el reloj pausado a 21,06 o 21,36 s. Game emitió un único `RaidEnded` y volvió a Farm23 e Idle21. El nuevo paquete de Farm conserva las escrituras pendientes del transporte y exige permiso de Home solo si el dibujo usa ese reloj. [Recibo](performance/native-desert-overlap-birth-20261207.json).

En Desierto, NVIDIA recuperó el nacimiento sobre Farm23 en tres cortes de Stop24. Con READY retenido, el sustituto presenta el corredor original y el reintento usa un ticket nuevo. Tras GO, antes del envío o con su acuse retenido, el sustituto presenta el Stop24 adquirido con el mismo ticket 4, cuerpo 1 y pose a 10,80 s. El contacto retira cualquier paquete pendiente de esa pose y Game aplica un único golpe a 10,82 s. Los tres recorridos llegan a los tres impactos al centro y a Idle21. [Recibo](performance/native-desert-overlap-birth-20261207.json).

Continuar ya publica el primer Farm23 civil pendiente antes de activar el reloj. El arranque espera el primer envío del mismo trabajador, huerto y pose a la hora del guardado. En NVIDIA, Desierto abrió con su cámara normal, trabajador en el cuerpo 1 y Farm23 a edad cero a 10,00 s. Con la cámara del caso de solapamiento, el mismo arranque de producto pasó por Stop24, los tres impactos y volvió a Idle21. [Recibo de Continuar](performance/native-desert-overlap-birth-20261207.json).

En Desierto, el avance ordinario selecciona el nacimiento superpuesto del facóquero mientras el trabajador está en Farm23. El reloj queda a 10,80 s hasta que Draw acusa el primer envío de Stop24. Game aplica un único contacto a 10,82 s. Entre ataques, Hosted publica la ruta recién adquirida al mismo reloj antes de pedir el siguiente Strike27. Con Draw determinista y en NVIDIA se observaron tres golpes al centro, una retirada y el regreso del mismo trabajador a Idle21. La primera pasada NVIDIA abrió un guardado de prueba por Continuar, fijó la cámara del caso y publicó el Farm inicial en pausa. [Recibo y límites de la prueba](performance/native-desert-overlap-birth-20261207.json).

El guardado v11 de Desierto readmite Home18 y Retreat26 desde Continuar. En NVIDIA se abrió a 21,06 s, antes del primer paso de retirada, y a 21,36 s, con el facóquero ya en marcha. El primer envío conjunto contiene ambos cuerpos a edad cero, con el reloj pausado. Solo el primer guardado emite `AnimalRetreating` al reanudar. Cada partida emite un único `RaidEnded` y conserva ese reloj hasta admitir Farm23 sobre el cuerpo del trabajador. Draw presenta después Idle21 sin los dos corredores anteriores. El control determinista cubre siete cortes y conserva 540 HP en el centro y un solo golpe al trabajador. [Recibo y límites de la prueba](performance/native-desert-overlap-birth-20261207.json).

El cierre remoto con acuse envía una sola solicitud a Draw. La prueba retiene el drenaje de la cola y comprueba su recibo. Un control de puerto independiente reproduce las dos solicitudes de la preimagen y verifica una sola con la corrección. La vía de cierre sin esperar y el rechazo si falla el drenaje conservan sus resultados.

En Desierto, el guardado nativo de Home18 durante el tercer Strike27 conserva el programa completo desde su origen a 17,56 s. La autoridad reconstruye el corredor, comprueba la pose guardada y prepara únicamente las filas restantes. En los cortes de 17,58 y 20,00 s, Draw determinista presenta los dos cuerpos al mismo reloj antes de permitir la reanudación. Los dos guardados se pueden repetir y ambos rechazan un punto de ruta alterado. La prueba continúa hasta Idle21. Quedan el guardado en Retreat, la selección ordinaria del nacimiento y NVIDIA. [Recibo del guardado y la presentación](performance/native-desert-overlap-birth-20261207.json).

En el primer envío conjunto de Home18 y Retreat26, a 21,06 s, Game aún tiene el último golpe aplicado y conserva su orientación. El facóquero empieza a retirarse y Game emite `AnimalRetreating` en el siguiente subpaso, a 21,08 s. El barrido nativo confirma que los corredores quedan libres en los siete cortes medidos, incluso con uno de los dos cuerpos inmóvil. Reconstruir Retreat desde su origen reproduce los 18 campos nativos de cada muestra. Recomenzar desde la pose guardada cambia muestras en seis cortes. El guardado aún se rechaza durante Retreat. [Recibo del programa y la presentación](performance/native-desert-overlap-birth-20261207.json).

El candidato privado de recarga en frío adquiere Home18 y luego Retreat26 en los siete cortes, con los cuerpos registrados de nuevo y el reloj detenido. Los dos programas reproducen la ejecución continua campo a campo antes y después del primer avance. Las filas preparadas y adquiridas coinciden, incluida la fase del facóquero en el corte. La autoridad nativa rechaza cinco alteraciones de los programas y un ticket de Home usado para adquirir Retreat. Faltan el guardado público, el primer envío conjunto de Draw después de recargar y el regreso civil hasta Idle21 en ese recorrido. [Prueba de adquisición de los dos corredores](performance/native-desert-overlap-birth-20261207.json).

La captura de guardado y su validación ya distinguen el primer cuadro de Retreat26 de la retirada en marcha. En siete cortes, el almacenamiento conserva el Home18 original, el tramo directo del animal y los tres impactos del centro. Guarda `AnimalRetreating` solo cuando Game ya lo ha emitido. El control de inicio exige los dos cuerpos en un mismo cuadro a edad cero, con el reloj pausado y la salida y el fin exactos. La captura sigue condicionada a la capacidad de recarga nativa, que el WASM publicado todavía no expone. [Pruebas de almacenamiento y arranque](performance/native-desert-overlap-birth-20261207.json).

Avance parcial de A6-04.f-R4. En Desierto 712, NVIDIA reprodujo la retirada de Escudo y el primer paso físico del facóquero en el mismo subpaso de 10 ms. Al perder Draw antes de READY, el reemplazo presentó el mundo anterior y el reintento adquirió la retirada al reloj reservado. Tras GO y tras el primer envío con el ACK retenido, el reemplazo presentó la caída activa con el ticket adquirido. Los tres recorridos llegaron a Route26 en el mismo cuerpo a edad cero, dos golpes y ausencia tras `RaidEnded`. La sonda de cierre distinguió dos acuses del mismo Draw de la limpieza de dos dispositivos. Acreditó la liberación del sustituto antes de READY y dejó abierta la observación del dispositivo perdido. [Recibo y límites del cierre](performance/native-desert-guardian-shield-contact-20261207.json).

En el nacimiento diurno del facóquero de Desierto, el control privado llegó a Home19 y a `RaidEnded`. El trabajador salió de GetUp a 17,56 s con el cuerpo original y Home18 se dibujó a edad cero. El primer dibujo de Home18 solo acredita al trabajador. El contraste desde el mismo Stop24 muestra que el desvío cambia la incursión: Game con la locomoción de referencia carga un solo golpe al trabajador y tres al centro, y termina a 22,02 s. El desvío carga dos a cada uno y termina a 51,44 s. La aceptación exige conservar la secuencia de golpes y acreditar la presentación conjunta, la restauración y la GPU. [Reproducción CPU, reloj y controles](performance/native-desert-overlap-birth-20261207.json).

La aproximación original de ese mismo nacimiento pasa en el control privado. El facóquero da su primer paso durante el golpe de 10,82 s. Draw determinista presenta Route26 y los dos primeros Strike27 a edad cero. Los impactos llegan al centro a 12,74 y 17,32 s, como en Game de referencia. El trabajador entra en GetUp con un solo golpe y conserva su cuerpo. El tercer ataque de referencia empieza a 17,34 s y continúa durante la salida de GetUp, cuyo desplazamiento reduce la separación entre ambos cuerpos de 1,064 a 0,769 m. El barrido de terreno pasa y el de cuerpos ordinario rechaza ese desplazamiento. Quedan ese relevo, la presentación conjunta, la restauración y la GPU. [Aproximación original, repetición y prueba del siguiente relevo](performance/native-desert-overlap-birth-20261207.json).

En un tercer control privado, Draw presenta el último Strike27 a edad cero a 17,34 s. El trabajador conserva su cuerpo al salir de GetUp a 17,56 s, con el ataque todavía activo y su mismo ticket. La autoridad declara Home18 con el primer golpe como origen y mantiene un golpe de cuota en el facóquero. La admisión de Home aún rechaza esa procedencia. El primer paso de huida de la referencia ocurre en el siguiente subpaso, a 17,58 s. [Recibo del cruce y del primer paso pendiente](performance/native-desert-overlap-birth-20261207.json).

El control siguiente admite Home18 por el corredor original. A 17,56 s el mismo envío de Draw determinista presenta al trabajador con el cuerpo 1 y Home18 a edad cero y al facóquero con el cuerpo 2 y su Strike27 ya en curso. El primer paso de huida reproduce la posición, orientación y fase de Game a 17,58 s. A 21,06 s el tercer impacto deja el centro a 540 de vida y la cuota del animal a cero. Hay un solo golpe al trabajador. La proyección ordinaria rechaza el subpaso de 21,08 s. Otra prueba privada acredita por separado el Home18 vigente y el recibo del último golpe. Con ambos, Game emite `AnimalRetreating` a los 21,08 s y WASM deja la ruta 26 a la espera de recursos. El facóquero sigue en la pose del impacto, mientras que en la referencia ya ha dado el primer paso. A 22,02 s termina la incursión de referencia con el trabajador todavía en el corredor. Quedan la admisión y el primer paso de retirada, la restauración y la GPU. [Recibo de la presentación conjunta, tercer impacto y solicitud de retirada](performance/native-desert-overlap-birth-20261207.json).

El barrido nativo permite la retirada con Home18 en curso. Draw rechaza el sucesor preparado a 21,08 s porque el recibo del ataque terminado carece de un Home asociado. Un control distinto prepara y cancela el tramo a 21,06 s. La cuadrícula desvía el primer paso hacia `(-17, 0)`. Un candidato privado valida el tramo directo hacia la salida con el mismo barrido y la misma reserva. La tabla preparada reproduce a 21,08 s la posición de referencia con menos de un micrómetro de diferencia. Aún hay que adquirir ese tramo y consumir el primer paso en el subpaso que emite `AnimalRetreating`, con ambas rutas acreditadas en Draw. [Comparación de preparación, reloj y trayectoria](performance/native-desert-overlap-birth-20261207.json).

La admisión privada del tramo directo ya presenta juntas la retirada Route26 y la huida Home18 en Draw determinista. Vincula el Home adquirido después del inicio del golpe con el GetUp que lo originó y conserva el recibo del golpe terminado. Un Home ajeno sigue rechazado. El primer envío a 21,08 s deja al facóquero a edad cero. Su primer paso efectivo a 21,10 s reproduce la posición que la referencia alcanza un subpaso antes. El trabajador conserva su propia cadencia. La corrida avanza hasta 22,02 s con un golpe al trabajador y 540 de vida en el centro. El intento siguiente rechaza Home porque entra en la restauración que exige un mundo físico vacío. [Recibo del envío con ambos cuerpos y del primer paso efectivo](performance/native-desert-overlap-birth-20261207.json).

El candidato privado que prepara el tramo directo a 21,06 s elimina el retraso. El primer paso y `AnimalRetreating` coinciden a 21,08 s y Draw determinista somete el cuadro con 0,02 s de edad de retirada. A 22,02 s Game emite `RaidEnded` y cambia el trabajador a `arriving`, mientras WASM aún ejecuta Home18. La fila del trabajador conserva x=−8,69224 m y el cuerpo de Home ya está 4,8 cm al este. La referencia da en ese subpaso un paso hacia el campo hasta x=−8,71384 m. El rechazo inicial es del delta vivo y dispara la restauración que acaba mostrando el error de Home. Queda el relevo de Home18 al retorno al campo antes de publicar ese subpaso. [Recibo del primer paso sincronizado y del cierre rechazado](performance/native-desert-overlap-birth-20261207.json).

El control de retorno retiene Home18 en la última pose confirmada mientras el facóquero termina su tramo. Al emitir `RaidEnded`, consume una vez el primer paso de regreso calculado con la ruta ordinaria de Game. A 22,02 s ya se publica el cierre con el trabajador `arriving`, x=−8,71384 m y el cuerpo 1 intacto. Las pruebas rechazan otro ticket de Home, un destino desplazado un milímetro y el doble consumo. La variante que declara Farm23 en ese mismo subpaso prepara la solicitud 25 con el cuerpo 1. Draw todavía exige una ausencia acreditada por Home19. Queda el relevo gráfico de este retorno con cuerpo retenido. [Recibo del retorno en el subpaso terminal](performance/native-desert-overlap-birth-20261207.json).

La admisión privada siguiente verifica en Draw las revocaciones consecutivas de Retreat26 y Home18 antes de conceder Farm23. El primer envío a 22,02 s contiene el cuerpo 1 con edad cero y excluye ambas rutas retiradas. Alterar la asignación del facóquero invalida el relevo. La marcha posterior todavía difiere de Game. A 22,04 s Farm23 gira hacia el este, mientras Game continúa hacia el oeste. La ruta nativa alcanza su entrada a 24,38 s y conserva `arriving`; la referencia termina el retorno a 25,82 s en `idle`. Falta conservar el corredor y el criterio de llegada originales, además de la restauración y la GPU física. [Recibo del primer dibujo de Farm23 y contraste de marcha](performance/native-desert-overlap-birth-20261207.json).

El candidato privado conserva el corredor de cinco puntos y el término de Game. Farm23 marcha hacia el oeste en el primer paso a 22,04 s y acaba a 25,82 s con una diferencia de posición inferior a un micrómetro. A ese mismo tiempo, Idle21 recibe el cuerpo 1 y Draw determinista lo somete a edad cero sin Farm23. El checkpoint en reposo recarga pose, fases y estado de reposo en una autoridad nueva, que vuelve a someter Idle a edad cero. La prueba de guardado durante Farm23 sigue dando `saveAvailable=false`. Quedan la restauración durante el encuentro y el retorno, la integración del candidato y la GPU física. [Recibo del corredor, Idle y la recarga desde reposo](performance/native-desert-overlap-birth-20261207.json).

Los dos módulos WASM incorporan la comprobación y el consumo del primer contacto sobre Stop24. El control de ABI conserva el cuerpo y el reloj previo hasta el commit del subpaso. Rechaza una solicitud ajena, un empuje distinto, un consumo anticipado o repetido y elimina el recibo al reiniciar la sesión. El recorrido privado con esta implementación vuelve a llegar a Idle21 a 25,82 s. Falta conectar la admisión en Game y Draw en el arranque ordinario. [Recibo del primer contacto y del recorrido privado](performance/native-desert-overlap-birth-20261207.json).

Game ya prepara ese contacto antes de avanzar WASM y lo consume antes de emitir `WorkerHit`. El productor verifica la misma ruta suspendida de Stop24 y su Home pendiente. El observador síncrono vio el empuje aplicado al cuerpo original con el reloj de confirmación aún en el subpaso anterior. El arnés sigue seleccionando el nacimiento superpuesto y conserva privados los sucesores y el control de Draw. [Recibo del productor y del puerto Stop24](performance/native-desert-overlap-birth-20261207.json).

La primera aproximación de Route26 ya está en los dos módulos WASM. El primer paso se coteja con el tramo original y se comprueba por barrido antes de mover el cuerpo. La reserva solo admite el cruce con el trabajador caído para la solicitud exacta y antes de que venza su caída. El control de Desierto, todavía con selección y sucesores privados, confirma el primer paso a 10,82 s, el cruce a 10,96 s y la llegada al ataque a 11,18 s. [Recibo de la aproximación y los binarios](performance/native-desert-overlap-birth-20261207.json).

Game ya elige el acceso original después de `WorkerHit` y solicita Route26 desde el primer paso. La autoridad publica el recibo del golpe y el de la aproximación en secuencia. Draw los vincula al Home pendiente de Stop24 y somete el cuerpo 2 a edad cero a 10,82 s tras adquirir los recursos. Alterar la secuencia del golpe o la fase del paso impide preparar el cuadro. La selección del nacimiento y los sucesores desde Strike27 siguen en el arnés privado. [Controles positivos y negativos de Game y Draw](performance/native-desert-overlap-birth-20261207.json).

El primer Strike27 del nacimiento solapado ya usa el Route26 adquirido en los dos módulos WASM. En el recorrido con Game y los puertos de producto, Draw determinista somete el cuerpo 2 a edad cero a 11,18 s. El golpe original `attack-29210` llega a `structure-2` a 12,74 s, deja 580 HP y conserva el único golpe al trabajador. WASM rechaza un ataque que rebase la caída y Draw veta la preparación si el recibo de la aproximación acorta ese margen. Siguen en el arnés la selección del nacimiento y los sucesores desde el segundo ataque. [Recibo del primer Strike27 y límites](performance/native-desert-overlap-birth-20261207.json).

La retirada del primer Strike27 ya puede ceder el cuerpo 2 al Route26 estacionario del segundo ataque. Game usa el impacto confirmado y WASM exige ese recibo, el siguiente subpaso y el mismo trabajador caído. Draw determinista somete el paquete adquirido a 12,76 s con la pose y fase del golpe anterior. Alterar el ticket del golpe impide que Draw admita el sucesor. El segundo Strike27, que sigue activo al empezar GetUp, y sus sucesores aún se ejecutan con la extensión privada. [Recibo del relevo a Route26](performance/native-desert-overlap-birth-20261207.json).

El segundo Strike27 ya se adquiere en el Route26 estacionario antes de finalizar Fall. El WASM conserva la misma reserva durante GetUp y exige que el ataque termine antes de que el trabajador desplace su cuerpo. Draw determinista lo somete a edad cero a 12,76 s. GetUp empieza a 14,36 s en el cuerpo 1 y `attack-29213` deja el centro a 560 HP a 17,32 s, con el facóquero aún en el cuerpo 2. El control de Draw rechaza el segundo ataque si el recibo reduce el plazo de GetUp. El relevo al tercer ataque y el desplazamiento del trabajador durante ese ataque siguen usando el arnés privado. [Recibo del segundo Strike27](performance/native-desert-overlap-birth-20261207.json).

Game y WASM ya encadenan el tercer ataque durante GetUp y aplican el desplazamiento del trabajador en su subpaso original. Draw determinista somete `attack-29216` a edad cero a 17,34 s. A 17,56 s el trabajador cambia su posición con el mismo cuerpo y el Strike27 conserva el ticket 16. El reloj confirmado sigue a 17,54 s durante el consumo. WASM rechaza un ticket ajeno, otra pose y un consumo anticipado o repetido. La declaración y admisión de Home18 y el resto de la salida se ejercitan todavía con el arnés privado. [Recibo del tercer ataque y salida de GetUp](performance/native-desert-overlap-birth-20261207.json).

Home18 ya se declara y adquiere desde la salida de GetUp. Draw determinista presenta al trabajador a edad cero a 17,56 s junto al mismo Strike27 a edad 0,22 s. El primer paso de huida reproduce la posición y fase originales a 17,58 s. La reserva admite el solapamiento inicial solo con el animal del ataque confirmado y exige que el corredor esté libre al terminar ese ataque y durante el tramo restante. El tercer golpe llega a 21,06 s y deja el centro a 540 HP. Draw rechaza el Home si el recibo identifica un Strike27 ajeno. El relevo a Retreat y el retorno civil siguen en el arnés privado. [Recibo de Home18 y del último golpe](performance/native-desert-overlap-birth-20261207.json).

Game y WASM ya enlazan el último golpe con el Retreat directo mientras Home18 sigue ejecutándose. Draw determinista presenta los dos cuerpos en el ticket 20 a 21,06 s. Game emite una sola vez `AnimalRetreating` al ejecutar el primer paso a 21,08 s. El arnés conserva `RaidEnded` a 22,02 s cuando aporta el retorno civil. Al retirar ese apoyo, la reconciliación de Home falla al cerrar la incursión. Draw también rechaza un ticket adulterado del golpe que precede a Retreat. [Recibo de Retreat y límite del retorno](performance/native-desert-overlap-birth-20261207.json).

Game, WASM y Draw ya completan el retorno civil tras seleccionar el nacimiento superpuesto en el arnés. A 22,02 s, el único `RaidEnded` consume el primer paso hacia la finca y revoca Retreat26 y Home18. Farm23 se dibuja a edad cero sobre el cuerpo 1. Conserva el corredor original y el trabajador llega a los 25,82 s, cuando el primer envío de Idle21 ya excluye Farm23. El guardado en reposo recarga pose, fases y estado de reposo en una autoridad nueva. Alterar la asignación de Retreat impide la adquisición de Farm. Quedan la selección ordinaria, los checkpoints durante el encuentro y la marcha, y la validación en GPU física. [Recibo del retorno integrado](performance/native-desert-overlap-birth-20261207.json).

El regreso civil adquirido ya se guarda y recarga tanto al primer dibujo de Farm23 como durante la marcha. WASM reconstruye el programa de cinco puntos y comprueba su pose, su instante final y su paso sobre el terreno antes de admitirlo en la nueva época. Con READY retenido, la autoridad no da pasos. Tras GO, Draw determinista presenta el nuevo Farm a edad cero y todas las poses hasta Idle21 son idénticas a las del recorrido continuo. El guardado de las primeras fases del encuentro todavía recarga en la ruta antigua, y durante Home18 y Retreat se rechaza. Siguen pendientes esos checkpoints, la selección ordinaria y la GPU física. [Recibo de la recarga en marcha](performance/native-desert-overlap-birth-20261207.json).

La primera aproximación del facóquero admite guardado en marcha y en el extremo de Route26. Una autoridad nueva reconstruye los dos cuerpos y conserva los plazos de Fall y GetUp. Draw determinista readmite la aproximación a edad cero. Desde ambos guardados se reproducen los tres impactos, Home18, Retreat, Farm23 e Idle21 con los mismos eventos y subpasos. [Recibo de la recarga de la primera aproximación](performance/native-desert-overlap-birth-20261207.json).

El primer Strike27 de ese encuentro también admite guardado en marcha. A 11,38 s quedan 1,342 s del ataque original. La autoridad mantiene fijo el reloj hasta adquirir el golpe en la nueva época. El primer envío de Draw determinista conserva la fase de 0,20 s y el identificador de ataque. El guardado inmediato vuelve a registrar el mismo corte. Se conservan los tres impactos a 12,74, 17,32 y 21,06 s, con un solo golpe al trabajador y el centro a 540 HP. [Recibo del primer Strike27](performance/native-desert-overlap-birth-20261207.json).

El segundo Strike27 se puede guardar tanto con el trabajador caído, a 13,02 s, como durante GetUp, a 16,20 s. Ambos guardados conservan el primer impacto confirmado y los 580 HP del centro. Draw determinista reanuda el mismo ataque a su edad guardada y la autoridad aplica los dos impactos restantes en los subpasos originales. Alterar el recibo del primer impacto impide cargar el guardado. [Recibo del segundo Strike27](performance/native-desert-overlap-birth-20261207.json).

El tercer Strike27 se puede recargar desde GetUp antes de adquirir Home18. A 17,44 s el centro conserva 560 HP y el golpe recargado sigue en curso. A 17,56 s Draw determinista presenta Home18 a edad cero sobre el cuerpo del trabajador y el mismo golpe del facóquero a una edad total de 0,22 s. El último impacto llega a 21,06 s, la incursión termina a 22,02 s y el trabajador regresa a Idle21. Quedan los guardados con Home18 o Retreat ya adquiridos, la selección ordinaria y la validación física. [Recibo del tercer Strike27](performance/native-desert-overlap-birth-20261207.json).

Avance parcial de A6-04.f-R4. Escudo ya reserva su retirada cuando vence entre el lanzamiento del proyectil del Guardián y el contacto. En Desierto 712, NVIDIA recuperó la pose sin activar la caída al perder Draw antes de READY y después de GO. Antes de READY, el reemplazo presentó el mundo anterior y el reintento usó un ticket nuevo al tiempo reservado. En CPU también se comprobó la caducidad en el mismo subpaso del contacto, con la primera pose de caída y el mismo cuerpo. [Control del tiempo de contacto](performance/native-desert-guardian-shield-pre-impact-20261207.json).

Avance parcial de A6-04.f-R4. Si Escudo vence al salir de Rapier y el planificador todavía no puede dar una ruta, el relevo conserva la pose de salida con la revocación del cuerpo y sin una solicitud anticipada. En Desierto 712, NVIDIA presentó ese estado después de perder Draw tras GO. Route26 se solicitó al quedar disponible la trayectoria, con la misma cuota y el mismo cuerpo. [Control de espera y relevo](performance/native-desert-guardian-shield-exit-wait-20261207.json).

Avance parcial de A6-04.f-R4. En Desierto 712, Escudo puede vencer en el mismo subpaso en que Rapier entrega el facóquero a Route26. La autoridad reserva la retirada, libera GO con la revocación del Guardián y declara la ruta contra el mundo adquirido al mismo reloj. Con Escudo vigente el facóquero elige el centro, y con la retirada confirmada elige el cultivo liberado. El relevo conserva pose, cuota y solicitud. [Corte exacto y recibos](performance/native-desert-guardian-shield-exit-20261207.json).

En Desierto 712 la caducidad de Escudo conserva la pose del facóquero durante el rodamiento y la recuperación tras el golpe del Guardián. Hosted puede publicar el corte mediante un avance, una captura con el ID del relevo o una orden que ya esté en vuelo. En el último caso retiene la orden para reintentarla después del primer dibujo de reemplazo y omite la captura duplicada. La prueba cubre las tres fronteras de pérdida en CPU y los cortes tras GO en NVIDIA. [Fronteras y evidencias](performance/native-desert-guardian-shield-active-phases-20261207.json).

Avance parcial de A6-04.f-R4. En Desierto 712, el Guardián interrumpe el golpe del facóquero con Escudo vigente. NVIDIA pierde Draw en dos puntos después de GO de la retirada de Escudo y el sustituto dibuja la caída en el tiempo reservado, con el nuevo ticket y el cuerpo original. Con el ACK del primer envío retenido, el recorrido pasa hasta RaidEnded, ausencia y ambos drenajes. Antes de READY, el sustituto presenta primero el mundo con Escudo a 426,09 s. El reintento cambia el ticket 3 por el 4 y retira el Escudo a 426,10 s. Este corte también llega al final de la incursión, sin cambio en el portón. [Recibo y alcance](performance/native-desert-guardian-shield-fall-20261207.json).

Avance parcial de A6-04.f-R4. La retirada de Escudo que termina un golpe de cultivo conserva la producción suspendida hasta el primer envío o el relevo de Draw. En Desierto 712, NVIDIA repitió los cortes tras GO antes y después del primer envío. El sustituto certificó el mismo mundo ya retirado, la misma pose en reposo y ningún binding de Strike27. Game confirmó un único fallo y Route26 retomó el cuerpo 1. Los dos cortes deterministas de Sabana también conservaron el sucesor con cuota restante. [Recibo](performance/native-shield-terminal-after-go-20261207.json).

Avance parcial de A6-04.f-R4. En Sabana 712, la caducidad y el fin del Strike27 protegido compartieron un subpaso al reservar la retirada antes de READY. El CPU acreditó cancelación, reintento, un avance del reloj, una revocación y el mismo cuerpo sin cambio de pose. En NVIDIA, Desierto 712 recuperó el Strike27 tras destruir Draw antes de READY, retiró Escudo con un ticket nuevo y presentó el primer cuadro sin el Strike27. El ataque registró un único fallo y Route26 conservó el cuerpo. El guardado del arnés alarga el Escudo 2 ms más allá del golpe para reproducir el corte. [Recibo y alcance](performance/native-shield-terminal-before-ready-20261207.json).

Sabana 712, noche 38. Tras caer el único centro y agotarse los cultivos, la segunda oleada adquiere su cuerpo primero en reposo y luego en Retreat26. NVIDIA confirma tanto la recarga entre oleadas como una partida continua desde antes del primer nacimiento. Draw presentó la ruina, las 17 salidas y la ausencia final. El facóquero empezó Retreat a edad cero y conservó los cuatro golpes. Draw drenó sin errores. [Control del relevo tras la ruina](performance/native-mixed-crop-wave-terrain-20261130.json).

Sabana 714 completó cinco noches desde el menú en NVIDIA Turing con el perfil de autoridad elegido por la aplicación al compilar. Hubo cinco contrataciones de 40 monedas, una entrega, 14 golpes con IDs distintos y una única derrota a 2791,72 s. Los 33 programas de las bestias empezaron a edad cero y cada una conservó su cuerpo hasta Retreat. Draw presentó la ruina con Retreat aún visible, después presentó la ausencia del rinoceronte y drenó. Queda la calificación de cadencia y de las demás partidas. [Recibo auditado](performance/native-savanna-five-nights-product-nvidia-20261129.json).

En Sabana 714, una segunda plantación pagada cambia el blanco de la hiena a `plant-14`. Con el trabajador en casa, NVIDIA presentó los siete programas del mismo cuerpo: cultivo, dos ataques al centro y Retreat. Verificó el inicio a edad cero, la ausencia final y el drenaje. También recargó desde el primer golpe en curso. El rig instaló Running antes del READY y lo seleccionó en la primera publicación de Retreat. La campaña continua con el perfil elegido en compilación superó la segunda noche y se detuvo durante un relevo del león en la cuarta. [Caso del cultivo y corte de campaña](native-cold-worker-admission-20261126.md#selección-de-un-cultivo-tras-pagar-una-segunda-plantación).

El Ataque del guardián sobre esa hiena confirmó `GuardianMagicHit` y revocó su Route26 a 954,10 s. Draw rechazó el binding revocado. El primer avance posterior falló en la guarda de cohorte, antes del impacto programado a 954,34 s. Desde la misma pose, el camino anterior entró en Rapier a 954,35 s y volvió a elegir el cultivo a 963,05 s, mientras aún presentaba la salida del ragdoll. Queda abierto el relevo causal a física y la readmisión desde la pose resultante. [Contraste CPU de ambos caminos](performance/native-guardian-hyena-impact-cut-20261129.json).

El relevo ya pasa para un impacto sobrevivido durante la entrada de la hiena, con el trabajador en casa. La autoridad conserva el cuerpo al revocar Route26 y deja que Rapier resuelva el impacto. Surface descarta el binding anterior y espera la publicación que termina `recovery-exit` antes de tomar el rig para preparar el sucesor. En NVIDIA, Hosted confirmó el ataque a 957,67 s. Draw presentó el paquete 44 sin la ruta anterior y el 98 con la nueva a edad cero, desde la pose de salida de Rapier. Se conservó el cuerpo 1 en los ocho programas, hubo tres golpes distintos y Draw drenó tras la ausencia. Quedan la interacción de puntero, los ataques durante Walking o Strike, los impactos que agotan la resistencia y la recuperación de Draw durante este relevo. [Recibo de NVIDIA](performance/native-guardian-hyena-handoff-nvidia-20261129.json).

El relevo durante Walking también pasa con el trabajador refugiado. El motor nativo comprueba sesión, slot, generación, asignación y cuerpo al revocar la ruta. Conserva la fase y el ritmo ejecutados hasta admitir el corredor siguiente desde la pose de salida de Rapier. NVIDIA registró el impacto a 960,29 s y presentó el paquete 60 sin el binding revocado. La ruta siguiente tiene 67 muestras, comienza a 1,5 m/s y conserva Walking en todas ellas. El envío 119 usó el cuerpo 1 y empezó a edad cero. El envío 614 acreditó la ausencia tras tres golpes de la hiena y Draw drenó después. El arnés emitió el Ataque mediante Hosted desde el guardado auténtico. Siguen abiertos el puntero, la interrupción de Strike, el agotamiento de resistencia y la pérdida de Draw durante el relevo. [Recibo de NVIDIA](performance/native-guardian-hyena-walking-nvidia-20261129.json).

El Guardián también puede interrumpir un Strike27 adquirido antes del daño. El motor comprueba el ticket, el ID de ataque, el cuerpo y el intervalo del golpe antes de revocarlo. NVIDIA confirmó que `attack-43` de la hiena quedó sin resultado y que los tres golpes posteriores conservaron su cuota. La hiena retomó Walking sobre el cuerpo 1 y la incursión drenó tras el envío 627. En el rinoceronte recargado, el Guardián interrumpió `attack-101` entre el primer dibujo y la adopción en Surface. La publicación del impacto confirmó la retirada del programa exacto, el envío 56 salió sin su binding y el 130 presentó la nueva ruta a edad cero en el mismo cuerpo. El centro conservó sus puntos de vida y el arnés drenó tras comprobar el corredor. Siguen abiertos el puntero, el agotamiento de resistencia y la pérdida de Draw durante el relevo. [Recibos y corte de adopción](performance/native-guardian-strike-interruptions-nvidia-20261129.json).

Dos Ataques del Guardián agotan la resistencia de la hiena en Sabana 714 con el trabajador refugiado. En NVIDIA, Game confirmó la retirada a 970,77 s y Draw presentó el envío 127 sin la ruta revocada. Rapier conservó el rig hasta terminar la salida. El envío 182 presentó Retreat sobre el cuerpo 1 a edad cero. El envío 225 acreditó la ausencia y Draw drenó tras el único `RaidEnded`. Se conservaron los tres golpes sin gastar. El arnés envió los comandos mediante Hosted durante Walking. Quedan la selección por puntero, el agotamiento durante Strike y la recuperación de Draw durante el relevo. [Recibo de agotamiento](performance/native-guardian-hyena-exhaustion-nvidia-20261129.json).

El Ataque del Guardián por puntero sigue abierto. En Continuar, el lienzo recibió la pulsación y la suelta con Ataque armado y `animal-21` presentado sobre el cuerpo 1. El selector rechazó `Stale WebGPU pick` a los 98,33 ms. El gesto citaba la publicación 64 y Surface ya tenía la 66, con las mismas versiones de cámara, ventana y terreno. Otra captura encontró la publicación 60 aún vigente al entrar al Worker, pero su generación seleccionable ya había cambiado de 229 a 230. Al validar, Surface estaba en la publicación 66 y la generación 237. La autoridad recibió cero órdenes en ambos casos. El fixture necesitó el marcador de versión del mundo al instalarlo en el repositorio del navegador. [Recibo del rechazo](performance/native-guardian-pointer-stale-frame-20261129.json).

El clic del Guardián ya se confirma desde Continuar en NVIDIA Turing. La publicación 90 citó el paquete 45 con la hiena sobre el cuerpo 1 a edad 5,10 s. El Worker conservó ese recibo mientras esperaba un dibujo compatible con la misma cámara, terreno y adquisición. Al llegar el paquete 52, la edad de la hiena ya era 6,10 s. El rayo usó los relojes del paquete 45 y el contacto coincidió con el que consumió la autoridad. Hubo una sola orden y un `GuardianMagicHit`. El mismo cuerpo reapareció a edad cero en el paquete 102 y Draw drenó tras el fin de la incursión. El ensayo cubre una hiena en Route26 y un trabajador refugiado. Quedan la pérdida de Draw durante Rapier y la calificación de cadencia. [Recibo del clic y ambos paquetes](performance/native-guardian-pointer-submitted-nvidia-20261129.json).

Al perder Draw después del clic del Guardián en Edge, la hiena ya estaba en caída. La autoridad recibió la retirada terminal de los recursos y completó sus callbacks. El hold fijó el suelo 235 y devolvió `terminalRoute: null`, punto en que se detuvo el arnés. El control con Game, WASM y Rapier conserva bajo suspensión el cuerpo 1, 23 huesos y los tres golpes restantes, y reproduce la falta de una asignación para el sustituto. Queda acreditar esa pose en el primer envío del Draw nuevo y reanudar la caída una sola vez. [Recibos de pérdida terminal](performance/native-guardian-active-draw-loss-20261129.json).

El receptor de reemplazo reconstruye la caída al reproducir el diario confirmado. A 958 s, dos snapshots bajo el mismo hold conservan la pose y la cuota. El replay entrega una vez el impacto y el roster frío aplica la raíz, el modelo y los 21 huesos visuales a las cuatro mallas originales de la hiena. Este control verifica la reconstrucción del rig con admisión gráfica doble. [Control de replay](performance/native-guardian-active-draw-loss-20261129.json).

NVIDIA Turing completó la recuperación tras destruir Draw durante la caída de la hiena. El sustituto acreditó los cuatro buffers de piel en su envío 1 a 963,81 s, con el cuerpo 1 y la cuota intacta. El fence habilitó la reanudación. El roster reconstruido conservó la interrupción y esperó el fin de `recovery-exit` antes de admitir el corredor. El envío 70 presentó la marcha a edad cero sobre el cuerpo original. Se confirmaron los tres golpes restantes y un solo `RaidEnded`, con ausencia en el envío 433 y drenaje de ambos Draw. Este recorrido cubre una hiena caída tras un impacto sin agotar resistencia, con un trabajador refugiado. [Recibo físico y negativo del sucesor](performance/native-guardian-active-draw-loss-20261129.json).

El caso de agotamiento también pasó en NVIDIA Turing. Tras el segundo Ataque, el envío 1 del reemplazo presentó la caída de la hiena con el cuerpo 1 y los tres golpes disponibles. La salida adquirida apareció en el envío 74 a edad cero. Hubo un solo `RaidEnded`, ausencia en el envío 98 y drenaje de ambos Draw. La hiena salió sin atacar cultivos ni estructuras. [Recibo tras el agotamiento](performance/native-guardian-active-draw-loss-20261129.json).

La pérdida durante `recovering` se validó en NVIDIA Turing usando la fase informada por la autoridad. El reemplazo presentó los cuatro buffers de piel a 968,61 s y volvió a admitir Walking sobre el cuerpo 1 a edad cero en el envío 40. La hiena consumió los tres golpes, completó un solo `RaidEnded` y ambos Draw drenaron. [Recibo de recuperación cinemática](performance/native-guardian-active-draw-loss-20261129.json).

El control determinista comprueba recuperación en `falling`, `rolling` y `recovering`. En la revisión de base, el hold devolvía `terminalRoute: null` tanto antes de activar Rapier como en `recovery-exit` con Route26 en preparación. En los dos cortes se conservaban el cuerpo, la cuota y el reloj. [Controles de fase y cortes de base](performance/native-guardian-active-draw-loss-20261129.json).

La pérdida durante `recovery-exit` ya conserva la solicitud del corredor. NVIDIA acreditó el envío 1 del reemplazo con los cuatro buffers de piel y la solicitud 5 a 972,36 s. El envío 6 adquirió esa misma solicitud con un ticket nuevo sobre el cuerpo 1 y a edad cero. Los controles con preparación iniciada confirman su cancelación tanto si se retira primero Draw como si se solicita primero el hold. La incursión física consumió los tres golpes y terminó una sola vez. [Recibo de pose y solicitud pendientes](performance/native-guardian-active-draw-loss-20261129.json).

Con la resistencia agotada, NVIDIA también recuperó `recovery-exit` con Retreat pendiente. El envío 1 acreditó la solicitud 8 y el 7 la adquirió sobre el mismo cuerpo a edad cero. La hiena salió conservando los tres golpes. Los dos recorridos de `recovery-exit` acreditaron la ausencia y el drenaje de ambos Draw. [Recibo de Retreat pendiente](performance/native-guardian-active-draw-loss-20261129.json).

La pérdida anterior a Rapier también pasa en NVIDIA Turing. El arnés retuvo el despacho de avances tras el clic para situar el hold exactamente en la publicación del golpe. El envío 1 del reemplazo presentó los cuatro buffers de piel a 963,409429 s, con el cuerpo 1 y tres golpes disponibles. Rapier publicó la primera caída en el subpaso posterior a la marca de 963,649429 s. El envío 75 adquirió el siguiente corredor a edad cero sobre el mismo cuerpo. Hubo un solo impacto del Guardián, los tres golpes de la hiena, una sola salida de la incursión y drenaje de ambos Draw. [Recibo del corte y el intento que llegó a falling](performance/native-guardian-active-draw-loss-20261129.json).

La sustitución durante `rolling` también completó la incursión en NVIDIA Turing. Tras un Ataque vía Hosted, el replay confirmó el checkpoint 196 y las 117 publicaciones siguientes. El envío 1 del reemplazo presentó los cuatro buffers de piel a 964,61 s. La hiena retomó la marcha a edad cero con el cuerpo 1, consumió sus tres golpes y ambos Draw drenaron tras el único `RaidEnded`. En otro corte, `attachVisualRecovery` seguía pendiente al vencer los 55 s del arnés y se cerró la captura sin identificar el tramo de espera. [Recibos de rolling](performance/native-guardian-active-draw-loss-20261129.json).

Gran Cañón 712 completó las cinco noches desde el selector en NVIDIA. Hubo cinco contrataciones, una entrega y 14 golpes. Cada animal conservó su cuerpo y los 33 primeros envíos de sus programas empezaron con edad cero. El envío 16781 presentó el derrumbe en su instante exacto con el rinoceronte todavía en Retreat. Draw presentó su ausencia en el envío 16783 y drenó después de la única derrota, con el trabajador ya en casa. El arnés seleccionó `nativeWorkerLifecycle`. La activación ordinaria y C4 siguen pendientes. [Recibo de campaña](performance/native-canyon-five-nights-20261129.json).

En la apertura determinista de Gran Cañón 712, las cinco noches terminan con el centro aún en colapso a 125 HP y el trabajador moviéndose en Home18. El dibujo de ausencia del rinoceronte conserva el reloj de selección del civil. [Recibo determinista](performance/native-canyon-five-nights-20261129.json).

Desde el selector de Gran Cañón 712, NVIDIA presentó el centro pagado y el primer Task14, Action15 e Idle20 con el mismo Draw. El trabajador contratado conservó el cuerpo durante la marcha y la acción. Ambos primeros envíos empezaron con edad cero y el mijo se regó una vez, a los 100,40 s. El arnés activó `nativeWorkerLifecycle`. El recibo de apertura termina antes de la primera incursión. [Recibo físico](performance/native-canyon-five-nights-20261129.json).

La misma partida presentó Delivery17 a los 254 s. El READY del regreso llegó, pero confirmar Home18 falló porque Delivery17 había liberado la última reserva móvil. El control con WASM y el Host reprodujo el fallo y pasaron 68 pruebas dirigidas. La repetición en NVIDIA abonó una sola caja, presentó Home18 a edad cero y conservó el mismo cuerpo hasta Home19. El envío de llegada retiró su reloj del dibujo. La primera noche continuó en la misma época, con dos golpes del facóquero, el centro a 560 HP y un dibujo que acreditó la ausencia del animal. [Recibos y regresión](performance/native-canyon-five-nights-20261129.json).

El guardado durante Retreat del rinoceronte conserva también el Home18 del trabajador, los cuatro golpes sin gastar y el tiempo restante de derrumbe. En CPU y NVIDIA, la recarga adquiere ambos corredores con edad cero y alcanza la misma derrota sin repetir el golpe. En NVIDIA se pudieron seleccionar ambos cuerpos y Draw drenó. Desde antes de la incursión, NVIDIA confirmó el ticket nativo de ruina con ambos cuerpos en el mismo envío. Home19 retiró al trabajador, Draw presentó la ausencia del rinoceronte y drenó. [Recarga y corte físico](performance/native-canyon-five-nights-20261129.json).

Los controles deterministas y las dos pruebas de pérdida de Draw en NVIDIA con Home18 y Retreat26 pasan a ambos lados del GO de la ruina de Gran Cañón. Con READY retenido, el sustituto presentó el centro aún en colapso, conservó los dos cuerpos y consumió el subpaso interrumpido a la hora prevista con un ticket nuevo. Después del GO, el sustituto presentó el mundo ya adquirido con el mismo ticket. En ambos órdenes se pudieron seleccionar los dos cuerpos, se presentó Home19 y la ausencia del rinoceronte, y drenó el Draw sustituto. Una corrida anterior falló antes de READY con `Native center ruin source changed`. La causa de ese rechazo sigue abierta. [Controles de sustitución](performance/native-canyon-five-nights-20261129.json).

Con Game y WASM de producto, retener Home19 hasta que el derrumbe espera la quiescencia reproduce `Native center ruin source changed` al liberar ese READY. Otro orden rechaza `Invalid center removal Home owner` cuando el final del corredor cae dentro del subpaso del derrumbe. El contraste que adelanta el derrumbe 200 ms completa el kind4 mientras Home18 aún cubre todo el subpaso. El recibo físico del primer rechazo carece del ticket de Home19 necesario para atribuirlo al mismo orden. [Controles de llegada y derrumbe](performance/native-canyon-five-nights-20261129.json).

El derrumbe conserva la muestra final del Home18 sin portones hasta que Home19 retira el cuerpo. Si Home19 sigue en preparación, la autoridad cancela ese ticket y permite preparar otro después de publicar el derrumbe. Los controles con Game y WASM confirman un único derrumbe y una única retirada del mismo cuerpo. Al perder Draw antes o después del GO, el sustituto conserva la muestra de Home18 y el reloj de Retreat26. NVIDIA confirmó la pérdida antes del GO con Home19 retenido, selección de ambos cuerpos y drenaje del sustituto. [Controles de extremo y recuperación](performance/native-canyon-five-nights-20261129.json).

Cuando Home19 ya se adquirió, el derrumbe de Gran Cañón conserva el Retreat26 a través del ticket exacto de llegada. Draw comprueba que el trabajador siga ausente y que el rinoceronte mantenga el mismo corredor. En NVIDIA, las pérdidas antes y después del GO conservaron la edad del Retreat en el primer envío del sustituto, permitieron seleccionar al rinoceronte y terminaron con una sola ruina y el drenaje del sustituto. El control posterior al GO completó 105 selecciones sobre la posición del trabajador y ninguna devolvió su ID. [Recibo de Home19 adquirido](performance/native-canyon-five-nights-20261129.json).

El guardado público de Gran Cañón también admite el corte posterior a la ruina con Home18 y Retreat26 en marcha. El checkpoint excluye el polígono retirado. Al recargar en NVIDIA, ambos corredores arrancaron con edad cero desde las poses guardadas y permitieron seleccionar al trabajador y al rinoceronte. Draw presentó la ausencia del animal con el reloj de Home todavía activo y drenó. La derrota llegó en el mismo instante que en CPU, sin repetir el golpe ni el derrumbe. [Recibo de la recarga](performance/native-canyon-five-nights-20261129.json).

La campaña continua de Desierto 712 completó las cinco incursiones en NVIDIA desde el selector con `nativeWorkerLifecycle` activado por el arnés. Cuando llegó la demanda de (0, −2), la autoridad publicó primero el Route26 del rinoceronte y admitió la región en la secuencia siguiente. Draw conservó su cuerpo, presentó el derrumbe durante Retreat y confirmó la ausencia del animal. Hubo una sola derrota, los dos cultivos y las trece defensas quedaron intactos y el Draw original drenó. El recibo registra seis cancelaciones o reintentos de preparación recuperados. Quedan la activación ordinaria, la calificación de la campaña larga y la identificación de las respuestas de cierre del control dirigido inicial. [Recibos y límites](performance/native-desert-residency-checkpoint-20261128.json).

Con el perfil nativo elegido por la configuración de la aplicación y el HUD compacto, Desierto 712 también completó las cinco incursiones desde el selector en NVIDIA Turing. El portón pagado se presentó en el envío 68. Las bestias conservaron sus cuerpos y sus 33 programas empezaron a edad cero. El envío 12283 presentó la ruina con Retreat y el 12301 confirmó la ausencia del rinoceronte. Tras cinco contrataciones, dos entregas de cajas y un único `GameOver`, el Draw original drenó. El daño coincide con las dos repeticiones de reloj fijo. La economía siguió un recorrido distinto en el navegador. El perfil sigue explícito y quedan la partida integrada con huida y cambios de velocidad, la paridad visual y la campaña larga. [Recibo físico](performance/native-desert-enclosure-configured-nvidia-20261201.json).

El león y el rinoceronte completaron la cuarta y quinta noches de Desierto 712 desde guardados previos a cada incursión. NVIDIA conservó el cuerpo de Retreat durante el derrumbe, acreditó la ausencia y drenó después de la derrota. En CPU, el rig original comprueba que el primer dibujo de la retirada conserva el material preparado incluso con cuatro golpes restantes. [Recibo de las dos noches](performance/native-desert-fourth-and-fifth-nights-20261128.json).

El búfalo de la tercera noche de Desierto 712 conserva su cuerpo con el recinto pagado y el trabajador en casa. NVIDIA comprobó los nueve programas, los cuatro golpes, la retirada y el drenaje. El guardado acreditado en físico es el previo a la incursión. [Recibo de la tercera noche](performance/native-desert-third-night-buffalo-20261128.json).

La hiena de la segunda noche de Desierto 712 conserva el cuerpo en Route26, Strike27 y Retreat26 con el recinto pagado y el trabajador en casa. El control en NVIDIA retuvo los primeros READY, comprobó los tres impactos, acreditó la retirada y drenó. La recarga durante Strike27 mantuvo el identificador y la edad del golpe, y el consumidor nuevo completó los impactos y la retirada. [Recibo de admisión, recarga y retirada](performance/native-desert-second-night-hyena-20261128.json).

En otra recarga de esa hiena, el arnés pidió la región fría (−1, 1) con Strike27 adquirido y el reloj retenido. NVIDIA presentó la región con el mismo cuerpo y edad del golpe. La retirada del binding despertó una sola revisión de Surface y Draw presentó el paquete sin Strike27 antes de readmitir la marcha. La hiena completó tres impactos, dejó el centro en 485 HP y drenó. [Recibo de residencia y relevo](performance/native-strike-terrain-retirement-20261128.json).

En NVIDIA, una partida nueva de Desierto 712 desde el selector completó la primera noche y llegó a la contratación del segundo día con la autoridad nativa seleccionada por el arnés. El mismo Draw presentó la incursión hasta la retirada y drenó después del cierre. La autoridad recibió `NightStarted` y los 250 ms siguientes en publicaciones consecutivas. Los controles de CPU comprueban el certificado de pisadas con los tiempos exactos del fallo original y el riego cuyo resultado llega después del fin del turno. La activación automática sigue pendiente. [Prueba desde el selector y cortes exactos](native-desert-mixed-flight-center-20261125.md#primera-partida-de-desierto-desde-el-selector).

Desierto 712 ya cruza la primera noche y el riego del segundo turno en la misma autoridad y el mismo Draw. Stop12 admite el uniforme de la hoja junto con el cuerpo detenido y usa la apertura final que acredita WASM. Tras una pérdida real de dispositivo, NVIDIA confirmó el primer envío del sustituto con el portón detenido en cero, el picking y la readmisión del mismo cuerpo para regar una vez. [Recorrido](native-desert-mixed-flight-center-20261125.md#primera-noche-y-segundo-turno-en-la-misma-sesión) · [Recuperación](native-terminal-resource-recovery-20261120.md#stop12-con-el-portón-del-recinto-automático).

En Desierto 712, la primera incursión con un portón cerrado y cuatro muros sólidos pagados pasó en NVIDIA, incluida la recarga de Strike27. Se conservaron las cinco defensas, sus siete identificadores de colisión y ambos contratos. [Recibo de las defensas](performance/native-desert-paid-defenses-first-night-20261128.json).

La compra del recinto automático instala en una sola orden un portón y doce muros. NVIDIA confirmó las trece piezas, la recarga con los mismos quince identificadores de colisión y el cruce por `structure-7` con apertura de 89°. El trabajador regó `plant-3` después del cruce. El turno continuo de CPU llegó a seis riegos y al retiro Home19. Desde el guardado de las 249,8 s, NVIDIA presentó Home18, Home19, el cierre del portón y la primera incursión hasta la retirada del facóquero y el drenaje. El trabajador y los dos cultivos quedaron a salvo. CPU verificó la recarga durante el cierre. Una sesión nueva de NVIDIA cargó el guardado de contratación del día 2, presentó la reapertura, el riego de `worker-29` y el drenaje. [Recibo del recinto automático](performance/native-desert-automatic-enclosure-crossing-20261128.json).

En la primera noche de Desierto 712 con un portón cerrado comprado por el jugador, NVIDIA presentó la incursión completa y la recarga en frío de Strike27. El control conserva el portón, ambos contratos y los dos impactos de Game. Los cortes de pérdida de Draw del mismo guardado están verificados en CPU. [Recibo del portón en la primera noche](performance/native-desert-paid-gate-first-night-20261128.json).

Cuando `RaidSpawned` llega después de que termina la reserva de cruce, Desierto 712 puede readmitir Home18 en el mismo cuerpo y conservar abierta la hoja. NVIDIA presentó Home18, el portón y Route26 en un solo envío, con ×5 antes de la incursión, ×1 durante ella y ×5 tras la ausencia. CPU también verificó la recarga de las dos rutas adquiridas. [Recibo del relevo nocturno](performance/native-desert-gated-night-flight-20261201.json).

Con el trabajador todavía dentro del vano y la hoja abierta, el nuevo Home adquiere su propia reserva para el mismo portón. NVIDIA presentó el mismo cuerpo, la hoja y Route26 en el envío 44. El recorrido llegó a Home19, completó dos golpes y drenó. La recarga de las dos rutas con la reserva nueva pasó en CPU. [Recibo del vano ocupado](performance/native-desert-occupied-night-gate-20261201.json).

Si nace la incursión durante una apertura, WASM conserva el programa del motor tras demostrar que la hoja puede terminar su giro con el cuerpo detenido. Antes de adquirir el nuevo Home18, NVIDIA presentó dos muestras del giro restante en el mismo paquete y con la pose del trabajador fijada al corte. El recorrido llegó a Home19, dos golpes y drenaje. El guardado v4 añade la recarga desde esa espera con el mismo portón y el plazo del motor intacto. Esta evidencia cubre un portón y un cuerpo en Desierto 712. La aceptación general de A6-04.e-R4 y A6-04.f-R4 sigue abierta. [Recibo de la apertura](performance/native-desert-moving-gate-visible-replay-20261201.json) · [Guardado y recarga](native-desert-mixed-flight-center-20261125.md#guardado-nocturno-con-home18-pendiente-y-la-hoja-en-movimiento).

Desde ese guardado v4, NVIDIA también perdió Draw mientras el primer avance esperaba READY de Home18. El sustituto presentó la hoja al 33,19 % y a la hora del guardado. Hosted conservó el lote interrumpido, Home18 obtuvo un ticket nuevo a edad cero y el mismo motor terminó de abrir. El recorrido conservó los dos golpes, Home19 y el drenaje. [Recibo de recuperación](performance/native-desert-pending-night-opening-recovery-20261201.json).

En el corte en vivo anterior a READY, el sustituto también conservó el mundo ya comprometido por Home civil y la misma época. NVIDIA presentó la hoja al 97,19 %, Home18 readquirió el mismo cuerpo a edad cero y el recorrido llegó a Home19, dos golpes y drenaje. [Control con el mundo anterior adquirido](performance/native-desert-pending-night-opening-recovery-20261201.json).

Después de Home19, una incursión nocturna puede nacer durante el cierre. El guardado público conserva el programa del portón y su apertura. En NVIDIA, la recarga presentó Route26 y el motor juntos a la hora guardada. El portón terminó de cerrar y Draw drenó tras el segundo golpe y la ausencia del facóquero. Los dos tiempos de impacto coinciden con la partida continua en el control determinista. [Control de recarga durante el cierre](performance/native-desert-night-closing-reload-20261201.json).

Si Draw se pierde durante ese cierre, el control determinista cubre ambos órdenes de adquisición y exige ambos relojes en el mismo envío antes de continuar. En NVIDIA, tras adquirir el motor después de Route26, el sustituto presentó los dos programas a `275,350` s y Hosted activó la nueva superficie. El portón terminó de cerrar, los dos golpes dejaron el centro en 560 HP y el sustituto drenó tras acreditar la ausencia del facóquero. [Recibo de la pérdida durante el cierre](performance/native-desert-night-active-closing-loss-20261201.json).

Antes de Route26, la pérdida cancela el ticket gráfico pendiente y el sustituto conserva la solicitud WASM, el cuerpo estacionario y el motor. En NVIDIA la hoja terminó de cerrar antes de retener el reloj. El nuevo Draw presentó el mismo cuerpo, adquirió Route26 a edad cero y drenó tras dos golpes y la ausencia del facóquero. Esa prueba fijó el nacimiento después del envío real del motor. [Control de la preparación cancelada](performance/native-desert-night-active-closing-loss-20261201.json).

La llegada nocturna al refugio publica primero el extremo de Home18 y conserva el resto del paso mientras Home19 espera READY. En NVIDIA se retuvo esa respuesta 572 ms de pared desde «Continuar», con el trabajador ya más allá del portón. Home19 retiró el cuerpo a `274,770` s de juego, el portón inició el cierre en ese instante y hubo un único `RaidSpawned` a los `275,000` s previstos. El recorrido conservó los dos golpes y el saldo, confirmó la ausencia del facóquero y drenó. [Controles de la llegada nocturna](performance/native-desert-night-active-closing-loss-20261201.json).

Al perder Draw con READY de Home19 retenido, el sustituto presentó el extremo exacto de Home18 y seleccionó al mismo trabajador en NVIDIA. El ticket pendiente quedó cancelado, se readmitió la retirada y el cierre y la incursión conservaron su reloj. Ambos Draw drenaron y el centro terminó con 560 HP. [Recibos antes y después de Home19](performance/native-desert-night-active-closing-loss-20261201.json).

En NVIDIA, al perder Draw después del envío de Home19, el sustituto presentó el mismo ticket con la hoja al 100 % y el trabajador ausente a `274,770` s. El cierre se adquirió después al mismo reloj, la incursión nació una sola vez a `275,000` s y el recorrido terminó con dos golpes, 560 HP y ambos drenajes. En el corte posterior al primer envío del motor, el sustituto conservó el ticket 5, presentó la hoja al 95 % a `274,800` s y prosiguió la misma incursión hasta la ausencia del animal y el drenaje. La cola determinista cubre también la pérdida con la hoja ya cerrada y el nacimiento aún pendiente. [Recibos del refugio y del motor](performance/native-desert-night-active-closing-loss-20261201.json).

En Desierto, NVIDIA confirmó la cancelación de Strike27 antes de la ruina con el facóquero ya llegado al centro sucesor. Tras la pérdida de Draw, el primer envío conservó su cuerpo y pose terminal, acreditó el picking y la misma petición aplicó un solo golpe con un ticket nuevo. [Recibo del derrumbe y el relevo](performance/native-desert-center-ruin-earlier-arrival-20261128.json).

NVIDIA también confirmó la pérdida con el READY de kind4 retenido y con el fence solicitado pero su ACK retenido. El sustituto presentó el centro aún visible y la pose terminal del mismo cuerpo. Hosted ejecutó la retirada pendiente a la hora prevista, aplicó un solo golpe del sucesor y drenó. Queda el caso con motores en movimiento. [Antes del fence](performance/native-desert-pending-center-ruin-recovery-20261128.json) · [Con el fence pendiente](performance/native-desert-center-ruin-fence-loss-20261128.json).

Con el vano ocupado, NVIDIA presentó Home18, Route26 y el motor del portón en el primer envío del sustituto antes y después del GO de la ruina. El caso con READY retenido conservó el centro y sus partículas hasta retirar la huella a los 16,76 s. Ambos casos avanzaron hasta Home19 con el mismo facóquero. El perfil de calificación habilita el Strike27 temprano. [Recibo del cruce ocupado](performance/native-desert-occupied-crossing-ruin-recovery-20261128.json).

El recorrido en Edge desde el cuarto amanecer de Sabana 714 llegó al primer golpe del león y drenó. Durante la preparación de Strike27, Surface retomó la aplicación después del checkpoint 7216 y alcanzó la publicación 7228 antes del siguiente ACK de dibujo. El contraste aislado en NVIDIA conservó el token de picking y pasó de cinco esperas de dibujo a cuatro. Route26 llegó a READY en 9,43 s durante el recorrido de Edge. [Comparación y alcance](performance/native-sabana-source-checkpoint-20261127.json).

El rig de la llegada nocturna en Sabana admite Walking en su primer ticket si la variante ya está lista. En la recarga de la cuarta noche, NVIDIA confirmó Route26, Strike27, el primer golpe y el drenaje. Route26 llegó a READY en 6,01 s en esa pasada. El control tarda en entregar Walking y comprueba que el rig puede publicarse primero. [Recibo de admisión inicial](performance/native-sabana-lion-initial-walking-20261127.json).

La admisión conjunta también pasó en NVIDIA desde el cuarto amanecer, con contratación, Home19 y un único golpe del león. Route26 tuvo 677 ms de margen frente al plazo de 10 s. Durante la admisión de Strike27, Surface aplicó 7216, 7224 y 7230 antes del siguiente ACK de dibujo, correspondiente a 7230. El cuerpo se mantuvo, ambos primeros envíos empezaron con edad cero y Draw drenó. [Recibo del amanecer](performance/native-sabana-lion-initial-walking-20261127.json).

NVIDIA confirmó la recuperación de Home18 e Idle21 con dos portones. El primer envío conservó ambos cuerpos y ambos motores. Los dos trabajadores fueron seleccionables con la autoridad suspendida. Tras reanudar, el mismo cuerpo cruzó ambos portones y se retiró una sola vez en Home19. El segundo siguió con Idle21 y permaneció seleccionable hasta el drenaje. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#home18-con-dos-portones-e-idle21).

El guardado público de la misma pareja conservó las poses, las fases y la primera hoja al 25 %. La recarga en NVIDIA adquirió los dos civiles y ambos motores, permitió seleccionar a los dos trabajadores y presentó Home19 con Idle21 todavía activo. [Recibo de guardado y recarga](performance/native-civil-gated-pair-recovery-20261127.json).

NVIDIA confirmó la recuperación de Task25 con dos portones. En un corte la primera hoja estaba abriendo y en el otro ya estaba abierta. El segundo motor seguía cerrado en ambos. El sustituto acreditó el picking, Home19 y el drenaje. Los controles deterministas rechazan la omisión de cada motor detenido. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#task25-con-dos-portones).

Task25 conserva la apertura parcial de un portón y la pose del trabajador en el mismo corte. NVIDIA confirmó el primer envío del sustituto, el picking con la autoridad suspendida, el regreso por el mismo cuerpo y la presentación de su ausencia en Home19. El sustituto drenó. La cola determinista cubre además la hoja ya abierta. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#task25-con-un-portón).

El reemplazo terminal de Stop24 conserva el cuerpo y las hojas de uno o dos portones. NVIDIA confirmó ambos fences y el picking del sustituto. Task14 volvió a adquirir el mismo cuerpo en la partida de un portón. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#reemplazo-del-draw-con-los-motores-detenidos).

Stop12 conserva el cuerpo detenido de Idle22 cuando se pierde Draw con Task14 pendiente. NVIDIA confirmó el picking del sustituto y la readmisión de Task14 en el mismo cuerpo con un solo riego. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#pérdida-con-stop12-adquirido-y-task14-pendiente).

Task25 conserva el cuerpo detenido al perder Draw mientras espera Home18. NVIDIA confirmó el picking del sustituto, el regreso por el mismo cuerpo y su retirada en Home19 al final del turno. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#pérdida-con-task25-adquirido-y-home18-pendiente).

Una compra de muro o portón que cruza Task14 detiene la asignación con Stop25. El corredor nuevo vuelve a adquirir Task14 para el mismo trabajador, cuerpo y destino. WASM conserva la asignación si falta el corredor y reintenta cuando recibe un cambio de topología. NVIDIA confirmó el muro, el alta de portón y su retirada cuando la Task14 sucesora ya lo incluía en su corredor. Cada recorrido conservó una sola entrega y drenó el mismo Draw. CPU verificó cancelación y recargas a ambos lados de la compra. [Recibos de Build y límites](native-task-stop-admission-20261120.md#muro-durante-una-tarea-adquirida-30-de-noviembre).

La recarga de Task25 con el cultivo aún inaccesible conservó la pose, las fases y la asignación. Tras retirar un módulo, la nueva época adquirió una ruta y abonó una entrega. Con el paso aún bloqueado, NVIDIA confirmó el regreso a Home19 al vencer el turno tanto en la sesión original como después de recargar. El control determinista también canceló una Task14 preparada cuando el paso reabrió justo antes del vencimiento. [Controles y recibos](native-task-stop-admission-20261120.md#muro-durante-una-tarea-adquirida-30-de-noviembre).

Stop24 conserva el cuerpo detenido al perder Draw mientras espera Task14. NVIDIA confirmó el picking del sustituto, la adquisición posterior de Task14 en el mismo cuerpo y un solo abono de la cosecha. A6-07 sigue abierto. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#pérdida-con-stop24-adquirido-y-task14-pendiente).

Delivery17 conserva el cuerpo y el ingreso ya abonado al perder Draw. NVIDIA confirmó la cancelación del Idle22 pendiente, el picking del sustituto con el reloj retenido y la adquisición de un nuevo Idle22 en el mismo cuerpo. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#reemplazo-terminal-después-de-delivery17).

Carry16 conserva el corredor y la caja al perder Draw. El primer dibujo del sustituto en NVIDIA incluyó las nueve piezas de la caja. El trabajador siguió siendo seleccionable y Game liquidó una sola entrega. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#reemplazo-terminal-durante-carry16).

Action15 conserva el riego en marcha al perder Draw. NVIDIA confirmó la edad del clip, el picking antes de reanudar, un solo riego y el regreso a Idle con el mismo cuerpo. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#reemplazo-terminal-durante-action15).

La pérdida de Draw durante Task14 conserva el corredor de riego adquirido. NVIDIA confirmó el mismo cuerpo y reloj en el sustituto, el picking y un solo riego tras reanudar desde el menú de Sabana 714. [Recorrido y límites](native-terminal-resource-recovery-20261120.md#reemplazo-terminal-durante-task14).

Sabana 714 recuperó un Idle21 adquirido después de que Home19 retirara al otro trabajador. NVIDIA confirmó el picking del cuerpo activo y la ausencia del cuerpo retirado antes de reanudar. Los cortes con Idle22 y Home18 activos pasan en CPU. [Pruebas y alcance](native-terminal-resource-recovery-20261120.md#reemplazo-con-un-trabajador-refugiado-y-otro-activo).

Sabana 714 recuperó dos trabajadores con Idle21 adquirido en el mismo corte. NVIDIA confirmó ambos cuerpos y ambos picks antes de reanudar. El control CPU rechaza un primer envío parcial. [Pruebas y alcance](native-terminal-resource-recovery-20261120.md#reemplazo-con-dos-trabajadores-en-idle21).

En la recarga de dos trabajadores de Sabana 714, NVIDIA recuperó tanto dos Idle20 adquiridos como un Idle21 con un compañero en Idle20. Picking confirmó ambos cuerpos antes de reanudar y las dos pasadas drenaron con el mismo saldo. [Recibos y alcance](native-terminal-resource-recovery-20261120.md#pérdida-de-draw-con-dos-trabajadores-en-idle20-o-idle21).

Sabana 714 recuperó al único trabajador desde el primer Idle21 en NVIDIA. El sustituto presentó el mismo cuerpo y el picking lo seleccionó al reloj retenido antes de reanudar. Los casos con sucesor pendiente o adquirido pasan en CPU. [Recibo y alcance](native-terminal-resource-recovery-20261120.md#reemplazo-con-un-solo-trabajador-en-idle21).

Sabana 714 recuperó también al único trabajador desde Idle20 con el primer READY de Idle21 retenido. En NVIDIA el picking confirmó el cuerpo antes de reanudar. Idle21 adquirió con un ticket nuevo, Game volvió a avanzar y ambos Draw drenaron. [Recibo y alcance](native-terminal-resource-recovery-20261120.md#pérdida-de-draw-con-un-único-idle20-e-idle21-pendiente).

Sabana 714 recuperó Home18 e Idle21 tanto con el sucesor pendiente como después de adquirirlo. NVIDIA confirmó el relevo posterior en el primer caso y la continuidad de los dos relojes en el segundo. El desfase acumulado positivo se comprobó en CPU. Quedan el picking físico y una pérdida con ese desfase positivo. [Sucesor pendiente](native-terminal-resource-recovery-20261120.md#reemplazo-con-home18-y-el-primer-ciclo-idle21) · [Sucesor adquirido](native-terminal-resource-recovery-20261120.md#reemplazo-con-un-sucesor-idle21-adquirido).

El recorrido de Desierto desde una aproximación ya seleccionada conserva el impacto que inició el derrumbe y adquiere kind4 mientras el facóquero ejecuta Strike27 en el siguiente centro. Está acreditado el relevo de Draw con el mismo ataque y un solo golpe tras reanudar. [Pruebas y alcance](native-desert-mixed-flight-center-20261125.md#golpe-sucesor-al-vencer-el-derrumbe).

En Desierto 983, tras recargar el colapso por la vía pública, se destruyó el dispositivo Draw con la huella del centro ya retirada y el facóquero aún en marcha. NVIDIA confirmó el primer envío del sustituto con la misma ruta y frontera mundial, el golpe pendiente, el regreso a Idle y el drenaje. [Prueba del relevo](performance/native-desert-cold-approach-draw-loss-20261127.json).

El mismo relevo conservó las huellas de humo y escombros durante el replay desde antes de la ruina. El picker seleccionó al facóquero con la edad presentada por el sustituto. [Contraste en NVIDIA](performance/native-desert-cold-ruin-draw-fidelity-20261127.json).

El checkpoint renovado después de la ruina también conserva las partículas activas en el primer envío del sustituto. Guardar el origen del fundido de reflejos resolvió el cambio generalizado de color del terreno en ese recorrido. Quedan 13 píxeles distintos en la región del facóquero. [Contraste desde el checkpoint renovado](performance/native-desert-environment-draw-recovery-20261127.json). El diario de presentación conserva la primera activación del entorno aunque el checkpoint sea anterior a la subida de las texturas. En NVIDIA, el primer envío del sustituto presentó el mismo inicio y la misma mezcla del 97,2 % que el original a los 48,80 s. [Contraste en NVIDIA](performance/native-desert-environment-before-publication-recovery-20261127.json). Coincidieron los cinco puntos de terreno muestreados. En este corte parcial quedan 3.514 píxeles distintos alrededor del facóquero.

En Desierto 983 se recarga el colapso del centro antes de retirar su huella. NVIDIA confirmó la espera de READY, la primera ruina con humo y escombros y la marcha al siguiente centro con las dos hojas asentadas. [Prueba y alcance](native-desert-mixed-flight-center-20261125.md#recarga-durante-el-colapso-con-la-aproximación-adquirida).

Desierto 983 recarga dos centros y dos portones asentados durante la huida y tras Home19, durante aproximación, golpe y Retreat. NVIDIA confirmó las cuatro épocas, ambas hojas y la vuelta al centro civil. [Recorrido y evidencia](native-desert-mixed-flight-center-20261125.md#guardado-con-dos-centros-y-dos-portones).

NVIDIA presentó la ruina de Desierto 983 con la aproximación del facóquero activa tras Home19, en recorridos con uno y dos portones. WASM conserva las hojas asentadas y la asignación del animal. [Recorrido y evidencia](native-desert-mixed-flight-center-20261125.md#derrumbe-tras-cruzar-portones).

En Desierto 983 con dos centros alternativos, la admisión conserva la elección ordinaria del tercero mientras se retira la huella del centro derrumbado. NVIDIA confirmó que el centro civil conserva 600 HP y que el trabajador completa el mismo turno. [Recorrido y evidencia](native-desert-mixed-flight-center-20261125.md#elección-entre-dos-centros-alternativos).

En Desierto 983 sin portones, NVIDIA presentó el derrumbe del centro anterior con la aproximación al siguiente centro todavía adquirida. El mismo facóquero aplicó el cuarto golpe y el trabajador volvió a Idle tras la incursión. [Recorrido y evidencia](native-desert-mixed-flight-center-20261125.md#derrumbe-con-un-golpe-disponible).

En Desierto 983, el segundo centro puede derrumbarse durante Retreat tras el último golpe. NVIDIA presentó la ruina con el mismo cuerpo del facóquero y el trabajador recuperó su turno en el primer centro. [Recorrido y evidencia](native-desert-mixed-flight-center-20261125.md#derrumbe-del-segundo-centro-en-el-último-golpe).

En Desierto 983 con dos centros y sin portones, NVIDIA confirmó la recarga durante la huida y tras Home19, con readmisión en una época nueva y vuelta a Idle. Los cortes durante golpe y Retreat también se verificaron en NVIDIA. El golpe conservó su `attackId` y su tiempo restante. [Recorrido y evidencia](native-desert-mixed-flight-center-20261125.md#guardado-con-dos-centros).

La huida de un trabajador de Desierto 983 comparte dibujo con el facóquero que marcha al segundo centro. NVIDIA confirmó cuatro golpes al centro elegido y la readmisión civil en el primero después de Home19 y Retreat. [Recorrido y evidencia](native-desert-mixed-flight-center-20261125.md#huida-con-dos-centros).

En Desierto 712, el facóquero puede adquirir la marcha y los dos golpes contra el centro que elige Game entre dos candidatos. NVIDIA acreditó el mismo cuerpo hasta la retirada y el drenaje. La calificación cubre una incursión sin trabajadores ni cultivos vivos. [Recorrido y evidencia](native-desert-attack-center-20261125.md#selección-entre-dos-centros-en-desierto).

Desierto 983 recarga Farm23 antes de Stop24 durante la apertura de cualquiera de sus dos hojas. NVIDIA acreditó los dos relojes y la parada, hasta Home19, regreso civil y drenaje. [Recorrido y límites](desert-frozen-gate-checkpoint-20261127.md#recarga-de-farm23-con-dos-programas-de-motor).

Desierto 983 vuelve a admitir Home18 y el ataque al centro desde un checkpoint con dos hojas abiertas. NVIDIA presentó ambos cuerpos y los dos motores antes del regreso civil. También se comprobó en CPU la recarga entre ambos cruces y después de Home19. [Recorrido y límites](desert-frozen-gate-checkpoint-20261127.md#huida-y-refugio-con-dos-portones).

La recarga civil de Farm23 y Home18 conserva la pose y las aperturas de dos portones mientras espera READY. La sesión nueva vuelve a adquirir ambos motores y continúa hasta Idle o Home19. Los cuatro cortes de apertura parcial pasan con WASM y Host determinista. [Control y alcance](native-terminal-resource-recovery-20261120.md#recarga-de-disco-civil-con-dos-portones).

El control CPU de pérdida de Draw después del derrumbe conserva el Retreat del rinoceronte, su cuota y el mundo adquirido. La autoridad reanuda tras verificar el primer envío del sustituto. Queda el contraste físico. [Recorrido y límites](native-cold-worker-admission-20261126.md#recuperación-tras-perder-draw-durante-la-retirada-del-rinoceronte).

La quinta noche de Sabana conserva la cuota del rinoceronte al retirar el único centro. NVIDIA presentó Retreat y el derrumbe en la misma frontera kind4, después presentó la ausencia y drenó. Game confirmó la derrota ordinaria. [Recorrido y límites](native-cold-worker-admission-20261126.md#quinta-noche-de-sabana-y-derrota-tras-el-derrumbe).

La revalidación de un corredor de animal en Sabana reutiliza el barrido nativo de admisión sobre su tramo pendiente. El control conserva el vínculo tras un cambio detrás del cuerpo y lo revoca si el nuevo sólido corta el sufijo. [Pruebas y alcance](native-cold-worker-admission-20261126.md#revalidación-de-los-corredores-de-animales-de-sabana).

La cuarta noche de Sabana admite al león con el trabajador refugiado. NVIDIA confirmó el origen con READY retenido, los cuatro golpes y la ausencia posterior a Retreat. [Recorrido y límites](native-cold-worker-admission-20261126.md#cuarta-noche-con-un-león-y-el-trabajador-refugiado).

La tercera noche introductoria de Sabana admite un búfalo con el trabajador refugiado. NVIDIA confirmó las nueve adquisiciones sobre un solo cuerpo, los cuatro golpes al centro, la ausencia tras Retreat y el drenaje. [Recorrido y límites](native-cold-worker-admission-20261126.md#tercera-noche-con-un-búfalo-y-el-trabajador-refugiado).

Carry16 de Sabana conserva el cuerpo y la pose de Harvest15 durante READY. NVIDIA presentó la caja sobre ese cuerpo, la liquidación17 y el único abono del tercer turno. El control del rig verifica además la retirada diferida de los materiales del dueño histórico. [Recorrido y límites](native-cold-worker-admission-20261126.md#primera-cosecha-y-entrega-del-tercer-turno).

La hiena introductoria de la segunda noche usa el corredor al centro, los tres golpes y Retreat sobre un solo cuerpo. NVIDIA certificó sus siete adquisiciones, la ausencia final y el drenaje desde un checkpoint con el civil refugiado. [Recorrido y límites](native-cold-worker-admission-20261126.md#segunda-noche-con-una-hiena-y-el-trabajador-refugiado).

La propuesta de construcción kind 3 conserva el dueño de la huella del centro y los props del mismo ticket. NVIDIA confirmó el primer centro de Sabana con un cobro y un dibujo ligados al mismo polígono. WASM rechaza un corredor afectado. Quedan la activación ordinaria y la validación gráfica del caso que suprime props. [Control y límites](native-cold-worker-admission-20261126.md#colocación-de-centro-con-una-autoridad-civil-activa).

El checkpoint civil mantiene el perfil nativo cuando ya se retiró el último cuerpo. La recarga de amanecer en NVIDIA conserva el reloj pausado y presenta Farm23 y Task14 tras una contratación pagada. [Recorrido y límites](native-cold-worker-admission-20261126.md#recarga-después-de-home19-y-al-amanecer).

Tras Home19, el perfil explícito de Sabana admite el ataque introductorio al centro con los civiles refugiados. NVIDIA confirmó la retirada del animal, el amanecer y el mismo cuerpo nuevo en Farm23 y Task14 del segundo turno. [Recorrido y límites](native-cold-worker-admission-20261126.md#primera-noche-y-segunda-contratación-en-sabana).

La frontera de autoridad fecha la pose congelada de Stop24 tras comprobar el cuerpo. NVIDIA confirmó Farm23 adquirido, READY retenido, parada y Task14 con el mismo cuerpo en Sabana. [Pruebas y recibo](native-cold-worker-admission-20261126.md#parada-de-farm23-ya-adquirido-para-la-primera-tarea).

Idle22 y Home18 usan en Sabana la prueba continua de terreno seco. NVIDIA acreditó el turno continuo desde la contratación, con retirada Home19, recaptura tras un intervalo histórico vencido y drenaje. [Pruebas y recibos](native-cold-worker-admission-20261126.md#continuación-después-de-home19).

El arranque explícito de Sabana conserva el primer cuerpo pagado desde Task14 hasta Action15 e Idle20. NVIDIA verificó los dibujos de marcha y riego, el único efecto sobre el cultivo y el drenaje. [Pruebas y recibo](native-cold-worker-admission-20261126.md#primera-tarea-en-sabana).

Si la marcha norte pasa por el refugio, Home19 obtiene turno para retirar al trabajador. NVIDIA presentó la ausencia antes del GO de 26 y confirmó hasta Idle. El refugio original conserva su tramo seguro con ambas marchas en CPU. [Pruebas y recibo](native-desert-mixed-flight-center-20261125.md#retirada-del-trabajador-cuando-la-ruta-norte-corta-el-refugio).

La primera contratación pagada puede declarar Farm23 con el roster vacío y el reloj nativo ya conectado. NVIDIA confirmó Farm23 y la prioridad ordinaria de la primera tarea, que cancela su READY y adquiere Task14 con el mismo cuerpo. La prueba cubre un arranque explícito de Desierto. [Flujo y recibo](native-cold-worker-admission-20261126.md).

Después de RaidEnded, el sustituto acredita el cuerpo inmóvil y el uniforme de Fall o GetUp consumido por un pase real antes de reanudar. NVIDIA confirmó ambas fases y Home19 en el encuentro DEV de Desierto sin portón. [Recorrido y recibos](native-desert-mixed-flight-center-20261125.md#sustitución-de-draw-durante-fall-y-getup-después-de-raidended).

Con READY de Home18 retenido, la pérdida cancela el ticket del preparador original. El sustituto acredita Idle a fase cero y la autoridad reintenta la misma solicitud sobre el cuerpo y la pose confirmados. NVIDIA confirmó una sola adquisición, Home19 y drenaje. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#sustitución-de-draw-con-home18-pendiente).

Con READY de Home19 retenido, NVIDIA confirmó la recuperación del mismo Home18 y su última muestra en el refugio. El sustituto dibujó antes de reabrir el despacho. Una sola adquisición nueva de Home19 confirmó la ausencia del cuerpo y el sustituto drenó. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#sustitución-de-draw-con-home19-pendiente).

Tras presentar la retirada adquirida de Home19, NVIDIA confirmó que el Draw sustituto puede recuperar esa misma ausencia desde el journal, acreditar su primer dibujo y reanudar sin adquirir Home19 otra vez. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#sustitución-de-draw-después-de-home19).

Game prepara la consecuencia del encuentro antes de aplicar el RNG, el golpe y el empuje. El contraste CPU conserva el estado completo en 2.048 casos y deja intacto el encuentro cuyo barrido falla. El relevo de Home18 a caída ya se califica en la rama para la colisión de Desierto descrita abajo. [Contraste de encuentros](native-desert-mixed-flight-center-20261125.md#consecuencia-y-frontera-del-encuentro).

Fall y GetUp conservan su fase si la consulta de terreno falla. NVIDIA acredita el relevo del trabajador incapacitado a Home18 y su retirada por Home19 en la colisión de Desierto. Siguen abiertos los contactos adicionales durante Fall. [Regreso al refugio](native-desert-mixed-flight-center-20261125.md#regreso-del-trabajador-incapacitado-al-refugio).

El material combinado de marcha nativa compone la mezcla de salida para Walk, Run e Idle. El control CPU usa el rig original y comprueba color, sombra y vértices de picking. Home18 conserva su reloj y textura al retimar en un ensayo de componentes. En el encuentro de Desierto, la autoridad acredita el cuerpo recuperado como origen de la marcha reducida. [Controles de la mezcla](native-desert-mixed-flight-center-20261125.md#mezcla-de-salida-durante-la-marcha).

El primer encuentro ya tiene un control CPU privado que acredita el par Home18/26 y recalcula su cruce al revalidar el READY retenido. Las guardas de subpaso rechazan permisos ausentes, ajenos o reutilizados. QA-105 vuelve a ejercitar la reentrada posterior a una colisión real en las cinco culturas con las semillas originales. [Autorización y controles](native-desert-mixed-flight-center-20261125.md#autorización-del-primer-encuentro).

La calificación DEV `qualifyRaidEncounter` lleva el encuentro de Desierto desde Home18 hasta Retreat, GetUp y el refugio. NVIDIA confirma que la recarga entre golpes conserva Fall y permite resolver una sola vez el segundo golpe con el acuse de Retreat retenido. La sustitución de Draw durante el primer Fall conserva el cuerpo, la asignación y la edad del corredor 26 hasta confirmar el primer envío del sustituto. También quedan acreditados la sustitución tras GO de Retreat y el guardado durante la mezcla de salida de GetUp en Home18. La primera calificación dejó pendientes la activación ordinaria y otros cortes de pérdida de Draw. [Guardado entre golpes](native-desert-mixed-flight-center-20261125.md#guardado-y-recarga-entre-los-dos-golpes) · [Sustitución entre golpes](native-desert-mixed-flight-center-20261125.md#sustitución-de-draw-entre-los-dos-golpes) · [Guardado durante Home18](native-desert-mixed-flight-center-20261125.md#guardado-durante-home18).

El perfil ordinario de Desierto conecta ese permiso para un trabajador y un
facóquero diurno ante el centro, con el corredor de Home sin portón activo.
Si el segundo golpe cae dentro de un lote, la autoridad publica primero la
pose en Fall y devuelve el tiempo restante a la cola existente. El fence
acepta el Home retirado del primer impacto solo si la asignación coincide
con el borrador retenido y el paquete nuevo ya omite ese reloj. En NVIDIA,
«Continuar» entre impactos presentó Route26 a edad cero, consumó una vez el
segundo golpe y terminó en Home19 y drenaje. La recarga independiente desde
Home18 herido publicó su declaración antes de abrir recursos, conservó los
0,22 s pendientes de GetUp y también terminó en Home19 y drenaje. Quedan el
contacto a través de un portón, el recorrido físico desde el nacimiento y
la atribución del timeout intermitente posterior a publicar Fall.
[Recibo y límites](performance/native-desert-ordinary-encounter-20261203.json).

En el control norte con Zarzas, el facóquero espera en su punto de aparición
mientras Home18 reserva el vano. Home19 retira el cuerpo del trabajador antes
del primer GO de Approach26. La marcha animal pasa después por la posición
que ocupaba el refugio. En la sonda de CPU, un arranque simultáneo habría
mantenido al menos 10,44 m de separación hasta el final de Home18. Este caso
acredita la espera conservadora. [Contraste temporal de los corredores](native-desert-mixed-flight-center-20261125.md#alcance-temporal-y-reserva-del-portón).

En un encuentro ordinario sin golpe, Home19 revoca el permiso de encuentro
de su asignación sin retirar la marcha del facóquero. El control de CPU
reproduce la excepción nativa anterior y acredita el primer envío posterior
con el reloj original de Approach26 y el trabajador ausente.
[Prueba de retirada del permiso](native-desert-mixed-flight-center-20261125.md#alcance-temporal-y-reserva-del-portón).

La recarga anterior a la incursión sometió Farm23 a edad cero en Edge y
publicó `RaidSpawned`. El encuadre efectivo colocó al animal dentro del radio
de encuentro antes de adquirir Stop24. Con ese mismo encuadre, Game y WASM
reproducen el rechazo del siguiente avance con una separación de 1,59 m. El
control de CPU con el mismo guardado y una separación inicial de 2,94 m
admite el relevo hasta el primer golpe. Falta acreditar el recorrido
continuo en NVIDIA y resolver el contacto durante el relevo de Farm.
[Recibo del nacimiento](performance/native-desert-ordinary-encounter-20261203.json).

Con el encuadre separado acreditado en NVIDIA, Stop24, Home18 y la marcha
26 se sometieron a t=16,50, 20,65 y 23,80. El trabajador salió sin recibir el
golpe y el facóquero se dirigió al centro. En CPU, con el mismo guardado y
encuadre, retener solo el READY de Stop24 o solo el de la marcha 26 basta
para eliminar el contacto. Retener solo Farm23 conserva el primer golpe y
retener solo Home18 lo desplaza. Ese orden depende hoy de la preparación
gráfica. El timeout posterior al envío de marcha sigue sin atribución.
[Contraste de READY](performance/native-desert-ordinary-encounter-20261203.json).

Un prototipo en CPU publica `RaidSpawned` a t=10,80 y conserva esa misma
hora durante los tres READY. De un lote de pasos de 37 ms quedan 14 ms del
paso interrumpido. El FIFO consume ese resto una vez, termina los otros dos
pasos y aplica después la pausa encolada. El control que sigue avanzando
confirma el primer golpe sobre el cuerpo del Home adquirido. Una pérdida
terminal durante cualquiera de los tres READY deja el reloj en el corte
sin nuevos dibujos, pero la producción falla antes de acreditar al
sustituto. El prototipo sigue fuera del perfil ordinario.
[Controles del corte y la pérdida](performance/native-desert-ordinary-encounter-20261203.json).

El prototipo privado de recuperación ya supera las nueve combinaciones
de READY retenido y orden de retirada con Game, WASM y el Host de dibujo
con cola GPU determinista. El dispositivo anterior deja de presentar y el
hold espera su drenaje y la retirada del preparador. A t=10,80, el
sustituto recupera Farm23 antes de Stop24, la pose retenida antes de Home18
o Home18 a edad cero antes de la marcha 26. Conserva la petición 4 del
facóquero y el cuerpo 1 del trabajador. En las nueve variantes consume los
14 ms una vez y registra el primer golpe a t=11,994.

Antes de Stop24, el roster real reconstruye el rig original desde la
publicación del nacimiento. El picking selecciona al mismo trabajador
desde el reloj sometido por el Host, con edad 0,799999952 s. La recuperación
rechaza una fase cambiada, otro cuerpo, otro animal u otro nacimiento.

El control de Hosted usa el diario y su receptor de replay en las nueve
variantes. Parte del checkpoint 3 y alcanza 10, 11 o 12 según la etapa.
El puerto de recursos se rechaza hasta el primer dibujo del sustituto.
Mientras se retiene la confirmación de la liberación, el reloj se queda
en 10,80 y el FIFO no despacha. Después alcanza 10,888 al consumir el
resto del paso y los dos pasos completos. La pausa del menú entra al final.
El control usa un adaptador de transporte para la autoridad y una cola GPU
determinista.

Desde Continuar en NVIDIA pasaron las tres pérdidas terminales en Desierto:
antes de Stop24, antes de Home18 y antes de marcha 26. El primer dibujo del
sustituto queda en t=10,80 y usa el mismo Farm23, la pose detenida por
Stop24 o el mismo Home18 a edad cero, respectivamente. El Home18
recuperado conserva la petición de origen al revocarlo, lo que permite
acreditar Retreat tras el segundo impacto. En las tres pasadas main
publicó el canvas, el trabajador llegó a Home19 y el nuevo Draw confirmó
su drenaje al salir. Esta aceptación cubre el encuentro separado al nacer
y sin portones. El contacto con solapamiento inicial, el relevo con un
portón móvil y la cadencia de toda la campaña siguen abiertos.
[Recibos de retirada y reemplazo](performance/native-desert-ordinary-encounter-20261203.json).

La pérdida también puede llegar entre avances. Si Stop24, Home18 o marcha
26 esperan GO, solo un avance aún en curso debe devolver su resto al FIFO.
Si el preparador cerró primero, la autoridad conserva la identidad exacta
de su solicitud cancelada hasta comprobar el retiro de Draw. Los nueve
controles combinan los tres relevos con un avance en curso y con los dos
órdenes de retirada entre avances. El sustituto debe presentar el mismo
cuerpo antes de reanudar. Desde Continuar, NVIDIA confirmó Stop24 con
el preparador retirado primero. El envío 1 del sustituto presentó Farm23
en el cuerpo 1 a 10,80 s. Se publicó el canvas, el trabajador llegó a
Home19 y Draw confirmó el drenaje.
[Controles entre avances](performance/native-desert-ordinary-encounter-20261203.json).

Antes de Stop24, la huida con portón recupera el Farm23 ya adquirido y los
motores de su mismo corredor. El Draw sustituto exige el reloj de cada hoja
y la asignación del trabajador en el primer envío. Los controles de uno y
dos portones cubren los dos órdenes de retirada, rechazan un motor ausente
o ligado a un ticket anterior y vuelven a preparar Stop24 sobre el rig
original. Desde Continuar, NVIDIA presentó el cuerpo 1 y el motor al
38,25 % de apertura a los 10,85 s. El sustituto presentó Stop24 y Home19,
completó un único RaidEnded y drenó al salir desde Idle con guardado
disponible.
[Recibos del portón en apertura](performance/native-desert-ordinary-encounter-20261203.json).

Después de Stop24, la petición Home18 pendiente conserva su hora de
origen aunque el reloj confirmado ya esté más adelante. El sustituto
debe presentar el valor detenido de cada hoja del corredor y acreditar
esa imagen antes de que la autoridad reintente Home18 con el mismo
cuerpo. Los controles deterministas cubren la apertura parcial y la
apertura completa, los dos órdenes de retirada y el rechazo de un
envío sin el uniforme de apertura exacto. Desde Continuar, NVIDIA
acreditó el portón totalmente abierto y la hoja al 79,92 % en dos
relevos completos. En el caso parcial, el cuadro 1 del sustituto
presentó a t11,10 el mismo valor de apertura del cuadro 36 original.
Home18 conservó la petición emitida a t11,05 y el cuerpo 1. Se
confirmaron Home19, un único RaidEnded y el drenaje. La lectura de la
misma ranura tras volver al menú confirmó Idle a t90,50. El arnés
espació los avances de Hosted únicamente entre RaidSpawned y Stop24
para alcanzar la apertura parcial.
[Controles de Home18 pendiente](performance/native-desert-ordinary-encounter-20261203.json).

Tras un solo golpe del facóquero y el final de GetUp, Desierto 983
recuperó también el segundo Home18 pendiente con Zarzas asentado. En
NVIDIA, el cuadro 1 del sustituto acreditó la pose del trabajador, el
portón abierto y el mismo Approach26 en marcha. La solicitud recibió un
ticket nuevo, se presentó a edad cero y llegó a Home19 antes del drenaje.
[Recibo y comprobación del ensamblado](performance/native-desert-pending-second-home-nvidia-20261204.json).

Con el segundo Home18 adquirido, NVIDIA perdió Draw durante la mezcla de
GetUp y conservó los cuerpos y relojes de Home18 y Approach26 en el primer
dibujo del sustituto. La mezcla reanudó desde 0,14 s restantes. Home19 retiró
la asignación original, con un solo golpe y drenaje normal.
[Recibo del relevo con Home adquirido](performance/native-desert-active-second-home-nvidia-20261204.json).

El checkpoint público del mismo segundo Home18 conserva el tramo pendiente y
la mezcla de GetUp. Continuar espera los rigs antes de conectar el canal de
preparación y presenta Home18 y Approach26 a la hora del guardado. La prueba
determinista confirma Home19 y completa la incursión una vez.
[Recibo de Continuar con el segundo Home adquirido](performance/native-desert-second-home-continue-20261204.json).

El segundo Home18 pendiente también se puede guardar si el Approach26 ya
está en ejecución y Zarzas permanece totalmente abierto y sin reserva. El
guardado conserva el primer golpe y los 0,24 s completos de salida de GetUp.
Continuar prepara otro Home18 en la nueva época. NVIDIA presentó ambos
cuerpos a edad cero en el cuadro 83 a 37,772 s. Home19 retiró el cuerpo del
trabajador en el cuadro 104, con Approach26 aún visible, un solo golpe en el
snapshot y drenaje confirmado.
[Recibo de Continuar con el segundo Home pendiente](performance/native-desert-pending-second-home-continue-20261204.json).

También se puede guardar durante el primer Fall de Desierto 983 con el
portón de Zarzas abierto y el Approach26 adquirido. Continuar conserva el
primer impacto y el corredor restante. Al terminar GetUp, la autoridad
readmite Home18 y Draw comprueba el mismo Approach26. NVIDIA acredita los
cuadros 17, 51 y 57 para la recarga, Home18 y Home19 respectivamente, con un
solo golpe al trabajador y drenaje confirmado.
[Recibo de Continuar durante el primer Fall](performance/native-desert-gated-first-fall-continue-20261204.json).

Al perder Draw durante ese primer Fall, el cuadro 1 del sustituto en
NVIDIA acreditó la pose, el mismo Approach26 y Zarzas abierto. Home18 y
Home19 se presentaron y el sustituto drenó. NVIDIA también acreditó la fase
de Fall en el perfil sin portón y completó Home19.
[Recibo de pérdida durante el primer Fall](performance/native-desert-gated-first-fall-recovery-20261204.json).

Al perder Draw durante Retreat26 tras el segundo impacto, el fence comprueba
la fase de Fall desde el primer golpe y la adquisición del corredor. Pasan
ambos órdenes de pérdida mientras se adquiere Retreat. En NVIDIA desde
Continuar sin portón, el cuadro 1 conservó fase 0,50 s y el mismo Retreat26.
Después se acreditaron Home18, Home19 y el drenaje.
En la partida Hosted sin recarga, los dos Draw presentaron el corredor con
edad 0,02 s desde GO10. El cuadro 1 del sustituto conservó la misma fase de
Fall. Game reanudó a 12,50 s, presentó Home19 en el cuadro 322 y drenó a 34,48 s.
[Recibo de Retreat26 y Fall](performance/native-desert-retreat-fall-recovery-20261204.json).

Después de `RaidEnded`, la autoridad retiene Fall, GetUp y la solicitud
Home18 del herido hasta acreditar la pose enviada y conectar el preparador
del nuevo Draw. Los controles repiten el fence tras un cuadro que pierde la
pose y comprueban que la producción siga suspendida. En el perfil ordinario,
NVIDIA presentó GetUp en el cuadro 1 a 15,68 s, completó Home19 y drenó.
[Recibo del hold y del recorrido ordinario](performance/native-desert-stationary-encounter-hold-20261204.json).

La validación del hold abarca Home18 del herido en movimiento o en el extremo,
y el Home19 ya adquirido. En NVIDIA con READY de Home19 retenido, el primer
cuadro del sustituto verificó la pose terminal de Home18 y el segundo presentó
la única retirada. Tras adquirir Home19, otra corrida presentó en el cuadro 1
del sustituto la ausencia con el mismo ticket, avanzó dos pasos de 20 ms y drenó.
[Recibo del hold de Home18 y Home19](performance/native-desert-wounded-return-hold-20261204.json).

El guardado desde el primer GetUp conserva además la fase y el
desplazamiento pendiente del trabajador. NVIDIA abrió el corte a 36,172 s
con Approach26 a edad cero. La pose evaluada tenía fase 1,618333492 s.
Home18 usó el extremo guardado y Home19 retiró el cuerpo con un solo golpe
al trabajador. Tras perder Draw en ese mismo GetUp, el primer cuadro del
sustituto acreditó la fase del trabajador, Zarzas y el mismo Approach26.
Home18 y Home19 completaron el relevo y el sustituto drenó. La regresión
abarca la partida en marcha y el corte recién recargado con cola determinista.
[Recibo de Continuar durante GetUp](performance/native-desert-gated-get-up-continue-20261204.json).
[Recibo de la pérdida de Draw durante GetUp](performance/native-desert-gated-get-up-recovery-20261204.json).

Con Home18 ya adquirido y Approach26 en READY, el relevo conserva el
corredor del trabajador, el reloj del portón y la solicitud pendiente
del animal. Los controles deterministas cubren ambos órdenes de
retirada y rechazan un dibujo sin el reloj del portón. Desde Continuar,
NVIDIA presentó el mismo mundo y el cuerpo 1 a 0,10 s de edad en el
primer cuadro del sustituto. Approach26 volvió a adquirir el cuerpo 2
con la solicitud original y a edad cero. La partida confirmó Home19 y
un único RaidEnded, drenó al volver al menú y la misma ranura devolvió
el trabajador en Idle a t152,00. El arnés espació los avances de Hosted
entre RaidSpawned y la pérdida para alcanzar el corte con ambos cuerpos
presentes y los corredores separados.
[Recibo de Home18 adquirido](performance/native-desert-ordinary-encounter-20261203.json).

La admisión del nacimiento de Desierto comprueba el itinerario Farm restante si la caja de su ruta contiene un posible encuentro. Así admite al animal estacionario en el encuadre cercano cuando la ruta real deja más de 2,2 m y sigue rechazando el nacimiento solapado. El contacto durante la marcha todavía requiere su relevo nativo. [Contrastes del nacimiento](native-desert-mixed-flight-center-20261125.md#nacimiento-cerca-de-farm).

En el encuadre norte de Desierto, Home18 sale con el facóquero todavía en su pose de nacimiento. La marcha al centro espera hasta que cualquier parada en el corredor restante del trabajador conserve la separación. NVIDIA confirmó ambas marchas en el mismo envío antes de Home19, cuatro golpes al centro y el regreso a Idle. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#huida-por-el-corredor-norte).

RaidSpawned toma el cuerpo de Repair después de GO15 y cancela la restitución de la muralla. NVIDIA confirmó el READY tardío, el cruce con Home18 y el regreso civil a Idle con la ruina y el saldo intactos. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-con-repair-action15-adquirida).

Tras la llegada de Task14, RaidSpawned cancela el READY de Action15 y conserva la pose terminal del mismo cuerpo para Home18. NVIDIA confirmó el cruce, Home19 y el regreso civil sin aplicar Repair. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-antes-del-go-de-action15).

RaidSpawned cancela el READY de Repair antes de GO14 y conserva el cuerpo estacionario de Idle20 o de Idle21 terminal. NVIDIA confirmó en ambos casos la entrega tardía, el cruce del portón, Home19 y el regreso civil a Idle. [Recorridos y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-antes-del-go-de-task14).

RaidSpawned interrumpe una Task14 de Repair y conserva el corredor nativo hasta Stop25 o hasta la llegada. NVIDIA confirmó el READY obsoleto en ambos órdenes, el cruce con el mismo cuerpo y el regreso civil a Idle. [Recorridos y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-durante-task14-en-marcha).

RaidSpawned transfiere el cuerpo estacionario a Home18 antes del primer GO20 o durante el primer READY de Idle21. NVIDIA confirmó ambas cancelaciones, incluida la entrega tardía, el cruce del portón y el regreso civil a Idle. [Recorridos y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-durante-la-admisión-inicial-de-idle20).

Si `RaidSpawned` llega con el primer READY de Idle22 retenido, Home18 adquiere la pose restaurada del mismo cuerpo. NVIDIA confirmó la cancelación, la entrega tardía, el cruce del portón y el regreso civil. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-antes-del-primer-go-de-idle22).

Un Idle22 que ya camina conserva su corredor al nacer la incursión hasta que adquiere Stop12 o llega a su destino. NVIDIA confirmó ambos relevos a Home18, el cruce del portón y el retorno civil. [Recorridos y recibos](native-desert-mixed-flight-center-20261125.md#raidspawned-durante-idle22-en-marcha).

RaidSpawned conserva el cuerpo de un Idle21 estacionario ya adquirido hasta el GO de Home18. NVIDIA confirmó el READY retenido durante tres pasos, el cruce del portón, cuatro golpes al centro y el regreso civil a Idle. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-con-idle21-estacionario-adquirido).

RaidSpawned transfiere el cuerpo de Farm23 completado a Home18 mientras Idle21 todavía espera su primera adquisición. NVIDIA confirmó la cancelación del READY tardío, el cruce del portón, Home19 y el regreso civil a Idle. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#raidspawned-entre-farm23-completado-y-el-primer-idle).

En la incursión mixta, Home18 adquiere un cruce propio cuando el Farm23 de origen está al otro lado del portón. NVIDIA confirmó la recuperación de los dos actores y la hoja a un tercio de apertura, seguida por Home19, cuatro golpes, el regreso civil a Idle y drenaje. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#pérdida-de-draw-durante-la-apertura-del-portón-en-la-incursión-mixta).

Retreat conserva Home19 tras perder Draw cuando el centro sigue intacto. NVIDIA confirmó el corredor recuperado y el regreso civil del mismo trabajador a Idle, con el saldo y los cuatro débitos del centro conservados. Es evidencia parcial de E para la cohorte de desarrollo de Desierto. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#pérdida-de-draw-durante-retreat-con-el-centro-intacto).

Strike27 recupera el golpe adquirido y la retirada de Home19 tras la pérdida de Draw en la incursión mixta. NVIDIA confirmó un único impacto del ataque recuperado y el regreso civil del mismo trabajador a Idle con un cuerpo nuevo. Es evidencia parcial de E para la cohorte de desarrollo de Desierto. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#pérdida-de-draw-durante-strike27-después-de-home19).

Retreat recupera su adquisición tras la pérdida de Draw con el centro ya arruinado. NVIDIA confirmó la edad congelada con el cuerpo y el ticket originales del corredor, el ticket mundial de la ruina y el dibujo de ausencia tras RaidEnded. Es evidencia parcial de E para la cohorte de desarrollo de Desierto. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#pérdida-de-draw-tras-la-ruina-durante-retreat).

La incursión mixta de Desierto se recupera tras una pérdida de Draw con Home18 vigente y otra después de Home19. NVIDIA confirmó los tres relojes del primer relevo, los cuatro golpes al centro y el regreso civil del trabajador a Idle. Es evidencia parcial de E con el portón asentado y la cohorte de desarrollo. [Recorrido y recibo](native-desert-mixed-flight-center-20261125.md#pérdida-de-draw-durante-la-huida-y-tras-home19).

La aproximación a un centro y su Strike27 recuperan sus adquisiciones tras dos pérdidas de Draw en la misma incursión. NVIDIA confirmó las edades en ambos sustitutos, un solo débito de 20 HP y el drenaje. Es evidencia parcial de E para un facóquero sin civiles en Desierto. [Recuperación y recibo](native-desert-mixed-flight-center-20261125.md#pérdida-de-draw-durante-el-ataque-aislado).

Después de Home19, AttackCrops26 recupera su asignación original aunque el ticket mundial ya sea el del refugio. NVIDIA confirmó el primer dibujo con el trabajador ausente, el golpe único del facóquero y el drenaje. Es evidencia parcial de E en el perfil de desarrollo de Sabana. [Recuperación y recibo](native-attack-crops-qualification-20261125.md#pérdida-de-draw-después-de-home19).

Flee Home18 y AttackCrops26 recuperan juntos sus dos asignaciones tras la pérdida terminal de Draw. NVIDIA confirmó ambas edades en el primer envío del sustituto y Home19 retiró al trabajador mientras el facóquero seguía con su ticket inicial. Es evidencia parcial de E para la cohorte de desarrollo de Sabana. [Recuperación y recibo](native-attack-crops-qualification-20261125.md#pérdida-de-draw-durante-flee-y-attackcrops).

Strike27 recupera el mismo ataque tras perder Draw, tanto iniciado en vivo como después de cargarlo. NVIDIA confirmó la edad del clip en el sustituto, el impacto único en el cultivo, un paquete posterior sin la acción revocada y el drenaje. Es evidencia parcial de E en Sabana con la calificación de desarrollo. [Recuperación y recibos](native-attack-crops-qualification-20261125.md#pérdida-de-draw-durante-strike27).

Retreat recupera su corredor adquirido tras pérdida terminal de Draw. NVIDIA confirmó la edad exacta del corte en el sustituto, una sola llegada en el subpaso previsto, el dibujo posterior sin el binding retirado y el drenaje. Es evidencia parcial de E en Sabana con la calificación de desarrollo. [Recuperación y recibo](native-attack-crops-qualification-20261125.md#pérdida-de-draw-durante-retreat).

AttackCrops recupera una aproximación ya adquirida tras pérdida terminal de Draw. En NVIDIA el sustituto presentó el mismo cuerpo, asignación y fase antes de que la autoridad reanudara, y el recorrido llegó a un golpe único y al drenaje. Es evidencia parcial de E en la cohorte de desarrollo. [Recuperación y recibo](native-attack-crops-qualification-20261125.md#pérdida-de-draw-durante-la-aproximación).

AttackCrops cruzó la transición de carrera a marcha en NVIDIA durante un bloqueo síncrono del Preparer de 2,5 s. Draw reutilizó el paquete adquirido en 71 envíos y la autoridad registró cero planificaciones y validaciones de ruta. En otro bloqueo de 2,5 s, después de que el facóquero se desplazara, Draw aplicó por el canal directo la revocación ante Escudo, sometió el paquete estacionario 74 veces y nunca volvió a someter la generación revocada. Al reanudar se conservó cuerpo, objetivo y fase. Esto acredita los dos cortes de D en la cohorte de desarrollo y aporta evidencia parcial de A, F y f-R4. [Marcha](native-attack-crops-qualification-20261125.md#marcha-durante-el-bloqueo-del-preparer) y [revocación](native-attack-crops-qualification-20261125.md#revocación-directa-durante-el-bloqueo-del-preparer).

La recarga de Retreat en Sabana readmite el tramo pendiente con el ticket 26 de la nueva sesión. NVIDIA confirmó la misma frontera de salida, una desaparición, un cierre de incursión y el drenaje. Es evidencia parcial de E con la calificación de desarrollo. [Recorrido y límites](native-attack-crops-qualification-20261125.md#recarga-en-plena-retirada).

La recarga de un golpe AttackCrops en Sabana readmite el ticket 27 con el mismo ataque, clip y edad. NVIDIA confirmó el golpe único, el dibujo posterior sin la acción y el drenaje. Es evidencia parcial de E para un ataque contra cultivo en la calificación de desarrollo. [Recorrido y límites](native-attack-crops-qualification-20261125.md#recarga-en-pleno-golpe).

La recarga de AttackCrops durante la marcha conserva el tramo pendiente de WASM. NVIDIA confirmó READY retenido, primer dibujo a edad cero y avance hacia el cultivo. La prueba de autoridad y Host confirma también un golpe al mismo cultivo. Esta parte de E queda acreditada para un facóquero en Sabana con la calificación de desarrollo. [Recorrido y límites](native-attack-crops-qualification-20261125.md#recarga-en-plena-aproximación).

El golpe y la caducidad de Escudo ya comparten el subpaso de Game en Sabana con pose terminal preparada y validada en NVIDIA. El anterior binding queda revocado y el primer dibujo del reemplazo acredita el mismo corte de autoridad. Avance parcial de f-R4. [Control y recibo](webgpu-shield.md#golpe-y-caducidad-en-el-mismo-subpaso).

La calificación AttackCrops de Sabana conserva un golpe ya consumado cuando caduca Escudo y cancela su marcha sucesora pendiente. NVIDIA confirmó el primer dibujo sin el permiso anterior, la marcha al mismo cultivo, el único daño posterior y el drenaje. Es evidencia parcial de aplicación gráfica en f-R4. [Recorrido y límites](webgpu-shield.md#caducidad-entre-dos-golpes).

El recorrido de ruina del centro también conserva al trabajador refugiado por Home19 y el portón abierto que usó al volver. NVIDIA confirmó cuatro golpes, retirada del polígono, dibujo con Retreat vigente, derrota por pérdida del último centro y drenaje. [Caso mixto con portón](native-desert-mixed-flight-center-20261125.md#ruina-con-el-trabajador-refugiado-y-el-portón-abierto).

El Host reutiliza comprobaciones de la misma identidad dentro de cada llamada. Las comprobaciones dirigidas pasaron de 72/72/24 a 3/3/1 y la regresión de 738 pruebas y la compilación aprobaron. C4 sigue abierto tras dos capturas a 60 Hz. El primer hold fue de 23,170 y 24,505 ms y el máximo de arranque fue de 188,545 y 206,190 ms. [Contraste y validación](native-binding-cadence-20261120.md).

El roster conserva la pose y el actor durante el relevo Task25 a Home18. La prueba cubre los dos órdenes de llegada del estado de Game y del recibo. Pasaron 483 pruebas y la compilación. Quedan el disparo ordinario, los motores y la validación de cadencia en GPU física. [Adopción gráfica](native-task-stop-home-graphics-20261120.md).

Game puede liberar una Task vencida tras la parada confirmada Task25 y solicitar Home18 desde el mismo cuerpo. El controlador conserva la pose si Home aporta la misma identidad y posición. Pasaron 537 pruebas y la compilación. Quedan la adopción en el roster, el disparo ordinario y la GPU física. [Relevo a Home y validación](native-task-stop-home-game-20261120.md).

Task25 ya tiene paquete retenido y proyección de primer dibujo en cliente y Host. Surface omite la preparación de lotes residentes cuando Task25 tiene diario vacío. Pasaron 41 pruebas dirigidas y la compilación. La selección amplia obtuvo 724 de 726, con los mismos dos fallos también en el código anterior. Quedan Game, motores de puerta y validación en GPU física. [Canal de dibujo y validación](native-task-stop-remote-20261120.md).

Task25 ya se revalida y confirma dentro de la transacción común de la autoridad. El canal directo exige un recibo de la misma familia y devuelve una sola atestación proyectada. Pasaron 245 pruebas y la compilación. Quedan el consumidor gráfico efectivo y el disparo desde Game. [Admisión y validación](native-task-stop-admission-20261120.md).

El roster de Task25 ya prepara la pose detenida sobre el actor, la geometría y la asignación de movimiento que estaban en uso. La prueba comprueba el mismo cuerpo y la selección sobre la pose final. Pasaron 243 pruebas y la compilación. Quedan Surface y Host, las paradas con motor de puerta y el disparo ordinario desde Game. [Roster y validación](native-task-stop-graphics-20261120.md).

El controlador de Task25 ya liga la parada al cuerpo de una asignación admitida, incluida su reanudación. La pose exige revocación exacta, reloj vigente y atestación proyectada. Pasaron 330 pruebas y la compilación. Quedan los recibos en Surface y Host y el disparo ordinario desde Game hasta Home. [Control y validación](native-task-stop-control-20261120.md).

Task25 tiene plantilla, recibo y atestación propios en los canales de recursos y terreno. El recorrido verifica la adopción de una pose retenida y cero mensajes de geometría. La regresión de 239 pruebas y la compilación aprobaron. Quedan el consumidor gráfico, el control de la primera presentación y el disparo desde Game. [Canales y validación](native-task-stop-ports-20261120.md).

El puente de Task25 ya prepara, revalida y cancela mediante el selector nativo, y verifica el recibo de la pose retenida. La parada conserva vacíos los cambios de chunks. La selección pasó 693 pruebas y la compilación de producto aprobó. Quedan el canal de recursos y control, la proyección en GPU y el relevo ordinario a Home. [Puente y validación](native-task-stop-bridge-20261120.md).

El cuerpo de una Task detenida ya da origen a una solicitud nativa de Home. Se libera la asignación anterior y Home18 adquiere el mismo cuerpo. La selección dirigida pasó 293 pruebas y la compilación aprobó. Quedan el disparo ordinario desde Game y el relevo por el canal real hasta GPU. [Transferencia nativa y validación](native-task-stopped-home-source-20261120.md).

Continuación parcial A6 e-R3/f-R4. La parada nativa de Task en marcha reutiliza la preparación y el cierre de paradas existentes. Sus 18 casos pasan en standalone y pthread. La regresión seleccionada pasa 5.177 pruebas en 394 archivos con una omisión histórica y compilación aprobada. Quedan la proyección retenida, la liberación de la tarea y el relevo hacia Home por el canal real. [Fuente, referencias y pruebas](native-task-route-stop-source-20261120.md).

La captura posterior a 4K/60 Hz completó el recorrido anterior con 4.964 dibujos y 5.008 oportunidades hasta el drenaje, sin pérdidas de traza. C4 sigue abierto. El arranque registra un intervalo de 168,275 ms y dos oportunidades quedan bloqueadas por mutaciones, incluida una con un bloqueo de 8,175 ms. Windows volvió a 4K/30 Hz. La captura es anterior a la recompilación de la fuente Task25. [Captura completa y casos pendientes](native-60fps-capture-20261120.md).

Continuación parcial A4/A7: [admisión ordinaria y selección coherente](native-ordinary-admission-pick-20261120.md), commits f9af19d9c / 7493b4374 / d6be65597. El Host reutiliza su inspector y presupuesto para bytes, operaciones y referencias ordinarios, conservando snapshots durante las esperas. La selección revalida al propietario después de la inspección remota y une captura y consulta síncrona; fuentes reales de Babylon y Three contrastadas, sin dependencias nuevas. 1310/1310 en 98 archivos seleccionados y build aprobados; fallback de 1642 no ejecutado. GPU AFTER2 completa segunda tarea, picking y drenaje: 2467 draws / 2491 oportunidades contiguos hasta retired-drained, sin pérdida CDP, stale-binding ni mutation-hold; 9059 entradas estables. No acredita 60 FPS: a 30 Hz persisten el intervalo máximo de 40,180 ms y los holds 1 de 23,720 ms y 3 de 18,180 ms frente a 1000/60. La captura separada a 4K/60 Hz pasa funcionalmente pero pierde datos CDP y no valida la historia completa; modo 30 Hz restaurado. Causalidad de holds/intervalos y capturador siguen bajo corrección antes de ampliar Idle ordinario 17→21/22 e interrupciones Task/Home. El productor permanece desactivado; A6/A/B/C abiertos, D no iniciado, f-R3 seguro.

Continuación parcial A6/e-R3/f-R4: [fin de turno de Harvest15 y Carry16 adquiridos](native-task-shift-end-20261120.md). Game reconoce sus programas nativos para terminar el trabajo conforme a la regla existente, mediante dos cláusulas y consultas de ejecución actuales. DetourCrowd leído en fuente; política laboral tomada de Game. 20 casos nuevos con cuatro perfiles y standalone/pthread: original instalado 2/20, final 732/732 en 46 archivos y build aprobado; selección transitiva 697 no ejecutada. 9053 entradas estables, QA concurrente excluida explícitamente, 16 ajenos / 38 A5 / 64 nativos exactos y WASM sin recompilar. Sólo componente Game/nativo con fixtures de fuente; sin GPU nueva, productor Idle ni aceptación de 60 FPS. Task caminando, cambio de día y restauración completa del borde siguen pendientes. Los holds de 20,145 / 19,835 ms y la admisión ordinaria de 38,750 / 40,885 ms permanecen bajo corrección A4/C4 antes de ampliar Idle dependiente. A6/A/B/C abiertos, D no iniciado, f-R3 seguro.

Continuación parcial A2/A4: [oportunidad previa a la mutación](native-mutation-opportunity-20261120.md) y [traspaso publicado](native-mutation-opportunity-handoff-20261120.md), commits 77afcbbcf / 3ce180f97 / 1c11ed0ad. Fuente Chromium contrastada; espera en el canal directo antes de capturar la frontera, con Quiesce, fence y vigencia originales. Build aprobado, repetición dirigida 297/297 y QA 12/12; la selección amplia roja de 5091 tests en 388 archivos se conserva, sin otra suite amplia verde. Dos recorridos GPU youngMale completan la vertical y el drenaje con 10 y 11 holds, sin oportunidades bloqueadas por esa guarda. after3 verifica 2484 oportunidades y 2463 draws enviados mediante ordinales y contadores terminales, sin pérdida CDP. 9059 entradas congeladas, producción idéntica y WASM sin cambios.

Objetivo explícito: **60 FPS (1000/60 = 16,666… ms)**, independiente de los 30 Hz actuales. El [contraste con 60 FPS](performance/native-mutation-60fps-contrast-20261120.json) mantiene abiertos la duración del primer hold (20,145 / 19,835 ms) y la admisión ordinaria del Host (intervalos de 38,750 / 40,885 ms). Cero mutation-hold no acredita cumplir 60 FPS. La inspección preparada ya cede; bytes, operaciones y referencias ordinarios siguen síncronos y requieren atribución y corrección. El agente de corrección conserva ambos casos; resolverlos y contrastarlos antes de ampliar Idle ordinario 17→21/22 e interrupciones Task/Home. Pérdida real de dispositivo y demás integración pendientes. A6/A/B/C abiertos, D no iniciado, f-R3 seguro.

Continuación A2/A4/e-R3/f-R4: [Home desde Idle con propuesta pendiente](native-idle-home-pending-proposal-20261120.md). DetourCrowd leído en fuente: destino semántico sobre el mismo cuerpo, ticket ajeno intacto y sucesor propio obsoleto; conserva guards de Game/preview/transacción, sin dependencia/reloj/cola nuevos.22casos nuevos,107dirigidos,5061/5062 en385archivos/una omisión histórica y build nuevos.Stand/pthread canónicos recompilados,ABI749/770 igual;9054inputs congelados,732validación/1002ejecución/64nativos coherentes,16ajenos/38A5 exactos. Solo componente nativo/control/puertos/GPU simulada; sin nueva aceptación GPU física ni productorIdle habilitado. Relevo causal49,415ms abierto:50ms es diagnóstico, no fluidez. [Operaciones](MIGRATION-OPERATIONS.md) fija reparto: implementador detecta, agente de corrección investiga/corrige, integración contrasta antes de ampliar dependencia. Siguiente resolver relevo causal y después productorIdle17→21/22/interrupciones; pérdida real de dispositivo y demás integración pendientes. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4 (commits6df182f5f/b946c9477/567529303): [recepción y preparación incremental del consumidor GPU](native-resource-correction-20261120.md), con [traspaso reproducible](native-resource-correction-handoff-20261120.md). Ocho créditos de despacho en el FIFO, transferencias privadas, regiones nativas512, COW con snapshots fijados y reutilización de referencias propias validadas; permisos y fences siguen vigentes. Primer uso de copia RGBA8/sRGB antes de READY, coste inicial115,775ms explícito. Selección5036/5037 en384 archivos/una omisión histórica y build; guard terminal posterior458/458, otro build y GPU sobre fuentes finales. Vertical completa, picking y drain; ocho comparaciones de píxeles exactas. Historia final2443 muestras,0 intervalos>50ms,máximo49,415ms a30Hz observado;50ms es diagnóstico, no aceptación de fluidez ni prueba de cumplir plazos de presentación.9053inputs congelados,64nativos sin reconstruir,16ajenos/38A5 exactos. Recuperación incremental sana3.123 ya entregada; pérdida real de dispositivo pendiente. Siguiente Idle ordinario desde17 e interrupciones Task/Home. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación parcial A4: [inspección incremental dentro del paquete](native-preparation-packet-slices-20261120.md). Babylon/Detour leídos en fuente; bytes, comandos y referencias ceden por el presupuesto/FIFO existentes, sin dependencia/ABI nuevos. Cancelación conserva uploads y no espera al scheduler;7 casos nuevos,43 dirigidos,5013/5014 en380 archivos/una omisión y build nuevos. GPU de referencia/posterior completan recorrido y drain, pero continúan microtareas19.650ms, handlers de control y gaps hasta93ms: no mejora global ni cadencia aceptada. Relojes/snapshots/uploads aún síncronos, siguiente pendiente antes de productorIdle; pérdida real de dispositivo abierta.719/998/64 entradas,16 ajenos/38 A5 exactos. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4/A7/e-R3/f-R4: [admisión y selección de Idle adquirido](native-post-settlement-idle-consumer-20261120.md). Conserva cuerpo/actor/geometría y reloj presentado17→21/22; prueba nativa exacta antes de dibujo, fase Idle retenida hasta WATCH y fuente Farm23 consultable durante candidata21.20 casos nuevos,44 dirigidos,5006/5007 en379 archivos/una omisión y build nuevos. Fuentes Godot/Detour/Three leídas; sin dependencia/ABI/Host nuevos. ProductorIdle aún desactivado. Integra commits externos de [recuperación automática](native-incremental-auto-recovery-handoff-20261120.md) y [auditoría](frame-stutter-architecture-audit-20261120.md). Siguiente acotar preparación CPU monolítica antes de ampliar productor; pérdida real de dispositivo pendiente. 718/998/64 entradas,16 ajenos/38 A5 exactos; A6/A/B/C/cadencia abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4/e-R3/f-R4: [origen Idle desde liquidación17](native-post-settlement-idle-source-20261120.md). Godot/Detour leídos en código; mismo cuerpo adquirido para21 o acercamiento22, sin20/REST/Task ficticios ni dependencia/reloj/dueño nuevos. Cuatro exports aditivos y dos WASM canónicos nuevos;30 casos nuevos,95 dirigidos,4969/4970 en373 archivos/una omisión y build nuevos.707 inputs/998 ejecución/64 nativos/16 ajenos/38 A5 exactos. Solo componente nativo: siguiente consumidor gráfico/control, productor ordinario e interrupciones antes de GPU. Cadencia/3.123/A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4/A7/e-R3/f-R4: [segunda tarea ordinaria y selección retenida](native-post-settlement-next-task-20261120.md). Detour/Three leídos en código; rollback/reactivación del participante adquirido para consultar su imagen anterior, sin reloj ficticio/dependencia/escena nueva.7 casos nuevos,37 dirigidos,4939/4940 en372 archivos/una omisión y build nuevos. Cuatro perfiles adquieren otra Task14 sobre cuerpo2, control liquidación, IDs/rig/banco/drenaje y9 imágenes; consulta conserva incomplete y no acepta acciones. Piloto reutilizado por hashes.705 inputs/998 ejecución/64 nativos intactos/16 ajenos/38 A5 exactos. Siguiente Idle autónomo desde liquidación y cobertura restante; cadencia/3.123/A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4/e-R3/f-R4: [liquidación → Home → ausencia ordinarias](native-post-settlement-home-20261120.md). Godot/Detour/Comlink leídos en fuente; parada12 existente, Home desde WALK terminal sobre el mismo cuerpo y adopción del endpoint acreditado, sin dependencia/ABI/dueño/reloj nuevos.52 casos nuevos,275 dirigidos finales,4932/4933 en371 archivos/una omisión y build nuevos; standalone/pthread recompilados. Cuatro perfiles retiran ambos actores mediante Home20; control liquidación, IDs invariantes/picking/drain y13 capturas revisadas; intervalo amplio máximo469,900ms sin atribución.703 inputs/998 ejecución/64 nativos/16 ajenos/38 A5 exactos. Siguiente tarea/disponibilidad y cobertura global; cadencia/3.123/A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A3/A4/e-R3/f-R4: [primer uso GPU antes de READY](native-prepared-first-use-20261120.md). Adapta código real Drei/Three/Babylon: solo dibujos fríos en attachments privados, entradas nativas reutilizadas, fence/validación y retirada antes de READY; sin dependencia/ABI/dueño/reloj nuevos.29 casos nuevos,187 dirigidos,4880/4881 en367 archivos/una omisión y build nuevos. Cuatro cohortes hasta liquidación/Idle y control Task:576/585 IDs/refs2/picking/drain, cinco capturas revisadas. Cadencia no aceptada,3.123 abierto.698 inputs/998 ejecución/64 nativos/16 ajenos/38 A5 exactos. Siguiente continuidad/tarea/Home; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A3/A4/e-R3/f-R4: [identidad y tiempos de pipelines](native-pipeline-gap-attribution-20261120.md). Observer QA optativo conserva85 jobs/descriptor/WGSL/marcas originales; fuente Chromium/Dawn leída y revisión pública distinguida del binario Edge no localizable. Dos GPU mantienen576 IDs/refs2, entrega Idle/picking/drain;247 CPU y tres sintaxis+dos anotados frescos, suites/build heredados. Hueco193,340ms tras Carry no coincide con promesas nativas pendientes; fuente confirma pases de dibujo retenidos hasta commit. Siguiente verificar primer uso GPU/sincronización antes de corregir, y continuidad/Home.696 inputs/997 ejecución/64 nativos/16 ajenos/38 A5 exactos. Cadencia/3.123 abiertos,A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [entrega ordinaria Carry16 → liquidación17 → Idle](native-ordinary-delivery-settlement-20261120.md). Misma contratación/autoridad/cuerpo2/Surface/draw; READY real retenido, ingreso único y caja sin portador solo tras commit. Cuatro perfiles, control Carry y traza adicional; IDs/rigs/banco compartido conservados, picking/drain reales. Dawn/Flecs leídos en fuente; soloQA. 106 CPU y seis sintaxis frescas; suites/build heredados.695 inputs/997 ejecución/64 nativos/16 ajenos/38 A5 exactos. Cadencia y caso global3.123 abiertos; máximo amplio264.325ms sin atribución causal. Siguiente tarea/continuidad/Home. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [productor ordinario Harvest15 → Carry16](native-ordinary-harvest-carry-20261120.md). Misma autoridad/cuerpo2/Surface/draw, READY real retenido, retirada atómica de cultivo/tarea y caja portada; sin cambios de producto. Cuatro perfiles conservan576/585 IDs y banco refs2, picking tras cosecha y drenaje reales; control Task14 válido.65 CPU y seis sintaxis nuevos; suites/build completos heredados.694 inputs/997 ejecución/64 nativos/16 ajenos/38 A5 exactos. Cero fábricas en bloqueo READY y17 posteriores, no mínimo exclusivo. Historial amplio182,920–334,100ms: cadencia y caso global3.123 abiertos. Siguiente: entrega17 y continuidad/Home. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Corrección de auditoría A7: [prioridad compartida de cultivos](native-crop-selection-parity-20261120.md). WorldScene.pick también superpone los volúmenes de cultivo a las mallas; la observación anterior no acredita un defecto exclusivo de migración. Se descarta y retira el candidato de triángulos que cambiaba esa política, aunque pasaba sus pruebas. Producto y harnesses restaurados por bytes a755812f61; nueva regresión de paridad13/13 y dos sintaxis. Suites/build completos heredados, no nuevos.693 inputs/64 nativos/16 ajenos/38 A5 exactos. Siguiente pendiente real: productor ordinario Harvest15 → Carry16 → entrega17/Home. A6/A/B/C y cadencia abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4/e-R3/f-R4: [TaskAction conserva su publicación](native-task-action-publication-hold-20261120.md). Corrige fallo GPU real Task14 → Harvest15 mediante el hold existente hasta dibujo/adopción; fuente Chromium contrastada, sin dependencia/ABI/reloj nuevos. Dos perfiles jóvenes y control pasan con585 IDs y banco refs2;147 dirigidas,4838/4839 en365 archivos/una omisión y build nuevos. OlderFemale/Male adquieren Action pero fallan picking: caja de cultivo sobrescribe malla real; fuente Three leída y defecto abierto como siguiente punto. Nueva ventana167,650ms pese a cero fábricas READY; no aceptación de cadencia ni del caso global3.123.691 inputs/64 nativos/16 ajenos/38 A5 exactos. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4/e-R3/f-R4: [TaskStart conserva su publicación](native-task-start-publication-hold-20261120.md). Corrige fallo GPU real Farm READY → tarea: Task14 usa el hold existente hasta dibujo/adopción, sin eludir secuencia/paquete/frontera. Chromium/Detour/Three leídos en fuente; sin dependencia/dueño/cola/reloj/ABI nuevos. Dos GPU conservan585 IDs y banco compartido refs1→2→2; Farm obsoleta antes/después no se dibuja. Control Home575 IDs; tres bloqueos54 dibujos cada caso, picking/rig adquirido/drain reales.22+26 dirigidas, regresión4838/4839/365/una omisión y build nuevos; seis sintaxis,690 inputs/64 nativos/16 ajenos/38 A5 exactos. Costes/VFX/3.123/cohortes/fallos/cadencia pendientes;168ms/50.71ms abiertos. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación A2/A4/e-R3/f-R4: [diagnóstico de huecos Farm](native-frame-gap-diagnostics-20261120.md). Fuente Chromium fijada y trazado CDP existente adaptado, solo QA: tres GPU funcionales conservan575 IDs y54 dibujos/RAF por bloqueo1.8s. Otra ventana registra50.710ms con copia de imagen17.067ms coincidente; no explica por sí sola el intervalo ni los168ms históricos. Dos capturas sin indicador de pérdida se preservan; la versión final guarda/valida dataLossOccurred=false. Dos sintaxis,689 inputs/64 nativos/16 ajenos/38 A5 exactos; suites/build heredados. Recuperación WALK retenida y main pausado ya comprobados, no repetirlos como pendientes; cobertura global3.123/cohortes/fallos/VFX/cadencia abiertos. A6/A/B/C abiertos,D no iniciado,f-R3 seguro.



Continuación e-R3/f-R4: [Cancelación de alta preparada](native-farm-birth-cancellation-20261120.md). Sin cambios de producto: respuesta Farm READY real reenviada antes/después de Home no adquiere23;13→19/18→20 conserva cuerpo2 y compañero. Comlink/Three leídos en fuente, sin dependencia/protocolo nuevos. Tres CPU nuevos y20 dirigidos pasan, cinco sintaxis; dos cancelaciones GPU conservan578/575 IDs,54 dibujos y reloj1.70–1.72s en cada bloqueo1.8s, picking/ausencia/drenaje reales. Control funcional pasa pero registra tres huecos hasta168ms: cadencia NO aceptada, atribución pendiente.688 inputs/64 nativos/16 ajenos/38 A5 exactos; regresión/build c01 heredados. Lotes/perfil compartido/fallos/cierre GPU/recuperación3.123 y demás ciclo abiertos; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Continuaciones de contratados nativos](native-farm-newborn-continuations-20261120.md). Roster acepta ausencia de caché JS de camino en23→21/22/Home/Task y conserva rechazo de conflictos/comprobantes físicos; sin campos ficticios/ABI/dependencias. Detour/Three leídos en fuente.26 casos nuevos,196 dirigidos, regresión4833/4834/364 con una omisión y build124.459s; seis sintaxis. Dos lotes GPU (mismo/perfil nuevo) adquieren cuerpos2/3 y primero22;575 IDs conservados, geometría0/18 buffers nuevos vivos,108 dibujos por bloqueo3.6s; control individual pasa. QA usa coalescencia ordinaria, cola máxima1; dos recursos tardíos sin atribución y costes/VFX pendientes, no cadencia.686 inputs/64 nativos/16 ajenos/38 A5 exactos. Destino ocupado, cancelación/fallos/recuperación3.123 y demás ciclo abiertos; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Altas Farm Worker/Surface reales](native-farm-birth-worker-surface-20261120.md). Cuatro perfiles y una pasada sin capturas: autoridad Worker, contratación pagada, productor/puertos/Surface originales y GPU NVIDIA;575 IDs invariantes conservados, mismo perfil comparte26 buffers vivos, picking y drenaje reales. Dos bloqueos del preparador de1.8s mantienen54 dibujos cada uno; fuente sigue independiente. Tras READY quedan0/0/4/14/8 recursos de huellas, no cero asignaciones ni aceptación de cadencia (~33ms). Three r180 leído en fuente; solo cuatro QA, sin cambios de producto/dependencias. Tres sintaxis+inline propio y309 scripts rastreados;646 inputs previos/64 nativos/16 ajenos/38 A5 exactos, regresión/build heredados. Siguiente altas concurrentes/cancelación/fallos y demás ciclo; recuperación3.123 sigue abierta,A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Altas Farm en el registro existente](native-farm-birth-admission-20261119.md). Contratación diaria/adicional declara13 y admite solo cuerpos nuevos; bloqueo físico conserva fuente y compañeros, con reintento por revisiones existentes y sin trabajo de admisión tras terminar las altas. Home19 sin cuerpo y Task14 directo conservan pose; verifica dueño/generación de slot antes de transferir. EnTT/Flecs leídos, sin dependencia/registro/cola/reloj nuevos.17 casos nuevos,30 dirigidos, selección4807/4808/362, una omisión,8 sintaxis/build56.157s; standalone/pthread canónicos.646 inputs/64 nativos probados/16 ajenos/38 A5 exactos. Sin nueva GPU/cadencia ni cierre del caso3.123. Siguiente Worker/Surface, reutilización gráfica y demás lotes/recuperación; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Pose de nacimiento propia](native-worker-birth-pose-20261119.md). Game inicializa orientación/fases exclusivamente al crear contratados; no rellena ni altera poses previas. EnTT/Flecs leídos en fuente, sin dependencia/registro/reloj/cola nuevos. Siete casos nuevos; selección48/48, dos sintaxis y build WebGPU/Worker46.17s. Cuatro perfiles declaran Farm real sin yaw aportado y conservan compañero/época; bind explícito de fuente, no alta ordinaria/GPU.64 inputs nativos/16 ajenos/38 A5 intactos. Siguiente admisión incremental, entradas bloqueadas e independencia de lotes; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Farm restaurada en autoridad ordinaria](native-farm-restored-authority-20261119.md). Registro/bind/productor existentes admiten13/23/24 frío;41 nuevos cubren23→21/22→21, parada24→Task/Home, expiración/cierre/fallo/terreno/cohort mixto. Corrige opción Gate, publicación viva vencida y watermark actual omitido15→17; conserva guardas y save frío estricto, sin nuevo dueño/cola/reloj/ABI/dependencia. Detour leído en fuente. Selección 4783/4784/360, una omisión, once sintaxis/build 60.114s.644 inputs/64 nativos sin cambios/16 ajenos/38 A5 exactos. GPU5c heredada, no nueva aceptación de cohort/cadencia. Siguiente nacimientos/admisión incremental/lotes e integración Worker/Surface y demás pendientes; tres exclusiones históricas abiertas,A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Farm terminal en productor](native-farm-terminal-production-20261119.md). Fuente/ancla terminal existente selecciona21 o22→21; tarea/Home/hechos pendientes invalidan hasta el commit por callback causal, sin dueño/cola/reloj/dependencia nuevos. Godot leído en fuente;30 nuevos pasan, selección 2090/2090/122 sin omisiones, seis sintaxis/build 55.771s. Dos GPU NVIDIA:652/653 IDs residentes, tres relevos con 1 textura cada uno, 0 geometrías/shaders duplicados,98/70/98 preparados y0 tras READY; picking/adopción/drain, no productor de SimulationAuthority/cadencia.642 inputs/64 nativos intactos/16 ajenos/38 A5 exactos. Siguiente cohort Farm restaurado; nacimientos/lotes y demás integración pendientes. Tres exclusiones históricas abiertas; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [inicio Farm en productor](native-farm-initial-production-20261119.md). Farm13 selecciona su operación preparada23 con petición real y urgencia en la identidad; cancelación y guardas existentes, sin dueño/cola/reloj/dependencia nuevos. Detour leído en fuente. Baseline final5/16→16/16; selección relevante 1241/1241/64 archivos sin omisiones, dos sintaxis y build 57.361s. 640 inputs/64 nativos sin cambios/16 ajenos/38 A5 exactos; sin nueva GPU ni aceptación de cadencia. Siguiente sucesor terminal21/22 y ciclo completo antes de abrir roster Farm. Nacimientos/cohortes y demás integración pendientes; tres exclusiones históricas abiertas, A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Home desde Farm13 pendiente](native-farm-pending-home-20261119.md). Requisito del ciclo completo detectado antes de abrir roster: día/hora retargetean la intención13 a19 y esperan18, mismo cuerpo/fases o declaración sin cuerpo; cancela solo su23 pendiente. Godot y patrón Stroll existentes leídos; sin dependencia/cola/reloj/dueño nuevos.68 nuevos y19 contratos pasan; selección 4696/4697 en 357 archivos, una omisión,13 sintaxis/build 63.428s. GPU conserva571IDs,0 geometrías/daños/shaders duplicados,1 trayectoria+1 Idle de primera demanda con propietario/hash verificados;100 preparados/0 después de READY,picking/adopción/drain. Rechazo sin atribución archivado; anotaciones soloQA. 639 inputs/64nativos/16ajenos exactos,A5externo preservado. Siguiente inicialFarm/Idleterminal/productor antes de roster; nacimientos/cohortes y demás integración/cadencia pendientes. Tres exclusiones históricas abiertas; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Farm preparada tras parada24](native-farm-held-continuation-20261119.md). Resuelve tarea retirada después de24: mismo cuerpo/slot/intención, fuente plana acotada y adquisición23; Task/Home pueden invalidar durante preparación. Reanudación genérica Farm cerrada. Detour leído en fuente; sin dependencia/cola/reloj/dueño nuevos.75 nuevos pasan; selección 4628/4629 en 353 archivos, una omisión,16 sintaxis/build 57.251s. GPU componente645 IDs retenidos,1 textura de movimiento,70 preparados/0 después de READY, picking/adopción/drain y0 errores; no aceptación de productor ordinario/cadencia.633 inputs/64 nativos/16 ajenos exactos;38paths A5 adoptados como base externa38012c437, evidencia separada. Siguiente preparación inicialFarm yIdle terminal/productor/roster; nacimientos/lotes y demás integración pendientes. Tres exclusiones históricas abiertas; A6/A/B/C abiertos,D no iniciado,f-R3 seguro.


Continuación e-R3/f-R4: [Farm móvil en Game y parada preparada](native-farm-moving-game-20261119.md). Caché/reloj/cuerpo nativos; lote elegido permanece sin asignar hasta Farm24 y replantea a Task6/14, contrato prioriza24→19/18. Detour leído en fuente; disponibilidad física separada como Stroll, sin dueño/cola/reloj/dependencia nuevos. Control previo 2/44; 50 nuevos,133 dirigidos y 300 contratos pasan; selección final 4553/4554 en 348 archivos, una omisión, 17 sintaxis y build producto 59.231 s. GPU componente conserva 649 IDs, 70 preparados/0 después de READY; no aceptación de productor ni cadencia. 628 inputs/64 nativos/16 ajenos exactos. Reproducer: tarea retirada DESPUÉS de24 deja cuerpo retenido sin sucesor; siguiente resolver continuación preparada antes de abrir roster Farm ordinario. Lote indivisible/nacimientos y demás integración pendientes. Tres exclusiones históricas abiertas; A6/A/B/C abiertos, D no iniciado y f-R3 seguro.


Continuación A5/e-R3/f-R4: [Farm23 terminada en Game](native-farm-terminal-game-20261119.md). El extremo nativo real conserva cuerpo/fases/RNG y arriving; reclama Task6/14 o prioriza Home19/18 al vencer contrato, y espera adquisición real de Idle21. Ruta móvil/fuente retirada/centro cambiado siguen cerrados antes del tiempo. Godot/Three/Babylon leídos en fuente; cuatro controles A5 demuestran que alias de atributos destruye buffers ajenos y causa recreaciones: se conservan vidas independientes, sin gestor/dependencia nuevos. Baseline 3 pases y 48 fallos →51/51; ocho expectativas terminales antiguas actualizadas, 14/14 de movimiento y selección final 4503/4504/347, una omisión; build producto 62.013 s y tres sintaxis. 627 inputs/64 nativos/16 ajenos exactos; dos WASM reconstruidos, JS pthread/worker iguales. Pendientes Farm móvil/parada24/productor ordinario, nacimientos y demás integración/cadencia. Tres exclusiones históricas abiertas; A6/A/B/C abiertos, D no iniciado, f-R3 seguro.


Continuación A4/A5: [reutilización pausada en main](main-retained-resource-reuse-20261119.md). Control sin relevo identifica creación durante entrada regional: 14→51→87 de 173 chunks y pilas reales de fuentes no residentes/pares lejanos. Con demanda satisfecha, dos ventanas de control y dos relevos conservan 26666 recursos, 907 compilaciones y 15423 referencias de atributos: cero fábricas/forks nuevos, mismos actores/instancias/cliente/canvas/binding, ACK y cierre real. Solo dos QA; dos sintaxis, positivo+19 negativos main y positivo+17 nativos; 626 inputs/64 nativos/16 ajenos exactos. Three y propietarios far leídos; sin arquitectura/dependencia/dueño nuevos. CPU/build de 42cf99cdd HEREDADOS. Acredita reutilización caliente de esta partida pausada, no minimalidad/coste inicial ni cadencia. Siguiente A5 auditar copias de geometría y vida compartida; entrada nativa/nacimientos, cohort fallido y demás integración pendientes. Tres exclusiones previas abiertas; A6/A/B/C abiertos, D no iniciado y f-R3 seguro.


Continuación A4/A5/e-R3/f-R4: [conexión nativa en el arranque](native-resource-startup-20261119.md). Main conecta el endpoint existente tras control y espera ACK antes del reloj temprano; cambio de partida/error cierra por los dueños existentes, sin protocolo/dependencia/dueño nuevos. Comlink leído en fuente. Pasan 951 dirigidas/69, cinco sintaxis, dos builds y cobertura única seleccionada 4452/4453 con una omisión, completando doce casos WASM inicialmente omitidos; 625 inputs/64 nativos/16 ajenos exactos. Dos GPU WALK conservan 1355 datos/259 bindings, picking/drain y atribución; la UI real completa un handshake, dos relevos con mismo cliente/canvas/binding y cierre. UI solo funcional: recursos 1768→1945→2477 y compiles 44→45→62 aún sin atribuir; NO aceptación de reutilización/cadencia. Siguiente atribuir/corregir ese crecimiento antes de cerrar main; entrada nativa ordinaria/nacimientos, cohort fallido, pausa, VFX y plataformas pendientes. Tres exclusiones previas abiertas; A6/A/B/C abiertos, D no iniciado, f-R3 seguridad conservada.


Continuación A4/A5/e-R3/f-R4: [propiedad de recursos retenidos](native-retained-resource-owners-20261119.md). Dos casos NVIDIA finales conservan 1355 datos/259 bindings y los seis dueños, con checkpoint/ACK, picking, imagen y drain reales. Las ocho versiones por caso tienen escritor nativo vivo sobre la entrada exacta; pausa 0 bytes distintos, movimiento 4. Se atribuyen 1/1 y 101/101 fábricas a contexto existente y primera demanda VFX/profundidad; no se acepta minimalidad ni coste/cadencia. Three Renderer/NodeLibrary/RenderTarget/Texture leídos, UUID de textura real y 17 negativos más positivo; solo tres QA, sin producto/dependencias/dueños nuevos. Tres sintaxis/623 inputs (620 previos intactos)/64 nativos/16 ajenos exactos; regresión/build de 29bb3950a y contraejemplo de 4f92971de HEREDADOS. Siguiente conexión ordinaria de recursos en main; cohort fallido, pausa, autonomía VFX, cadencia/plataformas y tres exclusiones previas abiertos. A6/A/B/C abiertos, D no iniciado; f-R3 conserva seguridad.


Continuación A4/e-R3/f-R4: [aislamiento de uniformes frente al reloj anterior](native-uniform-writer-isolation-20261119.md). Nueva prueba conserva snapshot 7 mientras el fotograma anterior avanza a8. Producción 6/6; control negativo con oráculo de bytes nativos actuales: 5 pases/1 fallo, 8 vs 7, esperado: la igualdad instantánea no acredita seguridad frente a escritores futuros. Babylon UniformBuffer leído; solo cambia un test, sin modificación de producto, dependencia, reloj, caché o dueño nuevos. Una sintaxis/621 inputs (620 intactos)/64 nativos/16 ajenos exactos; 938 dirigidas, 4441/4442 seleccionadas y build de 57.081 s HEREDADOS de 29bb3950a; hardware funcional HEREDADO de a11a16ce1, sin nueva GPU/cadencia. No demuestra minimalidad de cada copia pausada; pendientes cualificación de versiones y atribución de huella antes de aceptar recursos. A6/A/B/C abiertos, D no iniciado; f-R3 conserva cierre de seguridad y las tres exclusiones previas siguen abiertas.


Continuación A4/e-R3/f-R4: [testigo GPU de recursos retenidos](native-retained-resource-witness-20261119.md). Dos casos hardware NVIDIA/Turing completan adquisición WALK, checkpoint/ACK, mismo dueño/autoridad, frame nuevo, picking, imagen y drenaje con fuente activa. Retienen1355 datos y259 bindings del fotograma. La observación exacta demuestra8 copias de0 bytes en pausa y8 de4 bytes en movimiento; pausa sigue rechazada y las fábricas nuevas coincidentes con la primera huella requieren atribución por dueño. functionalOk no equivale a aceptación: ambos criterios estrictos terminan rechazados. Babylon leído en fuente; solo dos QA, sin cambios de producto, dependencia, reloj ni dueño nuevos. Dos sintaxis/621 inputs/64 nativos/16 ajenos exactos;938 dirigidas y4441/4442 seleccionadas con una omisión/build de 57.081 s HEREDADOS de 29bb3950a. Main/consumidor-cohort fallido/pérdida de dispositivo/cadencia/plataformas, coste de pausa y tres fallos previos abiertos. A6/A/B/C abiertos,D no iniciado;f-R3 conserva cierre de seguridad.


Continuación A4/e-R3/f-R4: [propiedad de materiales en locomoción nativa](native-finite-material-ownership-20261119.md). El camino finito adapta el bloqueo motionPreparing ya existente de Idle: rechaza otro dueño, conserva los materiales durante la espera y libera solo su slot en cancelación/finalización/error; la admisión histórica tardía comprueba nativePending. Three r180 compileAsync oficial leído y método contrastado con el instalado; guardas de propiedad intactos, espera la promesa histórica existente antes de tomar sus materiales; sin dependencia, cola, reloj, dueño ni reintento nuevos. Baseline 11 pases/3 fallos → 14/14; 938 dirigidas/67 y 4441/4442 seleccionadas/345/1 omisión; cinco sintaxis/build 57.08 s; 621 inputs, 64 nativos y 16 ajenos exactos. GPU final diagnóstica, sin cierre de recuperación ni prueba estadística de la carrera. Pendientes versiones de presentación/residencia, picking/imagen/drain/caso móvil y recursos ordinarios en main; coste de pausa y tres fallos previos abiertos. A6/A/B/C abiertos, D no iniciado; f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [admisión nativa y escrituras retenidas](native-active-retained-recovery-20261119.md). El ensayo con autoridad C++ y Workers reales corrige el preflight antes de adoptar terreno y la captura histórica iniciada después de una admisión asíncrona; el siguiente comando publica esa frontera y retoma después el validador estricto. El consumidor omite escrituras uniformes idénticas solo cuando su shadow acredita los bytes; conserva protección para parches de reloj/cámara, GPU y staging. Node/Godot/Three leídos en código y adaptados sin dependencia, cola, reloj ni dueño nuevos. Baseline 8 pases/6 fallos → 14/14; 924 dirigidas/66, 4437/4438 seleccionadas/345/1 omisión, diez sintaxis/build 61.02 s; 621 inputs, 64 nativos y 16 ajenos intactos. GPU final diagnóstica rechazada; no acepta recuperación completa ni cero recursos/tirones. Pendientes atribución de versiones, residencia, material intermitente, caso móvil/picking/drain y recursos ordinarios en main; tres fallos previos y coste de pausa abiertos. A6/A/B/C abiertos, D no iniciado; f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [fallo terminal de barrera con productor suspendido](native-quiescence-failure-20261119.md). El diagnóstico real detectó suspensión con fault nulo y registro RPC eliminado tras fallar el drenaje gráfico. Fuente conserva ahora el recibo real en su registro sin resolver hasta disposición y usa el fallo nativo terminal existente; host/Window cierran sus dueños. Sin productor, el error sigue recuperable y la sustitución real del puerto permite nueva suspensión nula y reanudación. Código NATS Go inspeccionado/adaptado sin dependencia, cola, reloj ni dueño nuevos. Baseline final 18 pasan/3 fallan → 43/43 iniciales; 915 dirigidas/64, 4428/4429 seleccionadas/343/una omisión, tres sintaxis/build 56.28 s; 616 entradas, 64 nativos y 16 ajenos intactos. Cadena de producción/autoridad C++ reales con adaptadores; sin GPU hardware nueva. No habilita recuperación de consumidor/cohort fallido ni recursos ordinarios en main; coste de pausa y tres fallos previos abiertos. A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [checkpoint confirmado antes del relevo nativo](native-recovery-checkpoint-20261119.md). Las sesiones con recursos conectados suspenden al productor, esperan la barrera y un checkpoint de comando normal posterior a la fuente con ACK antes de separar el canal. Mantienen suspensión en replay/reintento/activación; cancelación/vencimiento correlacionados drenan y liberan sin reactivar por ACK tardío. Barrera espera callbacks cancelados; endpoint cerrado bloquea preflight hasta terminar; fallo de limpieza no acredita drenaje. Código Redis/JSONRPC/Node inspeccionado y adaptado sin dependencia, cola, reloj ni dueño nuevos. Baseline 23 pasan/27 fallan → 110/110 iniciales; 912 dirigidas/64, 4425/4426 seleccionadas/343/una omisión, ocho sintaxis/build 60.96 s; 616 entradas, 64 nativos y 16 ajenos intactos. Autoridad C++/host/runtime reales con adaptadores, sin GPU hardware/cadencia nueva. Faltan recursos ordinarios en main y consumidor/cohort ya fallido; coste de pausa y tres fallos previos abiertos. A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [secuencia fuente de una suspensión nativa](native-publication-floor-20261119.md). El RPC existente puede devolver, solo si se solicita, el contador de publicación real tras productor/barrera de recursos; el cliente lo contrasta con los comandos enviados/confirmados y conserva el recibo local. Nulo no libera la suspensión ni crea un productor. Código Redis inspeccionado y patrón de posición existente adaptado sin dependencia, contador, reloj, cola ni dueño nuevos. Baseline 16 previos pasan/17 nuevos fallan → 67/67 iniciales; 887 dirigidas/63, 4400/4401 seleccionadas/342/una omisión, siete sintaxis/build 60.70 s; 614 entradas, 64 nativos y 16 ajenos intactos. Módulos de producción/autoridad C++ reales con adaptadores; sin GPU hardware ni cadencia nueva. Falta exigir checkpoint posterior/ACK antes de separar canal en markVisualLost, integrar vida de suspensión y recursos ordinarios/cohort fallido; coste de pausa y tres fallos previos siguen abiertos. A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [publicación nativa durante pausa](native-paused-publication-20261119.md). La autoridad excluye al productor asíncrono tanto del certificado de quietud como del ACK compacto sin cambios; el runtime normal publica el commit nativo sin snapshots adicionales. Fuente libuv inspeccionada y patrón adaptado sin dependencia, reloj, cola ni dueño nuevos. Cinco casos: baseline 1 pase/4 fallos, certificado solo 3/2 → 19/19 con controles previos; 870 dirigidas/62, 4383/4384 seleccionadas/341/una omisión, cuatro sintaxis/build 56.42 s; 613 entradas, 64 nativos y 16 ajenos intactos. Runtime/receptor/autoridad C++ reales con adaptadores de cliente, temporizador y GPU; sin GPU hardware ni cadencia nueva. Pausa conserva tiempo lógico y un solo snapshot inicial; el coste de las publicaciones completas nativas queda sin aceptar. Pendientes coordinación del checkpoint/relevo y recursos en main/cohort fallido; tres fallos anteriores heredados abiertos. A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [confirmación del endpoint de recursos nativos](native-resource-flush-20261119.md). La suspensión remota espera una barrera por el mismo puerto tras el commit; los proxies vacíos no acreditan aplicación remota. Receptor y preflight retenido rechazan callbacks de preparación/actualización aún activos tras cancelar; un commit fallido no puede certificarse después. Código NATS Go/servidor inspeccionado y patrón adaptado sin dependencia, cola ni dueño nuevos. 18 casos nuevos: baseline 23 anteriores pasan/18 nuevos fallan → 66/66 iniciales; 865 dirigidas/61, 4378/4379 seleccionadas/340/una omisión, ocho sintaxis/build completo 56.62 s; 611 inputs, 64 nativos y 16 ajenos intactos. Autoridad C++ y módulos Worker de producción con adaptadores; sin GPU hardware nueva ni aceptación de cadencia. Faltan checkpoint fuente coherente sin snapshots extra, recuperación/conexión ordinaria de recursos y sustitución del cohort fallido. Tres fallos previos del host/timeline heredados y abiertos. A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [suspensión nativa por el protocolo Worker](native-production-lifecycle-20261119.md). La barrera del productor atraviesa runtime, host, cliente y Worker autoritativo con los IDs RPC existentes; su recibo real permanece local. Respuestas tardías, identidades reutilizadas y reanudaciones tempranas no liberan otra suspensión; el FIFO de comandos conserva su secuencia. Código Comlink leído y patrón adaptado sin dependencia, proxy, cola, reloj ni dueño nuevos. 14 casos; baseline 0/14 → 38/38 con los 24 del productor; 847 dirigidas/60, 4360/4361 seleccionadas/339/una omisión, seis sintaxis/build completo 60.78s; 610 inputs, 64 nativos y 16 ajenos intactos. Módulos de producción y autoridad C++ reales con adaptadores de creación/envío y cola GPU de prueba; sin hardware GPU nuevo. Faltan integrar recuperación/checkpoint sin snapshots extra, ACK gráfico final y conexión de recursos en main. Tres fallos previos del host/timeline heredados y abiertos. A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [frontera estable del productor nativo](native-production-quiescence-20261119.md). El productor existente bloquea nuevos despachos y espera su operación real antes de devolver un recibo local inmutable; solo ese recibo resuelto puede reanudarlo. Comandos siguen invalidando fuentes obsoletas; fallos/disposición y cohortes no soportadas siguen protegidos. Código PhysX inspeccionado y patrón adaptado, sin dependencia, reloj, cola ni propietario nuevos. Nueve casos nuevos: baseline0/9→9/9; 833 dirigidas/59 y 4346 de 4347 seleccionadas/338, una omisión; tres sintaxis/build completo 56.94s. 608 inputs, 64 nativos y 16 ajenos intactos. Autoridad C++ y puertos reales con cola GPU de prueba; sin GPU hardware nueva ni aceptación de partida/cadencia. Faltan transporte de esa suspensión, checkpoint coherente y conexión ordinaria de recursos, incluido ACK gráfico final; los tres fallos previos del host/timeline permanecen abiertos. A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.


Continuación A4/e-R3/f-R4: [recuperación retenida desde Worker y partida](native-retained-handoff-20261119.md). La partida reutiliza binding, canvas, WorldWorker, Surface y recursos válidos; espera el envío pendiente y exige ACK y frame de la nueva generación. Corrige además el inicio duplicado de hierba y la reentrada durante cierre. Se adaptan patrones de código de Redis, Babylon y Three, sin dependencias ni propietarios nuevos. Pasan 737 dirigidas/51 archivos, 4.337 de 4.338 seleccionadas/337 (una omisión), nueve sintaxis y build completo de 60,29 s; 571 inputs, 64 nativos intactos y 16 ajenos exactos. Cinco casos GPU finales NVIDIA: dos reconexiones con cero recursos, forks y compilaciones nuevos; publicaciones completas/delta y drain real; pérdida real de dispositivo y controles C++ de reconexión, readmisión y rechazo. La partida está pausada en sabana/tiempo0; los componentes nativos se informan por separado. Tres fallos previos del host/timeline permanecen abiertos. Siguen pendientes productor/cohort, paradas, relevos, cadencia y plataformas; A6/A/B/C abiertos, D no iniciado y f-R3 conserva su cierre de seguridad.

Desbloqueo A1 durante la integración A4: [consulta y voz del tutorial sobre vista confirmada](native-confirmed-tutorial-read-20261119.md). Consulta diaria sin mutar la vista inmutable; narración externa filtrada por el catálogo existente antes del protocolo estricto. Autoridad/registro/guardado conservados;sin dependencia/dueño nuevo. Baseline20pases/2fallos→22/22 y4sintaxis. Validación CPU acotada;relevo Worker/cliente/Surface/UI aún en progreso,sin aceptación GPU/cadencia ni cierre A6/A/B/C,D no iniciado.


Continuación A4/e-R3/f-R4: [attachment retenido del host](native-retained-host-20261119.md). Host de producción obtiene su handoff autoritativo y prepara checkpoint/sufijo antes del relevo de terreno; replay inicia después, conserva base original y no sustituye control nativo. Patrón Redis8.2.1 leído en código; sin dependencia/diario/dueño nuevos.12nuevas,baselines2fallos+10fallos;599dirigidas/40,4209/4210seleccionadas/328/1omisión,build49.93s/5sintaxis;556inputs/64nativos intactos/16ajenos exactos. Modo producción/autoridad Wild Engine/MessageChannel reales,con adaptadores de conexión/terreno/FX. Directo/preparado2→3sin prefijo,ACK real y completo4/delta5 tras activación. Tres controles separados antes/actual:histórico3pases/2fallos releaseCommand,timeline19/20timeout,host25s;raws íntegros. Sin GPU nueva:ceros de Surface solo HEREDADOS de a6643b56c. Siguiente WorldWorker/cliente/UI mismos binding/canvas/frame nuevo;productor/cohort/paradas/relevos/cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad cerrado.


Continuación A4/e-R3/f-R4: [reconexión de transporte retenido](native-retained-rebind-20261119.md). Mismas fachadas stream/terreno/estado/receptor/reloj y GPU; puertos/decoder nuevos, generaciones aíslan callbacks/preparaciones/créditos antiguos, replay antes de nueva negociación y snapshot completo/delta. Código Redis8.2.1 leído; sin dependencia/caché/dueño gráfico ni permiso nativo nuevos.21nuevas,baseline original1pase/20fallos;450dirigidas/30,4060/4061seleccionadas/318/1omisión,build47.08s/6sintaxis;540inputs/64nativos intactos/16ajenos exactos. Fresca→retenida fallaba por flag de negociación inicial;fuente exacta/repro1fallo/20omisiones,corregido y todo congelado. Dos controles separados ANTES/ACTUAL siguen19/20timeout y host25s;logs/retirada íntegros. CuatroGPU finales NVIDIA:9chunks/175nodos/180generaciones;rebind2/noop2/completo3/delta4 con0objetos/0forks,ACK/dibujos/control/drain reales e imagen igual;80para chunk transitorio frente1.893fresco. Solo componente,publicaciones3/4fixture/tiempo10/trabajador quieto/desierto. Siguiente host/WorldWorker/cliente/UI ordinarios;productor/cohort/paradas/relevos/cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad cerrado.


Continuación A4/e-R3/f-R4: [checkpoint en el cursor retenido](native-retained-cursor-20261119.md). Diario/replay existentes proyectan snapshot/poses/headings/terreno/tombstones/frontera fuente en el cursor actual y reproducen solo el sufijo; efectos actuales se contrastan luego en Surface, sin reemitir prefijo ni cambiar base original. Código Redis8.2.1 inspeccionado; sin dependencia/diario/dueño nuevos.23 nuevas;baseline4módulos anteriores2negativos/21fallos,422dirigidas/27,4032/4033seleccionadas/315/1omisión,build49.95s;536inputs/64nativos intactos/16ajenos exactos. Productor de revisiones/decoder/eventos Game/puertos/receptor de estado reales prueban3→6 y datos actor conservados; geometría/descriptores son fixtures,ningún permiso GPU nuevo. Primera regresión903pases parcial retirada por fixture unchanged incompleto;final congelado y raws íntegros. Sin GPU nueva:80frente1.893/noop0 solo HEREDADOS de2fdd772a9. Siguiente handoff host/WorldWorker/cliente/UI con canales coherentes y GPU retenida;productor/cohort/paradas/relevos/cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad cerrado.


Continuación A4/e-R3/f-R4: [recuperación retenida en Surface](native-retained-surface-recovery-20261119.md). Checkpoint completo/replay/admisión nativa real conservan renderer/dispositivo/escena/actor y9chunks/175nodos/180generaciones. React19.2/fast-deep-equal3.1.3/Three180 leídos en código; igualdad/revalidación de efectos sin restaurarlos y prueba real de escena reutilizada mientras válida, sin dependencia/dueño nuevos. Baseline13pases/7fallos→20/20 con7 nuevas,9/9 suplemento VFX real;344dirigidas/23,3954/3955seleccionadas/311/1omisión,build48.72s. Solo2QA posteriores;344+9/sintaxis/cuatroGPU secuenciales repetidos,producción exacta,526+4/64nativos intactos/16ajenos exactos. NVIDIA80objetos por chunk transitorio frente1.893fresco;59uniformes/65bindings COW,0forks vértices/texturas;noop0lógicos/0nativos,material0→1readmite,negativo semántico rechaza,drain real. Capturas58.104píxeles/2.316zona actor/control vacío rechazado; falso diagnóstico visual corregido por PNG idénticos,raws íntegros. Siguiente handoff ordinario WorldWorker/cliente/UI/productor;cadencia/plataforma/productor/cohort/paradas/relevos y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad cerrado.


Continuación A4/e-R3/f-R4: [entrada a replay retenido](native-retained-replay-entry-20261119.md). Receptores/controlador existentes entran desde misma época/frontera drenada, conservan estado/decoder/IDs y vuelven al canal sin recibos duplicados; colas/entradas/propuestas/intercalado/obsolescencia rechazan. Código Redis8.2.1 inspeccionado; sin dependencia/dueño/caché nuevos. Baseline3pases/8fallos→13/13 con10 nuevas;231 dirigidas/19,3850/3851 seleccionadas/310/1omisión,build46.26s;524inputs/64nativos intactos/16ajenos exactos. Dos sondas separadas reproducen ANTES/ACTUAL19/20 timeout de negociación y host no termina25s; errores/selección íntegros, no suite universal. Sin GPU nueva;9chunks/180generaciones/79alta/noop0 solo HEREDADOS de fb99bc8b2. Siguiente conectar Surface/handoff/presentación/efectos sin duplicarlos, replay y admisión nativa final; recuperación integral1.893 heredada,productor/cohort/paradas/relevos/cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad cerrado.


Continuación A4/e-R3/f-R4: [base completa de recursos retenidos](native-retained-checkpoint-base-20261119.md). Preparador existente reconcilia checkpoint completo por clave/revisión/contenido con read sets reales; cambios/altas y bajas con tombstone fuente, misma transacción/propietarios. Investigación React19.2/Three180 en código, sin dependencias. Baseline8 fallos nuevos→11/11 con10 nuevas;219 dirigidas/10,3673/3674 seleccionadas/295/una omisión,build48,99s;503inputs/64nativos intactos/16ajenos exactos. NVIDIA final conserva9chunks/175nodos/180generaciones vivas; alta de1chunk crea79objetos+1COW uniforme/1binding,0forks de vértices/texturas; checkpoint idéntico0creaciones,todas generaciones/drain conservados,cero errores. Ocho tentativas/raws íntegros y excepciones CPU vacías/targets ya destruidos documentadas. Solo recursos: Surface no recibe frontera/reloj ni imagen nueva. Siguiente integrar estado/presentación/replay y admisión final en Surface retenida; recuperación integral1.893 heredada,productor/cohort/paradas/relevos/cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad cerrado.


Continuación A4/e-R3/f-R4: [fence de uploads retenidos no publicados](native-retained-unpublished-buffer-fence-20261119.md). Identidad nativa estable/no usada por imágenes permite upload CPU en el mismo buffer; publicados no uniformes y lotes mixtos siguen protegidos, sin descartar bytes. Código real wgpu0c978d0 inspeccionado/destrucción diferida; sin dueño/dependencia/caché nuevos. Baseline3 fallos/2 negativos→5 nuevas pasan;206 dirigidas/7,3497/3498 seleccionadas/288/una omisión/siete exclusiones,5JS+1HTML/build46,26s.491inputs/64nativos intactos/16ajenos exactos. NVIDIA: readback123/19 IDs,1 COW uniforme+1 binding/0 forks no uniformes/drain; legado18 IDs/cero forks pasa. Sonda de mundo elimina error de fence y vacía uploads pero mantiene rechazo de frontera sin propuesta admitida; no recuperación saludable aceptada. Dos404 previos identificados/favicon corregido en fixture;cinco raws GPU íntegros. Siguiente admisión válida de base retenida;último rebuild1.893 heredado,productor/cohort/paradas/relevos/cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad cerrado.



Continuación e-R3/f-R4: [recuperación incremental, baseline actual y límites](native-incremental-product-recovery-20261119.md). Recorrido histórico3.123 ahora recrea1.893 recursos con mark-lost/fresh-surface: sigue sin ser incremental. Código real Babylon8.0 reset/NodeFrame Three inspeccionado; la sonda aislada con canales vivos rechaza frontera sin propuesta admitida y fence con uploads retenidos no publicados; errores íntegros, ninguna recuperación aceptada ni guard debilitado. Dos sesiones NVIDIA, seis dibujos del baseline/cero GPU errores, PNG revisado y raw gzip;487/64intactos/16exactos,483 previas intactas, sin producción/build/WASM nuevos;201 dirigidas/3492de3493/una omisión/build49,03s anteriores solo heredados. Siguiente reproducir esos dos límites en tests y adaptar admisión de base retenida/vida de uploads tras investigar código consolidado. Productor/cohort/paradas/relevos ordinarios, cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad conserva cierre.



Continuación e-R3/f-R4: [retirada del consumidor nativo fallido](native-failed-consumer-drain-20261119.md). Fallo/retirada/disposición comparten finalización GPU real; recursos admitidos hasta disposición y recibo existente ligado a conexión, idempotente sin token solicitado ficticio. Código Dawn095e430d inspeccionado; sin dependencia/dueño/caché/reinicio. Seis fallos baseline→seis pases;201 dirigidas/7,3492/3493 seleccionadas/288/una omisión/siete exclusiones históricas,6 sintaxis, build49.03s;483/64sin cambios/16exactos. NVIDIA negativo sin plantilla21 conserva20/rechaza ciclo y retira sin timeout; positivo98/96/98/68,cero tardíos/duplicados/drain. Host fallido no se recupera; cadencia no aceptada (ventana286.585ms/3>50). Siguiente recuperación incremental3.123 y productor/cohort/paradas/relevos ordinarios;cadencia/plataforma y A6/A/B/C abiertos,D no iniciado,f-R3 seguridad conserva cierre.



Continuación e-R3/f-R4: [REST/WATCH exterior desde20 en Surface/GPU](native-initial-idle-outside-surface-20261119.md). Guardado real, autoridad nueva y20→21→22→REST21 por puertos/Host/NVIDIA: REST/WATCH timing+visual preparan98/96/98/68,cero tardíos/shaders duplicados,649/650 IDs inmutables/actor/picking/fase/drain conservados. Regresión seleccionada100/68/98/68 pasa. Investigación DetourCrowd/Renderer Three real; comparador solo normaliza material de cuatro mallas ocultas, manteniendo todas las demás identidades/guards; fallo/sonda y11 pruebas/diez negativos retenidos. Pasan27 nuevas,132 seleccionadas/7 archivos/7 sintaxis;482/64/16 exactos, solo QA/nativo intacto, sin build nuevo.16 PNG revisados y7825 muestras;5916 con frontera,0 antes de adquisición. Ventana timing49,345/50,240ms(0/1>50),visual48,585/141,020ms(0/4);global hasta219,805ms,cadencia NO aceptada. Negativo sin plantilla21 rechaza/cuerpo20 retenido, pero Host fallido/retirada timeout: recuperación abierta. Siguiente cierre/retirada fallido conservando20; recuperación incremental3.123, productor/cohort/paradas/relevos ordinarios y cadencia/plataforma pendientes. f-R3 seguridad conserva cierre;A6/A/B/C abiertos,D no iniciado.


Continuación e-R3: [actor residente del REST/WATCH exterior desde20](native-initial-idle-outside-graphics-20261118.md). Roster/actor existentes compatibles antes de cambiar producción:20→21→22→REST21 conservan actor, raíz, geometrías/índices y bancos/datos/versiones; una adquisición/cero disposiciones de bancos. Relectura de código Three r180 AnimationMixer conserva identidad/vida activa, sin mixer/caché/dependencia nuevos. Pasan36 nuevas (16 cadenas normal/pthread/cuatro perfiles/REST/WATCH, negativos, retiming, color/sombra y picking),141 dirigidas/5 archivos;478/64/16 exactos,476 inputs previos idénticos. GLB/terreno/nativo/TSL reales; renderer/admisión/reloj dobles. Regresión3392/3393 y build46,32 s anteriores solo heredados; sin GPU nueva ni IDs físicos de asignación. Siguiente Surface/puertos/Host/GPU del20 exterior; productor/cohort/paradas/relevos ordinarios, cierre fallido, recuperación incremental3.123 y cadencia/plataforma pendientes. A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [control del REST/WATCH exterior desde20](native-initial-idle-outside-control-20261118.md). Control existente compatible antes de cambiar producción: padre20/21 realmente instalado, evento/reloj/adquisición ordenados, retiming y cortes Home/Task conservados. Investigación de código Jolt5.3 TryGetBody/BodyLock comprueba identidad/adquisición antes del acceso; sin mecanismo ni dependencia nuevos. Pasan31 nuevas (16 cadenas normal/pthread/cuatro perfiles/REST/WATCH) y144 dirigidas/7 archivos;476/64/16 exactos,474 inputs previos idénticos. Regresión3392/3393 y build46,32 s anteriores solo heredados, no repetidos para esta entrega de pruebas/documentación; sin GPU nueva. Siguiente roster/actor/Surface/GPU del20 exterior; productor/cohort/paradas/relevos ordinarios, cierre fallido, recuperación incremental3.123 y cadencia/plataforma pendientes. A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [puente tipado y Game del REST/WATCH exterior desde20](native-initial-idle-outside-game-20261118.md). Entrada explícita/capacidad y DTO2 conservan origen20, fase/RNG/horizonte reales; proyección Game existente sin dueño/dependencia ni cambios nativos. Investigación en código GLTFLoader r180 discrimina versión antes de interpretación, aquí con campos/procedencia estrictos. Pasan30 nuevas (16 cadenas normal/pthread/cuatro perfiles más fronteras/negativos),847 dirigidas/47 archivos,3392/3393 seleccionadas/283/una omisión/siete exclusiones históricas, build 46.32 s;474/64/16 exactos, nativo y worker ajeno intactos. Baseline29 fallos/1 pase; primeros cuatro supuestos incorrectos de fixture corregidos y retenidos. Carga fría WALK request2 y REST21 de llegada reales; WASM anterior rechaza capacidad sin adquisición. Sin GPU nueva ni permiso gráfico de este origen. Siguiente control, luego roster/actor/Surface/GPU; productor/cohort/paradas/relevos ordinarios, cierre fallido, recuperación incremental3.123 y cadencia/plataforma pendientes. A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [fuente nativa de REST/WATCH exterior desde20](native-initial-idle-outside-source-20261118.md). Opt-in explícito initial_retry sobre21 existente conserva el20 adquirido y horizonte de reintento; entrada antigua mantiene -2 exterior/header1 interior. Kernel de prioridad/RNG/decisión/ruta reutilizado, siguiendo separación agente/solicitud de DetourCrowd leída en código; sin dueño/caché/mixer/dependencia nuevos. Pasan29 nuevas (27 fuente/2 mínimo real),817 dirigidas/45 archivos,3362/3363 seleccionadas/281/una omisión/siete exclusiones históricas, build 53.86 s;471/64/16 exactos, dos fuentes/script y tres salidas compiladas normal/pthread, worker ajeno intacto. El Host incorpora la frontera real adquirida al mínimo existente después de retiming; validador de fase y techo causal conservados. Fallo GPU y reproducción con WASM anterior retenidos; inicio programado contrastado en Three AnimationAction. Dieciséis cadenas ABI guardado→autoridad nueva→20→21→22→REST21, sin permiso gráfico nuevo. GPU SOLO regresiones existentes:100/68/98/68 y100/98 preparados/cero tardíos/drain, máximos ventana 148.845/160.480 ms, huecos>50 3/3. Siguiente DTO/puente y Game del20 exterior, luego control/roster/actor/Surface/GPU; productor/cohort/paradas/relevos ordinarios, cierre fallido, recuperación incremental3.123 y cadencia/plataforma pendientes. A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [carga fría GPU de aproximación seleccionada](native-idle-selected-approach-restoration-surface-20261118.md). Sin producción ni binarios nuevos: checkpoint21 fallido/reintento→22 seleccionado real, guardado público y nueva autoridad/request2 con WALK remaining/RNG propios, sin bindings heredados. Se aplica la separación semántica/corredor de DetourCrowd ya investigada; no mecanismo ni dependencia nuevos. Pasan ocho nuevas normal/pthread/cuatro perfiles, 788 dirigidas/43 archivos, 3333/3334 seleccionadas/279/una omisión/siete exclusiones históricas, build 49.00 s; 468/64/16 exactos. NVIDIA timing/visual request2→22→REST21:100/98 preparados/cero tardíos/actor/geometrías/bancos/picking/drain conservados. Máximos ventana 268.130/246.095 ms, huecos>50 3/3; cadencia abierta. Negativo sin plantilla rechaza22/cuerpo retenido, Host fallido y retirada timeout; no recuperación aceptada. Siguiente: REST/WATCH exterior guardado desde20 genuino y productor/cohort/paradas/relevos ordinarios; cierre fallido, recuperación incremental3.123 y cadencia/plataforma pendientes. A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [aproximación seleccionada con remaining en control/actor/Surface](native-idle-selected-approach-graphics-20261118.md). Control existente compatible (20 nuevas antes de producción); roster/Surface contrastan remaining y destino exactos, con selectores semánticos compartidos. Patrón de identidad/vida de bindings de Three r180 AnimationMixer, sin mixer/caché/dueño/dependencia nuevos. Pasan 60 nuevas, 780 dirigidas/42 archivos, 3325/3326 seleccionadas/278/una omisión/siete exclusiones históricas, build 47.31 s; 466/64/16 hashes exactos, nativo intacto. Dieciséis cadenas de componente cubren selección21 y carga fría explícita. GPU timing/visual seleccionada: dos21 reales 100/68, 22 98 y REST21 68 preparados, cero tardíos, actor/geometrías/bancos/picking/drain conservados. Máximos ventana completa 134.295/177.480 ms, huecos>50 4/17; no aceptación de cadencia. Negativo sin plantilla WALK rechaza22/cuerpo retenido, pero Host falla/quiescencia rechazada/retirada timeout: recuperación abierta. Siguiente: carga fría explícita versión2 en Surface/GPU; REST/WATCH exterior guardado, productor/cohort/paradas ordinarios, recuperación incremental3.123 y cadencia/plataforma pendientes. A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [Game y restauración de aproximaciones con remaining real](native-idle-selected-approach-game-20261118.md). Proyección inicial/móvil, guardado público y solicitud fría versión 2 conservan tiempo WALK/RNG/ancla reales y exigen cuerpo/admisión nuevos, sin recrear 20/21/23 ni permisos. Mismo request nativo con escalar opcional; getter de lote ampliado 30 comparte registro/vector y el antiguo de 29 rechaza truncar filas nuevas. Restauración, retiming y cancelWalk al llegar/fallar usan dueños existentes; Home conserva parada preparada. Investigación de código DetourCrowd addAgent/requestMoveTarget separa alta/corredor/solicitud, sin dependencia nueva. Pasan 22 nuevas, 720 dirigidas en 40 archivos, 3265/3266 seleccionadas en 276/una omisión/siete exclusiones históricas, build 49.24 s; 461/64/16 hashes exactos y siete archivos nativos cambiados por compilación normal/pthread. Ocho cadenas Game/save/autoridad nueva y dos registros cero; GPU solo regresiones HEREDADAS, 100/98 y 102/70/98 preparados/cero tardíos/drain, máximos ventana 178.155/140.470 ms, huecos>50 3/3. Control/roster/actor/Surface/GPU del marcador 2 siguen pendientes. También REST/WATCH exterior guardado, productor/cohort/paradas ordinarios, recuperación incremental 3.123 y cadencia/plataforma; A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [descriptor y puente de aproximación seleccionada](native-idle-selected-approach-bridge-20261118.md). Referencia 22 versión 2 transporta WALK remaining real y contrasta variante/RNG/retry/destino con el next nativo del 21 terminado. El puente selecciona la entrada nativa explícita y discrimina longitudes 20/21, 72/73 y 47/48 para propuesta/binding/fuente retenida, sin C++ ni binarios nuevos. Investigación de código Three r180 GLTFLoader: versión antes de interpretar datos; aquí capacidad y campos estrictos. Pasan 16 nuevas, 566 dirigidas en 29 archivos, 3243/3244 seleccionadas en 275/una omisión/siete exclusiones históricas, build 45.86 s; 457/64/16 hashes exactos. Ocho cadenas tipadas normal/pthread mantienen remaining/RNG reales; fixture ABI no demuestra proyección Game ni permiso gráfico. Siguiente: proyección/guardado y declaración nativa con remaining real, luego control/roster/actor/Surface/GPU. REST/WATCH exterior guardado, productor/cohort, recuperación incremental 3.123 y cadencia/plataforma pendientes; A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [fuente nativa de aproximación seleccionada](native-idle-selected-approach-source-20261118.md). Nuevo opt-in explícito sobre el 22 existente toma solo el 21 terminado y su decisión nativa; semantic2 agrega WALK remaining en [20], conserva RNG/destino, draft/ruta/reservas/reloj y longitud heredada 72/47. La entrada antigua conserva -8; DTO/puente/Game/control/roster/Surface siguen pendientes y no se habilita el producto. Investigación DetourCrowd 1.6.0 separa solicitud/camino; se mantiene idle.js: remaining durante WALK, sorteo REST original al llegar. Pasan 20 nuevas, 550 dirigidas en 28 archivos, 3227/3228 seleccionadas en 274/una omisión/siete exclusiones históricas, build 49,84 s; 456/64/16 hashes exactos, seis archivos nativos cambiados por compilación canónica normal/pthread, worker ajeno intacto. GPU solo regresiones HEREDADAS 22→21 y 23→22→21, 100/98 y 102/70/98 recursos preparados/cero tardíos/drain: máximos ventana 56.320/159.355 ms, huecos>50 1/4; no acreditan nuevo marcador 2 ni cadencia. Siguiente: DTO/puente y proyección/guardado del WALK real, luego control/actor/Surface/GPU. REST/WATCH exterior guardado, productor/cohort, recuperación 3.123 y plataforma pendientes; A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [filtro de familias de reloj](native-idle-clock-family-filter-20261118.md). Captura instrumentada localizó 30.976 excepciones por referencias Idle ausentes entre 51.717 comparaciones. Se adapta selección por familia de Three r180 a los tres predicados existentes: relojes sin la referencia Idle/Stroll/Farm no llegan al comparador correspondiente; los presentes conservan validación exacta/restricción resourceEnd y permiso físico. Captura final: cero ausencias/excepciones; control caliente muestreado 274.259→224.287 ms ponderados y mensaje máximo 18.756→17.825 ms CPU (sesiones separadas, no aceptación). Pasan 15 nuevas, 393 dirigidas, 3207/3208 seleccionadas en 273 archivos, una omisión/siete exclusiones históricas, build45,57 s ; 454/64/16 hashes exactos. Timing/visual NVIDIA: 15 ciclos/13 sucesores cero creación/destrucción; fase/picking/drain, negativo caliente y regresiones válida 22→21/Farm23→22→21 pasan. Ventanas máximas 48.395/50.440ms y 0/1 huecos>50; global 64.725/73.160ms y 3/4. Siguiente: contrato existente 22 para aproximación seleccionada con remaining (aún -8); revisión DetourCrowd separa solicitud/camino sin cambiar autoridad. Cadencia/plataforma, REST/WATCH exterior guardado, productor/cohort y recuperación 3.123 abiertos; A6/A/B/C abiertos, D no iniciado.


Continuación e-R3: [referencias Idle ya decodificadas](native-idle-reference-canonical-reuse-20261118.md). Muestreo V8 aisló copia/validación repetida en admitClockBindings. Se adapta el recorrido inmutable de Immer y claves débiles por identidad de Three, sin dependencia nueva: solo salidas congeladas del propio decodificador se reutilizan; transporte/objetos ajenos se validan completos y los permisos vivos no se memorizan. Control caliente muestreado 694.821→274.259ms ponderados, mensaje máximo 43.414→18.756ms CPU (sesiones separadas/profiler, no aceptación). Pasan 8 nuevos, 378 dirigidos, 3192/3193 seleccionados en 272 archivos/una omisión/siete exclusiones históricas, build 47,33 s; 453/64/16 hashes exactos. NVIDIA timing/visual: 15 ciclos, 13 sucesores cero recursos creados/destruidos, fase/picking/drain; negativo caliente y regresión válida 22→21 pasan. Máximos sin profiler 67.050/63.360ms, huecos ventana>50 2/4, global 6/7. Siguiente: comprobar referencias ausentes/de otras familias en las comparaciones de relojes y clasificar callbacks/hold restantes; siguen aproximación 22 remaining, REST/WATCH exterior guardado, productor/cohort, recuperación 3.123 y plataforma. A6/A/B/C abiertos; D no iniciado.


Seguimiento de e-R3 tras `174db9d6a`: [traza de cadencia con grafos reutilizados](native-idle-cycle-binding-reuse-20261118.md#seguimiento-de-cadencia-después-de-174db9d6a). Sin cambios de producción/tests/kernel: 452/64/16 hashes exactos. NVIDIA pasa 15 ciclos y cero recursos creados/destruidos en 13 relevos calientes; traza: 1.105 envíos, 29,999Hz de callbacks, dibujo CPU máximo 2,885ms, ventana máximo 137,845ms/20>50/global 24. Relevos calientes muestran huecos 63–81ms, varias guardas mutation-hold y tareas de control 23–36ms CPU; el mayor hueco sin callback se mantiene separado, sin atribuir causa a tiempo de pared GPU. Siguiente inmediato: perfilar dentro de control/adopción del Host antes de diseñar corrección; investigar código consolidado antes de cada mecanismo. Cadencia, A6/A/B/C y gates integrales abiertos; D no iniciado.


Continuación e-R3: [reutilización de grafos/bindings Idle](native-idle-cycle-binding-reuse-20261118.md). Se adapta almacenamiento inactivo de ImGui Vulkan y actualización de uniformes/identidad de Three r180 al slot Idle y fence existentes, sin dependencia ni propietario nuevos. Timing/visual NVIDIA: 15 adquisiciones, 100+68 objetos de calentamiento y cero creaciones/destrucciones en los 13 sucesores;647/648 IDs inmutables iniciales, fase/picking/drain pasan. Negativos frío y caliente rechazan sin nueva adquisición; regresión válida 22→21 pasa. Pasan12 nuevos, 370 dirigidos y 3184/3185 seleccionados en 271 archivos (una omisión opcional/siete exclusiones históricas), build 50,07 s ; 452 inputs / 64 nativos / 16 ajenos exactos, sin rebuild WASM. Cadencia ABIERTA: timing ventana 83,095 ms / 18 >50 / global 22; visual 265,505 ms / 28 >50 / global 31; provisional 137,835 ms / global 21 conservado, sin atribuir causa. Siguiente inmediato: medir huecos frente a preparación/quiescencia/adopción; después aproximación 22 remaining, REST/WATCH exterior guardado, productor/cohort, recuperación incremental integral de 3.123 y plataforma. A6/A/B/C abiertos; D no iniciado.


Continuación e-R3: [WALK fallido y reintentos en Surface/GPU](native-idle-failed-cycle-surface-20261118.md). Timing/visual NVIDIA prueban primer REST21 desde solicitud WALK original y 15 adquisiciones por captura, sin 20/22 ficticios en la autoridad nueva; fixture físico explícito bloquea el destino, conserva posición fuera del ancla. REST→REST/WATCH→WATCH continuos (error máximo 2.57492694e-07 s), picking/actor/compañero/drain; 648 IDs inmutables retenidos, cero tardíos/duplicados. Pendiente nuevo e inmediato: cada sucesor recrea 36 buffers uniformes+16 layouts+16 grupos (68 objetos), aunque WGSL/pipelines/bancos/geometrías se reutilizan; adaptar identidad/updates de Three sin caché paralela. Ventana timing máximo 101.385 ms/17 >50, global 19 >50; visual 95.745 ms/17 >50/global 20, sin aceptación ni causa atribuida. Negativo plantilla 21 rechaza antes de adquirir; regresión válida 22→21 pasa. Sintaxis 4, 449 inputs/64 nativos exactos; producción/WASM sin cambios, validación previa 8a58e68a8 conserva alcance. Pendientes reutilización de enlaces/cadencia, aproximación 22 con remaining, REST/WATCH exterior guardado, productor/cohort, recuperación incremental de 3.123 y plataforma. A6/A/B/C abiertos; D no iniciado.


Continuación e-R3: [fase continua entre programas Idle](native-idle-cycle-phase-continuity-20261118.md). El control conserva un escalar de espera solo desde el predecesor exacto instalado y el mismo clip terminal; al cambiar de fase se reinicia. Host y picking usan el mismo offset/phaseTime enviados, sin prolongar el cuerpo o horizonte nativos. Patrón de tiempo acumulado/wrap del código AnimationAction de Three r180, sin propietario ni dependencia nuevos. Pasan 17 nuevos, 346 dirigidos y 3172/3173 de selección amplia en 270 archivos (una omisión opcional), build 46.30 s; 448 inputs y 64 nativos exactos, sin rebuild WASM. GLB original y puertos/Host reales con GPU simulada: error máximo de fase 7.15255737e-07 s/vértice 1.36571398e-07 m. Hardware solo regresión VÁLIDA 22→21 conserva 647/648 IDs, cero tardíos/duplicados; ventana máxima 63.565 ms/1 >50 y global 6 >50, sin aceptación ni causa atribuida. Pendientes Surface/GPU del fallo y reintentos, aproximación 22 con remaining, REST/WATCH exterior guardado, productor/cohort, recuperación incremental de 3.123 recursos y cadencia/plataforma. A6/A/B/C abiertos; D no iniciado.


Continuación e-R3: [actor residente del REST fallido](native-idle-failed-cycle-graphics-20261118.md). El primer 21 admite el WALK pendiente exacto sin nativeState previo y conserva actor, raíz, geometrías/índices y bancos. Reutiliza la validación del WALK frío y variantes/rollback/retirada existentes, siguiendo la separación de rig/recursos compartidos del código de Three r180; sin dependencia nueva. Pasan 24 nuevos, 194 dirigidos y 3155/3156 de selección amplia en 269 archivos (una omisión opcional), build 47.75 s; 446 inputs y 64 nativos exactos, sin rebuild WASM. GLB/bancos/terreno/TSL/nativo reales, renderer/admisión/relojes de picking simulados; sin nueva captura hardware. Sonda del actor reproduce retroceso cosmético de 0,7 s en REST→REST/WATCH→WATCH tras espera, cuerpo intacto: corregir reloj antes de aceptar continuidad. Pendientes Surface/puertos/Host/GPU del fallo, aproximación 22 con remaining, REST/WATCH exterior guardado, productor/cohort, recuperación incremental de 3.123 recursos y cadencia/plataforma. A6/A/B/C abiertos; D no iniciado.


Continuación e-R3: [control del REST fallido](native-idle-failed-cycle-control-20261118.md). El 21 se prepara desde la solicitud WALK exacta ligada al cuerpo; solo es vigente tras adquisición, control/reloj e instalación. Los sucesores REST/WATCH versión 2 exigen el 21 anterior instalado y el estado nativo exacto. Home/Task cortan el presupuesto y conservan el cuerpo instalado durante la espera. Se reutilizan el control existente y el patrón de identidad/acceso de Jolt 5.3, sin registro ni dependencia nuevos. Pasan 29 casos nuevos, 301 dirigidos y 3131/3132 de la selección amplia en 268 archivos (una omisión opcional); build 48.64 s; 444 inputs y 64 nativos exactos, sin rebuild WASM. Puertos/Host reales con GPU simulada. La regresión GPU hardware cubre solo la ruta VÁLIDA 22→21: conserva 648/649 IDs, cero recursos tardíos o shaders duplicados; ventana máxima 75.145 ms/2 intervalos >50 ms y global 7 >50 ms, sin aceptación de cadencia ni causa atribuida. Pendientes actor/roster/Surface/GPU del fallo y continuidad de clip entre 21 tras espera, aproximación 22 con remaining, REST/WATCH exterior guardado, productor/cohort, recuperación incremental de 3.123 recursos y cadencia/plataforma. A6/A/B/C abiertos; D no iniciado.


Continuacion e-R3: [contrato tipado y Game del REST fallido](native-idle-failed-cycle-game-20261118.md). Consulta nativa version1/fila29 conserva una solicitud original acotada en el binding21, sin historia ni registro nuevo. Fuente fallida estricta y referencia/sucesor2 validan procedencia,horizonte y reintentos; Game cambia WALK a REST solo tras21 real, sin mover cuerpo ni RNG global. Nudo WATCH respeta prioridad del reintento y limite f32. Referencia codigo Godot4.4 on_sync_receive, sin dependencia nueva. Pasan31 nuevos,272 dirigidos y3102/3103 amplia267 archivos (una omision opcional), build48.55s;442 inputs/64 nativos exactos,ocho cambios canonicos. Home y TaskStart local reales; cosecha exterior sin conector queda encolada. GPU solo regresion VALIDA22-21 conserva650/651 IDs,0 tardios/duplicados; ventana max145.320ms/4>50,global7>50,sin aceptacion ni causa atribuida. Pendientes control/roster/Surface/GPU del fallo,aproximacion22 con remaining y restauracion REST/WATCH exterior; productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [fuente REST y horizonte nativos de WALK bloqueado](native-idle-failed-cycle-20261118.md). Entrada explicita/capacidad1 sobre solicitud real ligada al cuerpo, fuente1/encabezado2 sin20/22/23 ficticios; comparte consulta existente, conserva pose y aplica cancelWalk una vez. Fuera del ancla, horizonte finito de reintento; fallos conservan fase/RNG, reparacion selecciona aproximacion sin permiso22, unknown retiene hasta resolver. Prioridad de reintento sobre REST/WATCH coincidentes y muestreo limitado; lectores antiguos rechazan el formato nuevo. Referencia codigo DetourCrowd1.6; sin dependencia/registro nuevos. Pasan26 nuevos,241 dirigidos y3071/3072 amplia266 archivos (una omision opcional), build45.26s;440 inputs/64 nativos exactos,nueve cambios canonicos. GPU solo regresion VALIDA22-21 conserva648/649 IDs y0 tardios/duplicados; ventana max66.945ms/1>50,global3>50,sin aceptacion ni causa atribuida. Pendientes DTO/puente/Game,control/roster/Surface del fallo y aproximacion con remaining; productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [clip terminal Idle21 continuo](native-idle-cycle-phase-20261118.md). Reutiliza offset Farm/Stroll y LoopRepeat/LoopOnce de Three r180: cuerpo/estado/RNG/reloj fisico finitos, clip Alert continua al final; corte anterior Task/Home permanece fijo. Capacidad nativeIdleCycleIdlePhaseVersion1 y reloj fisico emparejado, mismo dato enviado/picking, retarget sin cambiar grafo/bancos. Pasan23 nuevos,160 dirigidos y3045/3046 amplia265 archivos (una omision opcional), build correcto;439 inputs/64 nativos exactos, sin rebuild WASM. Color/sombra reales, negativos capacidad/reloj/plantilla21 y quiescencia pasan. GPU conserva647/648 IDs en timing y648/649 en visual,0 tardios/duplicados; dos offsets avanzan con cuerpo/estado fijos tras horizonte. Ventana timing max124.695ms/4>50, visual51.890ms/1>50; probe anterior258.825ms/7 global>50 retenido. Cadencia NO aceptada, sin causa atribuida. Pendientes horizonte/fuente/relevo21 del fallo, productor/cohort/recuperacion3123/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [reposo deseado de WALK bloqueado](native-idle-stroll-failed-rest-20261118.md). Consulta nativa version1/fila9 contrasta camino y devuelve el cancelWalk original desde copia del RNG; conserva solicitud/cuerpo/Game/RNG y no fabrica22/21/20 ni permiso grafico. Reutiliza scratch de IntentState, consulta/componentes existentes y patron desiredRest; DetourCrowd1.6 separa fallo/busqueda de instalacion. Pasan22 nuevos,178 dirigidos y3022/3023 amplia264 archivos (una omision opcional), build correcto;437 inputs/64 nativos exactos, seis cambios canonicos. Reparacion retira fallo, unknown no ofrece REST y companero avanza sin consumir el stream. GPU de regresion del recorrido VALIDO22-21 conserva648/649 IDs y0 tardios/duplicados; ventana max42.760ms/0>50, global2>50; no prueba admision GPU de este fallo ni acepta cadencia. Pendientes fuente/relevo21 y horizonte/reintento nativos del fallo, productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [resultado nativo del camino Idle](native-idle-stroll-path-outcome-20261118.md). Consulta nativa de componentes ya existente distingue endpoint conocido sin conector/recorrido imposible (-7,blocked), conectividad ausente (-6,unknown) y conflicto de admision (0); no crea permiso ni cambia cuerpo/Game/RNG. Adapta rama original componentsWorld y separacion resultado/corredor de DetourCrowd1.6, sin registro/dependencia nuevos. Diez pruebas nuevas,156 dirigidas y3000/3001 amplia263 archivos (una omision opcional), build correcto;435 inputs/64 nativos exactos, cuatro cambios canonicos. Anterior WASM falla cuatro casos, uno pasa/cinco filtrados. GPU regresion fria22-21 conserva650/651 IDs y0 tardios/duplicados; ventana max49.455ms/0>50, global2>50, sin aceptacion ni causa atribuida. Pendiente transicion nativa de fallo a REST/reintento, productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [aproximacion restaurada en Surface/GPU](native-idle-approach-restoration-surface-20261118.md). Guardado semantico real23-22 se carga en autoridad nueva, sin permisos previos20/21/24; adquiere22 y llega a REST21/WATCH. Timing/visual conservan648 IDs iniciales y649 antes21,100/98 preparados,0 tardios y0 shaders duplicados; sin buffers de geometria nuevos. Llegado de duracion cero, negativo sin plantilla21 y regresion LOCAL pasan; seleccion/adopcion4/drain. Ventana timing674 max41.630ms/0>50, visual687 max50.560ms/1>50; global3>50 en ambas, sin aceptacion ni causa atribuida. Referencia codigo Pipelines/WebGPUBackend Three r180; reutiliza auditorias/puertos/Host. Sintaxis4;434 inputs de auditoria/64 nativos exactos, pruebas/build de ba87ba88a conservan alcance. Pendientes fallo/reintento sin conector, productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [actor de aproximacion restaurada](native-idle-approach-restoration-graphics-20261118.md). Roster conserva actor/raiz/mallas/geometrias/indices y bancos al adquirir22 y REST21; nacimiento y destino ancla se reconocen tambien desde sourceRequest.approach. Rechaza intercambiar tipo local/aproximacion en DTO o Game, incluido dentro del radio. Reutiliza variantes/retarget/rollback/retiro existentes, sin propietario ni dependencia nuevos. Referencias: codigo Mesh.copy/SkeletonUtils.clone Three r180. Pasan24 nuevos,152 dirigidos y2990/2991 amplia262 archivos (una omision opcional), build correcto;433 inputs/64 nativos identicos. Negativos anterior11 fallos esperados y guardia de tipo2. Modelos/bancos/terreno/WASM y TSL color/sombra reales; renderer, admision y reloj de picking simulados, sin GPU nueva. Pendientes Surface/puertos/Host/GPU de esta restauracion, fallo/reintento sin conector, productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [declaracion/restauracion de aproximaciones](native-idle-approach-restoration-20261118.md). Se reutiliza solicitud WALK/cuerpo/22/21; approach:true conserva ancla, nacimiento y RNG sin fuente Farm ni permisos viejos. Lector nativo2/fila29 y entrada explicita sobre registro comun; firma local intacta, radio local no ampliado. Referencias: codigo DetourCrowd1.6/Godot4.4. Pasan47 nuevos,138 dirigidos y2966/2967 amplia261 archivos (una omision opcional), build correcto;431 inputs/64 nativos exactos,7 cambios canonicos. Cuatro perfiles, normal/pthread, fuera/dentro/llegado; Game con ruta valida llega al mismo REST y contrato vencido declara Home. Control conserva tipo, reloj/instalacion tardios y relevo21; instalacion grafica simulada. Inicio fraccionario sin conector: navegacion original tambien rechaza; se conserva cuerpo/destino/RNG, politica nativa de fallo/reintento aun pendiente. GPU solo regresiones Farm-vivo y restauracion LOCAL previas, no aproximacion fria. Regresiones GPU: vivo conserva652 IDs,70/98 preparados y0 tardios; ventana1236 max157.495ms/3>50, global5>50. LOCAL conserva575 IDs,100 preparados/0 tardios; ventana max46.765ms/0>50, global4>50. Sin aceptacion de cadencia ni causa atribuida. Pendientes roster/Surface/GPU de esta restauracion, sin camino/productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm23-aproximacion22-REST21 en Surface/GPU](native-farm-idle-approach-surface-20261118.md). Sonda reutiliza actor, Surface, puertos y Host originales; ancla viva exterior anterior a autoridad, sin20/24 ficticios ni Game anticipado. Timing/visual conserva650 IDs inmutables,70/98 preparados y0 tardios, una textura de movimiento sustituida/retirada y0 shaders duplicados; seleccion, continuidad Idle, adopcion8/drain pasan. Bloqueos54/54 y vigilancia150 dibujos. Negativo sin plantilla21 rechaza y conserva22/cuerpo; regresion estacionaria23-21 pasa. Sintaxis5 modulos,427 inputs/64 nativos exactos;2919/2920 amplia y build48.20s de b8faa3593 mantienen su alcance. Timing ventana1238 max46.620ms/0>50 y global153.720ms/4>50; visual214.085ms/3>50/global6: cadencia global NO aceptada, sin causa atribuida. Referencias de codigo Godot4.4/Three r180 en correcciones previas. Pendientes restauracion/reintentos/productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Idle continuo al terminar Stroll22](native-idle-stroll-idle-phase-20261118.md). La sonda real demuestra reloj fisico fijo e Idle congelado durante1.8s al llegar al ancla. Se adapta el offset Farm existente a Stroll con capacidad explicita, decoder fisico certificado, mismo reloj enviado/picking y cota finita; sin temporizador, trayectoria, dependencia ni recurso nuevo. Referencia: AnimationAction._updateTime Three r180. Pasan18 nuevos/108 dirigidos/2919 de2920 amplia258 archivos (una omision opcional), build correcto;427 inputs/64 nativos identicos. Negativo anterior16 fallos esperados. GPU timing/visual completa23-22-21 conserva650 IDs,70/98 preparados y0 tardios,0 shaders duplicados, fases/seleccion/adopcion8/drain; timing ventana1238 max46.620ms/0>50, global153.720ms/4>50; visual ventana214.085ms/3>50/global6, sin atribucion. Sonda Surface aun en incremento separado. Cadencia global, restauracion/reintentos/productor/cohort/recuperacion3123/plataforma pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [transporte vivo de aproximacion Idle](native-farm-idle-approach-live-state-20261118.md). Surface detecta que el validador frio impedia publicar la aproximacion22 ya adquirida. livePhysics reutiliza el validador vivo existente solo para native-idle-stroll; pendiente/frio conserva sus restricciones. Sin dependencia, ABI, nuevo permiso ni restauracion fingida. Referencia: codigo on_sync_receive/on_spawn_receive de Godot4.4. Pasan7 nuevos y2901/2902 amplia257 archivos (una omision opcional), build correcto;424 inputs/64 nativos identicos. Se conservan fallos iniciales y16 archivos ajenos. La sonda Surface ya adquiere22 con ancla exterior, pero continuidad de fases/GPU completa aun pendiente; ancla inicial del ensayo coincidia con el edificio y se corrige en trabajo separado. Restauracion/reintentos/productor/cohort/recuperacion3123/cadencia/plataforma pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [actor Farm a aproximacion Idle22](native-farm-idle-approach-graphics-20261118.md). Reutiliza fila terminal23/politica y actor/raiz/mallas/geometrias/indices/bancos, incluidos clips no usados; sin20/21/24 ficticios ni Game anticipado. Preparacion/rollback/retarget/retiro diferido existentes; solo sustituye datos de movimiento. Llegada real de aproximacion reconoce descanso conservado y destino ancla para REST21, sin ampliar paseo local. Referencias: codigo Mesh.copy/SkeletonUtils.clone Three r180. Pasan33 nuevos,172 dirigidos y2894/2895 amplia256 archivos (una omision opcional), build1m 30s;423 inputs/64 nativos identicos. Tres negativos fallan como esperado; TSL color/sombra y picking con dobles de renderer/admision/reloj, sin GPU nueva. Pendientes Surface/puertos/Host/GPU y continuidad de fases, restauracion/reintentos/productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [control de aproximacion Idle desde Farm23](native-farm-idle-approach-control-20261118.md). Reutiliza prueba/registro Farm y leases22, sourceFarm acotado con cuerpo/asignacion/final REAL; preparacion solo sobre Farm instalada, sin20/21/24 ficticios ni evaluacion JS. RouteReplaced1 exacto cierra Farm con cota fisica;22 requiere asociacion preparada/real instalada y watermark. Hechos/relojes del companero y relevo conservan orden; sin saltar relojes. REST21 y parada/Home desde22 admitido pasan. Referencias: codigo Id<T>/LifetimeTracker wgpu26. Pasan20 nuevos,83 dirigidos y2861/2862 amplia255 archivos (una omision opcional), build1m 41s;421 inputs/64 nativos identicos. Cinco negativos fallan como esperado. Instalaciones graficas simuladas, sin GPU nueva; faltan actor/roster/Surface/puertos/Host/GPU aproximacion, restauracion/reintentos/productor/cohort/recuperacion3123 y cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [fuente de aproximacion Idle desde Farm23](native-farm-idle-approach-source-20261118.md). Reutiliza22/slot/reservas/fases/revalidacion, sourceFarm acotado y final REAL; sin20/21/24 ficticios, sin correr ni RNG al preparar. Destino ancla fuera del radio, paseo aleatorio conserva restriccion local; Game solo despues22, descanso/reintento originales y llegada REST21. Parada/Home retienen fuente; lector frio local rechaza aproximacion incluso dentro del radio, restauracion/reintentos sin camino pendientes. Referencia: codigo DetourCrowd1.6. Pasan29 nuevos,93 dirigidos,2841/2842 amplia254 archivos (una omision opcional), build1m 30s;419 inputs/64 nativos,6 cambios canonicos. Cuatro negativos y journal RouteReplaced1 exacto. GPU de regresion ANTERIOR23-21 conserva650 IDs,98 preparados/0 tardios, seleccion/adopcion5/drain; ventana max33.900ms/0>50, global142.025ms/8>50, sin aceptacion. Pendientes control/actor/Surface/GPU aproximacion, restauracion/reintentos/productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm23 terminada a Idle21 en Surface/GPU](native-farm-arrived-idle-cycle-surface-20261118.md). Reutiliza actor/puertos/Host/plantilla21/retirada diferida, sin20/24 ficticios ni cambios de producto. Referencias: codigo LifetimeTracker wgpu26 y Mesh.copy Three r180. GPU NVIDIA visual/timing conserva650 IDs inmutables;98 preparados,0 tardios; una textura nueva compatible con Alert,12 shaders nuevos/8 pipelines,0 fuentes duplicadas. Retira solo textura Farm; reposo/vigilancia con preparador bloqueado54/150 dibujos, picking/adopcion5/drain pasan. Ventana completa408 frames max38.420/38.015ms,0>50; global124.765/102.640ms con8/3>50: cadencia global NO aceptada; Home264/147ms sigue abierto. Negativo plantilla21 rechaza antes de adquisicion; primer fallo de sonda retenido/corregido. Sintaxis4 modulos,417 inputs/64 nativos exactos; regresion2812/2813 y build1m47s de17cf340a0 mantienen su alcance. Pendientes aproximacion Idle/productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [actor Farm23 terminada a Idle21](native-farm-arrived-idle-cycle-graphics-20261118.md). Roster reconoce asociacion instalada23, ultima fila nativa y politica original; conserva actor/raiz/mallas/geometrias/indices y todos los bancos, incluidos Walk/Run no usados. Reutiliza programa Idle/Alert y retirada diferida; retira textura Farm sin otra trayectoria para21 estacionario. Sin20/24 ficticios ni proyeccion Game anticipada. Referencias: codigo Mesh.copy/SkeletonUtils.clone Three r180. Pasan33 nuevos,128 dirigidos y2812/2813 amplia253 archivos (una omision opcional), build1m47s;416 inputs/64 nativos identicos. Tres negativos fallan como esperado. Renderer/admision/reloj de picking simulados, sin GPU nueva; pendientes Surface/puertos/Host/GPU Idle, aproximacion/productor/cohort/recuperacion3123 y cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [control Farm23 terminada a Idle21](native-farm-arrived-idle-cycle-control-20261118.md). Reutiliza registro/prueba Farm y leases21, mismo cuerpo/epoca/asignacion/final REAL, sin20/24 ficticios ni evaluacion JS de fases. RouteCompleted7 cierra Farm con cota finita;21 requiere asociacion instalada y watermark. Cancelacion nativa5 exacta cierra permiso en movimiento o cero distancia sin otro propietario; dos expectativas antiguas actualizadas con retiro nativo real. Referencias: codigo Id<T>/LifetimeTracker wgpu26. Pasan25 nuevos,136 dirigidos y2779/2780 amplia252 archivos (una omision opcional), build1m35s;414 inputs/64 nativos identicos. Cuatro negativos fallan como esperado. Instalaciones graficas simuladas, sin GPU nueva; sonda del roster conserva una adquisicion pero rechaza origen Farm pendiente. Faltan actor/fase/puertos/Surface/GPU Idle, aproximacion/productor/cohort/recuperacion3123 y cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [fuente Farm23 terminada a Idle21](native-farm-arrived-idle-cycle-source-20261118.md). Reutiliza provisional21 y cuerpo/asociacion23 real, sin20/24 ficticios; nacimiento original createIdleState, journal unico RouteCompleted7 y Game despues21. Referencias: codigo DetourCrowd1.6/Godot4.3. Pasan36 nuevos,146 dirigidos y2754/2755 amplia251 archivos (una omision opcional), build1m56s;412 inputs/64 nativos,7 cambios tras build canonico. GPU de regresion del relevo ANTERIOR23-Home conserva646 IDs,70 preparados/0 tardios,0 shaders/pipelines,54/54 dibujos/bloqueo y drain; ventana max33.475ms/0>50, global86.635ms/2>50, sin aceptacion global. Sonda confirma controlador rechaza nueva ascendencia23 antes de preparar Idle; faltan control/actor/puertos/Surface/GPU, aproximacion Idle fuera de ancla, productor/cohort/recuperacion3123 y cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm23 terminada a Home19/18 en Surface/GPU](native-farm-arrived-home-surface-20261118.md). Ensayo original/puertos/Host, API contrato real, sin24/Idle ficticios; reusa gates de terreno y camara inicial noreste, sin cambios de mecanismos de producto. GPU visual/timing/traza conserva646/644/644 IDs, sustituye solo una textura de movimiento,70 preparados/0 tardios y0 shaders/pipelines; picking/adopcion5/drain y control negativo de plantilla pasan. Ventana completa max33.555/264.465/35.025ms: timing tiene2 tirones, bloques54/44 frente54/54 visual/traza; CADENCIA NO ACEPTADA, causa sin atribuir. Global127.610/264.465/215.700ms con5/4/6>50.410 inputs/64 nativos exactos; sintaxis4 modulos; regresion/build de producto anterior8c2f23128 conservan su alcance, sin repetirlos por cambios de ensayo. Pendientes finalIdle/productor/cohort/recuperacion3123/cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [actor Farm23 terminada a Home19/18](native-farm-arrived-home-graphics-20261118.md). Roster reconoce ultima fila nativa23, asociacion instalada y politica original; conserva actor/raiz/mallas/geometrias/indices/bancos, prepara solo variante/movimiento Home y retira diferido. Distingue epoca preparada de final REAL tras Farm tardia, sin24/Idle ficticios. Referencias: codigo Mesh.copy/SkeletonUtils.clone Three r180. Pasan38 nuevos,95 dirigidos y2718/2719 amplia250 archivos (una omision opcional), build1m35s;410 inputs y64 nativos identicos. Renderer/admision/frame simulados, sin GPU nueva. Siguientes Surface/puertos/Host/GPU Home, finalIdle, productor/cohort/recuperacion3123 y cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [control Farm23 terminada a Home19/18](native-farm-arrived-home-control-20261118.md). Reutiliza registro revocado/prueba instalada y retencion Task, extremo REAL finito, mismo cuerpo/request completo incluso bootstrap, sin24/Idle ficticios. Referencias: codigo Id<T>/LifetimeTracker wgpu26. Pasan23 nuevos,56 dirigidos y2680/2681 amplia249 archivos (una omision opcional), build1m39s;408 inputs y64 nativos identicos, sin rebuild WASM. Instalaciones graficas simuladas; no hay GPU nueva. Sonda del consumidor conserva una adquisicion del modelo y obtiene18, pero falta reconocer la ascendencia Farm en roster. Pendientes actor/puertos/Surface/GPU Home, finalIdle, productor/cohort/recuperacion3123 y cadencia/plataforma. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [fuente Farm23 terminada a Home19/18](native-farm-arrived-home-source-20261118.md). Reutiliza request/pose/cuerpo Home, extremo nativo atestiguado y revocacion23 unica, sin24/Idle ficticios. Referencias: codigo DetourCrowd1.6/Godot4.4. Pasan24 nuevos,63 dirigidos y2657/2658 amplia248 archivos (una omision opcional), build1m44s;406 inputs y64 nativos/4 cambios tras rebuild canonico standalone/pthread. API Game admite contrato terminado y ticks despues19; Farm activa antes19/productor/cohort siguen pendientes. GPU de regresion del relevo ANTERIOR23-Task conserva645 IDs,70 preparados/0 tardios,0 shaders/pipelines,54 dibujos/bloqueo y drain; timing global66.64ms con2>50, no prueba nuevoHome ni cero tirones. Sonda confirma controlador anterior rechaza evento Home terminal; faltan control/puertos/actor/Surface/GPU, finalIdle y recuperacion3123. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Idle terminal y Farm23 terminada a Task14 en consumidor original](native-farm-idle-phase-20261118.md). Reutiliza uniforme Idle, actor/bancos y shader; cota fisica finita y lease tipada permiten quiescencia Task6 sin24/Idle ficticios. Referencias: codigo AnimationMixer/AnimationAction Three r180 y LifetimeTracker/Id wgpu26. GPU visual y timing conservan646 IDs, sustituyen solo textura de movimiento,70 preparados/0 tardios y0 shaders/pipelines,54 dibujos por bloqueo1800ms, picking/adopcion5/drain reales. Ventana completa de relevo max38.03/35.78ms sin>50; global219.36/93.50ms con7/2 huecos>50, sin atribucion ni garantia global. Home24 regresion conserva640 IDs/0 tardios. Pasan16 nuevos y2633/2634 amplia247 archivos (una omision opcional), build1m36s;404 inputs y64 nativos identicos. A6/A/B/C abiertos,D no iniciado; siguen finalesHome/Idle, productor/cohort/recuperacion3123 y cadencia/plataforma.


Continuacion e-R3: [actor Farm23 terminada a Task14](native-farm-arrived-task-graphics-20261118.md). Roster acepta ultima fila nativa23 instalada, mismo cuerpo/pose/fases/politica, sin24/Idle ficticios; conserva raiz/mallas/geometrias/indices/bancos y sustituye solo movimiento. Referencias: codigo Mesh.copy/SkeletonUtils.clone de Three r180. Pasan36 casos nuevos y2617/2618 amplia246 archivos (una omision opcional), build1m46s;402 inputs y64 nativos identicos. Renderer/admision/frame simulados; falta reloj Idle terminal y cadena Surface/Host/GPU. Diagnostico confirma fase Idle congelada tras final fisico; AnimationMixer/AnimationAction son referencia del siguiente mecanismo. A6/A/B/C abiertos,D no iniciado; finalesHome/Idle/productor/cohort/recuperacion3123 y cadencia/plataforma pendientes.


Continuacion e-R3: [control Farm23 terminada a Task6/14](native-farm-arrived-task-control-20261118.md). Reutiliza registro revocado y prueba23 instalada, cota en final REAL aun con origen preparado anterior; mismo cuerpo hasta14, sin24/Idle ficticio. Log nativo sin residencia no obtiene permiso antiguo;14 rechaza cuerpo distinto antes de preparar/instalar. Referencias: codigo Id<T>/LifetimeTracker wgpu26. Pasan296 dirigidas,2580/2581 amplia244 archivos (una omision opcional) y1 suplementaria tardia separada, build;400 inputs finales y64 nativos identicos. Sin GPU nueva: faltan actor/roster/puertos/Surface del relevo terminal, finalesHome/Idle/productor/cohort/recuperacion3123. A6/A/B/C abiertos,D no iniciado; continuidad/plataforma conservan evidencia separada.


Continuacion e-R3: [fuente Farm23 terminada a Task6/14](native-farm-arrived-task-source-20261118.md). Preflight exige final fisico atestiguado y solicitud pendiente; reutiliza portador de pose/cuerpo, sin24/Idle ficticios. Revoca handle23 exacto en el mismo evento6 y solo14 adquiere movimiento. Referencias: codigo Godot4.4/DetourCrowd1.6. Pasan228 dirigidas,2560/2561 regresion243 archivos (una omision opcional) y build;397 inputs congelados,64 nativos/3 cambios tras rebuild standalone/pthread. Regresion GPU del relevo ANTERIOR24-Task conserva646 IDs,70 preparados/0 tardios,54 dibujos y drain; no acredita consumidor23-final. Faltan control/consumidor terminal23, finales Idle/Home, productor/cohort/recuperacion3123. A6/A/B/C abiertos,D no iniciado; continuidad/plataforma siguen evidencia de cadencia.


Continuacion A6/C3: [presentacion pendiente al liberar barrera](native-mutation-release-presentation-20261118.md). El Host termina la RAF perdida al recibir release validado, misma cadena y todos los guards/fences. Referencia: codigo DisplayScheduler de Chromium140 y LifetimeTracker wgpu26. GPU Home con demoras30/50/100ms conserva639/640/640 IDs,70 preparados/0 tardios; traza sitúa dibujo8.47ms antes de siguiente RAF. Task normal646 IDs/0 tardios. Holds largos y maximos113.44/128.13ms permanecen observables, sin atribucion ni garantia cero tirones. Display observado30Hz explica base33.3ms. Pasan309 dirigidas y build; regresion agregada2531/2532 con una omision,12 casos recuperados con WASM explicito. A6/A/B/C abiertos,D no iniciado; siguen finales/cohort/productor/recuperacion3123.


Continuacion e-R3: [Farm retenido a Home en consumidor original](e-r3-native-farm-moving-home-consumer-20261118.md). Control/admision/puertos/actor/Surface/Host conservan cuerpo hasta18, sin Idle ficticio. NVIDIA/Turing conserva642 IDs inmutables, retira solo tabla Farm, prepara70 recursos y crea0 despues de READY;0 shaders/pipelines nuevos, ACK18/picking/adopcion5/drain reales. Regresiones GPU Farm-Task646 IDs e Idle-Home678,0 tardios. Home127 muestras/max61.22ms; captura764/max92.54ms. RAF intermedia sin draw dentro del intercambio y guard de barrera global: continuidad de quiescencia queda pendiente A6, sin retirar seguridad del fence. Pasan2524 pruebas/238 archivos (una omision opcional),157 dirigidas y build;64 inputs nativos sin cambios. Faltan continuidad/finales/cohort/productor/recuperacion3123. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [fuente Farm retenido a Home y Game](e-r3-native-farm-moving-home-source-20261117.md). Nucleo Home detenido compartido con entrada Farm explicita: misma pose/cuerpo/slot hasta adquirir18, sin Idle ficticio ni nueva tarea. Game solicita Home al vencer contrato/hora250/300; Task independiente avanza. Solo lectura retenida admite contrato vencido, declaraciones Farm nuevas siguen cerradas. Referencias: codigo DetourCrowd1.6.0/Godot4.4-stable. Pasan2480 pruebas/235 archivos (una omision opcional),155 dirigidas y build; ambos WASM y modulo pthread recompilados,64 inputs nativos/7 cambios. Falta control/admision/puertos/actor/Surface/GPU Farm-Home y finales/cohort/productor. GPU anterior cbf31c436 no acredita nuevos binarios; intervalos y recuperacion3123 abiertos. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm retenido a Task en Surface/GPU](e-r3-native-farm-moving-task-surface-20261117.md). Mismo actor/Surface/Workers/puertos/Host; Task genuina encolada al llegar, parada24, solicitud6 y adquisicion14. NVIDIA/Turing conserva646 IDs inmutables, retira solo tabla Farm, prepara70 recursos y crea0 despues de READY;0 shaders/pipelines nuevos,54 dibujos por bloqueo y ACK14/picking/adopcion5/drain reales. Idle retenido a Task conserva683 IDs/0 tardios. Relevo129 muestras/max34.89ms; captura global785/max139.89ms y5 huecos>50ms en montaje inicial, sin atribucion causal ni garantia sin tirones. Pasan2461 pruebas/234 archivos (una omision opcional),133 dirigidas y build;64 inputs nativos sin cambios. Faltan Home/finales/cohort/productor/recuperacion3123. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [actor original Farm retenido a Task](e-r3-native-farm-moving-task-graphics-20261117.md). Roster comparte continuacion12/24 sin Idle ficticio: pose/politica exactas, activacion/rollback y adquisicion14 sobre misma raiz/geometrias/indices/bancos. Nueva tabla solo para trayectoria Task; propietario retenido se retira al adquirir. Referencias: codigo Mesh.copy/SkeletonUtils.clone de Three r180. Pasan2461 pruebas/234 archivos (una omision opcional),133 dirigidas y build;64 inputs nativos sin cambios. Renderer/admision/frame simulado; faltan Surface/Host/hardware del relevo, Home/finales/cohort/productor. Intervalos y recuperacion3123 abiertos. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [control y admision Farm retenido a Task](e-r3-native-farm-moving-task-control-20261117.md). Lease tipada conserva cuerpo/pose mientras solicitud6 espera; version/familia/generacion/proyeccion exactas, sin ascenso de prueba incompleta ni Home ficticio. ACK14 propio con plantilla/version1 en Host/publicador y comprobacion independiente de admision. Referencias: codigo Id<T>/Queue/LifetimeTracker de wgpu26.0.1. Pasan2440 pruebas/233 archivos (una omision opcional),100 dirigidas y build;64 inputs nativos sin cambios. Puertos reales, paquete/drain GPU simulados; faltan actor/Surface/hardware del relevo, Home/finales/cohort/productor. Intervalos y recuperacion3123 abiertos. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm retenido a solicitud Task/TaskStart nativos](e-r3-native-farm-moving-task-source-20261117.md). Captura compartida conserva cuerpo/fases/presupuesto, solo publica solicitud6 y adquiere movimiento con14. Game reconoce Farm retenido exacto y reclama Task incluso por maduracion dentro del tick, sin Idle ni mover JS; otro Task avanza. Referencias: codigo DetourCrowd1.6.0/Godot4.4-stable. Pasan2412 pruebas/231 archivos (una omision opcional),189 dirigidas y build; ambos WASM recompilados,64 inputs nativos exactos/4 cambios. Fuente/ABI de confianza: faltan control/admision/puertos/actor/Surface del relevo, Home/finales/cohort/productor. Sin hardware nuevo; intervalos y recuperacion3123 abiertos. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm24 en Surface/Workers originales](e-r3-native-farm-arrival-stop-surface-20261117.md). Plantilla/recibo24, snapshot retenido antes del recibo y reconciliacion vacia real; Worker anuncia parada/reloj version1. Referencia: codigo Queue/LifetimeTracker de wgpu26.0.1. GPU NVIDIA conserva641 IDs, prepara68 recursos y crea0 tras READY;54 frames durante bloqueo1800ms,61 tras commit, adopcion/picking/drain reales. Idle12 conserva679 IDs/0 tardios. Persisten intervalos64.27ms tras parada y86.81ms previos de Farm23 en ventanas capturadas: no acredita ausencia de tirones ni recuperacion3123. Pasan2396 pruebas/230 archivos (una omision opcional),105 dirigidas y build;64 inputs nativos exactos. Faltan relevos/finales/cohort/productor. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm24 en actor y roster](e-r3-native-farm-arrival-stop-graphics-20261117.md). Misma raiz/geometrias/indices, una adquisicion del modelo y tabla de movimiento compartida; shaders reales conservan texturas/datos/version. Recibo final24 y pose retenida exacta, Game sigue arriving sin Idle ficticio. Referencia: codigo Mesh.copy/SkeletonUtils.clone de Three r180. Pasan2391 pruebas/230 archivos (una omision opcional),82 dirigidas y build;64 inputs nativos exactos sin recompilar. Renderer/admision/picking presentado simulados; faltan Surface/capacidad Worker24, hardware y relevos Task/Home. Continuidad y recuperacion3123 pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [cliente y Host Farm24](e-r3-native-farm-arrival-stop-remote-20261117.md). Paquete retenido exige plantilla24, reloj relativo y todos los valores finales; ACK tras promesa de drain y liberacion instala prueba nativa exacta. Commit local usa copia de metadata, no objetos del caller. Referencia: codigo Queue/LifetimeTracker de wgpu26.0.1. Pasan2374 pruebas/229 archivos (una omision opcional),110 dirigidas y build;64 inputs nativos exactos sin recompilar. Dispositivo/triangulo simulados; faltan Surface/roster/capacidad Worker24 y relevos Task/Home. Continuidad y recuperacion3123 pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [reloj y picking Farm detenido](e-r3-native-farm-arrival-stop-clock-20261117.md). Selector12/24 en reloj y kernel TSL existentes; misma textura/datos/version, pose final real despues del giro y picking desde frame presentado. Rechaza tiempos anteriores a parada; cliente no reutiliza capacidad Idle para Farm. Referencia: codigo NodeUtils de Three r180. Pasan2347 pruebas/228 archivos (una omision opcional),64 dirigidas y build;64 inputs nativos exactos sin recompilar. TSL real, frame/backend/GPU simulados; falta Host/Surface/roster24 y relevos Task/Home. Continuidad y recuperacion3123 pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm24 en canales de preparacion](e-r3-native-farm-arrival-stop-ports-20261117.md). Terreno conserva plantilla24, efectos propios, reserva de bytes y asociacion final hasta adopcion confirmada; cliente/receptor nativo compartidos y conexion directa mantienen el recibo tipado sin comandos nuevos. Referencia: codigo LifetimeTracker/Id<T> de wgpu26.0.1. Pasan2329 pruebas/227 archivos (una omision opcional),96 dirigidas y build;64 inputs nativos exactos sin recompilar. Canales reales, GPU/drain/frame simulados; falta consumidor24 y relevos Task/Home. Continuidad y recuperacion3123 pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [admision y publicacion de control Farm24](e-r3-native-farm-arrival-stop-admission-20261117.md). Fuente comparte transactor12/24 y revalida pose/propietarios; publicador original exige plantilla/ACK/version24 y libera asociacion final nativa con proyeccion. Referencia: codigo Queue/LifetimeTracker de wgpu26.0.1. Pasan2308 pruebas/226 archivos (una omision opcional),91 dirigidas y build;64 inputs nativos exactos sin recompilar. MessagePort real, recursos/drain/frame simulados. Faltan puertos de preparacion/consumidor24 y relevos Task/Home. Sin hardware nuevo; continuidad y recuperacion3123 pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [control directo Farm24](e-r3-native-farm-arrival-stop-control-20261117.md). Control original comparte validacion12/24, conserva fuente admitida Farm23 y exige revocacion/reloj/instalacion exactos para leer pose retenida. Referencia: codigo Id<T> de wgpu26.0.1. Pasan2287 pruebas/225 archivos (una omision opcional),69 dirigidas y build;64 inputs nativos exactos sin recompilar. Faltan admision/publicacion/puertos/consumidor24 y relevos Task/Home. Sin hardware nuevo; continuidad y recuperacion3123 pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [proyeccion Farm retenido](e-r3-native-farm-arrival-held-projection-20261117.md). Lectura nativa del mismo cuerpo/slot suspendido y generacion exacta; Game conserva arriving, pose/fases/presupuesto, sin Idle ficticio. Guardado semantico restaura una declaracion nueva; tick/productor/guardado UI/baseline siguen cerrados. Referencias: codigo DetourCrowd1.6.0/Godot4.4. Pasan2269 pruebas/224 archivos (una omision opcional),72 dirigidas y build; ambos WASM recompilados,64 inputs nativos exactos. Faltan control/admision/puertos/consumidor24 y relevos Task/Home. Sin hardware nuevo; continuidad y recuperacion3123 pendientes. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [datos y asociacion Farm24](e-r3-native-farm-arrival-stop-data-20261117.md). Esquema/adapter existentes compartidos12/24, etiquetas y generacion exactas; journal nativo de ultima publicacion identifica la fuente elegida, no solo dependencias detenidas. Referencia: codigo Id<T> de wgpu26.0.1. Pasan2250 pruebas/223 archivos (una omision opcional),89 dirigidas y build; standalone/pthread recompilados,64 inputs/artefactos congelados. Faltan proyeccion/control/puertos/consumidor y relevos Game; no hardware24. Siguen pendientes huecos y recuperacion3123. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [parada Farm24 nativa preparada](e-r3-native-farm-arrival-stop-source-20261117.md). Se comparte el nucleo de parada12 con fuente Farm explicita: mismo cuerpo/slot, pose final revalidada y recibo ligado al ticket preparado; Task peer sigue avanzando. Referencias: codigo DetourCrowd1.6.0/Godot4.4. Pasan2232 pruebas/222 archivos (una omision opcional),40 dirigidas y build; standalone/pthread recompilados,64 inputs/artefactos congelados. Faltan datos/proyeccion/control/puertos/consumidor y relevos Game; no hardware24. Siguen pendientes huecos y recuperacion3123. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm23 en Surface/Workers originales](e-r3-native-farm-arrival-route-surface-20261117.md). Se amplia el ciclo retenido y Worker anuncia version1; referencia: codigo wgpu26.0.1. GPU NVIDIA conserva 564/561 IDs en dos runs, prepara102 recursos y crea0 tras READY; ambos puertos, movimiento/picking y drain reales. Siguen huecos:172.74ms globales en primer run;158.18ms globales/61.20ms en bloqueo del run con traza. No acredita ausencia de tirones ni recuperacion3123. Pasan2215 pruebas/221 archivos (una omision opcional) y build,64 inputs nativos exactos. Faltan relevos/cohort/productor y continuidad integral. A6/A/B/C abiertos,D no iniciado.


Continuacion e-R3: [Farm23 en actor y banco originales](e-r3-native-farm-arrival-route-graphics-20261117.md). El roster prepara/adopta/retargetea sobre la misma raiz, geometria e indices con una adquisicion del banco; exige fuente y asociacion23 exactas. Referencia: implementaciones Mesh.copy/SkeletonUtils.clone de Three r180. Pasan 2215 pruebas/221 archivos (una omision opcional), 17 nuevas y build; 64 inputs nativos exactos. GLB/bakes y compilacion TSL reales, renderer/admision simulados; no hardware. Faltan Surface, capacidad Worker, relevos/cohort y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [recibo y reloj de llegada en cliente/Host](e-r3-native-farm-arrival-route-remote-20261117.md). Host exige plantilla/frame/reloj relativo exactos, espera drain y solo instala la asociacion emitida; picking conserva edad cero/origen real al adoptar. Referencia: codigo wgpu26.0.1. Pasan 2198 pruebas/220 archivos (una omision opcional), 257 dirigidas y build; 64 inputs nativos exactos, sin recompilar. Transporte/dispositivo de tests simulados; Worker aun no anuncia Farm. Faltan roster/Surface, hardware, relevos/cohort y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [terreno, tabla GPU, reloj y picking de llegada](e-r3-native-farm-arrival-route-clock-20261117.md). Farm usa el programa existente; revalidar datos relativos iguales conserva textura/uniforme/buffer/registro sin marcar subida. Referencias: codigo Rapier.js y Three r180. Cero llegada usa un knot; picking distingue edad enviada/origen real. Pasan 2179 pruebas/219 archivos (una omision opcional), 227 dirigidas y build; 64 inputs nativos exactos, sin recompilar ni repetir hardware. Cliente remoto aun cerrado hasta implementar consumidor; no acredita recuperacion integral de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [puertos y contrato de publicacion de llegada](e-r3-native-farm-arrival-route-ports-20261117.md). Las conexiones existentes conservan plantilla23 y validan acuse/liberacion exactos, clases y reservas; una imagen generica del Host no basta. Referencia: codigo wgpu26.0.1. Pasan 2160 pruebas/217 archivos (una omision opcional), 198 dirigidas y build; 64 inputs nativos exactos, sin recompilar ni repetir GPU. Preparador/drain positivos son dobles; Host aun no anuncia Farm. Faltan reloj/picking/consumidor grafico, finales/cohort y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [adquisicion preparada de llegada en fuente](e-r3-native-farm-arrival-route-admission-20261117.md). Farm23 reutiliza el transactor y exige version/plantilla/frame exactos antes de adquirir; conserva Task genuino concurrente y reporta fallos posteriores al commit. Referencia: codigo wgpu26.0.1. Pasan 2137 pruebas/216 archivos (una omision opcional), 146 dirigidas y build; 64 inputs nativos exactos, sin recompilar ni repetir GPU. Dobles de paquete/drain no acreditan consumidor grafico. Faltan emision/liberacion/puertos/consumidor, finales/cohort y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [asociacion de llegada en control directo](e-r3-native-farm-arrival-route-control-20261117.md). El evento real23 conserva la peticion exacta y el registro existente; replay exige reloj e instalacion, sin admision generica ni bootstrap de otra familia. Publicacion/Host originales transportan el evento; referencia: codigo DetourCrowd1.6.0. Pasan 2119 pruebas/215 archivos (una omision opcional), 128 dirigidas y build; 64 inputs nativos exactos, sin recompilar ni repetir GPU. Faltan recibo/liberacion/puertos/consumidor, finales/cohort y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [proyeccion semantica de llegada nativa](e-r3-native-farm-arrival-route-projection-20261117.md). Game refleja la cache fisica real y restaura pose/fases/presupuesto en una declaracion nueva, sin permisos guardados ni Idle ficticio. Referencia: codigo Rapier.js. Conserva asignacion original de Task; tick/productor y guardado UI siguen cerrados hasta el relevo preparado. Pasan 2101 pruebas/214 archivos (una omision opcional), 110 dirigidas y build; 64 inputs nativos exactos, sin recompilar ni repetir GPU. Faltan relevo/recibo/control/puertos/consumidor, finales/cohort y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [referencia tipada del corredor de llegada](e-r3-native-farm-arrival-route-data-20261117.md). El bridge reutiliza captura/revalidacion y datos propios; distingue servicio/extremo y conserva llegada cero, sin permiso nuevo. Referencia: codigo Rapier v0.22.0. Getter acotado evita copiar el corredor o enumerar el cohort en lecturas de ejecucion, sin cache nueva. Pasan 2083 pruebas/213 archivos (una comparacion opcional omitida), 92 dirigidas, ambos WASM y build; no se repite GPU. Faltan Game/control/recibo/puertos/consumidor, finales y cohort de llegada, productor integral y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [corredor nativo preparado de llegada](e-r3-native-farm-arrival-route-source-20261117.md). Familia 23 usa peticion, cuerpo, slot y pruebas fisicas existentes; conserva zona libre de 2 m, urgencia 0/1 y llegada cero con pose/fases exactas. Referencias: codigo DetourCrowd 1.6.0 y Godot 4.4, sin dependencia nueva. Pasan 2062 pruebas/212 archivos (una comparacion opcional omitida), 71 dirigidas, ambos WASM y build. GPU de vertical previa conserva 569 IDs; 30 recursos tardios y maximo global 66.72 ms mantienen C abierto. Faltan referencia/proyeccion/recibo/consumidor, finales y cohort de llegada, productor integral y recuperacion incremental de 3.123. A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [publicacion/control de llegada pendiente](e-r3-native-farm-arrival-control-20261117.md). Baseline/eventos y Host originales validan la fuente vinculada en el slot existente, con identidad y watermark causal; la declaracion sin cuerpo no concede permiso. Rechaza alias, mezclas y revocaciones inventadas; Task genuino conserva el cuerpo. Pasan 1652 pruebas/147 archivos (1 omision opcional), 50 dirigidas y build; 63 inputs nativos exactos, sin recompilar ni repetir GPU. Faltan ruta/recibo/consumidor grafico, finales/Home y productor ordinario de llegada. A6/A/B/C abiertos, D no iniciado; continuidad y recuperacion incremental integral de 3123 pendientes.


Continuacion e-R3: [llegada pendiente tipada y Game](e-r3-native-farm-arrival-game-20261117.md). Referencias propias y getter nativo de objetivo/pose validan la fuente antes de declararla. Game retiene el cuerpo mientras avanza un Task peer y transfiere tareas reales, incluso al madurar un cultivo dentro del tick, a recursos Task14 pendientes; tambien antes del primer cuerpo. Reutiliza la transferencia de pose existente, sin Idle/Home ficticios ni cola nueva. Pasan 2025 pruebas en 210 archivos (una omision opcional), 34 dirigidas, build y regresion GPU; ambos WASM reconstruidos. GPU conserva 569 IDs; 30 recursos nuevos de pisadas y maximo global 95.13 ms mantienen C abierto. Faltan control/publicacion, ruta y recibo grafico de llegada, Home y productor ordinario; A6/A/B/C abiertos, D no iniciado. Continuidad y recuperacion incremental integral de 3123 siguen pendientes.


Continuacion e-R3: [fuente nativa de llegada a granja](e-r3-native-farm-arrival-request-20261117.md). La peticion propia conserva pose, centro y punto de servicio, sin tarea/Home/Idle ficticios ni permiso ejecutable. Adapta la separacion objetivo/tolerancia/ruta del codigo Godot 4.4 sobre los propietarios existentes. Pasan 2004 pruebas en 208 archivos (una comparacion opcional omitida), 13 nuevas y build; ambos modulos se reconstruyen. Faltan referencia tipada, proyeccion Game/control, ruta y recursos graficos, llegada y relevos antes de activar esta clase. A6/A/B/C abiertos, D no iniciado; continuidad y recuperacion incremental integral de 3123 pendientes.


Continuacion e-R3: [productor restaurado en Workers/GPU originales](e-r3-native-intent-production-world-owner-20261117.md). La autoridad consulta el publicador real de terreno y Surface inicializa su soporte sin ruta legacy previa. NVIDIA/Turing conserva 569 IDs residentes, picking y drenaje; 54/53 dibujos durante bloqueos de 1800 ms. Se contabilizan 300 recursos preparados y 30 nuevos de pisadas tras READY: no es cero asignacion de escena. Maximos 119.23 ms en bootstrap y 66.80 ms en adopcion mantienen C abierto. Faltan otros origenes/finales/cohortes/puertas/raid, parada WALK, guardado y recuperacion incremental integral de 3123; A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [productor en cohortes restauradas](e-r3-native-intent-production-restoration-20261117.md). La autoridad vincula cuerpos una vez y despacha propuestas existentes con secuencia de publicacion, cancelacion y una sola preparacion. Referencia: codigo DetourCrowd1.6.0; sin dependencia ni cola nueva. Pasan 648 pruebas/76 archivos y14 nuevas; una comparacion nativa opcional omitida expresamente. GPU de verticales existentes y build pasan;62 inputs nativos sin cambios. Falta validar el productor con roster/Surface/Workers/GPU originales y completar origenes/finales, cohortes/puertas/raid, parada de WALK, guardado y recuperacion incremental de3123. Continuidad85.62/41.01ms y siete fallos previos siguen abiertos; A6/A/B/C abiertos, D no iniciado.


Continuacion e-R3: [parada22 en cohorte Game](e-r3-native-idle-stroll-stop-game-20261117.md). Solo la suspension22 con fuente fisica exacta puede esperar mientras avanza un companero y consumirse en Task/Home genuinos. Referencia: pausa por agente en codigo Godot4.4; sin nueva dependencia. Pasan1868 pruebas/168 archivos,42 dirigidas (16 nuevas), GPU parada->Task/Home y build;62 inputs nativos congelados. Productor ordinario, parada automatica durante WALK, otros finales/puertas, guardado y recuperacion incremental de3123 siguen pendientes. Continuidad historica85.62/41.01ms y siete fallos previos quedan abiertos; A6/A/B/C abiertos, D no iniciado.


Continuacion A4/C: [presupuesto al reanudar recursos](a4-resource-continuation-budget-20261117.md). Las operaciones vuelven al presupuesto existente tras esperar dependencias/submit; la medicion incluye trabajo reanudado y fecha/metodo del maximo. No hay nueva cola ni dependencia. Pasan 1852 pruebas/167 archivos, 171 dirigidas (4 nuevas), GPU con/sin traza y build;62 inputs nativos exactos. El maximo anterior ya precedia la preparacion. El pico historico85.62ms y continuidad integrada siguen abiertos: no se prueba su causa ni ausencia total de tirones. Productor/cohort, otros finales/puertas y recuperacion de3123 pendientes; A6/A/B/C abiertos, D no iniciado.


Continuacion de Idle: [paseo restaurado en consumidor original](e-r3-native-idle-stroll-restoration-consumer-20261117.md). Roster/Surface/puertos/GPU adquieren22 desde la peticion nueva conservando actor y recursos residentes, sin20/21 ficticios; tambien pasa llegada cero. NVIDIA/Turing conserva IDs sin retiros y cero asignaciones tras READY; la primera variante Walk/Idle se prepara y contabiliza antes. Pasan 1848 pruebas/166 archivos, 21 especificas (10 nuevas), tres ejecuciones GPU y build;62 inputs nativos exactos. Falta productor/cohort ordinario, otros finales/puertas, parada durante WALK activo y recuperacion integral de3123. El pico observado de85.62ms en preparacion queda abierto paraC, aunque la repeticion midio34.47ms. Interfaz de guardado y siete fallos antiguos siguen pendientes; A6/A/B/C abiertos, D no iniciado.


Continuacion de Idle: [publicacion/control del paseo restaurado](e-r3-native-idle-stroll-restoration-control-20261117.md). La peticion vinculada real viaja en baseline/evento y el control exige su fuente exacta, asociacion22, watermark e instalacion. El relevo asincrono reutiliza ambos puertos; cancelacion y cambios Task/Home/ancla/contrato invalidan la fuente anterior. Pasan 1838 pruebas/165 archivos, 53 especificas (26 nuevas) y build; los62 inputs nativos permanecen exactos, sin repetir GPU. Faltan roster/Surface/recursos/GPU de restauracion, productor/cohort integral, otros finales/puertas y recuperacion incremental de3123. Siete fallos antiguos siguen pendientes paraC; A6/A/B/C abiertos, D no iniciado.


Continuacion de Idle: [guardado/carga WALK en Game](e-r3-native-idle-stroll-restoration-game-20261117.md). Snapshot semantico, declaracion nueva, espera antes/despues del cuerpo y ejecucion22 conservan pose/fases/destino/RNG; Task/Home durante espera conservan la fuente real. Pasan 1812 pruebas/163 archivos, 19 nuevas, ambos WASM, regresion Task GPU y build. La interfaz de guardado sigue cerrada hasta consumidor grafico. Faltan publicacion/control/puertos/roster/Surface/GPU de restauracion, productor/cohort integral y otros finales/puertas; recuperacion incremental de3123 y siete fallos antiguos siguen pendientes. A6/A/B/C no se cierran; D no se inicia.


Continuacion de Idle: [referencia tipada del paseo restaurado](e-r3-native-idle-stroll-restoration-data-20261117.md). El bridge copia la peticion nativa nueva y su22 preparado/adquirido, valida la procedencia explicita y conserva llegada cero sin inventar21 ni permisos antiguos. Pasan 1793 pruebas/162 archivos, 30 especificas (ocho nuevas) y build; los62 inputs nativos permanecen exactos, sin repetir GPU. Faltan guardado/carga Game, publicacion/control y consumidor/GPU de restauracion; otros finales/puertas, productor/cohort y recuperacion incremental integral de3123 siguen pendientes. Los siete fallos antiguos siguen abiertos paraC. A6/A/B/C no se cierran.


Continuacion de Idle: [fuente nativa de restauracion del paseo](e-r3-native-idle-stroll-restoration-source-20261117.md). Una declaracion WALK nueva conserva pose/fases/destino/RNG guardados y adquiere un22 preparado sobre el cuerpo exacto, sin permisos antiguos ni20/21 ficticios; tambien conserva la llegada de longitud cero. Pasan 1785 pruebas/161 archivos, 43 especificas (15 nuevas), ambos WASM, regresion Task GPU y build. Falta guardado/carga Game, fuente tipada/publicacion/control y consumidor/GPU de restauracion; otros finales/puertas, productor/cohort y recuperacion incremental integral de 3123 siguen abiertos. Los siete fallos antiguos siguen pendientes de C. A6/A/B/C no se cierran.


Continuacion de Idle: [TaskStart movil en el consumidor original](e-r3-native-idle-moving-task-consumer-20261117.md). Roster/Surface/puertos/Host adquieren Task14 sobre el cuerpo detenido22 para una tarea solicitada durante WALK. NVIDIA/Turing conserva 685 IDs de geometria/bancos, retira solo el dato22 sustituido, reutiliza shaders/pipelines y mantiene 54 frames por bloqueo de 1800 ms. Prepara 70 recursos de protocolo y 122 copias de uniformes/bindings (14688 bytes), cero asignaciones tras READY. Pasan 1770 pruebas/160 archivos y build; siete fallos antiguos reproducidos en el padre siguen pendientes de C. Faltan restauracion movil, otros finales/puertas, productor/cohort ordinarios y recuperacion incremental integral de 3123. A6/A/B/C siguen abiertos.


Continuacion de Idle: [fuente TaskStart desde la parada movil real](e-r3-native-idle-moving-task-source-20261117.md). Fuente nativa/Game/control y ambos puertos conservan el cuerpo final22 durante la peticion Task14; rechazan reclamaciones durante WALK y avisos que rebobinan la pose. Pasan 1757 pruebas/158 archivos y 17 especificas (13 incluidas); siete fallos de la seleccion ampliada se reproducen en el padre y siguen abiertos. Ambos WASM, regresion Home en GPU y build validados. Falta consumidor grafico Task desde22 detenido, restauracion, otros finales/puertas, productor/cohort ordinarios y recuperacion incremental integral de 3123. A6/A/B/C siguen abiertos.


Continuacion de Idle: [Home desde el paseo suspendido en el consumidor original](e-r3-native-idle-moving-home-consumer-20261117.md). Roster/Surface/puertos/Host conservan la presentacion suspendida y adquieren Home18 desde la pose real22. NVIDIA/Turing conserva 678 IDs de geometria/bancos, retira solo el dato de ruta22 sustituido y reutiliza shaders/pipelines. Cada bloqueo de 1800 ms conserva 54 frames; prepara 70 recursos de protocolo y 120 copias de uniformes/bindings (13664 bytes), sin asignaciones tras READY. Pasan 1727 pruebas/153 archivos y build. Tarea/restauracion movil, otros finales/puertas, productor/cohort ordinarios y recuperacion incremental integral de 3123 siguen pendientes. A6/A/B/C siguen abiertos.


Continuacion de Idle: [fuente tipada y peticion Home desde el paseo suspendido](e-r3-native-idle-moving-home-data-20261117.md). La lectura retenida22 conserva pose/fases/retry y distingue procedencia de permiso ejecutable. Proyeccion/peticion de Game y control directo mantienen el cuerpo durante Home pendiente; la suspension antigua sigue estricta. Pasan 1719 pruebas/152 archivos, standalone/pthread y build. La parada anterior se revalida en NVIDIA/Turing con los binarios nuevos: 678 IDs conservados y cero asignaciones tras READY; no es aun Home grafico. Faltan roster/Surface/GPU de este origen, tarea/restauracion/cohort/producer, otros finales/puertas y recuperacion incremental integral de 3123. A6/A/B/C siguen abiertos.


Continuacion de Idle: [parada movil con pose final en el consumidor original](e-r3-native-idle-stroll-stop-final-consumer-20261117.md). Transactor/puertos/Surface/Host adquieren los valores nativos finales sobre el actor retenido mientras avanzan autoridad y paseo. NVIDIA/Turing dibuja 54 frames durante 1800 ms de bloqueo, conserva 679 IDs y no asigna tras READY; prepara 68 recursos de protocolo y 138 copias de uniformes/bindings (18432 bytes). La pose se instala una vez en los snapshots existentes. Pasan 1709 pruebas/151 archivos y build. Puertas/NeedsPlan, Home desde suspension, tarea/restauracion/cohort/producer y recuperacion incremental integral de 3123 siguen pendientes. A6/A/B/C permanecen abiertos.


Continuacion de Idle: [template tipado de parada movil en el canal de terreno](e-r3-native-idle-stroll-stop-terrain-20261117.md). El slot existente conserva propietarios y efectos copiados, contabiliza los metadatos y exige el template exacto en preparador/ACK. Surface y el commit temporal siguen cerrados al relevo revalidado hasta integrar la pose final. Pasan 571 pruebas/42 archivos y build; la GPU anterior no se presenta como evidencia nueva. Faltan transactor y pose/fases/picking GPU finales con autoridad continua antes de Home; tarea/restauracion/cohort/producer y recuperacion integral de 3123 siguen pendientes. A6/A/B/C permanecen abiertos.


Continuacion de Idle: [template y recibo de parada movil en el canal directo](e-r3-native-idle-stroll-stop-publication-20261117.md). El mismo hold exige identidad preparada, version propia y atestacion final; rechaza sustituciones, omisiones y mezcla con cuerpos antiguos. El Host rechaza explicitamente esta familia hasta conectar la pose final. Pasan 556 pruebas/41 archivos y build, sin repetir la GPU del commit anterior. Faltan transactor/terreno y muestreo GPU final con autoridad continua antes de Home; tarea/restauracion/cohort/producer y recuperacion integral de 3123 siguen pendientes. A6/A/B/C permanecen abiertos.


Continuacion de Idle: [control directo de la parada movil preparada](e-r3-native-idle-stroll-stop-control-20261117.md). El permiso de metadatos conserva propietarios mientras avanza la autoridad; adquiere solo las revocaciones finales con su watermark y mantiene estricta la suspension anterior. NeedsPlan conserva el registro existente sin reloj de cuerpo. Pasan 399 pruebas/39 archivos, GPU previa con 679 IDs conservados y build. Faltan template/puertos y pose/fases/picking GPU finales con autoridad continua, antes de Home; tarea/restauracion/cohort/producer y recuperacion integral de 3123 siguen pendientes. A6/A/B/C permanecen abiertos.


Continuacion de Idle: [referencia tipada y adaptador de la parada movil](e-r3-native-idle-stroll-stop-data-20261117.md). Propietarios inmutables y poses copiadas conservan el sobre12; captura/revalidacion/cancelacion y recibo contrastan frontera, asignacion, cuerpo y generacion nativos sin historial nuevo. Pasan 269 pruebas/24 archivos, standalone/pthread, GPU anterior con 681 IDs conservados y build. Faltan template/puertos/control y admision GPU final con autoridad continua, antes de Home; tarea/restauracion/cohort/producer y recuperacion integral de 3123 siguen abiertos. A6/A/B/C no se cierran.


Continuacion de Idle: [revalidacion nativa de la parada movil](e-r3-native-idle-stroll-stop-revalidation-source-20261117.md). La fuente12 recompone la parada en la frontera final y conserva un origen preparado acotado. Rechaza el token anterior si cambia el cierre de cuerpos/motores y publica un recibo nativo preparado/adquirido. Pasan 1617 pruebas/142 archivos, ambos modulos, GPU previa con 681 IDs conservados y build. Falta la referencia tipada, refresco/admision GPU con autoridad continua y relevo Home; tarea/restauracion/cohort/producer y recuperacion integral de 3123 siguen pendientes. A6/A/B/C permanecen abiertos.


Continuacion de Idle: [suspension grafica del paseo en propietarios existentes](e-r3-native-idle-stroll-stop-consumer-20261117.md). Codec/canal de terreno/Surface adoptan la familia12 sin chunks ficticios; roster/picking usan la epoca del movimiento retenido. NVIDIA/Turing conserva 679 IDs, cero shaders/pipelines y cero asignaciones tras READY. Preparar crea 68 recursos de protocolo y 120 copias de uniformes/bindings del Host (13408 bytes). Pasa 231/21 y build. La autoridad se mantiene durante preparacion: falta revalidacion movil antes del relevo Home, ademas de tarea/restauracion/cohort/producer y recuperacion integral de 3123. A6/A/B/C siguen abiertos.


Continuacion de Idle: [parada explicita preparada del paseo en el mundo nativo](e-r3-native-idle-stroll-stop-source-20261116.md). La familia12 usa el cierre existente de cuerpos/puertas y su frontera exacta, sin obstaculo ficticio ni cambios de geometria. Conserva cuerpo/slot para Home y rechaza candidatos temporales obsoletos. Faltan codec/control/puertos, batch grafico sin terreno y relevo Home completo; tarea/restauracion/cohort/producer y recuperacion integral de 3123 siguen pendientes. A6/A/B/C permanecen abiertos.


Continuacion de Idle: [fuente Home desde el paseo suspendido](e-r3-native-idle-moving-home-source-20261116.md). La peticion Home existente conserva slot, cuerpo y pose/fases ejecutadas de 22 despues de la suspension preparada; valida asignacion y generacion exactas, sin inventar20/21 ni consumir RNG. Faltan su integracion control/Game/puertos/roster/Surface, tarea durante paseo, restauracion/cohort/producer y recuperacion integral de 3123; A6/A/B/C siguen abiertos.


Continuacion de Idle: [TaskStart actual en los puertos y consumidor originales](e-r3-native-idle-current-task-consumer-20261116.md). El relevo21 de origen22 a TaskStart14 conserva el actor, geometria y bancos existentes. NVIDIA/Turing conserva 582 IDs residentes, no crea shaders/pipelines al relevar y no asigna despues de READY; prepara 70 recursos de protocolo y copias internas de uniformes/bindings separadas. Faltan tarea/Home movil, restauracion/cohort/producer y recuperacion integral de 3123; A6/A/B/C siguen abiertos.


Continuacion de Idle: [fuente TaskStart desde la pose posterior al paseo](e-r3-native-idle-current-task-source-20261116.md). La asignacion pendiente conserva el ciclo21 de origen22 y su cuerpo; el preparador14 existente valida fases/presupuesto y adquiere la ruta sin una fuente inicial ficticia. Fuente/control directo probados en standalone/pthread. Faltan puertos/roster/Surface/GPU de este relevo, productor ordinario, restauracion movil y recuperacion integral de 3123; A6/A/B/C siguen abiertos.


Continuacion de Idle: [Home actual en Game y consumidor originales](e-r3-native-idle-current-home-consumer-20261116.md). Control/Game/puertos/roster/Surface adquieren Home desde el ciclo 21 real posterior al paseo 22, incluido el callback inmediato sin marcador REST manual. NVIDIA/Turing conserva 577 IDs de geometria/texturas y reutiliza programas en descanso/Home; dos conjuntos retirados fijos por actor, textura 22 retirada tras fence y cero asignaciones tras READY. Preparar aun crea uniformes/bind groups y datos Home. Faltan TaskStart actual, tarea/Home movil, restauracion/cohort/producer y recuperacion integral de 3123; cierres A6/A/B/C siguen abiertos.


Continuacion de Idle: [fuente Home desde el ciclo actual](e-r3-native-idle-current-home-source-20261116.md). La ABI nativa retiene cuerpo/pose/fases de 21 con origen 20/22 y prepara Home mediante la peticion/ruta existentes, sin historia de permisos ni nuevo cuerpo. Standalone/pthread y regresion validados; faltan control tipado, Game, roster/Surface y GPU de este caso. Productor ordinario, restauracion movil, recuperacion integral de 3123 y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [descanso tras paseo en consumidor y GPU originales](e-r3-native-idle-arrival-consumer-20261116.md). Terrain/kernel/roster/Surface usan el extremo real 22 y adoptan REST 21. NVIDIA/Turing conserva 533 IDs de geometria/bancos y reutiliza shaders/pipelines al volver al descanso; retira la textura 22 tras fence y no asigna tras READY. Retencion acotada de materiales compilados en el actor existente. Preparar aun crea buffers/bind groups. Faltan tarea/Home actuales, restauracion movil y cohort/producer ordinarios; recuperacion integral de 3123 y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [fuente actual tipada y relevo paseo-descanso](e-r3-native-idle-arrival-data-20261116.md). La union20/22 usa la pose ejecutada y secuencia real, sin historial de permisos. Control exige paseo admitido, RouteCompleted y watermark; transactor/puertos conservan WALK hasta el commit y Game proyecta REST despues. Repeticion y carga estacionaria nueva pasan en ambos modulos. Faltan consumidor original GPU, tarea/Home, restauracion movil y cohort/producer ordinarios. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [descanso nativo desde el extremo real del paseo](e-r3-native-idle-arrival-source-20261116.md). La fuente21 distingue20/22, conserva cuerpo/pose/fases y adquiere REST sin adelantar RNG durante preparacion. Repite ciclos y paseos desde la ultima posicion con metadatos acotados en standalone/pthread. Faltan union tipada, consumidor grafico y Game de ese origen, tarea/Home y restauracion/cohorte ordinarios. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [paseo preparado22 en Surface y GPU originales](e-r3-native-idle-stroll-surface-20261116.md). La publicacion nueva adopta WALK ejecutado y Surface vuelve a ready. NVIDIA/Turing conserva actor/geometria/bancos y los IDs residentes; distingue copias nativas de uniformes y verifica cero asignaciones tras READY. Tick ordinario, descanso/tarea/Home desde la pose actual y carga semantica siguen pendientes. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [vista ejecutada del paseo22 en Game y transporte vivo](e-r3-native-idle-stroll-live-game-20261116.md). Copia pose, fases y WALK de la fuente actual despues de la adquisicion; al llegar no adelanta REST ni RNG. El codec vivo valida la semantica sin handles/corredores. Cohorte del tick y guardado siguen cerrados hasta sus fuentes/restauracion; perder el propietario no permite fallback JS. Faltan Surface/hardware y relevos completos. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [paseo22 sobre el actor y bancos originales](e-r3-native-idle-stroll-roster-20261116.md). El reemplazo preparado conserva actor/geometria/indices y restaura material y visibilidad al cancelar. Exige ciclo21 y fase Game genuinos, recursos confirmados y asociaciones coincidentes; una liberacion vieja no retira al sucesor. GLB/roster/builders reales con renderer simulado: faltan Surface, Game22 y hardware. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [kernel, reloj y Host directo del paseo22](e-r3-native-idle-stroll-gpu-clock-20261116.md). Reutiliza el programa finito Home con permiso propio, conserva identidades al reajustar y usa el float enviado para picking. La retirada conserva el origen adquirido; el ciclo anterior sigue visible mientras se prepara. Fuente/puertos/Host reales con GPU simulada: faltan actor/Surface originales, hardware, Game y fuente estacionaria posterior. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [paseo22 en el transactor y los puertos existentes](e-r3-native-idle-stroll-admission-20261116.md). Prepara una vez, drena, revalida el programa nativo y publica asociacion/clock antes del relevo. Template, version y familia son propios; cancelacion y renovacion conservan cuerpo, destino y RNG. Fuente/control/canales reales con recibo simulado: faltan consumidor GPU22, Game y fuente estacionaria posterior. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [paseo22 en el control directo existente](e-r3-native-idle-stroll-control-20261116.md). La fuente publica su asociacion nativa exacta y el permiso distingue preparacion, adquisicion y presentacion instalada. Contrasta el WALK emitido y el ciclo presentado; rechaza programas alterados, bootstrap y watermark ajeno. Faltan transactor/puertos, consumidor GPU22, Game y fuente estacionaria posterior. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [referencia tipada y adaptador de la fuente del paseo22](e-r3-native-idle-stroll-data-20261116.md). Captura, revalidacion, cancelacion y lectura de la asociacion/pose reales usan handles y valores acotados, sin cadenas de permisos ni consumo de RNG en JS. La preparacion comprueba Game21 ejecutado; un arranque grafico con22 activo falla cerrado. Faltan transactor/puertos/control y consumidor preparado22, Game y fuente estacionaria posterior. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [fuente preparada del paseo nativo22](e-r3-native-idle-stroll-source-20261116.md). Ejecuta la decision WALK genuina sobre las reservas, reloj y cuerpo existentes; una revision de navegacion consulta el mismo destino sin consumir RNG. La llegada retiene el extremo y solo ofrece el REST deseado, sin permiso para ejecutarlo. Fuente standalone/pthread y regresion validadas; faltan referencia/adquisicion grafica22, Game y fuente estacionaria posterior. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [fase ejecutada21 y carga semantica en Game](e-r3-native-idle-cycle-game-20261116.md). El tick proyecta descanso/vigilancia y conserva la vigilancia terminada mientras REST o paseo esperan recursos; tarea y vencimiento de contrato usan los relevos genuinos. La carga reconstruye permisos nuevos y la misma intencion desde el RNG privado en ambos modulos. NVIDIA/Turing pasa REST y Home con Game, sin la asignacion manual anterior de la fase deseada; recursos residentes conservados y cero asignaciones tras READY. Paseo ejecutable/aproximacion/anclas, productor ordinario, recuperacion integral de 3123 y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [consumidor preparado 21 sobre el actor y Surface residentes](e-r3-native-idle-cycle-consumer-20261116.md). Descanso/vigilancia, siguiente REST y Home inmediato pasan en NVIDIA/Turing conservando los 533-577 IDs residentes de cada caso y sin copiar buffers estaticos ni texturas. El ciclo repetido reutiliza shaders/pipelines; se corrige la suciedad redundante de atributos de cultivos. Se contabilizan tambien las copias nativas de uniformes, distintas de los IDs de protocolo; cero asignaciones tras READY. Faltan proyeccion/persistencia Game21, paseo/aproximacion/anclas y productor ordinario. Recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [grafo de fase y reloj del consumidor directo 21](e-r3-native-idle-cycle-gpu-clock-20261116.md). El Host exige plantilla, reloj y adquisicion preparados exactos; acota solo la fase Idle y permite continuar al companero. Picking usa el float realmente enviado. La prueba de identidades conserva el buffer estatico y distingue la copia temporal de 16 bytes y su binding, sin confundir cero IDs nuevos con cero asignaciones GPU. Falta integrar roster/Surface originales, Game y evidencia en hardware; productor ordinario, recuperacion integral de 3123 recursos y cierres A6/A/B/C siguen abiertos.


Continuacion de la politica Idle: [familia 21 en el transactor y transporte existentes](e-r3-native-idle-cycle-admission-20261116.md). La propuesta comprueba cuerpo, pose, contrato, ancla y secuencia privada; prepara una vez, drena, revalida y publica el recibo nativo exacto. Los puertos conservan el tipo tambien al renovar recursos. La prueba usa fuente/puertos reales y consumidor simulado: faltan dibujo GPU21, proyeccion/persistencia de Game y evidencia en hardware. No se anuncia capacidad grafica ni cambia ningun cierre A6/A/B/C; productor ordinario y recuperacion integral de 3123 recursos siguen abiertos.


Continuacion de la politica Idle: [ciclo y siguiente peticion en el control directo existente](e-r3-native-idle-cycle-control-20261116.md). Los eventos llevan adquisicion y sucesor tipados; el permiso exige fuente previa admitida, secuencia, programa y reloj nativos exactos. Conserva el registro al esperar tarea/Home y congela la fase al interrumpir; otra adquisicion o retirada lo revoca. El baseline transporta datos sin conceder permiso y Host aun rechaza su arranque historico. Faltan consumidor/transactor preparados 21 y proyeccion/persistencia de Game; politica completa, productor ordinario y recuperacion integral siguen abiertos. Ningun cierre A6/A/B/C cambia.


Continuacion de la politica Idle: [ciclo temporal nativo con la secuencia privada original](e-r3-native-idle-cycle-source-20261116.md). La fuente prepara descanso/vigilancia completos sobre el cuerpo existente y resuelve una sola peticion posterior de descanso o paseo al llegar a su frontera. Conserva reloj, RNG privado, doce intentos locales y cuerpo; un paseo pendiente no concede movimiento. La fase retenida anterior ya no sirve como consumidor de este ciclo. Faltan control/consumidor preparados de la familia 21, proyeccion/guardado de Game, aproximacion, ejecucion del paseo, cambios de ancla y productor ordinario; ningun cierre A6/A/B/C cambia.


Continuacion de la politica Idle: [inicializacion estacionaria con la semantica original](e-r3-native-initial-idle-initialization-20261116.md). Una declaracion nueva puede inicializar descanso en su ancla real sin navegar, avanzar tiempo ni consumir RNG. Comparte el inicializador de Idle existente y publica Game solo tras aceptar la fuente nativa; rechaza actores que necesitan aproximacion y declaraciones ya pendientes. La politica temporal/Alert/paseo, aproximacion, productor ordinario y recuperacion integral siguen abiertos; no cambia ningun cierre A6/A/B/C.


Continuacion de Idle inicial: [consumidor preparado sobre el cuerpo inicial real](e-r3-native-initial-idle-body-consumer-20261116.md). Puertos, Surface, control y picking admiten descanso/vigilancia inicializados sin tarea/Carry previos y conservan actor/geometrias. NVIDIA/Turing: 98 recursos durante preparacion y cero tras READY; Home inmediato tambien conserva propietarios y usa 98/0. La fase privada permanece retenida: politica completa, productor ordinario, otras clases/puertas y recuperacion integral de 3123 recursos siguen abiertos. No cambia ningun cierre A6/A/B/C.


Continuacion de Idle inicial: [asociacion del cuerpo inicial en el control directo](e-r3-native-initial-idle-body-control-20261116.md). El registro existente exige peticion, adquisicion y reloj nativos exactos; conserva el cuerpo al pedir tarea/Home y revoca su permiso al relevarlo o retirarlo. Aun faltan transactor por puertos, consumidor preparado y politica completa; el bootstrap historico sigue rechazado. No cambia ningun cierre A6/A/B/C.


Continuacion de Idle inicial: [propiedad nativa del cuerpo inicial retenido](e-r3-native-initial-idle-body-source-20261116.md). La fuente admite descanso/vigilancia ya inicializados sobre el mismo cuerpo y reloj, conserva pose/fases/RNG y permite relevos reales a tarea o Home. La carga crea otra peticion; el bootstrap grafico aun rechaza esta clase. Faltan transactor/consumidor preparado y politica completa; no cambia ningun cierre A6/A/B/C.


Continuacion de Idle inicial: [variante compartida Idle/Alert sobre el actor residente](e-r3-native-idle-alert-variant-20261116.md). El selector existente prepara ambos clips originales, conserva actor/geometrias/materiales/clave estructural y permite revertir una vigilancia activa. Es preparacion grafica, sin permiso nativo nuevo ni consumidor Idle inicial completo. Faltan su admision estacionaria y politica completa; no cambia ningun cierre A6/A/B/C.


Continuacion de Idle inicial: [peticion pendiente en el control grafico existente](e-r3-native-initial-idle-control-20261116.md). Eventos y baseline transportan la referencia con cuerpo, ligada a sesion/secuencia/reloj, sin conceder ejecucion. Los relevos a Home/tarea revocan los datos anteriores y Home conserva exactamente cuerpo y pose. Faltan admision grafica inicial y politica completa Idle/Alert/paseo; no cambia ningun cierre A6/A/B/C.


Continuacion de Idle inicial: [espera en el reloj comun, tarea y Home](e-r3-native-initial-idle-clock-20261116.md). Game retiene cuerpo, fases y RNG mientras un companero admitido avanza. El vencimiento crea Home sobre la fuente real incluso antes del primer cuerpo; una tarea usa la admision pendiente existente. Nacimientos sin cuerpo se rechazan antes de alterar una cohorte viva. Faltan admision grafica inicial, politica completa de Idle y productor ordinario; no cambia ningun cierre A6/A/B/C.


Continuacion de Idle inicial: [declaracion de Game, comprobacion y carga semantica nueva](e-r3-native-initial-idle-game-20261116.md). Conserva pose, fases, RNG y ancla sin recuperar permisos anteriores; valida antes de sustituir la sesion y exige un mundo fisico nuevo. La clase aun rechaza avanzar Game antes de su admision preparada. Faltan reloj/cohorte, tarea/Home previo a READY, consumidor y politica completa de Idle; no cambia ningun cierre A6/A/B/C.


Continuación de Idle inicial: [petición semántica nativa sin historial ficticio](e-r3-native-initial-idle-request-20261116.md). Conserva pose, perfil, descanso/vigilancia, fases, RNG y ancla en el mismo propietario; el cuerpo queda retenido y una tarea real puede sustituir la petición mediante recursos pendientes. Pasan 732 pruebas y ambos módulos nativos. El proyector de Game, admisión gráfica y ejecución de los ciclos/paseo siguen pendientes; no se activa la partida ni cambia ningún cierre A6/A/B/C.

Continuación de Idle: [Home inmediato durante adopción de Surface](e-r3-native-idle-home-consumer-20261116.md) sobre el mismo cuerpo y actor. NVIDIA/Turing: 96/98 recursos al preparar Idle/Home, cero tras READY; 54 dibujos del Idle durante el bloqueo inicial de Home y 53 posteriores, con identidades, selección y drenaje conservados. Idle inicial, otras tareas/finales, puertas, productor ordinario y recuperación integral siguen pendientes. No cambia ningún cierre A6/A/B/C.

Continuación de Idle: [fin del contrato y nueva petición Home](e-r3-native-idle-home-20261116.md) sobre el mismo cuerpo, sin modificar la liquidación histórica. Pasan vencimiento diario y frontera horaria en ambos módulos, puertos reales con GPU simulada y roster original reversible. Falta el relevo inmediato durante adopción Idle en Surface y su comprobación en hardware; Idle inicial, otras tareas/finales, puertas, productor ordinario y recuperación integral siguen pendientes. No cambia ningún cierre A6/A/B/C.

Continuación de Home: [carga del regreso con petición nueva](e-r3-native-home-restoration-20261115.md), sin restaurar permisos anteriores ni fabricar una liquidación. La espera conserva cuerpo, pose y presupuesto incluso antes del primer reloj. NVIDIA/Turing: 100 recursos al preparar, cero después de READY y 53 dibujos durante bloqueo de 1,8 s; actores y lotes residentes conservados. Sustitución de una partida viva, Idle inicial/fin de contrato, puertas, productor ordinario y recuperación integral siguen pendientes; no cambia ningún cierre A6/A/B/C.

Continuación de Home: [restauración de trabajadores ya inactivos](e-r3-native-home-inactive-restoration-20261115.md). La carga declara su ausencia sobre el registro nativo nuevo, sin cuerpos, corredores o permisos gráficos anteriores; el reloj vacío existente admite la cohorte en casa y los compañeros activos conservan su admisión normal. Home aún en movimiento, productor ordinario y recuperación integral siguen pendientes; no cambia ningún cierre A6/A/B/C.

Continuación de Home: [retirada en el consumidor real](e-r3-native-home-absence-consumer-20261115.md), con paquete de ausencia y revocación nativa exactos. NVIDIA/Turing: cero creaciones al preparar y después de READY (2911 constantes), 52 dibujos durante bloqueo de 1,8 s, un actor retirado y los demás recursos conservados. La publicación antigua no lo resucita; selección y drenaje correctos. Restauración nueva, otras clases, productor ordinario y recuperación integral siguen pendientes; no cambia ningún cierre A6/A/B/C.

Continuación de Home: [ausencia reversible sobre el roster residente](e-r3-native-home-absence-roster-20261115.md). La captura restaura enseguida la visibilidad y selección anteriores; el commit nativo oculta el actor y la presentación permite retirar su propietario Home. No añade recursos de movimiento. Faltan el transporte/Surface, admisión directa y hardware de esta ausencia; la capacidad no se anuncia ni cambia ningún cierre A6/A/B/C.

Continuación de Home: [llegada y retirada nativa preparada](e-r3-native-home-arrival-source-20261115.md). El cuerpo permanece retenido hasta el commit de su extremo ejecutado; sólo entonces se elimina por el registro existente y se proyecta `home`. Una secuencia nativa distingue la retirada preparada de una etiqueta JS o fila sin cuerpo. La ausencia gráfica preparada sigue pendiente y los canales reales aún rechazan esa clase; no cambia ningún cierre A6/A/B/C.

Continuación de Home: [consumidor gráfico sobre el actor residente](e-r3-native-home-route-consumer-20261115.md), con plantilla y asignación directa reales. NVIDIA/Turing conserva actores y geometrías: 98 recursos al preparar, cero después de READY y 52 dibujos durante bloqueo de 1,8 s; selección y drenaje final correctos. La llegada/retirada, restauración nueva, productor ordinario y recuperación integral siguen pendientes. No cambia ningún cierre A6/A/B/C.

Continuación de Home: [corredor nativo y proyección en Game](e-r3-native-home-route-source-20261115.md) sobre el mismo cuerpo y protocolo común, sin tarea ficticia. La ruta y la retención de su extremo se validan en ambos módulos nativos; el consumidor gráfico, la retirada al llegar y la admisión nueva al restaurar siguen pendientes. No cambia ningún cierre A6/A/B/C.

Continuación de entrega con contrato terminado: [cuerpo retenido para Home](e-r3-native-delivery-home-pending-20261115.md). El resultado preparado conserva `returning`, cobra una sola vez y excluye nuevas tareas sobre el mismo cuerpo. NVIDIA/Turing: 96 recursos al preparar, cero después de READY y 50 dibujos durante bloqueo. La ruta Home ejecutable y su llegada siguen pendientes; no cambia ningún cierre A6/A/B/C.

Continuación del consumidor de entrega: [Carry → Idle → tarea genuina siguiente en el consumidor real](e-r3-native-delivery-live-consumer-20261115.md), para entrega sin puertas y contrato activo. Pasan 538 pruebas; NVIDIA/Turing conserva el actor y sus geometrías, con 96/98 recursos al preparar, cero después de READY y 52/54 dibujos durante bloqueos. Home, Idle inicial, puertas, productor ordinario y recuperación integral siguen pendientes; no cambia ningún cierre A6/A/B/C.

Continuación de la autoridad de entrega: [Carry → disponibilidad nativa → siguiente tarea](e-r3-native-delivery-settlement-20261115.md), con liquidación coherente y cuerpo conservado. El consumidor gráfico del relevo, Home, Idle inicial y productor ordinario siguen pendientes; no cambia ningún cierre.

Continuación de la entrega: [datos semánticos y liquidación sin efectos anticipados](e-r3-native-delivery-consequence-data-20261115.md), con el cálculo económico ordinario común y 50/50 pruebas. El relevo nativo/gráfico y el cobro preparado siguen pendientes; no cambia ningún cierre.

Continuación del consumidor: [Harvest → Carry con preparación incremental y selección GPU](e-r3-native-consequence-presentation-20261115.md), sobre el actor y lote existentes; 54 fotogramas durante bloqueo, cero asignaciones después de READY. Entrega preparada, productor ordinario y recuperación integral siguen pendientes; no cambia ningún cierre.

Actualizado: 2026-11-15. IDs acordados en la conversación; no se renumeran al avanzar.

Último incremento del camino crítico: [restauración de acciones con progreso y admisión nueva](e-r3-native-action-restoration-20261115.md), sobre el mismo propietario nativo y reloj común; productor ordinario, consecuencias preparadas y recuperación integral siguen pendientes.
Continuación de autoridad: [consecuencia nativa Harvest y propietario Carry](e-r3-native-harvest-consequence-source-20261115.md), con proyección en Game y transactor común. La preparación gráfica del cultivo/caja, sus consumidores y el productor ordinario siguen pendientes; no cambia ningún cierre.
Publicaciones ordinarias y aceptación integrada de personajes autónomos siguen pendientes; no cambia el recuento de cierres.

**Ningún punto principal está cerrado todavía.** Un subpunto marcado como nativo
implementado/validado no autoriza por sí solo activar autonomía GPU o retirar el
ejecutor protegido de producto. A6 incluye todas las intenciones y trabajadores.

## Vista de entrega y pendientes fijos

**Alcance actualizado:** los estados siguientes son evidencia de la
arquitectura anterior, no un porcentaje vigente de producto. Los cinco
hitos de [cierre vigente](A6-CIERRE-VIGENTE.md#4-prioridad-y-validación-de-cierre)
son los controles principales. En particular, los portones binarios
sustituyen los requisitos de motores y poses intermedias.

**Situación de producto:** las compilaciones de calificación seleccionan el perfil
WebGPU de Worker y su ciclo nativo. Hay recorridos ordinarios desde «Continuar» con
trabajadores, portones y oleadas que terminan con el mismo productor y Draw.
El perfil predeterminado sigue siendo `legacy`. La cobertura de intenciones,
biomas y fallos y la aceptación de cadencia siguen incompletas. Desde la petición
de cerrar e/f se han cerrado **0 de esos 2 subpuntos**.
En el desglose fijo de entrega, **e-R1, e-R2, f-R1, f-R2 y f-R3 están cerrados; quedan 3 de 8**.

**Niveles que no se suman:** A6 tiene 11 puntos principales, todos abiertos.
Dentro de A6-04, a–d están marcados implementados/validados en el dominio nativo
actual; e/f están parciales. Los IDs siguientes solo desglosan el alcance que ya
estaba dentro de e/f; no son funcionalidades adicionales ni renumeran A6-01–11.

Los recorridos de Farm con Draw remoto ya cubren dos solicitudes opuestas y
una contratación después de estacionar el primer cuerpo. Los controles retienen
READY y NVIDIA confirma ambos cuerpos, el portón y el drenaje. e-R3, e-R4 y
f-R4 conservan sus criterios de integración. [Recorrido y controles](native-farm-gate-aperture-20261121.md#contratacion-con-un-trabajador-estacionado).

El ensayo del 27 de noviembre dibujó Stop24 con el cuerpo y el motor todavía en apertura tras retener READY. También recargó Home18 con el portón a medio abrir y presentó la retirada de Home19. Idle22 se guardó y volvió a dibujar en una segunda época sin perder la pose, la fase ni el destino. Los tres recibos incluyen drenaje de Draw. Queda la aceptación de la partida ordinaria de los criterios e-R3, e-R4 y f-R4. [Stop24](performance/native-stop24-moving-gate-20261127.json) · [Home18](performance/native-home18-moving-gate-save-20261127.json) · [Idle22](performance/native-idle22-public-save-20261127.json).

El guardado de Desierto 983 incluye Home18 y la aproximación al centro. La recarga en NVIDIA presentó ambos relojes y el motor para el portón totalmente abierto y para la hoja abriéndose al 33,33 %. En este último caso la hoja mantuvo su hora original de apertura completa y la partida completó Home19, cuatro golpes y regreso civil a Idle. La pasada esperó a que quedara vacía la cola de admisión inicial. [Guardado de la huida activa con portón](desert-active-gate-checkpoint-20261127.md).

En el recinto pagado de Desierto 712, NVIDIA recargó el guardado con el trabajador ya refugiado y la hoja cerrándose desde el 66,67 %. El commit de kind12 registra en WASM el ticket exacto antes de publicarlo a Draw. El envío 18 presentó el motor a la hora del guardado, el 19 mostró el cierre y Surface confirmó el checkpoint 66 con el mismo ticket. La partida completó los dos golpes al centro y Draw drenó tras presentar la ausencia. [Recibo del cierre y checkpoint](performance/native-desert-enclosure-closing-checkpoint-20261201.json).

En el recinto sin cuerpos activos, NVIDIA sustituyó Draw al perderlo con READY12 retenido y también después de GO12 antes del primer envío. Con READY retenido, el primer dibujo mostró la hoja inmóvil a t=274,80 y el paso pendiente adquirió un ticket nuevo. Después de GO, el primer dibujo conservó el ticket original a la misma hora. En ambos casos la hoja cerró, el checkpoint 66 acreditó el ticket utilizado y el sustituto drenó. [Recibo de sustitución durante el cierre](performance/native-desert-unattended-gate-loss-20261201.json).

La recarga pública de Home18 conserva el ángulo guardado en el primer dibujo. WASM y las tablas de preparación y recuperación usan ese valor en edad cero, y el rumbo del tramo al avanzar. El control de dos portones conserva la pose exacta al publicar Home18 antes de consumir el paso retenido. En NVIDIA el trabajador volvió a casa por el portón 7 con el mismo cuerpo durante la marcha. [Recibo de recarga y ángulo de Home18](performance/native-desert-home-origin-20261201.json).

Al destruir Draw durante la recarga con READY de Home18 retenido, el sustituto presentó la hoja al 33,33 % y las dos poses a t=10,65. Solo después adquirió tickets nuevos, completó la apertura a t=11,05 y terminó la incursión y el regreso civil. [Pérdida antes de adquirir Home18](desert-active-gate-checkpoint-20261127.md#pérdida-de-draw-antes-del-go-de-home18-en-la-recarga).

Si Home18 ya está adquirido y el READY de Route26 sigue retenido, el primer envío del sustituto en NVIDIA preserva el ticket de Home18 y el motor. El facóquero adquiere un ticket nuevo tras ese envío. El control de CPU también pierde Draw tras dos pasos de 0,05 s con el motor en movimiento y conserva la edad de ambos recursos. [Pérdida antes de adquirir Route26](desert-active-gate-checkpoint-20261127.md#pérdida-de-draw-con-home18-adquirido-y-route26-pendiente).

Después de Home19, Desierto 983 se guardó desde aproximación, golpe y Retreat. Las tres recargas en NVIDIA conservaron la ausencia del trabajador y el portón abierto. El regreso consumió la retirada de la época nueva. [Guardado del refugio de Desierto](desert-sheltered-raid-checkpoint-20261127.md).

Desierto 983 también se guardó después de Stop24 con Home18 pendiente. La recarga en NVIDIA preparó Home y la aproximación antes de reanudar, y volvió al mismo centro por el portón original. [Guardado antes de Home18](raid-flight-pending-home-checkpoint-20261127.md).

Con la hoja de zarzas inmóvil al 31,58 %, NVIDIA verificó tres recargas. La primera tenía Home pendiente, la segunda ya tenía Home y la aproximación adquiridos, y la tercera se tomó tras Home19. Farm volvió a adquirir el motor del mismo portón en los tres casos. [Guardado de la hoja detenida](desert-frozen-gate-checkpoint-20261127.md).

### Componentes ya implementados, con sus límites

| Componente | Hecho | Límite de lo entregado |
|---|---|---|
| Geometría/reloj/política | Hojas autoradas, apertura de 0,6 s, proximidad, ocupación y espera en C++; mecanismo nativo marco/hoja/apoyo consumido por colisión y `NativeWall`. | El perfil de calificación ya lo usa en recorridos ordinarios de Desierto, Sabana y Manglares con apoyo certificado. Otros apoyos y la activación general permanecen en e-R3. [Sabana](performance/native-savanna-mobile-gates-20261203.json) · [Estuario](performance/native-estuary-palisade-20261203.json). |
| Barridos y protección | Contacto continuo contra cuerpos, objetos canónicos y otras hojas; veto previo de mutaciones incompatibles. La unión del mecanismo conserva todas sus regiones ocupadas. | No certifica apoyos arbitrarios/inclinados ni física de otras clases; se rechazan explícitamente. |
| Timetable y fases | Esperas iniciales/intermedias, admisión atómica opt-in por puertas cerradas, cierre previo conservado hasta la inversión y suspensión/reanudación del sufijo con fases/presupuesto acumulados. | La adquisición exige el mecanismo validado de e-R1. El recorrido de calificación de Sabana conserva el cruce al recargar, las reservas de dos motores al sustituir Draw y el paso de Farm a Home y regreso. Queda extender la evidencia a otras cohortes. [Dos motores](performance/native-savanna-two-mobile-gates-20261203.json). |
| Control directo y recibo GPU | Revocación por época/versión, canal independiente de preparación, frontera finita de tiempo ya ejecutado en nativo y recibo GPU ligado también a su versión de reloj. | f-R1 cerrado para el cohort nativo opt-in. Un recibo/reloj no resuelve todos los consumidores de producto, relevo ni aplicación gráfica de las mutaciones. |
| Propuesta y commit condicionado | Overlays, residencia, props y terreno: propuestas nativas no efectivas, tickets de un uso, preflight y commit tras quiescencia/drenaje GPU. Incluye publicación pthread. | Dominio nativo actual y un consumidor causal opt-in. Faltan consumidores/relevo y recursos gráficos coordinados; no activar en partida. |

Son cinco componentes agrupados para visibilidad, no cinco entregables de producto
cerrados ni una medida porcentual. Cantidades de pruebas/commits son evidencia,
no el indicador principal de avance.

### Entregables de cierre: 5 cerrados, 3 pendientes

Cinco cierres corresponden al alcance técnico histórico. Los tres pendientes
conservan su ID y se evalúan según la regla funcional de la tabla actualizada,
sin exigir la implementación antigua de los motores de puerta, paridad de
trazas ni un compromiso del efecto físico condicionado al visor.

Se mantienen estos IDs al avanzar. Algunos comparten
dependencias con A6-01/02/06/07/08/09; no se cuentan otra vez como trabajo nuevo.

| ID fijo | Entrega y estado | Criterio observable de cierre |
|---|---|---|
| **A6-04.e-R1** | **CERRADO — Mecanismo físico marco/hoja y apoyo 3D.** | Un estado nativo coherente define marco, hoja y apoyo para colisión y dibujo; validar los materiales móviles sin ignorar falsamente sus contactos propios. [Evidencia de las tres mallas reales WASM/WebGPU](performance/native-gate-mechanism-20261109.json). |
| **A6-04.e-R2** | **CERRADO — Aperturas futuras, reservas y admisión de cruces.** | Autorizar una ruta completa a través de puertas que inicialmente no estén abriendo; reservar el intervalo, impedir cierre sobre el cruce e invalidar/reanudar por eventos. [Aceptación nativa integrada y reproducible](performance/native-gate-crossing-resume-20261109.json). |
| **A6-04.e-R3** | Integración funcional de puertas con entidades y ciclo de vida. | Partida real con puertas binarias, navegación, llegadas, consecuencias, cancelación y restauración lógica; sin ejecutores específicos ni dos autoridades. |
| **A6-04.e-R4** | Aceptación integrada con personajes reales. | Campaña de cien noches con WASM/WebGPU Worker y Draw activos; comportamiento legal, progreso, guardado funcional y consecuencias únicas, sin paridad temporal exacta. |
| **A6-04.f-R1** | **CERRADO — Frontera causal de tiempo y comandos.** | Simulación y dibujo aplican avances, pausa, velocidad y revocaciones en una frontera segura; no presentar movimiento que ya no puede autorizarse ni corregirlo mediante rebobinado. [Ejecución real WASM/WebGPU y tres bloqueos de preparación](performance/native-causal-clock-20261109.json). |
| **A6-04.f-R2** | **CERRADO — Commit condicionado para las demás mutaciones.** | Extender la propuesta todavía no efectiva y su commit seguro a overlays, residencia, props y terreno, no solo al motor de puerta. [Seis casos WASM/WebGPU](performance/native-world-mutations-20261109.json). |
| **A6-04.f-R3** | **CERRADO — Todos los consumidores, relevo y fallos.** | La seguridad cubre consumidores activos/temporales, sustitución de Workers, pérdida de dispositivo y canal perdido o silencioso; un ACK viejo no permite aplicar cambios. [Relevo real WASM/WebGPU](performance/native-control-lifecycle-20261113.json) y [alcance/registro nativo](migration-checkpoint-20261113.md#cierre-del-criterio-de-seguridad-f-r3). |
| **A6-04.f-R4** | Presentación desacoplada de las mutaciones. | La simulación progresa con la preparación gráfica retenida o el dispositivo perdido, y Draw se reconstruye desde el estado vigente sin condicionar el efecto lógico ni duplicarlo. Evidencia histórica: [Retirada de Zarzas con Idle adquirido](performance/native-solid-wall-removal-20261204.json). [Derrumbe automático con Idle adquirido](performance/native-solid-wall-ruin-20261204.json) y [con Task14 en marcha](performance/native-solid-wall-ruin-task14-20261204.json). [Caducidad de Escudo tras perder Draw antes de READY con Strike27 protegido](performance/native-shield-expiry-before-ready-20261207.json). |

Al perder Draw antes de adquirir el derrumbe automático de Zarzas, la autoridad
conserva el muro en colapso y su huella. Game publica el prefijo ya avanzado y
conserva los 0,01 s pendientes del paso. El relevo exige el Idle adquirido, el
reloj de corte y un puerto de preparación activo. El nuevo ticket ejecuta el
mismo subpaso y confirma un solo `StructureRuined`. Los controles con Draw
determinista cubren la pérdida con READY retenido y el ACK del fence que llega
después de reclamar la pérdida. En NVIDIA el cuadro 1 del sustituto presentó
el mismo Idle en t43,74 y el cuadro 3 presentó la ruina en t43,75, con un
ticket nuevo. Se pudo seleccionar la ruina y el checkpoint ya carecía de su
proxy. Esa pasada se detuvo antes de comprobar el drenaje.
[Recibo y límites del recorrido](performance/native-solid-wall-ruin-ready-loss-20261204.json).

Al perder Draw tras adquirir ese derrumbe, la huella ya retirada y el Idle
pertenecen al mismo corte. La autoridad conserva el ticket, exige la malla de
ruina admitida en Surface y espera la prueba de dibujo antes de reanudar. El
control determinista rechaza una frontera anterior y un paquete sin el reloj
del trabajador. El sustituto reanuda el paso ordinario una vez, con el único
`StructureRuined` del GO original. En NVIDIA el dispositivo original se
destruyó con el ticket 5 instalado, antes de dibujar la ruina. El primer
cuadro del sustituto presentó ese ticket, el cuerpo 1 y la malla de 3.175
triángulos a t43,75. La primera pasada terminó antes de los controles de
selección y drenaje; la segunda se detuvo al abrir «Continuar».
[Recibo y límites del recorrido](performance/native-solid-wall-ruin-go-loss-20261204.json).

En las dos repeticiones en NVIDIA con `f9dc31dd8`, el primer envío del
sustituto conservó el cuerpo 1 de Idle21. Con READY retenido, el primer
envío quedó en t43,74 y el nuevo ticket 6 presentó la ruina. Tras GO se
conservó el ticket 5 y el primer envío del sustituto llegó en t43,80. Game
confirmó un solo `StructureRuined` a t43,75 en cada caso. Ambas pasadas
sometieron el rayo del cliente y seleccionaron la ruina de `structure-749`.
El menú drenó el consumidor
sustituto y la lectura de la ranura persistida confirmó 0 HP y la ausencia
del proxy y de su propietario nativo. Pasaron 42 pruebas de barreras y
recuperación.

Desde Continuar en Desierto 983, el derrumbe de Zarzas conservó Task14
durante la marcha del trabajador. Con READY retenido a t43,74, seguían
presentes el muro y el cuerpo 1. El primer envío de la ruina fue el 50,
con ticket 3 a t43,75. La misma generación 3 del slot 0 pasó de 0,79 a
0,80 s de edad de dibujo. Surface adoptó la malla de 3.175 triángulos
preparada para ese envío. Game registró un único `StructureRuined`. El
rayo seleccionó la ruina y la salida drenó Draw y guardó al trabajador
en la misma tarea, con la defensa a 0 HP y sin proxy ni dueño nativo.

Al perder Draw con READY retenido, el sustituto presentó Task14 a
t43,74, con el muro aún en colapso. Hosted repuso los 0,01 s pendientes
y el cuadro 3 mostró la ruina a t43,75 con el ticket nuevo 4. Tras perder
Draw después de GO, el sustituto conservó el ticket 3 del
derrumbe y la generación 3 de Task14 sobre el cuerpo 1. El primer envío
presentó la malla de 3.175 triángulos y la edad del trabajador a t43,80.
En ambas pasadas NVIDIA, Game confirmó un solo `StructureRuined` a
t43,75. Se pudo seleccionar la ruina, drenar el sustituto y guardar la
misma tarea, con la defensa a 0 HP y sin proxy ni dueño nativo. El
control determinista cubre también la pérdida con el ACK del fence en
vuelo y comprueba que solo se repone el subpaso pendiente.
[Recibo y controles del relevo con Task14](performance/native-solid-wall-ruin-task14-loss-20261204.json).

La comprobación nativa compara la pose de cada ruta adquirida al cruzar el
subpaso y exige que las revisiones de entidades, cuerpos y residencia
correspondan exactamente al movimiento observado. Con Task14 aún pendiente,
NVIDIA presentó el derrumbe a t43,75 con el cuerpo 1 y la edad congelada de
Idle21. La preparación se canceló y después se admitió una sola vez la
misma solicitud Task14. El control determinista cubre la cancelación tanto
durante la preparación como con el READY de Task14 retenido.
Al perder Draw con el READY del derrumbe retenido, el primer cuadro del
sustituto usa el ciclo Idle21 acreditado por WASM, con la edad congelada al
solicitar Task14. En NVIDIA, el relevo conserva el cuerpo y el muro a t43,74
y repone 0,01 s con el ticket nuevo 7. Tras GO, el primer cuadro del sustituto
presenta la ruina con el ticket 6 instalado y la misma edad de Idle21.
Ambos recorridos readmiten la solicitud original una sola vez y completan
selección, guardado y drenaje. Los controles deterministas cubren también
el fence en vuelo y el cierre del preparador antes de que Hosted pida el
relevo tras GO. Quedan los demás orígenes de Idle y rutas civiles, las
acciones, la incursión, los portones y los derrumbes simultáneos.
[Recibo del relevo con Task14 pendiente](performance/native-solid-wall-ruin-frozen-task14-loss-20261204.json).
[Recibo del origen WALK fallido](performance/native-solid-wall-ruin-failed-walk-loss-20261204.json).

Un WALK local restaurado cuyo destino está ocupado ya admite el descanso
certificado por WASM. Si se solicita Task14 y Draw se pierde durante el
derrumbe, el reemplazo conserva la petición WALK que originó Idle21 y
muestrea el cuerpo a la hora de la solicitud Task14. El control de Desierto
983 añadió un segundo muro para ocupar ese destino. En NVIDIA, READY
retenido repuso 0,01 s con el ticket 5 y GO conservó el ticket 4. Ambas
pasadas conservaron el cuerpo 1 y readmitieron la misma solicitud de
cosecha. Cada una confirmó una ruina, selección, guardado y drenaje.

Con una cosecha Action15 ya adquirida, el derrumbe de otro muro conserva la
asignación, el cuerpo y la edad del clip. WASM coteja que el cuerpo siga
inmóvil y que el subpaso termine antes de completar la acción. El Host
rechaza una acción dirigida al propio muro en el relevo. Los dos cortes
deterministas recuperan la misma cosecha y aplican un solo `CropPicked`.
Desde un guardado con 0,15 s de cosecha, NVIDIA recuperó el cuerpo 1
con la edad de dibujo correspondiente a cada corte. En READY repuso
0,01 s con el ticket 4. Tras GO conservó el ticket 3. Ambas pasadas
presentaron la ruina a t47,45 y completaron selección, cosecha, guardado
y drenaje. El contraste del primer timeout mostró que la sonda retenía
el READY de la ruina a t46,55 hasta ver una cosecha que se adquiría después.
Al dejar avanzar el mismo caso, Draw presentó primero la ruina y la partida
registró una cosecha. En un segundo control desde antes de solicitarla,
con 8,30 s de colapso en el fixture, Draw presentó Action15 sobre el
cuerpo 1 a edad cero en t50,15. El primer envío de la ruina, en t50,65,
conservó esa asignación y dibujó la cosecha a edad 0,50. Hosted confirmó un
`StructureRuined` y un `CropPicked`. Dos recorridos adicionales iniciaron
la cosecha en directo y destruyeron Draw durante el derrumbe. El corte en
READY recuperó 0,01 s con el ticket 10 y el corte tras GO conservó el
ticket 9. Ambos conservaron el cuerpo 1, permitieron seleccionar la ruina,
guardaron la cosecha y drenaron. Cuando Action15 termina durante el
subpaso de ruina, la autoridad conserva el cuerpo y su pose terminal hasta
admitir la consecuencia de la cosecha. Dos regresiones con Game, WASM y
Host determinista acreditan el instante y la pose al recuperar en READY
y tras GO, además del evento de ruina, una sola cosecha y una sola carga.
NVIDIA repitió ambos cortes desde un guardado con 0,15 s de cosecha previa.
La ruina se presentó a t48,30. Ambos recorridos verificaron selección,
guardado y drenaje.
Cuando el contador vence en el subpaso siguiente, Action15 aún conserva
el cuerpo si su consecuencia sigue pendiente. La reserva de la ruina
cancela esa preparación y la consecuencia se prepara de nuevo después.
Surface coteja los dos contadores y verifica que vencen dentro del
subpaso. La ruina conserva la hora final de Game. NVIDIA recuperó la pose
terminal en READY y tras GO desde el mismo guardado. Ambos envíos de
ruina se presentaron a t48,32, y cada recorrido verificó una cosecha,
selección del muro derruido, guardado y drenaje.
[Recibo de Action15](performance/native-solid-wall-ruin-action15-loss-20261204.json).

Si el trabajador ya lleva la caja, el derrumbe conserva Carry16 con el
mismo cuerpo y generación de ruta. En Desierto 983, NVIDIA presentó el
derrumbe a t55,05 con un ticket nuevo tras perder Draw en READY y con el
ticket adquirido al perderlo tras GO. Ambos sustitutos completaron una
sola entrega, seleccionaron la ruina y confirmaron guardado y drenaje.
La preparación de ruina da prioridad a la admisión pendiente del propio
muro cuando aún muestra una variante previa del colapso. Se conserva
el subpaso original y se vuelve a validar el propietario antes de
capturar su reemplazo.
[Recibo y controles del relevo con Carry16](performance/native-solid-wall-ruin-carry16-20261205.json).

Si Home18 alcanza el refugio sin portones durante el subpaso, la
ruina conserva su pose final y la generación del corredor. Home19
retira el mismo cuerpo después. El Host determinista acreditó ese orden
a t52,42. NVIDIA presentó el mismo caso a t54,97, con fin de Home18 a
t54,96526 y un solo evento de derrumbe, refugio confirmado, checkpoint y
drenaje. El arnés fijó el temporizador del muro tras adquirir la ruta.
Con READY retenido, el reemplazo presentó el mismo Home18 antes del
derrumbe, adquirió otro ticket en t54,72 y llegó al refugio. Tras GO,
la pérdida del preparador permite volver a preparar Home19 después de
presentar la pose final retenida. NVIDIA presentó el ticket original en
el cuadro 1 del sustituto y confirmó refugio, checkpoint y drenaje.
[Recibo y alcance](performance/native-solid-wall-ruin-home18-endpoint-20261205.json).

Si Home19 ya ha retirado el último cuerpo, kind2 derrumba la Zarza y
el relevo de Draw conserva la ausencia acreditada del trabajador. Con
READY retenido, NVIDIA presentó el mundo anterior en el cuadro 1 y
consumió el subpaso a t72,35 con un ticket nuevo. Tras GO, el cuadro 1
presentó el ticket original a t60,35 y la malla de 3.175 triángulos.
Ambos casos confirmaron un solo derrumbe, checkpoint sin el obstáculo
y drenaje. [Recibos y alcance](performance/native-solid-wall-ruin-after-home19-20261205.json).

Dos Zarzas pueden seguir en colapso a la vez. Si terminan en subpasos
distintos, cada una adquiere su propio ticket. En NVIDIA el mismo Draw
presentó los tickets 9 y 10 a t60,35 y t61,15, con checkpoint sin ambos
obstáculos y drenaje. [Contraste](performance/native-solid-wall-ruin-after-home19-20261205.json).

Si los dos subpasos pertenecen a una misma orden, Hosted publica el
primer ticket antes de reencolar el intervalo pendiente. Cuando se corta
el subpaso en la caducidad de un Escudo, Hosted conserva su último tramo
antes de reanudar los pasos ordinarios. NVIDIA verificó el caso de las
dos Zarzas en una sola orden. [Recibo](performance/native-wall-advance-partition-20261205.json).

Si terminan en el mismo subpaso, un único ticket acredita los dos
dueños. En el primer evento de Game sigue presente el obstáculo del
segundo muro. El reloj confirmado avanza una vez, después de ambos
eventos. NVIDIA verificó el relevo con READY retenido y tras GO, con
un evento por pared y ambas ruinas al mismo instante de simulación.
[Recibo y límites](performance/native-simultaneous-wall-ruin-20261205.json).

Si una Zarza se derrumba al vencer un Escudo civil, una sola
preparación gráfica reúne la malla de ruina y la retirada de la cúpula.
El muro pierde su obstáculo en el evento de Game. El Escudo conserva
su polígono hasta que se confirma el reloj del mismo subpaso. NVIDIA
verificó ambos cortes de Draw desde «Continuar». [Recibo](performance/native-wall-and-shield-expiry-20261205.json).

Si el Escudo vence primero con las Zarzas aún en colapso, el tramo que
resta del subpaso vuelve a Hosted después de publicar la caducidad. La
autoridad conserva al trabajador ya refugiado comprobando su registro
inactivo en WASM. NVIDIA presentó la caducidad y los dos derrumbes con
tres tickets distintos. [Recibo](performance/native-shield-before-wall-20261205.json).

Si la última Zarza cae primero, la caducidad civil aún adquiere y
presenta su propio ticket. Al registrar la retirada de la cúpula, el
coordinador verifica su propietario y que permanezca oculta, sin
revalidar pipelines para dibujarla. NVIDIA verificó ambos tickets desde
«Continuar», el checkpoint y el drenaje. [Recibo](performance/native-wall-before-shield-20261205.json).

En el cambio de turno a t250, la caducidad conserva la petición de Home18
del civil que tenía Idle21 adquirido. La autoridad coteja el cuerpo, la
pose y la secuencia del ciclo con la solicitud nueva antes de retirar el
Escudo. NVIDIA presentó la caducidad, Home18 y Home19 desde «Continuar».
[Recibo y alcance](performance/native-shield-workday-home-20261205.json).

Si se pierde Draw tras GO, el primer envío del sustituto conserva el
ticket adquirido. La autoridad retiene la solicitud Home18 hasta validar
el cuadro de recuperación. NVIDIA confirmó el mismo cuerpo hasta Home19,
el checkpoint y el drenaje. Con READY retenido, el cuadro 1 del sustituto
mostró Idle21 a t43,070 con el ticket 4. La caducidad se readmitió con el
ticket 6 a t43,075. Home18 y Home19 conservaron el cuerpo 1 y el checkpoint
confirmó la retirada del Escudo antes del drenaje.
[Recibo y alcance](performance/native-shield-workday-home-go-recovery-20261205.json).

Si el civil ya está refugiado, la primera mutación de una partida recargada
puede retirar el Escudo al terminar el turno, también junto con una Zarza que
vence a la vez. Si se pierde Draw con ese READY retenido, el cuadro 1 del
sustituto conserva el refugio sin ticket mundial y la retirada se readmite.
Tras GO, el cuadro 1 conserva el ticket adquirido. NVIDIA verificó ambos
relevos, un único derrumbe, el checkpoint y el drenaje.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

Sin derrumbe, el Escudo tiene su propio ticket kind4 en el mismo cambio
de turno. Si Draw se pierde con READY retenido, el cuadro 1 del sustituto
repone el Escudo y el cuadro 2 presenta la retirada readmitida a t53,875.
Tras GO, NVIDIA presentó el ticket original en el cuadro 1, con el reloj
ya en t53,900 porque Hosted había completado el tramo restante. El
checkpoint conservó las dos murallas y excluyó el Escudo en ambos casos.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

Entre cambios de turno, la caducidad de un Escudo con los civiles
refugiados readmite el mismo subpaso a velocidad normal y a ×5. Si un
hechizo agrícola termina antes, Hosted confirma ese hecho primero. Si
un cultivo madura en el subpaso del Escudo, WASM acepta únicamente el
alta de un trabajo agrícola sin asignar. El relevo conserva el reloj
del ticket y el orden de los hechos de Game.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

A ×5, la Zarza y el Escudo también comparten un ticket kind2 cuando
vencen en el mismo subpaso con el civil refugiado. WASM y Draw cotejan
la tasa y la duración del intervalo. Desde «Continuar», NVIDIA repuso
el mundo anterior al perder READY y presentó el ticket original en el
primer cuadro al perder Draw tras GO. Ambos relevos confirmaron una
ruina, conservaron la muralla de control y drenaron.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

Si el Escudo vence primero a ×5, la Zarza que cae después tiene su propio
ticket kind2. Con READY retenido, el sustituto conserva el ticket kind4 del
Escudo ya retirado y readmite el derrumbe en el subpaso de Game. Tras GO
conserva el ticket kind2 adquirido. Los controles deterministas cubren
una y dos Zarzas después de kind4 y una Zarza en la primera mutación de
una partida sin Escudo, con el civil refugiado.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

Si Multiplicar vence 3 ms antes de una Zarza y un Escudo simultáneos a ×5,
Game confirma primero el final del hechizo agrícola y reserva el
subpaso siguiente para el ticket conjunto. Hosted conserva la duración
pendiente del subpaso al recuperar READY y antes de avanzar el resto de
la orden. Las regresiones también cubren la cola ante un derrumbe sin
Escudo.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

Si la Zarza y el Escudo vencen juntos al amanecer a ×5, la ruina se
confirma antes del evento de cambio de día en el mismo subpaso. Tras GO,
el relevo acredita el día, la plantilla vacía y el ticket adquirido.
Con READY retenido conserva el refugio anterior hasta readmitir la
retirada. La cinemática espera a que el sustituto acepte comandos.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

En ese mismo amanecer, la caída aislada de una Zarza adquiere kind2 y
una caducidad aislada de Escudo adquiere kind4. Cada relevo verifica la
identidad del obstáculo y la plantilla del turno correspondiente.
Se conserva la reserva hasta el subpaso de Game, siguiendo la separación
entre encolar la retirada y revalidar su referencia al consumirla que
usa [Detour TileCache 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L449-L461)
en su [bucle de actualización](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L502-L554).
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

Tras perder Draw después del GO de la Zarza, la misma partida en NVIDIA
salta la cinemática y contrata a una trabajadora en el día 16. El
sustituto presenta Task14 y Action15 a edad cero sobre su mismo cuerpo.
Game registra un cobro de 30 monedas y un solo riego. El guardado y
drenaje pasan. El Host determinista verifica también el turno nuevo
tras perder READY.
[Recibo y alcance](performance/native-wall-and-shield-expiry-20261205.json).

[Recibo de Task14 pendiente](performance/native-solid-wall-ruin-pending-task14-20261204.json).
[Recibo de Task14 y contraste de arranque](performance/native-solid-wall-ruin-task14-20261204.json).
[Con READY retenido](performance/native-solid-wall-ruin-ready-loss-20261204.json) ·
[Tras GO](performance/native-solid-wall-ruin-go-loss-20261204.json).

La compra de un vano fijo de adobe o piedra entra ahora por la preparación
de kind2. Conserva los dos pilares sólidos y la envolvente que permite el
paso a trabajadores y lo bloquea para animales. No necesita reloj de hoja.
En NVIDIA, ambas compras presentaron el vano con los relojes de Task14,
Home18 y el portón móvil anterior a la hora del guardado. WASM standalone
y pthread comprobaron el cruce del trabajador, el veto al facóquero y el
rechazo de un recibo ajeno. La recarga con la autoridad real conservó los
tres IDs y el cargo. Queda la aceptación integrada de e-R3, e-R4 y f-R4.
[Recibo y alcance de los vanos fijos](performance/native-fixed-gate-purchase-20261203.json).

La retirada de esos vanos también usa kind2. READY conserva el vano, los
tres IDs y el saldo. El GO elimina los dos pilares y la envolvente exacta,
abona una vez y presenta la ausencia. En NVIDIA, con ambos READY retenidos
unos 800 ms, el cuadro 36 presentó el ticket 9 con los mismos relojes de
Task14, Home18 y el portón móvil. Standalone y pthread comprobaron que el
facóquero recupera el paso y que un ticket ajeno o el commit genérico no
pueden retirar el vano. El guardado posterior conserva la ausencia y el
contador de IDs. El recibo incluye el fallo anterior de recuperación cuando
la pareja perdía Draw después de comprar o retirar el vano.
[Retirada y corte de recuperación](performance/native-fixed-gate-removal-20261203.json).

El relevo tras una compra o retirada confirmada conserva la prueba nativa de
esa mutación y recupera juntos Task14 y Home18. El sustituto acredita el mundo
vigente y presenta los dos relojes de ruta y el único motor compartido en sus
fronteras originales. Los controles con el guardado real, WASM y cola GPU
determinista rechazan el cuadro incompleto y el motor de otra frontera, y
después reanudan la partida desde la misma pose. Este corte empieza tras el
primer dibujo válido de la mutación, con la pareja civil ya adquirida.
Pasaron 129 pruebas de recuperación y control de rutas. En NVIDIA, se
destruyó Draw tras presentar la compra en piedra y, en otra ejecución, la
retirada en adobe con READY retenido. En los dos relevos, ambos fences
acreditaron el primer dibujo del sustituto a t10,90, con los cuerpos y fases
originales, un único motor y el ticket exacto de la geometría. La partida
reanudó el reloj, confirmó Home y volvió al menú.
[Recibo de recuperación en NVIDIA](performance/native-fixed-gate-recovery-20261203.json).

También se recupera una mutación confirmada cuyo paquete sigue pendiente de
dibujo. Si el comando conserva la cabeza de la cola, la autoridad retiene
su suspensión hasta recibir el primer dibujo del sustituto y sus recursos.
El comando conserva un solo apunte en el libro y el paquete anterior se
rechaza al retirar Draw. En NVIDIA se destruyó el dispositivo en el GO de
la compra en piedra y de la retirada en adobe, antes de enviar el paquete a
la GPU y con el fin del comando todavía retenido en Hosted. Ambos relevos
acreditaron las dos asignaciones y el motor, continuaron hasta Home y
recibieron el acuse de cierre del sustituto. La medición de cadencia sigue
abierta.
[Recibo de pérdida entre GO y el primer dibujo](performance/native-fixed-gate-committed-loss-20261203.json).

Si una compra de vano fijo con rutas conservadas pierde Draw antes de GO,
la autoridad cancela su propuesta y mantiene la suspensión hasta el relevo.
Los tres controles con WASM conservan el saldo, los IDs y la geometría.
Cuando el comando ya tiene secuencia, su rechazo se publica en ella. En
NVIDIA se verificaron los cortes antes de READY, tras READY y con el fence
del comando pendiente. En el último, el cierre del canal hizo fallar el
comando antes de que el relevo reclamara la cola. Los tres sustitutos
presentaron las dos rutas y el motor en el mundo anterior, reintentaron la
misma compra una vez, continuaron hasta Home y confirmaron el cierre. El
control antes de READY también entregó la respuesta tardía al receptor
retirado y comprobó que la compra seguía pendiente de un nuevo ticket.
[Recibo de pérdida durante la preparación](performance/native-fixed-gate-prepare-loss-20261203.json).

La certificación de rutas distingue la envolvente del vano fijo de un
overlay suelto. El trío de barreras conserva su identidad al adquirir la
compra y al recargar el guardado. Farm23 y Home18 pueden atravesar la
envolvente si el disco del trabajador evita ambos pilares. El animal
continúa sujeto a las tres barreras. En el control diurno de Desierto, el
mismo trabajador cruza en ambos sentidos, vuelve a Idle tras la incursión y
repite el recorrido al recargar. Con Piedra, el facóquero parte de la misma
posición y mantiene el objetivo del control sin vano. Su ruta cruza el plano
del vano en x=−11, frente a x=−17 en el control. Los binarios standalone y
pthread comprueban también que un overlay con el mismo permiso y sin el
trío acreditado sigue rechazando la ejecución. La recarga desde el menú
presentó Farm23 cruzando el vano en NVIDIA. La primera sesión se quedó
en la transición de Farm a Home durante la incursión.
[Control de rutas y recibo físico](performance/native-fixed-gate-crossing-20261203.json).

El vano fijo de Adobe centrado en x=−14, z=8,2 también completó el
recorrido diurno de Desierto 983 desde Continuar en NVIDIA. Farm23 y
Home18 cruzaron el vano con el cuerpo 1. Desde el lado sur, la incursión
terminó a las 159,77 s del día. El mismo trabajador volvió a Idle con su
contrato, sin heridas, y el menú confirmó el drenaje. Desde el norte, el
facóquero pasó a 1,322 m como mínimo de las tres barreras con radio de
1,1 m. Draw confirmó ambos lados del plano y la ausencia tras Retreat.
En ese recorrido RaidEnded llegó a las 264,99 s del día, después del
fin del turno a las 250 s. La sonda esperaba un regreso que la regla de
Game ya descartaba y terminó sin medir el drenaje de ese caso.
El control determinista verificó para Adobe y Piedra la distancia barrida
de todo el corredor animal, la identidad de los tres IDs al recargar y el
relevo tras cancelar un Stop24 retenido. Pasaron 25 pruebas.
[Recibos de Adobe](performance/native-fixed-adobe-day-flight-20261203.json).

La repetición norte con el árbitro de fin de turno corregido confirmó el
cierre por el menú en NVIDIA. Farm23 y Home18 cruzaron el vano con el
cuerpo 1. El disco de radio 1,1 m del facóquero rodeó las tres barreras,
con una distancia mínima de 1,322 m medida desde el centro del cuerpo.
Hubo cuatro impactos en el centro, que quedó a 520 HP. A t178,15 el
cuadro 807 ya presentaba la ausencia del animal. El trabajador seguía
refugiado e ileso, con el reloj del día a 268,35 s y el turno acabado.
[Ausencia y acuse de cierre](performance/native-fixed-adobe-north-shift-drain-20261206.json).

El contraste de ambas capturas norte situó la primera diferencia de pose
en Home18. En la primera, el primer Stop24 quedó obsoleto y Home18 partió
del extremo de Farm23. Con Game, WASM y Host determinista, retener READY
reproduce la desviación con la misma versión y el mismo evento de
nacimiento. El candidato privado reutiliza la frontera exacta del
nacimiento y conserva la pose de Home18 a t13,40. Con READY directo y
retenido coinciden los cuatro impactos y RaidEnded a t55,69. Faltan
los cortes de pérdida de Draw y el contraste físico del candidato.
[Contraste de Stop24](performance/native-fixed-adobe-stop24-determinism-cut-20261206.json).

La ruta de producto de los vanos fijos usa esa frontera también al
recuperar Stop24, Home18 o Approach26. Si la aproximación aún encuentra
ocupado el corredor, Home18 continúa hasta que WASM lo admite. Los
controles de Adobe y Piedra retienen READY y conservan la pose y la hora
de Home18. En NVIDIA el primer cuadro del sustituto volvió a dibujar
Farm23 a t13,40 y Home18 se adquirió a edad cero en ese corte. El control
de producto llegó al primer Approach26 y drenó al volver al menú. En la
pasada extendida Approach26 se presentó a edad cero y una preparación
posterior agotó su plazo a t96,05. [Recibo y corte posterior](performance/native-fixed-passage-stop24-recovery-20261207.json).

El seguimiento de Desierto 983 aisló un redondeo al agotar un tramo de
Draw. El cuadro ordinario pendiente retenía la preparación de Strike27
porque el reloj quedaba una unidad de representación antes del extremo
autorizado. Con el extremo exacto, el sustituto presentó el primer cuadro
de cada Strike27 a edad cero, completó la retirada y la ausencia del
animal, y drenó desde el menú con el civil refugiado.
[Recibo](performance/native-desert-approach-clock-horizon-20261207.json).

Con el vano fijo de Piedra en el mismo centro de Desierto 983, el sustituto
de NVIDIA dibujó Farm23 en el corte de Stop24 y readquirió Home18 en el
mismo cuerpo. El facóquero de radio 1,1 m rodeó las tres barreras con una
distancia mínima de 1,122 m. El centro quedó a 520 HP y el trabajador
volvió a Farm e Idle sin heridas. El menú confirmó el drenaje. En CPU,
retener READY 65 turnos conservó la pose de Home18 y los hechos de la
incursión. [Recibo](performance/native-fixed-piedra-stop24-recovery-20261207.json).

El corredor mixto de Desierto 983 cruza el vano fijo de Adobe en z=11,55 y
el portón móvil en z=8,2. El guardado público fijó Farm23 entre ambos a
t10,50, z11,40 y con la hoja al 21,58 %. En NVIDIA, la recarga presentó
esa pose y apertura en el primer dibujo, con Farm23 a edad cero y
un único reloj de portón. Home18 cruzó ambos vanos al huir, sobre el mismo
cuerpo, y la vuelta civil volvió a atravesarlos en dirección contraria.
La partida confirmó cuatro golpes, volvió a Idle sin heridas y drenó
desde el menú. La prueba determinista conserva los tres IDs del vano
fijo al recargar y verifica de nuevo ambos cruces.
[Recibo del corredor mixto](performance/native-mixed-adobe-motor-flight-20261203.json).

La pérdida de Draw justo después de Continuar también conservó el Farm23
adquirido entre los dos vanos. El checkpoint visual frío precedía a la
adquisición. Surface reconstruyó el corredor y su único motor en el nuevo
Draw antes de autorizar la primera presentación. En NVIDIA el frame 1 del
sustituto acreditó la misma concesión, cuerpo, pose, apertura y edad cero
a t10,50. Tras reanudar, el trabajador cruzó el portón, volvió por ambos
vanos durante la huida y regresó a Idle sin heridas. Nueve controles CPU
incluyen los rechazos de otra sesión y de un replay posterior al corte.
El auditor de la pasada física se detuvo antes de comprobar el drenaje por
menú al buscar el ticket preparado del Draw original.
[Recibo de la pérdida en el corredor mixto](performance/native-mixed-adobe-motor-recovery-20261203.json).

Los portones pagados de empalizada y reforzado también completan en CPU el
ciclo de Farm23, guardado a media apertura y recarga. Cada compra cobró una
vez. READY mantuvo la pose y la hoja guardadas y el primer dibujo del Host
determinista presentó edad cero y el único motor. La pausa conservó el
instante, las fases y la apertura. Tras reanudar, el mismo cuerpo cruzó en
Farm23 y volvió a cruzar en Home18. La incursión confirmó cuatro golpes y
el mismo trabajador regresó por el portón hasta Idle. Los dos controles
usan Game, WASM y los dos canales de producción.
El primer intento físico de empalizada se detuvo en Continuar porque el
fixture de partida carecía de la marca de versión nativa. Los controles
generan ahora ambos guardados desde una sesión con esa versión y pasan el
mismo arranque de checkpoint de Continuar en CPU.

En NVIDIA, Continuar recargó la empalizada al 28,58 % en Desierto 983.
Tras perder el dispositivo, el frame 1 del sustituto presentó Farm23 a
edad cero, con el cuerpo 1, la pose, las fases y el motor 1000001 a
t10,60. Home18 cruzó el mismo portón con ese cuerpo. Tras cuatro golpes
distintos al centro, el trabajador regresó por el vano con el cuerpo 3
y llegó a Idle sin heridas. El menú confirmó el cierre del sustituto.
[Recibo NVIDIA de empalizada](performance/native-palisade-cold-recovery-20261203.json).

El mismo recorrido físico con reforzado pagado recargó la hoja al 30,37 %.
Tras perder el dispositivo, el frame 1 del sustituto presentó Farm23 a
edad cero con el cuerpo 1, la pose, las fases y el motor 1000001 a t10,40.
Farm23 y Home18 cruzaron el vano con ese cuerpo. Tras cuatro golpes al
centro y la retirada del animal, el trabajador regresó por el vano con el
cuerpo 3 y llegó a Idle sin heridas. El menú drenó el Draw de reemplazo.
[Recibo NVIDIA de reforzado](performance/native-reinforced-gate-cold-recovery-20261203.json).

El montaje de la Empalizada comprueba el apoyo plano y los sólidos residentes
del bioma actual. La compra real en Gran Río, Volcanes y Manglares conserva los
tres identificadores de colisión al recargar, con un único débito de 20.
En el talud de Gran Cañón se conserva el rechazo sin instalar proxies ni
consumir el ID de la estructura. El candidato a cruzar mantiene el barrido de
agua y sólidos correspondiente al trabajador. El apoyo de la hoja sigue la
malla original y la altura del trabajador incorpora el nivel de vadeo.

El guardado civil de Farm23 registra el cuerpo detenido y su reserva durante
la apertura. En NVIDIA, Continuar recompuso el programa de Manglares a los
0,70 s con la receta clásica y la hoja al 16,88 %. El cuadro 52 conservó la
pose y las fases y presentó al cuerpo 1 a edad cero junto con el motor 5.
El cuadro 81 mostró el mismo cuerpo al otro lado del vano a los 4,45 s con
la hoja abierta. El trabajador llegó ileso a Idle en el cuadro 499 y Draw
drenó al salir al menú.
[Control de compra y recarga](../../tests/native-gate-addition-authority.test.js) ·
[Recibo NVIDIA](performance/native-mangrove-palisade-crossing-20261203.json).

Al pasar de Farm23 al paseo hacia el cultivo, el portón perdía su reserva
en el mapa vivo y la recuperaba de la copia preparada para el sucesor. A
los 41,60 s seguía apareciendo el permiso del mismo cuerpo que había salido
del vano a los 6,16 s. La adopción conserva ahora la retirada de la ruta
anterior y registra en su lugar únicamente las reservas del nuevo corredor.
En el control determinista de Manglares se retira la Empalizada después de
Idle y se abonan 20 monedas una vez, con el trabajador en la misma pose.
En NVIDIA desde «Continuar», el dibujo 490 aún muestra el portón abierto.
La retirada se confirma a t44,30 y el dibujo 494 conserva el mismo cuerpo
sin portón ni bindings de hoja. Hubo un solo reembolso de 20 monedas y el
menú confirmó el drenaje.
[Recibo NVIDIA](performance/native-mangrove-retired-gate-reservation-20261203.json).

En Manglares, la Empalizada ya se cierra cuando el único trabajador permanece
en un ciclo Idle21 que cubre todo el movimiento. WASM comprueba el barrido y
Draw exige en el mismo paquete la hoja y el ciclo adquirido. Desde «Continuar»,
NVIDIA presentó el cierre con ambos relojes en el cuadro 459 y confirmó la hoja
cerrada en el cuadro 460, con el trabajador en el mismo cuerpo.

Al perder Draw con READY retenido, el primer cuadro del sustituto conservó
el mundo 6, la hoja abierta y el cuerpo 1 a edad 0,10 s. El cierre se adquirió
después con el ticket 8. Al perder Draw después de GO y antes del primer envío,
el sustituto presentó el ticket 7, el motor adquirido y el cuerpo 1 a edad
0,05 s en su primer cuadro. Ambos sustitutos completaron el cierre y drenaron
al salir al menú. El control determinista cubre también la pérdida a media
carrera y rechaza omitir la hoja o el ciclo, o cambiar la asignación del ciclo.
[Control de recuperación](../../tests/native-civil-gate-closing-recovery.test.js) ·
[Recibo NVIDIA](performance/native-mangrove-civil-gate-close-20261203.json).

La solicitud de destrucción del dispositivo detiene RAF y cualquier dibujo
desde la liberación de una mutación. El control determinista retiene el aviso
`device.lost` después de que Draw recibe la solicitud. Comprueba que el mismo
intervalo producía un envío tardío, tanto al repetir el cuadro activo como al
presentar uno pendiente. Los controles del portón también fuerzan una
oportunidad de dibujo en ese intervalo y exigen cero envíos. El retiro sigue
usando el aviso real del dispositivo.
[Controles del transporte](../../tests/remote-webgpu.test.js).

La receta de estuario 2 de Manglares usa el mismo apoyo y barrido nativos.
En la semilla 712, la posición (83, 0) tiene el mismo suelo plano que (86, 2),
pero el volumen de la hoja invade el polígono 4 del edificio `suajili-05`.
Game devuelve un rechazo de colocación y conserva saldo, estructuras y
contador de IDs. La compra siguiente en (86, 2) adquiere el motor. El control
de autoridad guarda durante su apertura, restaura Farm23 con el mismo cuerpo
y acredita el cruce, el relevo a Idle y un solo reembolso al retirar la
Empalizada.
[Control del paso en el estuario](../../tests/native-gate-addition-authority.test.js).

En NVIDIA, «Continuar» mantuvo la receta 2 y presentó Farm23 a los 10,50 s
con el cuerpo 1, edad cero y la hoja al 18,28 %. El mismo cuerpo cruzó el
vano abierto en el cuadro 81. Se destruyó Draw después de GO del cierre y
antes de someter el paquete 310. El sustituto presentó el cuerpo y el
motor del ticket 7 en su primer cuadro a los 49,75 s. El cuadro 4 confirmó
la hoja cerrada. La prueba esperó la activación del sustituto antes de
salir al menú y recibió su confirmación de drenaje.
[Recibo NVIDIA del estuario](performance/native-estuary-palisade-20261203.json).

La primera incursión del estuario admite al facóquero hacia el centro
cuando el trabajador ya está refugiado. La autoridad exige que el motor de
la Empalizada haya terminado en posición cerrada y que el selector de Game
elija el centro. El control con Game, WASM y Draw determinista retiene READY
y comprueba la pose inmóvil. Tras GO confirma edad cero, dos golpes con IDs
distintos y un solo Retreat con el mismo cuerpo. La hoja y el trabajador
conservan su estado hasta `RaidEnded`. Una hoja parcialmente abierta o un
trabajador que sigue huyendo quedan fuera de este caso.
[Control de la primera incursión del estuario](../../tests/native-mangrove-sheltered-raid.test.js).

Desde «Continuar» en NVIDIA, la partida abre a t370 con 25 regiones y
`worker-5` en Home. Los cinco primeros envíos de marcha, golpes y retirada
presentan el mismo cuerpo 1 a edad cero. `attack-11` y `attack-15` reducen
la vida de `structure-2` de 600 a 580 y 560. Tras `RaidEnded` el cuadro 204
confirma la ausencia del animal, con la Empalizada cerrada a 120 HP y el
trabajador en el refugio. El menú recibe el drenaje de Draw.
[Recibo NVIDIA de la primera incursión](performance/native-estuary-sheltered-night-20261203.json).

El control determinista de la misma noche destruye Draw durante la primera
marcha adquirida. El sustituto recupera el ticket, cuerpo, pose y fase del
facóquero. La autoridad rechaza el fence antes del primer envío del sustituto
y verifica la edad que usa el picking antes de reanudar. Tras el relevo
continúan los dos golpes y la retirada, con el trabajador y la Empalizada en
el mismo estado.

En NVIDIA, el cierre real de Draw durante la marcha conserva la adquisición
2, asignación 3 y cuerpo 1. El primer envío del sustituto parte de t375,5018
con edad 0,50 s. Tras reanudar, dos golpes dejan el centro a 560 HP y el
cuadro 85 confirma la ausencia del animal tras `RaidEnded`. La Empalizada
sigue cerrada y el menú confirma el drenaje. Dos intentos anteriores se
detuvieron en el arnés tras el primer envío válido al comparar la plantilla
preparada con la referencia adquirida. Siguen pendientes los cortes físicos
en otras cohortes y la validación de cadencia.
[Recibo NVIDIA del relevo](performance/native-estuary-sheltered-recovery-20261203.json).

Al destruir Draw durante Strike27, el primer envío del sustituto conserva
la adquisición 4 y `attack-11` a 0,30 s. Game confirma ese impacto una
sola vez, completa el segundo, conserva la Empalizada cerrada y drena tras
la retirada. El registro contiene ocho avisos de atributos de geometría de
VFX. Una prueba con el compilador de Three produce los mismos cuatro avisos
al visitar la malla vacía inicial. La malla queda ahora oculta hasta recibir
vértices. Pasan 70 pruebas de geometría, combate, agricultura y Escudo.

Al destruir Draw durante Retreat26, el sustituto conserva la adquisición 10
y el cuerpo 1. El primer envío recupera edad 0,25 s. El cuadro 12 del
sustituto presenta la ausencia después de `RaidEnded` y el menú confirma
el drenaje. La Empalizada sigue a 120 HP y `worker-5` permanece en Home.
El caso anterior al cambio de geometría también presentó la ausencia,
pero el arnés comparó el contador del sustituto con el de Draw destruido y
se detuvo antes del menú. El contraste de Retreat registra ocho avisos de
atributos antes del cambio y cero al repetirlo con la malla vacía oculta.
[Recibos de golpe y retirada](performance/native-estuary-sheltered-recovery-20261203.json).

La misma Empalizada cerrada admite las cinco noches introductorias con el
trabajador refugiado en el estuario. El control continuo con Game, WASM y
Draw determinista completa 2, 3, 4, 4 y 1 golpes, con contratos pagados de
`youngMale` y derrota tras la quinta retirada. La base detenía la segunda
noche al nacer la hiena. El piloto de las cinco especies llegó al derrumbe
suajili, donde el decodificador esperaba los 24 vértices de Mapungubwe.
Ahora valida las longitudes del catálogo y conserva la comparación exacta
con el polígono registrado en WASM y con la huella de Surface.

En NVIDIA, «Continuar» antes de la quinta noche admitió el golpe del
rinoceronte a 125 HP y su retirada sobre el mismo cuerpo. El envío 76 del
ticket 7 presenta el derrumbe suajili y conserva el reloj de Retreat.
El envío 77 confirma la ausencia a la hora de `RaidEnded` y la derrota.
La Empalizada sigue cerrada a 120 HP, `worker-13` sigue en Home y Draw
drena desde el menú de resultado. Quedan la partida física continua y la
cadencia de esta cohorte. Con `olderFemale`, al nacer el león de la cuarta
noche (t=2132,678 s), `worker-11` aún ejecuta Home18 con la Empalizada
abierta. La base perdía su admisión nativa tanto con avances de 0,05 s
como de 1 s. Se conserva el cuerpo y la pose del regreso y se admite la
huida solo cuando la hoja está abierta, inmóvil y la trabajadora ya salió
del volumen de barrido. WASM comprueba la separación de ambos corredores
y Draw presenta los dos relojes. Pasan el control continuo y la recarga
desde 0,178 s antes del nacimiento, con cuatro golpes, retirada y llegada
de la trabajadora al refugio. El arnés que retenía el reloj agotaba
la espera de publicación del Home18 inicial. Con el reloj normal,
NVIDIA adoptó ese regreso y presentó la huida con el mismo cuerpo
en los envíos 33 y 38, ambos a edad cero. El arranque ahora solicita
el autoguardado confirmado, que espera una publicación guardable
si la huida ya empezó. El león registró cuatro golpes únicos sobre el
centro, que quedó a 185 HP, y se retiró. La Empalizada conservó sus
120 HP. El envío 236 confirmó la ausencia y Draw drenó. En esa pasada,
el león entró en Draw después de Home19. Otro control guardó los dos
cuerpos activos con la Empalizada abierta, sin reserva del vano.
«Continuar» en NVIDIA presentó las dos poses del guardado a edad cero
en el envío 63, antes de reanudar el reloj. Registró cuatro golpes,
ningún nacimiento repetido, retirada y drenaje. El control de pérdida
en CPU rechazó un envío del sustituto sin Home18 y acreditó ambas edades
de 0,25 s antes de reanudar. La primera pasada NVIDIA se detuvo al
recibir avisos de cierre del preparador sin registrar un envío del
sustituto. En el contraste, el primer envío del sustituto acreditó los
dos cuerpos a edad 1,25 s a los 2134,142 s de la retención. Después hubo
cuatro golpes, ausencia y drenaje. Quedan por explicar los avisos de
la primera pasada y por medir la cadencia.
[Recibo de la campaña del estuario](performance/native-estuary-introductory-raid-series-20261203.json).

En Sabana 712, un vano fijo de Adobe girado y comprado por 35 en terreno
inclinado conserva sus tres polígonos nativos. La ruta adquirida de Farm23,
la huida Home18 y el regreso pasan por el mismo vano sin reloj de hoja.
La recarga desde el cruce acredita Farm a edad cero. El control continuo
y el recargado coinciden en los hechos de la incursión, el saldo y el
instante final de Idle. La prueba usa Game, WASM y los dos canales de
producción con el Host determinista.

En NVIDIA, **Continuar** desde el guardado al este del vano dibujó Farm23
con la pose y las fases del cuerpo 1 y edad cero. El primer envío llegó
a t602,10 con el origen del programa en t601,90. Home18 pasó por x62,
z0 hacia el refugio con el mismo cuerpo. El regreso civil cruzó el mismo
vano hacia el este con el cuerpo 3 y llegó a Idle sin heridas. Game
confirmó dos golpes distintos a `plant-5` y `plant-7`, una salida y un
solo fin de incursión. Draw acreditó el drenaje antes de confirmar el
cierre del Worker desde el menú. La primera pasada había presentado los
dos cruces y llegado a Idle, pero un interceptor del arnés ocultó los
eventos de la incursión y agotó la espera. La repetición corrigió
la captura. [Recibo físico](performance/native-savanna-adobe-fixed-20261203.json).

El apoyo de la empalizada móvil requiere terreno plano en la huella
nativa.

En el primer control de Sabana, la prueba de apoyo rechazaba la
empalizada sobre pendiente y el filtro de modelo excluía Reforzado.
La autoridad publica el resultado ordinario de
la compra y libera el productor. El control de Game comprueba el mismo
instante, cuerpo, ruta, estructuras, contador de IDs y saldo. La orden
siguiente compra el vano fijo y termina el recorrido continuo y recargado.
El runtime pthread también distingue el apoyo incompatible y conserva la
geometría. Pasaron 31 regresiones de colocación, mecanismos y autoridad.
Como referencia, Detour TileCache separa la entrada inválida de
la falta de capacidad antes de tocar su cola de obstáculos. Wild conserva
esa distinción entre apoyo incompatible y una inspección obsoleta en su
protocolo existente.
[Control de compra y recarga](../../tests/native-farm-raid-flight-savanna.test.js) ·
[Detour TileCache 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L281-L359).

El planificador ya puede recuperar un cruce de portón dentro de un mismo
sector cuando falla la ruta dirigida de la cuadrícula. Prefiere anclar
cada extremo hacia el exterior del vano y verifica los tres segmentos
del enlace. Una prueba pierde la ruta hacia el este si se retira el enlace
y conserva la ruta de cuadrícula hacia el oeste. La selección de 35
regresiones nativas incluye empalizada y reforzado pagados, la recarga y
el regreso civil. La separación entre enlace y ruta parcial sigue el
precedente de Detour.
[Prueba de sectores](../../tests/hierarchical-wasm-lazy-sectors.test.js) ·
[Enlaces de Detour 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/Detour/Source/DetourNavMesh.cpp#L430-L474) ·
[Resultados parciales de Detour 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/Detour/Source/DetourNavMeshQuery.cpp#L1090-L1098).

El candidato privado para empalizada sobre el apoyo plano de Sabana 712
pasó Continuar desde el guardado con la hoja al 33,52 %. En NVIDIA, tras
perder Draw, el primer envío del sustituto conservó el cuerpo 1, la pose,
las fases, el motor 32 y la edad cero. Con las dos cercas pagadas que
delimitan el vano, los programas enviados acreditaron el cruce de Farm23,
la vuelta de Home18 sobre el mismo cuerpo y el regreso civil de Farm23
sobre el cuerpo 3. Hubo un golpe por cultivo, una retirada y un retorno a
Idle sin heridas. El menú drenó el sustituto sin errores. El control de
CPU también iguala saldo, eventos e instante de Idle entre ejecución
continua y recarga. La prueba física usó otra cámara y por eso sus tiempos
de incursión se registran por separado.
[Recibo NVIDIA de Sabana](performance/native-savanna-palisade-cold-recovery-20261203.json).

La autoridad ordinaria ya adquiere ese apoyo de empalizada y conserva el
relevo del trabajador Farm en la incursión diurna cuando su ruta tiene
reservado el mecanismo. El censo exige el único motor y la misma
identidad de reserva. WASM aplica la comprobación continua de trayecto
seco y el barrido del motor antes de adquirir cada ruta. En CPU, el nuevo
control de Continuar verifica cobro, los tres cruces y el primer dibujo
con edad cero y la apertura guardada. La prueba pthread distingue la
empalizada plana del apoyo desigual y el modelo Reforzado.
Las 72 regresiones de portones y huida aprobaron. En NVIDIA, la revisión
`fd7bede58` con WASM canónico completó Continuar, el reemplazo por pérdida
del dispositivo, los tres cruces, los dos golpes y el drenaje por menú.
El primer intento había terminado con un error genérico del Worker antes
de cargar la partida. Se conservó ese recibo y la repetición usó las
fuentes exactas de la revisión. Sigue pendiente ampliar el apoyo y las
cohortes con motor más allá del caso descrito.
[Control de compra y recarga](../../tests/native-farm-raid-flight-savanna.test.js) ·
[Recibo NVIDIA de la integración](performance/native-savanna-palisade-product-20261203.json).

Al prolongar esa partida hasta la segunda noche, Home19 acreditó el
refugio y la empalizada cerró. El fallo siguiente estaba en el nacimiento
nocturno. Game eligió `structure-2` para la hiena con un corredor de 48
puntos, pero la regla de Sabana excluía la aldea por tener muros. El
productor conserva ese objetivo y usa los contratos de ataque al centro
cuando el trabajador está refugiado, la incursión es introductoria de un
solo animal y el único portón es una empalizada cerrada entre defensas
intactas. El control de regresión parte del guardado anterior al
nacimiento y comprueba también el rechazo con la hoja abierta.

El recorrido continuo y la recarga en CPU coincidieron en el nacimiento,
los tres golpes y la retirada, y llegaron al día 3. Aprobaron 61 pruebas.
En NVIDIA, los siete primeros envíos empezaron a edad cero sobre un solo
cuerpo. Los tres golpes dejaron el centro en 555, 530 y 505 HP. La hiena
se retiró, la hoja siguió cerrada y la partida llegó al amanecer. La
primera pasada llegó hasta el diálogo obligatorio de contratación, que
interceptó el clic de salida del arnés. La repetición confirmó una sola
contratación por 30 desde el diálogo público y drenó Draw al volver al
menú. Se conservó el recibo de ambas pasadas.
[Control de la segunda noche](../../tests/native-farm-raid-flight-savanna.test.js) ·
[Recibo NVIDIA](performance/native-savanna-palisade-second-night-20261203.json).

Un control adicional en CPU guardó `attack-75` en curso. Al completar
READY con el reloj en el corte, la recarga readquirió el mismo ataque con
3,008333332 s pendientes. Los tres impactos y la retirada coincidieron
exactamente con la ejecución desde el nacimiento. Un control que adelantó
el reloj antes de READY desplazó esos hitos 0,20 s.

En **Continuar** desde el mismo golpe en curso, la primera pasada NVIDIA
dejó que la autoridad avanzara mientras se preparaba el golpe y retrasó
el primer impacto 3,50 s respecto al control CPU. El arranque conserva
ahora el reloj suspendido hasta que Draw somete el Strike27 restaurado.
La repetición dibujó `attack-75` en el instante guardado, con edad de
ejecución cero y clip a 0,200000003 s. El impacto llegó en el mismo
subpaso del control CPU. Los seis programas conservaron el cuerpo 1,
la empalizada siguió cerrada y el centro pasó por 555, 530 y 505 HP.
Hubo una retirada, amanecer, una contratación por 30 y drenaje desde el
menú. Los dos golpes siguientes tienen tiempos distintos del control
CPU por sus propias admisiones. [Recibo de la recarga](performance/native-savanna-palisade-second-night-20261203.json).

El apoyo plano de Sabana admite Zarzas y Reforzado con la misma prueba
continua de la huella y del barrido. Sobre la pendiente se conservan el
rechazo, el saldo y la asignación del trabajador. Reforzado requiere el
vano más ancho que acreditó su barrido entre las cercas. Los tres modelos
conservan el programa íntegro de Farm23 al guardar durante la apertura.
El primer dibujo de Continuar debe someter al trabajador y al motor del
mismo ticket con la pose y el instante guardados antes de reanudar.

En el control determinista de Zarzas, retener READY de Stop24 durante
cuatro segundos lógicos dejaba al trabajador esperando Home y al facóquero
repitiendo una propuesta bloqueada hasta t741. Home18 ahora obtiene el
corredor frente al animal inmóvil. Route26 conserva la prueba nativa de
separación frente a Home y puede adquirir tras Home19 si seguía bloqueado.
Draw exige la misma solicitud de huida y acredita, según el orden real,
la ruta Home vigente o su ausencia ya confirmada. El strike espera el
refugio. Pasaron los tres recorridos de portón, el contraste continuo y
recargado, la extensión a la segunda noche de los modelos nuevos y 57
pruebas de control, ausencia y arranque.
[Controles de Sabana](../../tests/native-farm-raid-flight-savanna.test.js).

NVIDIA acreditó Continuar desde Zarzas al 26,48 % y desde Reforzado al
35,31 %. Los primeros envíos conservaron la edad cero, la apertura, el
instante y el cuerpo guardados. En Zarzas, Stop24 se adquirió 5,30 s
después de `RaidSpawned`. Home18 cruzó con el cuerpo 1 y WASM mantuvo
bloqueada Route26 hasta Home19. Reforzado siguió el mismo orden por la vía
ordinaria. En ambas partidas hubo tres cruces con la hoja completamente
abierta, dos golpes distintos a `plant-5` y `plant-7`, una retirada,
regreso con el cuerpo 3 a Idle sin heridas y drenaje desde el menú.
La segunda noche de los dos modelos se verificó en CPU. Sigue abierto el
criterio general de puertas con otras cohortes y fronteras de pérdida.
[Recibo NVIDIA de Zarzas y Reforzado](performance/native-savanna-mobile-gates-20261203.json).

En ambas partidas se verificó también la pérdida terminal de Draw durante
la apertura. El primer envío del sustituto conserva el Farm23 adquirido y
su motor. Zarzas conserva la edad cero al recargar y Reforzado conserva
0,10 s de marcha. Continúan los tres cruces y el regreso a Idle y ambos
sustitutos drenan desde el menú. El control determinista exige ambos
relojes y rechaza el paquete que omite el del portón.
[Recibo de pérdida y reemplazo](performance/native-savanna-mobile-gate-recovery-20261203.json).

Sabana 712 también admite la huida con dos portones móviles comprados.
Farm23 reserva la Empalizada en x=62 y Zarzas en x=64. La guarda de la
incursión exigía un solo propietario y rechazaba el primer avance tras
`RaidSpawned` aun con ambas reservas válidas. Ahora compara el censo
de motores con las reservas y conserva la validación de sesión, pose y
apertura de cada propietario. Home18 cruza en orden inverso sobre el
cuerpo 1. El regreso civil retoma ambos en el orden de ida sobre el cuerpo
3. En CPU, la partida continua y Continuar coinciden en los seis cruces,
los dos impactos, la economía y la llegada a Idle. El sustituto de prueba
rechaza el primer envío cuando falta uno de los dos relojes de motor.
[Control de dos portones](../../tests/native-farm-raid-flight-savanna.test.js).

En NVIDIA, Continuar presentó ambos motores a las 600,30 s, con la
Empalizada al 33,33 % y Zarzas cerrado. Tras dos pasos se destruyó Draw
con la Empalizada al 50 %. El primer envío del sustituto conservó el
cuerpo 1, los 0,10 s de Farm23 y las dos muestras de motor. Tras reanudar,
se acreditaron los seis cruces, los dos golpes y la ausencia del
facóquero. El cuadro 455 presentó Idle y Draw confirmó el drenaje desde
el menú. Se registró una petición de audio cancelada. La prueba cubre
esta pareja de portones y la pérdida durante el primer Farm23.
[Recibo NVIDIA de los dos motores](performance/native-savanna-two-mobile-gates-20261203.json).

Con la Empalizada comprada en x=62 y desplazada cuatro metros fuera del
corredor, Farm23 reserva únicamente Zarzas. Antes, el guardado omitía
el programa de Farm y el siguiente nacimiento rechazaba la huida. La
autoridad comprueba ahora el estado asentado del motor sin reserva y el
barrido de la pose del trabajador. El guardado registra las dos aperturas
y conserva solo el programa de la reserva. Al recargar, WASM vuelve a
comprobar el corredor completo y rechaza quitar del programa un motor que
sí está reservado, aunque la hoja aún esté cerrada. El arranque espera el
primer envío de Farm y los relojes de sus reservas. La prueba determinista
iguala economía, cruces, golpes e Idle con la partida continua y recupera
Draw con el reloj de Zarzas. La Empalizada conserva la apertura cero.
[Control de la Empalizada fuera del corredor](../../tests/native-farm-raid-flight-savanna.test.js).

En la primera pasada NVIDIA, el cuadro 76 ya había presentado Farm23 y
Zarzas en el instante guardado. Continuar agotó su plazo porque esperaba un
reloj para la Empalizada sin reserva. Tras corregir esa comprobación, el
cuadro 81 abrió la partida. Se destruyó Draw dos pasos después, con Zarzas
al 43,15 %. El primer envío del sustituto conservó el cuerpo 1, los 0,10 s
de Farm y su único reloj de motor. La Empalizada permaneció cerrada. La
partida completó los tres cruces, dos impactos, la vuelta a Idle sin heridas
y el drenaje desde el menú.
[Recibo NVIDIA de la Empalizada fuera del corredor](performance/native-savanna-parked-gate-20261203.json).

Si todos los portones están fuera de la ruta, la huida conserva las mismas
pruebas de pose y separación. Draw reconoce el relevo por el Home vigente o
por su retirada exacta en Home19. La cantidad de motores de Home deja de
decidir si el facóquero aún puede usar su solicitud de aproximación. Dos
partidas pagadas de Sabana 712 verifican el acercamiento antes y después de
Home19. En la segunda, Continuar conserva la pose del trabajador y ambos
recorridos completan los dos impactos, la economía y el regreso a Idle con
la Empalizada cerrada.
[Control de los dos órdenes](../../tests/native-farm-raid-flight-savanna.test.js).

En NVIDIA, Continuar retomó Farm23 a los 600,90 s con la Empalizada cerrada.
El primer envío del sustituto a los 601,00 s conservó el cuerpo 1 y los
0,10 s de marcha, sin relojes de motor. Home19 se adquirió a los 628,50 s
y la propuesta de acercamiento del facóquero se preparó a los 628,60 s.
El trabajador pasó fuera del vano cerrado en la ida, la huida y el regreso.
La partida confirmó un golpe por cultivo, el cuadro 330 sin facóquero,
el 432 con el trabajador ileso en Idle y el drenaje desde el menú.
[Recibo NVIDIA](performance/native-savanna-all-gates-off-route-20261203.json).

Si Farm23 llega a su destino mientras se prepara Stop24 para una huida,
Home18 toma el extremo acreditado del mismo cuerpo. La autoridad comprueba
la asignación, el reloj y el `RaidSpawned` original. La preparación vencida
se cancela y no produce un Stop24 adquirido. Una prueba retiene READY hasta
después de la llegada y acredita Home, la marcha del facóquero y el resto
de la incursión con WASM y los puertos de producción.
En NVIDIA, el trabajador regresó por el centro del vano sobre el cuerpo 1.
La GPU presentó al facóquero del cuerpo 2 a ambos lados del plano en x=−11.
Dos recorridos completos conservaron los cuatro golpes al centro y el mismo
trabajador, sin heridas, al volver a Idle. El recorrido con Stop24 adquirido
confirmó el cierre de Draw desde el menú. El recorrido que tomó Home18 desde
el extremo de Farm23 llegó también a Idle en NVIDIA. Una sonda adicional que
condicionó READY al reloj de llegada agotó el plazo de preparación mientras
Hosted esperaba el checkpoint de presentación.

La autoridad ya puede reintentar una vez el Stop24 de la misma huida si
vence la preparación antes de recibir READY. Cancela el paquete anterior y
exige un ticket distinto con su propio recibo. Un segundo vencimiento
conserva el fallo terminal. Con la misma retención en NVIDIA, el intento
anterior se descartó a t15,80. Home18 tomó el extremo acreditado de Farm23 a
t19,80 y la partida completó los cuatro golpes, la retirada, la vuelta a Idle
y el cierre de Draw. El diario confirmó nuevas bases tras la cancelación.
[Recibo del timeout y reintento](performance/native-fixed-gate-crossing-20261203.json).
Sigue pendiente la cadencia.

En el control nocturno de Desierto 712, la compra real de Piedra sustituye
el portón original en el mismo sitio. Al nacer la incursión, el nuevo Home18
toma el cuerpo y la pose ejecutada de Home civil. WASM exige una agrupación
de vano registrada cuando el mundo carece de motores. Con un portón móvil
vigente sigue exigiendo su reserva. El control con READY retenido conserva
la pose y las fases del trabajador. Tras adquirir, Home18 y la marcha del
facóquero se dibujan juntos sin vincular un reloj de motor. El checkpoint
con ambos cuerpos conserva los tres IDs del vano y vuelve a adquirir ambos
relojes a edad cero. Completa Home19, dos golpes de 20 HP y la retirada,
con los mismos efectos y tiempos que la partida continua.
La recarga pública en NVIDIA también completó la incursión y drenó Draw.
En el corte con el vano ocupado al nacer el facóquero, un mismo envío
presentó Home18 y Route26. [Recibos del caso nocturno](performance/native-fixed-gate-night-20261203.json).

La recarga pública con ambos programas adquiridos espera ahora el mismo
dibujo que el caso de la hoja asentada. En NVIDIA, antes del cambio el
trabajador ya había llegado a Home19 cuando apareció Route26. El primer
envío conjunto del candidato mostró en ambos cuerpos las poses guardadas
a t273,20 y edad cero. Después confirmó Home19, dos golpes, retirada,
velocidad nocturna y drenaje. [Comparación desde el mismo guardado](performance/native-fixed-gate-night-shared-startup-20261203.json).

El guardado con Home18 aún pendiente conserva el refugio, los dos cuerpos
detenidos y los tres IDs del vano. En frío vuelve a preparar Home18 desde
la pose guardada. Un segundo guardado antes de adquirirlo mantiene el mismo
corte. NVIDIA recargó desde el menú y comprobó los dos cuerpos en la misma
pose en dos lecturas durante la retención del nuevo READY. Tras liberarlo,
los primeros dibujos tuvieron edad cero y se confirmaron Home19, dos golpes,
retirada y drenaje. [Recibo del guardado pendiente](performance/native-fixed-gate-night-pending-20261203.json).

En la incursión en curso, NVIDIA perdió Draw con el trabajador dentro del
vano y el READY original retenido. El ticket 3 se canceló y el sustituto
presentó el corte t256,99 en su primer dibujo, con el mundo del ticket 2 y
ambos cuerpos detenidos. El ticket 4 retomó Home18 desde la misma pose y
el 6 adquirió Route26. Ambos empezaron a edad cero. La partida confirmó
Home19, dos golpes, retirada y drenaje. [Recibo de la pérdida en vivo](performance/native-fixed-gate-night-live-ready-loss-20261203.json).

El relevo sin hoja conserva el paquete civil ya dibujado hasta adquirir el
nuevo Home. Solo la solicitud de huida validada autoriza repetirlo en la
pose ejecutada al nacer la incursión. Los demás relojes conservan sus
límites. En la pareja del mismo guardado a 60 Hz, el hueco del relevo bajó
de 3908,82 a 376,08 ms. Los 200 vetos de la base dejaron paso a 131 dibujos
de la pose retenida. Tras el segundo golpe quedó un hueco de 846,46 ms con
50 vetos del binding anterior. Antes de codificar su sustituto, el
Preparer ejecutó 288,31 ms del pump de pipelines. Otro intervalo de la
pose retenida contiene 255,92 ms de `WritePixels` en el hilo de Draw. El
p95 de los envíos fue 19,63 ms y el p99 23,86 ms. Sigue abierto el
objetivo de 16,67 ms. [Comparación y trazas](performance/native-fixed-gate-night-cadence-60hz-20261203.json).

La repetición instrumentada del mismo guardado presentó un paquete sin el
reloj del golpe 128,74 ms después del último envío con Strike27. Draw
reprodujo dos paquetes de la pose estacionaria durante la preparación de
Retreat, incluidos 393,46 ms de trabajo síncrono de admisión en Preparer.
Retreat empezó con el mismo cuerpo y edad cero. El máximo de ese relevo
fue 128,74 ms, con siete vetos antes del primer paquete estacionario.
La captura de 846,46 ms carece del recibo de rechazo del paquete ordinario
de la publicación 1745. El contraste demuestra que la preparación de
Retreat puede solaparse con un paquete estacionario ya presentado. Queda
por aislar qué impidió presentarlo en el orden lento. [Cronología y recibos](performance/native-fixed-gate-retreat-order-60hz-20261203.json).

El control con Game, WASM y Draw determinista reprodujo un descarte
anticipado del paquete estacionario cuando el reloj causal iba por detrás,
aunque los recursos del sucesor seguían en preparación. Ahora Draw conserva
el paquete ordinario hasta que sea presentable o Surface solicite la ranura
para capturar el sucesor preparado. Para cederla, Draw exige la solicitud
directa vigente del mismo cuerpo y la cobertura causal. La prueba conserva la
salida del caso que agotaba el plazo en Gran Río. La prueba que deja
avanzar el reloj presenta el paquete estacionario sin Strike27. Pasaron 252
pruebas dirigidas.

En NVIDIA, al retener 140 ms la elegibilidad de un único paquete, la base
lo descartó antes de que terminaran los pipelines de Retreat. Con el cambio
Draw presentó el paquete 408 sin el reloj del golpe a los 266,23 ms y luego
reprodujo paquetes estacionarios hasta adquirir Retreat. El mayor intervalo
del relevo fue de 683,15 ms en la base y de 266,23 ms con el cambio. Las dos
pasadas conservaron el cuerpo, empezaron Retreat a edad cero, dejaron el
centro a 560 HP y drenaron. Este control de orden mantiene abierto C4.
[Control de la ranura de captura](performance/native-fixed-gate-retreat-slot-60hz-20261203.json).

Kind2 puede retirar un portón reservado durante Carry16 en Desierto. El
control integrado con WASM y cola GPU determinista conserva cuerpo, caja,
corredor, reloj y el segundo motor. Settlement17 abona una sola entrega incluso
si la retirada se revalida o se cancela antes de reintentar. NVIDIA confirma la
ausencia de la hoja en el primer dibujo de la retirada, el mismo Carry durante
el relevo, Settlement17 y drenaje. La recarga del guardado posterior a la
retirada adquiere solo el motor superviviente en el control determinista.
La aceptación general de la mutación y recuperación de los cruces sigue abierta.
[Control y alcance](native-gate-removal-handoff-20261121.md#retirada-durante-carry16).

Idle22 también conserva su cuerpo, reloj y corredor al retirar un portón
reservado. NVIDIA presentó el mismo paseo con el otro motor y, después, Idle21
en el mismo cuerpo. Se verificó la recarga posterior a la retirada en el
control determinista. La pérdida de Draw con los dos portones instalados
ya recupera el cuerpo y ambos relojes. NVIDIA acreditó el dibujo, la
selección del trabajador antes de reanudar y el drenaje. Tras el GO de
retirada, NVIDIA verificó también Idle22 y Carry16 con el ticket nuevo de
mundo, el programa original y solo el motor superviviente. Carry16 abonó
una sola entrega. A6-07 conserva los demás casos abiertos.
[Control y alcance](native-gate-removal-handoff-20261121.md#retirada-durante-idle22).

Con Idle22, NVIDIA conservó los dos portones al perder Draw con el READY
de retirada retenido antes del FIFO de la autoridad. El sustituto presentó
la pose y ambos motores antes de reanudar. Se canceló el READY tardío y un
reintento retiró el portón con un único reembolso. Con la orden ya en el
FIFO y su fence pendiente, NVIDIA confirmó el mismo relevo tras el rechazo
ordenado de la publicación 118. Al perder Draw con GO4 aplicado y el
primer envío retenido, el sustituto dibujó directamente el mundo 4 con el
mismo cuerpo y solo el motor superviviente. El picking y el drenaje
pasaron con un solo reembolso.
[READY retenido](performance/native-gate-removal-ready-loss-20261202.json) ·
[Fence pendiente](performance/native-gate-removal-fifo-loss-20261202.json) ·
[GO aplicado antes del primer envío](performance/native-terminal-gate-removal-recovery-20261202.json).

Con Carry16, NVIDIA pasó también esos tres cortes al retirar el segundo
portón. Conservó el cuerpo y la caja. Cada recorrido confirmó una entrega,
un reembolso y el drenaje. En CPU se añadió la pérdida anterior a READY
durante la apertura de la primera hoja.
[Recibo de Carry16](performance/native-carry-gate-removal-recovery-cuts-20261202.json).

Con Stop25 adquirido sobre Task14, la pérdida de Draw antes de GO de
retirada conserva el cuerpo detenido. En NVIDIA el sustituto presentó
Stop25 a 12,60 s y seleccionó al mismo trabajador. Surface recibió la
publicación de Task14 pendiente antes de preparar su nueva ruta. Hubo
una entrega de 14 monedas, cero reembolsos y drenaje.
[Recibo de Stop25](performance/native-task25-gate-removal-recovery-20261202.json).

Si Draw se pierde después de GO y antes del primer envío del mundo nuevo,
NVIDIA confirma el Stop25 anterior en el mundo que ya retiró el portón.
El mismo trabajador termina su tarea con un solo reembolso de 10 y una
sola entrega de 14. Game y WASM verifican el corte a ambos lados de la
liberación del FIFO.
[Recibo después de GO](performance/native-task25-gate-removal-post-go-20261202.json).

Stop25 con un compañero en Idle21 pasó en NVIDIA con READY retenido y
después de GO. El sustituto acreditó ambos cuerpos antes de reanudar y
conservó el reloj de Idle21 en los dos fences. La misma Task14 entregó
una sola caja y Draw drenó en las dos pasadas.
[Recibo de la pareja](performance/native-task25-gate-removal-idle-peer-20261202.json).

Dos Task14 adquiridas que comparten un portón en apertura se detienen en un
solo Stop25. Game confirma un reembolso y el control determinista de Draw
presenta ambos cuerpos y acredita la readmisión de ambas asignaciones. Con
pérdida de Draw, el sustituto acredita los dos cuerpos y el motor compartido
antes de GO, y las dos poses sin el portón después de GO. NVIDIA confirmó
los dos cortes a 10,05 s, la selección de los dos trabajadores y el
drenaje. Con el portón ya abierto a 10,60 s, cada cuerpo adquirió su
Stop25 por separado. NVIDIA confirmó también ambos cortes, las dos
readmisiones y el único reembolso tras GO. Si Draw se pierde durante el
segundo READY, el sustituto acredita el cuerpo ya detenido y conserva el
corredor, el reloj y el motor de la Task14 vigente. NVIDIA comprobó ese
corte con el reloj de la partida a 10,60 y a 10,70 s.
[Control y alcance](native-gate-removal-handoff-20261121.md#dos-task14-sobre-el-mismo-motor).

Si Draw se pierde durante el primer READY, con ambas Task14 adquiridas,
el sustituto acredita los dos cuerpos y un único motor. NVIDIA verificó
el portón abierto a 10,60 s y en apertura a 10,05 s. Ambos cortes conservan
las asignaciones, permiten el picking, cancelan la retirada sin abono y
drenan después de reanudar. El motor en apertura continúa su trayectoria.
[Recibo](performance/native-task25-before-first-stop-recovery-20261203.json).

Con una Task14 reservada sobre dos portones, NVIDIA verificó la misma
pérdida anterior a Stop25 con el trabajador solo y con un compañero en
Idle21. El sustituto presentó ambos motores, conservó la fase Idle21,
acreditó el picking y drenó tras una entrega de 14 monedas en cada pasada.
Con la retirada dirigida al segundo portón, todavía cerrado, conservó
también el 0 % entre fences y abrió ese portón al continuar la misma Task14.
[Recibos](performance/native-task25-before-stop-two-gates-20261203.json).

Farm23 se recupera al perder Draw antes de Stop24 y con Stop24 adquirido
mientras la retirada sigue pendiente. NVIDIA confirmó selección, cruce del
mismo cuerpo por el portón original y drenaje en ambos casos. El segundo
retuvo la pose detenida y la apertura del 4,92 % en los dos fences.
[Antes de Stop24](performance/native-farm-before-stop-gate-recovery-20261203.json) ·
[Con Stop24 adquirido](performance/native-farm-stop24-before-removal-recovery-20261203.json).

También se recuperó Farm23 en NVIDIA tras el GO de retirada y antes del
primer envío del Draw anterior. Los dos fences confirmaron el mundo nuevo,
la pose detenida y la ausencia del motor. El mismo cuerpo reanudó Farm con
un solo abono de 10 monedas y Draw drenó. [Después del GO](performance/native-farm-stop24-after-removal-recovery-20261203.json).

El mismo relevo pasó con dos portones al retirar el que se abre o el que
todavía está cerrado. Los dos fences y el dibujo intermedio conservaron
el motor superviviente al 0 % o al 4,92 %, respectivamente. El trabajador
llegó a Idle con un solo abono. [Recibo de los dos portones](performance/native-farm-stop24-two-gate-removal-recovery-20261203.json).

Home18 ya admite retirar cualquiera de sus dos portones reservados durante
el regreso civil. NVIDIA retuvo el READY de ambas retiradas durante 500 ms.
El portón seguía visible antes de GO y Game conservaba el saldo. Los primeros
envíos del mundo nuevo (21 y 23) conservaron el cuerpo 1, su reloj y el motor
superviviente. Home19 retiró ese cuerpo en los envíos 87 y 86. Cada ejecución
registró un reembolso de 10 y drenó. La cola determinista también rechaza un
paquete que omite el reloj del trabajador o del motor superviviente y acredita
el reemplazo tras GO. Con «Continuar», NVIDIA confirmó ambas retiradas al
destruir Draw entre GO 4 y su primer envío. El sustituto presentó el mismo
cuerpo y solo el motor superviviente, con selección verificada entre dos
fences al mismo tiempo confirmado. La partida continuó hasta Home19 y drenó.
[Retiradas de Home18](performance/native-home18-two-gate-removal-20261203.json) ·
[Pérdida y reemplazo de Draw](performance/native-home18-gate-removal-device-loss-20261203.json).

Con Home18 e Idle21 simultáneos, NVIDIA confirmó los dos relojes y el
motor superviviente después de perder Draw entre GO y el primer envío.
Se pudo seleccionar a ambos trabajadores durante el hold. Home19 retiró
solo el cuerpo de regreso y el sustituto drenó.
[Recibo de los dos trabajadores](performance/native-home18-idle21-gate-removal-device-loss-20261203.json).

Cuando Task14 y Home18 reservan el mismo portón, el relevo de Draw conserva
los dos relojes y reconstruye el motor desde la adquisición más reciente
acreditada en la frontera retenida. NVIDIA confirmó ambos cuerpos, un solo
motor, picking con el reloj retenido, Action15, Home19 y drenaje.
[Recibo de la reserva compartida](performance/native-home18-task14-shared-gate-recovery-20261203.json).

«Guardar» y «Continuar» también conservaron las dos poses y el único motor
en NVIDIA. El primer dibujo conjunto de la nueva época presentó las dos
edades a cero. Home19 retiró el cuerpo de regreso mientras el otro seguía
en Carry16. [Recibo de guardado y recarga](performance/native-home18-task14-shared-gate-public-save-20261203.json).

Al perder Draw después de readquirir ambas rutas y antes del primer avance,
NVIDIA acreditó la misma frontera en los dos fences, con ambos cuerpos a
edad cero y un solo motor. La autoridad proyecta Task14 en el snapshot de
la recarga y el sustituto llegó a Home19 y drenó. El control de CPU también
comprueba el picking con ambos relojes. [Recibo de pérdida tras «Continuar»](performance/native-home18-task14-shared-gate-cold-loss-20261203.json).

Con Task14 ya dibujado y publicado y el READY de Home18 retenido, el
control con Game y WASM verificó la cancelación en ambos órdenes de
retirada. El sustituto acreditó Task14 y el motor. Home18 adquirió un
ticket nuevo con la misma solicitud y llegó a Home19.
En NVIDIA, al perder Draw durante la carga, dos fences acreditaron
Task14 y el motor antes de adquirir Home18. El sustituto llegó a Home19
y drenó. [Control del READY retenido](native-gate-removal-handoff-20261121.md#pérdida-de-draw-con-el-ready-de-home18-retenido) · [Recibo NVIDIA](performance/native-home18-task14-shared-gate-pending-home-loss-20261203.json).

La pérdida en el primer dibujo de Task14, antes de publicar su adquisición,
también pasó en NVIDIA. Hosted incorporó al diario un snapshot exacto sin
avance. El sustituto acreditó Task14 y el motor en dos fences y continuó
hasta Home19 y el drenaje. [Recibo NVIDIA de la publicación retenida](performance/native-home18-task14-shared-gate-unpublished-task-loss-20261203.json).

Antes de ambos GO, perder Draw con el READY de Task14 retenido también
conservó las dos poses y el portón. En NVIDIA el sustituto acreditó la
frontera sin relojes, adquirió Home18 y Task14 a edad cero con tickets
nuevos y continuó hasta Home19 y el cierre. Los dos órdenes de retirada
se verificaron en CPU. [Recibo de pérdida antes de ambos GO](performance/native-home18-task14-shared-gate-before-go-loss-20261203.json).

Después de retirar cualquiera de los dos portones durante Home18, el
guardado público y «Continuar» conservaron la pose y las fases del
trabajador, el motor superviviente y un solo reembolso. NVIDIA confirmó
la edad cero en el primer dibujo de la nueva época, Home19 y el drenaje,
con la hoja superviviente al 0 %, 50 % y 100 %.
[Recibo de guardado y recarga](performance/native-home18-gate-removal-public-save-20261203.json).

La pérdida de Draw durante Task14 y Carry16 con dos portones conserva el cuerpo, la asignación y ambos motores en el control con Game, WASM y cola determinista. En NVIDIA, el sustituto de Task14 presentó los dos relojes a 10,50 s, seleccionó al mismo trabajador y presentó Delivery17 antes de drenar. [Pruebas de reemplazo](native-terminal-resource-recovery-20261120.md#task14-y-carry16-con-dos-portones) · [Recibo de NVIDIA](performance/native-desert-task14-two-gates-recovery-20261129.json).

Cuando la hoja de un portón ocupa el punto de entrega habitual y WASM no encuentra su conector final, Carry16 puede adquirir un corredor completo al acceso de servicio del mismo centro. En Desierto con dos portones, NVIDIA completó la entrega tras recuperar Stop24 y cancelar el READY anterior de Task14. La recarga a mitad del Carry conservó la misma caja, pose y destino. Cada pasada confirmó un único abono de 14 monedas, Idle y drenaje. [Recibo de la entrega por el acceso de servicio](performance/native-gated-stop24-task14-terminal-recovery-20261127.json).

Con Task14 e Idle21 adquiridos a la vez, NVIDIA confirmó que el primer envío del reemplazo conservó ambos trabajadores y los dos motores antes de reanudar. Picking confirmó los dos cuerpos y la partida terminó con una sola entrega. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#task14-con-un-compañero-en-idle21).

La recarga pública de Task14 con Idle21 conserva las fases y la primera apertura del 16,67 %. WASM instala los mecanismos antes de planificar el corredor del guardado. NVIDIA presentó ambos cuerpos a edad cero, confirmó el picking y una sola entrega y drenó. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#recarga-de-task14-con-un-portón-abriendo-e-idle21).

Al perder Draw durante esa recarga con Task14 e Idle20 aún pendientes, el sustituto presentó el corte guardado antes de activar la autoridad. La revelación esperó al sustituto. NVIDIA confirmó las nuevas admisiones, el picking de ambos trabajadores y una sola entrega al terminar. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#pérdida-de-draw-con-task14-e-idle20-pendientes-en-la-recarga).

Si Task14 ya se dibujó al perder Draw con Idle20 pendiente, NVIDIA confirmó que el sustituto conserva el ticket de Task14 y los dos motores antes de reanudar. Idle20 adquiere con un ticket nuevo. Picking identificó a los dos trabajadores y se completó una sola entrega antes del drenaje. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#pérdida-de-draw-con-task14-adquirida-e-idle20-pendiente).

Si Draw se pierde con Task14 e Idle20 adquiridas y el primer READY de Idle21 retenido, el sustituto conserva ambos permisos y los dos motores antes de reanudar. NVIDIA confirmó el nuevo ticket de Idle21, ambos picks tras la revelación y un único abono de 14 antes del drenaje. [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#pérdida-de-draw-con-task14-e-idle20-adquiridas-e-idle21-pendiente).

En Carry16, NVIDIA recargó el guardado con la primera hoja al 16,67 % y perdió Draw cuando llegó al 41,67 %, con la segunda cerrada. El primer envío del sustituto conservó cuerpo, ticket y ambos relojes. Picking seleccionó al trabajador y se dibujaron las nueve piezas de la caja. Se completó una entrega de 14 monedas y el sustituto drenó. [Recarga y pérdida durante la apertura](performance/native-desert-carry16-two-gates-recovery-20261129.json).

Con un compañero en Idle21, el control exige que un único envío de reemplazo acredite ambos cuerpos y los dos motores de Carry16. En NVIDIA el primer envío conservó las dos edades y la apertura del 8,33 %. Picking seleccionó a ambos trabajadores y Delivery17 registró una sola entrega antes del drenaje. [Recibo de Carry16 con Idle21](performance/native-desert-carry16-two-gates-recovery-20261129.json).

La recarga pública de Carry16 con Idle21 y una hoja al 16,67 % presentó en NVIDIA los dos cuerpos y motores desde el tiempo guardado. Carry prepara primero el clip de la caja y admite Walking después para la entrega. Con el plazo de 10 s intacto, Surface obtuvo READY en 7,75 s. El dibujo 19 conservó las fases y permitió seleccionar a ambos trabajadores. El dibujo 426 confirmó una sola entrega y Draw drenó. [Recibo de la recarga de la pareja](performance/native-desert-carry16-two-gates-recovery-20261129.json).

En la recarga de Carry16, NVIDIA recuperó la caja y los dos motores al perder Draw con READY de Idle20 o Idle21 retenido. Cada pasada readmitió solo el sucesor pendiente y terminó con una entrega de 14 monedas y drenaje. [Recibos y alcance](native-terminal-resource-recovery-20261120.md#pérdida-de-draw-con-carry16-adquirida-y-ready-de-idle20-o-idle21-retenido).

Con el primer READY de Carry16 retenido antes de GO, el sustituto presentó la caja asignada y ambas solicitudes pendientes en el corte congelado a 14,80 s. Readmitió a los dos trabajadores con tickets nuevos. NVIDIA confirmó su selección, una sola entrega de 14 monedas, ambos portones abiertos y drenaje. [Recibo](performance/native-desert-carry16-first-ready-loss-20261201.json).

Con Task14 adquirido y el portón al 23,33 %, la pausa de menú actualiza el reloj directo de Draw en la frontera ejecutada de 10,84 s. Diez solicitudes de avance en pausa conservan la pose y la apertura. Al coexistir menú y visibilidad, el reloj solo cambia al entrar en la primera pausa y salir de la última. El primer avance tras reanudar lleva el mismo portón al 40 %. El control usa Game, WASM y Draw determinista. [Prueba y alcance](performance/native-causal-clock-20261109.json) · [Transición de pausa en Godot](https://github.com/godotengine/godot/blob/4.4-stable/scene/main/scene_tree.cpp#L905-L921).

En la prueba de navegador con NVIDIA Turing, la pausa llegó durante Task14 a los 10,45 s, con el primer portón al 8,33 % y el segundo cerrado. Los envíos 44 y 53 mantuvieron ambos motores y la pose. El reloj reanudó desde la misma frontera en el envío 55. El mismo trabajador completó una sola entrega y Draw drenó. El arnés controla los pasos del reloj y envía las órdenes Hosted de menú y visibilidad. [Recibo físico](performance/native-causal-clock-20261109.json).

En el control determinista de Home18, cambiar el avance nocturno de ×1 a ×5 y volver a ×1 conserva el corredor y el motor de portón adquiridos. El trabajador mantiene su pose y sus fases mientras espera la apertura. Draw escribe la misma muestra de reloj para ambos y Home19 retira el cuerpo una sola vez. La prueba usa Game, WASM y una cola GPU determinista. [Control del cambio de velocidad](../../tests/native-task-return-authority.test.js).

La recarga fría del guardado público de Carry16 volvió a admitir la caja desde la pose y las fases guardadas. NVIDIA presentó los dos motores a la edad cero de Carry16, permitió seleccionar al trabajador y confirmó una sola entrega antes de drenar. [Pruebas de recarga](native-terminal-resource-recovery-20261120.md#recarga-fría-durante-carry16-con-dos-portones) · [Recibo de NVIDIA](performance/native-desert-carry16-cold-checkpoint-20261129.json).

En el mismo recorrido de Desierto, perder Draw durante Carry16 mantuvo el cuerpo, la edad acumulada y ambos motores. El primer envío del sustituto incluyó las nueve piezas de la caja. El picker seleccionó al trabajador con el reloj retenido. Tras reanudar, NVIDIA presentó Delivery17 y el sustituto drenó. [Recibo del reemplazo de Carry16](performance/native-desert-carry16-two-gates-recovery-20261129.json).

En Gran Río y Volcanes 712, la incursión nocturna con un civil refugiado ya presenta la aproximación, ambos golpes y la retirada con el perfil nativo explícito. NVIDIA comprobó el primer READY retenido, las cinco edades iniciales y el drenaje. Standalone y pthread rechazaron una huella sólida añadida en el mismo tramo antes del GO. [Recibos de la incursión](performance/native-inland-first-night-20261129.json).

Los controles continuos de Gran Río y Volcanes 712 completaron también la segunda y tercera noches. NVIDIA comprobó la hiena de la segunda noche desde un guardado Home19, con siete edades iniciales a cero, tres golpes, ausencia y drenaje. En esa versión, el nacimiento del león detenía la partida continua si el trabajador seguía en Home18. [Segunda noche y fallo de la cuarta](performance/native-inland-sheltered-nights-20261129.json).

La cuarta noche de Gran Río y Volcanes 712 reutiliza el relevo de Home18 hacia la huida. WASM comprueba la separación con el radio propio del león y el margen de encuentro. Rechaza un origen solapado, un radio ajeno y una generación ajena. En NVIDIA, la recarga de los dos recorridos presenta ambos relojes a edad cero y acredita el picking del trabajador, Home19, cuatro golpes, la retirada y el drenaje. [Prueba de la cuarta noche y recarga](performance/native-inland-moving-home-lion-20261129.json).

En Gran Río y Volcanes 712, la selección de 35 pruebas de CPU incluye ambas partidas de cinco noches y los controles de derrumbe de Desierto y Sabana. Los avances de 0,05 s y de 1 s ejercitan el refugio previo y la huida desde Home18. En NVIDIA, desde los guardados del quinto día, kind4 retira la huella original y presenta ceniza, humo y escombros mientras conserva el Retreat del rinoceronte. Ambas partidas presentan después la ausencia del animal y drenan tras la derrota. [Alcance y recibos de la quinta noche](performance/native-inland-rhino-ruin-20261129.json).

El recorrido desde el selector de Gran Río reveló que la primera contratación podía agotar el plazo de Task14 mientras Surface todavía aplicaba publicaciones anteriores. La entrada compartida de Farm23 y Task14 entrega ahora la secuencia mínima al pump ordinario. Los controles alcanzan la publicación exacta, ceden entre tandas y dejan la siguiente publicación pendiente. En NVIDIA, la repetición desde el selector presentó Task14 y Action15 con el mismo cuerpo y confirmó el primer riego. [Corte de arranque y controles](performance/native-inland-menu-first-worker-20261129.json).

En otro arranque de Gran Río, la publicación requerida por Task14 llegó a los 2,23 s. El roster tardó 7,11 s mientras la cola atendía otros grupos de mallas. La preparación de la ruta dispuso de 626 ms antes de la cancelación. La cola da prioridad a las dependencias del rig que espera su primer Task14 y alterna con el trabajo ordinario si ambos están pendientes. Pasaron 184 pruebas. En la repetición desde el selector en NVIDIA, Task14 y Action15 se dibujaron a edad cero en el mismo cuerpo y se confirmó un único primer riego. [Trazas y controles](performance/native-inland-menu-first-worker-20261129.json).

En el recorrido continuo que confirmó los dos golpes del primer facóquero, el centro quedó en 560 HP y Retreat agotó su plazo después de recibir la publicación 7858. En otro recorrido el siguiente Route26 agotó el plazo tras el primer golpe. Ese recibo identifica el paquete ordinario 1254, el Strike27 revocado y la publicación 7931 aplicada a tiempo. En la repetición con la prioridad de Task14 también hubo dos golpes. Para Retreat, Surface completó el rig y los pipelines y pasó 8,28 s esperando el cierre del frame anterior. Solicitó capturar el paquete a 178 ms del vencimiento. El recibo carece de los acuses de transporte y dibujo que permitan identificar al dueño de la espera. [Secuencias y recibos de las partidas](performance/native-inland-menu-first-worker-20261129.json).

La corrida instrumentada posterior completó la primera incursión de Gran Río desde el menú y presentó la ausencia en el envío 1154. Draw admitió con antelación los paquetes ordinarios que precedían al segundo Route26 y a Retreat. Tras 220 y 215 oportunidades con `stale-binding`, los presentó y envió sus acuses. Queda localizar qué condición impedía dibujarlos durante esos intervalos. El segundo día agotó el plazo de Farm23. Surface tardó 6,80 s en aplicar la publicación 8643 y luego canceló la admisión del rig. El avance dirigido ya admite esta petición cuando los trabajadores publicados están refugiados y carecen de ruta nativa. Pasaron 59 pruebas. Falta la repetición física del segundo día. [Recibo de la partida y controles](performance/native-inland-menu-first-worker-20261129.json).

El roster carga `Walk_Skip` en paralelo al rig de un trabajador confirmado con Task14 o Farm23 pendiente. Si ambos llegan juntos, el primer ticket incluye las mallas originales y sus réplicas. Una llegada tardía usa la admisión habitual. El enlace de movimiento histórico conserva los materiales fuente de esas réplicas. Pasaron 196 pruebas, incluido el rig original. En el arranque de Gran Río con NVIDIA y el perfil histórico activo, `include` del primer ticket enumeró las ocho mallas del clip y su fuente. Task14 y Action15 se dibujaron a edad cero en el mismo cuerpo y Game confirmó el primer riego. [Controles y recibo físico](performance/native-inland-menu-first-worker-20261129.json).

El selector de Gran Río 712 también llegó al primer riego en NVIDIA cuando la aplicación eligió el ciclo nativo por configuración de Vite. El arnés dejó que la aplicación eligiera el perfil. Los envíos 72 y 243 presentaron Task14 y Action15 en el cuerpo 1 a edad cero. Al revisar la captura anterior de la cuarta noche, el productor tenía pendiente el paquete 4620 después de que Draw devolviera el 4619 por revocación. Falta el estado del 4620 en el Host. [Arranque y corte anterior de la cuarta noche](performance/native-inland-menu-first-worker-20261129.json).

En la continuación desde ese arranque, el facóquero consumió sus dos golpes y dejó el centro a 560 HP. El Host devolvió el 1246 revocado y admitió el 1247 con sus recursos listos. En la primera oportunidad, el reloj efectivo quedaba en 423,30 s frente a los 427,90 s que exigía el paquete. El respaldo 1245 dependía del Strike27 ya revocado. El 1247 seguía sin acuse cuando venció la preparación de Retreat y se detuvo la partida. La misma captura registra otro paquete con 5,62 s entre admisión y primer envío. [Corte de transporte y operandos del reloj](performance/native-inland-menu-first-worker-20261129.json).

Draw puede liberar ese paquete sin someterlo cuando el canal directo acredita que el Strike27 revocado ya tiene un sucesor pendiente sobre el mismo cuerpo. El dibujo anterior queda congelado y el reloj conserva su horizonte. En NVIDIA, desde el guardado Home19 de Gran Río y con el retraso del reloj de dibujo controlado, el Host descartó el envío 265. El 267 presentó Retreat a edad cero sobre el cuerpo 1. El facóquero confirmó dos golpes, dejó el centro a 560 HP y salió. Draw drenó al amanecer. [Comparación y alcance](performance/native-inland-menu-first-worker-20261129.json).

La repetición continua de Gran Río 712 desde el selector superó el corte de la primera noche sin retraso inyectado. Confirmó los dos golpes del facóquero, dejó el centro a 560 HP y presentó la ausencia en el envío 1241, con cero bindings. Draw descartó tres paquetes ordinarios ante sucesores acreditados. Sus acuses coincidieron con el paquete pendiente y los tres sucesores se dibujaron a edad cero. El tercer descarte permitió la segunda aproximación del león sobre el cuerpo 8. [Recibo y acuses](performance/native-inland-menu-first-worker-20261129.json).

La misma partida completó las tres primeras incursiones. En la cuarta, el segundo Strike27 del león esperó el envío ordinario 4987, ya admitido con los recursos listos. El reloj de dibujo quedó en 2184,29 s frente a los 2184,39 s que exigía ese envío. El Route26 que sostenía al animal al final de la aproximación seguía vigente. El envío quedó sin acuse al vencer la preparación y la partida se detuvo con el centro a 305 HP. [Corte de la cuarta noche](performance/native-inland-menu-first-worker-20261129.json).

Durante Strike27, Surface puede indicar qué preparación espera el envío pendiente. Draw solo libera ese envío si lo cubre la autoridad, acredita la misma ruta y el mismo cuerpo y ya presentó su extremo. En NVIDIA, desde el guardado de la cuarta noche y con retraso de reloj controlado, descartó el paquete 270 y presentó el segundo golpe en el 271 a edad cero. El león completó los cuatro golpes sobre el cuerpo 2, dejó el centro en 185 HP, salió y Draw drenó. [Control del relevo](performance/native-inland-menu-first-worker-20261129.json).

La repetición de Gran Río 712 desde el selector completó cinco noches en NVIDIA con la misma autoridad y el mismo Draw. El arnés esperó la publicación visible y la cola de admisión vacía durante la primera pausa de contratar. Los envíos 1243, 5305 y 5311 se descartaron con acuses emparejados al preparar Strike27 sobre un Route26 llegado. Los sucesores se dibujaron a edad cero. Hubo cinco contrataciones pagadas, una entrega, 14 golpes y 33 primeros envíos de animal a edad cero. El envío 6463 presentó el derrumbe con el cuerpo 10 todavía en Retreat. El 6472 presentó la ausencia y el 6476 quedó como último envío al drenar tras una sola derrota. Quedan el arranque sin esa espera y C4. [Campaña y recibos](performance/native-inland-menu-first-worker-20261129.json).

El 30 de noviembre se repitió la primera contratación de Gran Río 712 en NVIDIA con el perfil nativo seleccionado por Vite. El arnés confirmó la compra al quedar habilitado el botón, con el plazo ordinario y sin la espera previa. Se canceló Farm23 con la fuente todavía pendiente. Task14 alcanzó su publicación 234 en tres turnos, recibió READY a los 5,74 s y se dibujó en el envío 69. Action15 se dibujó en el 241. Ambos empezaron a edad cero en el mismo cuerpo. Game confirmó un solo pago de contratación y el primer riego de `plant-3`. La campaña previa de cinco noches conserva su alcance y C4 sigue pendiente. [Recibo de contratación inmediata](performance/native-inland-menu-first-worker-20261129.json).

La continuación del mismo arranque entregó una caja. El facóquero hizo un primer golpe y dejó el centro a 580 HP. Draw sometió el segundo Strike27 a edad cero en el envío 1200, sobre el mismo cuerpo. Unos 9,50 s después, el rechazo del paquete ordinario que cedió paso a ese golpe activó la recuperación visual. La autoridad quedó en 421,05 s, con suelo de publicación 7993 y último acuse de Surface en 7924. La recuperación agotó su plazo de activación. Queda localizar la condición que frenó el paquete ordinario posterior al segundo GO. [Recibo del corte en la primera noche](performance/native-inland-menu-first-worker-20261129.json).

La repetición instrumentada de contratación inmediata sí completó la primera noche en NVIDIA, con dos golpes, el centro a 560 HP, la retirada en el envío 1264 y el drenaje del Draw original. Antes de grabar el primer paquete ordinario posterior al segundo Strike27, Surface aplicó la publicación 7931. Draw esperó el reloj causal con los recursos listos y, al terminar el golpe, devolvió ese paquete por revocación. El control con el canal y el diario de producto reproduce el otro orden con 127 entradas y el candidato 7931 aún sin acuse. La autoridad bloquea nuevas publicaciones antes de saturarse, y solo se desbloquea al confirmar 7931. La captura fallida no conserva qué paquete ordinario mantenía ocupado al productor. [Comparación y control de admisión](performance/native-inland-menu-first-worker-20261129.json).

Un control con Game, WASM y el Host de Draw reproduce ambas esperas. La autoridad queda detenida antes del segundo impacto y el Host retiene el paquete ordinario sin dibujarlo. Al entregar el acuse de 7931 desde el arnés, Game avanza, registra el segundo golpe una vez y Draw devuelve el paquete revocado. La prueba usa cola GPU y reloj deterministas. Queda desbloquear la aplicación del checkpoint desde el productor real. [Control del orden de publicación y dibujo](performance/native-inland-menu-first-worker-20261129.json).

Si Surface ya recibió un checkpoint de recuperación y Draw espera el reloj con un Strike27 aún vigente, el productor puede pedir la retirada del paquete ordinario exacto. Draw conserva el golpe adquirido y devuelve el paquete sin someterlo. La confirmación ordinaria del checkpoint libera la admisión de la autoridad. El control con Game, WASM y ambos canales verifica los dos golpes, la conservación del Draw activo y el dibujo normal de un paquete que ya puede presentarse. Pasaron 334 pruebas de Host, canal y diario. [Contrato y control](performance/native-inland-menu-first-worker-20261129.json) · [Acuse de un ciclo sin imagen en Chromium](https://chromium.googlesource.com/chromium/src/+/c370dac8ec6123480b37969f075d24cdd3c927f8/components/viz/service/frame_sinks/compositor_frame_sink_support.cc).

En NVIDIA, la primera noche desde el selector con contratación inmediata ejercitó esta retirada durante el segundo golpe. Draw devolvió el envío 1268 al recibir la solicitud del checkpoint 7996. El productor aplicó hasta 7999 unos 77 ms después de recibir la retirada. Ambos golpes empezaron a edad cero, el centro quedó a 560 HP, Draw acreditó la ausencia del facóquero y la partida llegó al amanecer con el mismo consumidor. La comprobación cubre una noche y el orden causal de la reparación. C4 sigue pendiente. [Recibo físico](performance/native-inland-menu-first-worker-20261129.json).

La sesión continua de Gran Río 712 completó cuatro noches y cinco contrataciones inmediatas con el mismo Draw y la misma época. En la quinta presentó el golpe y Retreat del rinoceronte con el cuerpo 10, ambos a edad cero. La preparación de la ruina agotó el plazo antes de READY. Surface ya tenía la publicación 40908 a los 307 ms. El paquete ordinario 6615 quedó admitido y el reloj de Draw lo vetó a los 616 ms. El diario conservaba 22 entradas sin checkpoint candidato. Quedan por resolver la espera de la preparación y por verificar el derrumbe, GameOver y el drenaje de esa sesión. [Recibo de la campaña](performance/native-inland-menu-first-worker-20261129.json).

El control con Game, WASM y la cola determinista reproduce que una ruina preparada espera al paquete ordinario del Retreat mientras Draw sigue presentando el anterior. Adelantar solo el reloj de Draw permitió enviar ese paquete y completar la misma propuesta de ruina. [Control del corte](performance/native-inland-menu-first-worker-20261129.json).

La propuesta de ruina que conserva Retreat puede devolver un paquete ordinario bloqueado por el reloj de Draw. El consumidor verifica el mismo mundo, el cuerpo y la secuencia directa, mantiene el paquete activo y conserva las subidas recuperables. NVIDIA presentó la ruina y GameOver desde el guardado de Gran Río en dos pasadas. Con atraso inducido, Draw devolvió el paquete 88 sin someterlo y presentó la ruina en el 89 a los 2765,0557 s. Ambas pasadas drenaron. [Controles y alcance](performance/native-inland-menu-first-worker-20261129.json) · [Gestión del rechazo de cuadros en Chromium](https://chromium.googlesource.com/chromium/src/+/c370dac8ec6123480b37969f075d24cdd3c927f8/components/viz/service/frame_sinks/compositor_frame_sink_support.cc#746).

La siguiente corrida de Gran Río 712 desde el selector completó las cinco noches en NVIDIA con cinco contrataciones pagadas, una entrega y una sola derrota. Conservó Draw y la época de autoridad. Confirmó 14 golpes y los 33 primeros envíos de programas nativos de las bestias a edad cero. El paquete 5889 presentó la ruina kind4 con el Retreat del rinoceronte en el cuerpo 10. Draw presentó la ausencia en el 5898 y drenó. En ese recorrido se devolvieron diez paquetes ordinarios durante Route26 o Strike27. La devolución de un predecesor de la ruina se validó en la pasada dirigida desde el guardado. C4 sigue abierto. [Recibo continuo y límites](performance/native-inland-menu-first-worker-20261129.json).

En la primera pasada de Volcanes 712 desde el selector, Draw presentó el segundo Strike27 a edad cero y Surface confirmó su adopción en la publicación 8219. Mientras el siguiente paquete ordinario esperaba el reloj, venció el temporizador del paquete 1392 devuelto antes del golpe. El Worker resuelve ahora ese temporizador tras la presentación y adopción del Strike27 de la misma ruta. El control determinista conserva el temporizador de una ruta ajena. Pasaron 92 pruebas. [Corte y control del temporizador](performance/native-volcanes-selector-strike-adoption-20261130.json).

La repetición de Volcanes en NVIDIA confirmó el cierre del temporizador al aplicar la publicación 8000, con el Route26 del ticket 58 y el Strike27 del 60 sobre el mismo cuerpo. La misma partida completó las cinco noches con cinco contrataciones pagadas, una entrega, 14 impactos únicos y 33 primeros envíos nativos de las bestias a edad cero. El paquete 6978 presentó la ruina con el Retreat del rinoceronte en el cuerpo 10. Draw presentó la ausencia en el 6985 y drenó en el 6991, con la misma época de autoridad y cero activaciones de Recovery. Queda abierta la validación de cadencia C4. [Recibo continuo de Volcanes](performance/native-volcanes-selector-strike-adoption-20261130.json).

En las ventanas instrumentadas de Volcanes, Draw presentó 706 paquetes ordinarios y acusó la obsolescencia de otros 22. Los tres admitidos con mayor espera antes de su primer dibujo tardaron entre 7,06 y 8,62 s. Desde el primer veto, el tiempo hasta alcanzar el reloj exigido por cada paquete, estimado a velocidad 1×, quedó a entre 14,5 y 40,7 ms del tiempo observado. La espera de recursos de esos tres paquetes fue inferior a 0,06 ms. Las marcas capturan la liquidación de cada paquete y omiten los dibujos repetidos durante la espera. [Corte del reloj y alcance](performance/native-volcanes-selector-strike-adoption-20261130.json).

Avance de f-R4: [identidad de recursos ligada al commit nativo](f-r4-resource-boundary-20261113.md).
Los paquetes que llegan tarde, los command buffers antiguos y los envíos directos
no pueden adoptar la época nueva por su momento de recepción. En Desierto 983 se
comprobaron la espera con READY retenido en CPU y el dibujo real de la ruina con
la ruta adquirida del facóquero en NVIDIA. Quedan las variantes de ruta y mutación
fuera de esa calificación. [Recorrido](native-desert-mixed-flight-center-20261125.md#elección-entre-dos-centros-alternativos).

**Alcance del cierre de e-R1:** mecanismo cinemático de unión ocupada, materiales
zarzas/empalizada/reforzado intactos y apoyo plano validado por el terreno nativo.
No se alteran mallas, bisagras ni velocidad. No se declara separación interna de
sus piezas: las zonas de solapamiento siguen ocupadas para cuerpos/obstáculos,
sin excepciones por ID. Apoyo no plano/desconocido y cambio visual/de ciclo de
vida no soportado rechazan explícitamente; no hay fallback silencioso ni activación
en la partida. La expansión de clases y la integración pertenecen a A6-05/e-R3.

**Alcance del cierre de e-R2:** `nav_gate_admit_route` prueba y publica en una
operación la ruta existente, esperas, motores futuros y reservas ligadas a
sesión/slot/generación/cuerpo. El ejecutor nativo la recorre sin repetir geometría
o planificación en pasos ordinarios. Se validan las tres puertas cerradas,
múltiples puertas, tráfico, marcos/hoja abierta, fases/presupuesto, tareas,
mutaciones rechazadas y cancelación antes/durante el cruce. La política no puede
congelar/cerrar una promesa reservada ni borrar su puerta. Cancelar una apertura
congela el motor y revoca por eventos las rutas dependientes; un cuerpo detenido
en el paso mantiene la protección de ocupación.

La suspensión ahora revoca el handle ejecutable y conserva el mismo `RouteSlot`,
su sufijo y pose congelada. La reanudación por comando/evento nativo vuelve a
probar el sufijo y reservas antes de asignar una generación nueva, sin planner.
Offsets nativos conservan distancia/fases/presupuesto incluso en esperas o
suspensiones repetidas. Fallar por tráfico/obstáculos conserva el sufijo; cancelar,
cambiar objetivo, retirar cuerpo o reiniciar autoridad lo descarta. La reanudación
no es un timer ni un retry por tick, y no activa consecuencias de gameplay.

También se conserva un cierre ya autorizado hasta el instante nativo de petición
futura; se invierte continuamente desde su pose prevista, manteniendo la regla
de 0,6 s. Los nudos y cotas de movimiento cubren ambos tramos en las pruebas de
cuerpos/objetos/otras hojas. Cancelar al principio, aun con apertura actual 1,
retira también ese cierre futuro y suspende las rutas que dependían de él.

Las reservas se retienen hasta liberar la ruta; no caducan por timer ni programan
cierre automático. Un evento posterior de política puede cerrar solo después de
liberar y comprobar ocupación/trayectorias. Es la clase física nativa de e-R1,
no activación en gameplay, persistencia entre acciones/guardados, resolución de
todo el tráfico o aceptación con personajes. Esos límites ya pertenecen a los
IDs pendientes; no se añaden nuevos entregables.

**Evidencia del criterio, no porcentaje de avance:** el escenario WASM integrado
recorre dos puertas inicialmente cerradas con la polilínea elegida, se suspende
ante la segunda, conserva el sufijo/fases/carrera, rechaza una reanudación con
obstáculo y se readmite tras retirarlo hasta llegada/fin. Repetir el registro de
comandos da el mismo resultado. Los 300 avances ordinarios no añaden geometría,
sensores, barridos o consultas de planificación. Las pruebas complementarias
verifican cierre protegido, ocupación detenida, los tres materiales, inversión
parcial de cierre, reservas compartidas, épocas/generaciones y fallos atómicos.

**Límite de integración descubierto:** algunos conectores del planner anterior
tocan el marco real. La admisión los rechaza y conserva ruta/tarea/objetivo; no
los desvía ni ignora contactos. Se comprueban tanto este rechazo como tareas
admisibles cuando el corredor autorado y el conector coinciden. Producir rutas
de gameplay compatibles pertenece a la integración ya pendiente, no se da por
resuelto por admitir una polilínea de prueba.

**Alcance del cierre de f-R1:** el reloj opt-in se publica desde el estado del
cohort realmente ejecutado por Wild Engine, nunca desde el futuro que propone
un paquete preparado. `committedThrough` es finito; dibujar puede interpolar
dentro de esa frontera, no sobrepasarla ni ampliar el límite válido de recursos
del paquete, ni activar recursos futuros antes de su inicio válido. Requiere una base nueva consciente del reloj, no actualiza a ciegas
un consumidor histórico ya vivo. El modo pertenece a la conexión: quitar una
etiqueta de ruta en otra generación no lo desactiva. Pausa/velocidad y revocaciones llegan
por el mismo canal directo, fuera de preparación/recursos, y no rebobinan tiempo.
El modo causal bloquea avances nativos durante pausa y cambios de tiempo por
fuera del ejecutor. Contadores de reloj e intención, época y sesión se validan
antes de conceder tiempo; una propuesta de motor anterior a cambiar política
de reloj queda obsoleta aunque el tiempo lógico sea el mismo.

La aceptación real usa un plan nativo admitido/ejecutado, un paquete GPU y tres
bloqueos síncronos de 500 ms: pausa/cambio de velocidad, ejecución a velocidad ×2
y silencio hasta agotar la frontera seguido de revocación. Hubo 15 dibujos por
bloqueo, sin superar ninguna frontera ejecutada ni retroceder; el recibo GPU
llegó antes de desbloquear preparación. Hay readback de posición/fases/carrera
GPU contra el sampler nativo y contadores geométricos sin cambios. Es triángulo
diagnóstico, no aceptación con personajes. Si la autoridad no publica avances,
el dibujo se detiene: la existencia de una ruta futura no concede tiempo no
ejecutado. No se activa este modo en gameplay ni se retira el fallback protegido.

El gate D de la ruta del facóquero cuenta también con dos bloqueos
síncronos del Preparador en NVIDIA. Durante el primero, el canal directo
retiró la generación 3 y Draw presentó el Escudo ya preparado en el
cuadro 51, a 39,70 ms del inicio del bloqueo. Hubo 15 envíos y ninguno
usó la ruta retirada después de la revocación. Durante el segundo,
el cuadro 53 se reprodujo 15 veces y el reloj de su nueva ruta avanzó
de 375,95 a 376,45 s dentro del horizonte autorizado. La misma partida
confirmó una activación, el mismo cuerpo y cultivo, y drenó. La prueba
usa la calificación de Escudo y mide envíos del Host a 30 Hz. El cierre
de f-R4 y la validación de 60 FPS siguen pendientes.
[Recibo y trazas](performance/native-shield-raid-crop-reroute-nvidia-20261126.json).

**Alcance del cierre de f-R2:** las cuatro familias del criterio usan una
propuesta nativa no efectiva y el mismo commit condicionado: barreras individuales
y en lotes, polígonos y permeabilidad; altas/bajas de residencia y publicación
pthread; supresión/restauración canónica de props; lotes/reemplazo de asentamientos
del terreno. El preflight conserva los vetos actuales y no publica mundo, IDs ni
revocaciones. Se confirma solo tras el recibo GPU exacto; cambios de cuerpo,
mundo, ruta, reloj o motor durante la espera invalidan el ticket. La mutación
canónica vuelve a comprobar sus dependencias al commit; no hay planner JS ni
comprobación geométrica periódica.

Tras un commit efectivo se invalida el paquete anterior y se rechazan los que
todavía estaban esperando recursos; no se inventa un frame actualizado: la imagen
permanece detenida hasta que llegue otro paquete. Las operaciones GPU fuera de
frame tampoco pueden colarse durante el drenaje. **Dependencia descubierta:**
mantener la imagen y generar/aplicar los recursos nuevos de manera coordinada es
f-R4; la protección de todos los consumidores y relevos sigue en f-R3. Este
incremento no acredita ninguno de esos IDs ni activa el camino en producto.
Las altas/bajas de chunk actualizan el espejo JS existente únicamente con los
resultados nativos; el enlace con el stream/recursos de juego sigue sin activar.
Si falla la conversión después de un commit físico, se cierra el canal: nunca se
libera como si el commit no hubiera ocurrido.

[Evidencia WASM/WebGPU de una barrera](performance/native-barrier-mutation-20261109.json)
y [seis operaciones de las cuatro familias](performance/native-world-mutations-20261109.json),
cada una durante un bloqueo real de 500 ms. El paquete previo se mantiene
congelado tras el commit; no se afirma que la geometría nueva ya esté dibujada.
El dominio es el validado por A6-04.a–d; no se generaliza silenciosamente a
terrenos/estados no soportados. Las recetas de props/terreno se comprueban de
nuevo al commit nativo: ese coste de evento y la congelación hasta recursos nuevos
quedan explícitos, no son trabajo por tick ni aceptación de rendimiento integrado.

**Siguiente bloqueo concreto:** f-R4, representación gráfica coordinada de la
mutación. Junto con la integración de entidades de e-R3 permite aceptar e-R4.

**Incremento f-R3, 13 de noviembre:** registro de consumidor actual y candidato
en la autoridad, retirada directa con congelación/drenaje GPU y tokens por
conexión, mutación bloqueada durante relevo y rechazo conservador de propietarios
sin prueba. Pérdida real de dispositivo y disposición drenada se distinguen de
un cierre de puerto. [Auditoría, implementación y límites](migration-checkpoint-20261113.md).
El primer incremento era parcial; el registro nativo de todas las colas y sus
comprobaciones antes/después de cada frontera completan el criterio de seguridad
de f-R3. No se habilita autonomía de producto ni se cierra el padre f.

**Alcance de f-R3:** mismas clases nativas opt-in que f-R1/f-R2. Los publicadores
se registran en su bridge con el propietario de frontera; una mutación o motor
de puerta no acepta un recibo individual que omita otra cola. Una cola que llega
durante la espera invalida la propuesta antes del commit. Dejar de observar o
cerrar un puerto conserva su entrada; solo un drenaje certificado permite
retirarla. El relevo de la autoridad usa el mismo registro de consumidores.
La política ante un canal irrecuperable es fallo explícito y ausencia de commit;
no se simula progreso, no se concede tiempo futuro y no se descarta ese
propietario incierto al abrir un Worker nuevo. Recuperar un dispositivo perdido
real sí conserva la autoridad, como acredita el recibo de navegador. Las
mutaciones coordinadas ya pueden adoptar el paquete preparado durante un
bloqueo del preparador, incluidos cuerpo suspendido/puerta fija y su reanudación
preparada con el trabajador original. La reanudación cubre la entrada nativa
explícita Idle a Walk; asignaciones ordinarias, demás acciones y alimentación/
aceptación ordinarias siguen dentro del criterio f-R4 pendiente.

**Cómo se informará el avance:** entrega cerrada y evidencia; entrega parcial
y qué criterio falta; IDs aún pendientes; cambios de alcance descubiertos,
si los hubiera, señalados expresamente. No añadir requisitos silenciosamente a
esta lista ni presentar más pruebas aisladas como cierre del producto.

## Checklist principal y detalle técnico

**Backlog y regresiones históricas.** No son nuevas puertas de aceptación. Evaluar cada punto solo si su causa afecta a un hito funcional o de rendimiento del [criterio vigente](A6-CIERRE-VIGENTE.md); no exigir posiciones, tiempos o poses exactas.

- [ ] **A6-01 — Integración con gameplay.** Conectar ejecución nativa a entidades,
  llegadas, cambios de intención y fronteras de acción en la partida real, sin
  dos autoridades de movimiento. El núcleo cinemático opt-in existe; la
  integración completa de consecuencias sigue pendiente.
- [ ] **A6-02 — Estado persistente de locomoción.** Mantener fases, presupuesto y
  transiciones entre intenciones y guardados. Hay paridad temporal de marcha,
  carrera/carga/huida de trabajadores; faltan offsets persistentes y transiciones
  todavía no representadas, incluida entrada de animales.
  Las esperas iniciales/intermedias del timetable ya detienen fases y carrera;
  no equivalen aún a offsets persistidos entre intenciones o guardados.
- [ ] **A6-03 — Resolución de tráfico.** Hay detección continua y cierre de
  paradas. Faltan esperas/cesiones de tráfico, desvíos y reanudación por eventos, sin
  inanición ni planner JS paralelo.

  Con dos contratos activos en Desierto, la reserva de Farm23 bloquea el
  relevo de Harvest15 a Carry16. El cultivo y la posición de trabajo se
  conservan hasta que el segundo cuerpo entra en Idle22 y despeja el tramo.
  WASM y el Host con cola determinista verifican el reintento, el mismo cuerpo
  para el traslado y la entrega, y un único abono antes del fin del turno.
  El control falla al dejar aparcada la primera solicitud bloqueada.
  [Control de tráfico](../../tests/native-production-lifecycle.test.js).

  Si el punto de entrega de Carry16 está ocupado por un cuerpo Idle
  acreditado, la acción Harvest15 completada conserva la tarea, el
  cultivo y la pose. En el siguiente límite WATCH del bloqueador, WASM
  vuelve a comprobar esa acción y el punto de entrega. Si encuentra un
  paseo local que cabe dentro del ancla y deja libre el corredor del
  portador, lo propone mediante Idle22. Con READY retenido, ninguna
  pose, tarea ni entrada del saldo cambia. Después, Carry16 adquiere por
  su prueba habitual y la liquidación registra una sola entrega en el
  punto de entrega original. El control de Game y Draw determinista
  falla en el primer WATCH con el binario previo.
  En NVIDIA, se pidió el paseo a 26,95 s y se presentó tras retener
  READY. El cuerpo 1 conservó la acción y entregó a 34,10 s con un abono.
  El primer dibujo observado de Carry16 usó una edad de 0,05 s.
  Draw drenó sin errores. Este recorrido no atraviesa un portón.
  [Regresión del punto de entrega ocupado](../../tests/migration-harvest-acceptance.pending.test.js) ·
  [Recibo de NVIDIA](performance/native-desert-carry-endpoint-yield-20261201.json).

  Un segundo control cruza el portón con la caja. Idle22 ocupa primero la
  ruta de Task14 y después se queda sobre el cultivo. Al terminar WATCH,
  WASM reconoce la solicitud de cosecha vigente y elige un paseo local
  cuyo destino deja libre todo el corredor del cosechador. Ambos conservan
  sus poses y fases con READY retenido. El paseo adquiere por Idle22 y se
  comprueba con la admisión habitual de terreno, hojas y reservas.
  WASM y el Host determinista verifican Task14, Harvest15, Carry16
  y liquidación17 en el cuerpo 2. Carry16 presenta el reloj del portón
  1000000. Game registra una cosecha, una entrega y un solo abono.
  El binario anterior falla en el primer límite WATCH. En NVIDIA Turing
  se seleccionó el paseo a 40,60 s. Durante la retención de READY se
  conservaron ambos cuerpos y el cultivo. El envío 380 presentó el
  paseo del cuerpo 1. El cuerpo 2 conservó la tarea, cruzó el portón con
  la caja y registró una sola entrega y un solo abono a 61,55 s. Draw
  drenó sin errores. Siguen abiertos los destinos que carecen de un
  paso local seguro.
  [Regresión de cosecha con tráfico y portón](../../tests/migration-harvest-acceptance.pending.test.js) ·
  [Recibo de NVIDIA](performance/native-desert-occupied-crop-yield-20261201.json).

  Si la prueba de Task14 identifica un cuerpo estacionario cuyo disco
  cubre el punto de llegada, WASM recuerda ese bloqueo en el slot de la
  solicitud vigente. En cada publicación la autoridad comprueba la
  ocupación antes de volver a preparar. El cambio de posición, la retirada
  del cuerpo o una nueva reserva de movimiento reabren la prueba completa.
  Otro trabajador puede adquirir mientras la primera asignación espera.
  Con Game, WASM y Draw determinista, los intentos para la misma solicitud
  pasaron de 214 a 61. Los 41 conflictos con una trayectoria activa
  siguieron comprobándose y la adquisición ocurrió en el mismo instante
  simulado. El control de standalone y pthread comprueba que un obstáculo
  en mitad del corredor conserva la opción del desvío.
  En NVIDIA, la espera quedó registrada a 25,60 s y se levantó a
  41,75 s tras adquirir Idle22. Task14 y Carry16 dibujaron su primera
  muestra con edad cero. El mismo trabajador entregó por el portón
  1000000 y obtuvo un abono a 62,45 s. Draw drenó.
  [Pruebas de tráfico de Task14](../../tests/native-task-start-traffic.test.js) ·
  [Recibo de la espera y reanudación](performance/native-desert-task14-endpoint-wait-20261201.json).

  Cuando el conflicto de Task14 corresponde a un trabajador estacionario
  en mitad del corredor, WASM puede rodearlo con un desvío local y volver
  a la ruta original. La propuesta conserva la tarea, el extremo y los
  portones. La admisión vuelve a comprobar terreno, hojas y reservas de
  todo el corredor. Standalone y pthread verifican el cruce del mismo
  portón, la pose intacta del bloqueador y la revalidación a otro instante.
  Si el otro cuerpo ocupa el cultivo antes de GO, el ticket se descarta
  y la misma tarea sigue pendiente. Con Game y el Host determinista, la
  cosecha empieza mientras el compañero sigue en la misma pose. El mismo
  cuerpo cruza en Task14 y Carry16, ambos con el reloj de la hoja, y Game
  abona una sola entrega. En la preimagen el compañero abandona su pose
  mientras la cosecha sigue esperando. En NVIDIA Turing, el trabajador
  pasó con 0,589 m de separación lateral y el compañero inmóvil. Draw
  presentó Task14 y Carry16 a edad cero sobre el cuerpo 1 y el portón
  1000000. Picking seleccionó al trabajador en Harvest15. La entrega
  se confirmó una vez a los 39,25 s y Draw drenó sin errores.
  [Control de Task14](../../tests/native-task-start-traffic.test.js) ·
  [Recibo de NVIDIA](performance/native-desert-task14-parked-detour-20261201.json).

  Si el otro trabajador está a la salida del portón y bloquea el barrido
  de la hoja cerrada o la reserva del cruce abierto, WASM identifica el
  cuerpo estacionario y la posición de la hoja. En su primer límite
  WATCH, Idle22 busca un paseo que permanece en ese lado, comprueba el
  barrido contra el mecanismo fijo y termina fuera de la envolvente del
  motor y del corredor de Task14. La hoja conserva su posición durante
  esa maniobra. Task14 vuelve a acreditar el cruce con su misma
  asignación. El control de hoja cerrada comprueba el rechazo por barrido
  y la nueva propuesta del mismo cruce. Con la hoja abierta, Game y el Host
  determinista conservan ambas poses y la asignación mientras se retiene
  READY. Después, el mismo cuerpo cosecha, cruza con Carry16 y genera un
  solo abono. En NVIDIA con el portón abierto, el paseo se seleccionó al
  terminar WATCH a 13,00 s y se presentó a los 14,90 s sin controlar la hoja.
  Los dos rigs conservaron sus 56 mallas. Task14 y Carry16 cruzaron el
  portón 1000000 y la entrega se confirmó una vez a los 42,75 s. Draw drenó
  sin errores. El primer envío de Task14 en esa pasada usó una edad de
  0,05 s. En la repetición, con el primer dibujo retenido hasta que el
  reloj avanzó 0,10 s, el mismo cuerpo se presentó con edad cero. El
  replay del mismo cuadro avanzó a 0,15 s con la hoja acreditada. El
  control determinista comprueba la edad escrita en ambos uniformes y
  la lectura de picking, también al cambiar a la referencia adquirida.
  La repetición confirmó un solo abono y el drenaje.
  [Controles de salida ocupada](../../tests/native-task-start-traffic.test.js) ·
  [Salida ocupada en NVIDIA](performance/native-desert-task14-gate-egress-20261201.json) ·
  [Primer dibujo retrasado en NVIDIA](performance/native-desert-task14-first-origin-20261201.json).

  En el mismo turno, un control con Game, WASM y Draw determinista
  contrata a un trabajador adicional por 24, retiene su READY de Farm23
  y lo cancela al pedir la primera cosecha. Task14 espera al compañero.
  El cuerpo 2 del recién contratado conserva el cruce en los dos Task14
  y Carry16.
  Durante una pausa en la primera vuelta quedan congelados la pose, la
  caja y el reloj de la hoja. Al reanudar, las dos entregas se confirman
  a los 34,30 y 65,60 s, con ocho adquisiciones dibujadas y dos abonos.
  NVIDIA presentó las ocho fases sobre el mismo cuerpo tras la espera
  del portón. La primera pasada arrancó con ambos trabajadores ya
  contratados. En la segunda, Game confirmó también la contratación
  adicional, el débito de 24 y la cancelación del READY de Farm23 antes
  del relevo a Task14. El recién contratado usó el cuerpo 2 en las dos
  vueltas. La pausa se confirmó a los 28,60 s y las dos entregas a los
  39,50 y 72,40 s. Se conservaron las 56 mallas de los dos rigs y Draw
  drenó sin errores. El perfil nativo se habilitó expresamente en ambas
  pasadas.
  [Dos cosechas con contratación en NVIDIA](performance/native-desert-gate-egress-paid-two-harvests-20261201.json) ·
  [Control previo con ambos trabajadores contratados](performance/native-desert-gate-egress-two-harvests-20261201.json).

  Una sola cosecha pasó por cuatro guardados públicos y recargas sucesivas
  con Game, WASM y Draw determinista. Los cortes quedaron en el portón
  ocupado (10,30 s), Task14 (14,50 s), Action15 (22,90 s) y Carry16 en
  marcha (25,70 s). Se reacreditaron las intenciones en épocas nuevas y el
  mismo trabajador entregó la misma caja una vez a los 36,00 s. En el
  último corte, el rumbo del tramo y la orientación guardada diferían en
  un ULP. La tabla gráfica conserva la orientación del cuerpo a edad
  cero y usa el rumbo de la ruta para edades positivas. Otro control
  distingue ambas orientaciones en Float32, incluida la reconstrucción
  de la tabla en un Draw de reemplazo, y rechaza una fase de carga
  adulterada. NVIDIA recargó el último guardado a los 25,70 s. El cuadro
  25 presentó a edad cero el Carry y el Idle21 del compañero junto con
  el motor del portón 1000000. Picking seleccionó a ambos trabajadores y
  Game confirmó la única entrega a los 35,80 s antes del drenaje.
  En la repetición desde ese guardado se destruyó el dispositivo con Carry
  ya dibujado y READY de Idle20 retenido. El recibo terminal del consumidor
  anterior acredita el suelo 3, los callbacks resueltos y su drenaje. El
  primer cuadro del sustituto conservó el cuerpo, el ticket de Carry, la
  edad cero, el portón y las nueve piezas de la misma caja a los 25,70 s,
  antes de reanudar. Idle20 adquirió un ticket nuevo. Picking seleccionó
  ambos cuerpos, se abonó una sola entrega y el sustituto drenó.
  [Control encadenado](../../tests/native-task-start-traffic.test.js) ·
  [Control gráfico](../../tests/native-terminal-worker-task-recovery.test.js) ·
  [Recarga de Carry16 en NVIDIA](performance/native-desert-gate-egress-carry-cold-20261201.json) ·
  [Pérdida y sustitución de Draw en NVIDIA](performance/native-desert-gate-egress-carry-loss-20261201.json).

  Al recargar el corte de Task14 con un Idle22 en marcha, WASM conserva
  la orientación guardada de los dos cuerpos en el instante de adquisición.
  La tabla gráfica conserva esa orientación a edad cero y usa el rumbo
  del corredor después. El test de la cosecha encadenada comprueba las
  poses y las fases de ambos trabajadores con el reloj congelado. La
  atestación de Task14 rechaza una orientación distinta al retimar READY.
  En esa misma recarga, dos pérdidas de dispositivo forzadas en NVIDIA
  validan la sustitución. El primer Draw reconstruye Task14, Idle22 y el
  portón abierto a 14,50 s. El segundo reconstruye Action15 a 22,65 s con
  el mismo cuerpo, tarea y objetivo. Cada sustituto presenta antes de
  reanudar. El recorrido termina con un único abono de la caja a 35,70 s
  y drenaje confirmado de los consumidores. Se ejecutó con el perfil DEV
  de Desierto y el WASM monohilo.
  [Recarga y dos sustituciones en NVIDIA](performance/native-desert-gate-egress-task-action-loss-20261201.json).

  La caída definitiva del Worker de simulación durante Harvest15 impedía
  salir por «Guardar y volver al menú». La autoridad fallida ahora muestra
  una salida al menú que conserva el último guardado. En Edge con NVIDIA
  Turing se guardó a 22,90 s y se provocó una excepción en el Worker real
  tras llegar a 23,15 s sin guardar. Al elegir «Continuar», otro Worker
  adquirió la misma tarea, objetivo, pose y fases a 22,90 s. El primer
  cuadro usó una época nueva y edad cero. Carry16 cruzó el portón 1000000 y
  Settlement17 abonó una sola vez la caja a 39,35 s, de 163 a 177 monedas.
  Los dos Draw drenaron. Este caso acredita la recuperación manual del
  guardado con el perfil DEV de Desierto. Quedan la sustitución continua de
  la autoridad y la cobertura del fallo en las demás fases.
  [Contraste del Worker de simulación en NVIDIA](performance/native-gated-harvest-authority-loss-20261201.json).

  En el control aislado de la sexta oleada de Sabana, los tres golpes de 5063
  dejan a 5067 esperando. La salida original de 5063 también queda bloqueada
  por el cuerpo de 5067. Route26 puede usar el desvío nativo tras comprobar
  todo el corredor contra terreno y reservas. Conserva el cuerpo y la salida
  original. 5067 adquiere su mismo cultivo antes de que 5063 llegue al extremo.
  Standalone y pthread rechazan el desvío con la salida ocupada. Queda
  acreditar el tráfico y la presentación de la oleada completa.
  [Recibo de los dos animales](performance/native-multi-animal-finished-strike-20261129.json).

  En la oleada ordinaria del día 44 de Sabana 712, «Continuar» en NVIDIA
  presentó 38 golpes, un fallo y las once retiradas Route26 a edad cero
  con los cuerpos originales. Tras RaidEnded y Dawn, Draw presentó la
  ausencia de los animales y drenó. Otro orden de preparación reproduce
  dos revocaciones a t111,35 en el Host determinista. WASM conserva los
  cuerpos 7 y 8, sus reservas y sus poses. Draw descarta sus generaciones
  anteriores y presenta las dos nuevas desde la misma fase. La oleada
  termina con 39 golpes y once salidas. El producto volvió a completar
  la oleada en NVIDIA con otro orden que no necesitó ese relevo. En el
  Host determinista, la pérdida de Draw a t111,40 conserva ambos pedidos
  pendientes y las tres rutas de otros animales. El sustituto presenta el
  mundo retenido, readmite 101 y 102 y llega a las once salidas. En NVIDIA,
  «Continuar» desde el guardado posterior a la revocación también recupera
  Draw con ambas solicitudes pendientes. Dos fences certifican el mundo y
  el sustituto presenta las dos rutas a edad cero. Otro control en una sola
  sesión NVIDIA reproduce el orden de admisión con reloj controlado. El
  cuadro 470 conserva las dos generaciones anteriores. Game confirma el
  golpe que destruye dos cultivos a t121,95 y WASM revoca ambos corredores.
  Los cuadros 477 y 478 presentan las nuevas generaciones a edad cero con
  los mismos cuerpos, blancos, poses y fases. El control coteja 55 envíos y
  termina con dos confirmaciones de drenaje. Al perder el dispositivo justo
  tras las revocaciones a t121,95 en otra pasada, el sustituto recupera las
  seis solicitudes pendientes y los dos corredores aún vigentes. Dos fences
  certifican su primer cuadro y el ticket 112. Los cuadros 6 y 9 readmiten
  las solicitudes 112 y 111 sobre los cuerpos originales a edad cero.
  [Recibos y contraste](performance/native-mixed-crop-wave-terrain-20261130.json).

  Si un Idle20 o Idle21 vigente ocupa el destino exacto de la entrega, WASM
  conserva la espera antes de planificar el corredor. Al adquirir el paseo
  del bloqueador, Carry16 vuelve a comprobar la ruta completa. En el contraste
  con los dos dueños activos, 136 intentos se resolvieron con la prueba de
  ocupación y la entrega conservó el mismo instante, los mismos eventos y
  el cobro único. Un Idle situado fuera del destino sigue admitiendo el
  Carry de inmediato. Los controles standalone y pthread comprueban cero
  barridos del corredor y ambos cuerpos inmóviles durante la espera. [Control de destino](../../tests/native-task-consequence-game.test.js).
- [ ] **A6-04 — Mutaciones restantes del mundo.** Parcial:
  - [x] **A6-04.a — Overlays nativos.** Muros/polígonos, máscaras y lotes con
    preflight, revocación dirigida y cierre de paradas. Commit `4ea5d2334`.
  - [x] **A6-04.b — Residencia nativa y retención.** Altas síncronas/pthread,
    retirada explícita dirigida, pins de cuerpos/halos y leases futuros,
    liberación gráfica no forzosa e inventario coherente. Implementado y validado
    en el dominio nativo actual; no activación general del ejecutor de producto.
    Evidencia: 17 pruebas WASM nuevas (dos con pthread real), batería dirigida
    de 311 y batería heredada de streaming/geometría de 39, sin skips.
  - [x] **A6-04.c — Props nativos.** Supresión monótona y restauración transaccional
    desde la receta C++ actual; cuerpos, sufijos futuros, leases preparados,
    decoración, halos y ausencia de witnesses cubiertos. Implementado/validado
    en el dominio nativo actual, sin activar el ejecutor general de producto.
    Evidencia: 19 pruebas WASM nuevas (dos pthread), batería dirigida de 330 y
    baterías heredadas de 39 y 74, sin skips.
  - [x] **A6-04.d — Terreno nativo.** Altas/reemplazos de asentamientos y lotes
    propuestos sin publicación; comparación de vértices y sólidos canónicos,
    preflight de apoyo actual y revocación de futuros dependientes. Implementado
    y validado en Desierto. Cambiar el apoyo de un cuerpo vivo se rechaza, no se
    transporta verticalmente de forma implícita; la política exterior sigue
    pendiente. Evidencia: 14 pruebas WASM nuevas (dos pthread), batería dirigida
    de 344 y baterías heredadas de 39 y 74, sin skips.
  - [ ] **A6-04.e — Puertas móviles.** Hojas, barrido, apertura/cierre y esperas
    autoritativos; la máscara estática no es suficiente.
    **Parcial:** geometría autorada, reloj de 0,6 s, sensores/espera y política
    nativos implementados como servicio opt-in. Política incompleta congela el
    motor; una propuesta transaccional rechazada conserva el anterior. Barrido
    continuo hoja/cuerpos y candidatos temporales validado mediante
    cotas de distancia/velocidad; preparación atómica y altas/mutaciones de cuerpos
    protegidas hasta la pose final. Barrido adicional opt-in contra muros,
    polígonos, props canónicos y otras hojas; protege el giro restante/pose final
    ante nuevas geometrías y conserva datos residentes. No equivale a clearance
    del mundo completo. El mecanismo marco/hoja y apoyo nativo de la clase
    validada ya está cerrado como e-R1; no certifica apoyos arbitrarios.
    e-R2 cerrado: admisión atómica nativa de la ruta completa, aperturas futuras
    y reservas ligadas al mismo slot/cuerpo, con cierre previo conservado hasta
    la inversión. Suspensión/reanudación del sufijo por eventos, sin planner,
    manteniendo fases/carrera. Los candidatos previos siguen sin admitir; la
    nueva API nativa puede reservar y ejecutar solo tras sus pruebas completas.
    Pendientes conexión con entidades, recuperación/guardado, consecuencias y
    frontera física/gráfica de producto (e-R3/e-R4/f). `authorizedPassage:false`
    sigue indicando que no se activa producto/GPU, no ausencia de admisión nativa.
    Evidencia:
    11 pruebas de política + 12 de barrido + 8 de espera iniciales; 20 nuevas de
    objetos y 2 de coordinación; 13 nuevas de esperas múltiples. Batería actual:
    536 dirigidas + 39 y 74 heredadas
    sin skips. Tres auditorías WASM/WebGPU reproducen espera/reanudación y fases/
    presupuesto desde un único paquete durante dos bloqueos de 500 ms cada una,
    sin nuevas posiciones JS ni trabajo geométrico nativo. Esas tres auditorías
    usan triángulos de diagnóstico.

    Los controles posteriores ya presentan personajes. En NVIDIA, Farm23 y
    Home18 recuperan el rig y la hoja mientras se abre un portón. La calificación
    mixta de Desierto recupera juntos Home18, AttackCenter y la hoja, confirma el
    cruce del civil y completa el retorno al trabajo. El ensayo de colisión WASM
    comprueba que el mismo vano abierto da paso al cuerpo del trabajador y
    bloquea al animal. [Farm23 y Home18](native-terminal-resource-recovery-20261120.md#reemplazo-de-farm23-mientras-abre-un-portón).
    [Cohorte de Desierto](native-desert-mixed-flight-center-20261125.md#pérdida-de-draw-durante-la-apertura-del-portón-en-la-incursión-mixta).
    [Control de colisión](../../tests/spatial-native-gate-mechanism.test.js).

    El reemplazo de Draw durante Farm23 y Home18 también acredita las dos hojas
    del mismo corredor en ambos fences y en sentidos inversos. NVIDIA verifica
    el picking, la continuación hasta Idle o Home19 y el drenaje. Los controles
    deterministas conservan el veto si falta un motor en el último dibujo.
    [Recorrido y alcance](native-terminal-resource-recovery-20261120.md#reemplazo-con-dos-portones-en-el-mismo-corredor).

    En la partida mixta Carry de Desierto, «Continuar» ya abre el guardado con
    dos portones en el perfil Worker con HUD compacto y reloj normal de
    Hosted. NVIDIA verifica ambas aperturas en Stop25, Home19 y la recuperación
    del animal en el cultivo durante la preparación de Strike27. [Recibo](performance/native-desert-carry-flight-cut-20261201.json).

    Desde el bootstrap que usa el selector, dos autoridades repitieron en
    Desierto 712 la compra del centro, dos cultivos y el recinto automático.
    Con WASM y cola Draw
    determinista, coincidieron los comandos, los eventos y el estado completo
    en las cinco salidas de incursión. Los cinco envíos de ausencia conservaron
    el reloj y el portón cerrado. Hubo 14 golpes únicos y una derrota al
    derrumbarse el centro. El control de un segundo cierre también pasó en el
    mismo Draw después de retirar el binding del animal de la primera noche.
    [Repetición determinista y contraste del arnés](performance/native-desert-enclosure-determinism-20261201.json).

    Dos arranques desde el selector de Gran Cañón 712, con centro,
    plátano y contratación pagados, reproducen el cambio ×1 → ×5 antes
    de una incursión natural. Al nacer la incursión, el reloj vuelve a ×1.
    Home18 y la aproximación comparten el envío 28 y ambos cuerpos quedan
    quietos durante la pausa de menú. Tras los dos golpes al centro y
    `RaidEnded`, vuelve ×5, Draw presenta la ausencia del animal y drena.
    Los comandos y el estado final coinciden. El camino cruza un vado y el
    juego rechaza construir un portón allí. [Gran Cañón desde el selector](performance/native-canyon-first-night-flight-20261128.json).

    e-R3 y e-R4 siguen pendientes para el conjunto de intenciones pertinentes.
    El contraste físico desde el selector ya reúne la huida, los cambios de
    velocidad y los portones comprados en Desierto 709, como se detalla abajo.

    Desierto 709 reproduce un fallo en ese mismo recorrido. El trabajador
    adquiere Home18 y el portón comprado queda abierto al nacer la incursión
    a 324,78238 s. Game selecciona el propio portón como blanco del facóquero.
    La admisión mixta rechaza ese blanco antes de pedir el nuevo Home18 y
    el siguiente subpaso detecta la pareja sin programa nativo. Dos cambios
    de cámara conservan la selección de la hoja. Queda por admitir ese
    blanco manteniendo las reglas de impacto y la reserva del cruce.
    [Reproducción desde el selector](performance/native-desert-gate-target-at-birth-20261205.json).

    La variante de Desierto 709 sin portón ya completa la incursión en
    el Host determinista. Conserva el cuerpo al cambiar de Home,
    presenta la aproximación en el mismo envío y llega a Home19. Game
    confirma dos golpes al centro y Draw confirma la retirada y el drenaje.
    Con el WASM anterior, incluso con el selector JS corregido, el corte
    seguía rechazado. El nuevo corte reutiliza la entrega de solicitud sobre
    el mismo agente que usa DetourCrowd y conserva las pruebas propias del
    motor cuando existe. Quedan la GPU física y la admisión cuando Game
    elige la hoja. [Recibo](performance/native-desert-gate-target-at-birth-20261205.json) ·
    [DetourCrowd 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourCrowd/Source/DetourCrowd.cpp#L580-L626).

    El guardado del cruce civil sin portón también pasa tras añadir la
    región (5,1). El ticket 11 del terreno cubre los programas vivos de
    los tickets 6 y 8. El guardado captura sus trayectos restantes y el
    arranque exige volver a presentar las dos poses a edad cero en una
    época nueva. La recarga llega al refugio, aplica los dos golpes al
    centro, conserva el saldo y presenta la ausencia del animal antes de
    drenar. El fin de incursión queda 0,15 s después del recorrido
    continuo. La sustitución de Draw sigue usando su comprobación de
    frontera propia. [Recibo de guardado y recarga](performance/native-desert-gate-target-at-birth-20261205.json) ·
    [Comprobaciones de identidad y posición en Redis](https://github.com/redis/redis/blob/cd0b12938b6c99978440c6f7e44e34d7ff0aa537/src/replication.c#L823-L877).

    NVIDIA confirmó ese guardado por «Continuar». El envío 77 presentó
    juntas las poses guardadas de Home18 y Route26, ambas a edad cero.
    Draw presentó los dos golpes y Retreat, y el envío 386 confirmó la
    ausencia con la misma sesión de control. El trabajador quedó en
    refugio y el saldo coincidió. Volver al menú produjo acuses de
    drenaje. Quedan por atribuir 14 mensajes de consola de Three TSL y
    los 9,75 s de diferencia lógica en `RaidEnded` frente a la recarga
    determinista. Este caso conserva el blanco de centro. [Validación
    física](performance/native-desert-gate-target-at-birth-20261205.json).

    Tres repeticiones en NVIDIA conservan las poses iniciales y los dos
    golpes, presentan la ausencia y drenan. Los avisos TSL no se repiten ni
    con la sonda de pila ni con el arnés original. En el último control
    Edge y Vite sitúan los dos 404 en el favicon. `RaidEnded` sigue entre
    5,40 y 7,00 s lógicos por detrás de la recarga determinista. En el
    nacimiento con portón, una sonda privada deja llegar la hoja elegida
    por Game a la admisión WASM de centro. Devuelve −2 y no crea una ruta.
    La entrada exige un centro de tipo 4 y liga su identidad al blanco.
    El caso de la hoja de tipo 3 necesita una admisión propia que conserve
    por separado el blanco, el centro y el Home civil. [Controles de
    recarga y admisión](performance/native-desert-gate-target-at-birth-20261205.json).

    El prototipo WASM declara el Route26 de la hoja con el mismo cuerpo,
    centro de referencia y mecanismo. En los 61 tramos, los últimos tres
    entran en la envolvente genérica del portón. La comprobación acotada a
    su mecanismo valida los 61 durante todo el giro, conserva el punto de
    ataque y rechaza el cruce al refugio. El borrador pasa al confirmar el
    reloj nativo dentro de la sonda. También pasa la cancelación, y el
    intento de adquisición sin la prueba de Home se rechaza. Siguen
    pendientes el traspaso de reloj ordinario, la admisión gráfica de la
    pareja, Strike27 y la consecuencia sobre la hoja. [Corte nativo y
    controles negativos](performance/native-desert-gate-target-at-birth-20261205.json).

    El corredor civil termina en (72, 0), también en el recorrido del
    animal. El control de ambos cuerpos separados devuelve 0. En la copia
    WASM, Home18 conserva al animal inmóvil y Home19 abre Route26 solo
    después de retirar el cuerpo civil. Llegar al refugio o cancelar su
    retirada deja al animal pendiente. El mismo cuerpo 2 recorre los 61
    tramos y adquiere Strike27 a edad cero contra la hoja. El control
    llama directamente a las entradas nativas y se detiene antes del
    golpe. Falta conectar la secuencia a Game y a los acuses gráficos.
    [Prueba de Home19 y Strike27](performance/native-desert-gate-target-at-birth-20261205.json).

    El ensayo con Game y el Host determinista confirma el primer golpe
    durante el avance ordinario. Los primeros envíos de Route26 y
    Strike27 contienen el cuerpo 2 a edad cero, después de Home19. Game
    publica `attack-14`, reduce la hoja de 60 a 40 y conserva al
    trabajador en el refugio. El control retiene el recibo del golpe y
    cierra la sesión antes del segundo ataque. Sigue pendiente adquirir
    su sucesor tras el daño y pasar Surface, recuperación y NVIDIA.
    [Primer impacto publicado](performance/native-desert-gate-target-at-birth-20261205.json).

    El ensayo continuo de Desierto 709 ya confirma ambos golpes a la
    misma hoja (60→40→20). Los cinco programas del animal conservan el
    cuerpo 2 y comienzan a edad cero en el Host determinista, con Home
    ya retirado. Game termina la incursión, Draw confirma la ausencia
    y el ensayo drena. Falta acreditar la partida en NVIDIA y los
    guardados y relevos durante la incursión. [Recorrido
    completo determinista](performance/native-desert-gate-target-at-birth-20261205.json).

    El guardado previo a la incursión, a t319,80, ya entra por
    Continuar en Edge con NVIDIA. Surface tenía la vuelta civil a
    refugio pendiente y esperaba su publicación de adquisición durante
    la revelación. El arranque publica el estado al reloj guardado y
    espera el origen de esa ruta en Draw antes de revelar la partida.
    Draw presentó la pose y la fase guardadas y drenó al volver al menú.
    La calificación de la incursión completa sigue abierta.
    [Carga de la vuelta civil](performance/native-desert-civil-home-startup-20261205.json).

    El guardado del portón restaura los dos golpes
    a edad 0,45 s con Game, WASM y Host determinista. Conserva el ataque
    en curso y su cuota hasta el impacto, y aplica cada daño una vez.
    En NVIDIA el segundo guardado abrió por Continuar, completó su golpe
    y mostró retirada, ausencia y drenaje. El recorrido continuo en
    NVIDIA desde t319,80 también completó los cinco programas con el
    mismo cuerpo y dos golpes al portón (60→40→20). La rama integra este
    recorrido y el render conserva el motor al aplicar las dos etapas de
    daño. Los guardados con la aproximación ya adquirida pasan también
    por Continuar en NVIDIA, en carrera y a paso. Draw recupera el
    origen y la fase guardados; el WASM comprueba el corredor restante
    con el mecanismo de la sesión nueva. También pasa el corte con el
    primer READY retenido, antes de adquirir o dibujar la aproximación.
    Al continuar ese guardado en NVIDIA se presenta una ruta nueva al
    reloj guardado y se completa la incursión. La retirada pasa desde
    sus dos guardados, con READY retenido y en marcha. El último golpe
    confirmado identifica la hoja para la comprobación del corredor.
    NVIDIA conserva los 20 puntos de vida, presenta la ausencia del
    animal y drena al volver al menú. El reemplazo de Draw conserva
    la ruta o el golpe ya adquiridos con la hoja estable. En el replay
    determinista, la aproximación, el golpe y la retirada mantienen el
    cuerpo y la edad de picking. Desde Continuar, NVIDIA acredita
    la aproximación, el golpe y la retirada. El primer cuadro nuevo
    conserva el ticket adquirido y la edad del corte retenido. El golpe
    conserva su consecuencia única y la retirada desde 20 puntos de
    vida completa la incursión sin añadir impactos. Los consumidores
    drenan al cerrar. Game rechaza la baja manual durante la noche
    en las tres fases. Cuando el último golpe derrumba Zarzas, WASM
    retira el mecanismo y sus tres proxies en el subpaso de StructureRuined.
    Si Retreat todavía prepara recursos, se publica su adquisición en la
    frontera anterior y se reintenta el mismo subpaso. El flujo ordinario
    desde Continuar en NVIDIA dibuja la ruina con el cuerpo y el reloj de
    Retreat conservados. Tras RaidEnded se dibuja la ausencia y Draw drena.
    El Host rechaza la preparación que omite el reloj de Retreat.
    La prueba ajustó a 20 puntos la hoja de un guardado de golpe ya
    existente. El replay de pérdida durante la caída, con el mecanismo
    todavía presente, recupera el cuerpo y la edad ya adquiridos.
    Reanuda Retreat sin un impacto adicional y sigue rechazando el
    guardado en esa fase. Tras confirmar la retirada del mecanismo,
    NVIDIA acredita el primer cuadro del Draw nuevo con el mundo de
    ruina, la ruta anterior y su edad de picking. El portón carece
    de motor, la incursión termina tras un único impacto y el Draw
    nuevo drena. NVIDIA también acredita la pérdida con READY
    retenido y durante la espera de la GPU antes del GO. En ambos
    casos el primer cuadro recupera la retirada a edad cero, con la
    frontera anterior a la retirada del mecanismo. Se descarta el
    ticket preparado y se repite solo el subpaso de ruina al mismo
    tiempo, con el mismo cuerpo. Antes de iniciar la preparación,
    NVIDIA también recupera la retirada a los 0,15 s con la frontera
    anterior y completa la incursión. El arnés espació los avances
    para alcanzar ese corte con Draw en frío. Si aún queda un golpe,
    Game reserva el centro mientras el portón sigue cayendo y gasta
    allí el golpe restante. En el control nativo privado, el
    mismo cuerpo adquiere y dibuja la ruta al centro. La envolvente
    conservadora rechaza seis de sus 38 tramos, aunque los 38 pasan
    el barrido del mecanismo registrado. Con esa dependencia en
    la ruta, WASM reserva la retirada en el subpaso de ruina,
    rechaza un mecanismo o una generación ajenos y permite cancelar
    conservando el mundo. El control determinista posterior adquiere
    la retirada, dibuja el mismo cuerpo en marcha hacia el centro,
    confirma una sola vez cada golpe y somete un cuadro sin el animal
    después de `RaidEnded`. El fallo físico se reprodujo al añadir una
    región con kind6. El candidato conserva la prueba original del
    cuerpo y la asignación al pasar del ticket 4 al 5. En NVIDIA, desde
    Continuar, el primer cuadro de ruina somete el ticket 6 a la hora
    exacta, con el mismo cuerpo en marcha. El centro queda a 580/600
    tras el segundo golpe. El animal desaparece y Draw drena al volver
    al menú. La ruta ya está integrada. La recuperación determinista
    cubre READY, la espera del recibo GPU y el estado después del
    derrumbe. Las capturas NVIDIA verifican READY y la ruina
    comprometida desde Continuar. En ambos casos el primer cuadro de
    reemplazo conserva el cuerpo y su fase, el centro recibe un solo
    golpe y Draw drena. Tras el derrumbe, el guardado conserva el
    corredor restante hacia el centro. Continuar espera el primer
    cuadro del actor en la pose guardada antes de activar el reloj.
    Durante el derrumbe, el checkpoint nativo conserva la cuenta
    regresiva, la hoja inmóvil y los tres proxies. Al recargar se
    vuelve a acreditar el corredor antes del primer dibujo. El
    recorrido de Desierto completa una única retirada y un único
    golpe al centro. Para el golpe que agota la cuota, la caída ya
    conserva un segundo portón inmóvil y sus tres proxies. El control
    determinista cubre la segunda hoja abierta y cerrada. En NVIDIA,
    tras perder Draw, la segunda hoja cerrada conserva su malla y
    transformación, y la retirada conserva el cuerpo y su reloj.
    Con un golpe restante, Game y el WASM eligen el centro en el
    control de semilla 709. El primer golpe destruye el portón a
    352,06 s, la ruta al centro empieza a 352,09 s y la hoja cae a
    353,46 s. El segundo golpe deja el centro a 580 HP y el otro
    portón conserva sus 60 HP. Cuando el otro portón arranca abierto,
    se cierra a 349,89 s, antes del primer golpe. Se reproduce con
    `node tools/guardian/verify_desert_two_gate_successor.mjs`.
    El control usa el selector ordinario de Game y la malla de
    navegación, con el primer portón ajustado a 20 HP y el segundo
    insertado antes de cargar. Quedan la admisión nativa de Strike27
    y la retención del corredor de Approach26 en esta combinación,
    los motores aún en marcha y las cohortes con más trabajadores.
    [Guardado en Strike27 y recorrido continuo](performance/native-desert-civil-home-startup-20261205.json).
    En el prototipo del sucesor, la malla ordinaria propone 50 tramos.
    El barrido de movimiento rechaza 13 junto al segundo portón. El
    buscador WASM encuentra un rodeo para el mismo punto de ataque con
    ese barrido aplicado solo a la consulta. La revisión del grafo
    permanece en 584. El Host determinista mantiene cuerpo 1 durante la
    retirada a 353,46 s, también al reemplazar Draw antes de READY,
    durante el fence y después del commit. Los cuatro recorridos acaban
    con los dos golpes esperados y la ausencia del animal en Draw.
    En NVIDIA Turing, el cuadro 86 de Continuar presenta la caída a
    353,46 s. Tras perder el dispositivo, el cuadro 1 del sustituto
    conserva ese ticket y el cuerpo 1. La malla y la transformación
    del segundo portón cerrado son iguales antes y después de ambos
    envíos. El centro recibe un golpe, el animal desaparece y Draw
    drena. Un control que retiene el sucesor conserva el recibo del
    golpe, cuerpo 1 inmóvil y cuota 1 en la frontera anterior a la
    caída. Un segundo control consume la retirada en ese subpaso
    con los proxies 1–3 y conserva 4–6. El reloj confirmado sigue
    en 353,4359 s dentro del callback y avanza una sola vez a
    353,4559 s al final del tick. Con la huella ya retirada, el
    filtro WASM encuentra un corredor y prepara Approach26 desde
    la misma pose, fase y cuota. Se rechazaron cinco cambios al
    recibo nativo y cinco alteraciones de su formato de transporte.
    El control determinista de la variante estacionaria pasó por READY,
    GO y Draw. Alterar la hora del golpe durante el fence o en GO
    mantiene como último ticket dibujado el 2. En la partida NVIDIA,
    el recibo del golpe (ticket 2) atraviesa las publicaciones de
    terreno hasta el 14. El cuadro 118 dibuja el derrumbe a 353,4559 s
    con el ticket 15 y sin el reloj del golpe. El segundo portón
    conserva su malla y transformación. Approach26 se prepara desde
    la misma pose a 353,4859 s; su primer dibujo, a 360,6359 s del
    reloj de presentación, empieza a edad cero. Hay un golpe al
    centro, un dibujo sin el animal y drenaje. El arnés fuerza la
    espera inicial para entrar en esta rama.

    La ruta ordinaria integra el segundo portón cerrado, con un civil
    en refugio. En NVIDIA el facóquero siguió por el corredor filtrado
    y el sustituto retomó el mismo cuerpo tras perder Draw después
    del derrumbe. Terminó el golpe al centro y Draw drenó.

    En la rama estacionaria, el Host determinista recupera antes de
    READY, durante el fence y después del derrumbe confirmado. El
    primer cuadro del sustituto conserva la pose y el recibo del
    golpe 14 sin relojes de movimiento. En NVIDIA, forzando la espera
    inicial del corredor en el arnés, se descarta el ticket 15.
    El cuadro 1 recupera el mundo 14 a 353,4359 s. El ticket 16
    derriba el portón a 353,4559 s, se confirma un solo golpe al
    centro y se dibuja la ausencia antes del drenaje. NVIDIA también
    cubre la pérdida con la confirmación del fence retenida. Tras
    perder Draw después del primer dibujo de ruina, el sustituto
    presentó a 353,7359 s la misma pose y el ticket 15, adquirido
    a 353,4559 s. Hosted retiene ese mundo mientras el recibo del
    golpe y el cuerpo quieto siguen vigentes. No vuelve a retirar
    la hoja. Los dos recorridos completaron el golpe al centro,
    presentaron la ausencia final y drenaron.

    Continuar recarga el corredor con el segundo portón intacto y
    cerrado. En dos recorridos NVIDIA, el primer envío conservó
    pose, fase y cuerpo, con Approach26 a edad cero. Desde 352,4609 s
    se retiró la primera hoja en un solo subpaso a 353,4609 s.
    Desde 353,8609 s permaneció retirada y se conservó el evento
    guardado. Ambos recorridos causaron un solo daño al centro,
    presentaron la ausencia final y drenaron. El control de disco
    rechaza la falta del hecho que acredita el estado de la hoja.

    La misma ruta admite un segundo portón abierto del todo. WASM
    exige un motor asentado sin cruces y comprueba el corredor contra
    su envolvente. En NVIDIA, Continuar presentó la misma malla y
    transformación del segundo portón antes y después de la ruina
    de la primera hoja. El segundo motor empezó a cerrar tras
    RaidEnded. El control de disco sigue rechazando una apertura
    intermedia. Las seis variantes deterministas se pueden repetir
    con `--two-gates --open-peer` en el mismo arnés.

    El golpe y la caída del portón admiten varios trabajadores
    inactivos en el mismo refugio. WASM comprueba todo el registro
    de civiles y exige un solo cuerpo móvil. El control de Desierto
    combina el guardado del facóquero y los dos portones con un
    trabajador procedente de otro guardado tras Home19. Con
    `--two-gates --two-workers` pasan los seis modos deterministas
    con ambos contratos y saldo intactos. El control que marca al
    segundo trabajador como todavía en regreso rechaza la admisión
    del golpe. NVIDIA completó el derrumbe y la sustitución del
    dispositivo tras perder Draw después del primer dibujo. En
    otra apertura, Continuar retomó Approach26 a edad cero mientras
    la primera hoja caía. Ambas partidas completaron un solo golpe
    al centro, presentaron la ausencia del facóquero y drenaron.
    El motor independiente
    durante una huida con un civil aún en tránsito queda fuera de
    este control.

    El selector de Desierto 709 ejercita dos portones comprados
    con `node tools/guardian/replay_canyon_selector_flight.mjs --desert-two-gates`.
    El cuadro 5 presenta Home18 sobre el cuerpo 1 y los motores 5
    y 6. El facóquero espera a que se retire el civil. Approach26 se
    presenta con el cuerpo 2 y los dos golpes bajan la primera hoja
    de 60 a 20 HP. La segunda conserva 60 HP. En NVIDIA, Continuar
    desde 310,95 s presenta Home18 a edad cero con ambos motores y
    completa los cinco programas del facóquero, su ausencia y el
    drenaje. Desde 319,80 s el corredor restante solo vincula el
    motor 5. Las dos ejecuciones coinciden en los daños y el saldo,
    con posiciones de acercamiento e instantes de impacto distintos.
    El caso de derrumbe con un civil aún en tránsito queda abierto.
    [Recibo y guardado](performance/native-desert-gate-target-at-birth-20261205.json).
    [Recibos](performance/native-desert-two-gate-successor-filter-20261206.json).

    Desde el selector en NVIDIA, Desierto 709 confirmó los ritmos
    ×1 → ×5 → ×1 → ×5 en Draw. Tras el nacimiento natural a 324,78238 s,
    el cuadro 2289 presentó el Home18 de huida a edad cero sobre el
    cuerpo civil 1. Conservó el motor previo 6 y presentó el motor 5 con
    el ticket del corredor. El cuadro 2316 presentó la retirada de Home18
    y el 2318 la primera aproximación del facóquero. Los dos golpes
    dejaron la hoja 5 a 20 HP y la 6 a 60 HP. Draw presentó la ausencia
    del animal en el cuadro 2449 a ×5 y confirmó dos drenajes al volver
    al menú. Esta pasada acredita la combinación desde el selector.
    La pausa y el subpaso de ruina están cubiertos desde «Continuar».
    [Recibo del selector](performance/native-desert-gate-target-at-birth-20261205.json).

    Con hojas compradas en (75,11) y (87,0), una duna dejaba la
    incursión pendiente: ninguna proyección perpendicular certificaba
    conexión exterior. Tras agotar la selección previa, se comprueban
    muestras intermedias del borde residente mediante rutas completas
    en WASM para el nacimiento y la retirada. Game y el Host de prueba
    presentaron Home18 y Approach26 juntos a 324,79 s, dos golpes a la
    casa de trabajo y la retirada. Ambas hojas conservaron 60 HP. Este
    control usa Draw determinista. Queda por calificar en NVIDIA y no
    cubre un derrumbe de portón.
    [Recibo](performance/native-desert-dune-exterior-20261206.json).

    Al recargar ese trazado a 319,80 s, el tramo restaurado de Home18 ya
    no reserva el portón cruzado. La admisión conserva el mismo cuerpo y
    comprueba en WASM la pose frente a todos los motores residentes antes
    de ceder Home a la incursión. Los puertos de producción con Draw
    determinista confirmaron ambos cuerpos, dos golpes y la salida.
    En NVIDIA Continuar presenta Home18 a edad cero y publica el nacimiento.
    La calificación se detiene antes del primer Approach26 por un fallo al
    preparar la incorporación de terreno a 324,79 s.
    [Recibo de recarga](performance/native-desert-dune-exterior-20261206.json).

    La región (5,−1) la solicitaba una búsqueda de cultivo abandonada.
    La autoridad descarta esa demanda nueva cuando WASM acepta el corredor
    alternativo del facóquero. Conserva solicitudes anteriores y las de una
    selección sin corredor certificado. En CPU, el mismo guardado completa
    los dos golpes y la salida sin cargar esa región. En NVIDIA desapareció
    el error de incorporación de terreno. En ese primer control, el
    rechazo de Home todavía precedía a Approach26.

    En la cámara de Continuar, la primera entrada del facóquero se solapaba
    con el corredor de regreso. La selección ya comprueba en WASM el
    corredor de Home desde la pose ejecutada y conserva la primera entrada
    exterior que lo despeja. El trazado animal usa el barrido nativo y
    conserva el punto de ataque elegido cuando la ruta inicial pasa por la
    envolvente de una hoja. El control determinista con la cámara capturada
    presenta los dos cuerpos y termina la incursión. En NVIDIA, Continuar
    dibuja Home18 a edad cero, presenta a los dos cuerpos en el cuadro 59
    y completa dos golpes, retirada, ausencia en el cuadro 223 y drenaje.
    Pasan 68 pruebas. Los dos portones conservan 60 HP. Sigue abierto el
    derrumbe con un civil en tránsito.
    [Recibo](performance/native-desert-dune-exterior-20261206.json).

    Con el mismo guardado y la cámara orientada al portón oeste, WASM
    también admite Approach26 hacia la hoja cuando Home18 sigue en
    ejecución. Draw ya verifica el recibo vigente de ese civil y exige
    la secuencia exacta de origen, los cuerpos y la misma incursión.
    Antes, ese caso se rechazaba por falta de un origen nativo vigente.
    En NVIDIA el cuadro 52 dibuja ambos cuerpos con Home18 a 3,70 s de
    ejecución y Approach26 a edad cero. Tras Home19, dos golpes dejan
    la hoja oeste a 20 HP y la otra a 60. La retirada confirma ausencia
    en el cuadro 244 y drena. Pasan 54 pruebas. Queda por acreditar el
    golpe y derrumbe mientras el civil sigue en tránsito.
    [Recibo](performance/native-desert-dune-exterior-20261206.json).

    Con la cámara más cerca de la hoja oeste, WASM admite el primer
    Strike27 junto a Home18. En el control determinista el golpe reduce
    la hoja de 60 a 40 HP a 328,17 s, antes de Home19 a 330,30 s. La
    publicación conserva al civil y el golpe acreditado. Rechaza un
    recibo ajeno y el guardado persistente conserva su validación.
    Draw puede retirar el reloj del golpe terminado en el relevo de
    Home19 por la prueba exacta de ambos dueños. El segundo golpe y la
    retirada completan la incursión. Desde Continuar en NVIDIA, el
    cuadro 52 presentó el primer Strike27 a edad cero junto a Home18.
    El impacto físico llegó después del extremo de Home. La incursión
    terminó, el cuadro 142 confirmó ausencia y Draw drenó.
    [Recibo](performance/native-desert-dune-exterior-20261206.json).

    Con el mismo guardado y reloj continuo de Hosted a 0,19× en el
    arnés, NVIDIA presentó Strike27 a edad cero en el cuadro 105.
    El impacto ocurrió a 329,21 s, antes del extremo de Home18 a
    330,75 s y de Home19 confirmado a 330,84 s. La repetición, la
    retirada, el cuadro 531 sin el animal y el drenaje completaron el
    recorrido. Sigue pendiente acreditar ese orden con la cadencia
    ordinaria. Un control distinto, con daño letal inyectado en el
    primer golpe, registró la hoja a 0 HP y el civil en Home18. El
    siguiente subpaso rechazó el cohort antes de preparar la caída.
    La calificación de la ruina con el civil y el otro motor activos
    sigue abierta. [Recibo](performance/native-desert-dune-exterior-20261206.json).

    El mismo estímulo letal permitió comprobar el subpaso en una copia
    privada. Con ambos cuerpos presentes, el WASM publicado devuelve
    −2 al reservar la ruina. El prototipo consume el ticket 9 a 329,57 s
    con el reloj confirmado todavía a 329,55 s y conserva Home18
    (cuerpo 1, asignación 6) y la otra hoja abierta. El Host determinista
    somete el paquete con el reloj exacto de Home18 y acepta después
    Home19. Omitir el reloj o su prueba rechaza el paquete antes de
    consumir el ticket. Quedan la calificación con daño de partida,
    el motor en movimiento, recuperación y NVIDIA. El prototipo queda
    fuera de los binarios y del arranque de producto.
    [Recibo](performance/native-desert-dune-exterior-20261206.json).

    La referencia de juego ya reproduce daño ordinario y apertura de
    la otra hoja en el mismo cuadro de simulación. En Desierto 259,
    el facóquero deja el portón 5 a 20 HP la primera noche. La hiena
    lo derriba la segunda, a 929,35 s. El civil sigue huyendo y la
    apertura de la hoja 6 avanza de 2/3 a 3/4, con 60 HP. El civil
    llega a 929,50 s y la incursión termina. Este control usa Game y
    terreno WASM con el adaptador de movimiento legado. En la prueba
    nativa desde el amanecer de ese recorrido, la hiena nace a
    926,29 s mientras Home18 sigue ejecutándose. La autoridad
    rechaza el cohort antes de emitir Approach26. La sonda que adapta
    la especie, el radio y la hoja dañada llega a la guarda del motor.
    A esa hora la hoja 6 está abierta y el segmento de la pose es
    transitable, pero la reserva de cruce de Home18 comienza a
    927,45 s. Un control de producto con Game, WASM y Host determinista
    adelanta el relevo del portón 7 a 251,85 s, antes de su reserva
    de 251,91684 s. La preimagen retrasa la solicitud a 251,95 s.
    El relevo conserva el cuerpo y adquiere un programa nuevo con
    su propia reserva. Pasa también la recarga de la incursión.
    Con la adaptación privada para la hiena y la hoja dañada del
    seed 259, el relevo ya presenta Home18, Approach26 y Strike27.
    El impacto letal a 928,05 s deja al civil aún en Home18 y a la
    otra hoja abierta. Una comprobación privada del recibo de daño
    permite publicar ese estado vivo. El siguiente subpaso se detiene
    porque el cohort nativo todavía rechaza al sucesor estacionario
    de Strike27 con dos golpes restantes. El recibo WASM contiene el
    ataque 32, el cuerpo 2 y el Home18 exacto (asignación 8, ticket 6,
    cuerpo 1). Al admitir en privado ese recibo, Game selecciona el
    centro a 928,07 s y el plan nativo devuelve −2 mientras Home18
    sigue activo. El trazado inicial mantiene 11,19 m de separación
    del civil y tres de sus segmentos fallan el barrido del portón
    atacado. El buscador nativo de sucesores conserva el destino a
    precisión Float32, valida los 35 segmentos de un desvío y eleva
    esa separación a 11,40 m con ambos radios sumando 1,18 m. El
    siguiente ensayo privado adquiere ese Approach26 a 928,10 s y
    conserva posición, orientación, fase y cuerpo 2 de Strike27.
    El Host determinista presenta también el civil y el reloj de la
    hoja 6. Home19 retira el cuerpo civil a 928,50 s. El derrumbe
    consume el ticket 15 a 929,45 s y el primer envío conserva el
    Approach26 adquirido. La hoja 6 ya está abierta y en reposo a
    esa hora. El ensayo conserva ambos golpes posteriores al centro
    (600→575→550), adquiere Retreat26 con el mismo cuerpo 2 y
    publica RaidEnded a 961,84 s. El contrato de producto conserva
    ahora el Approach26 ligado al Home19 exacto, con comprobación
    independiente en Draw. WASM puede preparar el sucesor desde el
    Home18 adquirido por el golpe y conserva las validaciones de
    trayectoria y reserva. Game admite ahora ese recorrido desde el
    amanecer de la segunda noche con los binarios canónicos. El
    control exige el daño registrado de la primera noche, rechaza
    un recibo alterado y presenta el derrumbe y ambos golpes al
    centro antes de RaidEnded. Tras Home19, los guardados antes y
    después del derrumbe reconstruyen Approach26 desde su pose,
    orientación y fase. Ambos repiten los hechos aún pendientes
    hasta RaidEnded y el arranque de Continuar rechaza un recibo de
    daño alterado. Tras presentar el derrumbe, el control pierde
    Draw. El Host de reemplazo conserva el cuerpo y el Approach26,
    reconstruye el rig original a la edad retenida y acredita que
    falta la hoja 5. La autoridad exige ese primer envío para
    reanudar. Los dos golpes al centro y RaidEnded mantienen su
    orden y hora. También se pierde Draw con el paquete del derrumbe
    preparado antes del commit. La hoja sigue en pie durante el
    relevo. El nuevo Draw acredita el corte con el mismo Approach26
    y acepta repetir el subpaso solo con un ticket nuevo y el mismo
    recibo Home19. Se confirma un solo derrumbe y se completa la
    incursión. El relevo a 928,20 s, con Home18 todavía activo,
    conserva las dos asignaciones, sus poses y el reloj de la hoja
    6. El Draw nuevo recupera el vínculo del civil con la hiena y
    valida el Home19 que habilita el derrumbe a 929,45 s.
    El guardado del mismo instante identifica el golpe letal y
    conserva los tramos restantes de Home18 y Approach26. Continuar
    reconstruye las dos rutas desde las poses guardadas y confirma
    una sola retirada del portón a la hora original. El control CPU
    rechaza un identificador de impacto ajeno y reproduce los hechos
    pendientes hasta RaidEnded. En NVIDIA, Surface necesitó recibir
    la publicación de Home19 antes de preparar el derrumbe. El avance
    publica ese estado con el subpaso todavía pendiente y conserva la
    hora del derrumbe. El recorrido físico llegó a los dos golpes al
    centro y a la retirada. Queda calificar el derrumbe con la otra
    hoja en movimiento. Un control de CPU desplazó el origen de Home18
    al otro lado de la hoja sana y partió con esa hoja cerrada. La
    reserva del derrumbe se rechazó con el WASM publicado. El
    candidato privado consumió un solo subpaso a 929,45 s con los dos
    cuerpos activos. La hoja sana avanzó de 70,70 % a 72,37 %. Sus
    datos de pose y los de ambas rutas se conservaron al retirar las
    tres barreras de la hoja derruida. En el candidato privado,
    Draw rechazó el paquete sin el motor de la hoja sana. Con los
    tres recursos, NVIDIA sometió el cuadro 89 a 929,45 s con ambos
    actores y solo el motor de la hoja 6. La partida completó
    los dos golpes al centro y Draw drenó al volver al menú.
    El guardado ordinario conserva el motor y su plazo de apertura
    antes y después del derrumbe. Las dos ranuras pasan por Continuar
    en NVIDIA. Al perder Draw con READY retenido, el cuadro 1
    sustituto presenta ambos cuerpos y el motor de la hoja 6 a
    929,44 s. La retirada vuelve a entrar con el ticket 6. Al perder
    Draw tras el primer envío de la retirada, el cuadro 1 sustituto
    acredita la ausencia de la hoja 5 a 929,45 s con el ticket 5
    original. Ambos recorridos completan la incursión y drenan.
    El control determinista de la pausa de menú congela ambos cuerpos
    y el motor de la hoja 6 al 64,03 % en el guardado de 929,40 s.
    Dos solicitudes de avance en pausa mantienen el reloj, las poses
    y el derrumbe pendiente, con y sin avance nocturno rápido.
    Al reanudar, el derrumbe se confirma a 929,45 s. En el control
    separado con pérdida antes del commit, el arnés conserva los
    10 ms pendientes después de publicar Approach26, como hace el
    Worker de producto. Repetir los 50 ms originales causaba un
    subpaso de 20 ms y registraba el derrumbe a 929,46 s. Pasan los
    cuatro controles dirigidos.
    Desde Continuar en NVIDIA, la pausa de menú se aplicó antes de
    retirar la pausa de carga. Durante 650 ms y diez repeticiones de
    dibujo, los cuadros 80 y 83 conservaron los dos cuerpos y la
    apertura de la hoja a 929,40 s. El botón «Volver a la finca»
    reanudó el reloj. El cuadro 87 presentó la ruina a ×1 en el
    subpaso previsto. La hiena dio dos golpes al centro y Draw
    confirmó su ausencia en el cuadro 347, ya a ×5, antes de drenar.
    La primera apertura agotó el plazo de recursos antes del cuadro
    conjunto. [Recibo](performance/native-desert-dune-exterior-20261206.json).
    Pasan 191 controles y la compilación WebGPU para el escenario de posición
    preparada. Desde un guardado nativo del segundo amanecer, la compra ordinaria
    de la hoja sana deja ambas puertas cerradas al nacer la hiena. La versión
    anterior falla al enlazar la incursión. La autoridad ahora comprueba el cruce
    reservado por el Home vigente y su programa de apertura antes de revocar la
    ruta. Con WASM y los puertos de producción, Draw determinista presenta el
    derrumbe a 929,40 s con ambos cuerpos y la hoja sana al 15,85 %. La hiena
    asesta dos golpes al centro y la incursión termina. Pasan 63 pruebas y la
    compilación WebGPU empaquetada. En NVIDIA, desde la misma ranura por Continuar,
    pasan la compra y el primer Home18. La marcha animal fallaba al tratarse como
    una acción contra cultivos. La sonda confirmó el rechazo de Approach26 con
    terreno válido y el actor, el portón y la reserva presentes. Surface verifica
    ahora el mismo portón al preparar y al adoptar la acción. El control con el
    rig original confirma Approach26 y Strike27. Rechaza cambiar las coordenadas
    del blanco o quitar la reserva. Pasan 78 pruebas y la compilación empaquetada.
    En NVIDIA el cuadro 2163 presenta Home18 y Approach26 juntos a 937,93 s.
    El cliente recibe aparte un rechazo por un Home obsoleto y entra en recuperación
    antes de Strike27. Queda por acreditar el derrumbe en ese recorrido físico.
    Otra traza precisó que el Home sustituto ya había llegado a Draw cuando
    venció el temporizador del cuadro revocado. Draw identifica la referencia
    rechazada y Surface retira ese temporizador tras presentar su sustituto
    acreditado. Desde un guardado con Home activo a 915,05 s, NVIDIA ya muestra
    la marcha y el golpe de la hiena. Con el civil refugiado, el avance falla
    tras registrar el golpe letal. Este es un corte distinto del rechazo gráfico.
    Desde el amanecer, NVIDIA dibuja también el golpe y la marcha hacia el
    centro. Al preparar el derrumbe, Surface espera incorporar la publicación
    7055 de esa marcha, mientras autoridad espera el paquete de derrumbe.
    Pasan 219 controles y el build empaquetado en ese incremento.
    El golpe terminado ahora conserva la pose nativa mientras la hoja cae
    con el civil refugiado. Si la marcha al centro termina de adquirirse al
    preparar el derrumbe con el civil refugiado, se publica antes de consumir
    el mismo subpaso. Pasan los dos controles de este orden y los dos de
    recuperación con un motor que sigue en movimiento.
    Desde el guardado con Home activo a 915,05 s, NVIDIA presentó el derrumbe
    en el cuadro 94 a 942,79 s, con el cuerpo 2 y la hoja 14, tras Home19.
    El centro bajó de 600 a 575 y luego a 550. La incursión terminó, el cuadro
    192 mostró la ausencia de la hiena y Draw drenó al volver al menú.
    Una repetición desde el amanecer agotó el plazo tras descartar el cuadro
    Home 2037. En una segunda repetición con trazas por etapa, seis propuestas
    de Home alcanzaron READY y el turno de Draw, pero no conservaron la curva
    de la hoja al revalidarse. La séptima se adquirió y el recorrido completo
    presentó el derrumbe a 944,18 s, los dos golpes y la ausencia a 987,03 s,
    con drenaje. La hoja sana ya estaba abierta del todo al derrumbarse la
    dañada.
    Draw acredita ahora el envío retenido con el cuerpo detenido en el corte
    y el motor de la misma hoja adelantado. Ese aviso resuelve únicamente
    el plazo del paquete descartado. La nueva ruta sigue requiriendo su
    propio READY y el recibo de adquisición. Desde el guardado con Home
    activo, NVIDIA confirmó el aviso 22 ms después del rechazo. Desde el
    amanecer lo confirmó en 51 ms y presentó el derrumbe, los dos golpes al
    centro y la retirada. La adquisición de Home todavía tomó 8,73 s en esa
    pasada tras cinco revalidaciones rechazadas por la hoja.
    Home puede conservar el origen del reloj de la hoja del paquete
    preparado cuando WASM demuestra la misma curva absoluta y las muestras
    Float32 del cuerpo siguen siendo compatibles. En el replay con los
    mismos plazos de READY, se adquiere la tercera propuesta a 933,95 s,
    antes de que abra la hoja. Las dos primeras siguen caducando por el
    cambio de marcha. Draw acredita por separado el reloj absoluto de la
    hoja y la edad cero de Home, incluido picking. Desde el amanecer en
    NVIDIA, el tercer intento también adquiere y presenta Home con edad
    cero. Continuar desde 935,80 s, con la hoja 14 a media apertura,
    reconstruye el tramo restante del motor en el borrador nativo. La
    regresión conserva el final a 936,10 s y rechaza desplazar el motor
    guardado. En NVIDIA el primer envío conserva el instante del
    guardado y la incursión termina tras un derrumbe y dos golpes al
    centro. El control determinista también sustituye Draw en vuelo,
    con la adquisición por reloj absoluto y la hoja todavía en curso.
    El sustituto acredita ambos cuerpos y el motor antes de levantar la
    suspensión y termina la incursión. También se forzó la pérdida en
    NVIDIA tras Continuar desde el guardado. A 935,85 s la primera imagen
    del sustituto presentó ambos cuerpos y el portón, todavía en
    apertura. Pasó el derrumbe, los dos golpes y la salida con drenaje.
    Quedan las otras configuraciones.
    La pérdida durante la aproximación de la hiena al portón dañado
    descubrió un corte distinto. Home seguía en marcha y Hosted quedó
    esperando `markVisualLost`. La autoridad ya puede conservar el
    mismo par de asignaciones durante esa aproximación o al llegar,
    con Strike27 todavía pendiente. Draw conserva el vínculo del
    animal con Home tras el relevo. Los dos cortes deterministas
    completan el golpe al portón, el derrumbe y los dos golpes al
    centro. Desde el amanecer en NVIDIA, el cuadro 1 del sustituto
    presentó a 938,03 s el Home readquirido, el portón 14 y la hiena
    detenida al final de la aproximación. El cuadro 2 presentó su
    golpe, aplicado una vez. A continuación se reprodujo el fallo
    del derrumbe con Home todavía en marcha y la ruta sucesora
    pendiente. La regresión reproduce ese rechazo del espejo de
    muros. Con la corrección, el subpaso espera la preparación,
    publica la nueva marcha y vuelve al mismo instante de derrumbe
    con el par ya acreditado. El control completa el derrumbe y los
    dos golpes al centro. La repetición completa en NVIDIA repuso
    Draw a 939,93 s, presentó la marcha sucesora en el cuadro 28 y
    el derrumbe en el 30, a 944,68 s. En esa repetición Home19 ya
    había confirmado el refugio al llegar al derrumbe. La incursión
    terminó a 986,28 s y ambos consumidores drenaron. Una segunda
    pasada NVIDIA desde el mismo amanecer comprobó el solape exacto.
    El arnés redujo el ritmo de pared hasta la admisión del primer
    golpe y retuvo el READY de la aproximación al centro hasta la
    espera del derrumbe. El primer dibujo del sustituto conservó
    los cuerpos 1 y 2 y el portón 14. A 939,222 s, la aproximación
    pasó de pendiente a adquirida dentro del mismo subpaso. El
    cuadro 23 presentó la nueva marcha y el 26 presentó una única
    ruina a 939,232 s, con Home18 todavía en ejecución hasta
    941,252 s y el portón 14 aún dibujado. Se confirmaron los dos
    golpes al centro, la ausencia del animal y ambos drenajes.
    El control acredita el orden y la continuidad de los cuerpos
    con el solape forzado por el arnés.
    Una pérdida posterior, inyectada mientras la ruina espera el
    READY de Approach26 hacia el centro, reproduce un límite distinto.
    La autoridad ya publicó t937,00 con Home18 en marcha, la hoja 14
    abierta y la hoja 5 a 0 HP a 0,05 s de caer. El último cuadro
    muestreado conserva el Strike27 de la hoja. Draw se retira antes de
    adquirir la marcha al centro y la autoridad rechaza el relevo con
    `Native production is held by a world mutation`. Aún no se ha
    reservado la retirada del portón. Queda acreditar el golpe
    terminado, la petición pendiente y el subpaso que conserva Hosted.
    Este corte se reprodujo en Draw determinista.
    La preparación de la marcha ya acredita el ataque letal y el
    ticket previo que conserva WASM, el cuerpo de la hiena y el Home18
    de la misma incursión. Si se retira el canal de recursos antes de
    iniciar el subpaso de ruina, la preparación se cancela. La autoridad
    conserva el reloj, ambos actores, la cuota y los portones.
    Con el avance ya esperando esa marcha, la retirada del canal
    cierra la preparación pendiente y entrega el recibo de interrupción
    de la ruina con los 10 ms que aún faltan. La autoridad permanece
    suspendida, con el golpe confirmado una sola vez y sin consumir
    la ruina. El control determinista rechaza reanudar sin la prueba
    del sustituto. La prueba compartida de recuperación exige un único
    Home18, el golpe terminado y la petición pendiente sobre el mismo
    cuerpo animal. El control rechaza cambiar cuerpo, destino, coordenadas,
    ataque, ticket u hora, y mezclar este corte con una ruina ya preparada.
    Con esa base de control entregada por el arnés, el Host determinista
    rechaza el primer cuadro si omite la prueba de la hiena detenida.
    El cuadro con Home18, el motor del portón y la pose del golpe
    terminado obtiene el recibo del fence a la hora retenida. Tras
    instalar Home18, el control admite preparar la marcha pendiente
    y sigue rechazando el Strike27 anterior. La autoridad entrega ya
    esa declaración por el puerto ordinario. El cliente coteja el tiempo
    y Surface prepara el Home18, el motor y el rig estacionario. Con el
    Host determinista, la recuperación por ese puerto readmite la marcha,
    consume los 10 ms pendientes una sola vez, registra la ruina y los dos
    golpes al centro y termina la incursión. El control de rig usa el
    modelo original de la hiena. Desde «Continuar» en NVIDIA, el segundo
    relevo dibujó al civil en Home18, el motor del portón 14 y a la hiena
    detenida en su pose de impacto, a t938,9216155955444. La marcha al
    centro readquirió el mismo cuerpo en el cuadro 2. En el cuadro 4 se
    dibujó la ruina del portón 5 exactamente 10 ms después del corte,
    con el civil aún en marcha. Hubo un golpe letal al portón, dos al
    centro (600 → 575 → 550 HP), una salida de incursión y dos recibos
    de drenaje al volver al menú. El arnés ralentizó un tramo previo
    al golpe a ×0,30 para fijar el corte y provocó dos pérdidas de
    dispositivo. Queda la aceptación del conjunto de e-R3, e-R4 y f-R4.
    [Reproducción](../../tools/guardian/replay_desert_gate_ruin_flight.mjs).
    [Recibo](performance/native-desert-dune-exterior-20261206.json).
    Con el portón 6 en movimiento, el control determinista de la misma
    segunda noche abre los guardados inmediatamente anterior y posterior
    a la ruina del portón 5. Los hechos posteriores a cada guardado
    coinciden con la partida continua, incluidos los identificadores,
    tiempos y datos de ruina, golpes al centro y fin de incursión. Desde
    el guardado posterior no se vuelve a emitir la ruina. El par usa
    Game, WASM y Draw determinista.
    [Regresión](../../tests/native-desert-second-night-gate-ruin.test.js).
    Con reloj ordinario en NVIDIA, continuar desde la pausa o guardar y
    volver a entrar por «Continuar» conserva la pose, la apertura del
    portón 6 y la ruina del portón 5 a t929,45. Coinciden los hechos y
    sus identificadores, los 550 HP del centro, la hoja cerrada y el
    trabajador refugiado. La igualdad temporal falla después de la ruina.
    La primera solicitud de Strike27 parte a t951,10 en ambos recorridos;
    el reloj de ejecución del golpe arranca a t953,90 en continuo y
    t952,95 tras recargar. Los dos golpes se adelantan 0,95 y 1,70 s
    tras recargar, y la incursión termina 1,60 s antes.
    [Par continuo/recarga](performance/native-desert-moving-ruin-live-reload-20261206.json).
    El par instrumentado confirma que la hora lógica de READY ya es la
    hora del commit en los cuatro golpes. Esta vez la primera ejecución
    tras recargar se retrasa 250 ms. La preparación del centro dura
    731/843 ms de pared, la admisión del material del golpe 817/841 ms
    y del paquete listo a READY en autoridad pasan 22/209 ms. Los fences
    duran 9–13 ms de pared. Coinciden la ruina, los identificadores y el
    estado final. La diferencia de calendario depende de cuánto reloj
    consume la preparación; queda resolver su dependencia de READY.
    [Desglose en NVIDIA](performance/native-desert-moving-ruin-strike-stages-20261206.json).
    Un candidato ensayó la publicación del extremo nativo de la marcha
    con el civil ya refugiado y conservó el resto del avance. Con READY
    retenido doce turnos, Game y WASM mantuvieron t951,0122749225582 y
    produjeron los mismos hechos que sin retención. Una partida continua
    en NVIDIA adquirió el primer golpe a ese mismo tiempo y drenó tras la
    incursión. El primer ensayo falló al cerrar el preparador con READY
    pendiente. La ruta integrada conserva el extremo y devuelve a Hosted
    el avance pendiente para ejecutarlo después del relevo. En NVIDIA el
    sustituto presentó Approach26 en el cuadro 1, con cuerpo 2 y mundo 7.
    Descartó el READY 8 y adquirió Strike27 con ticket 9 en el cuadro 15,
    a t951,0122749225582 y edad cero. Terminaron ambos golpes al centro y
    el drenaje. Queda la equivalencia física de partida continua y recarga
    para toda la incursión, incluidas las admisiones siguientes.
    [Ensayo inicial](performance/native-desert-moving-ruin-strike-endpoint-20261206.json) ·
    [Relevo en NVIDIA](performance/native-desert-strike-endpoint-recovery-20261206.json).

    El control de la segunda marcha al centro por Game, WASM y Host fija
    el primer golpe. Retener doce turnos su READY desplaza 0,55 s la
    adquisición, el siguiente golpe y el fin de incursión. Otra partida
    continua en NVIDIA conserva el extremo del primer golpe, pero la segunda
    marcha y Retreat consumen reloj mientras esperan. El segundo Continuar
    del par agotó el plazo antes del primer envío conjunto. Una apertura
    inicial instrumentada también agotó el plazo en Home18, con la
    publicación 1 aplicada a los 8,59 ms y el rig listo a los 7.771,37 ms,
    antes de completar la admisión gráfica.
    [Control y tiempos de ambas fronteras](performance/native-desert-center-successor-ready-20261206.json).

    Tras cada golpe al centro de Desierto 259, Hosted conserva el avance
    pendiente mientras se admite la siguiente Route26. Si pierde Draw antes
    de READY, el sustituto acredita el cuerpo inmóvil, la solicitud y el
    golpe anterior antes de readmitirla. En NVIDIA desde el mismo guardado
    posterior a Home19 y la ruina, la segunda aproximación y Retreat
    presentaron el cuerpo 1 en el cuadro 1. Readquirieron a edad cero en
    los cuadros 2 y 3, respectivamente. Las dos partidas conservaron
    los cinco programas y terminaron a t961,72 con 550 HP en el centro y
    dos drenajes. El primer intento de Retreat se rechazó antes de mostrar
    el reemplazo y quedó registrado. Sigue pendiente el par continuo y
    recargado desde el guardado anterior a la ruina, cuya apertura aún
    puede agotar el plazo de Home18.
    [Recibo de ambos relevos](performance/native-desert-center-successor-recovery-20261206.json).

    El par desde el guardado anterior a la ruina ya pasó en NVIDIA.
    Partida continua y Continuar desde el mismo corte a t929,40
    reprodujeron la ruina a t929,45, los cinco programas sobre el cuerpo 2
    a edad cero, los mismos hechos y la economía final. El centro quedó
    en 550 HP y la incursión terminó a t961,72. La apertura se completó
    en las tres ocasiones del par. En una apertura adicional, Home18
    esperó 5.222,56 ms a la admisión histórica previa. Walking ya estaba
    instalado al salir de esa espera. La admisión nativa de pipelines
    terminó a los 7.863,38 ms desde la solicitud. Sigue abierto el
    timeout intermitente de apertura.
    [Comparación y medidas](performance/native-desert-moving-ruin-exact-reload-20261206.json).
    El trabajador detenido que espera Home18 conserva el rig residente y
    omite la admisión histórica redundante. En dos arranques integrados
    en NVIDIA, Home18 llegó a READY en 5.173,58 y 5.509,31 ms, con sus
    pipelines nativos admitidos. La recarga por menú conservó los cinco
    programas y los hechos de la incursión. Pasaron 192 controles. La
    fiabilidad del arranque en otras cohortes sigue pendiente.
    [Recibo del arranque en frío](performance/native-desert-home-cold-admission-20261206.json).
    La prioridad nativa durante Home18 de huida cubre todos los recursos
    del mismo paquete, incluidos los motores de sus portones. En el arranque
    de Desierto, el tramo desde el rig preparado hasta ambos tickets baja
    de 5,02 a 1,76 s. Desde «Continuar», la recarga conserva los cinco
    programas, los seis hechos de la incursión y ambos cuerpos.
    [Cola y validación física](performance/native-desert-home-gate-queue-20261206.json).
    En Sabana 712, Home18 partió a edad cero tras admitir trabajador,
    Zarzas y Empalizada. Draw conservó el cuerpo de Farm23 y presentó
    seis cruces, dos impactos al cultivo, la retirada y el regreso a
    Idle. El control de cola cubre tres tickets y comprueba el turno del
    terreno antes del último motor. El contraste Game/WASM reproduce
    exactamente la secuencia de la recarga.
    [Recorrido y ámbito](performance/native-savanna-two-mobile-gates-20261203.json).
    Con el portón 6 todavía en movimiento, el control Game/WASM/Host
    retiene el primer envío de la ruina del portón 5 y pierde Draw tras
    adquirirla. El primer cuadro del sustituto presenta el ticket original
    a t929,45 con Home18, el mismo cuerpo de la hiena y la hoja 6. La ruina
    ocurre una sola vez. Los hechos posteriores y el saldo coinciden con la
    partida sin relevo.
    [Regresión](../../tests/native-desert-second-night-gate-ruin.test.js).
    En NVIDIA el Host recibió el mismo GO y perdió el dispositivo antes
    de enviar el cuadro 97. El sustituto presentó la ruina con el ticket 5
    en su cuadro 1, a t929,50, tras confirmar la caída una sola vez a
    t929,45. Conservó ambos cuerpos y el portón 6, dibujó la salida de la
    hiena y drenó. Los cinco hechos de ruina e impacto son idénticos al
    control continuo. `RaidEnded` mantiene t961,72 y cambia de `event-45`
    a `event-46`. Un par instrumentado confirmó que el aviso de defensas
    consumió el número adicional. Conserva los dos ataques, las poses de
    impacto, la retirada y el cierre en los mismos tiempos. El reloj del
    primer cuadro de reemplazo sigue el corte confirmado al detenerse la
    autoridad y puede quedar por delante del instante de la ruina.
    Al retener en ambos recorridos del arnés el avance de lectura y el
    cierre al terminar la narración, coinciden completos los ocho hechos,
    la secuencia, los mensajes y la cola de tareas. El cuadro 1 del
    reemplazo se presentó a t929,55 con el ticket 5 de t929,45. Pasaron
    los 21 controles de la segunda noche y los 41 de tutorial y comparación.
    [Recibo en NVIDIA](performance/native-desert-moving-ruin-first-submit-loss-20261206.json).
    En el corte anterior a GO, Draw termina la espera de la cola GPU y
    pierde el dispositivo antes de confirmar el fence. NVIDIA descarta el
    ticket 5 y presenta ambos cuerpos y el portón 6 en el mundo anterior,
    en el cuadro 1 a t929,44. El cuadro 5 presenta la ruina a t929,45 con
    el nuevo ticket 6. Coinciden los ocho hechos, la secuencia, los mensajes
    y la cola de tareas al igualar las entradas del tutorial. Se verificaron
    la ausencia final de la hiena y dos drenajes. Pasan los cuatro controles
    de la partida con la segunda hoja en movimiento.
    [Recibo del fence](performance/native-desert-moving-ruin-fence-loss-20261206.json).
    Un muro fijo intacto puede acompañar a las dos hojas del checkpoint de
    huida. El guardado del mundo conserva y verifica su geometría de
    colisión. La sección de huida conserva las hojas y sus reservas. Game,
    WASM y Draw determinista guardan y recargan a ambos lados de la ruina con
    el mismo identificador de obstáculo. Se rechazan tanto el muro que
    invade el corredor Home guardado como una huella que difiere del mundo
    guardado. En NVIDIA, un fixture del mismo guardado con un muro de Zarzas
    añadido fuera de ambos corredores pasó la recarga desde el menú y
    conservó el muro a 60 HP. La ruina mantiene t929,45 y la incursión
    termina con el centro a 550 HP y Draw drenado.
    [Recibo del guardado con muro fijo](performance/native-desert-moving-ruin-solid-wall-checkpoint-20261206.json).
    La colocación individual de una Zarza sólida pasa por la misma
    admisión nativa de colisión y Draw que un tramo. Antes de adquirir la
    propuesta, cancelar conserva tanto el terreno como el saldo. En
    NVIDIA se comprobó el primer envío de la compra y el guardado con una
    huella nativa. El recorrido determinista compró el muro y la segunda
    hoja desde el amanecer original de Desierto 259. El checkpoint que
    produjo se recargó por «Continuar» en NVIDIA y conservó el muro a 100
    HP hasta el fin de incursión. Con el muro en (55, 20), Game elige el
    centro al nacer. El control con Game, WASM y Draw determinista
    acredita Home18/19, los tres golpes al centro y Retreat con el mismo
    cuerpo y ambos portones intactos. Desde el segundo Strike27 con los
    portones en reposo, «Continuar» en NVIDIA recupera el golpe a edad
    cero en el primer cuadro, llega a 525 HP y drena tras la retirada.
    «Continuar» también conserva el programa de apertura futura y
    presenta los dos cuerpos y la hoja cerrada a la hora del guardado.
    El control determinista reproduce los tres impactos y el fin exacto
    de la incursión. El motor conserva la malla del daño ya asentado.
    Desde ese guardado, NVIDIA dibuja el portón a 20/60 HP al amanecer
    de t1200 y ambos consumidores drenan al salir. Dos aperturas headless
    independientes llegaron al mismo amanecer. La mediana de envío fue
    33,33 y 33,32 ms. Los máximos de 594,52 y 527,26 ms ocurrieron al
    reanudar, con el siguiente paquete ya admitido durante más de
    480 ms. Dos trazas posteriores reprodujeron el salto al volver a
    dibujar el mismo paquete, junto a un flush de rasterización de Edge
    de 440 y 434 ms. En el control intermedio, con rasterización por CPU
    y WebGPU en la misma NVIDIA, el mayor salto fue de 100 ms. Quedan
    por identificar el motivo de la espera y la presentación a 60 Hz.
    El cruce del ID de rasterización con la capa CDP confirmó un tile
    del HUD. El HUD evita reescribir los contadores sin cambios y
    conserva su idioma. El mayor salto de la nueva traza completa
    fue de 497,75 ms, con otro flush de ese mismo dueño.
    [Cruce, controles y medida del código final](native-desert-hud-paint-20261206.md).
    [Recibo de colocación individual](performance/native-single-solid-wall-placement-20261206.json) ·
    [Control de ataque directo](performance/native-desert-direct-center-20261206.json) ·
    [Cadencia de Draw](performance/native-desert-direct-center-cadence-20261206.json).

    En la recarga de la apertura programada, la pausa del menú se
    confirmó a t929,45 con la hoja entre los extremos de su recorrido.
    NVIDIA repitió seis veces el paquete 79 con Home18, Approach26 y el
    motor en el mismo reloj. Volver a la finca presentó el paquete 81,
    con avance de los tres y los mismos cuerpos y tickets. Hubo tres
    golpes al centro y Draw llegó al amanecer y drenó. El control
    determinista comprobó que la pausa impide avanzar con las dos
    políticas de velocidad nocturna. Tras reanudar, el guardado conserva
    la secuencia completa de hechos y la economía.
    [Pausa del portón 14 desde Continuar](performance/native-desert-scheduled-gate-menu-pause-20261206.json).

    Con pérdida de Draw durante esa pausa, la prueba roja encontró
    los dos cuerpos en el paquete del sustituto, con el portón fuera
    de cámara y sin su reloj. Surface conserva para ese primer
    paquete las hojas requeridas por la recuperación. El mismo
    guardado en NVIDIA presenta el portón 14 y los dos cuerpos en el
    cuadro 1, con el reloj de la pausa y los tickets del relevo.
    «Volver a la finca» reanuda el motor y las dos rutas. El recorrido
    termina con el centro a 525 HP y dos recibos de drenaje al salir
    después del amanecer.
    [Relevo durante la pausa](performance/native-desert-paused-gate-draw-recovery-20261206.json).

    El clic y Escape durante el bloqueo de comandos conservan abierto
    el menú y deshabilitan «Volver a la finca». La espera conserva el
    reloj confirmado. Al terminar el relevo, el mismo botón reanuda la
    partida. Un control de cámara independiente dejó además las tres
    mallas del civil y las cuatro de la hiena fuera del encuadre, con
    los dos relojes presentes en el primer cuadro.
    [Controles de interfaz y cuerpos](performance/native-desert-paused-gate-draw-recovery-20261206.json).
  - [ ] **A6-04.f — Efecto físico/gráfico coordinado.** No hacer efectiva una
    mutación mientras un dibujante pueda cruzar antes de su revocación; depende
    también de A6-06.
    **Parcial:** recibo de retirada del trabajo GPU previo por canal directo,
    separado del ACK de recepción del control. Época/sesión/secuencia/tiempo e ID
    exactos; fallo, timeout o retiro no conceden recibo. Tres auditorías WASM/WebGPU
    reales mantienen 15 dibujos y reciben el fence durante bloqueo de preparación
    de 500 ms. Es diagnóstico con triángulo, no personajes ni permiso de mutación.
    Propuesta de motor nativa pendiente + commit condicionado al recibo ya
    disponibles opt-in, con ticket de un uso y rechazo si cambian cuerpos, hechos,
    reservas, mundo, reloj o conexión. Quince pruebas WASM adicionales y cuatro
    auditorías nuevas WASM/WebGPU: tres commits y un rechazo por cambio de cuerpo
    durante la espera, todas con 15 dibujos durante 500 ms de bloqueo.
    El modo de objetos también participa en staging/commit: otras cuatro
    auditorías reales verifican tres certificados/vetos de geometría posterior y
    un rechazo por obstáculo introducido durante la espera, sin repetir clearance.
    f-R1 cerrado para el cohort nativo: fronteras de tiempo finitas desde ejecución,
    pausa/velocidad/revocación directas y replay GPU que no sobrepasa lo ejecutado
    ni rebobina. Prueba real con un paquete, tres bloqueos de 500 ms, recibo GPU
    durante preparación bloqueada y readback de fases/posición contra WASM.
    f-R2 cerrado en el dominio nativo actual: overlays, residencia (incluido
    pthread), props y terreno con propuestas no efectivas y commit condicionado.
    Invalida paquetes anteriores y conserva congelada la imagen hasta recursos
    nuevos. No instala recursos de puerta ni activa cruces de producto. Faltan
    coordinación completa de
    consumidores/relevo e integración física/gráfica de producto con personajes.
- [ ] **A6-05 — Todas las intenciones, perfiles y biomas.** Completar animales
  (entrada, ataque, objetivo, retirada) y trabajadores (tareas, entrega/carga,
  regreso/huida, recuperación), además de impactos/ragdoll delimitados.

  En la primera incursión de Desierto 712 con los trabajadores refugiados, el
  facóquero conserva su cuerpo y su cuota si el Guardián interrumpe Strike27.
  Rapier conserva sus transformaciones de huesos. El desplazamiento de la raíz
  lógica se limita por el mismo barrido WASM que admite la marcha siguiente.
  En NVIDIA, Draw retiró el binding anterior y presentó el Route26 del mismo
  cuerpo a edad cero. Game confirmó dos golpes y un solo RaidEnded, con el
  portón cerrado e intacto. Continuar desde el guardado en mitad del golpe
  confirmó la misma secuencia al esperar el primer envío con Strike27
  restaurado. La autoridad ahora rechaza el comando anticipado durante esa
  espera y conserva la solicitud de Strike27. Los controles de Sabana y
  Desierto verifican que el mismo ID de comando puede aplicarse después de
  adquirir el golpe. NVIDIA acredita un solo ataque aplicado tras el reintento.
  [Recibo, negativo y alcance](performance/native-desert-guardian-crop-strike-20261207.json).

  En esa misma partida, la pérdida real de Draw en `falling` y en
  `recovery-exit` conservó el cuerpo y la cuota en el primer cuadro del
  sustituto. NVIDIA verificó los cuatro buffers de piel y Route26 a edad cero.
  La salida conservó la solicitud 7. Llegaron los dos golpes restantes,
  RaidEnded, la ausencia y el drenaje de ambos Draw en los dos cortes. CPU
  cubre también la pérdida antes del impacto, en `rolling` y en `recovering`.
  [Recibos y controles](performance/native-desert-guardian-crop-strike-20261207.json).

  En Desierto, el avance ordinario retiene Stop25 exactamente en RaidSpawned. Los casos con el portón en apertura y ya abierto completan los tres pasos originales después de declarar Home, con una sola caída de caja y el saldo intacto. Cancelar READY impide que se publique el estado parcial. Surface prepara en el mismo lote el trabajador sin la caja en las manos y una sola caja en el suelo. Ambas entradas de la cohorte de ataque a centro conservan los cuatro golpes y llegan a RaidEnded tras Retreat26 en CPU. En NVIDIA, la entrada norte usa la aproximación alternativa al mismo centro y confirma Stop25→Home18→Home19, cuatro golpes, Retreat26, RaidEnded a t61,42, primer dibujo sin el animal y drenaje. La entrada sur tiene evidencia física hasta Retreat en marcha.

  La pérdida de Draw con READY de Stop25 aún retenido se recupera justo antes de RaidSpawned. En NVIDIA, el sustituto presentó Carry16 a t15,25 sobre el mismo cuerpo, con la caja y los dos motores, y seleccionó al trabajador por picking. El reintento confirmó una sola caída de caja y el saldo intacto, seguidos de Home19, cuatro golpes, Retreat26, RaidEnded a t61,47 y drenaje. [Cortes de autoridad, Draw y caja](performance/native-desert-carry-flight-cut-20261201.json).

  Si Draw se pierde tras adquirir Stop25, la autoridad retiene el avance hasta que el sustituto presenta el cuerpo detenido, los portones y la caja ya suelta. En NVIDIA, el primer dibujo del sustituto presentó el ticket 4 a t15,25 y el picking devolvió el mismo trabajador. Después se confirmaron Home19, los cuatro golpes, RaidEnded a t61,62, el primer dibujo sin el animal y el drenaje, con una sola caída de caja y el saldo intacto. Los dos órdenes de retirada y el caso de ambos motores detenidos se comprobaron con el dispositivo determinista. Sigue pendiente la cohorte mixta de Desierto con un cultivo como objetivo. [Contraste con Stop25 adquirido](performance/native-desert-carry-flight-cut-20261201.json).

  Al conservar vivo el cultivo de esa partida, el selector ordinario elige plant-900098 por las dos entradas. El control reproduce el rechazo antes de preparar Stop25. La búsqueda de aproximaciones encuentra una alternativa al mismo cultivo en cada entrada y el barrido WASM acepta todos sus segmentos. Al compararlas con los corredores Home de los controles de centro, ambas cruzan el alcance de encuentro del trabajador. En el sur, incluso el extremo de Home queda en el límite del alcance. En el norte hay un tramo final separado antes de llegar al refugio. Estos datos permiten probar en la cohorte real la espera hasta Home19 y la marcha simultánea después de demostrar la separación. [Reproducción y geometría](performance/native-desert-carry-flight-cut-20261201.json).

  El prototipo privado completó ambas incursiones con Game, los puertos de autoridad, WASM y el Host de Draw sobre el dispositivo determinista. En el sur, la marcha del animal se adquiere después de Home19. En el norte, se adquiere mientras Home18 sigue ejecutándose y el tramo restante ya está separado. En ambas entradas el mismo animal golpea una vez el cultivo y tres veces el centro, que queda en 540 HP, y se retira hasta `RaidEnded`. Sin acreditar el par de cuerpos, el primer ticket de Home18 se cancela. [Recibos del prototipo y controles](performance/native-desert-carry-flight-cut-20261201.json).

  La entrada ordinaria de Desierto conserva el cultivo seleccionado antes de Stop25 y exige el barrido nativo de su acercamiento. Los controles del sur y del norte completan la incursión, incluidos los reemplazos de Draw a ambos lados de GO. El guardado del norte recarga los dos corredores activos y conserva la pose del animal hasta readmitirlo. Un cultivo cercano adelanta el primer golpe a la huida del trabajador. Home19 acredita la retirada del trabajador antes de que el animal reanude la marcha hacia el centro, incluso si Draw aún conserva el paquete del golpe. Quedan los encuentros con contacto y el resto de cohortes. [Pruebas y binarios](performance/native-desert-carry-flight-cut-20261201.json).

  En NVIDIA, la entrada norte con cultivo vivo sobrevivió a la pérdida de Draw después de GO de Stop25. El sustituto presentó la caja suelta y los motores en su primer dibujo, y el picking devolvió al mismo trabajador. Después dibujó la marcha del animal desde t16,45, antes de Home19 a t23,15, y el primer golpe al cultivo. El centro quedó en 540 HP tras los otros tres golpes. Se observaron `RaidEnded` a t57,29, un dibujo sin el animal y los dos drenajes. [Recibo físico](performance/native-desert-carry-flight-cut-20261201.json).

  Tras Home19, el guardado público del norte conserva al trabajador refugiado y las aperturas asentadas de ambos portones. El control determinista recarga por separado la marcha al cultivo y Strike27 ya adquirido. Este último conserva el mismo `attackId` y el tiempo restante. Ambas recargas completan los cuatro golpes y `RaidEnded`; la caja conserva su estado guardado. [Recibos de las recargas](performance/native-desert-carry-flight-cut-20261201.json).

  NVIDIA recargó el golpe al cultivo a t25,325. El primer dibujo de Strike27 conservó `attack-29213`, pose, fase y 1,4417 s restantes, con el trabajador ya en casa. El golpe guardado se aplicó una vez y el centro recibió los otros tres. Se confirmaron `RaidEnded` a t56,915, el dibujo 629 sin el animal y el drenaje. [Recibo físico de Strike27 restaurado](performance/native-desert-carry-flight-cut-20261201.json).

  Tras Home19, dos pérdidas de Draw en vivo, una durante Route26 hacia el cultivo y otra durante Strike27, conservaron el recibo del refugio y el cuerpo del animal en el control determinista. El sustituto presentó la edad exacta antes de liberar la autoridad. Ambos recorridos completaron los cuatro golpes y `RaidEnded`, con una sola caída de caja. [Controles de sustitución en vivo](performance/native-desert-carry-flight-cut-20261201.json).

  NVIDIA confirmó los dos cortes en la entrada norte. El primer dibujo del sustituto presentó Route26 a t23,20 con el ticket de Home19 y la edad 6,55 s del corredor original, o Strike27 a t25,75 con 0,20 s del mismo `attackId`. El picking recuperó el mismo facóquero. Ambas pasadas conservaron el saldo, confirmaron los cuatro golpes, la primera ausencia del animal y los dos drenajes. [Recibos de Route26 y Strike27](performance/native-desert-carry-flight-cut-20261201.json).

  Con Route26 ya en el cultivo y el primer READY de Strike27 retenido, NVIDIA canceló el ticket 11 al perder Draw. El sustituto presentó el cuerpo 2 en su primera imagen a t25,60, con la edad terminal de 8,6951 s. El picking devolvió el mismo animal. El golpe se preparó con el ticket 12 y se adquirió con el 13. El cultivo recibió un solo golpe, el centro recibió tres, y ambos consumidores drenaron tras confirmar `RaidEnded` y el cuadro de ausencia. [Recibo del relevo con READY retenido](performance/native-desert-carry-flight-cut-20261201.json).

  El control determinista también guardó y recargó el extremo de Route26 con el trabajador ya refugiado. El archivo conserva la pose y el camino de un solo punto. La recarga completó los cuatro golpes y `RaidEnded` sin repetir la caída de la caja. Pasaron 16 pruebas dirigidas de Carry, huida y recuperación. [Regresión](../../tests/native-terminal-worker-task-recovery.test.js).

  Desde «Continuar» y con el reloj normal de Hosted, NVIDIA presentó a t15,25 los dos motores detenidos de Stop25 con las aperturas acreditadas por WASM. Después de Home19, el sustituto dibujó al facóquero a t34,90 en el extremo de Route26 y el picking devolvió el mismo animal. El primer READY quedó cancelado, el golpe se adquirió con el ticket 13 y el centro terminó con 540 HP. Se verificaron una sola caída de caja, saldo 163, `RaidEnded` a t72,14 y ambos drenajes. El arnés retuvo el primer READY para provocar la pérdida de Draw. [Recibo del reloj Hosted](performance/native-desert-carry-flight-cut-20261201.json).

  El regreso civil después de `RaidEnded` se bloqueaba en el círculo de llegada a la finca. WASM distinguía mal un tramo que termina fuera del círculo cuando su recta es casi tangente. La consulta ahora verifica la distancia al tramo finito y conserva el rechazo de un contacto ambiguo. Si el contrato vence mientras Farm23 sigue pendiente, Home retoma el cuerpo exacto de la solicitud civil emitida después de Home19. Pasaron 79 pruebas dirigidas y ambos WASM conservan sus interfaces. [Reproducciones y corrección](performance/native-desert-carry-flight-cut-20261201.json).

  En NVIDIA, la repetición desde «Continuar» llegó al regreso civil después de sustituir Draw. Farm23 presentó a t80,20 el cuerpo 3 a edad cero, ligado al recibo original de Home19. El mismo trabajador llegó a la finca y seleccionó su siguiente tarea. Se conservaron el saldo 163, una sola caída de caja y ambos drenajes. [Recibo del regreso civil](performance/native-desert-carry-flight-cut-20261201.json).

  La tarea elegida recoge la caja que el trabajador soltó durante la huida. Su corredor entra en la envolvente amplia del segundo portón. WASM comprueba el despeje continuo del marco y de todo el recorrido de la hoja antes de adquirir Task14 sin reserva de motor. Desde «Continuar», NVIDIA presentó Task14 a t80,30 y Action15 a t110,05 con edad cero sobre el cuerpo 3 de Farm23. La caja seguía en el terreno y el saldo era 163. El Draw sustituido acreditó el retiro terminal y el nuevo drenó. El control posterior reprodujo que, en esa revisión, la caja seguía en el suelo al acabar Action15. [Reproducción del rechazo y prueba del regreso al trabajo](performance/native-desert-carry-flight-cut-20261201.json).

  La recogida ya adquiere Carry16 desde el Action15 ejecutado del mismo trabajador y retira la caja del suelo en el paquete preparado. La partida de Desierto desde «Continuar» presentó Carry16 a t112,65 y Settlement17 a t123 sobre el cuerpo 3. Carry16 conservó la misma caja y sus dos motores de portón. Se confirmó un solo `CrateDelivered` y un único abono de 14, con saldo 177 y dos drenajes. [Recibo de recogida y entrega](performance/native-desert-carry-flight-cut-20261201.json).

  La recarga desde un guardado en mitad de ese Carry16 conservó la caja, la pose, la fase y los dos motores en el primer dibujo de NVIDIA. La nueva sesión adquirió la ruta a t86,50. Settlement17 abonó la caja a t95,80 sin repetir la recogida. [Recibo de recarga de la caja recuperada](performance/native-desert-carry-flight-cut-20261201.json).
  El barrido continuo ya admite clases específicas fuera de Desierto. Las
  pruebas de Farm23 en Manglares y Gran Cañón verifican el apoyo y el veto de
  sólidos. Las de Route26 cubren la aproximación al centro en Gran Río,
  Volcanes y Gran Cañón, tanto en standalone como en pthread, y rechazan un
  nuevo sólido interpuesto. Quedan las cohortes fuera de esos dominios,
  incluidos ataques a cultivos con otras especies y olas de varios animales.
  [Controles WASM](../../tests/spatial-execution-clearance.test.js).
  En Gran Cañón 712, una apertura con contratación y dos plátanos pagados
  dejaba al trabajador en el refugio antes de la primera incursión. Game
  elegía el centro y la autoridad rechazaba la cohorte por la mera presencia
  de cultivos elegibles. La autoridad admite ahora la elección concreta del
  centro con los trabajadores refugiados y entrega la petición al mismo
  dueño nativo. El contraste sigue el patrón de separar objetivo y corredor
  de `requestMoveTarget` y `update` en [DetourCrowd 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourCrowd/Source/DetourCrowd.cpp#L566-L591).
  El control desde partida nueva retiene READY, confirma la pose inicial y
  completa los dos golpes y la salida sin perder cultivos ni saldo.
  Desde el guardado anterior a la incursión, NVIDIA presentó cinco
  adquisiciones a edad cero sobre un solo cuerpo. Dos golpes dejaron el
  centro en 560 HP. Draw presentó la ausencia y drenó con ambos cultivos
  vivos. El control de CPU también recargó el corredor ya iniciado a
  371,10 s. La nueva época conservó objetivo, posición y fase.
  [Recibo desde Continuar](performance/native-canyon-first-night-paid-crops-20261201.json).
  En Gran Río y Volcanes 712, la disposición de dos plátanos pagados hizo
  que Game eligiera `plant-3` con el trabajador ya en casa. La admisión
  usa el corredor y el golpe de cultivo existentes. Al agotar la cuota
  de destrucción, el recibo del golpe habilita la nueva ruta al centro
  sobre el mismo cuerpo. Los controles desde partida nueva retienen el
  primer READY y comprueban que se conservan pose, reserva y saldo. Cada
  incursión destruye solo `plant-3`, deja el centro en 580 HP y confirma
  una retirada. Desde Continuar, NVIDIA presentó cinco adquisiciones a
  edad cero en cada bioma, la ausencia del animal y el drenaje de Draw.
  En Gran Río, la recarga en CPU durante Route26 y Strike27 conservó la
  pose del facóquero. El golpe restaurado se aplicó una sola vez. Quedan
  por validar los civiles en movimiento y la cadencia.
  [Recibos de Gran Río y Volcanes](performance/native-inland-first-night-crop-20261201.json).
  Manglares 123 y Gran Cañón 712 también admiten la elección de `plant-3`
  en la primera incursión con el trabajador refugiado. La prueba de
  barrido de cada bioma sigue validando el corredor. Desde partida nueva,
  retener el primer READY conserva la pose y la reserva. Desde Continuar,
  NVIDIA presentó las cinco adquisiciones a edad cero sobre un cuerpo y
  drenó después de la retirada. En ambas partidas sobrevivió `plant-5`, el
  centro quedó en 580 HP y el saldo pagado se conservó. Las recargas en CPU
  durante Route26 y Strike27 conservaron la pose y el golpe restaurado
  produjo exactamente un impacto.
  [Recibos de Manglares y Gran Cañón](performance/native-manglares-canyon-first-night-crop-20261201.json).
  En Gran Cañón 712, la contratación de una mujer mayor hace que la
  incursión empiece mientras vuelve al poblado. El facóquero elige
  `plant-3`. WASM comprueba la separación de ambos corredores, incluso
  con el animal inmóvil antes de GO, y vuelve a comprobarla al adquirir
  su marcha y su golpe. Al recargar justo antes del nacimiento, la
  autoridad publica el Home civil adquirido al tiempo guardado. El
  runtime repone todos los pasos antes de publicar la huida. NVIDIA
  presentó Home18 junto con Route26 y Strike27. Home19 retiró solo el
  cuerpo civil y el golpe siguió activo. Se confirmaron un golpe al
  cultivo, uno al centro y el drenaje. En Gran Cañón, el arranque en
  pausa ya puede readmitir el golpe guardado mientras Home18 conserva
  su cuerpo. El arranque espera las dos referencias en el mismo envío
  antes de activar el reloj. NVIDIA recargó `attack-23`, presentó los
  dos cuerpos a edad cero en el envío 74 y aplicó una vez el golpe al
  cultivo y el golpe siguiente al centro. La retirada confirmó ausencia
  y Draw drenó. Quedan los corredores con encuentros y la cadencia.
  [Recibo de la huida y ataque al cultivo](performance/native-canyon-moving-home-crop-20261201.json).
  Manglares 123 completó cinco incursiones desde el selector en NVIDIA con el
  perfil explícito. Se confirmaron 14 golpes únicos, 33 adquisiciones a edad
  cero, un cuerpo por animal y el derrumbe durante la retirada del rinoceronte.
  La misma sesión presentó la ausencia final y drenó tras la derrota. La
  primera Route26 llegó a READY en 9,333 s y el plazo ya se agotó en pasadas
  previas del mismo caso. [Recibo continuo](performance/native-wading-first-night-20261128.json).
  Dos animales de la sexta noche de Sabana adquirieron sus rutas y golpes en
  la misma sesión. WASM conserva los dos recibos terminales por actor en
  standalone y pthread. Retirar un cuerpo invalida su recibo sin retirar el del
  otro. La recarga de los ocho animales sigue rechazada en la autoridad.
  El control de los ocho cuerpos distingue la colisión real del testigo
  arrastrado por Route26 desde la solicitud anterior. Con el testigo aislado,
  cuatro corredores adquieren reserva de inmediato y otros dos la adquieren
  tras avanzar los cuerpos ya admitidos. Dos siguen bloqueados al cabo de
  18 s de avance de rutas. El puente directo aún exige una sola petición.
  Route26 limpia ahora el testigo antes de evaluar la siguiente solicitud.
  El recorrido inverso admite las cuatro rutas sin intervención externa y
  atribuye cada rechazo a su cuerpo real. La regresión conserva el obstáculo
  del otro corredor y pasa en standalone y pthread. Pasaron 62 pruebas.
  En Game los ocho animales se mueven desde el primer paso. Al cotejar los
  programas nativos por pares, seis se cruzan si parten a la vez y dos
  pares se bloquean en ambos órdenes de paso. Una espera intermedia separa
  uno de esos pares en el análisis aislado. Sigue pendiente resolver y
  verificar el tráfico de la oleada entera con el dueño nativo.
  Una Route26 que ya se ejecuta aporta su trayectoria futura y su destino
  ocupado a la reserva. Su pose inicial deja de bloquear si el barrido de
  ambas rutas ya la ha incluido y la pose física coincide. En los dos WASM,
  cancelar al primer animal revoca la ruta dependiente antes del siguiente
  avance, con ambos cuerpos en sus posiciones. Un cruce simultáneo real
  sigue rechazado. Pasaron 37 pruebas. Dos de los ocho animales siguen
  bloqueados al mantener los objetivos originales durante 18 s.
  El roster conserva ambos permisos gráficos al mantenerlos por actor.
  Un control con los dos modelos originales comprueba que retirar uno deja al
  otro con su geometría, reloj y picking. Pasaron 100 pruebas. La autoridad
  ordinaria aún requiere el relevo completo de la oleada.
  El canal directo de producción anuncia las ocho solicitudes WASM y Draw
  presenta las cuatro que pasan la primera reserva. El recibo de cada golpe
  permanece ligado a su actor. El control presenta dos golpes simultáneos,
  acepta ambas solicitudes de retirada por separado y dibuja la salida de
  5063 junto a las rutas vigentes. Usa cola GPU determinista. La recarga de
  calificación ya conecta Game, WASM y los dos puertos con los ocho cuerpos.
  Mientras READY está retenido se conservan las poses. Tras GO, el siguiente
  avance espera el primer envío del paquete adquirido para que un compañero
  no termine su acción antes de que Draw use ese paquete. Se han comprobado
  cuatro bindings simultáneos, el siguiente cultivo tras un golpe real y los
  rigs originales de hiena y facóquero. Una corrida larga llegó a 22 de los 24
  golpes y dejó tres cuerpos bloqueados. Draw ya puede drenar cuando el último
  paquete contiene a un compañero revocado y el paquete nuevo acredita a otro
  cuerpo de la oleada y omite al retirado. La prueba conserva el rechazo a
  volver a dibujar los golpes terminados. El planificador nativo ya despeja
  el bloqueo mutuo conservando el destino de cada cuerpo y vuelve a los
  tramos de la ruta de sectores si el barrido rechaza su atajo. El control
  completo confirmó 24 golpes, ocho salidas, un fin de incursión y 93 cultivos
  vivos. En Edge con NVIDIA, la preparación del segundo golpe de la hiena
  quedó bloqueada al ordenar globalmente la subida de su textura nueva. El
  banco de ataques ya confirma los píxeles de esa textura por separado y
  conserva las escrituras de la escena hasta el fotograma que las posee.
  Si el golpe final coincide con una propuesta retenida de otro animal,
  el primero conserva el cuerpo y el recibo del golpe hasta poder pedir su
  salida. Draw descarta el paquete preparado que conserva el permiso revocado
  de otro cuerpo de la misma oleada. Surface confirma primero la retirada
  del permiso exacto y captura otro paquete. NVIDIA verificó diez rechazos
  de ese tipo, 56 adquisiciones, 24 golpes, ocho retiradas, el fin de la
  incursión, un dibujo ordinario sin permisos de animales y el drenaje.
  La captura de guardado ya copia los corredores nativos pendientes y
  restantes de la oleada y conserva los golpes en curso. El importador de
  rutas y el registro nativo de la cohorte declaran los ocho cuerpos en
  ambos cortes mixtos en WASM standalone y pthread. El primer reloj queda
  retenido hasta completar las declaraciones del instante guardado. En el
  segundo corte, dos de las cuatro retiradas aún esperan a un cuerpo
  estacionario cuya reserva cruza su corredor. El checkpoint cualificado
  declara su censo a la nueva autoridad y Draw recibe una solicitud por
  cuerpo. Si la primera está bloqueada, el productor prueba las demás
  una vez en esa publicación. Con ambos puertos y GPU determinista, los
  dos cortes completan la incursión, incluido el golpe guardado una sola
  vez y el dibujo final sin permisos. Tras vaciar la cola inicial de
  admisión, NVIDIA recargó el corte con cuatro retiradas y confirmó 25
  primeros envíos a edad cero, nueve golpes, ocho salidas, el final de la
  incursión y el drenaje. Draw recuperó 20 paquetes revocados. En otra
  ejecución falló la recuperación de un paquete revocado y el arranque
  inmediato agotó el plazo de la primera retirada. El rig que pide su
  primera admisión ya recibe prioridad durante su preparación. Surface
  vuelve a capturar cuando se retira su par bajo un ticket posterior de la
  misma oleada. NVIDIA completó el corte sin esperar a vaciar la cola
  inicial, con 28 paquetes revocados recuperados y drenaje. El guardado
  público acepta los cortes con checkpoint nativo y censo completo de la
  oleada. IndexedDB conservó Strike27, cuatro retiradas y tres marchas.
  En una nueva época sin activador de pruebas, NVIDIA presentó 25
  adquisiciones desde sus orígenes, un solo efecto del golpe guardado,
  nueve golpes en total, ocho salidas y el drenaje de ambos consumidores.
  Para el relevo de Draw, la autoridad conserva el recibo de adquisición
  por animal. Con la producción suspendida, un control de la oleada real
  recupera desde WASM los programas, poses y fases de los cuerpos que
  ejecutan marcha, golpe o retirada, junto con las solicitudes pendientes
  del mismo instante. Conserva los tickets originales aunque otro animal
  haya adquirido después. En la recarga cualificada de Sabana 712,
  NVIDIA sustituyó el dispositivo destruido con la autoridad retenida.
  Su primer cuadro en 3452,55 conservó un golpe y tres marchas con las
  edades adquiridas. Tres animales seguían pendientes y el golpe ya
  consumado de la hiena autorizó su solicitud siguiente desde el mismo
  cuerpo. La oleada terminó con 24 golpes únicos, ocho salidas, el
  cuadro de ausencia y el drenaje. Un segundo ensayo mantuvo activo el
  reloj y retuvo un READY sin entregar. La autoridad descartó el ticket
  antiguo y el sustituto volvió a admitir la misma solicitud y cuerpo.
  El selector acertó los tres animales recuperados en el primer cuadro
  y usó sus edades enviadas. Un Strike27 posterior detuvo la primera
  pasada con un rechazo del propietario. La repetición instrumentada
  volvió a perder el dispositivo antes de READY, acertó los tres
  animales y terminó con 24 golpes únicos, ocho salidas y drenaje.
  El rechazo tardío sigue abierto porque no reapareció. Se cubrió además
  la pérdida entre GO y el primer envío. En CPU, la recuperación de
  Route26 conserva su adquisición y el avance pendiente, tanto con dos
  pasos en curso como con la cola vacía. En NVIDIA, el sustituto presenta
  el mismo Strike27 con edad cero a 3451,55, permite seleccionar los
  cuatro cuerpos recuperados y reanuda tras acreditar el envío. El golpe
  recuperado se liquida una vez. La oleada confirma 24 golpes únicos,
  ocho salidas, el cuadro de ausencia y el drenaje. Desde el nacimiento,
  el control conectado de la sexta noche de Sabana declara los ocho cuerpos
  y los mismos cultivos que Game antes de adquirir la primera ruta. Con
  WASM y los puertos de producción, Draw determinista completa 21 golpes
  únicos, ocho retiradas y `RaidEnded`. En NVIDIA se conservan las ocho
  poses hasta READY. La preparación ya supera la primera subida del atlas
  de contactos, con una textura propia por revisión. Tras cancelar la
  primera propuesta, Surface alcanza el reloj confirmado sin presentar el
  cuadro obsoleto. NVIDIA presenta la siguiente adquisición en el cuerpo 5
  con edad cero. Si termina el golpe de un compañero durante la espera de
  una oportunidad de mutación, la autoridad descarta el paquete antes del
  fence y vuelve a preparar la solicitud. Con esa corrección, NVIDIA
  completa la oleada desde el nacimiento con 50 primeros envíos a edad cero,
  21 golpes únicos, ocho salidas, el cuadro sin animales y el drenaje del Draw
  original. Quedan la activación ordinaria, los cortes sin un censo
  recuperable y la cadencia integrada.
  El guardado público admite también la oleada con un solo miembro vivo.
  Al recargar la retirada de `animal-5069`, la declaración inicial de Draw
  conserva el censo de la oleada y el corredor del disco. NVIDIA presenta
  la pose guardada a edad cero, observa una sola salida y drena después
  del cuadro de ausencia. La recarga mantiene el identificador de la
  oleada y excluye del censo activo a los siete animales que ya salieron.
  Con un solo cultivo vivo, el censo nativo conserva los siete cuerpos en
  espera y reserva el corredor que eligió Game para el octavo. En NVIDIA,
  los ocho conservan la pose mientras se retiene READY. El corredor de
  `animal-63` se dibuja a edad cero y avanza en el mismo cuerpo. Al
  drenar, los otros siete conservan su fase y posición sin permiso de
  marcha. WASM y Draw comprueban por separado que una solicitud posterior
  de cultivo coincide con el cuerpo y la pose censados antes de
  publicarla. Cuando vence la espera ordinaria, el mismo cuerpo solicita
  Retreat hacia la salida fijada al nacer y conserva sus golpes. NVIDIA
  presentó las siete retiradas a edad cero, dibujó solo el corredor que
  seguía hacia el cultivo y drenó. El checkpoint durante el primer READY
  recuperó las siete retiradas en Draw determinista sin repetir el evento
  de inicio. Otro guardado en t89,10, con los siete aún estacionarios,
  recuperó el plazo original e inició sus retiradas a t90,09 con la misma
  cuota. Queda la pérdida de Draw antes de que las soliciten.
  El centro que sobrevive a la oleada admite reservas independientes para
  sus puntos de ataque. WASM aplica el barrido continuo y usa el filtro del
  planificador existente para rodear los tramos que requieren otra ruta.
  El suelo elevado permite atravesar la franja nominal del río donde el
  disco completo cumple el umbral seco del bioma. Con Draw determinista, los
  ocho animales completan 21 golpes al centro sin cultivos. El centro
  conserva 159 HP y los ocho cuerpos se retiran. En la primera prueba en
  NVIDIA, Draw se detuvo al preparar otro golpe a t135,55. La repetición
  confirmó 21 golpes, 50 primeros dibujos a edad cero, ocho salidas y el
  drenaje. El control de puertos forzó una revocación anterior a su reloj:
  Draw devuelve la preparación obsoleta para reintento y conserva la
  exigencia del reloj confirmado antes de tomar la barrera. El guardado
  público de t205 conserva el tramo restante al centro, el tiempo de
  `attack-193` y tres salidas. La recarga en NVIDIA presentó los cinco
  cuerpos desde sus poses guardadas a edad cero, aplicó cinco golpes y
  drenó tras las salidas. Al destruir Draw en t214,40, el sustituto
  presentó los cuatro programas que seguían adquiridos en ese instante
  antes de reanudar. La aproximación, el golpe y las dos retiradas
  mantuvieron sus cuerpos y edades. El guardado público de t0,40 recupera
  los tres cuerpos en espera desde la pose guardada y conserva sus plazos.
  Draw determinista confirma 21 golpes y ocho salidas. En la recarga libre
  en NVIDIA, los tres cuerpos en espera recibieron una retirada desde su
  pose a edad cero. Draw presentó la ausencia final tras 13 golpes y ocho
  salidas. Al perder Draw con tres cuerpos aún sin blanco, el sustituto
  conserva su pose, plazo y cuota, y reconstruye por separado los programas
  adquiridos. El control determinista rechaza un cuadro que omite el
  corredor original y completa 21 golpes y ocho retiradas al reanudar.
  En NVIDIA, el primer cuadro del sustituto conservó el corredor y su edad
  en t10,05. Los tres cuerpos en espera se retiraron desde las poses
  originales. La oleada terminó con 13 golpes únicos, ocho salidas y
  drenaje. Antes de que se adquiriera el primer corredor, otro corte en
  NVIDIA destruyó Draw con READY retenido. El envío 1 del sustituto a t6,00
  acreditó cinco solicitudes y tres cuerpos inmóviles sin permisos de
  movimiento. El envío 3 adquirió la solicitud 2 con el mismo cuerpo y
  pose. El sustituto drenó en t7,90. El control determinista completó los
  21 golpes únicos y ocho salidas tras ese relevo. Cuando el último golpe
  inicia el derrumbe, la barrera kind4
  conserva todos los corredores de retirada adquiridos. NVIDIA confirmó
  la ruina del centro de 558 HP en el mismo subpaso que retira su polígono,
  con dos retiradas todavía visibles. El control determinista rechaza el
  paquete si falta un reloj. NVIDIA también recargó el guardado anterior
  al último golpe y dibujó tres retiradas en el mismo cuadro de la ruina.
  Con 537 HP al inicio, el vigésimo golpe inicia el derrumbe y su autor
  conserva un golpe al retirarse. El Host acepta omitir un corredor antiguo
  tras comprobar su revocación y el reloj que confirma la salida. En la
  recarga NVIDIA anterior al golpe, el cuerpo conservó su pose al iniciar
  la retirada a edad cero. El paquete de la ruina retuvo los dos programas
  vigentes y Draw drenó tras las cuatro salidas pendientes. La recarga
  durante el derrumbe publicó en NVIDIA los cuatro cuerpos con edad cero
  en t233,60 antes de avanzar. La ruina conservó las dos retiradas vigentes
  y retiró su único polígono. La recarga desde la ruina presentó las dos
  salidas pendientes con la misma plataforma de terreno y sin polígono.
  Ninguna recarga repitió un golpe. Al perder Draw con el READY retenido,
  NVIDIA recuperó ambas retiradas en el envío 1. El ticket de reemplazo
  aplicó la misma ruina en t235,42 y presentó las dos salidas pendientes
  antes del drenaje. En una recarga controlada de ese mismo guardado, el
  animal 67 llegó al final de su retirada entre t235,40 y t235,42. El
  envío 88 de NVIDIA presentó la ruina y la ausencia del cuerpo 2 a
  t235,42. Conservó los cuerpos 3 y 4 con su edad de 1,82 s. La
  autoridad retiró un solo polígono y confirmó las cuatro salidas
  pendientes sin repetir golpes. En el corte posterior al GO, el arnés
  retuvo el envío 85 antes de destruir Draw. El primer cuadro del sustituto
  presentó el mismo ticket 9 a t235,42 con los cuerpos 3 y 4. El cuerpo 2
  ya se había retirado. La autoridad completó las dos salidas restantes,
  confirmó una sola derrota y el sustituto drenó. En la referencia legada
  con 453 HP, una aproximación se abandona desde la pose del paso anterior
  con la cuota intacta. Otro animal completa su ataque, falla contra el
  centro que ya está cayendo y gasta su último golpe. La sonda que relaja
  la guarda de admisión con 495 HP llega a una aproximación nativa aún
  adquirida. Su pose WASM está un subpaso por delante de la de Game al
  derrumbarse el objetivo. En el prototipo privado, el cuadro de la
  publicación 18 retira ambos programas revocados y el ticket 12 presenta
  la retirada del cuerpo 4 a edad cero desde su pose anterior al impacto.
  Se confirma una ruina y las cuatro salidas pendientes. El relevo desde el
  guardado público conserva la pose que corresponde al orden de Game y
  presenta el mismo cuerpo a edad cero al adquirir la retirada. Surface
  retira el enlace anterior a partir de la publicación confirmada. El control
  de recursos tardíos cruza un límite de residencia en el propio subpaso
  de la ruina y coteja ese cambio con las muestras autorizadas. En NVIDIA,
  la recarga presentó el cuerpo 4 a edad cero en el cuadro 130 y la ruina
  en el 133 con cuatro retiradas activas. Tras las cuatro salidas, el
  cuadro 316 quedó sin enlaces de animal y Draw drenó. Queda el arranque
  desde el nacimiento de la oleada.
  En la recarga de 453 HP, el permiso del animal que espera en su punto de
  nacimiento sigue vigente al caer el centro. WASM conserva también el
  cuerpo de la retirada que predice un cruce con la aproximación detenida.
  Draw veta el relevo si el cuerpo del bloqueador difiere. En CPU, el
  reemplazo empieza a edad cero, la ruina se aplica una vez y se confirman
  las siete salidas que conservaba el guardado.
  Draw ya admite el relevo desde el cuadro que conserva el corredor
  detenido. Verifica la revocación, el cuerpo y la petición siguiente antes
  de cambiar de programa. El contraste de 135 HP desde el nacimiento
  reprodujo que una retirada que termina después de la ruina podía
  invalidar su primer cuadro antes de que Draw lo presentara. La autoridad
  publica ahora la ruina y retiene el subpaso siguiente hasta que Draw
  acredita el envío exacto. En NVIDIA, el Draw vivo acreditó el cuadro 134
  a t215,46 y la autoridad continuó hasta t220,50. Destruir el Draw original tras GO
  conservó el ticket 9 en el primer cuadro del sustituto y la oleada
  completó las cinco salidas pendientes. Con admisión de nacimiento
  habilitada en el arnés y 135 HP, un recorrido determinista presentó la
  ruina en el cuadro 17 a t71,56 y confirmó ocho salidas. Otro orden
  de preparación aún se detuvo antes de READY por el censo de programas.
  El censo reconoce ahora el cuerpo de un golpe que termina un subpaso
  antes de la ruina. Un avance agrupado publica su resolución antes de
  preparar el cuadro de ruina. Con el comienzo acompasado por el arnés,
  NVIDIA dibujó las cuatro mallas del cuerpo inmóvil en el cuadro 151.
  Retreat debutó en el cuadro 193 con el mismo cuerpo, pose y fase de
  origen. Draw drenó sin errores. Cuando todos los cuerpos están quietos
  y el primer Retreat aún espera GO, la autoridad usa el censo de cuerpos
  y solicitudes pendientes. NVIDIA presentó la ruina a t215,46 en el
  cuadro 130, sin enlaces de movimiento. El mismo cuerpo 3 adquirió su
  retirada y la presentó en el cuadro 147. Draw drenó sin errores.
  Al destruir Draw tras GO y antes del primer envío, el sustituto
  presentó la misma ruina en su cuadro 1 a t215,46. Conservó las cuatro
  solicitudes y el cuerpo del golpe terminado. La incursión confirmó
  cinco salidas, una sola ruina y drenaje a t289,22.
  El primer contraste físico de arranque con 453 HP se detuvo antes de la ruina.
  La publicación 9 llega a Surface 2 ms después de la solicitud Route26.
  Surface tarda 5,23 s en poder usarla. Las publicaciones 6–9 esperan
  cuatro revisiones gráficas de terreno ordenadas mientras Draw sigue
  confirmando paquetes. Un control que carga esos cuatro chunks durante
  el arranque reduce la espera de fuente a 460 ms y conserva cuerpo,
  origen, fase y destino. Aun así agota el plazo tras iniciar la captura:
  queda pendiente el coste del rig, los pipelines y el paquete preparado.
  Otra prueba reunió Walking y Running en el primer ticket del actor que
  pidió la ruta. La espera del rig tras recibir su fuente bajó de 3,97 s a
  menos de 1 ms, pero la espera de fuente subió de 5,23 a 8,15 s y Route26
  volvió a expirar. No se integró la variante. Los tickets de terreno y del
  rig compiten por la misma cola de admisión.
  La autoridad confirma ahora los cuatro chunks como una sola publicación
  mientras la oleada aún no tiene una frontera de mundo adquirida. El
  productor espera el manifiesto que incluye todo el lote. En NVIDIA el
  lote llega en la publicación 6, antes en cuatro cortes (6–9), pero las
  admisiones individuales de terreno suman 5,21 s. Una admisión conjunta
  de las mallas nuevas baja ese tramo a 1,03 s en el control aislado.
  Junto a Walking y Running en el primer ticket del actor solicitado,
  READY llega en 8,10 s con las ocho poses de nacimiento intactas.
  El primer GO que llega a NVIDIA es del actor 64, cuerpo 2, a edad cero.
  El arnés con la elegibilidad anticipada confirma ese dibujo y drena.
  La corrida larga con la misma elegibilidad confirmó 28 primeros envíos a
  edad cero, 11 golpes únicos y dos salidas. El arnés agotó su espera a
  t279,20, con 222 HP en el centro y sin un fallo de autoridad registrado.
  La repetición con el agrupamiento de avances del juego completó la oleada
  a t309,65. NVIDIA presentó 43 adquisiciones a edad cero, la ruina con cinco
  rutas activas y una retirada pendiente, y la ausencia tras las ocho salidas.
  Game registró 16 golpes y un fallo. Draw drenó. La elegibilidad todavía
  se adelanta en el arnés de esa pasada.
  Game admite ahora el derrumbe temprano de esta oleada nocturna sin
  cultivos elegibles. La prueba de 200 HP acredita la retirada de un animal
  que ya había golpeado y preparaba otra aproximación. Su cuerpo pasa
  del reposo confirmado a Retreat con la misma pose y fase. La de 453 HP
  obliga a recapturar un cuadro que aún contiene una aproximación revocada.
  Host y cliente acuerdan el retiro del enlace exacto. Ambos recorridos
  deterministas presentan una sola ruina y las ocho salidas.
  En NVIDIA, la repetición de 453 HP usa la regla de Game con el perfil de
  calificación. Presenta 41 primeros dibujos a edad cero, una ruina a
  t183,47, ocho salidas y drenaje. Las dos recapturas observadas llevan el
  reloj de un golpe terminado. La recaptura del reloj de aproximación queda
  acreditada en el control determinista.
  El perfil ordinario de autoridad admite esta oleada refugiada sin
  `qualifyAnimalCrop`. Con Rapier inicializado y sin cuerpos registrados,
  el control conserva las ocho poses hasta READY y completa las variantes
  con centro intacto o derrumbado. En la de centro intacto también valida
  recarga del checkpoint público y reemplazo de Draw.
  La recarga desde «Continuar» con 453 HP completó la oleada en NVIDIA
  con la autoridad ordinaria. El cuadro 351 presentó la ruina a t127,77,
  con el mismo tiempo del evento de Game. Se observaron 43 adquisiciones,
  16 golpes únicos, un fallo y la retirada de los ocho cuerpos.
  Draw confirmó su ausencia en el cuadro 403 y drenó sin errores.
  [Controles del relevo](performance/native-multi-animal-finished-strike-20261129.json).
  La calificación privada de la oleada mixta del día 53 de Sabana712
  aisló un rechazo de terreno en NVIDIA al preparar la ruta del animal 68.
  El corte de celda en z=0 redondeaba al mismo instante que el inicio de
  la ruta. La prueba dirigida conserva la hora y la pose de ambos extremos
  en los dos sentidos, valida los tramos geométricos y empaqueta el corredor
  para Draw. También rechaza tramos con un desplazamiento real sin tiempo
  representable. La selección de soporte, roster, Surface y recuperación
  pasó 43 pruebas. La nueva pasada desde «Continuar», con la habilitación
  privada de búfalo, alcanzó 73 primeros envíos a edad cero, 30 cultivos
  destruidos, 32 golpes únicos y ocho salidas. A t454,30, `animal-70`
  seguía en `walking` después del cuarto golpe, `attack-157`, a t124,30.
  No se confirmó `RaidEnded`. El recorrido con el Host determinista sí
  confirmó nueve salidas y 33 golpes a t339,29. Después del ajuste
  `8cc4c12a1`, otra pasada con la misma partida presentó el nuevo
  destino de `animal-70` sobre el cuerpo 8 en el cuadro 371, su golpe
  al centro en la secuencia de Strike del cuadro 413 y su Retreat en el
  440. Registró 75 adquisiciones a edad cero, 32 golpes, un fallo y las
  nueve retiradas. `RaidEnded` llegó a t218,97 y el cuadro 540 quedó sin
  enlaces de animales antes del drenaje. En un control posterior,
  Game y WASM guardaron la oleada a t0,40 después de forzar la pérdida
  de `plant-5` mientras `animal-64` avanzaba. «Continuar» conservó su
  pose, fase y cuota, y NVIDIA dibujó la ruta a `plant-17` con el mismo
  cuerpo 2 y edad cero en el cuadro 423. La sesión drenó. El Host
  determinista también aceptó la pérdida de un segundo cultivo tras
  recargar. Al perder Draw a t0,40 con otro animal ya en marcha, un
  sustituto determinista presentó ese enlace y permitió avanzar hasta
  t0,50 con el cuerpo 2 aún en la misma pose. Entre la revocación de
  la única ruta y el siguiente GO, el candidato privado conserva
  el ticket mundial y exige la prueba del cultivo perdido antes de
  reanudar. Tras destruir el dispositivo en el control físico a
  t6,35, NVIDIA presentó el primer cuadro del sustituto sin enlaces
  de movimiento. El cuerpo 1 conservó la pose y la cuota. El mismo
  consumidor presentó después el GO5 del cuerpo 3 y drenó.
  Un control posterior reprodujo el rechazo de autoridad al perder
  el cultivo de un animal durante el turno de un compañero en el
  mismo subpaso. Tras reconciliar la pérdida en ese punto, WASM
  revocó el enlace y conservó el cuerpo 5. Game pidió otra ruta
  desde la misma pose y confirmó un único golpe. El primer intento
  en NVIDIA agotó el plazo antes de la primera adquisición. El
  siguiente recorrido instrumentado desde «Continuar» presentó 75
  adquisiciones a edad cero, 33 golpes y las nueve retiradas.
  `RaidEnded` llegó a t215,94 y Draw presentó el cuadro 507 sin
  enlaces antes del drenaje. El orden de ataques difirió del rojo
  anterior. Un control en NVIDIA retuvo el READY de la primera
  marcha hasta agotar el plazo. La autoridad canceló ese paquete
  e hizo un reintento para la misma petición y el mismo cuerpo.
  Draw presentó el cuadro 51 con el GO4 a edad cero y drenó.
  El control de CPU comprueba que un segundo timeout falla
  sin otro intento ni cuerpo en movimiento.
  El perfil ordinario ya incluye al búfalo en esta oleada nocturna de
  Sabana con un solo centro y los civiles refugiados. La partida del
  día 53 se abrió desde «Continuar» en NVIDIA con la selección ordinaria.
  Draw presentó 76 adquisiciones a edad cero. El búfalo conservó el
  cuerpo 8 en sus aproximaciones, golpes y retirada. Game confirmó
  33 golpes únicos, 30 cultivos destruidos y las nueve retiradas.
  `RaidEnded` llegó a t245,00. El cuadro 603 quedó sin enlaces antes
  del drenaje, con cero errores de GPU o del navegador.
  Cuando el barrido continuo rechaza un tramo de aproximación, WASM
  busca otra ruta al mismo destino reservado. El control ordinario del
  día 44 adquiere la petición 1 sobre el cuerpo 1 y `plant-63`.
  La caché conserva la geometría bajo la revisión exacta del mundo y
  vuelve a comprobar la reserva temporal. El candidato con león del
  día 45 confirmó las doce retiradas y drenó en NVIDIA. En la copia
  de las posiciones bloqueadas al este, el desvío local admitió ocho
  de nueve retiradas. Conserva el corredor de salida y vuelve a
  comprobar la geometría y las reservas temporales. Otro recorrido
  completo de entrada por el este, con distinto orden de adquisición,
  logró las doce retiradas a t323,64 en CPU.
  [Recibo acotado](performance/native-mixed-crop-wave-terrain-20261130.json).
  Una actualización de cámara puede llegar después de que GO27 asigne
  el `attackId` y antes del primer dibujo del golpe. En esa ventana,
  el acuse compacto enviaba al HUD una secuencia de Game distinta de
  la publicada. La autoridad envía un estado completo si cambian esa
  secuencia, el tiempo o las pausas. El control con WASM y ambos puertos
  reproduce ese orden y comprueba que llega el ataque adquirido.
  Pasaron las 67 pruebas dirigidas de admisión y publicación.
  El perfil ordinario ya admite al león en la misma clase de oleada.
  En NVIDIA, «Continuar» completó el día 45. Draw presentó 99
  adquisiciones a edad cero. El león conservó el cuerpo 8 en su
  primera marcha, sus golpes y su retirada. Se confirmaron 43 golpes
  únicos, las doce retiradas y `RaidEnded` a t296,04. El cuadro 612
  confirmó la ausencia y Draw drenó. La calificación de cadencia
  sigue pendiente.
  [Recibos del león](performance/native-mixed-crop-wave-terrain-20261130.json).
  El candidato con rinoceronte del día 18 completó las 16 retiradas en
  CPU con Draw determinista. En NVIDIA, tras orientar la cámara hacia
  el centro, la oleada completa nació y confirmó cuatro golpes. Otro
  Strike27 agotó el plazo después de dos recapturas. Un recorrido
  instrumentado se detuvo antes, esperando la publicación de Route26.
  La repetición completa desde «Continuar» en NVIDIA terminó a
  t4128,298 con 60 golpes, un fallo, 16 retiradas y el centro a 600 HP.
  El rinoceronte conservó el cuerpo 14, con cinco marchas, cinco
  ataques y Retreat a edad inicial cero. El cuadro 870 confirmó la
  ausencia y Draw drenó sin errores. El perfil ordinario admite
  un rinoceronte en una única oleada protegida de Sabana de hasta 16
  animales. La prueba de nacimiento en Game, WASM y Draw comprueba
  el radio y los 16 cuerpos distintos, y rechaza un segundo
  rinoceronte u otra oleada. Con el perfil publicado, el dispositivo
  se destruyó durante el primer Strike27 del rinoceronte. El cuadro 1
  del sustituto acreditó el cuerpo 14 a edad 0,45 s en ambos fences.
  Game confirmó `attack-9641` una sola vez y avanzó 52,45 s antes
  de rechazar el empaquetado GPU de otra ruta. Quedaron sin capturar
  los operandos del rechazo. La siguiente repetición recuperó
  diez programas y seis peticiones pendientes. El rinoceronte conservó
  `attack-9607` a edad 0,20 s y acertó una vez. El límite del arnés
  llegó a t4117,86 con once retiradas y cinco animales aún activos.
  El último GO fue a t4016,86. El reloj de Game seguía avanzando y la
  sonda de empaquetado no registró ningún rechazo.
  En la repetición sobre `c72c62e0c`, ambos fences acreditaron dos
  programas en el cuadro 1 del sustituto, incluido el primer Strike27
  del rinoceronte a edad 0,25 s. Game confirmó `attack-9595` una vez,
  las 16 retiradas y `RaidEnded` a t4113,998. El cuadro 748 presentó
  la ausencia y el sustituto drenó. Los otros cortes de recuperación,
  las partidas físicas completas de dos oleadas y la cadencia siguen abiertos.
  Las dos oleadas de Sabana admiten un rinoceronte por grupo con el centro
  operativo. Si el segundo nacimiento pide terreno, se publica el cuerpo
  inmóvil. Al vencer la espera ordinaria adquiere Retreat desde la misma pose
  y conserva la cuota. CPU acreditó las regiones desde el guardado entre
  oleadas, desde el último Retreat en marcha y desde antes del primer
  nacimiento. En la partida continua, Draw presentó la ausencia del primer
  grupo antes de admitir los 16 tickets de terreno. NVIDIA, desde el guardado
  entre oleadas y con entrada transitable, confirmó siete golpes, ausencia y
  drenaje. Desde el guardado público durante la espera, NVIDIA perdió
  Draw y presentó el mismo cuerpo y pose en el cuadro 1 del sustituto.
  Ambos fences acreditaron la escena inmóvil a 3741,07 s con siete golpes
  disponibles y sin programas de movimiento adquiridos. El mismo cuerpo
  adquirió Retreat a edad cero tras la espera. Draw presentó la ausencia
  al terminar la incursión y ambos consumidores drenaron.
  En una pasada continua NVIDIA, una ruta de la primera oleada agotó la
  representación de sus intervalos en la textura. Otra planificación válida
  llegó a `RaidEnded` con 17 salidas y 70 golpes. El arnés se detuvo después
  del último evento, antes de comprobar ausencia y drenaje. El control con
  WASM reproduce el mismo rechazo cuando dos cruces de triángulo distintos
  comparten una edad Float32. La tabla conserva los dos extremos y el veto
  a desplazamientos que excedan la velocidad nativa o la tolerancia de altura.
  En un dibujo aislado en NVIDIA, la preimagen rechazó la ruta exacta. Con el
  cambio, el material nativo leyó las 17 filas y devolvió la pose exacta a la
  edad compartida. Las cinco muestras tuvieron un error de posición inferior a
  una micra y la llegada solo se activó en la última. El arnés fijó las edades
  de ese dibujo de diagnóstico.
  Con ese cambio, NVIDIA terminó ambas oleadas desde el primer nacimiento.
  El diario confirmó la salida del último cuerpo de la primera oleada antes
  del nacimiento del rinoceronte en la misma publicación. Hubo 17 salidas y
  70 golpes únicos. El cuadro 1135 presentó la ausencia y se confirmaron dos
  drenajes. Esa planificación siguió con el mismo Draw y no produjo cortes
  interiores que compartieran una edad Float32.
  NVIDIA completó también el día 36 desde antes del nacimiento, con el
  rinoceronte en la primera oleada. El diario ordenó la salida del último
  cuerpo del primer grupo antes del segundo nacimiento en la misma publicación.
  Hubo 17 retiradas, 71 golpes únicos, 159 adquisiciones a edad cero y dos
  drenajes. El cuadro 1164 presentó la ausencia. La copia de imagen externa
  que bloqueó el fence de retirada en el primer intento quedó reproducida en
  los controles de reemplazo y cierre de la cola. La pasada completa no
  volvió a encontrar ese caso. En el contraste aislado sobre NVIDIA, la
  preimagen rechazó ambos fences de retirada. Con el cambio, el reemplazo
  subió una vez el píxel exacto `[57,105,134,255]` tras esperar su envío. El
  cierre descartó el bitmap sin subirlo. En los cuatro casos se conservó el
  vértice publicado durante la espera, se mantuvieron los rechazos de los
  fences inmediatos y la cola drenó sin errores.
  Desde el guardado público de la última retirada anterior al nacimiento,
  NVIDIA perdió Draw con el primer READY del rinoceronte retenido. El
  sustituto conservó el ticket de mundo 3 y ambos fences acreditaron el
  mismo cuerpo pendiente en el cuadro 1. La autoridad descartó el READY 4.
  El ticket 6 readmitió la misma solicitud a edad cero. Se confirmaron siete
  golpes únicos, Retreat, ausencia en el cuadro 157 y dos drenajes.
  En el control CPU de la salida tras una espera de terreno, el rinoceronte
  conservó el cuerpo 2 y la pose de nacimiento durante 16 altas. Al perder Draw
  con el primer READY de Retreat pendiente, el sustituto presentó el mundo 18
  y la autoridad descartó el ticket 19. La misma solicitud salió con el
  ticket 21 a edad cero. Game registró una salida y un fin de incursión con
  la cuota intacta. La prueba rechaza la revisión futura, otra fase y el
  mundo de la propuesta cancelada. El roster frío acredita el rig original
  con su clip de carrera en esa pose y rechaza una posición o una intención
  ajenas.
  En NVIDIA, el arnés entregó la vista de navegación cuando el rinoceronte
  ya estaba en espera. Tras comprometer el mundo 19, perdió Draw con el
  READY 20 de Retreat retenido. Ambos fences del sustituto acreditaron el
  rig y la pose del cuerpo 2 en el cuadro 1. El ticket 22 salió en el cuadro
  3 a edad cero. Game confirmó la salida y el fin de la incursión con
  siete golpes sin gastar. En la repetición el sustituto volvió a presentar
  Retreat. Llegó el amanecer y la pausa de contratación con la activación
  aún pendiente y 379 pasos por procesar a los 35 s de espera. Otra pasada
  siguió la cola durante esa pausa. Pasó de 2.976 a 342 pasos entre las
  muestras y luego se publicó el canvas. NVIDIA presentó la ausencia en
  el cuadro 215 y confirmó dos ACK de drenaje. En el control CPU se
  conservaron los 380 pasos en cola sin cambiar el reloj con contratación
  activa. La latencia de activación y la cadencia integrada quedan abiertas.
  En un control CPU distinto, la pérdida ocurrió después de comprometer
  terreno mientras el rinoceronte aún esperaba sin propuesta. El sustituto
  acreditó el mundo 5 y el mismo cuerpo con su cuota intacta. Pudo volver
  a avanzar y rechazó un mundo o una pose ajenos.
  El intento NVIDIA de ese corte perdió Draw mientras se preparaba la
  siguiente región. La autoridad rechazó la suspensión por mutación abierta y
  agotó el plazo de preparación. El control CPU reproduce ese rechazo con el
  READY 6 de la región siguiente retenido y el mundo 5 aún vigente. Con la
  corrección, el alta vuelve a la cola existente y el control conserva el
  mundo 5 y el cuerpo 2. El drenaje de Draw y la retirada de los callbacks
  se acreditan por separado. El sustituto presenta el mundo 5 antes de
  reintentar la misma región con el ticket 7. NVIDIA confirmó el mismo
  orden con la región `-2,1`. Los dos fences del sustituto acreditaron el
  mundo 6 y el cuerpo 2. Se canceló el ticket 7 antes de GO. La secuencia
  112 devolvió el alta a la cola y la 113 adquirió la región con el ticket 8
  en el mismo instante lógico. La partida siguió con el rinoceronte en
  espera y ambos Draw drenaron. En el corte posterior al GO, el Draw
  anterior perdió el dispositivo antes de someter el cuadro 102 del
  mundo 7. El sustituto acreditó ese mismo mundo y el cuerpo 2 en
  ambos fences. La región `-2,1` se comprometió una sola vez, en la
  secuencia 107, y ambos Draw drenaron. Con el fence previo al GO ya
  solicitado, NVIDIA perdió el dispositivo con el ticket 7 sin acuse.
  El sustituto acreditó el mundo 6 y el mismo cuerpo en ambos fences.
  Las secuencias 104 y 105 aplazaron y retomaron `-2,1` en el mismo
  instante lógico con un solo GO, el del ticket 8. Volvió a avanzar con
  el rinoceronte en espera y los dos Draw drenaron. Los controles CPU
  ejercitan tanto la solicitud de recuperación que llega primero como
  el retiro directo que llega primero, además del resultado tardío del
  fence cancelado. El contrato usa recibos independientes para el retiro
  de Draw, los callbacks y el commit. [Código de cola de Dawn](https://dawn.googlesource.com/dawn.git/+/86eac5e50fd3e8cfb6da1c9bd7ace2d00f439846/src/dawn/native/Queue.cpp#143).
  [Controles y cortes](performance/native-mixed-crop-wave-terrain-20261130.json).
  El plan del día 35 programa 16 animales y un facóquero posterior.
  En CPU, la primera oleada de prueba retiró sus 16 cuerpos y dejó
  pendiente el grupo siguiente. Al volver a habilitar el reloj desde
  ese corte, Game emitió `RaidWaveSpawned` para el facóquero. El
  siguiente subpaso rechazó al actor porque aún carecía de un dueño
  nativo. Ese corte aisló la admisión del segundo nacimiento y
  el guardado público entre oleadas.
  [Corte entre oleadas](performance/native-mixed-crop-wave-terrain-20261130.json).
  El perfil ordinario de Sabana ya admite la siguiente oleada cuando
  el centro sigue operativo y el grupo anterior ha salido. El plan del
  día 38 dio 16 animales y un facóquero posterior. NVIDIA recargó la
  última retirada de la primera oleada y, por separado, el guardado
  entre ambas. En la primera recarga el cuerpo 1 salió y el cuerpo 2
  adquirió la marcha del facóquero. La segunda recarga comenzó con
  el registro vacío. Ambas confirmaron los cuatro golpes, las edades
  iniciales a cero, la ausencia y el drenaje. Quedan el centro ya
  derrumbado y el rinoceronte.
  [Recibos de las recargas](performance/native-mixed-crop-wave-terrain-20261130.json).
  Al derrumbarse el centro, Wild Engine liquida las aproximaciones del
  mismo golpe antes de comprobar los cruces del resto de corredores.
  El orden conserva la posición acreditada antes de replanificar, como
  `dtCrowd::checkPathValidity` en
  [DetourCrowd 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourCrowd/Source/DetourCrowd.cpp).
  En el control de Sabana 712, retirar primero al animal 69 invalidaba
  el sufijo del 70 por un cruce previsto siete segundos más tarde.
  El control corregido conserva ambos cuerpos y poses en la retirada,
  confirma la ruina y completa las ocho salidas con Draw determinista.
  Las recargas físicas se detuvieron antes del golpe.
  Entre oleadas, la autoridad entrega el plan pendiente y el registro
  vacío al Draw sustituto. La escena se acredita con el reloj retenido
  y un fence sobre el cuadro realmente sometido. El control físico del
  día 38 tuvo dos fences sobre el cuadro 1 y el primer corredor nuevo
  en el 6, seguido de cuatro golpes, salida y drenaje. En vivo, el
  arnés retrasó la región de entrada `5,0`. Tras perder Draw después
  de la última salida, el cuadro 1 del sustituto conservó el ticket
  mundial 2. El cuerpo nuevo apareció en el cuadro 67 y se confirmaron
  otros cuatro golpes, ausencia y drenaje. El control CPU rechaza
  cambios de plan, de identidad del último actor y recibos sin submit.
  La separación entre preparación de Surface y envío del cuadro sigue
  el orden de `configure` y `get_current_texture` de
  [wgpu Surface](https://github.com/gfx-rs/wgpu/blob/trunk/wgpu/src/api/surface.rs).
  [Recibos y límites](performance/native-mixed-crop-wave-terrain-20261130.json).
  En NVIDIA, la recarga canceló la aproximación aún pendiente del animal 69,
  presentó su retirada con el cuerpo 6 a edad cero y confirmó la ruina y
  las siete salidas. El cuadro final 486 quedó sin enlaces y Draw drenó.
  Otra recarga de la oleada de 453 HP conserva dos golpes adquiridos sobre
  el mismo centro. El golpe que todavía corre al caer el centro mantiene
  su reloj hasta el fallo confirmado. Draw conserva el cuerpo y Game
  consume una sola carga de ataque, sin otro cambio de HP. El control CPU
  acredita una sola ruina y confirma las cinco salidas del guardado.
  NVIDIA confirmó el fallo, la retirada a edad cero sobre el mismo
  cuerpo y el cuadro de ruina. El arnés terminó con cuatro salidas y
  el quinto cuerpo todavía avanzando.
  Si el segundo golpe dura más que el subpaso de la ruina, la transacción
  conserva ese Strike27 y los relojes de retirada del resto de la oleada.
  El control CPU comprueba la edad de picking en el cuadro de ruina y
  veta la adquisición si se omite el reloj de ataque. Game confirma el
  fallo una sola vez al final de su programa y completa las cinco salidas.
  NVIDIA presentó la ruina en el cuadro 134 con Strike27 y dos retiradas.
  El atacante volvió a usar el cuerpo 3 a edad cero en el cuadro 158.
  Las cinco salidas quedaron confirmadas y Draw drenó tras el cuadro 263.
  Si el Draw original se pierde tras adquirir la ruina y antes de
  presentarla, el sustituto recibe el golpe, las retiradas y las
  solicitudes pendientes. El control determinista rechaza su cuadro
  si falta el reloj del golpe. En NVIDIA, el primer cuadro del sustituto
  presentó la ruina a t215,46 con el golpe sobre el cuerpo 3. Game reanudó
  desde ese instante, confirmó un solo fallo y completó las cinco salidas.
  El cuadro 178 quedó sin enlaces de animal y el sustituto drenó.
  Si Strike27 acaba dentro del mismo subpaso, Game confirma la ruina y
  después el fallo a t215,46. NVIDIA presentó la pose inmóvil en el cuadro
  136. El cuerpo 3 conservó su posición, orientación y fase al adquirir la
  retirada. Se confirmaron las cinco salidas y Draw drenó tras el cuadro
  307. Al destruir Draw después de confirmar la ruina y antes de dibujarla,
  el primer cuadro del sustituto en NVIDIA presentó el cuerpo inmóvil y
  las dos retiradas que seguían activas. Recuperó también las dos
  solicitudes pendientes. El cuerpo 3 mantuvo la pose y la fase al
  readquirir Retreat. Se confirmaron las cinco salidas y el sustituto
  drenó tras el cuadro 174.
  La ruina puede conservar cuatro retiradas adquiridas y dos solicitudes
  pendientes en el mismo subpaso. El control CPU, con los relevos previos
  del prototipo, muestra la ruina y las ocho salidas. Draw veta la omisión
  de un cuerpo pendiente. Al volver a cargar el checkpoint público v2 en
  CPU, se readmiten las cuatro rutas adquiridas a t155,44. Las otras dos
  conservan su pose al reanudar el reloj y terminan tras adquirir su ruta.
  Con pérdida terminal en ese punto, el sustituto determinista exige los
  cuatro relojes antes de reanudar y conserva las dos solicitudes pendientes.
  NVIDIA reanudó tras presentar los cuatro relojes a edad cero. Las dos
  solicitudes conservaron sus cuerpos al readmitirse. El cuadro 116 confirmó
  la ausencia tras las seis salidas, el checkpoint conservó cero polígonos y
  Draw drenó. El derrumbe temprano conserva la calificación diagnóstica.
  [Control de los recibos](performance/native-multi-animal-finished-strike-20261129.json).
- [ ] **A6-06 — Reloj causal y aplicación física/gráfica.** Coordinar avance,
  pausa, velocidad, comandos, revocación y ACK. Existen el log versionado y el
  canal independiente; f-R1 ya resuelve la frontera del cohort nativo opt-in.
  Faltan aplicación física/gráfica de las mutaciones, todos los consumidores,
  recuperación e integración del producto; este punto principal no se cierra.

  Carry16 usa la pose de adquisición en su primer envío al Draw, aunque
  el reloj causal ya esté por delante. El control con WASM y ambos puertos
  retima READY, adelanta el reloj 0,05 s antes del primer envío y confirma
  edad cero en ambos uniformes y en picking. Un paquete ordinario con el
  mismo dueño continúa desde la edad ya publicada. En NVIDIA el reloj
  avanzó más de 0,09 s antes del primer envío. El cuadro 47 empezó a edad
  cero y el mismo cuadro progresó a 0,15 s con el siguiente reloj causal.
  La entrega y el abono se registraron una sola vez. Draw drenó.
  La regresión de restauración selecciona el guardado por el avance nativo
  y la posición confirmada de las hojas. Al recargar el corte donde la
  hoja exterior está a un sexto, el primer envío conserva ambas fases.
  [Recibo del primer envío de Carry16](performance/native-desert-carry-first-origin-20261201.json).
- [ ] **A6-07 — Pérdida de canal y recuperación.** Desconexión silenciosa,
  retrasos, sustitución de Workers y recuperación gráfica sin permisos inseguros
  ni resurrección de generaciones.
  Cuando el cliente de autoridad recibe un fallo terminal, Hosted lo
  comunica una sola vez aunque la cola esté vacía o el reloj siga
  suspendido. Edge con NVIDIA confirmó el corte durante Harvest15. El
  aviso de control nativo llegó al cliente con cero comandos posteriores
  al fallo. La versión anterior conservó el estado de ejecución y dejó
  oculto el diálogo durante la observación. En la revisión nueva apareció
  «Volver al menú» con el motivo original conservado en Hosted. «Continuar»
  restauró Harvest15 en otra época y la caja se abonó una sola vez.
  [Control sin comando y alcance](performance/native-gated-harvest-authority-notify-20261201.json).

  Hosted también comprueba una autoridad ya lista cuando pasa 2 s sin
  recibir mensajes. Un sondeo pendiente vence tras 20 s sin actividad.
  La respuesta acredita únicamente el canal de ese Worker y no consume
  una secuencia ni concede permisos a Draw. Si el temporizador local llega
  al menos 2 s tarde, concede una nueva ventana de respuesta.
  En Edge con NVIDIA, un cierre real del Worker durante Harvest15 dejó a
  la revisión anterior mostrando la partida como activa durante los 24 s
  de observación. En la revisión nueva, el Worker sano respondió y el
  cierre posterior dejó un sondeo sin respuesta. Hosted mostró la salida
  de recuperación con el último guardado intacto. «Continuar» restauró
  la tarea en otra época y abonó una sola vez la caja a 39,40 s.
  [Cierre silencioso y límites](performance/native-gated-harvest-authority-silent-shutdown-20261201.json).

  La aplicación también comprueba Hosted y Hosted comprueba la autoridad
  desde el envío de la orden de arranque. Ambos Workers respondieron
  durante una espera de WASM sin ejecutar comandos ni publicar Game.
  En Edge con NVIDIA, cerrar Hosted después del primer dibujo de
  Harvest15 mostró la salida de recuperación. Cerrar la autoridad antes
  de que completara el arranque devolvió al menú con el aviso de carga.
  Los guardados conservaron su contenido y la siguiente sesión adquirió
  Harvest15 a los 22,90 s con edad cero.
  [Cierre de Hosted y corte antes de READY](performance/native-gated-harvest-hosted-startup-liveness-20261201.json).

  Cuando Hosted sobrevive a la pérdida de la autoridad, acredita el corte
  solo si su cola está vacía y la secuencia y el tiempo del checkpoint
  nativo coinciden con la última publicación. Edge con NVIDIA Turing
  retomó Harvest15 dentro de la partida a t23,25, con 1,95 s de acción
  pendientes y la pausa del jugador conservada. El guardado en disco
  seguía a t22,90 al producirse el fallo. El primer dibujo de la nueva
  autoridad presentó la misma pose con edad cero. Tras reanudar, hubo
  una recolección, un abono de 14 y drenaje de ambos consumidores.
  Con una publicación posterior al mismo tiempo, se mostró la salida
  hacia el guardado. Sigue abierta la recuperación si falta un checkpoint
  exacto o queda trabajo en curso.
  [Relevo desde el checkpoint en memoria](performance/native-gated-harvest-authority-exact-replacement-20261201.json).

  La pausa del jugador ya captura el checkpoint en la misma respuesta
  cuando la autoridad puede prepararlo. Con el reloj del ensayo
  estacionado, pulsar Escape durante Harvest15 a t23,30 envió un solo
  comando, `pause`. El fallo real del Worker activó el relevo desde
  esa publicación y conservó la pausa. NVIDIA Turing presentó la acción
  con edad cero, confirmó un solo abono de 14 y drenó los consumidores.
  En ese control, la validez queda ligada a la publicación de la pausa.
  [Captura en la pausa del jugador](performance/native-gated-harvest-authority-menu-checkpoint-20261201.json).

  Los avances con la pausa de menú activa pueden acreditar una captura
  nueva o confirmar que la anterior cubre la publicación actual.
  La autoridad compara el estado completo de Game y las revisiones
  nativas. La captura viaja a la ventana y queda fuera del diario de Draw.
  En Edge con NVIDIA Turing y el planificador activo, la revisión
  anterior ofreció volver al guardado al fallar en la secuencia 203.
  La nueva acreditó la captura 197 hasta el corte 207, retomó Harvest15
  a t23,55 y abonó una sola entrega. Se comprobaron también la renovación
  tras un cambio de vista y el rechazo de una referencia ajena.
  [Contraste con mantenimiento durante la pausa](performance/native-gated-harvest-authority-menu-live-20261201.json).

  Una publicación pausada y asentada puede acreditar también el relevo
  al perder Hosted. En un entorno aislado, Window sella el identificador
  compartido de la última admisión antes del relevo. Un comando nuevo o
  el inicio de una operación del productor nativo lo invalida. En Edge
  con NVIDIA Turing, el cierre silencioso con la cola vacía se detectó en
  21,98 s. La revisión anterior ofreció el guardado. La nueva recuperó
  el corte 205 desde la captura 197 a t23,45, presentó Harvest15 con
  edad cero y abonó una sola entrega de 14. El primer dibujo quedó a
  36,80 s del cierre. Se conserva la salida de guardado para cortes sin
  prueba y entornos sin aislamiento.
  [Control de pérdida de Hosted](performance/native-gated-harvest-hosted-dispatch-fence-20261201.json) ·
  [Operación atómica de ECMAScript](https://tc39.es/ecma262/2025/multipage/structured-data.html#sec-atomics.compareexchange) ·
  [Modelo de cierre de Workers](https://html.spec.whatwg.org/multipage/workers.html#terminate-a-worker).

  Un avance ordinario completo también puede acreditar la última
  publicación si su estado tiene una restauración nativa válida. La
  ventana recibe la captura en su flujo incremental privado. Draw sigue
  recibiendo el estado ordinario. En Edge con NVIDIA Turing, la revisión
  anterior ofreció recuperar el guardado de t22,90. La nueva perdió
  Hosted a t23,90 sin pausa ni comandos en curso, reconstruyó Harvest15
  en la misma pose con edad cero y completó una sola recolección y una
  entrega de 14. El primer dibujo del sustituto llegó 15,13 s después del
  fallo. Ambos consumidores drenaron.
  [Pérdida de Hosted durante Harvest15](performance/native-gated-harvest-hosted-running-20261201.json).

  El relevo de Hosted también puede usar la captura vigente cuando el
  siguiente `advance` ha llegado a la autoridad y aún espera su entrada
  a Game. La ventana y la autoridad compiten por el mismo token. Si la
  ventana lo sella primero, el comando tardío pierde el permiso de
  ejecutarse. En Edge con NVIDIA Turing, la base ofreció el guardado y
  la revisión nueva retomó Harvest15 en la pose confirmada, abonó una
  sola entrega de 14 y drenó ambos consumidores. El control de Worker
  y WASM verificó que el reloj anterior queda intacto al liberar el
  mensaje retenido. Quedan abiertos los cortes después de reclamar el
  avance y los estados sin captura restaurable.
  [Relevo con un avance recibido y sin reclamar](performance/native-gated-harvest-hosted-unclaimed-20261201.json).

  Si falla el Worker de autoridad y Hosted sigue vivo, Hosted puede
  sellar ese mismo corte antes de comunicar el fallo. La ventana exige
  que la secuencia y el tiempo del recibo coincidan con su propia captura
  aceptada. NVIDIA Turing confirmó el relevo de Harvest15 aun con el
  siguiente avance en vuelo antes de Game. Se comprobó un solo abono y
  el drenaje de ambos consumidores. Un avance ya reclamado, la admisión
  de otra mutación o un error de protocolo siguen sin acreditar ese corte.
  [Pérdida de la autoridad con el avance sin reclamar](performance/native-gated-harvest-nested-unclaimed-20261201.json).

  Si la última captura de Game todavía espera crédito en la cola de
  Window, Hosted conserva los ACK ordinarios hasta que Window acepta
  esa publicación. El supervisor entrega la excepción original por
  ese canal y cancela el evento de error duplicado del Worker hijo.
  En Edge con NVIDIA Turing, la base ofreció el guardado con el corte
  más reciente aún en cola. El sustituto de la revisión nueva retomó
  Harvest15 desde la captura que estaba en cola. El control de CPU
  conserva los hechos de esa publicación y rechaza un ACK inválido.
  [Recibo](performance/native-gated-harvest-terminal-publication-20261201.json) ·
  [Propagación de excepciones de Workers](https://html.spec.whatwg.org/multipage/webappapis.html#report-an-exception).

  Si la autoridad alcanza a enviar el resultado completo de un `advance`
  restaurable, marca su token después del envío. Al recibir primero el
  error de ese Worker, Hosted espera únicamente el resultado de ese
  token. Una vez aplicado, acredita la nueva secuencia antes de notificar
  el fallo. Edge con NVIDIA Turing confirmó el relevo de Harvest15 con
  ese orden y una sola entrega de 14. Una admisión posterior invalida
  el token. Si falta el resultado, el plazo de supervisión conserva la
  excepción original y ofrece volver al guardado. Sigue abierto el
  avance perdido antes de enviar un resultado restaurable.
  [Recibo del resultado enviado antes del fallo](performance/native-gated-harvest-posted-result-20261201.json).

  Para los resultados restaurables que usan deltas JSON exactos, la
  autoridad conserva el resultado completo en un búfer compartido con
  Hosted antes de enviar el aviso del resultado. Hosted valida sesión,
  secuencia y ticket, y usa el mismo decodificador incremental tanto al
  recibir el aviso como al recuperar el resultado tras un fallo. El búfer
  admite hasta 128 KiB de datos. Las instantáneas completas y los
  resultados binarios o fuera de capacidad siguen por el canal habitual.
  Si el Worker muere con el avance reclamado y la escritura incompleta,
  sigue disponible la recuperación desde el guardado.
  [Resultado recuperado antes del aviso ordinario](performance/native-gated-harvest-staged-result-20261202.json).
  [Contraste en checkout limpio `6e45d4ccb`](native-gated-harvest-exact-checkout-20261202.md):
  NVIDIA confirma corte 16, reemplazo, entrega única y drenaje; otro pase
  confirma el corte 15 en Hosted pero no inicia el reemplazo. Sigue abierto.
  La [reproducción del descarte](native-gated-harvest-exact-checkout-20261202.md#reproducción-y-descarte-certificado)
  identificó un comando de tutorial todavía en cola. Hosted certifica ahora
  los comandos que retira antes del primer despacho; los pendientes sin
  recibo equivalente siguen impidiendo el reemplazo.
  [Verificación física del descarte](performance/native-gated-harvest-certified-discard-20261202.json):
  dos pérdidas con error y una silenciosa recuperan el mismo cuerpo, con una
  sola entrega y un solo abono por pase, y drenan Draw. No cierra IDs.
  [Control sin sello](native-gated-harvest-exact-checkout-20261202.md#control-sin-sello-el-guardado-se-conserva-draw-se-adelanta-al-corte-recuperable):
  Hosted y la ventana rechazan el corte, el menú conserva el guardado, pero
  Draw alcanza los 50 ms del avance rechazado por el reloj directo. Sigue abierto.
  [Control corregido para avances síncronos](performance/native-gated-harvest-plain-clock-boundary-20261202.json):
  Draw no alcanza el avance sin sello; ambas pérdidas con sello siguen
  recuperando y entregando una vez. Quedan las fronteras con dependencias de Draw.
  [Control con acuse retenido](performance/native-gated-harvest-held-consequence-20261202.json):
  Harvest → Carry espera a Draw y entrega una vez. No cubre un `advance`
  que permanezca abierto durante el acuse. El [cierre desatendido](performance/native-unattended-gate-held-advance-20261202.json)
  sí mantuvo abierto el avance 15 durante el acuse retenido, presentó el motor
  al tiempo guardado y luego confirmó cierre y drenaje en NVIDIA. Al perder
  la autoridad [entre ese envío y el resultado](performance/native-unattended-gate-authority-loss-20261202.json),
  Hosted rechaza el corte, Draw drena sin avanzar y el guardado queda intacto.
  [Continuar por el menú](performance/native-unattended-gate-public-continue-20261202.json)
  restaura la misma apertura y trabajador, adquiere el motor en otra época
  y confirma el cierre y drenaje. El [control sin fallo hasta el fin de la incursión](performance/native-unattended-gate-raid-control-20261202.json)
  registra un nacimiento, dos impactos, retirada y drenaje; el centro queda
  con 560 HP. El [contraste completo](performance/native-unattended-gate-raid-parity-20261202.json)
  confirma las mismas consecuencias y etapas gráficas, pero no los tiempos:
  la primera referencia preparada de ataque aparece 0,95 s antes tras Continuar.
  La [repetición sin fallo](performance/native-unattended-gate-raid-control-repeat-20261202.json)
  también varía el tiempo de esa referencia (+50 ms), sin cambiar consecuencias.
  Sigue pendiente aislar la causa y verificar la paridad temporal.
  Un control WASM con Draw determinista, sin pérdida ni recarga, retuvo el
  primer READY de Strike27 durante 20 pasos de 50 ms. Con la misma propuesta
  inicial, la admisión y el primer impacto se desplazaron 1 s (tolerancia
  numérica de 10⁻⁸ s); el objetivo no cambió y no hubo impacto durante la espera.
  Esto demuestra el mecanismo, no la causa del desfase en NVIDIA.
  El [control físico de Strike27](performance/native-unattended-gate-first-strike-control-20261202.json)
  verifica por primera vez el reloj adquirido: 0,90 s de simulación de
  preparación a READY y 0,25 s de READY a adquisición. El primer dibujo
  usa ese reloj y Draw drena. El [contraste enfocado con Continuar](performance/native-unattended-gate-first-strike-pair-20261202.json)
  conserva la llegada de Route26. En ese par, el despacho y la adquisición
  se retrasan 1,20 s tras Continuar, con la misma duración total entre ambos.
  Las trazas posteriores comparan la llegada efectiva, no solo el fin preparado.
  El [control con llegada observada](performance/native-unattended-gate-strike-arrival-control-20261202.json)
  despacha Strike27 10 ms después de la primera lectura nativa `arrived`,
  sin bloqueo observado entre ambas. El fin preparado de Route26 no era su
  fin ejecutado: el inicio adquirido desplazó el recorrido 2,20 s.
  En el [par con llegada observada](performance/native-unattended-gate-strike-arrival-pair-20261202.json),
  Continuar adelanta 0,55 s tanto el inicio adquirido de Route26 como la
  llegada y el despacho de Strike27. En ambos casos, el despacho sigue a la
  primera lectura `arrived` por 10 ms. Queda aislar la espera de Route26.
  En el control WASM sin recarga, retener el READY de Route26 durante
  20 pasos de 50 ms desplaza su inicio y fin adquiridos 1 s, sin cambiar
  la propuesta, el cuerpo ni el destino. Esto no atribuye el desfase en GPU.
  El [par enfocado de Route26](performance/native-unattended-gate-first-route-pair-20261202.json)
  reparte los 340 ms de adelanto tras Continuar: 40 ms en el despacho,
  150 ms hasta READY y 150 ms de READY a adquisición, en tiempo simulado.
  Ambos dibujos coinciden con su reloj adquirido y drenan. Falta aislar
  las esperas de preparación y del acuse de Draw; no se califica cadencia.
  En el [par por fases](performance/native-unattended-gate-route-phases-pair-20261202.json),
  ambos tiempos reales hasta READY fueron de 4,52 s, pero el control completó
  35 avances antes de READY y cinco después, frente a 28 y cero tras Continuar.
  El [recibo de pasos y despachos](performance/native-unattended-gate-route-step-flow-20261202.json)
  confirma que hasta READY Hosted recibió 37 pasos en el control y 32 tras
  Continuar, pero despachó 22 y 31 respectivamente. El [par con reloj de Hosted](performance/native-unattended-gate-route-paced-pair-20261202.json)
  elimina las solicitudes de página en esa ventana: ambos capturan 46 pasos
  hasta READY. La adquisición tras Continuar sigue 250 ms más tarde; queda
  medir qué retiene los pasos capturados en Hosted, sin retirar sus guardas.
  El [par instrumentado en Hosted](performance/native-unattended-gate-route-guards-pair-20261202.json)
  observa la guarda de presentación en el mayor hueco de ambas pasadas.
  Hosted recibió el resultado anterior en menos de 3 ms y capturó 15 pasos
  en cada hueco. El [control con presión instrumentada](performance/native-unattended-gate-route-pressure-control-20261202.json)
  identifica presión de un checkpoint candidato: 127 entradas de diario
  frente a un umbral de 128, con 90 publicaciones en cola y sin saturación
  del diario. El [contraste tras Continuar](performance/native-unattended-gate-route-pressure-pair-20261202.json)
  reproduce la misma guarda y el mismo umbral con 71 publicaciones en cola.
  La [traza de adopción](performance/native-unattended-gate-checkpoint-flow-pair-20261202.json)
  distingue dos esperas: en el control, el candidato se recibe después de
  liberar la retención; tras Continuar, ya recibido, espera a que se libere
  para adoptarse. El ACK de esa segunda pasada llega a Hosted en 1,67 ms.
  El [candidato de rig inicial](performance/native-unattended-gate-initial-rig-candidate-20261202.json)
  incluyó Walking y Running en ambas pasadas, pero acortó la retención solo
  en el control y no evitó la presión del diario. Se retiró el cambio.
  [Esperar el rig ordinario antes de retener](performance/native-unattended-gate-prehold-rig-pair-20261202.json)
  acortó la retención en las dos pasadas NVIDIA: 5,33 → 2,35 s en el control
  y 4,89 → 2,09 s tras Continuar. La presión de 127 entradas persistió en
  el control. La espera total hasta READY aumentó en ambos modos.
  La [incursión completa con ese cambio](performance/native-unattended-gate-raid-prehold-rig-20261202.json)
  conserva las consecuencias y cinco etapas de Draw, con drenaje de la época
  hasta después de la desaparición, pero no los tiempos exactos. El [desglose del paquete](performance/native-unattended-gate-route-packet-breakdown-20261202.json)
  sitúa unos 1,35–1,40 s en la admisión de tickets y 87–88 ms en la espera
  del recibo de Draw. Ni ese par ni el [par sin pausa artificial de Route26](performance/native-unattended-gate-route-unheld-fence-20261202.json)
  reprodujeron presión durante la retención. La guarda y la reserva se
  mantienen. Para e-R4 queda contrastar pausa y velocidad con trabajador,
  animal y portón en un recorrido mixto, con entradas reproducibles.
  El [control mixto de Desierto](../../tests/native-farm-raid-flight-source.test.js)
  ya congela los dos cuerpos y la hoja mientras Home18 y Route26 comparten
  Draw. Al reanudar, la solicitud de avance rápido no acelera una incursión
  activa: ambas marchas siguen a ×1 con las mismas asignaciones. El control
  usa Game, WASM y Draw determinista y llega al regreso civil. El
  [recibo NVIDIA](performance/native-desert-mixed-flight-hosted-pause-20261202.json)
  confirma el corte a 20,15 s, las tres muestras retenidas y la reanudación
  a ×1 con las mismas asignaciones. Home19 conserva el cuerpo y Draw drena.
  En ese corte mixto la hoja ya estaba asentada. Un [control diurno separado en NVIDIA](performance/native-desert-moving-gate-hosted-pause-20261202.json)
  pausó la misma curva de cierre con la hoja al 16,67 %, mantuvo tres muestras
  en el corte y reanudó al 8,33 % tras 50 ms lógicos. El motor terminó de cerrar
  y Draw drenó en la misma autoridad. El [control nocturno de velocidad en NVIDIA](performance/native-desert-moving-gate-hosted-speed-20261202.json)
  verificó ×1 → ×5 → ×1 durante el cierre, sin incursión y con el trabajador
  ya refugiado. Tres pasos de 50 ms avanzaron 50, 250 y 50 ms lógicos, con
  la apertura esperada para un giro completo de 0,6 s. Draw conservó el
  mismo motor y drenó al cierre. El [control de apertura y huida](../../tests/native-desert-gated-night-flight.test.js)
  recorre ×1 → ×5 → ×1 → ×5 con Game, WASM y Draw determinista. Al acelerar,
  Home18 y el motor de apertura conservan sus programas, y ambos avanzan
  250 ms lógicos en un paso de 50 ms. Al nacer la incursión, la hoja sigue su
  curva y el Home anterior queda fijado al corte. El Home de huida conserva
  el cuerpo del trabajador, comparte Draw con Route26 y llega al refugio.
  Después de los dos golpes al centro y `RaidEnded` vuelve ×5.
  El [recorrido completo en NVIDIA](performance/native-desert-opening-hosted-speed-20261203.json)
  confirma las cuatro tasas en la misma autoridad. Parte del guardado de
  Desierto 712 con portón pagado y ajusta la hora nocturna para separar el
  cambio de velocidad del nacimiento. El arnés entrega un paso Hosted de
  50 ms a ×5 y el límite confirmado avanza de 251,70 a 251,95 s. Tras el
  nacimiento a 252,15 s, el envío 48 se repite tres veces a ×1 con la hoja
  en movimiento y la misma muestra del trabajador. El envío 53 combina
  el nuevo Home18 con Route26, Home19 retira el cuerpo del trabajador en el
  refugio y el envío 454 acredita la ausencia del animal a ×5. El centro
  queda con 560 HP, el libro mayor coincide y Draw drena. Este recorrido
  califica el cambio de velocidad con una apertura activa. La paridad
  temporal entre partida continua y recarga se comprueba por separado.
  Dos repeticiones del cambio desde ese mismo guardado igualan los siete
  hechos de Game, las ocho adquisiciones, las 39 muestras de Draw y el
  estado final completo en el Host determinista. El control fijo a ×1
  conserva el saldo, la pose final y los dos golpes. El paso con cambio de
  tasa consume 10 ms a ×1 tras el nacimiento y los hitos posteriores se
  desplazan esos mismos 10 ms. Los tres recorridos drenan. Este contraste
  parte de Continuar y ajusta la hora inicial para provocar la coincidencia.
  El cierre automático durante Idle comprueba la pose acreditada tanto si
  el cuerpo viene de la admisión inicial como si viene de una llegada. Si el
  motor alcanzaría el fin de turno, se conserva la hoja abierta para que Home18
  pueda adquirir el paso con el mismo cuerpo. El control de Desierto retiene
  el reloj hasta adquirir Idle a menos de 0,6 s del fin de turno. Al retirar
  solo la guarda de turno, el siguiente paso baja la apertura a 0,9167.
  Con la guarda, la hoja sigue abierta y Home18 adquiere el portón original.
  El [control de recarga de Desierto](../../tests/native-desert-gated-night-flight.test.js)
  verifica el solapamiento que faltaba con Game, WASM y Draw determinista:
  Home18 y Route26 ya están adquiridos cuando se pausa la apertura heredada.
  Los dos cuerpos y la hoja conservan sus muestras durante dos avances
  solicitados; las tres asignaciones reanudan a ×1 y la hoja retoma la curva
  original. El [recibo NVIDIA de la recarga](performance/native-desert-mixed-opening-hosted-pause-20261202.json)
  confirma la pausa de Home18, Route26 y el motor al 49,86 % de apertura.
  Las muestras se conservan y reanudan a ×1; tras 50 ms lógicos la hoja
  alcanza el 58,19 %. Draw drena en la misma época. El ensayo termina tras
  ese paso: queda verificar el recorrido completo y su paridad con entradas
  equivalentes, sin inferirla de este corte. Con pasos fijos, dos recargas
  del mismo guardado (sin y con pausa) ya producen el mismo corte, poses,
  tiempos de admisión del animal e impactos hasta `RaidEnded` en WASM y Draw
  determinista. El [par completo en NVIDIA](performance/native-desert-restored-mixed-raid-pause-pair-20261202.json)
  conserva el corte compartido, los dos impactos, los 560 HP finales, los
  cultivos, el trabajador refugiado, el libro mayor y las etapas de Draw
  hasta el drenaje. La paridad temporal exacta no pasa: el primer Strike27
  tiene la misma preparación pero adquiere 100 ms antes en la pasada pausada;
  `RaidEnded` ocurre 300 ms antes. Los cortes de avance consumidos divergen
  más tarde, por lo que no explican esa primera diferencia. Queda contrastar
  READY → adquisición y repetir un control sin pausa antes de atribuirla.
  En ese par el arnés inyectó 501 ms y 511 ms de espera en el fence del
  primer Strike27, respectivamente. `QA_MIXED_UNHELD_STRIKE=1` permite
  retirar esa espera artificial de Strike27 sin suprimir el fence real.
  El comparador separa ambas esperas y no mezcla las dos configuraciones.
  `QA_MIXED_FIRST_STRIKE=1` permite repetir el tramo desde el mismo guardado
  hasta el primer Strike27 y verificar el drenaje de ese envío. No sustituye
  el recorrido completo hasta la retirada.
  Los [dos controles NVIDIA sin pausa](performance/native-desert-restored-mixed-raid-strike-controls-20261202.json)
  mantienen las consecuencias y las etapas de Draw, pero la adquisición
  difiere 200 ms lógicos: 50 ms ya en preparación y 150 ms hasta READY.
  Ambos consumen 250 ms entre READY y adquisición. Los cortes de apertura
  también difieren; la variación sin pausa no permite atribuirle los 100 ms
  del par anterior. El siguiente contraste conserva el fence real y omite
  la espera artificial del arnés para Strike27.
  La [pasada instrumentada con pausa](performance/native-desert-restored-mixed-raid-strike-pause-20261202.json)
  también conserva las consecuencias y drena. Frente al primer control,
  READY, adquisición y primer Draw de Strike27 se adelantan 50 ms lógicos
  desde la misma preparación; READY → adquisición sigue en 250 ms. No
  coincide el corte de apertura y el fin de la incursión se retrasa 150 ms.
  Esta pasada tampoco demuestra paridad temporal ni atribuye el desfase a la pausa.
  El [par enfocado sin la espera artificial de Strike27](performance/native-desert-restored-mixed-first-strike-unheld-20261202.json)
  conserva el mismo corte de apertura. Ambos envíos empiezan a edad local
  cero y Draw drena. El fence real tarda 9,6–12,3 ms sin consumir tiempo
  lógico entre READY y adquisición; persisten 100 ms de diferencia hasta
  READY, con cortes de avance que ya difieren antes del ataque. No acredita
  paridad temporal ni sustituye una incursión completa.
  Ninguno de estos pares NVIDIA compara partida continua con recarga.
  El [control fijo de partida continua frente a recarga](../../tests/native-desert-gated-night-flight.test.js)
  sí compara ese relevo con la hoja ya asentada: el guardado de Home18 y
  Route26 activos se toma a 273,10 s y la ruta restaurada adquiere a
  273,25 s. Conserva la duración restante del corredor, los dos impactos
  y sus identificadores; en ese fixture los impactos, la retirada y
  `RaidEnded` se desplazan 150 ms, lo mismo que la readmisión. Es un control
  con WASM y Draw determinista, no paridad temporal absoluta ni prueba GPU.
  La traza original identifica tres pasos ejecutados de 50 ms antes de
  adquirir Route26; Home18 adquiere tras el segundo. El mismo control ya
  demuestra que no son necesarios: publicar los recibos de readmisión sin
  enviar `advance` deja adquirir y dibujar ambos programas a edad cero en
  el corte de disco. Después, los impactos, la retirada y `RaidEnded`
  coinciden exactamente con la partida continua. El [recibo NVIDIA](performance/native-desert-restored-mixed-zero-step-nvidia-20261202.json)
  reproduce la readmisión sin `advance` con el reloj de Hosted controlado
  por QA: Home18 y Route26 dibujan a edad cero en el envío 66, al corte de
  273,15 s. Draw drena en la misma época sin consumir tiempo lógico.
  El [arranque ordinario en NVIDIA](performance/native-desert-restored-mixed-ordinary-startup-20261202.json)
  confirma ambos orígenes a edad cero en el envío 63, antes de que Hosted
  ejecute su primer avance. La espera solo se aplica a la huida nocturna
  adquirida de Desierto con portón abierto y asentado; reutiliza publicaciones
  de estado y la inspección del envío de Draw, sin cambiar permisos ni guardados.
  Como referencia, Godot `4.4-stable` separa `main_loop->initialize()` de
  `Main::iteration()` en `platform/windows/os_windows.cpp`; aquí se conserva
  la activación de reloj existente y se completa la readmisión antes de ella.
  La [incursión restaurada completa](performance/native-desert-restored-mixed-ordinary-raid-20261202.json)
  con reloj ordinario conserva dos impactos, 560 HP, cultivos y saldo, y
  devuelve al trabajador al refugio. Los cinco programas del facóquero se
  envían a edad cero sobre el mismo cuerpo; el envío 499 acredita su ausencia
  antes del drenaje. El [primer par continuo/recarga del mismo corte en NVIDIA](performance/native-desert-mixed-live-reload-20261202.json)
  verifica los bytes, las poses guardadas y la duración restante de Route26
  (37,1253 s en ambos). Conserva los impactos, los 560 HP, los cultivos, el
  refugio, el libro mayor y el drenaje. Strike27 adquiere 750 ms antes tras
  recargar; no hay paridad temporal. El control ya había enviado el cierre
  tras la retirada; la recarga drenó antes de enviarlo. Las aperturas 0 y 1
  no se observaron en un corte terminal equivalente. El siguiente contraste
  exige cierre confirmado y drenaje en ambos casos (`QA_MIXED_TERMINAL_GATE=1`),
  sin atribuirle la diferencia anterior de Strike27.
  En el [par NVIDIA con Strike27 instrumentado](performance/native-desert-mixed-live-reload-strike-20261202.json),
  ambos recorridos confirmaron apertura 0, dos impactos, 560 HP y el drenaje.
  El programa de aproximación fijó el mismo final en t298,0753. Strike27 se
  adquirió a t301,45 en continuo y t300,50 tras recargar. De los 950 ms
  de diferencia en el reloj de simulación, 850 transcurrieron entre
  preparación y READY, 50 antes de la solicitud y 50 de READY a GO.
  El primer dibujo confirmó la hora de GO en cada recorrido. La retención
  inyectada por el arnés duró 509 y 507 ms de pared, respectivamente.
  Sigue abierta la causa de la variación dentro de la preparación.
  La [traza interior de Surface](performance/native-desert-mixed-strike-surface-20261202.json)
  localiza 845 de los 871 ms de diferencia de pared entre preparación y
  READY en la admisión de pipelines (1706 ms en continuo, 861 ms en recarga).
  La espera de geometría del centro duró 741 y 734 ms. Ambos Draw
  presentaron el primer Strike27 a edad cero, dos impactos y la ausencia.
  Al recargar, el tutorial de Multiplicar pausó el reloj a t326,69 con el
  portón abierto antes de enviar el cierre. La partida continua cerró y
  drenó. Este segundo par acredita las etapas de preparación y conserva
  el corte del tutorial como fallo del contraste terminal. Queda separar
  la cola, la construcción de las variantes y el READY del pipeline.
  El [par por pase y ticket](performance/native-desert-mixed-strike-pipelines-20261202.json)
  confirma las mismas consecuencias, apertura 0 y drenaje en ambos casos.
  Strike27 se preparó a t298,15 en los dos. La recarga adquirió 1,05 s
  lógicos antes y toda esa diferencia se acumuló antes de READY.
  La cola y la espera del envío anterior quedaron por debajo de 1 ms
  por recorrido. El ticket de los materiales de vuelta a locomoción
  duró 988 ms en continuo y 38 ms en recarga. El del golpe duró 842 y
  887 ms. Ambos tickets recorrieron color y sombra, con un intento cada
  uno. En el ticket de vuelta, la llamada síncrona y la espera de sus
  promesas sumaron 941 ms en continuo y 2,4 ms en recarga. Estas marcas
  no separan la compilación del proceso GPU ni acreditan la causa del
  trabajo evitado. El arnés permitía cerrar el mensaje de Multiplicar
  por la interfaz después de la incursión. No apareció esa pausa en el par.
  El [contraste de creación en NVIDIA](performance/native-desert-mixed-strike-pipeline-owners-20261203.json)
  observó las llamadas de Three durante el ticket de vuelta de Strike27.
  Las cuatro mallas del facóquero coincidieron por material, disposición
  de atributos y huella WGSL en color y sombra. La partida continua creó
  12 módulos y ocho pipelines. La recarga obtuvo los ocho de los cachés
  del renderer, sin llamadas de creación. El ticket duró 858 y 38 ms.
  El primer golpe siguió adelantándose 0,90 s al recargar. Coincidieron
  los hechos, los 560 HP, el portón cerrado, el libro mayor y el drenaje.
  `QA_MIXED_STRIKE_PIPELINE_OWNERS=1` añade estas filas al arnés existente
  de Strike27. La medición identifica el trabajo de admisión que difiere.
  El recibo anterior conserva los recuentos del backend por pase. Se
  retiraron las marcas de creación por malla porque dependían de
  `pipeline.id`, un campo que Three r180 no expone.
  El [seguimiento por identidad en NVIDIA](performance/native-desert-mixed-strike-walking-origins-20261203.json)
  confirmó que los ocho pipelines reutilizados tras recargar procedían de
  `installBakedWalk` del mismo facóquero y de las mismas mallas. Se crearon
  unos 48 s de pared antes de preparar el ticket de vuelta. La pasada continua
  creó los ocho al preparar ese ticket. El fondo se reutilizó en ambos casos.
  Se mantuvieron dos golpes al mismo centro, 560 HP, portón cerrado, libro
  mayor y drenaje. Tras recargar, el primer Strike27 se adelantó 0,70 s
  lógicos y el segundo golpe pasó de `attack-41` a `attack-42`. Queda abierta
  la paridad.
  La [admisión de Walking al nacer](performance/native-desert-walking-birth-admission-20261203.json)
  corrigió la diferencia de propiedad. Antes, el ticket de nacimiento del
  facóquero preparaba las mallas Walking con un material de movimiento
  histórico provisional. Ahora admite el material original. Una traza
  confirmada con desplazamiento aún puede solicitar el transform histórico
  por su vía ordinaria. En NVIDIA, los ocho pipelines de color y sombra
  usados al volver se crearon durante la admisión inicial y se reutilizaron
  en Strike27. En continuo, el ticket de vuelta pasó de 849 a 103 ms y de
  doce módulos y ocho pipelines nuevos a cero. La recarga también reutilizó
  los ocho. Ambos recorridos del candidato conservaron dos impactos, 560 HP,
  portón cerrado, libro mayor y drenaje. El primer Strike27 aún se adelantó
  0,20 s lógicos al recargar y el segundo identificador de golpe difirió.
  El [par con la secuencia completa de Game](performance/native-desert-mixed-strike-game-sequence-20261203.json)
  identificó los dos usos del contador. En continuo, el segundo Strike27
  tomó `attack-41` y después empezó `mechanic.first-raid` (`event-42`).
  Tras recargar, `magic.shield` empezó como `event-41` antes de adquirir
  `attack-42`. Ambos recorridos confirmaron los impactos 600→580→560,
  el cierre del portón y el drenaje. La primera adquisición ya difería
  0,15 s lógicos antes de esos avisos. Ambos prepararon a t298,15 y la
  diferencia apareció entre preparación y READY. El arnés conserva el
  veredicto estricto de paridad y registra por separado esa diferencia de
  tiempo y la asignación del identificador. Los contextos de navegador
  son independientes y el tutorial corre en ambos.

  En Desierto 983, cerrar el puerto directo de Draw al recibir el fence de
  Home19 dejó el ticket 5 preparado y sin adquirir. NVIDIA conservó los dos
  cuerpos y el portón en el paquete 121, con reloj limitado a t13,95. Hosted
  conservó el error original del fence y rechazó adjuntar otro consumidor en
  esa autoridad. El Draw anterior drenó por el puerto de recursos.
  La recarga del archivo público en otra autoridad presentó ambas edades en
  cero, confirmó un único Home19, cuatro golpes al centro y el regreso a Idle.
  [Recibo y alcance](performance/native-desert-silent-home19-20261201.json).

  En el control de refugio ajeno de Sabana, Draw rechazaba el reemplazo
  antes de instalar el registro de rutas. La autoridad agotaba el plazo sin
  recibir la retirada. Draw conserva ahora la identidad del canal mientras
  valida la recuperación y acredita su retirada al completar la cola GPU.
  El control retiene esa finalización y verifica que la autoridad sigue en
  el mismo reloj, con la producción suspendida y sin un dibujo del sustituto.
  Pasaron 244 pruebas de Sabana, autoridad, canal directo y transporte WebGPU.
  [Regresión del refugio ajeno](../../tests/native-farm-raid-flight-savanna.test.js).

  En Gran Cañón 712, la pérdida de Draw durante el golpe al cultivo conserva
  Home18 y Strike27 en la misma época. El sustituto de NVIDIA presentó ambos
  cuerpos en su primer cuadro a t376,3018, con edades heredadas de 5,60 y
  0,45 s. La partida confirmó un golpe a `plant-3`, otro al centro y la
  ausencia final en el cuadro 184. El centro quedó a 580 HP y Draw drenó.
  El control determinista rechaza un Home ajeno o sin el origen de la huida.
  [Recibo y alcance](performance/native-canyon-moving-home-crop-terminal-20261201.json).
  Si el facóquero ya llegó a `plant-3` y pierde Draw con READY de Strike27
  retenido, el primer cuadro del sustituto conserva la pose terminal de
  Route26 y el reloj de Home18. En NVIDIA, el corte fue a t376,0018. Se
  descartó el ticket 7. El golpe se preparó con el 8 y se adquirió con el 9
  sobre el mismo cuerpo. Game confirmó los dos impactos una vez y Draw drenó
  tras el cuadro de ausencia 211.
  Desde el guardado público en el extremo de Route26, «Continuar» adquirió
  el corredor en otra época, a edad cero y desde la misma pose y fase.
  NVIDIA confirmó los dos golpes y presentó la ausencia en el cuadro 293.
  [Recibo](performance/native-canyon-moving-home-crop-arrival-20261201.json).
  Con los civiles ya refugiados, el sustituto también puede conservar la
  llegada al cultivo. En Manglares 123 confirmó el extremo de Route26 a
  t563,3701, canceló el ticket pendiente 4 y adquirió el golpe con el 6.
  Game confirmó un golpe al cultivo y otro al centro. El cuadro 130
  presentó la ausencia y Draw drenó. El control de Desierto con un portón
  pagado comprueba la misma muestra para picking. Gran Río, Volcanes y
  Gran Cañón confirman la selección del corredor terminal en CPU.
  [Recibo y alcance](performance/native-sheltered-crop-arrival-recovery-20261201.json).
  En Gran Cañón 712, Home19 retiró el cuerpo 1 durante el golpe al cultivo.
  Al perder Draw, el primer envío del sustituto conservó el Strike27 del
  cuerpo 2 a edad 2,80 s y acreditó la ausencia del cuerpo retirado. Game
  confirmó `attack-24` una vez, golpeó el centro y terminó la incursión.
  NVIDIA presentó la ausencia final en el cuadro 176 y ambos Draw drenaron.
  El control determinista recarga además el guardado público de ese punto
  y conserva la pose y el tiempo restante del golpe.
  [Recibo y alcance](performance/native-canyon-post-home19-strike-recovery-20261201.json).
  Cuando Home19 ya retiró a la trabajadora pero el golpe sigue pendiente,
  el sustituto conserva el extremo de Route26 sobre el mismo cuerpo. El
  control determinista exige la prueba de Home19 y la muestra terminal
  antes de reanudar, cancela el READY de Strike27 del Draw anterior y
  adquiere el reemplazo con otro ticket. Se confirman un golpe al cultivo
  y otro al centro. En NVIDIA, el cuadro 1 conservó la muestra final a
  t380,7018 sin reloj de la trabajadora. El ticket pendiente 9 se descartó.
  El 10 preparó Strike27 y el 11 lo adquirió. El cuadro 199 confirmó la
  ausencia final y ambos consumidores drenaron.
  [Recibo y alcance](performance/native-canyon-post-home19-endpoint-recovery-20261201.json).
  Tres trabajadores contratados en Sabana recuperan sus ciclos Idle21 en el
  primer cuadro del sustituto. NVIDIA confirmó los tres relojes, el picking
  previo a la reanudación, el saldo y el drenaje. El control de CPU exige además
  la fase heredada del ciclo que ya tenía un sucesor adquirido.
  [Recibo](performance/native-savanna-three-idle21-terminal-20261201.json).
  Con dos Idle22 y un Idle21, NVIDIA confirmó los tres tickets en el primer
  envío del sustituto, el picking retenido, la continuación de ambos corredores
  y el drenaje. El control de CPU cubre también un Idle22 y dos Idle21.
  [Recibo](performance/native-savanna-idle22-cohort-terminal-20261201.json).
  Con Idle22, Farm23 y Task14 adquiridos, NVIDIA confirmó los tres
  tickets, el picking retenido, la reanudación, un solo riego y drenaje.
  El contrato rechaza dos rutas que reclaman el mismo motor.
  [Recibo](performance/native-savanna-farm23-task14-idle22-terminal-20261201.json).
  Con Action15 en curso, Farm23 retenido en destino e Idle21 con fase
  heredada, NVIDIA confirmó los tres relojes en el primer cuadro del
  sustituto, el picking retenido, un solo riego y drenaje.
  [Recibo](performance/native-savanna-action15-completed-farm23-idle21-terminal-20261201.json).
  Con Action15 agotada e Idle20 aún sin adquirir, el sustituto acredita la
  última muestra antes de reactivar el riego. NVIDIA confirmó el nuevo ticket
  de Idle20 en el mismo cuerpo y un solo efecto. Los controles cubren ambos
  órdenes de retirada del preparador y suspensión de la autoridad.
  [Recibo](performance/native-savanna-ended-action15-idle20-loss-20261201.json).
  Con la cosecha terminada y Carry16 aún pendiente, NVIDIA confirmó la edad
  terminal de Action15, un nuevo ticket sobre el mismo cuerpo, el picking
  tras retirar la planta y un solo abono de la caja.
  [Recibo](performance/native-savanna-ended-harvest15-carry16-loss-20261201.json).
  Con la entrega ya abonada en Desierto, el dispositivo se perdió mientras se
  retenía el primer READY de Idle21 del repartidor. El primer envío del
  sustituto presentó Settlement17 y el Idle21 adquirido del compañero en el
  mismo reloj. NVIDIA confirmó ambos picks antes de reanudar, el portón abierto,
  un nuevo ticket de Idle21 en el cuerpo del repartidor y el drenaje. Se
  conservaron la caja entregada y el abono único de 14 monedas.
  [Recibo](performance/native-desert-gate-settlement-peer-loss-20261201.json).
  En el mismo corte posterior al abono, el guardado público conserva la pose,
  las fases y la intención siguiente de ambos trabajadores. Desde Continuar,
  NVIDIA presentó Idle20 e Idle21 para cada uno a edad cero en una época
  nueva, confirmó ambos picks y reanudó el reloj con el portón abierto. El
  saldo, la caja y el único evento de entrega se conservaron. Los dos Draw
  drenaron. Los controles de CPU cubren también el paseo hacia el ancla y el
  regreso a casa al terminar el turno.
  [Recarga tras la entrega](performance/native-desert-paid-settlement-cold-20261201.json).
  Con la acción de reparar terminada y la adición de pared sólida pendiente,
  NVIDIA confirmó el picking del sustituto sobre Action15, un solo obstáculo
  nuevo, un solo cobro y la vuelta a Idle con el mismo cuerpo.
  [Recibo](performance/native-desert-solid-repair-terminal-loss-20261201.json).
  Con Stop24 ya adquirido y la pared pendiente, NVIDIA presentó ambos
  cuerpos y confirmó el picking antes de reanudar. La reparación se aplicó
  antes de que Farm retomara la marcha, con un solo Stop24 y un solo cobro.
  [Recibo](performance/native-desert-stopped-farm-repair-terminal-loss-20261201.json).
  Con la pared ya adquirida y el corredor nuevo de Farm pendiente, NVIDIA
  presentó los dos cuerpos y la edad de la animación de la pared. El corredor
  se adquirió con un nuevo ticket sobre el mismo cuerpo.
  [Recibo](performance/native-desert-farm-after-repair-terminal-loss-20261201.json).
  Con el corredor nuevo ya adquirido e Idle20 del reparador pendiente, NVIDIA
  conservó el ticket de Farm y la animación de la pared en el primer cuadro del
  sustituto. Idle20 se readmitió en el mismo cuerpo tras el picking.
  [Recibo](performance/native-desert-farm-acquired-repair-terminal-loss-20261201.json).
  Una vez adquirido Idle20 o Idle21, el sustituto conserva los relojes de Idle,
  Farm y la pared. NVIDIA confirmó ambos cortes con picking, un solo cobro y
  drenaje. [Recibo](performance/native-desert-farm-repair-idle-recovery-20261201.json).
  Con un solo reparador, NVIDIA confirmó la pared ya adquirida tras Action15,
  Idle20 e Idle21. El primer cuadro conserva el mismo cuerpo y la animación de
  la pared, con picking, un cobro y drenaje.
  [Recibo](performance/native-desert-sole-wall-repair-recovery-20261201.json).
  Con dos paredes animándose, NVIDIA confirmó ambos relojes, ambos reparadores,
  picking, un cobro por pared y drenaje. CPU también distingue los orígenes y
  cubre la primera curva ya terminada.
  [Recibo](performance/native-desert-overlapping-wall-recovery-20261201.json).
  Con Idle22 ya adquirido, NVIDIA confirmó la conservación del corredor y de
  los dos relojes de pared desde el primer cuadro, y el picking y drenaje tras
  la pérdida de Draw. CPU también cubre la variante de un solo reparador.
  [Recibo](performance/native-desert-strolling-wall-recovery-20261201.json).
  Con Stop12 adquirido y Task14 pendiente, NVIDIA conservó la pose, el reloj
  de la pared y el picking en el sustituto. Task14 volvió a adquirir sobre el
  mismo cuerpo y completó un riego. CPU cubre también un compañero en Idle21.
  [Recibo](performance/native-desert-repaired-wall-stop12-recovery-20261201.json).
  Con Stop12 aún en preparación, NVIDIA presentó Idle22 y la pared en el
  primer cuadro del sustituto. La parada y Task14 adquirieron tickets nuevos
  en el mismo cuerpo, con picking, un solo riego y drenaje.
  [Recibo](performance/native-desert-pending-stop12-wall-recovery-20261201.json).
  En el corte de ruina con Strike27 ya concluido, el fence exige la pose del
  cuerpo vivo y los relojes de las retiradas que continúan. Si el cuadro
  omite ese cuerpo, declara otro o pierde la prueba en un envío posterior,
  la autoridad sigue suspendida. [Recibo](performance/native-multi-animal-finished-strike-20261129.json).
  En la recarga de Desierto 983 a los 48,90 s, el sustituto recupera también
  los dos cierres independientes. NVIDIA confirmó un ticket nuevo si la pérdida
  ocurrió con READY retenido y la conservación del ticket si GO ya estaba aplicado.
  En ambos cortes el avance conservó el cuerpo, presentó la ruina con los dos
  relojes de puerta y completó el golpe pendiente, Idle civil y el drenaje.
  [Recibos y controles](performance/native-desert-center-ruin-moving-gates-disk-20261128.json).
- [ ] **A6-08 — Personajes con planes completos en GPU.** Posición, orientación,
  altura y animación autorizadas, admisión segura tras esperas de recursos y sin
  publicaciones periódicas de posición JS necesarias para locomoción.
  Si un último corte de terreno redondea por encima de la duración Float32,
  la tabla conserva las dos filas a la edad terminal. El margen de reloj
  mantiene la llegada después del tiempo nativo y la búsqueda selecciona
  la pose final exacta. Las 88 pruebas pasaron. En NVIDIA el rig original
  usó 2.723 filas, mantuvo el reloj y drenó. Se comprobaron la llegada y la
  velocidad a partir del reloj realmente enviado y su decodificador CPU.
  La repetición de la oleada de 16 animales del día 18 de Sabana desde
  Continuar terminó en NVIDIA. Se perdió Draw durante `attack-9633` y
  los dos fences del sustituto acreditaron el cuadro 1 con diez programas,
  incluido el golpe del rinoceronte sobre el cuerpo 14 a edad 0,55 s.
  Game confirmó ese ataque una sola vez. El mismo cuerpo presentó Retreat
  a edad cero. Hubo 16 retiradas, 61 ataques distintos y `RaidEnded`
  a 4199,048 s. El cuadro 700 presentó la ausencia y ambos Draw drenaron.
  El arnés registró cero rechazos de empaquetado. Las filas del rechazo
  histórico siguen sin recuperarse, y esta pasada completó la oleada con
  una secuencia de ataques distinta.
  [Recibos de Sabana](performance/native-mixed-crop-wave-terrain-20261130.json).

  En el mismo guardado, la cámara inicial quedaba lejos de la finca pese
  a que las 25 regiones necesarias ya estaban residentes. La selección
  anterior seguía esperando el nacimiento a 3619,25 s. Cuando fallan las
  alternativas originales y la finca carece de muros, la búsqueda prueba
  puntos de vista cerca del poblado. Conserva el grupo entero y verifica
  el radio de cada cuerpo, su salida y la residencia antes de publicar.
  NVIDIA confirmó los 16 nacimientos a 3600,01 s con la cámara inicial
  intacta. El cuadro 60 presentó Route26 a edad cero y Draw drenó. Este
  control termina tras el primer corredor. El guardado del control físico
  alimenta también la regresión de CPU, que atraviesa la frontera de la
  noche en Game y conserva las 16 entradas y salidas al guardar y recargar.
  [Guardado](../../tests/fixtures/sabana712-d18-farm-rhino-wave.json.gz).
  [Recibo](performance/native-mixed-crop-wave-terrain-20261130.json) ·
  [Selección acotada con filtro de paso en Detour 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/Detour/Source/DetourNavMeshQuery.cpp#L297-L442).

  La pasada larga con la misma cámara sustituyó Draw tras el cuadro 284.
  Los dos fences del sustituto acreditaron 12 programas en su cuadro 1,
  incluido `attack-9624` sobre el cuerpo 14 a edad 1,50 s. Game
  confirmó ese golpe una sola vez. El rinoceronte adquirió Retreat sobre
  el mismo cuerpo y salió. Al alcanzar el límite de 710 s del arnés, hubo
  13 retiradas iniciadas, ocho salidas y ocho animales activos. El reloj
  seguía avanzando sin fallo de autoridad ni rechazo de empaquetado.
  Sigue pendiente comprobar la salida del grupo completo con esta entrada.
  El contrato de guardado y la preparación de entrada pasan 76 pruebas.
  Con Draw determinista, el facóquero que quedaba en entrada salió antes
  de 3650,25 s. En el corte NVIDIA de las tres primeras admisiones, el
  primer rig quedó listo a los 8,37 s y el ticket se reintentó a los
  10,02 s sin READY. El reintento esperó 5,35 s a la publicación requerida.
  Las dos siguientes peticiones tardaron 6,51 y 5,56 s hasta READY.
  El tiempo se repartió entre el rig, la espera de publicación y la captura.
  [Recibo](performance/native-mixed-crop-wave-terrain-20261130.json).

  La solicitud de Route26 que llega antes del nacimiento puede incorporar
  Walking y Running al primer ticket del rig cuando el actor, la pose y el
  cultivo confirmado coinciden. El corredor conserva su propia admisión.
  Los controles rechazan una pose distinta, un cultivo perdido o desplazado
  y una solicitud cancelada. En un par corto NVIDIA, el primer rig pasó de
  8,37 a 3,97 s. El primer READY y el primer dibujo llegaron a 6,29 y
  6,33 s sin reintento, con el cuerpo 1 a edad cero. Los dos actores
  siguientes usaron la preparación habitual y Draw drenó al acabar el
  corte. Queda la oleada completa con esta versión.
  [Recibo](performance/native-mixed-crop-wave-terrain-20261130.json).

  En la pasada larga con el rig inicial, el primer Route26 volvió a
  empezar a edad cero sobre el cuerpo 1. La pérdida de Draw durante
  el golpe del rinoceronte dejó el reloj retenido a 3823,908 s. La
  reconstrucción agotó el plazo al esperar el ticket gráfico de escena
  del checkpoint, antes de la oferta y del primer cuadro del sustituto.
  La traza distingue esa espera de la comprobación previa de propietarios.
  La pasada instrumentada con la cola original midió 18,09 s hasta
  la disponibilidad de los propietarios. El ticket de escena esperó
  otros 6,11 s detrás de ocho trabajos y se resolvió 0,42 s después
  de salir de la cola. El sustituto presentó el cuerpo 14 con edad
  0,70 s en ambos fences. Hubo un solo impacto recuperado, 16 retiradas
  y `RaidEnded` a 4220,148 s. El cuadro 629 presentó la ausencia y
  ambos Draw drenaron.

  El ticket de escena del checkpoint pide ahora un turno en la cola
  nativa existente. Conserva el turno en curso y libera la prioridad
  al resolver o cancelar. Un timeout cancela el trabajo de ese ticket
  y conserva el plazo de 30 s. Pasan 132 controles, incluidos el
  orden de cola y la cancelación, ambos rojos en la base. En NVIDIA,
  con ocho trabajos pendientes en ambas pasadas, la espera del ticket
  bajó de 6,11 a 0,95 s y la admisión completa de 24,61 a 19,74 s.
  El sustituto presentó el cuerpo 14 con edad de golpe de 0,50 s en
  ambos fences. Las dos pasadas usaron el mismo guardado y cámara,
  con distintos instantes de pérdida. Otra pasada se detuvo antes
  de perder Draw porque el Host rechazó el reloj nativo de un animal.
  El mismo rechazo ya aparece en una captura anterior al cambio de
  prioridad. Queda por identificar qué comprobación lo dispara.

  En otro corte del guardado de Sabana, con 16 animales y 149 cultivos,
  la decoración regional fue el último dueño pendiente. La cola
  nativa le cede turnos cuando los demás dueños están listos y
  la admisión sigue exigiendo todos los recursos. En NVIDIA, dos
  cortes del mismo golpe situaron el primer ticket de escena a 19,17 y
  18,14 s. El sustituto certificó 11 programas en el cuadro 1 y, en
  el candidato, reanudó el reloj, confirmó un único impacto recuperado
  y drenó ambos Draw. Pasaron 359 controles y el build del Worker.
  [Recibo](performance/native-savanna-checkpoint-biome-admission-20261206.json).

  La pasada con prioridad llegó a `RaidEnded` a 4243,148 s, con
  16 retiradas, 61 golpes y un único impacto de `attack-9617`
  sobre `plant-5281` después del relevo. El cuadro 723 confirmó
  la ausencia de relojes de animales y los dos Draw drenaron.
  En esa pasada no se reprodujo el rechazo de reloj. Los 293
  controles de admisión, cola y Host pasan. El fin de incursión
  queda 23,00 s lógicos después de la pasada de la cola original.
  La medida de cola corresponde al arranque del sustituto.
  [Selector de colas de Chromium](https://github.com/chromium/chromium/blob/main/base/task/sequence_manager/task_queue_selector.cc#L155-L196).
  [Recibo](performance/native-mixed-crop-wave-terrain-20261130.json).
  [Contraste WASM y NVIDIA](performance/native-mixed-crop-wave-terrain-20261130.json).

  Un control del Host con WASM reprodujo el rechazo de reloj al
  cargar un uniforme de un animal ausente del cuadro. Draw conserva
  la subida y limita la admisión del reloj animal a los comandos
  sometidos y sus dependencias retenidas. El cuadro del control
  presenta la escena, conserva el valor subido y deja intacta la
  guarda si el dibujo llega a leer el reloj futuro. Pasan 295
  controles. La repetición física de la preimagen sin pérdida
  provocada llegó a 3910,258 s y se detuvo por el plazo de recursos
  de Hosted, con cero rechazos del reloj. La atribución del rechazo
  intermitente de la partida sigue abierta.
  La pasada con el cambio publicado completó la misma partida sin
  provocar una pérdida de Draw. Confirmó 16 retiradas, 61 golpes,
  `RaidEnded` a 4608,058 s, ausencia en el cuadro 1166 y drenaje.
  Hubo 54 recapturas y cero rechazos de reloj. Tampoco apareció una
  subida con un reloj futuro ajeno a los comandos dibujados, por lo
  que esa pasada verifica la finalización de la partida. La selección
  ampliada de pruebas de Host, cola, escena y oleadas pasa 370/370.
  [Recibos](performance/native-mixed-crop-wave-terrain-20261130.json).
- [ ] **A6-09 — Aceptación integrada real.** WASM/WebGPU con animales y
  trabajadores: obstáculos, tráfico, puertas, bloqueo síncrono de preparación
  de 500 ms, pausa/velocidad, acciones, guardado/restauración y device loss.
  Verificar mecánicas y determinismo; documentar/reproducir fallos heredados.

  En la cosecha de Desierto con dos trabajadores y un portón, se bloqueó
  el Worker de preparación durante 550,06 ms antes de grabar Carry16.
  El Draw independiente de NVIDIA sometió 16 dibujos del paquete Harvest
  todavía autorizado. Carry16 adquirió el mismo cuerpo y el portón a edad
  cero. Se entregó y abonó una sola caja, y Draw drenó. El control de CPU
  retiene READY durante 0,60 s de simulación y comprueba la pose terminal,
  la planta, la ausencia de caja y el saldo anterior hasta GO. Continúa
  luego con dos entregas del mismo trabajador contratado. La pasada física
  usa el perfil DEV y el reloj Hosted controlado desde la recarga de Task14.
  [Recibo del bloqueo y la entrega](performance/native-desert-gate-egress-carry-stall-20261201.json).

  La misma partida se abrió desde Continuar en NVIDIA con el reloj normal
  de Hosted y el HUD compacto. El perfil nativo salió del checkpoint de
  IndexedDB. Task14 solicitó a 14,50 s, adquirió a 14,75 s y presentó edad
  cero con la orientación guardada. El control de CPU también conserva
  la pose y las fases de ambos trabajadores al retimar READY 0,20 s.
  Con otro bloqueo de 550,05 ms, Draw presentó 16 veces el paquete de
  Harvest. La pausa del menú fijó los dos cuerpos y el portón a 29,75 s.
  El compañero cambió de WATCH a REST en ese mismo instante. Al reanudar,
  Carry16 mantuvo cuerpo, caja y ticket. La autoridad abonó 14 monedas una
  sola vez y Draw drenó.
  [Recibo desde Continuar y pausa](performance/native-desert-gate-egress-live-harvest-20261201.json).

  En el fin de jornada de Desierto, el control de CPU adquiere Carry16
  antes de los 300 s. Al cambiar de ×1 a ×5 y volver a ×1, dos avances de
  0,08 s reales suman 0,40 y 0,08 s al mismo programa y al portón. En
  NVIDIA, Continuar recargó la caja en marcha y el reloj Hosted presentó
  las tres tasas sin cambiar cuerpo, caja, corredor ni motor. La entrega
  abonó una sola vez las 11 monedas del guardado y Draw drenó. La prueba
  aplica los cambios por el canal normal de velocidad en una noche sin
  incursión. Quedan la campaña integrada y la aceptación de cadencia.
  [Recibo del cambio de velocidad](performance/native-desert-gate-egress-live-dusk-20261201.json).

  En una sola partida de Desierto 983 se recargó el guardado con el portón al
  33,33 %, se perdió Draw entre Home18 y Route26, y el sustituto dibujó al
  trabajador, al facóquero y al portón. Con el reloj real de Hosted en marcha,
  el Worker de preparación quedó bloqueado 550 ms mientras la hoja se abría.
  Draw hizo 17 envíos. El primero reutilizó el paquete activo y el siguiente
  pudo adoptar el que ya se había enviado antes del bloqueo. El reloj pasó de
  10,70 a 11,25 s dentro del horizonte de cada envío y el portón conservó la
  curva adquirida. Tras pausar por el canal normal, otro bloqueo de 550,10 ms
  dejó 17 envíos con los tres recursos fijos a t=11,40. La reanudación terminó
  con Home19, cuatro golpes al centro, regreso a Idle y drenaje. Los 32
  intervalos interiores superaron 16,67 ms, con un máximo de 33,50 ms entre
  inicios de envío. La prueba cubre esta huida diurna y la pérdida explícita
  de Draw. La validación general de A6-09 queda abierta.
  [Recibo de la huida mixta con bloqueo](performance/native-desert-mixed-opening-stall-20261201.json).

  La aceleración nocturna de Game rige en los tramos sin incursión. Desde
  Continuar en Gran Cañón 712, NVIDIA presentó al trabajador de Home18 a ×5
  antes de `RaidSpawned` y a ×1 junto al facóquero. La solicitud de activar y
  desactivar la aceleración durante la incursión conservó ×1 y ambos cuerpos.
  El permiso directo volvió a ×5 en `RaidEnded` y el cuadro 136 presentó la
  ausencia del facóquero con esa tasa. Se confirmaron dos impactos y drenaje.
  El control de CPU también exige que los tramos de avance y los reanclajes
  directos coincidan con los dos hechos del diario.
  [Recibo del reloj de la incursión nocturna](performance/native-canyon-mixed-night-rate-20261201.json).
- [ ] **A6-10 — Costes estructurales.** Medir separadamente planificación,
  validación, contactos, preparación, dibujo CPU y GPU, comparando locomoción sin
  eventos con cambios estructurales. Los contadores nativos son evidencia
  parcial, no una medida integrada de rendimiento.
- [ ] **A6-11 — Activación y retirada de duplicados.** Activar clases validadas en
  producto y retirar planners/ejecutores/guardas JS redundantes; conservar solo
  excepciones justificadas y auditar los puntos anteriores antes de cerrar A6.
  La compilación WebGPU puede seleccionar el perfil nativo para partidas nuevas.
  El selector de Sabana llegó al primer riego pagado con el HUD compacto, con
  Task14 y Action15 en el mismo cuerpo y drenaje en NVIDIA. La opción queda
  explícita mientras se comprueban los demás recorridos y la activación por defecto.
  [Configuración y alcance](native-cold-worker-admission-20261126.md#selección-del-perfil-en-la-compilación-webgpu).

## Evidencia y siguiente avance

- [Objetivo y orden obligatorio](MIGRATION-OBJECTIVE.md).
- [Arquitectura, incrementos y límites](intent-route-architecture-correction-20261108.md).
- `.cache/native-residency-regression.tap`: 311 aprobadas sin skips.
- `.cache/native-residency-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-props-regression.tap`: 330 aprobadas sin skips.
- `.cache/native-props-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-props-legacy-recipe.tap`: 74 aprobadas sin skips.
- `.cache/native-terrain-regression.tap`: 344 aprobadas sin skips.
- `.cache/native-terrain-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-terrain-legacy-recipe.tap`: 74 aprobadas sin skips.
- `.cache/native-gates-regression.tap`: 355 aprobadas sin skips.
- `.cache/native-gates-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-gates-legacy-recipe.tap`: 74 aprobadas sin skips.
- `.cache/native-gate-sweep-regression.tap`: 367 aprobadas sin skips.
- `.cache/native-gate-sweep-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-gate-sweep-legacy-recipe.tap`: 74 aprobadas sin skips.
- `.cache/native-gate-waits-regression.tap`: 375 aprobadas sin skips.
- `.cache/native-gate-waits-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-gate-waits-legacy-recipe.tap`: 74 aprobadas sin skips.
- `.cache/native-gpu-fence-regression.tap`: 382 aprobadas sin skips.
- [Tres recibos GPU reales](performance/native-control-gpu-fence-20261109.json).
- `.cache/native-gate-transactions-regression.tap`: 397 aprobadas sin skips.
- `.cache/native-gate-transactions-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-gate-transactions-legacy-recipe.tap`: 74 aprobadas sin skips.
- [Transacción de motor y rechazo tras cambio de cuerpo](performance/native-gate-transactions-20261109.json).
- `.cache/native-gate-objects-regression.tap`: 419 aprobadas sin skips.
- `.cache/native-gate-objects-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-gate-objects-legacy-recipe.tap`: 74 aprobadas sin skips.
- [Certificados de objetos y rechazo tras obstáculo nuevo](performance/native-gate-objects-20261109.json).
- `.cache/native-gate-multiwaits-regression.tap`: 432 aprobadas sin skips.
- `.cache/native-gate-multiwaits-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-gate-multiwaits-legacy-recipe.tap`: 74 aprobadas sin skips.
- [Tres replays GPU de espera intermedia y reanudación](performance/native-gate-multiwaits-20261109.json).
- `.cache/native-gate-mechanism-regression.tap`: 446 aprobadas sin skips (incluye 9 nuevas de mecanismo y 5 de render antes separadas).
- `.cache/native-gate-mechanism-legacy-stream-geometry.tap`: 39 aprobadas sin skips.
- `.cache/native-gate-mechanism-legacy-recipe.tap`: 74 aprobadas sin skips.
- Incremento previo de e-R2: `.cache/native-gate-crossings-regression.tap`, 462 aprobadas sin skips, incluidas 16 de admisión/reservas. `.cache/native-gate-crossings-legacy-stream-geometry.tap` (39) y `.cache/native-gate-crossings-legacy-recipe.tap` (74), también aprobadas sin skips. Aún no cerraba e-R2 ni acreditaba personajes/GPU.
- Incremento de suspensión/reanudación de e-R2: `.cache/native-gate-resume-regression.tap`, 474 aprobadas sin skips, incluidas 12 de sufijos/offsets. `.cache/native-gate-resume-legacy-stream-geometry.tap` (39) y `.cache/native-gate-resume-legacy-recipe.tap` (74), también aprobadas sin skips. En ese incremento quedaba pendiente la composición con cierre en curso.
- Cierre de e-R2: `.cache/native-gate-e-r2-regression.tap`, 479 aprobadas sin skips; `.cache/native-gate-e-r2-legacy-stream-geometry.tap` (39) y `.cache/native-gate-e-r2-legacy-recipe.tap` (74), aprobadas sin skips. [Registro de aceptación nativa](performance/native-gate-crossing-resume-20261109.json); se reproduce con `tests/spatial-native-gate-route-acceptance.test.js`.
- Cierre de f-R1: `.cache/native-causal-clock-regression.tap`, 493 aprobadas sin skips; `.cache/native-causal-clock-legacy-stream-geometry.tap` (39) y `.cache/native-causal-clock-legacy-recipe.tap` (74), aprobadas sin skips. [Aceptación WASM/WebGPU del reloj causal](performance/native-causal-clock-20261109.json), reproducible en `/tests/browser/native-causal-clock.html`; diagnóstico, no personajes.
- Avance parcial de f-R2: `.cache/native-barrier-quiescence-regression.tap`, 517 aprobadas sin skips; `.cache/native-barrier-quiescence-legacy-stream-geometry.tap` (39) y `.cache/native-barrier-quiescence-legacy-recipe.tap` (74), aprobadas sin skips. [Una barrera WASM/WebGPU con preparación bloqueada](performance/native-barrier-mutation-20261109.json), reproducible en `/tests/browser/native-barrier-mutation.html`. No cierra f-R2 ni acredita personajes/recursos nuevos.
- Cierre de f-R2: `.cache/native-world-mutations-regression.tap`, 536 aprobadas sin skips; `.cache/native-world-mutations-legacy-stream-geometry.tap` (39) y `.cache/native-world-mutations-legacy-recipe.tap` (74), aprobadas sin skips. [Seis mutaciones WASM/WebGPU](performance/native-world-mutations-20261109.json), reproducibles en `/tests/browser/native-world-mutations.html`. No son aceptación gráfica de recursos nuevos/personajes.
- [Mecanismo nativo y mallas reales WebGPU](performance/native-gate-mechanism-20261109.json) · [captura](performance/native-gate-mechanism-20261109.png).

Quedan **2 de los 6 subpuntos de A6-04**: e y f (parciales).
Dentro de su desglose fijo quedan **3 de 8**: e-R1/e-R2/f-R1/f-R2/f-R3 cerrados; e-R3/e-R4/f-R4 pendientes.
Los **11 puntos principales de A6** siguen abiertos; son niveles distintos,
no dos cantidades que deban sumarse.

Próximo trabajo de A6-04: puertas móviles (A6-04.e) y coordinación de efecto;
en paralelo de dependencias de diseño,
siguen pendientes la integración de entidades/fases/consecuencias (A6-01/02) y
la coordinación temporal con dibujo (A6-06). No se declara completa la suite
general ni la aceptación real A–F.

Avance parcial f-R4 (13 de noviembre): [propuesta y consumo del delta gráfico real](f-r4-prepared-terrain-delta-20261113.md). El mismo surface/dispositivo conserva los buffers del chunk sin cambios; no reconstruye otra escena en este ensayo. Preparación bloqueada 500,7 ms con 15 dibujos estacionarios antes del efecto. Permanecen la regeneración nativa dentro del hold (39,9 ms), el fallback tras frame obsoleto y la integración/aceptación con personajes autónomos. Sin cambios en los recuentos de cierre.

Avance parcial f-R4: [commit nativo de la adición preparada](f-r4-native-prepared-commit-20261113.md). Reutiliza receta, rasters y sectores tras revalidar perfil/grafo; proyección desde buffers propios sin regeneración. Readmisión medida: 1,6 ms tras drenaje frente a 39,9 ms anteriores, con el mismo surface. Paridad canónica de seis biomas/seis perfiles y 902 pruebas aprobadas. No cierra otras familias, el rechazo de frames ni la integración/aceptación con personajes autónomos.

Avance parcial f-R4: [continuación de un rechazo nativo preparado sobre los mismos recursos](f-r4-frame-continuation-20261113.md), con patrones contrastados en fuentes de Babylon/Three. Dos rechazos reales en tránsito, Workers de producto y mismo dispositivo/propietario, 93 buffers compartidos y uploads retenidos usados sin reenvío. Cierre/drenaje y 914 pruebas aprobados. No cierra la autoridad normal, todos los casos de recuperación ni la aceptación con locomoción; recuentos sin cambios.

Avance parcial f-R4: [retención de terreno en revisiones de props](f-r4-unchanged-terrain-20261113.md), contrastada con fuentes de Three/Godot. Eliminación/restauración nativa real conserva geometría, material, máscara y los cuatro buffers de terreno en los chunks afectados, con el mismo dispositivo, sin errores GPU y con drenaje al cerrar. Props todavía se preparan por chunk y su commit/proyección nativa tarda 14–18 ms en el ensayo; quedan esas familias, autoridad normal y aceptación de locomoción. No cambian los cierres.

Avance parcial f-R4: [instalación nativa de props preparados](f-r4-native-prepared-props-20261113.md), contrastada con Detour/Godot. Supresión/restauración protegida conservan rasters/sectores/candidatos antes del hold y los instalan en el orden canónico. En el harness GPU, commit/proyección baja de 14,2/18,2 ms a 0,9/1,3 ms, sin recetas nuevas durante commit y conservando terreno/dispositivo. Quedan reutilización gráfica de instancias, terreno y otras familias, autoridad normal y aceptación; no cambian los cierres.

Avance parcial f-R4: [retención de slots de props](f-r4-retained-biome-slots-20261113.md), con patrones consultados en el código de Three/Godot. La admisión conjunta valida grupos nuevos y conservados antes del commit; rollback/retirada afectan solo a los lotes sustituidos. En GPU real se conservan 6/16 meshes y sus buffers; preparación de props pasa de 278/785 ms a 11/170 ms en el fixture. Quedan streams dentro de slots modificados, terreno, otras familias, autoridad normal y aceptación. No cambian los cierres.


Continuación parcial f-R4, 14 de noviembre: [Carry nativo y parámetros de ruta como datos](f-r4-native-carry-20261114.md). Caja de nueve piezas y cuerpo comparten fases C++, conservan rig/geometrías y admiten Walk ↔ Carry antes del relevo. GPU real: 15 dibujos durante 500 ms, cero fábricas en el primer render y drenaje al cerrar. La preparación de un relevo baja de 22 a 12 pipelines al retirar constantes de ruta del shader; quedan 213 buffers y 108 pares de bind groups/layouts, sin aceptación de reutilización completa. Siguen pendientes productor/ejecución ordinarios, Idle/puerta/acción, consecuencias e integración A–F/B/C. No cambian los cierres.


Continuación parcial f-R4, 14 de noviembre: [materiales de la variante nativa utilizada](f-r4-native-selected-materials-20261114.md). El binder y la admisión conservan fuentes CPU y clips ocultos al preparar el relevo. Carry en GPU real reduce 213 a 90 buffers, 108 a 48 pares de bind groups/layouts y 12 a tres pipelines; primer render sin creaciones, geometrías y drenaje conservados. Quedan tres sombras idénticas recreadas y el resto del presupuesto, además de fases/ejecución ordinarias y aceptación integrada. Se documenta el patrón de material fuente de Three para la siguiente corrección; ningún cierre cambia.


Continuación parcial f-R4, 14 de noviembre: [sombras por material fuente](f-r4-native-shadow-source-20261114.md). Se adapta el código real de Three 253fa7ad al parche r180 existente: identidad/versión/listener del material fuente y ChainMap por longitud. El relevo Carry equivalente pasa de tres a cero shaders/pipelines nuevos, manteniendo primer render sin creaciones, nueve piezas, dibujo durante bloqueo y drenaje. Permanecen 90 buffers y 48 pares de bind groups/layouts nuevos, fases y autoridad ordinarias e integración A–F/B/C; no cambian los cierres.


Continuación parcial f-R4, 14 de noviembre: [Idle durante esperas nativas](f-r4-native-idle-20261114.md). El selector de la misma malla consume Idle/Run/Walk del reloj C++ finito; Carry conserva su fase y caja en el hold. El relevo retiene los clips ya admitidos para reutilizar programas. La prueba GPU de una espera nativa registra cuatro dibujos detenidos y once posteriores durante 500 ms, sin cambios CPU y sin shaders/pipelines nuevos al relevar. Falta conectar el dibujo de la hoja de puerta al mismo estado nativo, además de fases/acciones y autoridad ordinarias e integración A–F/B/C. No cambia ningún cierre.


Continuación parcial f-R4, 14 de noviembre: [comandos retenidos antes del commit físico](f-r4-prepared-world-commands-20261114.md). La captura C++ copia los motores de las puertas reservadas; Settlements y el roster admiten el grupo con los tickets existentes. Malla/atributos conservados, giro GPU y entrada con tiempo consumido. Walk/Idle y Carry mantienen 15 dibujos durante 500 ms, primer render sin fábricas y relevo sin shaders/pipelines nuevos. Retiro gráfico del actor conserva la hoja y su selección; no prueba el retiro lógico C++ ni el motor sin intenciones. Siguen pendientes propuestas/commit del motor con recursos preparados, productor/ejecutor ordinarios y aceptación A-F/B/C; no cambian los cierres.

### Continuación 2026-11-14: motor preparado sin actor

[motor de puerta preparado e independiente del actor](f-r4-prepared-gate-motor-20261114.md). La propuesta C++ captura recursos antes de quiescencia/commit y publica el marcador común. La puerta usa ese marcador y el reloj causal directo, sin retener la asignación. Walk/Idle y Carry prueban cierre con cero trabajadores durante otro bloqueo confirmado de 500 ms, geometría conservada y primer render sin fábricas. El ejecutor causal admite un conjunto vacío coherente sin saltarse pausa. Siguen abiertos retirada lógica preparada, feed ordinario de rutas, consecuencias y aceptación A/B/C; no se añade ningún cierre.

### Continuación 2026-11-14: comandos retenidos

[comandos retenidos antes del commit físico](f-r4-prepared-world-commands-20261114.md). El consumidor prepara uploads y retiene comandos/versiones antes del efecto; quiescencia exige ese candidato a cada miembro del cohort y el marcador exacto lo adopta sin otro turno del preparador. Walk/Idle y Carry prueban commit e imagen nueva dentro de un bloqueo de 1.500 ms, 45 dibujos y geometría/pipelines conservados. Se separan las texturas CPU retenidas con sus mips/vistas. Productor ordinario, otras mutaciones, nuevas asignaciones y retirada lógica preparada siguen pendientes; ningún padre A6 ni e-R3/e-R4/f-R4 se cierra.
