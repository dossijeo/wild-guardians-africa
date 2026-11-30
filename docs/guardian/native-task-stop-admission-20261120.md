# Admisión y relevo de control para Task25

Task25 utiliza la misma transacción de admisión que Stroll12 y Farm24. La autoridad conserva la plantilla que preparó el consumidor y exige un recibo de ese tipo para iniciar el cierre. Después de la espera, revalida la propuesta nativa. Confirma la pose y publica el recibo final si la revalidación conserva los propietarios de los recursos.

El canal directo distingue la plantilla, la aceptación de la espera y la atestación confirmada. Rechaza un recibo que mezcle familias. La liberación de Task25 exige una única atestación proyectada para la frontera confirmada y el mismo conjunto de actores y cuerpos. El recibo acompaña al único paquete que preparó la parada.

Chromium consulta el progreso del cerrojo sobre el estado del búfer identificado por el token y retira las esperas sólo al avanzar el contador correspondiente. Wild Guardians conserva la frontera del canal y el permiso de presentación existentes. El nuevo tipo pasa por esas comprobaciones de identidad y vigencia. [Código de Chromium](https://github.com/chromium/chromium/blob/128.0.6613.119/gpu/command_buffer/service/sync_point_manager.cc#L259-L295) · [Resolución de tokens](https://github.com/chromium/chromium/blob/128.0.6613.119/gpu/command_buffer/service/sync_point_manager.cc#L407-L428).

Las dos pruebas nuevas usan autoridad WASM y un canal directo real. El recorrido válido avanza la Task durante la preparación y confirma la pose actual sin cambios de chunks. La prueba adversa mezcla un campo de Farm24 en el recibo de espera y verifica que el cuerpo siga en marcha y que la reserva se cancele. El receptor de la prueba representa la espera de la GPU con un doble.

Quedan habilitar el tipo de paquete en Surface y Host, validar su primer dibujo y conectar el disparo ordinario desde Game. Los criterios e-R3, f-R4 y C4 permanecen abiertos.

Las dos pruebas iniciales fallaron porque faltaba la entrada Task25. La selección final pasó 245 pruebas en 20 archivos y la compilación de producto terminó correctamente. Se conservaron los binarios WASM. [Evidencia de validación](performance/native-task-stop-admission-20261120/manifest.json).

## Muro durante una tarea adquirida, 30 de noviembre

En `681039d88`, `worker-900011` tiene Task14 adquirida para `task-1000001`, una cosecha de mijo en `(-14, 11.8)`. Desde `(-14, 5.862)` su recorrido cruza un tramo de zarzas solicitado entre `(-17, 9.2)` y `(-11, 9.2)`. Game, WASM y el canal directo del Host reproducen `Native structure preflight requires an unsupported route stop`. El rechazo conserva el cuerpo en su recorrido, la asignación, las 116 estructuras y el saldo previo. SHA-256 del recibo `e924663a5db616102b0dd01403077982ebdb0e61cf4055ff201e47e2475c51d0`.

En un ensayo privado con cola GPU determinista, Stop25 conserva la pose y la asignación al preparar y adquirir el muro. El mundo pasa de 116 a 119 estructuras. Al reconciliar el trabajador, el marcador pasa a `pending-resources` sin una ruta preparada y el trabajador queda detenido. Con la proyección de Stop25 conservada, la continuación actual pasa por Idle20. El observador de `releaseTask` registra a `t=10.55` que el trabajador ya no tiene tarea, el cultivo sigue vivo y la cosecha queda sin dueño. El mismo trabajador reclama después esa cosecha con el cuerpo 1 y entrega una caja. La entrega única en este fixture de un trabajador no acredita continuidad de la asignación. SHA-256 del recibo `421e08d1c842414bf1a2bb7ac6446211bd1762d23c6b3901b77582dbd20782ef`.

El siguiente control debe conservar el dueño de la cosecha desde la parada hasta que se adquiera el corredor alternativo, incluir un segundo trabajador elegible y acreditar una sola entrega. El caso sin corredor alternativo y la cancelación de Build requieren controles propios. Detour comprueba la validez del corredor actual y vuelve a pedir ruta hacia el destino vigente. [Replanificación de rutas en Detour Crowd v1.6.0](https://github.com/recastnavigation/recastnavigation/blob/v1.6.0/DetourCrowd/Source/DetourCrowd.cpp#L958-L982).
