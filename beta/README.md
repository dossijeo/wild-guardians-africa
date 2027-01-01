# Wild Guardians Africa · Beta 0.2.0

![Wild Guardians Africa](google-play/destacado.png)

## Descargas de la beta

**[v0.2.0-beta.1](https://github.com/dossijeo/wild-guardians-africa/tree/v0.2.0-beta.1)** · [Compilación de los tres destinos](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084380014) · [Huellas SHA-256](SHA256SUMS)

Inicia sesión en GitHub para descargar los archivos. Los enlaces de Actions caducan el **31 de enero de 2027**. Las guías, los textos y las imágenes se conservan aquí en el repositorio.

| Descarga | Tamaño | Archivo |
|---|---:|---|
| [**Instalador para Windows x64**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084380014/artifacts/18378933835) | 732,8 MB | `Wild-Guardians-Africa-0.2.0-Windows-x64-Setup.exe` |
| [**Windows portátil**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084380014/artifacts/18379902286) | 733,0 MB | `Wild-Guardians-Africa-Windows-x64.zip` |
| [**Juego web para itch.io**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084380014/artifacts/18379537970) | 485,9 MB | `Wild-Guardians-Africa-WebGPU.zip` |
| [**Android para Google Play**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084380014/artifacts/18380218637) | 618,7 MB | `Wild-Guardians-Africa-0.2.0-3.aab` |
| [**Fichas, capturas e invitaciones**](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084770603/artifacts/18378269471) | 73,3 MB | `Wild-Guardians-Africa-Fichas.zip` |

Windows, WebGPU y Android proceden del mismo commit de `main`, [`870252ea7`](https://github.com/dossijeo/wild-guardians-africa/commit/870252ea7c35c28d10a0e43bafbcb1ad15bc2096). Para Google Play usa el **AAB firmado** de la tabla, con código de versión 3. Sube el ZIP de WebGPU intacto a itch.io.

El [paquete de fichas ampliado](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084770603) reúne 18 capturas, el icono, la portada, el gráfico destacado y los textos. Añade tres capturas web en español a las quince de la primera entrega. La ampliación no cambia el juego.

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
- **Android.** La primera apertura de contenido puede requerir red. El porcentaje de rendimiento que figura en la opción de resolución procede del Zenfone 9. En Pixel 10a medimos mejoras inferiores. El rendimiento varía según escena, carga y temperatura.
