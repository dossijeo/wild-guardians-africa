# Relevo automático de Wild Runtime

Astra integra y publica. Los Terra trabajan en carpetas privadas por lote. Luna supervisa la actividad local y solo solicita el relevo. La referencia de alcance es [MIGRATION.md](MIGRATION.md). El proceso se detiene si Gabriel lo pide, ante una decisión imprescindible que impida seguir o al completar el plan.

## Ciclo

1. Astra elige del plan el siguiente resultado comprobable y asigna solo los papeles necesarios. Identificador único por lote. Registra base, encargos y pruebas en el directorio privado de coordinación. Los revisores de Beta 3 comprueban las asignaciones antes de reutilizar un hilo.
2. Cada Terra escribe un informe breve en su propio directorio, con archivos, evidencias, límites y estado. Un bloqueo también se registra. Tras soltar la reserva ejecuta el cierre. Solo el agente que recibe WAKE envía un único aviso a Astra. Conservar las pruebas aunque se pierda el mensaje.
3. Luna revisa el lote local cada 15 minutos, sin releer conversaciones. El último Terra avisa de inmediato. Si el lote sigue completo sin acuse de Astra tras dos minutos, Luna puede recuperar el aviso en su siguiente revisión. Antes comprueba que todos los hilos estén inactivos, que siga siendo el mismo lote y que no haya reservas. Tras el acuse o un reintento de Luna se mantiene la protección de 90 minutos entre avisos. Una reserva huérfana requiere verificar su proceso, nunca borrarla automáticamente.
4. Astra verifica la identidad del lote antes de acusar recibo. Una entrega sin informe es una interrupción que investigar. Revisar evidencia, integrar únicamente lo válido, verificar en serie y actualizar el estado. Reasignar el bloqueo o seguir con otra tarea independiente. La inactividad no equivale a aprobación.
5. Cada commit nativo revisado se publica en `origin/codex/wild-native` y se contrasta el SHA en GitHub. Ante divergencia, conservar ambas historias y revisar el rango. Sin forzar, sin cambios ajenos, sin publicar pruebas privadas. La rama WebGPU conserva su propio flujo. Main, releases y despliegues requieren autorización independiente.
6. Si quedan hitos, iniciar otro lote en el mismo turno. Solo cambiar de fase al satisfacer sus criterios. En pausa se conserva el lote. Al completar, publicar el balance final y apagar el monitor.

## Soporte local

El script `tools/relay.cjs` usa Node y el sistema de archivos local. No invoca modelos, red, Git ni el juego. La programación y el envío de avisos los gestiona la aplicación Codex local. Hace falta que el equipo esté disponible. La prueba `node tools/relay.test.cjs` usa Node 24, un directorio temporal independiente y dos procesos competidores.

Desde la raíz web, `.coordination/native/relay.cjs` delega en el script nativo. El directorio privado contiene current.json y una carpeta por identificador con los acuses. Los hilos se resuelven desde el TEAM.json local de Beta 3 y no se publican.

| Orden | Efecto |
| --- | --- |
| `start ID roles...` | Abre otro lote tras la revisión anterior. |
| `status` | Expone el estado, los informes pendientes, las reservas y los hilos del lote. |
| `finish ID rol` | Exige REPORT.md en el directorio del agente y coordina el aviso único. |
| `claim ID luna` | Permite reintentar un aviso cuando el monitor ya comprobó la inactividad. |
| `ack ID` | Marca la revisión en curso. |
| `pause ID`, `resume ID` | Detiene o reanuda el relevo. |
| `close ID` | Cierra la supervisión del proyecto, no una fase intermedia. |
