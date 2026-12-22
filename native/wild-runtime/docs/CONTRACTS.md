# Contratos para los siguientes lotes

## Sesión y presentación

El componente aislado `SessionClock` recibe el tiempo activo sin recortar desde el propietario de sesión. Su método `frame` designa una iteración del propietario, independiente del dibujo. Antes de cambiar velocidad o pausa se contabiliza el intervalo anterior. Solo se reserva un envío cada vez. Se priorizan órdenes y se limita el avance a 0,15 s. El mínimo de 0,032 s es tiempo de simulación, a diferencia del umbral real del cliente anterior. Validar la cadencia antes de conectarlo.

Confirmar con `completeAdvance` solo el intervalo de entrada consumido. No inferirlo automáticamente de la diferencia de reloj del mundo. Una respuesta parcial devuelve el resto al acumulador y exige resolver la causa antes de reanudar. Ante resultado desconocido, no reenviar una orden con posible efecto económico.

- Separar la vida de la sesión de la ventana y de `WorldRenderer`. La sesión recibe órdenes con identidad y conserva un único orden de ejecución. La simulación nunca consulta la disponibilidad de texturas, poses visuales o voz.
- Publicar dos estados coherentes recientes para interpolar. Mantener por separado resultados y eventos con secuencia. Si se usan diferencias, reconstruir el estado completo antes de publicarlo.
- Antes de retirar el reloj actual, comparar la misma secuencia a tiempos simulados iguales con dibujo normal, lento, sin modelos y sin renderer. Comparar decisiones, eventos, reloj, cuota, saldo y checkpoint. Medir por separado la deriva de tiempo real durante un atasco visual sin pausa.
- Los datos de física y contacto necesarios para el juego se validan en la autoridad. Un fallo cosmético de paleta o audio se comunica a la presentación y no invalida una orden confirmada.

## Tutorial a integrar

Reutilizar la autoridad de Beta 3. No duplicar reglas en el HUD.

- Al crear cada instancia, incluida una reanudación, enviar una sola vez `tutorialStart` con `seen` de perfil. Mantener el progreso de partida del snapshot separado de los registros de perfil. Conservar `presentation`, `value` y `profileRecords` de la respuesta.
- Para cerrar, enviar `tutorialCommand` con `action=dismiss`, `messageId`, variante, indicador de acción automática y narración vigente. Una respuesta falsa conserva la lectura. Actualizar con `update` y registrar la presentación con `present`. El salto solo se ofrece si la autoridad indica `canSkip`.
- Distinguir pausa de guía, contratación, pausa manual y desenlace. La pausa de interacción debe ser reversible y no cancelar otra pausa. La guía puede pedir `tutorialGuideTarget` para centro, planta o magia. No inferir el objetivo a partir del texto.
- El perfil visto y el avance se confirman por acciones válidas. Aceptar la contratación usa `hire`, selección y coste reales. Ante rechazo se conserva el equipo elegido. Al reabrir, comprobar paso, saldo y ausencia de doble cobro.

## Sonido

El componente aislado `TutorialPresentation` recibe publicaciones ordenadas. Identifica la lectura por mensaje, variante e idioma. El reproductor recibe la generación de `beginVoice` y notifica el final con esa misma generación. Al responder la autoridad, `resolved` libera el ticket sin anticipar el avance. En el índice de voces, la ausencia de variante se representa como `default`. El comando dirigido a la autoridad conserva el valor original.

- Seleccionar voz por identidad de lectura, variante e idioma. Una nueva notificación del mismo estado no reinicia un clip. Si se confirma antes del final, interrumpir una sola vez e ignorar señales tardías del clip viejo.
- El texto y el gesto manual funcionan sin sonido. El fin de voz puede solicitar el cierre automático de esa lectura si sigue vigente. La autoridad no espera a un decodificador y puede ejecutarse sin audio.
- Comprobar ES y EN desde introducción, construcción, primera siembra, contratación temprana y mensaje siguiente hasta guardar y reabrir. Repetir con rechazo, pausa, salida al menú y sin dispositivo. Comprobar también reanudación del ambiente y límites de voces simultáneas.

## Componentes disponibles desde 11c

El adaptador acepta el campo tutorial en start con enabled=true, seen e idioma language (es o en). Sin ese campo mantiene la partida anterior. tutorialPresent, tutorialUpdate y tutorialDismiss operan en la autoridad. La respuesta tutorial incluye presentation, profileRecords y value. Guardar los registros devueltos en cada respuesta antes de sustituirlos por los de la siguiente.

