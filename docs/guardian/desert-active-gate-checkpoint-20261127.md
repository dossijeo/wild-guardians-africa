# Guardado de la huida activa con portón en Desierto

El guardado público admite el corte de Desierto 983 con un trabajador sano en Home18 y un facóquero en aproximación al centro. En el corte a t=13,76, ambos relojes ya habían avanzado y Home aún reservaba el portón de zarzas `structure-1000000`. El checkpoint acredita el ID del portón y su apertura completa. La autoridad comprueba que el mecanismo nativo, su objetivo y la entidad guardada coincidan en ese instante.

La recarga restituye poses, fases, reserva del blanco y puntos restantes de Home. Crea una época y cuerpos nuevos. WASM vuelve a comprobar los segmentos, el paso por el portón instalado y la separación de corredores antes de adquirir la ruta. Home18 vuelve a acreditar el mismo portón. Home19 retira su cuerpo y el retorno civil enlaza la retirada de esa época. El incremento posterior añade un [guardado cuando el trabajador ya está refugiado](desert-sheltered-raid-checkpoint-20261127.md).

La primera prueba física reprodujo `Native task locomotion source unavailable`. El rig frío podía estar instalando Idle mientras terminaba la descarga de Walk. El control con el rig original fuerza ese orden. Home espera al dueño de Idle, solicita Walk a ese mismo rig y vuelve a verificar la fuente. Se conserva la comprobación estricta del clip, la entidad y el soporte.

## Recarga en NVIDIA

El envío 21, con GO4 a t=13,76, presentó ambos escalares a cero y el mismo portón con apertura 1. El envío 25 mostró ambos escalares en 0,29 s. Home19 retiró el cuerpo 1 a t=15,21. Los cuatro golpes confirmados dejaron 580, 560, 540 y 520 HP. La incursión terminó a t=62,25 y Farm23 adquirió el regreso por el mismo portón a t=65,51. `worker-900011` y `person-5` llegaron a Idle a t=72,96. Draw drenó sin errores.

El arnés comprueba posición y fases exactas en el origen. La comparación del yaw del trabajador admite una diferencia de hasta 1e−12 rad al adquirir Home. El primer contraste físico de la corrección conservó posiciones, fases y edades cero, y observó una diferencia de 3,89e−16 rad al recomputar la orientación del primer segmento.

Los recibos están en `E:/wild-guardians-qa/native-menu-20261126`. El guardado público de CPU `desert-gated-checkpoint.save.json` tiene SHA-256 `b7c02568f4c78ef87610bba734781ec0547a618a85f63e44e8796c60f6176025`. El recibo de la recarga `desert-gated-checkpoint-nvidia-final.json` tiene SHA-256 `fd61e2e58f9672d2520fc9565448b03f62d4b76ff287316f5efce9d830a8a3ad`. La recarga por el Hosted Worker usó las opciones del archivo, sin banderas DEV adicionales. La partida fuente sí se inició con el perfil mixto de calificación. La receta local del arnés está en `.cache/make-desert-gated-checkpoint-audit.mjs`.

## Regresión

```powershell
node --test tests/native-desert-gated-flight-checkpoint.test.js
```

El control usa una partida y navegación reales, ambas conexiones a la autoridad, WASM y un Draw con cola determinista. Rechaza cambios de apertura o identidad en el archivo, conserva poses y apertura mientras READY está retenido y comprueba el primer paquete con los dos relojes y el motor. Verifica Home19, cuatro golpes y el regreso del mismo trabajador a Idle con saldo, salud y contrato intactos.

La selección de vuelo, restauración de Home, portones, checkpoints y roster pasó 198 pruebas de 11 archivos. El build de producción con WebGPU Worker y Draw remoto terminó en 48,64 s. Los recibos son `desert-gated-checkpoint-impact.tap` y `desert-gated-checkpoint-product.log`.

Se compararon imports y exports de ambos WASM con `046498edf`. Los SHA-256 del standalone y pthread son `f97c238492afa9f87216d5a62bce1a98c266d7394f33942e04c1a309372567fd` y `6b859dbd62dee4f04adb07e568eccbfdf92e0b2482e87b2924b43a503f865b40`.

## Guardado durante la apertura de Home18

El guardado público también admite el corte con Home18 y la aproximación al centro ya adquiridos mientras el portón de Home sigue abriéndose. El formato de vuelo v3 conserva la apertura, el tramo restante del motor de WASM y si el trabajador espera ante la hoja. La recarga prepara un Home18 nuevo y coteja su curva y su espera con el archivo antes de adquirirlo. Mientras ese READY sigue retenido, el guardado permanece inhabilitado. Los formatos v1 y v2 conservan su compatibilidad.

La prueba `a public raid flight checkpoint preserves a Home18 crossing while its gate is opening` de `tests/native-mixed-center-ruin.test.js` guarda mediante la API pública a t=10,65 con la hoja al 33,33 %. Rechaza un archivo con la hora de apertura adulterada. Tras recargar, confirma la misma apertura y que su curva llega a 1 a t=11,05. El trabajador termina la huida, el facóquero aplica cuatro golpes al centro y el trabajador vuelve a Idle con el mismo libro mayor. El control de CPU usa Game, WASM y el Host remoto con una cola GPU determinista.

