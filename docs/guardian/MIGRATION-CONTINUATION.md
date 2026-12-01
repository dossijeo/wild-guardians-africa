# Continuación de la migración en OpenCode

El [script](../../tools/guardian/migration-support/continue-session.mjs) espera a
que termine el turno en curso y usa `opencode run --session` para enviar el
siguiente turno a **la misma conversación**, sin abrir otra. Comprueba que la
sesión pertenece a este checkout y que la rama sigue siendo
`codex/guardian-3d-animation`. No cambia el modelo, confirma permisos ni usa `--auto`.

Desde la raíz, en PowerShell con Node 20+ y la CLI V2 disponible:

```powershell
node tools/guardian/migration-support/continue-session.mjs run $env:OPENCODE_SESSION_ID 12
node tools/guardian/migration-support/continue-session.mjs status $env:OPENCODE_SESSION_ID
node tools/guardian/migration-support/continue-session.mjs stop $env:OPENCODE_SESSION_ID
```

Si la terminal es externa, pasa el ID explícito de la conversación. Si `opencode`
no está en `PATH`, configura `OPENCODE_CLI_PATH` con la ruta de la CLI V2.
`stop` evita el próximo turno; no interrumpe el que ya se está ejecutando.
Quita el archivo `.stop` que indica el script para volver a armarlo.

Se detiene ante un turno fallido/interrumpido, si no hay un commit nuevo, si el
objetivo registra explícitamente `Estado: **completado**`, o al alcanzar 12 turnos
por defecto (configurable hasta 100) u 8 horas. No interpreta los checklists como
porcentajes ni edita el objetivo. Si el servicio o el proceso se reinician, no
hay reanudación persistente garantizada. Un archivo `.lock` residual solo debe
retirarse después de comprobar que el PID ya no existe.