El panel recibe una lectura confirmada y devuelve un ticket al solicitar cierre. El reproductor carga WAV en un único hilo auxiliar. Su estado ended estima el vaciado con dos períodos de margen del dispositivo. En el control SDL dummy se verificaron interrupción, suspensión y final natural. No acredita sonido físico ni autoriza un cambio de estado del juego.

## Integración opcional de la guía

Con WG_NATIVE_TUTORIAL=1, el cliente lee tutorial-profile.json del perfil y solicita el tutorial en start. Si el perfil está dañado, conserva el archivo y desactiva su escritura durante la sesión. La copia de partida sigue conservando el progreso de la simulación por separado. El archivo de perfil presupone un único escritor.

El retrato usa el modelo del guardián y mezcla sus animaciones Idle, Float y Mantle_Breeze en un ciclo de doce segundos. Se dibuja sobre el mundo en una región propia, sin introducir una entidad en la simulación. El panel sigue admitiendo lectura y avance si falta el retrato. La orden tutorialSkip requiere una introducción activa y permiso canSkip. La consulta tutorialGuide devuelve el destino que confirma la autoridad para el primer centro o la primera siembra. Se hace al seleccionar la herramienta y se descarta al cambiar de selección o de sesión. El resultado solo modifica la vista. Una consulta comparte el canal de órdenes y puede retrasar un envío mientras está en curso. El motor nunca espera a que el modelo, la cámara o el gesto estén listos.

El guardián deja el retrato mientras vuela hasta el objetivo, y apunta con el brazo más cercano. Cada articulación rota alrededor de su pivote y arrastra a las siguientes. El conversor conserva los ejes y los centros en la pose de enlace. El cálculo usa 852 480 bytes adicionales de matrices en CPU mientras reside el modelo. El vórtice genera tres espirales y 96 motas en una llamada de dibujo mediante índices de vértice, sin transferir partículas por cuadro. El narrador proporciona el gesto y, con WILD_GUARDIAN_FACE_BANK, la expresión a partir de una misma observación de audio. El retrato y el vuelo usan la posición de reproducción de la voz vigente. Cada cuadro empieza con expresión neutra. El movimiento reducido inhibe la muestra.

El cargador valida el banco WGF contra el modelo de guardián en memoria y transfiere los desplazamientos a un búfer de GPU de solo lectura junto con los demás recursos. Después libera los bytes de origen. El shader del tutorial aplica los pesos activos a posición y normal en espacio local antes de la transformación por huesos. Los hechizos conservan su propio dibujo sin esa deformación. Si falta el banco o no se valida, se conserva la animación corporal.

La guía recibe una publicación por respuesta. La UI guarda una sola solicitud de cierre mientras termina una orden y vuelve a comprobar la identidad antes de enviarla. El cierre automático solo se solicita si la voz termina con una lectura visible de una página. En varias páginas se requiere continuar manualmente. El audio sigue a la lectura confirmada y no autoriza compras, avances ni guardados.

Al plantar por primera vez, el adaptador solicita la línea de contratación antes de abrir la modal. El campo hiringNarration solo conserva la narración confirmada durante la pausa. El panel de contratación tiene prioridad y la confirmación interrumpe esa voz. Una contratación rechazada no reinicia el audio previamente interrumpido.

La lectura de archivos de voz se ejecuta en segundo plano. La apertura y el cierre del stream SDL, el encolado de muestras y la escritura atómica del perfil aún pueden bloquear la ventana. Faltan mediciones con hardware de audio y pruebas de perfiles simultáneos.

## Ambiente de partida

WorldView solicita la preparación del audio en una tarea independiente al entrar. La publicación del mundo y las órdenes siguen su curso aunque falle la carga o el dispositivo. La salida SDL abre en pausa, con PCM estéreo de 44,1 kHz. Una retrollamada mezcla en bloques de hasta 512 muestras por canal. Las ganancias se publican de forma atómica. Al cerrar se destruye el stream antes de liberar las muestras.

Se comparten los archivos de aves y noche con el jardín. Viento e insectos completan las capas comunes. Solo se carga río en Gran Río y Gran Cañón, o costa en Manglares. La transición entre día y noche ocurre a los 300 s del reloj de partida, con suavizado exponencial de 80 ms. La pausa de juego reduce las ganancias al 25 %, la suspensión del dispositivo las interrumpe y el fin de sesión las desvanece. El control de efectos gobierna la mezcla.

