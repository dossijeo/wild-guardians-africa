# Wild Guardians Africa · Beta 0.2.0

![Wild Guardians Africa](google-play/destacado.png)

## Descargas de la beta

**[v0.2.0-beta.8](https://github.com/dossijeo/wild-guardians-africa/tree/v0.2.0-beta.8)** · [Compilación en Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53206674722) · [Huellas SHA-256](SHA256SUMS)

Inicia sesión en GitHub para descargar los archivos. Los enlaces de Actions caducan el **31 de enero de 2027**. Las guías, los textos y las imágenes se conservan aquí en el repositorio.

| Descarga | Tamaño | Archivo |
|---|---:|---|
| [**Instalador para Windows x64**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53206674722/artifacts/18429006508) | 732,8 MB | `Wild-Guardians-Africa-0.2.0-Windows-x64-Setup.exe` |
| [**Windows portátil**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53206674722/artifacts/18429076979) | 733,1 MB | `Wild-Guardians-Africa-Windows-x64.zip` |
| [**Juego web para itch.io · Beta 8**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53206674722/artifacts/18429132807) | 491,6 MB | `Wild-Guardians-Africa-WebGPU.zip` |
| [**Android para Google Play · Beta 7**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53181893202/artifacts/18420351315) | 618,8 MB | `Wild-Guardians-Africa-0.2.0-9.aab` |
| [**Fichas, capturas e invitaciones · Beta 7**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53186655848/artifacts/18420019625) | 85,0 MB | `Wild-Guardians-Africa-Fichas.zip` |

Windows y WebGPU corresponden a la [beta 8](https://github.com/dossijeo/wild-guardians-africa/commit/a7fcb80810838bf91bea0840707a87bb35300f0e). Android y las fichas siguen en la beta 7 mientras se verifica la nueva entrega.

Para itch.io, sube `Wild-Guardians-Africa-WebGPU.zip` intacto. Comprueba en la vista previa que el guardián señala **Construir** y **Cultivar** al escuchar las instrucciones de una partida nueva.

## Novedades de la beta 8

- El guardián aparece con el efecto de las magias, vuela hacia los botones del tutorial y después baja al terreno.
- Los extremos del muro se ajustan a la fachada. Si un quiebro bloquea la entrega, el aviso se mantiene al prolongar el trazo. La ruta completa se comprueba al soltar. [Pruebas de construcción](seguimiento-juego.md).
- En web, la introducción aprovecha los intervalos en que hay suficiente vídeo almacenado para adelantar la carga. Si se termina de preparar la partida, se pasa directamente al campo. En el jardín se puede seguir plantando mientras quede tierra libre con suficiente separación.

| Construir | Cultivar |
|---|---|
| ![El guardián señala Construir](recorrido/guia-construir.png) | ![El guardián señala Cultivar](recorrido/guia-cultivar.png) |

## Carga desde el menú

El juego aprovecha el tiempo que pasas en el menú para preparar la partida. Puedes pulsar **Nueva partida** o **Continuar** en cuanto aparezca el tótem.

- **Web.** Se adelantan el selector y el jardín, seguidos de los cielos, los cultivos, el guardián y los cuatro granjeros. Si el navegador indica ahorro de datos, conexión móvil o una velocidad efectiva 3G o inferior, se espera a que hagan falta. [Ver tiempos y pruebas con caché vacía](carga.md).
- **Android.** En wifi sin tarifa medida, el menú solicita a Google Play los paquetes comunes que faltan. La elección de bioma y cultura sigue determinando qué otros recursos se descargan. [Guía de prueba](testers/README.md).

## Qué probar durante la partida

- **Guardar.** Abre el menú de la partida y elige **Guardar**. Al volver a guardar se actualiza la misma ranura. Las copias de versiones anteriores se conservan. En web, si otra pestaña ha cambiado la partida, se rechaza la escritura para proteger el progreso más reciente.
- **Opciones en partida.** Cambia la resolución 3D, activa o silencia la música y ajusta las voces y los efectos sin salir del campo. **Volver** te devuelve al menú de partida.
- **Tótem y biblioteca.** La web incluye el menú 3D, los ajustes, los tres laboratorios, las dos galerías y las cinemáticas que hayas desbloqueado.
- **Jardín.** Toca la tierra donde quieras plantar, incluso en los bordes con bruma. Si ya hay una planta demasiado cerca, el toque se descarta. **Cancelar** vuelve al menú.
- **Inicio en web.** Durante la preparación del motor verás el valle y un brote iluminado. El jardín permanece disponible mientras se cargan el guardián, el centro de trabajo de la cultura elegida, los cuatro perfiles de granjero y las etapas y transiciones de los cultivos. La primera carga puede tardar más según la conexión.
- **Cámara.** Puedes moverla durante la narración del tutorial. Cuando el centro de trabajo sale de la vista, pulsa **Al centro** para regresar al primero que siga en pie. También puedes pulsar **R**. Si aún no tienes centro, volverás al poblado. Si saltas la indicación del tutorial y construyes con **Lugar recomendado**, el edificio puede quedar fuera de la vista. Pulsa **Al centro** para localizarlo.
- **Siembra.** Al colocar el centro se conserva la cámara. **Cultivar** abre las ocho semillas. Elige una y coloca varios brotes hasta pulsar **Cancelar** o dejar pasar diez segundos.
- **Contratación.** En el tutorial, el guardián explica primero cómo elegir el equipo. Cuando termina la voz o avanzas hasta el final del mensaje se abre la contratación.
- **Reloj.** De día, si aún no has contratado personal para la jornada, el tiempo se detiene aunque pulses pausa y reanudes. Al confirmar la contratación, los granjeros ya caminan mientras el guardián habla. La falta de personal por sí sola no detiene la noche.
- **Acciones y magias.** Tras usar una herramienta o lanzar una magia, puedes elegir otro objetivo hasta cancelar o dejar pasar diez segundos de inactividad. Cada uso vuelve a comprobar el coste y la disponibilidad. Las acciones que piden confirmación la siguen pidiendo.
- **Murallas.** Elige un material y dibuja con un dedo. «Máx.» indica cuántos tramos puedes pagar descontando la reserva para jornales. Vuelve al inicio para cerrar un recinto de forma libre. Los extremos pueden entrar ligeramente en un edificio para aprovecharlo como parte del cierre. Para quitar una sección o corregir una esquina, retrocede sin levantar el dedo. El trazo admite un margen lateral al deshacer. Un segundo dedo cancela el trazo y permite mover la cámara. Con ratón puedes marcar los dos extremos.
- **Color y compra.** La línea se vuelve roja cuando se detecta un obstáculo o falta presupuesto. En verde aún queda pendiente la comprobación del paso de los granjeros y, si hace falta, de la puerta. Si las divisiones de una recta son demasiado cortas para la puerta, el juego intenta redistribuirlas sin mover las esquinas ni cambiar el precio. Deja espacio para caminar a ambos lados de la puerta. Al soltar, se construye todo el trazado que conservaste o se rechaza entero sin cobrar. El aviso indica el motivo. Si falta oro, muestra el coste y el importe disponible.
- **Resolución 3D.** En Windows, Android y web el valor inicial es **WSR (80 %)**. Se respeta la selección guardada. En **Opciones** también puedes elegir **Nativa**, **Bilineal (75 %)** o **Bilineal (50 %)**. La interfaz mantiene la resolución de salida.
- **Windows.** El juego empieza en pantalla completa a la resolución del escritorio. Para alternar con ventana pulsa **F** o usa **Opciones → Modo**. Puedes elegir y guardar el tamaño de ventana por separado.

| Menú de partida | Ajustes sin salir del campo | Resolución activa |
|---|---|---|
| ![Menú de partida](recorrido/menu-partida.png) | ![Opciones durante la campaña](recorrido/opciones-partida.png) | ![WSR seleccionado en verde](recorrido/resolucion-partida.png) |

| Lugar recomendado durante el tutorial | Centro musgum recién construido |
|---|---|
| ![El guardián señala dónde construir](recorrido/lugar-centro.png) | ![El centro aparece sin mover la cámara](recorrido/centro-musgum.png) |

| Resolución 3D | Jardín de carga | Selección de semilla |
|---|---|---|
| ![Selector de resolución con Nativa seleccionada](recorrido/resolucion.png) | ![Maíz y barra de carga en WebGPU](recorrido/jardin.png) | ![Ocho semillas durante el tutorial](recorrido/semillas.png) |

La carpeta de publicación reúne los textos, 18 capturas de tienda, el icono, la portada, el gráfico destacado y las invitaciones. Las imágenes de este recorrido son para la guía.

![Preparando Wild Guardians en web](recorrido/preparando.png)

[Ver el arranque en pantalla vertical](recorrido/preparando-vertical.png)

| Maíz en el borde del jardín de día | Maíz en la bruma nocturna |
|---|---|
| ![Jardín durante la carga de día](recorrido/bruma-dia.png) | ![Jardín con luz nocturna](recorrido/bruma-noche.png) |

[Tiempos de carga y pruebas de descarga en web](carga.md)

## Guías de publicación

La publicación en las tiendas y la apertura de la prueba cerrada quedan en manos de Gabriel. Para volver a generar los archivos, sigue la [guía de compilación](compilacion.md).

| Destino | Material |
|---|---|
| Windows x64 | [Instalador, alternativa portátil y verificación](windows/README.md) |
| itch.io | [Subida y configuración](itch-io/README.md) · [Textos ES/EN](itch-io/textos.md) · [Portada](itch-io/portada.png) · [3 capturas ES](itch-io/capturas/es/README.md) · [9 capturas EN](itch-io/capturas/README.md) |
| Google Play | [Preparación de la prueba cerrada](google-play/README.md) · [Ficha ES/EN y notas](google-play/textos.md) · [Icono](google-play/icono-512.png) · [Destacado](google-play/destacado.png) · [6 capturas del Pixel](google-play/capturas/README.md) |
| Participantes | [Invitación, acceso, recorridos y plantilla para incidencias](testers/README.md) |
| Desarrollo | [Compilación y firma](compilacion.md) · [Pruebas, rendimiento y limitaciones](validacion.md) |

## Límites que conviene conocer

- **Windows.** El instalador es por usuario. El editor todavía no dispone de firma Authenticode en esta compilación. Puede aparecer una advertencia de reputación al descargar.
- **Web.** Hace falta WebGPU. La reanudación depende del almacenamiento del navegador. La prueba local del ZIP no sustituye a la comprobación en la página de itch.io.
- **Android.** La primera apertura de contenido puede requerir red. Las mejoras medidas con WSR en el Pixel 10a y el Zenfone 9 fueron diferentes. El rendimiento varía según escena, carga y temperatura.
