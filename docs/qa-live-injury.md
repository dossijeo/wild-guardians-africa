# Lesiones y recuperación personal en incursiones reales

El [registro histórico de dca7657](qa/live-injury/directed.txt) recoge 55 pruebas
de lesiones, encuentros, locomoción y animación. La [aceptación actual](../tests/acceptance-live-injury.test.js)
incluye 25 escenarios de lesiones. Uno comprueba específicamente qué ocurre al
guardar y cargar después de recibir el segundo impacto durante la caída.

## QA-106, QA-108, QA-109 y QA-110

Los cuatro perfiles por cinco culturas pagan centro y mijo y llegan físicamente
a la tarea inicial. La semilla 4, la vista de incursión desde (5, 0) hacia
(0, 0) y un rinoceronte provocan dos impactos durante la huida, sin asignar posiciones, trayectorias,
golpes, clip ni lesiones. El crédito de 10.000 monedas, terreno plano sin props,
bounds de 48 m y cupo ordinario agotado son condiciones explícitas. Navigation
y las huellas culturales son de producción. El escenario no mide la frecuencia
de los encuentros ni cubre todos los obstáculos de cada bioma.

El ataque libera la tarea laboral. La primera colisión empuja entre 1,5 y 2 m a
terreno válido. La suma de impactos al trabajador y golpes o fallos contra
cultivos o estructuras coincide con el presupuesto gastado. El trabajador
permanece inmóvil durante Fall. Guardar y cargar con SaveRepository conserva
el estado y la pose. Una pausa de 30 s congela ambos.

El segundo impacto incapacita a la persona y fija su recuperación hasta el
día 4. Durante Fall o GetUp conserva la fase y la posición sin otro empuje.
Si está de pie, inicia una caída. Cargar nuevamente conserva la lesión.
La retirada empieza tras levantarse y usa Run al 35 %. En 0,5 s el trabajador
avanza hasta 0,28 m y su fase aumenta 0,175 s, también
en rutas con curvas. Llega a home con exactamente dos impactos, sin agresiones
adicionales ni reposición del cupo de carrera. Worker-actions carga y aplica
todos los clips a los cuatro rigs GLB originales; no hay nueva captura WebGL.

Las pruebas complementarias de encounters verifican barrido de trayectorias,
empuje que rodea una pared y truncamiento cuando no hay recorrido completo
válido. No se permite atravesar una barrera para cumplir artificialmente 1,5 m.

## QA-107, QA-111 y QA-112

Para cada perfil se avanza físicamente hasta el fin de incursión y el amanecer
del día 4, y se guarda antes de contratar dos personas del mismo perfil. La
persona lesionada mantiene su identidad y recuperación; su compañero está sano.
Con cinco tareas pagadas por dos trabajadores, el sano corre y el recuperado
camina sin gastar su cupo. Este último alcanza y completa una siembra y primer
riego reales: exactamente un WaterSatisfied para su cultivo.

Con el cupo establecido explícitamente en cero, una nueva incursión provoca
huida Run a velocidad ordinaria incluso durante recuperación, sin gastar ni
reponer metros. Después del cierre real de la jornada, contratar una sola persona
el día 5 conserva el mismo personId, ya recuperado, y no crea otra identidad ni
incapacita al perfil completo. Los planes naturales adicionales se desactivan
en esta prueba de contratos; las incursiones evaluadas son composiciones explícitas.

QA-105 conserva alcance parcial: las pruebas aisladas verifican una tirada por
encuentro, persistencia al cargar y 60 % sobre 5.000 muestras, pero esta matriz
integrada provoca colisiones obligatorias, no un paso frontal sin colisión.