El punto de escucha es el objetivo de cámara. Se muestrea en el centro de celdas de 4 m usando los datos espaciales del terreno al generarlo. Una celda sumergida tiene distancia cero. Fuera de la tabla o con datos inválidos no se añade agua. La tabla es estática durante la sesión. No necesita leer texturas ni consultar al motor en el hilo de audio.

## Entrega entre hilos

Una vista completa reciente puede reemplazar a otra para representar poses, terreno, cámara y valores de HUD. Si el lector salta secuencias, necesita actualizar objetos e invalidar la interpolación obsoleta. Procesar por separado y en orden las pausas, los cambios de incursión, las respuestas de órdenes, los guardados, los mensajes del tutorial, los registros de perfil y los eventos de sonido. Un aviso emitido no acredita que el jugador lo haya visto. Una confirmación perdida al cerrar no autoriza a repetir una compra ni a avanzar otra vez.

SessionOwner conecta los dos componentes C++17 en pruebas de transporte. Ambos aceptan identificadores de sesión enteros positivos crecientes. VisualPublication publica una pareja inmutable anterior y actual. Un lector debe retener como máximo una pareja. El cierre deja disponible la última publicación y la nueva sesión invalida las anteriores. Antes de presentar, el lector comprueba la sesión de la pareja.

ResponseEffects exige secuencias consecutivas, omite actores y paletas y separa los efectos por respuesta. El límite por defecto es de 64 lotes y 4 MiB de contenido serializado, incluido el lote que espera confirmación del consumidor. Es un presupuesto de contenido, no de memoria total. Ante full, conservar la respuesta y reintentar únicamente su entrega local. Ante oversize, detener la entrega y comunicar el fallo al dueño, sin perder el resultado ni reenviar la orden. El consumidor confirma el lote tras procesarlo y la transición de sesión espera a que se vacíe la cola. Aún falta conectar esta política a LiveWorld.

## Confirmaciones del proceso

Una petición advance con requestId entero positivo y hasta un segundo solicita el consumo de entrada. El host contrasta el número de la orden antes de lanzar cualquier actualización del tutorial. Una pausa o un desenlace que impiden el envío devuelven advanceAck con cero. Si la autoridad certifica un consumo, el host devuelve advanceAck con requestId e inputSecondsConsumed. Sin ese dato devuelve advanceUnconfirmed. Un resultado desconocido requiere detener el avance y reconciliar la sesión. No se puede deducir del reloj del mundo ni repetir la orden. Las llamadas sin requestId mantienen el protocolo anterior que usa LiveWorld.

La versión de la autoridad se determina al empaquetar el motor desde WILD_ASSET_ROOT. El cambio de autoridad con recibos se ha probado como variante aislada del árbol web. La rama nativa por sí sola no activa esos recibos en versiones antiguas.

Para probar otra revisión, configurar CMake con WILD_LIVE_VALIDATION_SOURCE_ROOT apuntando a un árbol completo y distinto, con el mismo package-lock.json y sin otra instalación de dependencias. Compilar explícitamente el objetivo wild-live-validation. Produce validation-engine en el directorio de compilación, fuera del directorio de distribución. El manifiesto campaign.provenance.json registra las raíces y los hashes de game.js, simulation-authority.js, WASM, lock y bundle. No incorporar este directorio al paquete. Se debe comprobar el recibo en ejecución porque el selector de fuentes por sí solo no garantiza que la autoridad lo soporte.

La primera siembra conserva los eventos confirmados aunque la apertura de contratación produzca otra respuesta. La unión respeta el orden y elimina identidades repetidas. La cosecha automática omite el clic manual. Los sonidos de compra, recogida, traslado y venta usan los originales del banco de efectos. El clic se comparte con media. Se mantiene la mezcla de cuatro voces con supresión de repeticiones de la misma señal durante 180 ms.

## Propietario de sesión en pruebas

El hilo propietario construye SessionOwner con el transporte de una partida ya abierta. Llama a step con el tiempo transcurrido y procesa una sola petición simultánea. Si el motor confirma un avance parcial, el reloj conserva la parte pendiente y deja de sumar tiempo hasta que el propietario resuelva la pausa y llame a resumeBoundary. Para reanudar automáticamente tras un resto numérico se exige un recibo de la petición con consumo positivo y motivo explícito `loop-residue`. El resto debe ser positivo y como máximo 10⁻⁹ s. La respuesta debe confirmar que no hay pausas de simulación, contratación, incursión ni resultado. Si el reloj local está en pausa al llegar el recibo, se conserva el bloqueo hasta la reanudación explícita. Una orden interpuesta, un fallo o el cierre invalidan esa autorización diferida. Se acredita solo el consumo informado. El saldo pendiente se suma al siguiente intervalo sin volver a multiplicarlo por la velocidad. El render no decide cuándo avanzar. La prueba de proceso real cubre guardar y restaurar. La prueba de transporte simulado cubre también avances, colas llenas, identidad de hilo y cortes.

