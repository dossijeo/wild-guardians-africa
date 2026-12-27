# Relevo automático de Wild Runtime

Astra integra y publica. Los Terra trabajan en carpetas privadas por lote. Luna supervisa la actividad local y solo solicita el relevo. La referencia de alcance es [MIGRATION.md](MIGRATION.md). El proceso se detiene si Gabriel lo pide, ante una decisión imprescindible que impida seguir o al completar el plan.

## Ciclo

1. Astra elige del plan el siguiente resultado comprobable y asigna solo los papeles necesarios. Identificador único por lote. Registra base, encargos y pruebas en el directorio privado de coordinación. Los revisores de Beta 3 comprueban las asignaciones antes de reutilizar un hilo.
2. Cada Terra escribe un informe incluso si se bloquea, libera sus reservas y ejecuta `finish ID ROL`. El lanzador con control de cuota registra la entrega sin enviar mensajes entre hilos. Como parte de la misma operación de reparto, Astra ejecuta `node .coordination/native/relay.cjs join ID` en la raíz web antes de concluir el turno. La espera local comprueba las entregas y las reservas hasta 90 segundos, con comprobación de cuota al empezar y al volver. Con `READY` se revisan las entregas. Con `CHECK` Astra comprueba los hilos y las reservas, espera a quienes sigan activos o recupera los encargos interrumpidos. Solo `ack` confirma la recepción. El turno permanece abierto hasta recoger el lote. El seguimiento del hilo recupera las interrupciones y comprueba el estado antes de retomar el trabajo.
3. Cada 15 minutos Luna ejecuta `watch`. Si recibe `CHECK`, lee solo el estado de cada hilo local indicado y devuelve esos estados al script en el orden solicitado. El script comprueba la revisión del lote, las reservas y la inactividad de todos, incluida Astra. Si todo el equipo está detenido, Luna avisa incluso cuando faltan todos los informes o Astra ya había empezado a integrar. Cada aviso invalida la consulta anterior y evita duplicados durante dos minutos. Una reserva huérfana requiere verificar su proceso, nunca borrarla automáticamente.
4. Astra verifica la identidad del lote antes de acusar recibo. Una entrega sin informe es una interrupción que investigar. Revisar evidencia, integrar únicamente lo válido, verificar en serie y actualizar el estado. Reasignar el bloqueo o seguir con otra tarea independiente. La inactividad no equivale a aprobación.
5. Cada commit nativo revisado se publica en `origin/codex/wild-native` y se contrasta el SHA en GitHub. Ante divergencia, conservar ambas historias y revisar el rango. Sin forzar, sin cambios ajenos, sin publicar pruebas privadas. La rama WebGPU conserva su propio flujo. Main, releases y despliegues requieren autorización independiente.
6. Si quedan hitos, iniciar otro lote en el mismo turno. Solo cambiar de fase al satisfacer sus criterios. En pausa se conserva el lote. Al completar, publicar el balance final y apagar el monitor.

## Reserva semanal

El punto de entrada local usa `guarded` de `tools/weekly-relay.cjs`. Consulta la cuota de Codex en la sesión local mediante `account/rateLimits/read` antes de emitir un aviso, iniciar un lote o admitir una integración. La orden `budget` permite comprobarla también antes de encargar trabajo, probar o publicar. Se utiliza la ventana de 10.080 minutos independientemente de su posición. La consulta no abre conversaciones, usa modelos ni almacena credenciales.

Con un 2 % restante o menos, `QUOTA_STOP` impide nuevos relevos. Los cierres con informe aún se registran. Luna se pausa al detectar el umbral y requiere reactivación. Si falta una lectura vigente, `QUOTA_UNKNOWN` impide avanzar hasta obtenerla. La protección opera entre acciones. Una petición en curso y otras sesiones de la cuenta pueden consumir parte del remanente. Los límites de la cuenta no se modifican.

## Soporte local

El script `tools/relay.cjs` usa Node y el sistema de archivos local. No invoca modelos, red, Git ni el juego. La programación y el envío de avisos los gestiona la aplicación Codex local. Hace falta que el equipo esté disponible. La prueba `node tools/relay.test.cjs` usa Node 24, un directorio temporal independiente y dos procesos competidores.

