# A6 · Alcance y cierre vigentes

**Actualización de criterios · 15 de diciembre de 2026**

Este documento fija el alcance operativo de A6 y prevalece sobre las
condiciones anteriores incompatibles de MIGRATION-OBJECTIVE, A6-CHECKLIST,
A6-ASTRA-AMPLIACION y sus documentos subordinados. No altera el balance ni el
diseño del juego, salvo las simplificaciones explícitas que se indican aquí.
Las evidencias previas se conservan para diagnóstico y regresión; no convierten
cada variante ensayada en un requisito permanente. No implica que A6 esté
terminado ni autoriza reactivar a Sol o el objetivo autónomo por sí solo.

## 1. Objetivo de producto

Terminar la migración del juego que ya funcionaba a WebGPU, en la rama
`codex/guardian-3d-animation`. El producto aceptado es una partida real con
el renderizador WebGPU Worker y Draw activos, no un simulador aislado.
No reconstruir Wild Engine ni rediseñar mecánicas funcionales sin una necesidad
demostrada para este objetivo.

Wild Engine y Game conservan sus responsabilidades de simulación y reglas; hay
una sola autoridad por intención, un único mecanismo general de navegación y
ejecución y una única aplicación de las consecuencias. Las diferencias entre
especies, perfiles, poblaciones, materiales, biomas y cantidades se representan
mediante datos, capacidades y parámetros. No introducir recetas ni admisiones
por combinaciones concretas de entidad, semilla, terreno, tarea o instante.
Varias entidades deben funcionar sin topes artificiales de casos de prueba.

## 2. Simulación y presentación independientes

- La simulación y su reloj avanzan sin aguardar GPU, carga de recursos, READY,
  GO, primer dibujo, ACK, fences, drenajes ni preparación gráfica. Una pausa
  solicitada por gameplay sigue siendo una pausa normal; una espera del visor
  no lo es.
- El renderer consume el estado lógico vigente y sus marcas de tiempo. Puede
  descartar preparaciones vencidas, interpolar, acelerar o saltar la parte
  visual atrasada para ponerse al día. No reproducir cada fotograma perdido ni
  detener o rebobinar la simulación para obtener paridad visual.
- El efecto lógico, daño, gasto, ingreso, recogida, guardado o cierre de una
  incursión nunca depende de confirmar un fotograma. Los cuerpos, sus rutas y
  las reservas realmente necesarias tienen un único dueño; las confirmaciones
  gráficas no son permisos sobre el gameplay.
- La pérdida de Draw o de dispositivo reconstruye la presentación desde el
  estado actual sin detener el mundo y sin duplicar efectos. Comprobar la
  recuperación funcional, no todas las permutaciones posibles de acuses.
- Mantener la preparación separada del dibujo, reutilizar recursos cuando
  proceda y evitar sincronización CPU/GPU por fotograma. La GPU reproduce las
  animaciones y movimientos con los datos del plan y reloj disponibles, sin
  lecturas o verificaciones continuas innecesarias. Corregir desfases con una
  publicación acotada o ante un cambio pertinente; no imponer exactitud
  milimétrica al instante de una pose.

## 3. Equivalencia funcional y simplificación

- No se exige determinismo global, coincidencia de semillas/trazas con WebGL,
  de tiempos exactos, trayectorias, elección de blancos equivalentes, fases de
  animación o poses intermedias. Sí se exige que las acciones sean válidas,
  que las cuotas, costes, daños y entregas se apliquen correctamente una vez,
  que se respete la lógica del juego y que las partidas avancen sin bloqueos.
- Portones: para la simulación y la navegación solo tienen dos estados,
  abierto/cerrado (además de la destrucción ordinaria de una defensa). El
  dibujo puede animar la transición, sin autoridad física sobre el reloj.
  Evitar cerrar sobre un cuerpo mediante una regla sencilla de ocupación si
  hace falta. No se requieren ángulos parciales persistidos, barridos de hoja
  móvil, reservas temporales exactas, inversión de motores ni reconstrucción
  de sus poses entre guardado, recarga y pérdida de dispositivo.
- Ragdoll: durante una caída, el estado lógico persistible es «en el suelo».
  Restaurar una pose en el suelo y continuar la recuperación/huida que
  corresponda; conservar lesión, salud y consecuencias. No serializar ni
  reconstruir con exactitud fotogramas, huesos ni dinámica de la caída.
- Huida con carga: abandonar la caja y correr según las reglas vigentes;
  no inventar una secuencia especial para cada especie, orientación o fase
  del transporte. La consecuencia económica y el estado de la caja deben
  seguir siendo coherentes.