Al cerrar se deja de enviar. Mientras el estado sea Closing, el propietario debe seguir llamando a flush mientras el consumidor retira y confirma los lotes. La respuesta local precede a la cancelación explícita de un guardado aún en cola y al aviso final. Una solicitud en vuelo sin respuesta termina con resultado desconocido. Una respuesta no admisible conserva el texto para diagnóstico. El cierre del proceso SDL todavía puede esperar y debe mantenerse fuera del hilo de la ventana.

TutorialEffectsConsumer recibe el idioma y correlaciona el identificador de petición con el ticket y la acción de la lectura. El consumidor procesa cada lote en orden, persiste los registros de forma idempotente por sesión y secuencia, retira el resultado y confirma el lote tras completar también los demás efectos. Su proyección carece de acceso al transporte. El control de proceso comprueba respuestas reales ES/EN con registros persistidos y reabiertos en un perfil temporal.

## Hilo autónomo y cierre

SessionThread controla el transporte en un único hilo. Su buzón admite 16 órdenes de pausa, velocidad, guardado y reanudación. Los controles aún en el buzón al cerrar se cuentan como cancelados. Falta identificar cada cancelación individualmente. El llamador pide la parada, drena los efectos, comprueba el estado final y recoge el hilo. PausedCampaign usa requestDrainStop tras resolver el guardado pendiente. Desde esa petición ya no se admiten órdenes. Si el propietario ya había reservado una operación, termina de enviarla y espera su respuesta en el hilo de sesión antes de cerrar. La reserva se decide bajo el mismo mutex que la retirada. La serialización y el transporte se ejecutan sin ese mutex. requestStop sigue interrumpiendo el proceso y puede dejar una petición sin confirmar. Un fallo de transporte conserva el resultado incierto sin reenviar la operación.

Como último recurso durante la destrucción, cuando el consumidor ya no puede vaciar la cola porque está esperando al hilo, el productor puede añadir hasta tres lotes tras cerrar el transporte. Solo pueden ser una respuesta retenida, una cancelación y el aviso final. Cada lote sigue sujeto al límite individual. La reserva se reinicia al cambiar de sesión. El canal sobrevive al hilo y el consumidor sigue siendo responsable de confirmar lo pendiente. La aplicación todavía no usa SessionThread para conducir el juego.

## Efectos de la partida

El lector de WAV acepta hasta 16 solicitudes, lee bajo demanda y conserva hasta 16 MiB de caché. El máximo por clip es 4 MiB. La admisión no implica reproducción. El hilo de presentación procesa los resultados en orden, descarta los que superan 500 ms y entrega los demás a las cuatro voces disponibles. Abrir la salida y enviar PCM sigue siendo trabajo de presentación. Suspender o abandonar invalida las lecturas pendientes. Salir al menú conserva un lector inactivo, sin caché de esa partida. Al apagar la aplicación se espera su terminación antes de cerrar SDL.

## Órdenes identificadas

SessionOwner admite una orden pendiente además de la petición en curso. Los identificadores locales son enteros positivos crecientes y aparecen como cmd seguido de dos puntos y el número. El propietario reserva los avances y el arranque. Admite centro recomendado o manual, siembra, contratación inicial y adicional, muros, escudo, ataque, crecimiento, multiplicación, bendición, guardado y las acciones de presentar, actualizar, descartar y omitir el tutorial. La autoridad conserva la decisión sobre los efectos de la orden. El cierre distingue el resultado incierto de la petición enviada y la cancelación de la orden que aún esperaba. Solo se reintenta entregar el resultado local si el canal está lleno.

TutorialScheduler se prueba en el lado propietario, separado de la proyección del consumidor. Se elige una acción y se solicita su admisión en el mismo turno. El emisor síncrono debe rechazar solo cuando sepa que nada se ha enviado. Si lanza una excepción, la decisión queda incierta y se detiene el reintento. Los tickets sin enviar se cancelan al cambiar la lectura o perder el permiso de omisión. La proyección de lectura del propietario y la del consumidor de interfaz mantienen instancias distintas.

