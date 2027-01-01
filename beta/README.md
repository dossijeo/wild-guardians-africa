# Wild Guardians Africa · Beta 0.2.0

![Wild Guardians Africa](google-play/destacado.png)

## Descargas de la beta

**[v0.2.0-beta.4](https://github.com/dossijeo/wild-guardians-africa/tree/v0.2.0-beta.4)** · [Compilación de los tres destinos](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53145376218) · [Huellas SHA-256](SHA256SUMS)

Inicia sesión en GitHub para descargar los archivos. Los enlaces de Actions caducan el **31 de enero de 2027**. Las guías, los textos y las imágenes se conservan aquí en el repositorio.

| Descarga | Tamaño | Archivo |
|---|---:|---|
| [**Instalador para Windows x64**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53145376218/artifacts/18403887952) | 732,8 MB | `Wild-Guardians-Africa-0.2.0-Windows-x64-Setup.exe` |
| [**Windows portátil**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53145376218/artifacts/18404442519) | 733,0 MB | `Wild-Guardians-Africa-Windows-x64.zip` |
| [**Juego web para itch.io**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53145376218/artifacts/18405130597) | 491,4 MB | `Wild-Guardians-Africa-WebGPU.zip` |
| [**Android para Google Play**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53145376218/artifacts/18404907639) | 618,7 MB | `Wild-Guardians-Africa-0.2.0-6.aab` |
| [**Fichas, capturas e invitaciones**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53149306914/artifacts/18406265367) | 80,9 MB | `Wild-Guardians-Africa-Fichas.zip` |

Los cuatro paquetes del juego proceden del mismo commit de `main`, [`065dec593`](https://github.com/dossijeo/wild-guardians-africa/commit/065dec593a4a2a6294fd56471896f56ca4cd8532). Para Google Play usa el **AAB firmado** con código de versión 6. Para itch.io sube el ZIP de WebGPU intacto.

## Qué probar en esta revisión

- **Tótem y biblioteca.** La web incluye el menú 3D, los ajustes, los tres laboratorios, las dos galerías y las cinemáticas que hayas desbloqueado.
- **Jardín.** Toca varias veces la misma zona de tierra. Si ya hay maíz, el juego busca otro hueco libre. Puedes volver al menú con **Cancelar**.
- **Siembra.** Al colocar el centro se conserva la cámara. **Cultivar** abre las ocho semillas. Elige una y coloca varios brotes hasta pulsar **Cancelar** o dejar pasar diez segundos.
- **Contratación.** En el tutorial, el guardián explica primero cómo elegir el equipo. Cuando termina la voz o avanzas hasta el final del mensaje se abre la contratación.
- **Reloj.** De día, si aún no has contratado personal para la jornada, el tiempo se detiene aunque pulses pausa y reanudes. Al confirmar la contratación, los granjeros ya caminan mientras el guardián habla. La falta de personal por sí sola no detiene la noche.
- **Murallas.** Elige un material y dibuja con un dedo. «Máx.» indica cuántos tramos puedes pagar descontando la reserva para jornales. Vuelve al inicio para cerrar un recinto de forma libre. Para corregir una esquina o quitar un tramo bloqueado, retrocede por la línea sin levantar el dedo. Un segundo dedo cancela el trazo y permite mover la cámara. Con ratón puedes marcar los dos extremos.
- **Color y compra.** La línea se vuelve roja cuando se detecta un obstáculo o falta presupuesto. En verde aún queda pendiente la comprobación del paso de los granjeros y, si hace falta, de la puerta. Al soltar, se construye todo el trazado que conservaste o se rechaza entero sin cobrar. El aviso indica el motivo. Si falta oro, muestra el coste y el importe disponible.
- **Resolución 3D.** En Windows, Android y web se empieza en **Nativa**. En **Opciones** también puedes elegir **WSR (80 %)**, **Bilineal (75 %)** o **Bilineal (50 %)**. La interfaz mantiene la resolución de salida.
- **Windows.** El juego empieza en pantalla completa a la resolución del escritorio. Para alternar con ventana pulsa **F** o usa **Opciones → Modo**. Puedes elegir y guardar el tamaño de ventana por separado.

| Resolución 3D | Jardín de carga | Selección de semilla |
|---|---|---|
| ![Selector de resolución con Nativa seleccionada](recorrido/resolucion.png) | ![Maíz y barra de carga en WebGPU](recorrido/jardin.png) | ![Ocho semillas durante el tutorial](recorrido/semillas.png) |

La carpeta de publicación reúne los textos, 18 capturas de tienda, el icono, la portada, el gráfico destacado y las invitaciones. Las tres imágenes de este recorrido son para la guía.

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