En NVIDIA Turing, la recarga del archivo acreditó el portón y las dos edades cero en el envío 98, con t=10,65. El envío 101 llevó ambas edades a 0,30 s y la hoja llegó a 1 a t=11,05. Home19 retiró el cuerpo a t=13,90. Los cuatro golpes dejaron 520 HP y `worker-900011` volvió a Idle a t=72,25, con el mismo contrato y saldo. Draw drenó. El primer intento, con los recursos conectados al mostrarse la primera escena, agotó la preparación de Home18. La pasada positiva esperó a que la cola de admisión inicial quedara vacía antes de conectar los recursos, con el reloj suspendido. [Recibos y alcance](performance/native-desert-opening-home-flight-checkpoint-20261201.json).

## Pérdida de Draw antes del GO de Home18 en la recarga

Con el archivo v3 al 33,33 %, el arnés de Edge retuvo el READY del ticket 1 de Home18 y destruyó el dispositivo de Draw. El ticket quedó sin adquirir. El primer envío del sustituto presentó la escena detenida a t=10,65 con la misma hoja y las mismas poses, antes de adjuntar el canal de recursos. El sustituto preparó Home18 con el ticket 3 y la aproximación al centro con el ticket 5. El envío 33 presentó ambas edades en cero. La hoja completó su apertura a t=11,05. Hubo cuatro golpes, un regreso a Idle y drenaje del sustituto. [Recibo y comprobaciones](performance/native-desert-opening-home-flight-checkpoint-20261201.json).

En CPU, `cold Draw loss before Home18 GO preserves the saved opening gate` comprueba el rechazo del paquete anterior, el dibujo requerido para liberar la recuperación y que la curva del ticket nuevo coincide con la original. Los dos controles de apertura pasaron. La regresión ampliada del cambio de persistencia anterior pasó 69 de 69.

## Pérdida de Draw con Home18 adquirido y Route26 pendiente

En la recarga de Edge, Home18 adquirió el ticket 2, cuerpo 1 y asignación 5. Con el reloj a t=10,65, el arnés publicó Home18, retuvo el READY de Route26 (ticket 3) y destruyó Draw. El primer envío del sustituto conservó el ticket 2 y su motor, sin que el facóquero hubiera adquirido una ruta. El facóquero adquirió el ticket 5 y ambos relojes se presentaron juntos en el cuadro 3. La hoja mantuvo su apertura completa a t=11,05. Hubo cuatro golpes, regreso a Idle y drenaje del sustituto. La primera pasada del arnés se detuvo antes de la pérdida porque, con el reloj suspendido, faltó la publicación de Home18. [Recibo y comprobaciones](performance/native-desert-opening-home-flight-checkpoint-20261201.json).

En CPU, `cold Draw loss before Route26 GO preserves the saved opening gate` permite dos pasos de 0,05 s con el READY retenido. El portón sigue abriendo y el facóquero conserva su estado. El sustituto acredita la edad de Home18 y del motor a partir del instante de pérdida, conserva la curva completa y adquiere un ticket nuevo solo para el facóquero.

El mismo recorrido continuó con dos bloqueos síncronos del Worker de preparación, primero con el portón abriéndose y luego tras pausar la partida. Se usaron el reloj normal del Hosted Worker y los recursos ya adquiridos por el sustituto. La receta local `.cache/make-mixed-opening-stall.mjs` extiende el arnés de pérdida anterior y reutiliza `tests/browser/fixtures/webgpu-preparation-stall-worker.js`. Cada envío se cruza con la hora de envío del paquete y con los tres relojes escritos en Draw. [Recibo de los dos bloqueos](performance/native-desert-mixed-opening-stall-20261201.json).

## Desconexión silenciosa antes de Home19

Desde el mismo archivo v3, Edge cerró el `MessagePort` directo dentro de Draw al recibir el fence 3, con Home18 y Route26 ya dibujados. Home19 había preparado el ticket 5 para el cuerpo 1. La última muestra de NVIDIA conservó ambos cuerpos y el portón en el paquete 121 a t=13,95, su último límite causal. Game llegó a publicar t=16,90 con el trabajador todavía en `native-home`. El plazo del fence venció, se canceló el ticket 5 y se rechazó adjuntar otro Draw a esa autoridad. El puerto independiente de recursos confirmó el drenaje del Draw anterior.

En la primera ejecución, el siguiente despacho de Hosted sustituyó la causa del fallo por `Worker command not admitted: failed`. Un control de cliente y runtime reproduce el orden con la autoridad entre dos comandos. El despacho conserva ahora el primer error, `Native mutation fence timed out`, y se detiene. La regresión con Game, WASM y cola GPU determinista también comprueba que la espera vencida mantiene el consumidor anterior registrado como no drenado e impide retirar el cuerpo o publicar un snapshot nuevo. [Recibos](performance/native-desert-silent-home19-20261201.json).

Después de drenar el Draw anterior, Edge volvió a cargar ese archivo en una autoridad nueva. El cuadro 87 presentó las dos edades en cero con la hoja al 33,33 %. El portón terminó de abrirse a t=11,05. La nueva autoridad confirmó Home19 a t=13,90, cuatro golpes distintos que dejaron 520 HP y el regreso de `worker-900011` a Idle a t=68,80. Se conservaron la persona, el contrato y el libro mayor. El Draw nuevo también drenó. Este recorrido acredita la recuperación desde el archivo público tras el corte.

El [guardado después de Stop24 y antes de Home18](raid-flight-pending-home-checkpoint-20261127.md) usa un corte diferente.
