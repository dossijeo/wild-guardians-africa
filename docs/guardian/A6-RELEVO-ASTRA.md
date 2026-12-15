# A6 · Entrega de Astra para Sol

> **Registro histórico.** El criterio operativo vigente es
> [A6 · Alcance y cierre vigentes](A6-CIERRE-VIGENTE.md); los pendientes y las
> restricciones de esta entrega no prevalecen sobre él.

**Relevo aplazado por Gabriel.** [Ampliación activa de arquitectura](A6-ASTRA-AMPLIACION.md). El corte siguiente conserva los resultados de la primera intervención.

Rama `codex/guardian-3d-animation`. Recibida de Sol en
`fc947ff2f1f4c70f3538215c61aa314e7231cd48`. Código de producto entregado en
`6e36de8802c1dee74bca46c99b23ade8ea2154f8`. Entrega con pruebas
`746637ea68788b4bcc3e9e72de252cac1080a4cc`. Solo se añade documentación después.
Sin cambios de producción al revelar G8. [Registro y comandos](A6-ASTRA.md).
Se conservaron los 13 cambios de trabajo ajenos al encargo.

## Decisión y evidencia

Game selecciona y reserva. La autoridad pide a Wild Engine que valide y
ejecute, y Draw presenta la asignación al reloj confirmado. Un recibo
describe a quién, qué recurso y qué instante acredita. No basta que otro
actor esté cerca, lejos o en la misma lista. Para añadir una variante,
cambiar la entrada de la fila y conservar su mismo criterio de aceptación.

| Familia | Antes | Propiedad, dueño y comprobación después |
|---|---|---|
| G1 | Incursiones completas por vías duplicadas en dos biomas. | Game verifica huella, cuota y refugio. El puente y Draw comprueban al mismo actor. Seis biomas, una planta consumida, 580 HP y una retirada por partida. Variar semilla y parcelas legales. |
| G2 | Tres rechazos en cuatro partidas. Al admitir los cuerpos, un bloqueo tras cinco golpes. | Game calcula el plan. WASM comprueba el barrido y rodea solo a un vecino estacionario con espacio. Cuatro animales, nueve golpes distintos y cierre con y sin defensa en Sabana y Desierto. Variar la posición de una defensa fija. |
| G3 | El segundo contrato bloqueaba el nacimiento. El relevo con Home en movimiento esperaba otra receta. | Game distingue refugiados, el motor comprueba cuerpos y reservas y Draw coteja la fuente tras esperar. Uno o dos contratados, regreso simultáneo y desvío de dos Farms enfrentados en ambos órdenes. Variar ocupación o vigencia de la reserva. |
| G4 | 80 HP y portón de 40 hacia muro ya tenían cobertura parcial. El sucesor dependía del bioma y de una variable global. | Game consume daño demostrado y selecciona de nuevo. El puente deriva el sucesor del golpe adquirido, WASM certifica barrido y huella y Draw coteja la procedencia. 80/60/40, muro → muro, muro → portón y portón → muro. Variar HP conservando la historia causal. |
| G5 | Un ataque corto durante Fall perdía al sucesor. | El punto de servicio, la propiedad y los plazos del motor delimitan la continuidad. Se comparan continuo, recarga y Game. Una lesión, centro a 540, salida del animal y vuelta a Idle. Variar duración dentro de la ventana física. |
| G6 | La versión del encuentro elegía la entrada de restauración del golpe. | El lector migra v6–v11, el escritor v12 guarda impactos y programas, WASM vuelve a acreditar el corredor. Rechaza tiempos, contadores y procedencia falsos. Variar el punto guardable. |
| G7 | Cortes dispersos y recuperación ligada al tipo de sucesor. | Autoridad retiene y Draw acredita el grupo. Antes de READY, tras GO sin envío, envío sin acuse y marcha. Un acuse antiguo no libera al sustituto. Variar el orden de entrega, conservar identidad y plazo de cada programa. |
| G8 | Dos reservas previas en 6d1ec5db5. | Empalizada comprada en el lado opuesto y recarga a 21,42 s dentro de Home y Retreat. Ambas pasaron sin modificar el motor. |

## Historial para revisar

- 6d1ec5db5 fijó la referencia. a52c1e78d y d325bcc21 sustituyeron las
  admisiones regionales de oleada y cultivo en raids, autoridad, puente,
  control de rutas y propuestas nativas.
- 8d970fa3f, cdeda2afb y 6e36de880 cambiaron los dueños de barrera y
  relevo, la admisión tras espera, el arranque, las comprobaciones en
  Surface y los registros de actores. Se retiraron el último sucesor global
  y la procedencia por día y especie de la hoja previamente dañada.
- 767668c39 y b46aba091 cambiaron los lectores y escritores de persistencia,
  contacto, restauración y ejecución nativa. Una entrada de restauración
  sustituye cuatro, una fuente estacionaria sustituye dos pares de tickets.
