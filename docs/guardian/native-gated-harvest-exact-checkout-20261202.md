# Harvest15 en un checkout limpio de Windows

Se ensayó `6e45d4ccb2668b04204a0cbee2a547764a78b7a0` en un checkout
separado, Edge con NVIDIA Turing y Wild Engine WASM (`wildEngineThreads=0`).
El [arnés](../../tools/guardian/audit-staged-harvest-recovery.mjs) usa una sesión
de navegador desechable. Sus inyecciones de QA congelan el reloj de Hosted
durante el arranque, solicitan una publicación sin avance después de adquirir
los recursos y avanzan en pasos de 50 ms. No cambian ningún ejecutor del juego.
El fixture de QA es el checkpoint previo de Desierto con Harvest15 y dos
portones, `.cache/gated-harvest-action/acquired.json` (entrada local,
SHA-256 `5eec424feb5b75dd3f9f1cc3ba63ec3443c17dd7e4d994801396eefb6fb1c1fd`).

Antes de `6e45d4ccb`, `core.autocrlf=true` convertía los 18 `mapping.json` de
los paquetes de personajes. El cargador cancelaba la partida por tamaño
incorrecto. Se preservaron los bytes con `.gitattributes`, sin tocar ni los
archivos de recursos ni los límites de tamaño y hash. La regresión comprobó
tamaño y SHA-256 de 36 archivos de metadatos (`webp` y `bc7`, nueve paquetes).
Un `checkout-index` nuevo con `core.autocrlf=true` reprodujo los 18 mappings
exactos después del cambio. Pasaron 52 pruebas dirigidas.

## Resultado y límite

- El [recibo de éxito](performance/native-gated-harvest-exact-checkout-20261202.json)
  registra la pérdida del Worker tras el sello compartido y antes de su aviso:
  ticket de avance 84, secuencia 16, `elapsed=19.44999999999992`. Hosted y la
  ventana confirman el mismo corte; el primer Harvest de la nueva época dibuja
  el mismo actor `900011`, cuerpo `1` y edad gráfica cero, en el tiempo del
  corte. La caja `crate-1000004` se recoge y entrega una vez, se abona `14/1`
  una vez y Draw confirma el drenaje de la época de reemplazo. El recibo
  también conserva dos avisos HTTP 404 de consola sin URL identificada.
- En otro pase, ticket 80 y secuencia 15 en el mismo tiempo de simulación,
  Hosted publicó el corte 15 y la ventana confirmó secuencia 15, pero no
  inició el reemplazo (`saveAvailable:false` al final). Ese pase fue anterior
  a la instrumentación de la decisión de la ventana; no demuestra cuál fue la
  condición que rechazó el corte. El arnés actual registra la recepción y la
  decisión por separado. El siguiente bloqueo es reproducir y explicar esa
  divergencia sin relajar las guardas del reemplazo.

No se mide cadencia ni se califican la pérdida silenciosa integral u otras
familias. No cierra A6-04.e-R3, A6-04.e-R4 ni A6-04.f-R4.

## Reproducción y descarte certificado

En `0b4291695`, la traza relacionó el corte 15 (ticket 80, mismo `elapsed`)
con el comando `tutorialCommand:update` ID 16: Hosted lo recibió antes del
fallo y todavía tenía un comando en cola, sin trabajo activo ni chunks
pendientes. La ventana hizo coincidir secuencia y tiempo, pero rechazó el
corte por ese ID pendiente.

`e388e74bd` conserva la guarda: después de sellar un avance recuperado del
búfer compartido, Hosted retira y rechaza los comandos de ventana que siguen
en su cola sin un primer despacho y adjunta sus IDs al corte. La ventana
exige coincidencia exacta del conjunto pendiente y la prueba previa de
secuencia y tiempo. Un comando que ya cruzó la frontera, una solicitud de
control o una petición aún en tránsito no se certifican. No se reenvía
ningún comando cancelado al Worker de reemplazo.