SessionThread admite órdenes con identidad únicamente en Running. La plaza de espera es compartida con el guardado anterior, aparte de la petición en curso. El método command devuelve false si la petición no se ha admitido. Tras una admisión hay que esperar al lote de resultado, incluida una posible cancelación. Las órdenes ya aceptadas se entregan en orden incluso con el canal lleno al cerrar. Las entradas de control del reloj siguen teniendo un contador de cancelación. SessionCommandAdapter empaqueta los campos correspondientes a cada acción compatible. La consulta tutorialGuide es de solo lectura y solo admite center o plant. El adaptador mantiene la época de GuideRequest junto a la identidad local. El propietario entrega la respuesta en un lote fiable sin sustituir el último estado visible ni propagar los efectos de la instantánea. El consumidor debe completar la solicitud con la misma identidad y descartar una época obsoleta. La espera puede acumular saldo de reloj y la respuesta no acredita un avance.

LiveWorld utiliza la misma validación de controles y los campos de la acción elegida, sin enviar los identificadores de SessionThread. Consume cada intento una vez. Los datos se copian al admitir la orden. Una entrada durante una operación ocupada no reemplaza la carga ni se vuelve a intentar con los valores del siguiente evento.

Los sonidos de impacto de bestia acompañan tanto el golpe como la incapacitación. La incapacitación añade un aviso de trabajador herido. Se agrupan sonidos iguales dentro del mismo lote. Si las cuatro voces están ocupadas, un efecto más prioritario puede interrumpir una voz inferior. El aviso también puede reemplazar otra voz de su misma prioridad. Las solicitudes en espera caducan a los 500 ms y liberan su sitio en ambas colas.

## Riego

WaterAudioProjection consume estados confirmados de una sesión y utiliza farmActivity y wateringActivity. Identifica a trabajador, tarea y planta. Emite can-start al entrar en la ventana de vertido, soil al cruzar el marcador dentro de esa ventana y can-stop al salir o interrumpirse. Un intervalo superior a 0,25 s o un retroceso rompe la continuidad. Al recuperar una tarea en curso se puede reanudar la regadera sin reproducir el contacto anterior.

El host entrega waterAudio cuando detecta transiciones, salvo en consultas de guía. LiveWorld lo procesa al recibir la respuesta confirmada. En la vía en pruebas, ResponseEffects conserva cada transición en orden y SessionOwner la excluye de las vistas reemplazables. Una presentación lenta no debe decidir qué acciones de juego se ejecutan.

WaterSound comparte siete WAV bajo demanda entre siembra, riego, cosecha y recogida. Un hilo lee los archivos y otro gestiona las voces. Se despiertan al cambiar las solicitudes o al terminar una lectura. El límite es de 32 actividades simultáneas. Cada familia usa su propia ventana de actividad por trabajador. La caché de PCM admite 4 MiB por clip y 8 MiB en total. Una lectura temporal y las colas de SDL pueden aumentar la memoria de proceso. Cada parada requiere los identificadores de trabajador, tarea y planta. Una pausa local retiene la identidad, cancela el contacto y permite reiniciar solo la regadera al volver. El contacto pendiente caduca a los 250 ms. Cerrar el mundo invalida la sesión sin esperar la lectura. Al salir de la aplicación se unen los hilos antes de cerrar SDL. Cada voz aplica el volumen de efectos y su ganancia base (0,35 para regadera y 0,16 para suelo). Se multiplica una sola vez por 1 / (1 + (distancia / 24)²). La distancia horizontal se toma entre el trabajador confirmado y el punto al que mira la cámara al recibir el evento. Al reanudar localmente se conserva el factor original de la regadera. El motor desconoce la cámara.

## Siembra

La proyección usa farmActivity sobre el estado confirmado y emite sowAudio con la identidad del trabajador, la tarea y la planta. Las marcas farm_sow y farm_seeds_drop solo se emiten al cruzar el instante correspondiente durante una observación continua de la misma siembra. Al pausar, retroceder o saltar más de 250 ms se corta la continuidad. Las consultas de guía carecen de efectos de audio. Los contactos de siembra y riego pasan por ResponseEffects y se excluyen de la vista reemplazable. LiveWorld entrega ambas listas al mismo reproductor SDL. La siembra usa ganancias de 0,35 y 0,12 con el mismo factor de distancia que el riego. La pausa descarta contactos pendientes y la reanudación no repite los emitidos. Finalizar la siembra conserva el riego aunque coincida el trabajador.

## Consulta del reloj y guía