- Para un problema complicado, preferir una regla general sencilla y
  funcional a multiplicar comprobaciones y casos especiales. Si una pequeña
  imprecisión visual o un orden distinto no afecta al juego, es admisible.
  No eliminar protecciones que evitan errores reales sin una alternativa
  funcional más sencilla.
- Guardar y cargar el estado lógico y reconstruir lo visual desde él; no
  conservar programas gráficos históricos ni exigir que una recarga reproduzca
  exactamente la ejecución sin interrupción. Las partidas válidas no deben
  perder progreso por este cambio.

## 4. Prioridad y validación de cierre

Trabajar en este orden, sin convertir pruebas ni optimizaciones aisladas en
hitos de producto:

1. Conectar y ejecutar el backend WebGPU Worker/Draw por el flujo real del juego
   (Nueva partida, Continuar y retorno a menú), sin rutas privadas de QA ni
   depender del fallback histórico para funcionalidades esenciales.
2. Verificar los ciclos ordinarios con trabajadores, animales, cultivos,
   defensas, magias, economía, daños, huida y final de incursión en escenarios
   representativos. Variar datos, perfiles y terreno mediante el mismo motor;
   no exigir el producto cartesiano de todas las combinaciones.
3. Demostrar al menos una campaña completa y exitosa desde Nueva partida
   hasta el cierre de la noche 100, con el renderer WebGPU real conectado
   y dibujando durante la partida. Se permite automatizar controles y acelerar
   el juego mediante mecanismos válidos, no saltar al día 100 ni sustituir
   Draw con un arnés headless o una simulación de recibos. Registrar backend
   efectivo, dispositivo, avance, resultado, muestras de dibujo y errores.
   Las campañas anteriores sin Draw son regresión útil, no este hito.
4. Verificar mediante pruebas acotadas una recarga real, preparación gráfica
   retenida y pérdida/reconexión de dispositivo: progreso del motor,
   presentación que se pone al día y ausencia de efectos duplicados. No exigir
   que se reconstruya el mismo primer cuadro ni la misma edad de cada clip.
5. Medir el rendimiento del juego integrado en condiciones comparables:
   dispositivo real, misma configuración visual y escena/carga representativa,
   tiempo de frame, FPS, picos perceptibles y atribución CPU/GPU. Mantener el
   objetivo existente de 60 FPS (16,67 ms/frame) como referencia; no contabilizar
   microbenchmarks del simulador como rendimiento del juego. Priorizar
   bloqueos, sincronizaciones, carga y cuellos de botella que afecten al jugador.
   Si el objetivo de rendimiento no se alcanza, registrar la brecha real y
   resolver los cuellos relevantes; no sustituir la medición por optimizaciones
   indefinidas de microsegundos ni declarar cumplido un umbral no medido.

La condición de cierre es evidencia integrada de los cinco puntos anteriores,
con reglas generales, sin fallos críticos de progreso, corrupción de partidas,
duplicación de efectos o renderizado incompatibles con la experiencia de juego,
y con el rendimiento integrado medido y evaluado. No declarar A6 cerrado ni
100 % por conteo de tests, commits o campañas headless. Si queda una brecha
material de rendimiento que no se resuelve con trabajo acotado, elevarla a
Gabriel para decidir el umbral aceptable, en vez de prolongar A6 indefinidamente.

## 5. Control del alcance

Conservar la evidencia anterior sin perseguir todos sus cortes exactos.
e-R3, e-R4 y f-R4 mantienen sus identificadores, pero pasan a evaluarse por
integración funcional, recorrido real y desacoplamiento de presentación,
respectivamente, no por la reconstrucción exacta de programas previos.
No reabrir entregables por diferencias puramente visuales o de traza.

Congelar el alcance de aceptación y la selección de regresión al comenzar
la fase de cierre. Un caso nuevo bloquea solo si descubre una causa general
que impide cumplir un criterio de esta especificación. Reproducir esa causa,
corregir el mecanismo compartido y probar una variante representativa.
Registrar diferencias menores y casos límite no críticos para QA posterior;
no añadir automáticamente familias W/G ni sustituir una reserva aprobada por
otra indefinidamente. Una ampliación de alcance requiere decisión de Gabriel.

Conservar cambios ajenos y trabajar únicamente en la rama indicada. Informar
de qué se ha probado en juego real, qué solo en pruebas aisladas y qué no se
ha validado. Este cambio documental no certifica que el código actual cumpla
la simplificación ni ninguno de los hitos pendientes.
