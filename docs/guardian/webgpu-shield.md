# WebGPU shield presentation

## Alta y caducidad desde Magias

El perfil WebGPU nativo prepara primero la cúpula cuando hay un solo trabajador
en Farm23 o Idle y el driver de bestias está vacío. El comando usa el reloj del
FIFO al capturar kind3. Cuando la caducidad coincide con la admisión de un ciclo
Idle, kind4 acredita el ciclo adquirido sobre el mismo cuerpo después de
suspender al productor y antes de preparar la retirada.

Desde Continuar en Desierto 983, un clic desde Magias activó una sola cúpula
con Farm23 en el cuadro 48 de NVIDIA. Veinte segundos después, el cuadro 196
retiró el polígono 10 con el mismo cuerpo en Idle. Volver al menú confirmó el
drenaje. El cruce exacto con la espera de READY se reproduce en CPU. Las
variantes de incursión y C4 siguen pendientes de aceptación ordinaria.
[Recibo y alcance](performance/native-ordinary-civil-shield-20261207.json).

The WebGPU world subscribes to the existing `shieldVfxPlans` derived from confirmed spells and `AnimalLogicalHit` events. The existing native VFX composer generates the shield dome, rings and contact sprites; the WebGPU VFX controller shares its atlas with agriculture, combat and guardian aura. A terrain residency miss hides an effect until the terrain is available. Removing or expiring a confirmed spell or contact removes its presentation. The existing WebGL shield remains the fallback and the simulation remains authoritative.

The geometry adapter draws the native vertices in WebGPU with a TSL Fresnel edge, hexagonal pattern and scan. Soft depth and local lights are not yet ported, so this is not established visual parity. Geometry is currently regenerated and uploaded during presentation preparation, with no performance claim. A live game shield cast and matched visual comparison still need verification.

Run `node --test tests/webgpu-agriculture-vfx.test.js` on Node 20 for lifecycle, terrain and confirmed impact coverage. Run `tools/experiments/audit_webgpu_agriculture_vfx.mjs` against the Vite server with Playwright available through `NODE_PATH` for the OffscreenCanvas WebGPU draw. One run observed 5,568 shield vertices, 27,488 non-background pixels, no uncaptured GPU errors, and removal after the spell disappeared.

## Escudo durante Farm nativo

En NVIDIA Turing, la selección confirmó el punto del terreno y Game publicó un SpellActivated para Escudo de 20 s. Fuera del corredor activo, Farm siguió avanzando con el cuerpo 1 y el Guardian confirmó dos haces. Dentro del corredor, Farm quedó retenido en la última pose. Las dos ejecuciones alojadas terminaron con Native world changed outside its committed resource boundary al observar una publicación de la autoridad. Los recibos conservan las selecciones, los eventos y la última secuencia confirmada. [Controles físicos](performance/native-ordinary-shield-boundary-20261121.json).

El recorrido con WASM y Host determinista conservó Farm y caducó fuera de la ruta. En el corredor, el cuerpo quedó retenido hasta caducar. La propuesta del sucesor reutilizó el cuerpo 1 y devolvió Prepared world frame unavailable. La prueba física falla antes, al contrastar el mundo publicado, incluso si no se detiene Farm. Quedan el alta y la retirada preparadas y el relevo de los corredores afectados.

En DetourTileCache, añadir o retirar un obstáculo usa la misma referencia, sólo ensucia las celdas a las que toca y completa la transición cuando termina ese trabajo. Este patrón permite acotar la preparación de Escudo a su forma y dependencias en la transacción de mundo existente. [Código de DetourTileCache](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L502-L610).

## Máscara nativa del Escudo