SessionThread devuelve una copia del reloj en status(). El propietario la actualiza al cambiar de estado, al cerrar y aproximadamente cada 50 ms mientras itera. Comprobar clockAvailable, la fase y sampledAt. backlog excluye el avance reservado. La muestra sirve para observar la sesión y nunca autoriza reenvíos ni confirma consumo.

GuideEffectsConsumer recibe cada lote de su sesión antes del acuse compartido. Correlaciona la consulta con cmd:id y la herramienta vigente. Una respuesta obsoleta libera la consulta sin colocar al guardián. Una solicitud no admitida puede volver a ofrecerse. El cambio de sesión requiere otra instancia.

GuideTutorialEffectsConsumer coordina las dos entregas de la sesión en pruebas. El anfitrión mueve el lote de take() a adopt() una vez y obtiene los demás efectos mediante batch(). El consumidor rechaza otra entrega mientras exista una pendiente. Cada lote se aplica a la guía y después al tutorial. Si falla la escritura del perfil se conserva el lote para reintentar sin repetir la guía. Cuando devuelve ready, el anfitrión debe entregar los demás efectos, confirmar la cola y llamar a released con la misma sesión y secuencia. Las referencias a batch() caducan al liberarlo. Solo entonces acepta el lote siguiente.

## Reapertura local en pausa

restorePausedBoundary recibe segundos de simulación confirmados como pendientes por el propietario anterior. El nuevo propietario debe estar pausado y aún sin uso. Se admite una sola transferencia de un valor finito no negativo. SessionThread ofrece el mismo parámetro al arrancar. Se conservan por separado la pausa local y el bloqueo de la frontera. El anfitrión verifica la identidad del guardado y la resolución de la causa antes de llamar a resumeBoundary. El saldo no se multiplica por la velocidad. No se deduce del reloj visual ni se guarda automáticamente en la partida.

## Cosecha y recogida

Los proyectores de riego, siembra y cosecha comparten los índices de tareas y objetivos, creados a demanda para cada estado confirmado. harvestAudio publica la ventana contact-start a contact-stop y las marcas originales de recolección, arranque o recogida de caja. La recogida puede continuar durante el transporte. Los eventos de creación, caída y venta de caja mantienen sus propios sonidos. ResponseEffects conserva los contactos de cosecha, SessionOwner los excluye de las vistas visuales. LiveWorld entrega los tres contactos a SDL. Cosechar y arrancar usan ganancia base de 0,35. Recoger una caja que está en el suelo usa 0,25. Una caja creada directamente en brazos del trabajador no genera otra recogida.

## Planificación del tutorial en el hilo de sesión

Al construir TutorialScheduler con el consumidor de efectos, ambos comparten sesión, lectura y flujo. El planificador selecciona y admite una orden. El consumidor registra una vez la solicitud aceptada y resuelve el ticket al aplicar el lote. El anfitrión llama a complete con la identidad de la orden aplicada, sin aportar otra proyección. Un resultado sin confirmar, una consulta ajena o un intento fallido de guardar el perfil no autorizan la finalización. Los avances temporales pertenecen al propietario de sesión. El modo independiente conserva la planificación anterior.

## Arranque y entrega en pruebas

openCampaignSession abre LivePipe en el hilo de sesión. El dueño envía start una sola vez. Las órdenes y los cambios de reloj se admiten a partir de Running, con el reloj inicialmente en pausa. La primera respuesta tiene secuencia 1 e identidad start. Los identificadores cmd:N son independientes de la secuencia de efectos. Una respuesta de rechazo queda en el canal de efectos y el hilo informa del error sin publicar una vista inicial.

La presentación conserva un único lote hasta que los consumidores hayan terminado. ThreadTutorialController recibe el lote por movimiento, presta su contenido a AudioEffectsConsumer y gestiona la entrega de tutorial y guía. Si falla el guardado del progreso, conservar el lote y reintentar. El audio marca cada secuencia antes de emitirla para evitar repeticiones. Solo tras completar la entrega se confirma la cola con ack y se libera el lote con released. La orden del jugador se retira de la cola local únicamente con userAdmitted. El resultado admitted indica que se ha enviado una acción interna de guía o tutorial.

LiveWorld puede proyectar la última vista y omitir las intermedias. Cada sesión recibe el terreno y el poblado correspondientes. La primera pose de una partida prescinde de las posiciones anteriores. Los efectos de audio, perfil, guardado y avisos viajan por separado. LiveWorld ya reutiliza el adaptador de audio y proyecta estructuras y plantas directamente desde el JSON recibido. La sesión completa se comprueba por separado con el proceso real en pausa y audio SDL simulado.