Referencia contrastada: [CPython 3.13.0, `process.py`, `process_result_item`](https://github.com/python/cpython/blob/v3.13.0/Lib/concurrent/futures/process.py),
que resuelve trabajo pendiente por ID de recibo, no por inferencia a partir
de una cola no observada. Aquí el recibo certifica el descarte anterior al
primer despacho y se exige además el corte de autoridad exacto. Pasaron
147 pruebas dirigidas, incluidas las de recibo ausente, ajeno, duplicado,
de control y con tiempo incorrecto.

### Confirmación física del descarte

El [recibo de tres ejecuciones](performance/native-gated-harvest-certified-discard-20261202.json)
confirma en Edge/NVIDIA Turing dos pérdidas con error (`e388e74bd`, ticket 80,
secuencia 15, descarte ID 16) y una silenciosa (`d7ed9db20`, ticket 84,
secuencia 16, descartes 17–19). En la última el Worker se cierra tras el
sello y sin avisar; el supervisor notifica que dejó de responder. En las tres,
el conjunto descartado es el conjunto exacto pendiente en la ventana.
El reemplazo dibuja al trabajador `900011`, cuerpo `1`, con edad gráfica cero
en el tiempo sellado; cada ejecución confirma una recogida, una entrega de
`crate-1000004`, un abono de `14/1` y drenaje de Draw. Los tiempos posteriores
de recogida/entrega no son iguales entre pases: no es una prueba de paridad
temporal ni de cadencia. Se conservaron los avisos 404 observados.

Para reproducir la pérdida silenciosa, añadir `silent` a los tres argumentos
del arnés. El servidor QA usa el puerto local que Vite anuncia y permite
seleccionar otro si el predeterminado está ocupado.
`A6-04.e-R3`, `A6-04.e-R4` y `A6-04.f-R4` siguen abiertos.

### Control sin sello: el guardado se conserva, Draw se adelanta al corte recuperable

En [`7946edbdf`, Edge/NVIDIA Turing](performance/native-gated-harvest-unsealed-draw-20261202.json), el
modo `unstamped` deja 38.232 bytes serializados en el slot, con sello cero, y
detiene la autoridad antes de su aviso. Hosted no certifica corte; la ventana
conserva secuencia 15 y `elapsed=19.39999999999992`, no adopta consecuencias
nuevas ni inicia reemplazo. El diálogo permite volver al menú. El guardado de
QA (primario y copia) conserva exactamente el mismo SHA-256 después de volver.

El control completo **falla**: antes de escribir el resultado, el canal directo
ya publicó tres incrementos de reloj de la autoridad. Draw llegó a
`19.44999999999992`, tiempo del avance 16 rechazado por Hosted, y mostró edad de
Harvest `0.04999999701976776` antes de drenar. El tiempo provenía de ejecución
nativa, no de extrapolación de JS. El arnés mantiene la aserción que detecta
el desfase. Para repetirlo, añadir `unstamped`
a los tres argumentos del arnés en un checkout limpio.

Siguiente bloqueo: coordinar el permiso de dibujo del canal directo con un
corte recuperable sin convertir el FIFO de recursos en dueño del reloj y sin
retener publicaciones necesarias para resolver mutaciones que esperan a Draw.
La secuencia local de Draw y la secuencia de resultados de autoridad no son
intercambiables. No hay cambios en producción ni cierres de IDs en este pase.

### Resultado antes del reloj en avances ordinarios

En `aa3aa87b8`, un `advance` síncrono con slot compartido retiene solo los
permisos del reloj hasta publicar el resultado. Se mantienen en orden, sin
reenumerarlos. Si el avance falla antes de publicar, no los libera. Los cambios
de intención, las dependencias con Draw y los recorridos asíncronos conservan
el flujo directo anterior; esta corrección no afirma cubrir sus cortes. El
FIFO de recursos no concede tiempo, y Wild Engine sigue siendo su único autor.
Como referencia se contrastó [Redis 7.2.4, `src/multi.c`](https://github.com/redis/redis/blob/7.2.4/src/multi.c),
`queueMultiCommand` y `discardTransaction`: separar cola privada, publicación y
descarte. Aquí se retienen permisos, no se cambia ni se revierte la simulación.

Pasaron 174 pruebas dirigidas. El [recibo de los tres controles](performance/native-gated-harvest-plain-clock-boundary-20261202.json)
en Edge/NVIDIA Turing confirma que, sin sello, Draw drenó en `19.39999999999992`
y edad gráfica cero: no mostró los 50 ms rechazados. El menú mantuvo el
guardado idéntico. Con sello, las pérdidas explícita y silenciosa recuperaron
el mismo cuerpo y terminaron con una sola entrega, un abono de 14 y drenaje.

Sigue pendiente calificar la frontera cuando un avance cede para una mutación
y Draw debe responder antes del resultado, además de la cadencia. No se cierran
`A6-04.e-R3`, `A6-04.e-R4` ni `A6-04.f-R4`.

### Confirmación de Draw retenida en Harvest15 → Carry16

En `c36c6b5e3`, el modo `mutation` del arnés retiene el acuse del relevo
después de `GPUQueue.onSubmittedWorkDone()`. En [Edge/NVIDIA
Turing](performance/native-gated-harvest-held-consequence-20261202.json), el
acuse estuvo retenido 503,13 ms. Durante la espera, la ventana todavía no
había confirmado la recogida. El hold 2 acusó la preparación del ticket 3;
la liberación y el primer dibujo de Carry compartieron el ticket adquirido 4
y el cuerpo 1. Hubo una sola recogida, una sola entrega, un abono de `14/1`
y drenaje de Draw.

La instrumentación no observó ningún `advance` cuyo resultado fuera una
promesa en este recorrido. El relevo utiliza producción asíncrona, pero no
es el caso en que el propio `advance` espera a Draw. El siguiente control es
un avance de cierre de portón desatendido (`unattendedGateMotors`), con el
acuse retenido dentro del avance y el resultado correlacionado por secuencia.
No es una medición de cadencia ni cierra IDs.

### Cierre desatendido dentro de un `advance` abierto

El [control `gate`](performance/native-unattended-gate-held-advance-20261202.json)
pasó en Edge/NVIDIA Turing sobre el checkout limpio `7f47b4324`. Se usó
`.cache/enclosure-closing-public.save.json`, con el trabajador en casa y el
portón `structure-7` abierto a dos tercios. El export local no incluía
`wildEngineWorldVersion`; el arnés añadió solo esa etiqueta en memoria para
la carga desechable, sin editar el archivo ni el checkpoint nativo.

El avance de autoridad 15 esperaba antes del hold 1. Después de drenar la
cola GPU, el arnés retuvo el acuse **515,59 ms**: Hosted siguió en el tiempo
guardado y con la misma apertura; no había envío del motor. El acuse permitió
liberar el ticket 1 y Draw presentó el motor a `274.79999999998427` s. Solo
después regresó el mismo avance 15, a `274.8499999999842` s. La autoridad
confirmó apertura cero y Draw drenó. La secuencia de dibujo 30 no es la
secuencia de autoridad 15.

Esto valida espera y progreso, no recuperación ante pérdida de autoridad
dentro del avance. No mide cadencia ni cierra IDs.

### Pérdida de autoridad tras el primer dibujo del motor

El [contraste `gate-loss` / `gate`](performance/native-unattended-gate-authority-loss-20261202.json)
pasó en Edge/NVIDIA Turing sobre `70caf75db`. En `gate-loss` la autoridad
recibe y valida el acuse del primer dibujo del motor (ticket 1, secuencia de
Draw 32) y falla antes de devolver el avance 16. Hosted no emite un corte
recuperable y la ventana permanece en la última secuencia confirmada, 15,
sin iniciar un reemplazo. Draw drena en `274.79999999998427` s, sin avanzar
el reloj; se ofrece volver al menú, y el guardado de QA conserva los bytes
del primario y la copia. El control `gate` sin fallo adquiere, cierra y drena.

Se prueba la caída de **autoridad**, no la de Draw, y la vuelta al menú. No
se mide cadencia ni se cierran IDs.

### Continuar por el menú público después de la pérdida

El [control `gate-resume`](performance/native-unattended-gate-public-continue-20261202.json)
pasó en Edge/NVIDIA Turing sobre `28604446e`. Tras la pérdida y el drenaje,
el primario y la copia conservaron su huella. El arnés pulsó el botón de
Continuar del menú y seleccionó la ranura de QA publicada por la aplicación;
no llamó a `startGame` para recargar. La autoridad nueva abrió en
`274.79999999998427` s con el portón a dos tercios y `worker-21` / `person-20`
en casa. El primer envío del motor ocurrió al mismo tiempo guardado, con
otra época de autoridad. El número local volvió a ser `1`: no es el ticket
anterior, ya que su identidad incluye la época.

La autoridad nueva confirmó apertura cero y Draw drenó en esa misma época,
sin repetir el fallo. Pasaron 109 pruebas dirigidas; el recibo conserva dos
avisos 404 de consola.

### Mismas consecuencias, tiempos distintos hasta el final de la incursión

El [contraste en Edge/NVIDIA Turing](performance/native-unattended-gate-raid-parity-20261202.json)
ensayó ambos recorridos sobre `2e4e3e02e` con el mismo guardado y `QA_GATE_RAID=1`.
Hubo un nacimiento, los mismos dos impactos y retirada, desaparición de Draw
y drenaje. En ambos recorridos quedaron 560 HP, los mismos dos cultivos, el
mismo trabajador en casa, el portón cerrado y el libro mayor intacto.

El nacimiento (`370.50227023610705` s) y los límites de la aproximación nativa
coinciden. La primera diferencia en referencias preparadas es Strike27: su marca es
`409.75181618884545` s en el control y a `408.8018161888463` s tras Continuar.
Los impactos y la retirada se adelantan 1,10 s y `RaidEnded`, 1,15 s. El
comparador conserva el fallo temporal. Los recibos anteriores denominaban
«admisión» a esa marca, pero no observaron el reloj adquirido directamente.
No se atribuye el desfase a la restauración: falta
repetir el control sin fallo y trazar solicitud, READY, admisión y envío del
primer ataque para distinguir variabilidad de preparación de un efecto de la
recarga. Pasaron siete casos del comparador. No califica cadencia ni cierra
`A6-04.e-R3`, `A6-04.e-R4` o `A6-04.f-R4`.

Con `QA_GATE_RAID=1`, el arnés registra `strike-stage` al despachar, solicitar
recursos, recibir READY y devolver el resultado de admisión. Conserva tiempo
de simulación, tiempo absoluto, secuencia y frontera disponible en cada etapa;
`raid-draw` identifica la primera presentación. Estas observaciones no alteran
el orden de admisión. `QA_CHECK_OVERLAYS=1` comprueba los módulos generados sin
abrir el navegador.

`QA_GATE_FIRST_STRIKE=1` permite terminar el diagnóstico después del primer
Strike27. Exige un dibujo real que coincida con la referencia preparada del
recibo nativo y con el reloj de ejecución adquirido, conserva las cuatro
etapas de esa solicitud y después drena Draw.
Es compatible con `gate` y `gate-resume`; no sustituye la pasada completa de
`QA_GATE_RAID=1` para comparar las consecuencias finales.

La [segunda pasada sin fallo](performance/native-unattended-gate-raid-control-repeat-20261202.json)
repitió revisión, fixture, nacimiento, límites de aproximación y consecuencias.
La referencia preparada de Strike27 marcó `409.8018161888454` s frente a `409.75181618884545` s
en el primer control (+50 ms). El primer impacto se retrasó 100 ms y el
segundo y la retirada, 150 ms. Ambas pasadas drenaron Draw. Hay variación
temporal sin recarga; este contraste no explica por sí solo el adelanto de
950 ms visto tras Continuar. Falta localizar la diferencia entre despacho,
READY y admisión con las trazas enfocadas, sin ejecutar las pasadas GPU en paralelo.

La primera traza enfocada sin fallo llegó a Strike27, pero la verificación
agotó el plazo: confundía el ticket 4 preparado (`408.7018161888464` s) que
retiene Draw con el ticket 5 adquirido (`410.0018161888452` s). En esa pasada
la autoridad recibió READY a `409.75181618884545` s: desde el despacho avanzó
1,05 s hasta READY y 0,25 s más hasta adquirir. La correlación corregida
usa el recibo de ambas fronteras y el reloj `executionEpoch` de Draw, además
de la identidad del actor y su solicitud. El comparador informa las dos
marcas por separado cuando la captura contiene ambas. No se ha medido aún
esa descomposición tras Continuar.

El [control enfocado con la correlación corregida](performance/native-unattended-gate-first-strike-control-20261202.json)
pasó en Edge/NVIDIA Turing sobre `2e4e3e02e`. Conserva la misma llegada
nativa de Route26 (`407.7271180465143` s). Strike27 se preparó a `408.55181618884654` s
(ticket 4), recibió READY a `409.4518161888457` s y se adquirió a
`409.7018161888455` s (ticket 5). Draw presentó al mismo tiempo adquirido y
drenó. En este control, preparación → READY consumió 0,90 s de simulación
(2.154 ms reales) y READY → adquisición, 0,25 s de simulación. Frente a la
traza anterior sin fallo, la adquisición se adelantó 0,30 s: 0,15 s en el
despacho y otros 0,15 s entre preparación y READY. Esto no mide cadencia ni
atribuye el desfase observado a la recarga. Queda contrastar la traza tras
Continuar, que debe observar por separado ambas fronteras.

El [par enfocado](performance/native-unattended-gate-first-strike-pair-20261202.json)
terminó en serie sobre `2e4e3e02e`, con el mismo fixture y NVIDIA Turing.
Ambas aproximaciones terminan a `407.7271180465143` s. Tras Continuar el
despacho ocurre a `409.75181618884545` s frente a `408.55181618884654` s.
Preparación → READY baja de 0,90 a 0,85 s de simulación y READY → adquisición
sube de 0,25 a 0,30 s: la suma permanece en 1,15 s. Draw presenta al reloj
adquirido en ambas pasadas y ambos consumidores drenan.

En este par los 1,20 s de diferencia aparecen antes de solicitar recursos,
no durante READY. El signo tampoco coincide con el par anterior. El
siguiente control debe trazar la llegada nativa efectiva, el primer despertar
del productor y la disponibilidad de los dueños de publicación y recursos
hasta el despacho. El fin nominal de la aproximación no prueba cuándo quedó
habilitado el productor. No se califica cadencia ni se cierra ningún ID.

Para discriminar esas esperas, `QA_STRIKE_WAKE=1` junto con
`QA_GATE_FIRST_STRIKE=1` registra la primera lectura nativa con `arrived`, su
`executedThrough` y las razones que devuelve el productor antes de despachar:
una producción todavía activa, espera de presentación, quiescencia, dueño no
disponible, terreno no disponible o ausencia de solicitud elegible. La
primera lectura observada se distingue del fin nominal de la ruta. El arnés
no añade consultas WASM ni modifica el reloj o las condiciones de admisión.

### La llegada del control sigue el reloj adquirido de Route26

En el [control con traza de disponibilidad](performance/native-unattended-gate-strike-arrival-control-20261202.json)
(`2e4e3e02e`, Edge/NVIDIA Turing), la referencia preparada de Route26 va de
`370.5518161888811` a `407.7271180465143` s, pero Draw acredita el inicio
adquirido a `372.7518161888791` s. Al trasladar la duración de la referencia
a ese inicio, el fin calculado es `409.9271180465123` s. La primera lectura
nativa con `arrived` fue 14,70 ms después. El productor despachó Strike27
10 ms de simulación más tarde, sin observar una condición de bloqueo entre
ambas marcas. Draw acreditó el reloj del ataque y drenó.

En este control, el aparente hueco de más de dos segundos antes de Strike27
provenía principalmente de comparar con el fin **preparado**, no de un
despertar tardío tras `arrived`. Falta comparar con el mismo test tras
Continuar para localizar qué desplaza el inicio adquirido de Route26 o su
llegada efectiva. No cambia producción ni califica paridad o cadencia.

El [par con llegada observada](performance/native-unattended-gate-strike-arrival-pair-20261202.json)
completó ambos recorridos hasta el primer ataque con Draw drenado. Las
referencias preparadas de Route26 coinciden. Tras Continuar el inicio
adquirido pasa de `372.7518161888791` a `372.2018161888796` s. La primera
lectura `arrived` y el despacho de Strike27 también se adelantan 0,55 s;
entre ambos siguen transcurriendo 10 ms de simulación. Strike27 se adquiere
0,60 s antes: a los 0,55 s de Route26 se suman 50 ms menos hasta READY.
Esto localiza la diferencia de este par en la adquisición de Route26, no
en un bloqueo del productor tras llegar. No demuestra que la recarga cause
la diferencia. Queda medir despacho, READY y adquisición de Route26, y
contrastar luego impactos y cadencia sin cambiar sus guardas.

`QA_GATE_FIRST_ROUTE=1` reduce ese diagnóstico al primer Route26 hacia el
centro. Se ejecuta en modo `gate` o `gate-resume`, en lugar de
`QA_GATE_FIRST_STRIKE` o `QA_GATE_RAID`. Registra despacho, propuesta,
READY y resultado de admisión. Exige que el primer dibujo conserve la
referencia preparada del recibo nativo y use el reloj adquirido. Luego
drena Draw; no verifica el resto de la incursión.

El [par de Route26 en NVIDIA](performance/native-unattended-gate-first-route-pair-20261202.json)
pasó en serie sobre `2e4e3e02e`. Conservó actor, cuerpo, origen, destino y
duración preparada. Tras Continuar, el despacho ocurrió 40 ms antes; de
propuesta a READY transcurrieron 1,70 s frente a 1,85 s en el control, y de
READY a adquisición, 0,05 s frente a 0,20 s. Así, la adquisición se
adelantó 340 ms de simulación y el primer dibujo coincidió con ella en ambas
pasadas. El comparador conserva las diferencias de reloj y exige el mismo
fixture y fuente, así como un drenaje que cubra el dibujo.

Los intervalos reales de preparación → READY fueron 4.185 y 4.631 ms;
de READY a resultado solo difirieron en 16 ms reales pese a los 150 ms de
diferencia simulada del tramo READY → adquisición. El siguiente contraste
debe separar espera de publicación, preparación de recursos y oportunidad
de mutación, y correlacionar sus marcas con los pasos ejecutados. Este par
no prueba que la recarga cause el adelanto ni cambia los criterios de cierre.

El modo `QA_GATE_FIRST_ROUTE=1` también registra las fases de Surface
(entrada, publicación disponible, recursos del actor listos y paquete
retenido) y de admisión (solicitud y acuse de oportunidad, y acuse de
quiescencia). Exige las siete marcas para la misma frontera **preparada**
que conserva el primer dibujo. Surface registra su secuencia y tiempo de
publicación; las marcas del fence registran el tiempo de la autoridad. No
se restan ambos relojes como si fueran equivalentes: para comparar la
duración real entre dueños se usa `performance.timeOrigin + performance.now()`.

El [par por fases](performance/native-unattended-gate-route-phases-pair-20261202.json)
pasó en Edge/NVIDIA Turing sobre `2e4e3e02e`. En cada pasada las siete marcas
corresponden a su frontera preparada; ambos primeros dibujos usaron el reloj
adquirido y drenaron. La publicación tardó 5–6 ms, los recursos del actor
2,74–2,83 s y la preparación del paquete otros 1,47–1,63 s reales. La
oportunidad tardó unos 23 ms y su continuación hasta el acuse de quiescencia
unos 517–521 ms. Son intervalos entre marcas, no tiempos exclusivos de GPU.

Tras Continuar, preparación → READY duró solo 1,20 ms reales menos y
READY → resultado, 4,92 ms reales menos. En cambio, se publicaron 28 avances
hasta READY y ninguno entre READY y el resultado, frente a 35 y cinco en el
control. A 50 ms por avance, son 600 ms menos de simulación durante la
espera. El despacho tras Continuar empezó 40 ms más tarde, por lo que la
adquisición terminó 560 ms antes. El próximo control debe registrar las
solicitudes de pasos del arnés junto con su recepción y despacho en Hosted
para distinguir el ritmo de muestreo de una demora del producto. No se
atribuye el desfase a la recarga ni se califica cadencia o paridad temporal.

El mismo modo enfocado registra ahora el ID de cada solicitud de paso de QA,
su recepción en Hosted, la captura en el reloj del runtime, el despacho a la
autoridad y el resultado. El comparador enlaza solicitud y recepción por ID,
y despacho y resultado por sesión y secuencia. Cuenta cada frontera en su
propia ventana: un paso puede cruzar READY y un despacho puede agrupar varios
pasos. La traza no cambia los 50 ms por solicitud ni la política de despacho.

Como contraste independiente, `QA_ROUTE_HOSTED_PACING=1` junto con
`QA_GATE_FIRST_ROUTE=1` desacopla el reloj de la consulta de estado del
navegador durante la aproximación inicial. Hosted muestrea 50 ms lógicos por
cada 100 ms de tiempo monótono y conserva sus reglas de captura y despacho.
Antes de esa ventana se mantienen los pasos manuales, incluidos los del
portón y el fallo. Al acreditar el primer Route26, el arnés congela el reloj
antes del drenaje. El comparador rechaza pares con fuentes de reloj distintas.
Este modo es de QA; no mide cadencia ni garantiza paridad temporal.

El [par con reloj por consultas del navegador](performance/native-unattended-gate-route-step-flow-20261202.json)
terminó sobre `2e4e3e02e` en NVIDIA Turing, con ambos primeros dibujos al
reloj adquirido y ambos drenajes. De preparación a READY, el control
recibió las 37 solicitudes, capturó 36 pasos y despachó y completó 22;
tras Continuar fueron 32 solicitudes recibidas, 31 pasos capturados y 31
despachados y completados. Entre READY y el resultado se completaron cero
avances frente a cinco. Son recuentos de eventos dentro de cada ventana,
no un balance de cola: puede haber pasos que crucen sus extremos.

Route26 se adquirió 740 ms de simulación más tarde tras Continuar, pese
a que preparación → READY fue 329 ms reales más rápida. El contraste
observa diferencias tanto en las solicitudes del arnés como entre captura
y despacho; no prueba qué condición retrasó al control. El siguiente par
usa el reloj independiente de Hosted para aislar el ritmo de solicitudes.

El comparador también informa el intervalo más largo entre la emisión de
un resultado de autoridad y el siguiente despacho, acotado por el resultado
de admisión de Route26. En el par con consultas, el control registró
2.193 ms y 19 pasos capturados en ese intervalo, frente a 492 ms y un paso
tras Continuar. Es una diferencia posterior a la emisión del resultado:
no demuestra que Hosted ya lo hubiese procesado ni que pudiera despachar
la cabecera de su cola. No se elimina ninguna guarda por este dato.

El [par con reloj independiente de Hosted](performance/native-unattended-gate-route-paced-pair-20261202.json)
terminó en NVIDIA Turing sobre `2e4e3e02e`. Ambas pasadas despacharon la
propuesta de Route26 al mismo tiempo lógico y capturaron 46 pasos antes de
READY, sin solicitudes de la página en esa ventana. Hosted despachó 45
pasos en el control y 46 tras Continuar. Entre READY y el resultado de
admisión despachó cero y cuatro respectivamente. La diferencia de 250 ms
simulados resulta de 50 ms hasta READY y 200 ms más hasta la adquisición;
el primer dibujo coincidió con el reloj adquirido y ambos Draw drenaron.

El resultado descarta que las consultas de página sean necesarias para
reproducir el desfase, no que la recarga lo cause. Los recuentos por ventana
no son balances de cola. El siguiente control debe distinguir espera del
resultado, cabecera de cola y bloqueo por los dueños de presentación o
terreno, tomando las marcas de Hosted donde decide el despacho. No se
califica cadencia ni se cierran IDs.

El arnés enfocado registra ahora la cabecera de la cola, el comando en curso,
los pasos pendientes y la recepción del resultado en el runtime de Hosted.
Cuando Hosted evalúa el despacho, la traza identifica la primera guarda que
lo impide, en el mismo orden y sin volver a evaluarla. Las marcas describen
decisiones observadas, no intervalos continuos de bloqueo. No se cambia la
política de despacho ni se añade instrumentación al código de producción.

El comparador separa las transiciones de guarda de las observaciones de
la cola con pasos pendientes. Para el hueco más largo, también enlaza el
resultado emitido con su recepción en Hosted por sesión y secuencia; no
imputa todo el hueco a la primera guarda que aparece en él. Las trazas
de una autoridad retirada no se mezclan con las del reemplazo.

El [par con guardas instrumentadas](performance/native-unattended-gate-route-guards-pair-20261202.json)
pasó en Edge/NVIDIA Turing sobre `2e4e3e02e`. El mayor hueco sin despacho
desde un resultado de autoridad hasta la admisión duró 1.570 ms en el control
y 1.606 ms tras Continuar, con 15 pasos capturados en cada uno. Hosted recibió
el resultado al inicio del hueco en 0,86 y 2,57 ms, respectivamente. La guarda
de presentación rechazó un `tutorialCommand` en el control y un `advance`
tras Continuar; en este último caso la traza sí registró pasos esperando en
la cola al rechazar el despacho. Esto identifica una condición observada, no
que se mantuviera durante todo el hueco. Route26 se adquirió 240 ms simulados
antes tras Continuar; ambos primeros dibujos usaron su reloj adquirido y
drenaron. No se midió cadencia.

El siguiente control debe distinguir los predicados internos de
`visualStream.blocked()` —saturación de cola, presión de candidato, reserva
del diario y estado del canal— en la misma llamada que devuelve el bloqueo,
sin volver a evaluarla ni relajarla. No se cierran IDs.

El modo enfocado de Route26 registra ahora el primer motivo efectivo de
`visualStream.blocked()` en cada cambio observado: negociación, fallo del
canal, umbral de cola, presión del candidato o saturación del diario. Incluye
los contadores de la cola cuando la guarda ya los consultó, el candidato y
la reserva del diario. Conserva el orden de cortocircuito y no vuelve a
llamar al predicado. El comparador filtra por sesión y conserva la última
observación al inicio de cada ventana junto con los cambios posteriores;
no interpreta ese muestreo como un intervalo continuo de bloqueo.

El [control con presión instrumentada](performance/native-unattended-gate-route-pressure-control-20261202.json)
pasó en Edge/NVIDIA Turing sobre `2e4e3e02e`. En la preparación de Route26
la guarda devolvió `candidate-pressure` con el checkpoint 1756 pendiente:
127 entradas del diario frente a su umbral de 128. El diario todavía no
estaba saturado; la cola tenía 90 publicaciones frente a su umbral de 128
y los bytes retenidos estaban por debajo de sus umbrales. Es la reserva de
una entrada del candidato, no el límite de la cola. Draw presentó al reloj
adquirido y drenó.

El [par completo](performance/native-unattended-gate-route-pressure-pair-20261202.json)
confirma `candidate-pressure` también tras Continuar: 127 de 128 entradas
con el candidato 1756 pendiente y 71 publicaciones en cola. En cada sesión,
la ventana de recepción tenía 32 publicaciones, y el último acuse de
adopción estaba por detrás del candidato aunque su recepción ya se había
registrado. Se capturaron 28 pasos en cada hueco hasta el resultado de
admisión. Ambos primeros dibujos usaron el reloj adquirido y drenaron.

El siguiente diagnóstico debe correlacionar por sesión y secuencia el
recibo del candidato en Surface, la retención de publicación de Route26,
la adopción o el aplazamiento del checkpoint y su ACK en Hosted. La traza
actual no identifica por sí sola qué parte del consumidor retrasó el ACK.
No se modifica la reserva, no se califica cadencia y no se cierran IDs.

El arnés enfocado registra ahora la recepción y adopción del candidato en
Surface, el envío del ACK (incluido el aplazamiento), su recepción en Hosted
y el inicio y la liberación de la retención de publicaciones. El comparador
enlaza los ACK por sesión y secuencia; las retenciones se correlacionan por
tiempo porque su secuencia indica la última publicación adoptada, no el
candidato. Una etapa ausente queda sin acreditar, no se interpreta como
un ACK perdido. No se altera el orden de los acuses ni las guardas.

El [par de adopción en NVIDIA](performance/native-unattended-gate-checkpoint-flow-pair-20261202.json)
ubicó la espera en dos fronteras distintas. En el control, al bloquearse
Hosted, el último recibo era 1754 y el candidato 1756 no entró en la ventana
de Surface hasta unos 130 ms después de liberar la retención de Route26.
La captura terminó sin acreditar la adopción ni el ACK de ese candidato.
Tras Continuar, el candidato 1691 llegó durante la retención y fue adoptado
4,21 s después de recibirse, unos 45 ms tras la liberación. Surface envió
el ACK sin aplazamiento unos 80 ms después de la adopción y Hosted lo
recibió 1,67 ms después. Ambos Draw drenaron. El transporte del ACK no
explica la espera observada tras Continuar.

La regresión de retención comprueba que el recibo no acredita adopción:
tanto el ACK de un checkpoint preparado como el de uno aplazado esperan
a que se adopte la publicación y termine su preparación. El siguiente
bloqueo es reducir la espera de preparación de Route26 o acotar la ventana
de retención, sin perder la frontera de adopción ni la reserva del diario.
No se mide cadencia ni se cierran IDs.

### Candidato de rig inicial retirado

El [contraste en NVIDIA Turing](performance/native-unattended-gate-initial-rig-candidate-20261202.json)
confirmó que `a45bd3e51` incluyó Walking y Running en el ticket inicial
del mismo facóquero tanto en el control como tras Continuar. El primer
dibujo de Route26 usó el reloj adquirido y Draw drenó en ambas pasadas.
Frente a la referencia anterior, la retención bajó de 5,33 a 4,76 s en el
control y subió de 4,89 a 5,44 s tras Continuar. La presión del candidato
apareció con 127 entradas del diario en ambos casos. Con una sola pasada
por modo y revisión no se atribuye el cambio de duración al rig.

Se revirtió el candidato en `f019af1e8`: no queda ningún cambio de
producción de este ensayo. El siguiente contraste debe identificar qué
trabajo del actor puede completarse antes de retener las publicaciones y
qué trabajo exige una frontera estable. Debe conservar la revalidación, el
ACK tras adopción y la reserva del diario. No se mide cadencia ni se
cierran IDs.

### Rig ordinario listo antes de retener Route26

`54bc95078` deja que el roster termine de admitir el rig, Walking y Running
por el camino ordinario mientras el pump sigue adoptando publicaciones. La
espera solo aplica al primer Route26 del centro en la incursión introductoria
de Desierto si su fuente visible coincide. La cancelación libera la prioridad
sin cancelar el rig ordinario. Antes del hold se comprueba de nuevo el mismo
actor y la fuente; soporte, variante de movimiento, captura y READY/GO
conservan su frontera. No se mueve el ACK ni se cambia el diario.

Consulta de implementación: Three.js 0.180.0,
`src/renderers/common/Renderer.js:844–964`, restaura el contexto de render
antes de esperar las promesas de compilación del backend. Se conservan la cola
de admisión del producto y la validación de tickets; se desplaza la espera del
rig ordinario, no la compilación de exactitud del paquete de Route26.

El [recibo comparativo](performance/native-unattended-gate-prehold-rig-pair-20261202.json)
usa el mismo fixture, NVIDIA Turing y WASM, y pasos de 50 ms cada 100 ms desde
Hosted (`QA_GATE_FIRST_ROUTE=1`, `QA_ROUTE_HOSTED_PACING=1`). En cuatro pasadas
(una por modo y revisión) se conservan actor, cuerpo, pose y blanco. En cada
pasada el primer Draw coincide con el reloj adquirido, y la época drena. Tras
la pérdida del avance, no se adoptó un checkpoint de ese avance incompleto;
Continuar cargó el guardado en una época nueva.

| Modo | Hold de referencia → candidato | Preparación hasta READY | Presión en candidato |
|---|---:|---:|---|
| Control | 5,33 → 2,35 s | 4,98 → 5,52 s | 127 entradas: el checkpoint 1821 ya estaba recibido al retener; el recibo no alcanza su ACK |
| Continuar | 4,89 → 2,09 s | 4,41 → 5,01 s | No observada: 1821 se adoptó y su ACK llegó a Hosted antes del hold |

El checkpoint 1756 sí se adoptó y confirmó antes de retener en ambas
pasadas candidatas. `8f7d63f0e` comprueba el orden de los hitos observados
de checkpoints incluso sin presión; la selección dirigida pasó 181 pruebas.
La reducción es de la ventana retenida, no de la admisión total ni una prueba
de paridad temporal o 60 FPS. Quedan la presión del control, la atribución
del coste restante del paquete. No se cierran IDs.

### Incursión completa con el rig preparado antes del hold

El [par de incursión completa](performance/native-unattended-gate-raid-prehold-rig-20261202.json)
ensayó `93c65f6e2` en NVIDIA con `QA_GATE_RAID=1`, usando pasos desde el
arnés de página (no el pacing independiente de Hosted del ensayo enfocado).
Control y Continuar terminan con dos impactos al centro, 560 HP, dos
cultivos vivos, el trabajador en casa, portón cerrado y libro mayor intacto.
Las cinco etapas de Draw conservan el actor 28 y el cuerpo 1. Draw drena en
la época correspondiente hasta después de la desaparición por retirada.
En la pasada con pérdida, Hosted rechazó el avance incompleto sin adoptar
su checkpoint y Continuar cargó el guardado en una época nueva.

El comparador estricto devuelve 1: el nacimiento y los tiempos preparados del
primer Route26 coinciden, pero su adquisición y primer Draw se adelantan
0,30 s tras Continuar. El primer impacto se adelanta 0,40 s y el fin de la
incursión 0,55 s. Esto confirma las consecuencias, no la paridad temporal ni
la causa de la diferencia. El siguiente ensayo separa tickets, frame previo,
captura y recibo del paquete con pacing independiente; no mide 60 FPS.

En el control enfocado de `54bc95078`, la presión de 127 entradas empezó
224 ms después de `packet-ready`, durante el fence. El arnés anterior
insertaba una pausa de 500 ms también en Route26: las marcas del mismo ticket
registran 513 ms de pausa inyectada en control y 501 ms tras Continuar. Esto
impide atribuir esa presión al coste natural de Route26. Para distinguirlos,
`QA_ROUTE_UNHELD_FENCE=1` suprime solo la pausa de QA en el fence del Route26
del centro; conserva la pausa del motor de puerta y el fence real de ambos.
El comparador no mezcla pasadas con distinta pausa configurada.

El [par con desglose y pausa de QA](performance/native-unattended-gate-route-packet-breakdown-20261202.json)
en `0987d6c6b` pasó en NVIDIA Turing. La espera de tickets fue de 1.404 ms
en control y 1.347 ms tras Continuar, de 1.545 y 1.487 ms de preparación de
paquete respectivamente. La espera del recibo de Draw fue de 88 y 87 ms. El
intervalo de tickets incluye cola, compilación y comprobaciones: no atribuye
todo ese tiempo al compilador. La pausa inyectada fue de 501 y 512 ms. En
este par no apareció presión dentro del hold, aun con la pausa; el primer
dibujo coincidió con el reloj adquirido y ambas épocas drenaron. El
contraste sin pausa de Route26 no es una medición de cadencia.

El [par sin pausa artificial de Route26](performance/native-unattended-gate-route-unheld-fence-20261202.json)
probó el mismo código de producción, fixture y pacing en `22e2bf54c`.
El motor de la puerta mantuvo la pausa inyectada; el fence real de Route26
tardó 12–13 ms en ambos modos. La retención fue de 1,82 s en control y 1,53 s
tras Continuar. Los tickets ocuparon 1,59 y 1,32 s; el primer Draw volvió a
coincidir con el reloj adquirido, y ambos drenaron. No apareció presión
durante la retención en estas dos pasadas. Esto no descarta presión con
otras cargas ni atribuye la observación anterior exclusivamente al arnés.
No se justifica cambiar el ACK ni la reserva del diario. Para aceptación
integrada queda validar pausa y velocidad durante el cruce mixto con ambos
personajes y comparar entradas equivalentes; el coste de los tickets queda
como trabajo de cadencia separado.
