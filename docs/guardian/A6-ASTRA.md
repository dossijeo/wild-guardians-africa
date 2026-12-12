# A6 · Generalización y relevo

## Referencia recibida

El 12 de diciembre de 2026 la rama local y origin/codex/guardian-3d-animation
coincidían en fc947ff2f1f4c70f3538215c61aa314e7231cd48. Sol terminó su turno
tras identificar Home18 en la recuperación de la ruina. Índice vacío, 13
modificaciones previas y artefactos locales excluidos del trabajo de Astra.
Sin limpieza de caché. GTX 1660 de 6 GiB, controlador 581.29. Emscripten 3.1.64.
Node 24.24.0 falla al analizar las importaciones JSON con assert. Usar
`.cache/tooling/node20.exe` (20.19.0). La cola de tests/helpers/native-production-authority.js
es determinista con WASM standalone, autoridad y Host reales. El perfil físico
requiere VITE_PRESENTATION_BACKEND=webgpu-worker, VITE_WEBGPU_REMOTE_DRAW=true
y VITE_WEBGPU_NATIVE_WORKER_LIFECYCLE=true.

SHA-256 de los binarios recibidos

- standalone 9b4bb7e5a6ef4a3a0aefd82a946ab8764145098450d523b214f04997cc1dec77
- pthread c0ecc372fa68110544c1864978c88521a27eb8cf0711bf1550a49d3560a7fca0

Controles iniciales con Node 20

```powershell
& .cache/tooling/node20.exe --test --test-name-pattern '80 HP|Moving peer retains' tests/native-great-river-palisade-attack.test.js tests/native-desert-second-night-gate-ruin.test.js
```

Dos aprobados y 36 omitidos por patrón. La tanda ampliada se registra aparte.

| Familia | Evidencia propia inicial en fc947ff2f | Estado |
|---|---|---|
| G1 | Incursiones ordinarias en los seis biomas | Por medir |
| G2 | Día 6, semilla 712. Cuatro facóqueros. Sabana sin defensa adquiere el primer recurso. Con compra, y en Desierto con o sin ella, tick rechaza un actor sin ejecutor al nacer la oleada. | Reproducido |
| G3 | Refugiado y conflicto físico | Por medir |
| G4 | Gran Río 712, 80 HP, nuevo intento desde un punto de servicio libre | Control positivo |
| G5 | Desierto, segundo centro y recargas en huida | Control positivo parcial |
| G6 | Formatos de encuentro históricos y escritura nueva | Por medir |
| G7 | Desierto, ruina adquirida antes del primer envío con compañero en marcha | Control positivo parcial |
| G8 | Reservas independientes sin usarlas en el diseño. G2 con otra geometría y material de defensa fija. G6 con otro instante interior en un solapamiento guardable. | Sin ejecutar |

### Primer rechazo de G2

Partida de prueba derivada de raid-pressure-v3-saved-night6, reloj diurno
299,95, sin plan nocturno previo para que Game genere presión vigente.
La compra de Zarzas (20,5)–(23,5) emitió WallChainBuilt. Intentarla a 600
es ilegal según permission. Vista [-120,-120,120,120], ojo (1,19), objetivo
(0,0), 25 regiones centradas en el origen y demanda adicional atendida.
Sin fijar cámara, el ensayo preliminar con regiones desplazadas al este no
encontró entrada con defensa en ninguno de los dos ejecutores y no permite
atribuir ese resultado a A6.

Con cámara fijada, el control Game elige plant-3/5/7/11 en Sabana y
plant-3/5/9/11 en Desierto, igual antes y después de comprar. En los tres
negativos nativos el último corte observado es 140,40 s. En
prepareShelteredRaidWave el filtro previo impide declarar los cuerpos.
El siguiente tick produce Native task game cohort contains an unsupported mover
con cero preparaciones. En la frontera de WASM hay otra condición independiente
de bioma en la declaración de cuerpos, tanto al nacer como al recargar.

Contraste local con Godot 4.3, scene/3d/navigation_agent_3d.cpp,
update_navigation (consulta de navegación y distancia al segmento, líneas
758–787 de la copia). Se conserva la consulta por origen, destino y capas
del mundo. La presencia de una pared por sí sola no prueba intersección.
Wild Engine conserva el barrido y la vigencia de la ruta completa, el reloj
y las reservas. No se traslada la consulta al bucle de dibujo.