## Entrega de efectos de sesión

Cada llamada a SessionDelivery::pump trata como máximo un lote. Durante un reintento se mantiene la misma cola, sesión y conjunto de consumidores. El audio es de mejor esfuerzo. El tutorial puede esperar a que se guarde el progreso. SessionResults entrega el guardado por referencia y conserva el resultado de la escritura mientras falte confirmar el aviso. Si la escritura lanza una excepción, se comunica un resultado incierto y se evita repetirla. Los avisos deben tolerar repeticiones de la misma sesión y secuencia. Solo después de aceptarlos se actualizan las transiciones de contratación, pausas y final de partida y se libera el lote. El anfitrión recoge el resultado de la lectura con takeOutcome.

SessionSound reutiliza DefenseSound y WaterSound. La suspensión de la aplicación afecta a ambos. Una pausa de juego silencia los sonidos de campo y conserva los controles de interfaz. Los eventos de parada siguen siendo válidos con volumen cero. Al cerrar se retiran las voces antes de finalizar los recursos SDL.

## Mundo en pausa con hilo de sesión

En Windows, WG_NATIVE_THREAD_PAUSED=1 selecciona el recorrido experimental al pulsar Jugar. WG_NATIVE_TUTORIAL=1 habilita el tutorial. Pausa y velocidad no alteran el reloj en este modo. La simulación se limita a las órdenes confirmadas. La guía y los avisos se entregan por la cola de efectos. La proyección toma la última vista y mantiene ocupada la interfaz hasta alcanzar la secuencia de la orden.

Al salir, LiveWorld separa la sesión de la interfaz y conserva su perfil. El bucle principal llama a collectRetired incluso en el menú, sin esperar al proceso ni enviar voces a otra sesión. Si queda un guardado, termina de tramitarlo antes de solicitar la parada. Tras salir, el resultado del guardado se registra en el log. La escritura de la copia en disco sigue siendo síncrona. El siguiente inicio de simulación espera a que la sesión anterior se retire. Solo el apagado de la aplicación espera de forma bloqueante.

El control live-thread-control recorre LiveWorld con el proceso real y perfiles temporales. No abre ventana. El control hiring-voice-effects comprueba por separado la sustitución automática de voz y la cancelación manual seguida de un rechazo y una aceptación de contratación.

## Reloj en el ejecutable de pruebas

Con BUILD_TESTING y WILD_LIVE_VALIDATION_SOURCE_ROOT apuntando a una copia completa de las reglas que certifica el tiempo consumido, construir el objetivo wild-live-clock-validation. CMake genera el motor y el ejecutable fuera del directorio distribuible. Los cinco controles se lanzan con WG_NATIVE_THREAD_CLOCK=1 y WG_NATIVE_THREAD_PAUSED=1. La prueba de amanecer usa directamente el hilo de sesión. Se prueba el día inicial con y sin tutorial, con salida de audio simulada. La narración por sí sola permite jugar. Al contratar, el modal consume la tecla P. El control ES/EN solicita reanudar por la API pública y verifica que la contratación mantiene la pausa hasta confirmarse. En otra sesión temporal se registra basic.complete mediante TutorialProfileStore para comprobar la omisión. Este antecedente no prueba un recorrido completo del tutorial.

La rama nativa incluye las reglas con captureInputConsumption optativo y las pruebas en tests/. Para wild-live-clock-validation usar una copia completa de esta rama como WILD_LIVE_VALIDATION_SOURCE_ROOT, distinta del directorio de herramientas y recursos WILD_ASSET_ROOT y con el mismo package-lock.json. No se aplica ningún parche al directorio de recursos. La compilación normal sigue tomando las reglas de WILD_ASSET_ROOT.

El hilo mide el intervalo con su propio reloj. Cuando observa un control, contabiliza el intervalo anterior y puede recibir el resultado en curso o entregar una orden pendiente. En ese turno no reserva un avance nuevo. Una pausa puede coincidir con una solicitud ya enviada. El tiempo confirmado se estabiliza después de recibirla. Las consultas de la vista no aportan tiempo. Los controles de usuario, suspensión de la aplicación y pausas de las reglas se comunican explícitamente.

El ensayo comprueba cambios de velocidad, progreso sin consultar la vista, pausa y lectura del guardado. No valida ratios de rendimiento. Un resultado de consumo desconocido detiene la prueba. Los cortes parciales siguen bloqueados hasta poder demostrar la causa y la condición de reanudación, salvo el resto positivo ya certificado del bucle.

