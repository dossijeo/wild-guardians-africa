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