Desde la raíz web, `.coordination/native/relay.cjs` delega en el script nativo. El directorio privado contiene current.json y una carpeta por identificador con los acuses. Los hilos se resuelven desde el TEAM.json local de Beta 3 y no se publican.

| Orden | Efecto |
| --- | --- |
| `start ID roles...` | Abre otro lote tras la revisión anterior. |
| `status` | Expone el estado, los informes pendientes, las reservas y los hilos del lote. |
| `finish ID rol` | Exige REPORT.md en el directorio del agente y coordina el aviso único. |
| `watch` | Solicita los hilos a consultar. Omite las entregas para separar la detección de inactividad de la revisión. |
| `watch ID revisión hilo=estado ...` | Comprueba los estados y reserva un único aviso si procede. Con actividad, estados desconocidos, consultas incompletas o un cambio de lote, espera. |
| `claim ID luna` | Compatibilidad con el monitor anterior y sus tiempos de espera. |
| `ack ID` | Marca la revisión en curso. |
| `pause ID`, `resume ID` | Detiene o reanuda el relevo. |
| `close ID` | Cierra la supervisión del proyecto, no una fase intermedia. |

## Espacio de compilación

El lanzador local de Astra para trabajos nativos cpp usa `tools/validation-cache.cjs` antes de medir espacio y compilar. Solo se ejecuta con la reserva de GPU y del agente. El registro privado jobs.log recoge las etapas y la variación de espacio libre. El mínimo de 30 GiB sigue vigente. La ejecución normal del juego y las compilaciones de distribución no limpian carpetas del usuario.

Desde native/wild-runtime se puede consultar el inventario con `node tools/validation-cache.cjs <raíz-web> --preview`. El parámetro `--apply` elimina individualmente los archivos identificados y después las carpetas vacías. Solo admite copias de validación en `.cache/sdl3-phase3` de nombre SDL seguido de tres a cinco cifras y una letra minúscula, con recibo, ejecutable y motor reconocidos. Conserva las tres últimas, la más reciente por tipo de motor, las de menos de cuatro horas y las que contengan `.keep`. También excluye etapas con perfil no vacío, enlaces simbólicos, archivos inesperados, archivos más recientes que el recibo o discrepancias de hash del ejecutable o de los componentes registrados del motor. El tamaño lógico puede incluir enlaces físicos y archivos comprimidos, por lo que la medición útil es la diferencia de espacio libre.

Los temporales de cada validación se alojan en el directorio privado que el lanzador libera al terminar. Las capturas, los perfiles y el árbol activo menu4 se mantienen fuera del alcance de la rotación.

### Capturas de validación

Al publicar una tanda nativa verificada, registrar únicamente los grupos de capturas rutinarias que ya se revisaron y se puedan reproducir. Usar el número de la receta, la revisión publicada y los nombres exactos que pasaron. Por ejemplo, para la receta 262 en PowerShell desde `native/wild-runtime`

```powershell
node tools/capture-cache.cjs $web --reviewed 262 2a71da51325d987058271c05fbf86272d56b5bf8 world262a packed262c preview262h preview262i play262q
```

Ese registro activa la rotación. Se mantienen los dos últimos números de receta registrados. De los anteriores solo caducan los PNG incluidos expresamente en su recibo y con el mismo tamaño, fecha y SHA-256. El recibo y la carpeta permanecen. Se excluyen capturas de animación dirigidas, archivos de terceros, enlaces y grupos sin registrar. Si un grupo tiene fallos pendientes o constituye una referencia, omitirlo del registro. Para proteger un grupo ya registrado, crear un archivo vacío con su nombre seguido de `.keep` en la raíz de la caché, por ejemplo `preview262h.keep`. También se admite `.keep` dentro de una carpeta o `.keep` al final del nombre de un PNG. Consultar con `node tools/capture-cache.cjs $web --preview`. El registro es local y no se distribuye con el juego.