Al amanecer, SessionOwner reconoce una contratación solo si el avance consumió parte del intervalo, el día es válido y la única pausa es hiring, sin incursión ni resultado final. Una respuesta hire aceptada en ese día, sin nota ni pausas, libera el saldo. Si se rechaza la contratación y continúa la misma pausa se puede volver a intentar. La pausa manual y la prioridad de las órdenes pendientes siguen vigentes. Una prueba con Sabana recorre el corte hasta el primer avance posterior y detiene la consulta de la siguiente respuesta tras el envío. Pide la retirada, habilita la lectura y exige confirmación única de ese identificador y cierre limpio. Otro control abre en Desierto la lectura mechanic.first-raid, la cierra y comprueba la persistencia en el perfil y al reabrir en pausa, en los dos idiomas. La variante --shield exige que reminder.shield se recuerde en la incursión y el historial diario de la partida, y que quede fuera del perfil permanente. Reabre Sabana en la noche 51 sin avanzar el reloj.

## Música por tramos

El objetivo opcional wild-gameplay-music escribe gameplay-music/index.json y los MP3 originales en el árbol de compilación. Queda fuera del ejecutable distribuido hasta integrar el reproductor. El índice separa los paquetes a y b. Cada paquete conserva el manifiesto source, la política de mezcla policy, los niveles de resultado eventLevels y los parámetros temporales timing. La duración válida de cada pista en frames sigue la línea temporal del juego a 48 kHz.

Cada entrada de tracks indica file relativo al paquete de música, longitud en bytes, SHA-256 y ventanas. Los intervalos de bytes y de muestras excluyen el extremo final. El tramo audible contiene endSample menos startSample muestras por canal. La preparación previa nominal equivale a startSample menos firstSample muestras. Para las pistas originales en este equipo, Media Foundation omite 528 pares de muestras al abrir cada flujo independiente. El lector descuenta ese adelanto de la preparación previa. Al inicio de cada pista antepone una trama MP3 vacía de 1 152 muestras al rango comprimido y descarta las 624 restantes tras la decodificación. No añade silencio a la salida.

El objetivo opcional de Windows wild-music-window-validation compara cada canal de todas las ventanas con la salida continua de FFmpeg a 48 kHz y 16 bits. Requiere WG_FFMPEG o ffmpeg en PATH. Solo la prueba escribe una referencia PCM temporal por pista. El lector abre únicamente el rango solicitado y exige cobertura completa. Hay que volver a validar el desfase en otros decodificadores y versiones. En ejecución, la lectura y la inicialización de COM y Media Foundation deben quedar fuera de los hilos de presentación, simulación y audio.

La misma validación contrasta mezclas de día, noche e incursión al inicio, en medio y al final de cada paquete. gameplay-mix-window.h acumula una pista cada vez y omite decodificar las de nivel cero. La mezcla de referencia usa todas las pistas decodificadas en continuo. El contador de memoria abarca el acumulador y el PCM actual o final. Excluye el índice, los bytes comprimidos y la memoria interna de Media Foundation. No cubre transiciones, navegación musical ni reproducción con dispositivo.

GameplayMixQueue recibe un identificador de sesión creciente. El hilo de mezcla inicializa COM y Media Foundation y mantiene una petición activa y como máximo una pendiente. Pedir de nuevo la misma ventana pendiente devuelve el mismo identificador. Una solicitud distinta sustituye la pendiente e invalida la entrega anterior. Solo se publica la última mezcla completa o su error. Las pistas silenciadas por la política cuentan por separado. Retirar la sesión descarta entregas sin esperar la lectura en curso. El cierre final espera al hilo y debe hacerse fuera del bucle de presentación y del dispositivo de audio.

GameplayMusicPlayer usa una cola exclusiva y un flujo SDL estéreo S16 a 48 kHz. Solicita un tramo y anticipa el siguiente. Conserva como máximo dos tramos de entrada en SDL. El cursor estima las muestras consumidas por SDL. El cambio de escena vacía la cola de audio y solicita el nuevo tramo desde ese cursor, con posible silencio durante la decodificación. El recorrido lineal termina tras el último tramo. Quedan pendientes los saltos de sección, los fundidos, la evolución de las pistas, la salida física y el presupuesto de tiempo de las operaciones SDL en presentación. El reproductor se ejercita en pruebas y todavía no se usa en partida.