- decac0947, 62803ca3a y a9f417a3c documentaron acuses, tiempos físicos,
  pérdida real, oleada y reservas. e4579d674 y 746637ea6 verificaron al civil junto al
  atacante en NVIDIA y las esperas de 550 ms de G1 y G4.

## Cómo repetir

Node 20.19.0, Emscripten 3.1.64. En PowerShell desde la raíz, sin
variables QA heredadas. Sustituir la ruta de Node si procede. La primera
orden repite las reservas. La segunda cubre incursiones con pausa y
derrumbe con preparación retenida. Los comandos adicionales, las semillas,
las huellas de WASM y los requisitos de navegador están en el
[registro](A6-ASTRA.md). Vite usa `webgpu-worker`, Draw remoto y ciclo
nativo de trabajadores.

```powershell
& .cache/tooling/node20.exe --test --test-concurrency=2 --test-name-pattern 'reserved|Desert reload during Retreat' tests/native-pressure-wave-admission.test.js tests/native-farm-birth-approach-checkpoint.test.js
& .cache/tooling/node20.exe --test --test-concurrency=1 tests/native-sheltered-night-crops.test.js
& .cache/tooling/node20.exe --test --test-name-pattern 'second night carries' tests/native-desert-second-night-gate-ruin.test.js
git diff --stat fc947ff2f 6e36de880 -- src public/wild-engine tools/build-spatial-savanna-wasm.sh
```

El Host determinista con WASM real permite fijar retardos y entradas.
En Edge y GTX 1660 se verificaron [oleada](performance/astra-pressure-wave.json),
[portón con dos contratados](performance/astra-river-pair.json),
[Continuar v11/v12](performance/astra-encounter-v12.json) y
[pérdida de dispositivo](performance/astra-encounter-replacement.json).
No se repitió físicamente cada fila de la matriz. Los cuatro órdenes
de pérdida están cubiertos con cola determinista. Los binarios standalone
y pthread se cotejaron con el paquete. Las capturas usan standalone.
[Medición](performance/astra-encounter-timing.json) en la misma ventana
lógica de v11 y v12, mediana CPU Draw 5,37/4,59 ms y pases GPU 6,30/10,26 ms,
intervalo mediano 33 ms y máximos superiores a 3 s. No acredita 60 FPS.

## Límites y siguiente trabajo

- Una oleada de cultivos sobre terreno con defensa fija no cubre el asalto
  coordinado de varios animales a una hoja. El control de un agresor usa
  una sola huella móvil certificada y un único Home activo. El paso entre
  dos hojas móviles requeriría las dos reservas y sus barridos simultáneos.
  Los límites de catálogo de grupos y los casos regionales de porte diurno,
  escudo y ciertas huidas siguen en producción. Son límites de integración
  hasta que se demuestre una regla de diseño.
- El contacto de G5 conserva la capacidad de un impacto al civil y tres
  al centro. La autoridad de ejecución no se copia de los tickets de disco.
  La ruta de compatibilidad `legacyCropWave` exige prueba del destino para
  importar rutas anteriores sin checkpoint. La selección de Game conserva
  `targetForImpl` y la contabilidad `legacyFallbacks` si falta plan nativo.
  No se introdujo una ejecución alternativa para resolver los rechazos.
  La referencia eligió otras plantas posteriores en G2 y esperó otra ruta
  en G5. Se comprobaron efectos y repetibilidad interna, sin afirmar
  igualdad de tiempos y destinos entre motores.
- **e-R3 abierto**. Faltan dependencias de barrera compartida y ciclos
  de vida fuera de los grupos certificados. **e-R4 abierto**. Faltan
  recorridos ordinarios integrales con personajes y esperas físicas.
  **f-R4 abierto**. La aplicación coordinada de todas las mutaciones con
  preparación gráfica bloqueada no queda probada por estos relevos.

1. Repetir G2 con la compra y cámara documentadas. Para investigar asalto
   compartido, cerrar el acceso por construcción legal y registrar el
   primer destino real de Game. Si es barrera, seguir la reserva y el
   barrido de ambos actores hasta Draw. Si no lo es, no forzar ese destino.
2. Medir dónde se acumula la espera de Continuar en la ventana 21,06–26 s
   del auditor, separando preparación de recursos, cola del Host y GPU.
3. Volver a probar el cierre desde menú cuando termina la incursión
   de Gran Río y el civil pide su siguiente tarea. La parada pedida por
   la sonda durante una preparación fue rechazada. No se ha demostrado
   un fallo del menú público en ese punto.

Para cualquier variante nueva, reproducir antes de cambiar el motor.
Mantener un solo ejecutor por intención y añadir una prueba que permita
variar los datos sin dar permisos por nombre de escenario.
