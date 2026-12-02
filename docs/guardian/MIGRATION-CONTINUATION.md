# Continuación de la migración en OpenCode

El [continuador](../../tools/guardian/migration-support/continue-session.mjs)
usa la cola de OpenCode V2, no `opencode run`. Windows lo ejecuta una vez por
minuto, sin ejecuciones solapadas ni límite de horas o turnos. Solo actúa en
la sesión indicada, en este checkout y en la rama `codex/guardian-3d-animation`.
No cambia modelo ni permisos. El temporizador no depende del proceso de
OpenCode; requiere que este usuario esté conectado en Windows.

```powershell
node tools/guardian/migration-support/continue-session.mjs install <ses_…> <ruta-cli-V2.exe>
node tools/guardian/migration-support/continue-session.mjs status <ses_…>
node tools/guardian/migration-support/continue-session.mjs stop <ses_…>
node tools/guardian/migration-support/continue-session.mjs resume <ses_…>
```

La tarea `WildGuardiansMigration-<ses_…>` sigue instalada al detener envíos.
`stop` no interrumpe turnos en curso ni retira mensajes ya admitidos. Antes de
enviar, el continuador guarda el ID del mensaje bajo `.git/migration-continuation/`;
un error de transporte no genera otro ID para el mismo turno. Mientras haya
trabajo en curso o en cola, espera. Si termina un turno sin progreso registrado
en un commit, o falla/interrumpe, no consume turnos en bucle: espera un nuevo
turno exitoso. El estado `completed` impide nuevos mensajes cuando el objetivo
está marcado explícitamente como completado.

`seed` permite sembrar un mensaje detrás de un turno en curso o rearmar una
pausa por falta de progreso. No duplica mensajes pendientes ni anula `stop`.
Si se usa manualmente, debe hacerse antes de instalar la tarea o con ella desactivada.
