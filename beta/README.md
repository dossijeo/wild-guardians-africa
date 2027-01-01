# Wild Guardians Africa · Beta 0.2.0

![Wild Guardians Africa](google-play/destacado.png)

**En validación.** Las compilaciones de esta rama sirven para comprobar la entrega. La publicación y la apertura de la prueba cerrada corresponden a Gabriel.

| Destino | Material |
|---|---|
| Windows x64 | [Instalador, alternativa portátil y verificación](windows/README.md) |
| itch.io | [Subida y configuración](itch-io/README.md) · [Textos ES/EN](itch-io/textos.md) · [Portada](itch-io/portada.png) · [9 capturas web](itch-io/capturas/README.md) |
| Google Play | [Preparación de la prueba cerrada](google-play/README.md) · [Ficha ES/EN y notas](google-play/textos.md) · [Icono](google-play/icono-512.png) · [Destacado](google-play/destacado.png) · [6 capturas del Pixel](google-play/capturas/README.md) |
| Participantes | [Invitación, acceso, recorridos y plantilla para incidencias](testers/README.md) |
| Desarrollo | [Compilación y firma](compilacion.md) · [Pruebas, rendimiento y limitaciones](validacion.md) |

## Paquetes de control

Inicia sesión en GitHub para descargar los artefactos de Actions. Comprueba el commit del ensayo antes de comparar resultados. Los artefactos tienen caducidad. Las instrucciones y las imágenes de esta carpeta quedan en el repositorio.

- [ZIP WebGPU con la incorporación de las bestias](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53077945882/artifacts/18376844083) · [ZIP Windows](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53077945882/artifacts/18377430469) · revisión `1044aca4c`.
- [Primera compilación de Windows y WebGPU](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53074057645) · revisión `793710666`. [ZIP Windows](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53074057645/artifacts/18374513710) y [ZIP WebGPU](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53074057645/artifacts/18374977974). Anterior al instalador.
- [Control de la cadena Android](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53074463760) · revisión `88166c6f2`. El trabajo de firma se excluye de las ramas de prueba.
- [Instalador con el icono del guardián](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53077945882/artifacts/18376797115) · revisión `1044aca4c`. [Pruebas del instalador y paquetes de la misma revisión](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53077945882).

## Límites que conviene conocer

- **Windows.** El instalador es por usuario. El editor todavía no dispone de firma Authenticode en esta compilación. Puede aparecer una advertencia de reputación al descargar.
- **Web.** Hace falta WebGPU. La reanudación depende del almacenamiento del navegador. La prueba local del ZIP no sustituye a la comprobación en la página de itch.io.
- **Android.** La primera apertura de contenido puede requerir red. El porcentaje de rendimiento que figura en la opción de resolución procede del Zenfone 9. En Pixel 10a medimos mejoras inferiores. El rendimiento varía según escena, carga y temperatura.