La huella del Escudo permite el paso a los trabajadores. WASM aplica esa máscara tanto al invalidar corredores activos durante el alta como al comprobar de forma continua las rutas nuevas. El control nativo conserva el cuerpo, el corredor y su generación para el trabajador, y revoca el corredor del animal al instalar la misma huella. Una ruta nueva de trabajador también puede atravesar el Escudo instalado. El filtro temprano por categorías sigue el patrón de la fase amplia de Box2D. [Código de Box2D 3.1](https://github.com/erincatto/box2d/blob/v3.1.0/src/broad_phase.c#L205-L245).

En las dos partidas del control de Escudo, la orden ordinaria conserva Farm23 y llega a Idle con el mismo cuerpo a t=16,36 s, con la huella tanto dentro como fuera del corredor. El Escudo caduca a t=30,36 s. Ambos recorridos usan WASM y un Host con cola determinista. Los dos controles nativos fallaban antes del ajuste y pasan junto con las 96 pruebas seleccionadas. Las compilaciones standalone y pthread conservan la ABI.

La solicitud de un snapshot con terreno y checkpoint aún falla tras el alta en ambas partidas. Siguen pendientes la publicación coordinada del polígono con el efecto gráfico, su retirada al caducar y la validación física de esas fronteras.

## Preparación del polígono

La transacción nativa ya prepara el alta y la retirada del polígono de Escudo como kind3 y kind4. Conserva todos los corredores y motores o rechaza la propuesta antes de solicitar recursos. En los controles, ni la propuesta ni la cancelación cambian el mundo instalado. El espejo adopta la huella y el ID exactos del commit y verifica la retirada de ese mismo ID. La sincronización ordinaria posterior conserva el resultado sin duplicar operaciones. Se recompilaron standalone y pthread y pasaron 158 pruebas de regresión.

El cableado de Game y WebGPU sigue pendiente. En un guardado cargado con el Escudo ya activo, el snapshot con terreno y checkpoint funciona a t=29,974 s. Un avance ordinario de dos pasos de 20 ms cruza la caducidad a t=30 s, retira el hechizo y llega a t=30,014 s. Esa retirada todavía invalida la publicación del terreno. Mantener la frontera exacta requiere conservar y ejecutar los 14 ms restantes después de adquirir la retirada. Godot procesa los temporizadores y difiere la destrucción al límite del paso físico. OpenRA drena su cola de final de fotograma al terminar la actualización. [Godot SceneTree](https://github.com/godotengine/godot/blob/4.4-stable/scene/main/scene_tree.cpp#L486-L509) · [OpenRA World](https://github.com/OpenRA/OpenRA/blob/release-20250330/OpenRA.Game/World.cs#L417-L432).

## Captura WebGPU del Escudo

Surface usa el lote gráfico existente para captar el alta o la retirada. La admisión prepara la capacidad de la cúpula antes del primer fotograma y transmite su ticket al dueño del efecto. Durante la apertura, el anillo y la cúpula usan el mismo objeto, geometría y buffer. El control avanza hasta los 19,8 s sin volver a compilar ese efecto. La animación sigue actualizando los datos de los buffers. Three mantiene sus etapas de shader mientras existan pipelines que las utilicen. [Código de Three r180](https://github.com/mrdoob/three.js/blob/r180/src/renderers/common/Pipelines.js#L167-L187).

La captura temporal deja intacto el efecto confirmado. La cancelación restaura la visibilidad anterior y la retirada se completa tras adoptar el lote. El consumidor confirma la publicación vacía del terreno sólo después de adquirir la misma frontera, el mismo hechizo y el mismo ID del polígono. Los 202 controles seleccionados, con el compositor y coordinador reales y colas de prueba, cubren la preservación del lote y el rechazo de recibos ajenos. Falta conectar el productor de Game y repetir el flujo completo en WebGPU físico.

## Alta desde la autoridad

El cliente de autoridad admite una preparación explícita de `castShield` antes de que la orden alcance la cabecera de la cola existente. Game confirma el hechizo en ese límite y el espejo adopta el polígono que acaba de adquirir WASM. La prueba retiene el READY sobre un corredor Farm23. El hechizo y la topología anterior se mantienen hasta la adquisición. Después se registra un solo `SpellActivated`, el Host de prueba somete el ticket adquirido y un snapshot con terreno y checkpoint contiene el mismo polígono. El trabajador sigue avanzando con el mismo cuerpo. Pasaron las 79 pruebas seleccionadas de autoridad, navegación y ciclo de vida.

Si Game avanza durante la retención de READY, WASM detecta el límite anterior y descarta la preparación. El control conserva el saldo y deja intactos los hechizos instalados. La integración del menú ordinario depende de revalidar el alta sobre el reloj en marcha. La caducidad coordinada y la aceptación física de la historia completa siguen pendientes.

En NVIDIA GTX 1660, el arnés habilitó la entrada de preparación en el runtime alojado y mantuvo su reloj suspendido durante el alta. Retuvo READY 300 ms después de recibirlo. El primer dibujo adquirido usó el ticket 3 a t=10 s, con el mismo cuerpo de Farm y el polígono 10. Un checkpoint posterior siguió siendo coherente. Tras reanudar, la cúpula llegó a 5.568 vértices en el mismo buffer físico y el cierre drenó la cola. El intervalo máximo fue de 36,70 ms en la sesión a 30 Hz y de 35,30 ms con el ticket de Escudo. La prueba cubre el alta a tiempo fijo. C4, el menú con reloj en marcha y la retirada coordinada siguen abiertos. [Recibo físico y huellas de la traza](performance/native-shield-fixed-nvidia-20261125.json).

## Recarga de un Escudo activo

El segundo lanzamiento ordinario preparado recibe el polígono 11 tras caducar el primero. La reconstrucción fría asignaba el 10 al hechizo actual y rechazaba ese guardado. El checkpoint de versión 3 registra el identificador del hechizo y su polígono. El arranque primero reconstruye las huellas autorizadas por Game, comprueba el contorno completo y la máscara, restaura el mundo una sola vez y entrega los IDs verificados a sus espejos. La identidad de centros y aldeas se conserva por comparación exacta. Los guardados de versiones 1 y 2 admiten la reparación de identidad cuando cada huella del Escudo tiene un destino único. Jolt valida los cuerpos del estado por identidad y Detour comprueba la referencia del obstáculo antes de resolver su posición en el caché. [Jolt BodyManager](https://github.com/jrouwe/JoltPhysics/blob/v5.3.0/Jolt/Physics/Body/BodyManager.cpp#L713-L754) · [DetourTileCache](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L212-L229).

Las 117 pruebas seleccionadas incluyen el guardado público del segundo lanzamiento, recargas desde las tres versiones y una tercera adquisición que usa el contador guardado. Rechazan huellas ambiguas, IDs repetidos, una forma alterada y un contador inválido. El control usa Game, WASM y Host con cola determinista.

En NVIDIA, la recarga fría del segundo lanzamiento conservó el polígono 11, el saldo, la edad de 1,20 s y el estado espacial completo. Confirmó otro checkpoint visual y drenó la cola. La prueba del dibujo coteja el buffer de la cúpula con los buffers enlazados a comandos de dibujo sometidos. En la versión anterior, la cúpula de 5.568 vértices permanecía oculta incluso después de admitir sus recursos. Se reprodujo antes de conectar la preparación nativa, con la Surface lista para dibujar y la cola de compilación vacía. La espera de 10 s de una prueba previa correspondía al snapshot del arnés anterior al GO de Idle20 con el reloj suspendido. [Recibos físicos](performance/native-shield-fixed-nvidia-20261125.json).

Cada preparación reaplica la visibilidad que indica el rango de dibujo del domo residente antes de comprobar el ticket existente. Los vértices, el rango y la versión del buffer se conservan. Así la malla puede ocultarse mientras llega un ticket y volver a publicarse cuando se admite, incluso si cambia la revisión del pipeline. Three decide si recorre una malla por su visibilidad y conserva el rango de vértices como un dato independiente. Pasaron 178 pruebas dirigidas. El control del Escudo restaurado reproduce la malla oculta antes del ajuste y comprueba visibilidad, readmisión y versión estable después. [Three r180, recorrido](https://github.com/mrdoob/three.js/blob/r180/src/renderers/common/Renderer.js#L2489-L2492) · [Rango de geometría](https://github.com/mrdoob/three.js/blob/r180/src/core/BufferGeometry.js#L310-L321).

En NVIDIA, la cúpula salió en el dibujo 29 del guardado frío, con el reloj todavía a t=101,20 s. El dibujo del ticket de Idle20 fue el 31. El arnés suspendió la producción de sucesores después de ese envío, dibujó la publicación 2 y verificó el checkpoint 3 con el polígono 11, la topología y el saldo guardados. El dibujo 33 conservó el mismo buffer y versión de la cúpula. El cierre drenó sin errores. La primera confirmación de la escena precedió a la admisión de la cúpula. En el contraste sin suspensión de la producción, Idle20 también se proyectó, pero su sucesor llegó a adquirir otro ticket mientras el arnés esperaba el dibujo con el reloj suspendido y sin emitir otra publicación. El máximo de la prueba que drenó fue de 38,30 ms durante el arranque a 30 Hz. Siguen pendientes la caducidad coordinada, el alta desde el menú con reloj en marcha y C4. [Recibos físicos](performance/native-shield-fixed-nvidia-20261125.json).

## Cúpula residente durante la fase estable

La cúpula y los anillos permanecen en el mismo buffer mientras conservan la intensidad geométrica, la transformación y las revisiones visibles del terreno muestreado. El uniforme de edad sigue avanzando. Three incrementa la versión de un buffer intercalado cada vez que se marca para subir, por lo que el renderer evita marcarlo cuando la muestra sigue vigente. [Código de Three r180](https://github.com/mrdoob/three.js/blob/r180/src/core/InterleavedBuffer.js#L85-L97).

El control anterior volvía a escribir al avanzar de 1 a 4 s y mover la cámara. El candidato conserva la versión en ese recorrido y actualiza una vez al cambiar la altura de terreno y otra vez al entrar en el fundido de salida. Pasaron 84 pruebas, incluida la generación de efectos y el rollback de combate. En NVIDIA, al mover la cámara y avanzar de 1,10 a 2,45 s, los 5.568 vértices conservaron el mismo buffer físico y la versión 7. El máximo con el ticket de Escudo fue de 35,10 ms a 30 Hz. Se verificó la ausencia de escrituras redundantes del domo durante ese tramo. C4 sigue abierto. [Recibo físico](performance/native-shield-fixed-nvidia-20261125.json).

## Caducidad civil preparada

La calificación de desarrollo `qualifyShieldExpiry` cubre un solo trabajador en Idle nativo con un Escudo activo y sin incursión. Cuando la caducidad cae dentro de un paso, la autoridad alcanza ese instante y conserva el polígono que ya tiene instalado mientras el consumidor prepara su retirada. Usa la transacción kind4 y el reloj causal existentes. Después de adquirir la retirada, el mismo comando consume la fracción pendiente y publica el estado una vez. El resto de avances sigue por la vía síncrona.

El control llega desde 29,974 s a 30 s dentro del segundo paso. Retiene el READY del polígono 10 y confirma su retirada antes de ejecutar los 14 ms restantes. El resultado avanza a 30,014 s con dos pasos completos, ventanas de reloj, estado y eventos iguales al avance de referencia. El checkpoint conserva todos los otros polígonos. Una prueba del avance nocturno conserva la tasa ×5 y sus muestras. El cierre con READY retenido cancela la preparación y descarta el avance parcial. Pasaron 89 pruebas seleccionadas y otras 24 en la rama, incluido el Worker real. El build web terminó en 51,93 s y conservó ambos WASM instalados.

NVIDIA mantuvo visible la publicación de 29,95 s durante los 300 ms con READY retenido. La retirada del polígono 10 adquirió el ticket 6 a 30 s. El primer dibujo adquirido fue el 260, con el reloj de presentación a 30,05 s. La publicación y el checkpoint 420 confirmaron la ausencia de la cúpula y del polígono, con el saldo intacto. El cierre drenó sin avisos. Entre 902 muestras a 30 Hz, el máximo fue de 37,40 ms durante el arranque. La traza terminó sin pérdida. Quedan la caducidad durante incursiones, la recuperación del corte si se pierde el dispositivo, el alta desde el menú con reloj en marcha y C4. [Recibo de caducidad](performance/native-shield-fixed-nvidia-20261125.json).

## Alta con el reloj en marcha

En NVIDIA se activó el reloj del runtime alojado antes de enviar el gesto y se conservó el Farm adquirido. La preparación del ticket 3 partió de 10,15 s. Al liberar READY tras 300 ms, la Surface seguía en la publicación 5 a 10,15 s y ya había recibido hasta la 22 a 11 s. El ticket no se adquirió, no apareció una cúpula y Game siguió hasta 36,10 s sin aviso de GPU. El recibo terminó al vencer la espera de GO y no conserva el resultado del comando. El caso mantiene pendiente la entrada de menú con reloj en marcha. [Recibo del runtime alojado y huellas de la traza](performance/native-shield-fixed-nvidia-20261125.json).

La calificación de desarrollo `qualifyRunningShield` prepara la cúpula de forma privada mientras avanza un único trabajador en Farm o Idle nativo, sin incursión ni física de bestias. El primer recibo acredita el hechizo previsto y conserva el lote oculto. La cabeza del FIFO vuelve a comprobar el estado de Game y el soporte del terreno, prepara kind3 con el reloj vigente y captura ese paquete con el lote existente. La recepción de la geometría por sí sola carece de ticket y de permiso para publicar. Una orden de compra que cambie `nextId`, una revisión de terreno distinta y un aborto durante la captura invalidan sus fases correspondientes. Así se conserva la separación entre preparar un recurso y comprometer el cambio en el límite de simulación. [Código de admisión](../../src/simulation/simulation-authority.js) · [Cola de fin de actualización de OpenRA](https://github.com/OpenRA/OpenRA/blob/release-20250330/OpenRA.Game/World.cs#L417-L432).

NVIDIA retuvo el recibo de geometría 300 ms. Game avanzó de 11,25 a 11,55 s sin activar el hechizo. La captura y GO compartieron el ticket 3 a 11,60 s y `submit` devolvió `true` en la publicación 35. El dibujo 37 conservó el cuerpo 1 de Farm. El checkpoint 41 acreditó el polígono 10 y un único comando, con el ledger intacto. La cúpula llegó a 5.568 vértices y el cierre drenó. En esa pasada transcurrieron 104,60 ms desde la solicitud de captura hasta GO. El máximo de arranque fue de 38,20 ms en 337 intervalos a 30 Hz. Siguen pendientes la activación desde el menú ordinario y C4. [Validación y huellas](performance/native-shield-fixed-nvidia-20261125.json).

El arranque ordinario inicializa el driver de física aunque no haya animales. Un contraste con ese driver vacío, Farm nativo y `qualifyRunningShield` reprodujo el rechazo por propuesta obsoleta. Con READY retenido, Game avanzó de 10,28 a 10,38 s. La autoridad emitió directamente el ticket 3 y al consumirlo devolvió `stale`, sin publicar el hechizo. El caso explica por qué habilitar la entrada del menú todavía requiere acreditar el estado de la física. [Opciones de inicio](../../src/app/early-worker-options.js) · [Control dirigido](performance/native-shield-fixed-nvidia-20261125.json).

La autoridad ahora comprueba el registro de actores del driver para las dos calificaciones civiles. Si hay un actor inscrito, una admisión en curso o una restauración física, se mantienen las restricciones. Un impacto pendiente puede conservar un actor inscrito aunque todavía no produzca una pose física, incluso después de desaparecer la incursión del estado de Game. Rapier también separa su conjunto de cuerpos de la lista que usa para iterar los activos. [Driver de bestias](../../src/simulation/worker-beast-physics.js) · [Registro y cuerpos activos en Rapier](https://github.com/dimforge/rapier.js/blob/master/src.ts/pipeline/world.ts#L652-L671).

Con `dynamicPhysics` y ambas calificaciones activas, NVIDIA dibujó el alta a 11,50 s mientras Farm conservaba el cuerpo 1. Durante los 300 ms con READY de geometría retenido, Game avanzó de 11,15 a 11,45 s. A 31,50 s, ya en Idle, kind4 retiró el mismo polígono 10. El checkpoint 449 confirmó la ausencia de cúpula y polígono a 32,05 s, con el ledger intacto y drenaje limpio. El máximo fue de 38,90 ms durante el arranque a 30 Hz. Pasaron 33 pruebas dirigidas. La entrada ordinaria de menú y las cohortes con bestias registradas siguen pendientes. [Recibo de ambos límites](performance/native-shield-fixed-nvidia-20261125.json).

El runtime alojado utiliza la misma calificación de desarrollo que eligió su cliente de autoridad. Con el puerto de recursos conectado, `castShield` entra en la preparación existente y después en el FIFO ordinario. NVIDIA validó una selección real de terreno en la publicación 5 a través de `dispatchPickedSpell`. Retuvo el READY privado mientras avanzaba Game de 11,75 a 12,05 s. El dibujo 34 adquirió el ticket 3 a 12,15 s con el punto exacto de la selección. El checkpoint 54 confirmó un solo polígono, Farm conservó el cuerpo 1 y el cierre drenó. El arnés usó el módulo del Worker sin cambiar su lista de comandos. Queda activar y validar el menú en el perfil ordinario. [Runtime alojado](../../src/simulation/worker-runtime-host.js) · [Recibo del gesto](performance/native-shield-fixed-nvidia-20261125.json).

## Caducidad durante Farm en marcha

La misma transacción kind4 admite un solo trabajador en Farm23 si conserva la acreditación adquirida antes y después de llegar al tiempo de caducidad. La máscara de Escudo ya permite ese recorrido. La autoridad coteja el cuerpo, la asignación, el corredor y su generación al preparar y al consumir el ticket. El avance conserva el tramo pendiente y publica después de retirar el polígono. Detour procesa las peticiones de retirada por la referencia del obstáculo y registra las celdas afectadas antes de aplicar el cambio. [Transacción de caducidad](../../src/simulation/simulation-authority.js) · [Código de DetourTileCache 1.6](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourTileCache/Source/DetourTileCache.cpp#L510-L600).

El control con Game, WASM y el Host determinista retuvo READY dentro del segundo paso. La versión anterior rechazaba el perfil Farm. La versión nueva comparó el estado, los eventos y los segmentos de reloj con el avance de referencia, confirmó el mismo cuerpo y reloj en el paquete adquirido y completó ambos pasos. Pasaron 28 pruebas dirigidas.

En NVIDIA, el arnés restauró un Escudo con 526 ms restantes y adquirió Farm antes de activar el reloj. El estado confirmado quedó a 10,50 s durante la retención de READY. Kind4 retiró el polígono 10 a 10,526 s y el dibujo 28 presentó ese ticket. La inspección posterior conservó la misma ruta, el cuerpo 1 y la época de ejecución, con edad creciente. El checkpoint 43 confirmó la ausencia del polígono y el trabajador siguió por Farm, de z=11,26 a z=10,018, con el saldo intacto. La cola drenó y la traza no perdió datos. El máximo fue de 36,70 ms en 325 muestras a 30 Hz. La calificación sigue limitada a ese perfil civil de desarrollo. [Recibo de caducidad durante Farm](performance/native-shield-fixed-nvidia-20261125.json).

## Caducidad durante Idle22

La retirada civil verifica también la acreditación exacta del paseo Idle22. El candidato conserva el cuerpo, la asignación y la generación de ese corredor entre la preparación y el commit kind4. El control determinista retiene READY, verifica el reloj del paseo en el dibujo adquirido y coteja ambos pasos, sus eventos y su estado final con el avance de referencia. Pasaron 53 pruebas dirigidas, incluido el ciclo alojado, y el build.

En NVIDIA, el arnés restauró un Escudo con 526 ms restantes y adquirió el paseo antes de activar el reloj. El estado confirmado quedó a 10,77 s durante la retención de 300 ms. Kind4 retiró el polígono 10 a 10,796 s y el dibujo 26 presentó ese ticket. La inspección posterior conservó el reloj y el cuerpo 1 del mismo paseo. El checkpoint 35 a 11,57 s confirmó la ausencia del polígono, el saldo intacto y el trabajador aún en Idle22, en z=1,380 frente a z=0,516 al retener READY. La cola drenó y la traza terminó sin pérdida. El máximo fue de 39,20 ms en 317 muestras a 30 Hz. [Recibo del paseo](performance/native-shield-fixed-nvidia-20261125.json).

## Caducidad con dos trabajadores en Farm23

La autoridad conserva el conjunto de civiles y vuelve a comprobar el cuerpo registrado y la misma acreditación de cada trabajador antes y después del subpaso de retirada. La prueba anterior rechazaba el segundo civil aunque ambos tuvieran Farm23 adquirido. El control mantiene dos relojes en el mismo paquete, ejecuta los dos pasos de la orden y retira solo el polígono del Escudo. Un segundo trabajador con READY retenido sigue fuera de esa admisión.

En NVIDIA, el trabajador original y otro contratado por la orden ordinaria adquirieron los cuerpos 1 y 2. Mientras el READY de caducidad estaba retenido, la publicación de Game siguió a 10,50 s con Escudo activo. Kind4 retiró el polígono 11 a 10,526 s. El paquete 29 conservó ambas referencias de Farm y los dos relojes. El checkpoint 42 a 11,50 s confirmó la retirada, el avance de ambos civiles y el mismo ledger. El cierre drenó. El intervalo de la retirada fue de 33,20 ms y el máximo de las 382 muestras a 30 Hz fue 37,70 ms. La primera pasada se detuvo por comparar la referencia adquirida con la preparada. La traza sin pérdida y el test corregido acreditan ambas referencias según su uso. Siguen pendientes la incursión, el menú ordinario y C4. [Recibo y huellas](performance/native-shield-two-farms-nvidia-20261126.json).

## Caducidad durante AttackCrops

La autoridad admite la retirada durante una aproximación 26 adquirida en Sabana y sin civiles móviles. Comprueba el cuerpo del facóquero, la asignación, el ticket y su objetivo al alcanzar la frontera de caducidad. El recorrido sigue usando el programa que se admitió con el polígono activo. La retirada utiliza el mismo kind4 y la misma frontera de adquisición que el caso civil. El control de dos pasos conserva los 14 ms posteriores, el ledger, la fase y el reloj del animal. El control de base falla antes de preparar la retirada.

NVIDIA presentó el ticket 3 del polígono 10 a 375,526 s en el dibujo 45. Mientras se retenía READY, la última publicación de Game conservaba el Escudo a 375,50 s. Después, el cuerpo 1 conservó su programa hacia plant-373 y su época de ejecución. El checkpoint 34 a 376,35 s confirmó el polígono y la cúpula retirados, la fase de marcha avanzada y el ledger intacto. La cola drenó y la traza se conservó sin pérdida. Hubo 348 muestras a 30 Hz y un máximo de 38,20 ms. Quedan la caducidad durante el golpe y Retreat, el menú ordinario y C4. [Recibo físico](performance/native-shield-raid-crop-expiry-nvidia-20261126.json).


## Alta de Escudo sobre un corredor AttackCrops

La calificación de Sabana admite el alta sobre la ruta futura de un solo facóquero con los civiles en casa. WASM prepara la huella y verifica el radio, cuerpo, asignación y generación del corredor. Si la huella lo corta, el mismo GO instala el polígono e invalida esa generación. Surface captura la cúpula y el rig original en la posición, orientación y fase acreditadas, con los materiales anteriores restaurados mientras espera READY. Draw exige la revocación del dueño exacto y deja de aceptar su reloj de marcha. Se conserva la reserva del cultivo. La nueva ruta, cuando existe, requiere su propio READY y GO. Detour también comprueba que las referencias del corredor sigan siendo válidas y solicita otro camino antes de mover el agente. [Detour Crowd 1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourCrowd/Source/DetourCrowd.cpp#L887-L982).

Los casos CPU con Host determinista y el rig original cubren cuatro órdenes preparadas. En (62,0) el Escudo deja intacto el corredor. En (84,21) el nuevo recorrido rodea la cúpula y conserva cuerpo, objetivo y fase. En x=91,25 y z=10,55, la huella bloquea el punto de ataque y el facóquero permanece en su pose hasta la caducidad, como en Game. Un READY de un reloj anterior queda obsoleto y deja intacto el corredor vigente. La entrada directa sin preparación se rechaza mientras la autoridad nativa posee la marcha. Pasaron 36 pruebas dirigidas.

NVIDIA GTX 1660, Edge 158, validó el recorrido de desvío con **qualifyAnimalCrop** y **qualifyRunningShield**. El runtime Hosted retuvo READY 300 ms con el reloj suspendido. El ticket 3 instaló el polígono 10 a t=375 s y el dibujo 50 presentó la parada sin la asociación de la ruta anterior. El dibujo 51 presentó el ticket 5 con el cuerpo 1, el cultivo plant-373 y la fase de origen 4,49772976. El checkpoint 87 a t=379,05 conservó un solo SpellActivated y el ledger, con 5.568 vértices en la cúpula ya abierta. El cierre drenó. A 30 Hz se midieron 471 intervalos, con máximo 39,20 ms. La preparación hasta READY tomó 1.771,70 ms de pared durante la puesta en marcha. Siguen pendientes el alta con reloj en marcha, el ataque al borde, el menú ordinario y C4. [Recibo físico](performance/native-shield-raid-crop-reroute-nvidia-20261126.json).

## Alta con el reloj de la incursión en marcha

La calificación de Sabana conserva el ticket de la cúpula y lo incorpora al
lote final con la pose de parada del facóquero. La parada se acredita con el
corredor vigente al llegar el comando al FIFO. La captura y el commit consumen
ambos participantes juntos.

En NVIDIA, el facóquero avanzó 0,20 s simulados mientras se retenía solo la
cúpula. Kind3 presentó la parada en el cuadro 55 sin el binding revocado. La
marcha del cuadro 56 y el primer Strike27 del 199 preservaron cuerpo y cultivo
reservado y partieron a edad cero. Draw drenó tras adquirir ese ataque. Quedan
la conexión con la partida ordinaria de incursión y su validación hasta la
caducidad. [Recibo](performance/native-running-raid-shield-20261207.json).

En un guardado ordinario de Sabana 714, el comando directo sobre el cultivo
reservado por la hiena antes aceptaba el Escudo sin preparación y el siguiente
avance fallaba al proyectar su intención. La autoridad ahora rechaza el
comando sin tocar la topología, el saldo ni la ruta adquirida. El control
usa el guardado previo a la incursión, sin flags de calificación, y comprueba
que la ruta sigue avanzando tras el rechazo.

Con la misma hiena bajo calificación, Kind4 también retira la huella cuando el
animal ya está en Retreat. La prueba con Game, WASM, el rig original y Draw
determinista verifica los 20 s de Escudo y que el primer cuadro sin la cúpula
conserva el cuerpo y la generación del corredor, con una edad mayor que cero.
El siguiente paso sigue avanzando por ese corredor.

En ese guardado también se probó la caducidad de un Escudo colocado lejos del
cultivo mientras la hiena golpea el cultivo, marcha hacia el centro o golpea
el centro. Las tres retiradas conservan el ticket del animal en el primer
dibujo tras Kind4. Los dos golpes en curso producen un solo impacto cada uno
contra el objetivo original.

Si el impacto termina en el mismo subpaso que la caducidad, Kind4 acredita el
recibo del golpe acabado y presenta la pose final con el rig original. Los
controles de cultivo y centro verifican el impacto único a la hora de
caducidad y la ausencia del Strike27 anterior en el primer dibujo. El rig
rechaza un recibo que intercambia los dos tipos de objetivo.

En un checkpoint de Sabana 714, el Escudo colocado lejos del cultivo conserva
su polígono y su plazo al guardar y recargar. La ruta recargada usa el
cuerpo, el objetivo, la pose, la fase y el final del corredor que se
guardaron. Draw adquiere un ticket nuevo a edad cero. El control de
calificación verifica la retirada 20 s después del alta original y una sola
activación.

La recarga de esa marcha protegida reconstruye la reserva desde el corredor
guardado. WASM comprueba la huella y la distancia al borde antes de pedir el
ticket gráfico. Un guardado con el extremo desplazado 15 cm falla en esa
comprobación. En NVIDIA el cuadro 45 presentó la misma pose a edad cero, el
251 retiró la cúpula a los 20 s del alta original y el 252 presentó la nueva
ruta al mismo cultivo desde la pose de parada. El relevo tardó 0,667 s de
pared entre esos dos cuadros. El control corresponde a una recarga durante
la marcha, antes de llegar al borde. [Recibo](performance/native-protected-shield-approach-reload-20261207.json).

Un guardado de Sabana 714 durante el golpe protegido recupera el ID del
ataque, la pose, el clip, su tiempo restante y el polígono del Escudo. Draw
adquiere un ticket nuevo con los 0,20 s de animación ya transcurridos y Game
publica el impacto una sola vez. Si el mismo Escudo caduca antes del impacto
en la partida recargada, Kind4 conserva el golpe adquirido hasta que Game
registra `shield-expired`. En el control CPU de ese cruce el cultivo conserva
sus puntos de ataque. [Recibo](performance/native-protected-shield-strike-reload-20261207.json).

## Golpes al borde y caducidad del Escudo

Cuando el Escudo cubre el cultivo reservado, Game selecciona su punto de ataque en el borde. WASM comprueba que el círculo corresponde a la huella del ticket y revoca la asignación al adquirir el alta. La revocación también ocurre si el corredor está despejado pero el cultivo queda cubierto, como en (90, 5,6). El relevo conserva cuerpo, reserva y fase. Kind26 acredita el punto ordinario y el corredor con el barrido del mismo cuerpo.

Kind4 puede retirar el polígono durante un golpe 27 adquirido. El recibo mantiene el cuerpo, el ticket y el reloj de ese golpe. Tras el impacto, Game usa la regla existente para el resultado. Con Escudo activo conserva la posición del borde para el siguiente golpe. Si caduca antes del impacto, el golpe termina como `shield-expired`. Cuando queda cuota, la siguiente ruta parte de esa pose y llega al punto ordinario del mismo cultivo. Solo el golpe que termina desde ese nuevo punto puede aplicarle daño. Los controles con autoridad, WASM, Host determinista y rig original ejercitan ambos órdenes. Pasaron 34 pruebas dirigidas y el build de producto. [Pruebas del ciclo](../../tests/native-protected-crop-strikes.test.js).

NVIDIA confirmó en (90, 7,5) el orden en que caduca durante el primer golpe. El alta fue el ticket 3 y el relevo se dibujó en el 49. El golpe adquirido a 390,55 s mantuvo su época durante el dibujo 239 del kind4. El polígono 10 salió a 395 s y el dibujo a 395,05 s conservó la edad enviada de 4,49999952 s. Game registró el fallo a 395,10 s. El dibujo 241 presentó la nueva marcha desde el mismo cuerpo, posición y fase. El segundo golpe destruyó únicamente `plant-373` a 402,15 s. Retreat conservó el cuerpo, `RaidEnded` llegó a 410,97 s y el dibujo 383 confirmó la ausencia. El checkpoint 729 conservó el ledger y excluyó el Escudo. La cola drenó y la traza terminó sin pérdida. [Recibo físico](performance/native-shield-protected-crop-strike-nvidia-20261126.json).

La captura a 30 Hz tuvo 1.396 intervalos por encima de 16,667 ms. El máximo de 666,80 ms precedió al dibujo 241. El Host vetó el binding anterior en 19 oportunidades, con 0 ms de espera de recursos medida al admitir el reemplazo. Los siguientes máximos fueron 131,80 ms al terminar el segundo golpe y 130,80 ms al desaparecer el actor. Entre la solicitud del fence de retirada y su recepción, el hilo Preparador ejecutó una microtarea de 280,72 ms, incluidos 234,56 ms de admisión de pipelines. Draw siguió recibiendo callbacks y resolvió el fence en 1,40 ms al recibirlo. Falta medir el envío efectivo del mensaje e identificar la solicitud de pipeline antes de atribuirles el retraso del reemplazo. C4 y la activación desde el menú ordinario siguen abiertos. La caducidad antes de adquirir el golpe se califica en el apartado siguiente.

## Caducidad antes de adquirir el golpe

La calificación de Sabana cubre un facóquero y los civiles en casa. Kind4 retira el mismo polígono en la frontera exacta del reloj. Si el acercamiento al borde todavía espera su primer GO, la autoridad cancela el READY pendiente y reutiliza la parada nativa que lo originó. Si kind26 ya se adquirió, WASM revoca esa asignación en la pose ejecutada, tanto durante la marcha como al llegar al borde. La autoridad cancela también cualquier preparación del primer kind27 que pertenezca a esa ruta. La respuesta tardía queda descartada.

Game conserva el cultivo reservado y elige su punto de ataque ordinario al retirar el Escudo. La ruta necesita un READY y un GO propios. El nuevo binding conserva cuerpo, posición, orientación y fase en el corte y su primera muestra tiene edad cero. La retirada y la nueva ruta no registran golpes ni consumen cuota o saldo. Las pruebas atraviesan la frontera dentro de un paso, conservan el resto de 0,020 s y extraen el checkpoint posterior. Cubren las tres fuentes con WASM, ambos puertos, el Host determinista y el rig original. Pasaron 37 pruebas dirigidas. La variante con primer kind26 pendiente tiene evidencia CPU. El apartado siguiente cubre la retirada mientras se prepara una ruta sucesora después de un golpe protegido ya consumado. [Pruebas dirigidas](../../tests/native-shield-expiry-before-crop-strike.test.js).

NVIDIA GTX 1660 y Edge 158 confirmaron los dos casos con kind26 adquirido. Con el animal en marcha, el draw 192 retiró el polígono 10 a t=395 y el 193 estrenó la nueva generación, cuerpo 1 y fase 18,39772976. Con el animal ya en el borde, se retuvo el READY del primer golpe tras llegar a 392,796 s. El draw 215 retiró el mismo polígono y el 216 estrenó la ruta directa, con cuerpo 1 y fase 19,19385471. En ambos, el paquete de retirada carecía del binding anterior, el checkpoint conservó el ledger, el cierre drenó y la traza terminó sin pérdida. En un ensayo previo se agotaron los 10 s de preparación mientras el arnés retenía el READY del golpe. La validación positiva desplazó la adquisición del recorrido al borde para situar la llegada más cerca de la caducidad, con el mismo plazo del producto.

La pantalla estaba a 30 Hz. Se registraron 1.023 intervalos con máximo de 38,20 ms en marcha y 1.092 con máximo de 39,40 ms tras llegar al borde. Todos superaron 16,667 ms. La aceptación C4 sigue abierta. [Recibos físicos](performance/native-shield-before-crop-strike-nvidia-20261126.json).

## Caducidad entre dos golpes

En Sabana, tras un golpe consumado contra el Escudo y con cuota restante, el animal puede estar esperando el READY de la siguiente aproximación al borde. La retirada cancela esa solicitud exacta. El recibo de kind4 enlaza polígono, cuerpo, cultivo, ID y ticket del golpe terminado con la secuencia pendiente. Draw comprueba ese enlace incluso si aún conserva el último paquete del golpe revocado. Al recibir GO, comprueba la cancelación y presenta el paquete sin ese binding. WASM conserva el recibo terminal, la reserva y la pose, y admite por separado la ruta directa que elige Game. Las pruebas cubren ambos órdenes de Draw y rechazan un ticket ajeno antes de adquirir la retirada. Pasaron 40 pruebas dirigidas, 213 de regresión del canal y el build de producción. [Pruebas del ciclo](../../tests/native-protected-crop-strikes.test.js).

NVIDIA GTX 1660 y Edge 158 confirmaron en el guardado de Sabana un impacto protegido a 395,45 s. Kind4 retiró el polígono 10 a 397,10 s en el dibujo 241 y descartó un READY tardío. El dibujo 242 adquirió la nueva marcha con cuerpo 1, la pose y fase terminales y edad inicial 0. Solo el segundo golpe aplicó daño a plant-373, a 404,70 s. Retreat llegó a RaidEnded a 413,49 s, el dibujo 384 confirmó la ausencia y la cola drenó. El checkpoint 817 conservó el ledger y excluyó el Escudo. El arnés desplazó el alta 2,10 s mediante la pausa de acción del tutorial para obtener el primer golpe protegido. [Recibo físico](performance/native-shield-between-crop-strikes-nvidia-20261126.json).

La captura a 30 Hz registró 1.474 intervalos por encima de 16,667 ms. Los dibujos 241 y 242 llegaron tras 33,30 ms cada uno. El máximo de 133,40 ms fue el primer dibujo sin el actor. Hubo tres oportunidades vetadas por el binding de Retreat ya revocado. El reemplazo se envió a +93,40 ms, se admitió a +119,20 ms y registró 0 ms de espera de recursos. C4 y el menú ordinario siguen pendientes. El control de retirada presupone que la solicitud sucesora ya existe al vencer.

## Caducidad con una admisión ajena al Escudo pendiente

En la calificación de Sabana, un Escudo que queda fuera de la acción del animal
puede caducar mientras Draw retiene el READY de Strike27 hacia un cultivo o
de Route26 hacia el centro. La autoridad espera la solicitud exacta en la
misma frontera de reloj. Después coteja cuerpo, destino, secuencia, posición y
fase con la admisión adquirida, y prepara kind4 conservando ese permiso. El
comienzo de Route26 toma la orientación de la primera tangente en WASM.

Los dos controles con Game, WASM, el rig original y el Host determinista
retienen READY hasta que la autoridad espera la admisión. Kind4 conserva
el binding adquirido y el cambio se presenta dentro del mismo subpaso de
hasta 0,020 s. El golpe al cultivo se aplica una sola vez y la marcha al
centro continúa. Quedan la presentación de este relevo en WebGPU físico y
su uso desde el menú ordinario durante una incursión.
[Pruebas reproducibles](../../tests/native-raid-shield-reroute.test.js).

## Magias durante una incursión ordinaria de Sabana

Desde Continuar en Sabana 714, el clic en Magias → Escudo sobre el cultivo
reservado preparó la cúpula y adquirió kind3 a 997,40 s. El cuadro 100
mostró la cúpula sin el corredor revocado. La hiena golpeó tres veces el
Escudo sin dañar el cultivo. Kind4 retiró el polígono 10 a 1017,40 s.
El cuadro 176 conservó el cuerpo 1 durante Retreat. El menú confirmó el
drenaje de Draw y hubo una sola activación.

El recorrido usa el perfil ordinario WebGPU de la rama y un checkpoint
preparado en CPU con una hiena y los civiles refugiados. Las pruebas sin
flags de calificación cubren también el Escudo fuera del corredor, el READY
pendiente y la caída y salida del Guardián. Con el Host determinista, cuatro
guardados recuperan la aproximación o el golpe con su cuerpo y pose, y
retiran el polígono en el plazo original. Quedan las demás cohortes de
incursión, el relevo de Draw en esta combinación y C4.
[Pruebas](../../tests/native-raid-shield-reroute.test.js) · [Recibo físico](performance/native-ordinary-raid-shield-20261207.json).

## Magias con el portón pagado de Desierto

En la primera noche de Desierto 712 los trabajadores están refugiados y
el facóquero tiene un corredor nativo hacia el plátano. Escudo puede
detener ese corredor y preparar otro desde la pose y el cuerpo adquiridos.
WASM exige el mismo ticket y la misma generación de la ruta de cultivo,
y rechaza las rutas de ataque al portón en esta operación.

Las dos recargas en CPU guardan el mismo polígono y readmiten Route26 o
Strike27 con su pose y su tiempo de origen. Ambas protegen el plátano en
dos golpes, mantienen el portón cerrado a 60 HP y retiran la cúpula en el
plazo original con el mismo cuerpo en Retreat.

Desde Continuar en NVIDIA, Magias adquirió el Escudo a 414,552 s y
Draw mostró la cúpula en el cuadro 88. El primer golpe quedó protegido.
A 434,552 s el cuadro 203 retiró el polígono 10 con el segundo Strike27
todavía adquirido sobre el cuerpo 1. Game confirmó el fallo por Escudo
vencido y Draw presentó Retreat. El plátano siguió vivo, el portón se
mantuvo cerrado e intacto a 60 HP y la salida tras RaidEnded drenó Draw.
El arnés colocó la cámara sobre el plátano y pausó el reloj hasta que
estuvo disponible su selección. El clic y la caducidad usaron el reloj
en marcha. Una salida anterior durante el golpe recién desprotegido
quedó esperando el guardado. La prueba siguiente cubre esa recarga.
Falta el relevo de Draw en el corte de caducidad.
[Pruebas reproducibles](../../tests/native-raid-shield-reroute.test.js) · [Recibo físico](performance/native-desert-paid-gate-shield-20261207.json).

## Recarga de un Strike27 después de vencer su Escudo

El guardado conserva el cuerpo y el golpe junto al recibo de caducidad.
El polígono retirado queda fuera de la topología y el Escudo queda fuera
de los hechizos activos. WASM coteja el cuerpo, el blanco, la pose, el
borde de contacto y la ausencia del polígono antes de recuperar Strike27.
El control de CPU de Sabana y Desierto comprueba que el mismo ataque
produce un solo fallo por Escudo vencido y continúa hacia el cultivo.

En Desierto 712, NVIDIA cargó a 423 s desde Continuar. El cuadro 41
recuperó la pose guardada y 0,60 s de edad del clip. El reloj global
alcanzó 426,25 s antes de autorizar su ejecución, que conservó 3,94 s
restantes. La autoridad volvió a producir un checkpoint válido a 426,30 s.
Game registró el fallo de `attack-25` a 430,20 s y Draw presentó la marcha
del mismo cuerpo en el cuadro 81. El plátano siguió vivo y el portón
cerrado conservó sus 60 HP.
[Pruebas reproducibles](../../tests/native-raid-shield-reroute.test.js) · [Recibo físico](performance/native-expired-shield-strike-reload-20261207.json).

## Caducidad con una caída del Guardián

En Sabana, kind4 puede retirar el Escudo mientras Rapier ejecuta la caída del
animal. La autoridad coteja el cuerpo y la revocación del permiso interrumpido.
Surface conserva el actor que confirmó el golpe del Guardián. Draw admite la
retirada una vez que su propio canal acredita esa revocación y el paquete
preparado carece del permiso anterior. Los controles pasan con el último
Strike27 todavía retenido y con la caída ya presentada. Una revocación
adulterada se rechaza antes de adquirir kind4.

El alta de un Escudo fuera del corredor puede cambiar el ticket del mundo
y conservar Route26. El Guardián usa ese mismo permiso todavía vigente en
WASM. El control interrumpe la marcha antes de que llegue al cultivo y
retira el Escudo durante la recuperación de la hiena.

Tras la transición de salida, la caducidad también conserva la nueva Route26
si el único registro de Rapier pertenece a ese cuerpo y ya está inactivo.
En NVIDIA, el cuadro 117 presentó la ruta retomada a 990,95 s con edad cero.
El cuadro 171 retiró el polígono 10 a 996,30 s y presentó la misma referencia
con 5,45 s de edad. El READY retenido conservó el Escudo y Draw drenó al
cerrar. El ensayo partió de un guardado de calificación con 14 s restantes
de Escudo.
[Recibo físico](performance/native-shield-after-guardian-20261207.json).

Si la caducidad cae durante la transición de salida, la autoridad cancela
la preparación pendiente de Route26 y conserva su solicitud en WASM.
Kind4 retira Escudo en el instante previsto. Surface vuelve a preparar
la marcha para el nuevo mundo cuando termina la transición. Con 7,8 s
restantes en el mismo guardado de calificación, NVIDIA dibujó la retirada
en el cuadro 125 a 990,10 s y la marcha en el 126 a 991,45 s, con el mismo
cuerpo y edad inicial cero. El control CPU retiene el primer READY y
verifica la cancelación, la misma secuencia, el destino y la fase.
[Recibo y contraste de base](performance/native-shield-pending-guardian-exit-20261207.json).

NVIDIA presentó el Strike27 restaurado en el cuadro 58 a 991,10 s, con el
cuerpo 1 y 0,20 s del clip ya transcurridos. La prueba fijó 0,85 s restantes
de Escudo en el guardado de calificación. El READY retenido conservó el
Escudo, y el cuadro 65 retiró el polígono 10 a 991,95 s con la hiena en
caída y sin el permiso del golpe interrumpido. Se confirmó un solo golpe
del Guardián, la cuota original del animal y el drenaje de Draw.
[Pruebas](../../tests/native-raid-shield-reroute.test.js) · [Recibo físico](performance/native-shield-guardian-expiry-20261207.json).

En Sabana 714, Game, WASM, Rapier y el Host determinista verifican el relevo
durante la caída después de adquirir la retirada de Escudo. La prueba
pierde Draw en dos puntos, antes y después de su primer envío con el
ticket nuevo. En los dos, el sustituto conserva ese ticket, el cuerpo,
la pose de la caída y la cuota. El primer envío válido prueba las cuatro
mallas con los datos de sus huesos antes de reanudar. Al salir de la
caída, el Route26 vuelve a usar el mismo cuerpo.

Con READY retenido durante la caída, WASM reserva la retirada antes de
ejecutar su subpaso de hasta 20 ms. La propuesta conserva el polígono y
la revocación del cuerpo interrumpido hasta que Draw confirma el paquete.
Si se pierde Draw, la autoridad cancela el ticket y conserva el reloj,
el Escudo vigente y la pose para el primer dibujo del sustituto. La
prueba verifica que el nuevo ticket retira el mismo polígono en el
instante reservado originalmente. El corte se verificó con Game, los
dos puertos y el Host determinista. Desde Continuar en NVIDIA, el cuadro
1 del sustituto presentó la caída a 1.008,94 s con el ticket 2. El cuadro
3 retiró el Escudo a 1.008,95 s con el ticket 4, y el 56 presentó Route26
con el mismo cuerpo. El arnés fijó 0,85 s restantes de Escudo y lanzó
el ataque mediante Hosted antes de activar el reloj.
[Recibo NVIDIA con READY retenido](performance/native-guardian-shield-ready-loss-20261207.json).

Después de GO, el envío del paquete adquirido confirma el corte antes
de reabrir el reloj. En NVIDIA, al perder Draw antes de ese envío o con
el envío hecho y su recibo retenido, el primer cuadro del sustituto
mostró la caída en el instante exacto de la retirada y con el ticket
ya adquirido. Cuando el envío sí se confirmó, el sustituto conservó
el mismo ticket y mostró la pose correspondiente al reloj ya avanzado.
El control determinista encola un avance mientras el
primer envío sigue pendiente y verifica que ese intervalo se conserva
para después del relevo.
[Recibos tras GO](performance/native-guardian-shield-after-go-20261207.json).
[Pruebas](../../tests/native-guardian-route-handoff.test.js).

## Golpe y caducidad en el mismo subpaso

El control de Sabana termina el clip en t=394,995 y corta el subpaso por la caducidad a t=395. Game aplica su orden habitual de caducidad y después actualiza la incursión. Registra un solo fallo por Escudo vencido en t=395, consume una oportunidad y conserva la reserva y el resto del avance. WASM confirma la misma pose y fase. La retirada enlaza la finalización ya publicada por el canal directo con la pose terminal del kind27. Surface prepara el rig estacionario junto a la retirada y Draw exige que el permiso anterior ya se haya revocado antes de presentar el nuevo paquete. Pasaron 231 pruebas dirigidas y el build de producción. Los dos binarios WASM se reutilizaron. En el primer ensayo el fence global rechazó escrituras retenidas de un fotograma obsoleto. La retirada terminal delega ese trabajo en el paquete que Draw ya exige para READY. El control de recursos comprueba que el reemplazo conserve los bytes publicados y someta su propia generación, y que el fence global siga rechazando las mismas escrituras. [Control reproducible en CPU](../../tests/native-shield-expiry-at-strike-cut.test.js).

NVIDIA GTX 1660 y Edge 158 confirmaron el corte. El arnés permitió avances dirigidos solo con el arranque suspendido para fijar la separación de 5 ms. Con READY retenido, el estado visible conservó su Escudo y el resultado del avance quedó pendiente. El dibujo 64 retiró el polígono 10 y conservó la pose terminal sin un binding de golpe. El dibujo 65 presentó la marcha hacia el mismo cultivo con cuerpo 1 y edad inicial cero. Después se activó el reloj ordinario. El único daño al cultivo llegó a 401,02 s y RaidEnded a 409,79 s. El checkpoint 389 conservó el ledger y el cierre drenó. [Recibo físico](performance/native-shield-strike-expiry-cut-nvidia-20261126.json).

La pantalla estaba a 30 Hz. Se registraron 1066 intervalos, de los que 1066 superaron 16,667 ms. El máximo fue 1033,50 ms en el dibujo 64. El máximo coincide con una retención deliberada de READY durante al menos 300 ms. Hubo 30 oportunidades que vetaron el binding revocado. La solicitud llegó a +10,40 ms, el READY a +644,80 ms, el GO a +1003,80 ms y el dibujo a +1033,50 ms respecto al último dibujo anterior. La captura mezcla preparación, avances dirigidos y reloj ordinario. C4 sigue abierto.
