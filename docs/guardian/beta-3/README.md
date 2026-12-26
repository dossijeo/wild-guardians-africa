# Beta 3 de escritorio · Candidata Windows

Base jugable `2be0eef3c`, con los seis biomas y el horizonte integrado. A6
permanece cerrado. La [victoria de A6](../performance/a6-campaign-20261219/README.md)
tuvo cuatro reanudaciones. En esta fase se busca completar una partida de
100 noches sin cambiar de compilación ni reanudarla para salvar un bloqueo.

## Compilación y distribución

Usar Node 20.19 y las dependencias de `npm ci`. Para probar el contenido
antes de compilar el instalador, elegir una ruta nueva.

```powershell
npm run build:webgpu -- .cache/beta3-windows
node tools/check_web_package.mjs .cache/beta3-windows --desktop
```

En Windows con la cadena de compilación de Tauri disponible, ejecutar
`npm run desktop:build`. El comando previo de Tauri genera WebGPU Worker
en `dist` y verifica los recursos, enlaces y tres workers del paquete.
El [flujo de Windows](../../../.github/workflows/windows.yml) instala el
paquete NSIS en modo silencioso en una máquina temporal de GitHub. Exige
una carpeta de instalación nueva y compara el SHA-256 del ejecutable
instalado con el esperado para el contenido de NSIS. Desde la carpeta instalada prueba
WebView2, minimizar y restaurar, y la persistencia al cerrar y reabrir.
Para acreditar el resultado, comprobar que esos pasos finalizaron bien
en la revisión elegida. Tras instalar, las pruebas de WebView2 en GitHub
solicitan SwiftShader para ejecutar WebGPU por software. El primer arranque
debe confirmar que el worker WebGPU ha dibujado un fotograma. Esta opción
se limita al entorno de pruebas y no se incluye en el instalador.

El instalador puede estar disponible como artefacto
aunque falle una prueba. La instalación interactiva y un equipo sin
WebView2 previo quedan fuera de ese recorrido.
Comprobar el backend efectivo en el equipo de destino sin opciones de QA.
Que el paquete contenga los workers no demuestra que la GPU los haya usado.

El verificador sin opción conserva los límites de itch.io. El paquete WebGPU
de referencia contiene 1.219 archivos, 1.005.478.465 bytes, 842 enlaces relativos
y 36 GLB de ejecución. Supera los límites del portal. Mantener la distribución
web separada de la decisión sobre la candidata Windows.

## Evidencia para aceptar la candidata

- Instalar en limpio, iniciar y verificar WebGPU o la alternativa disponible.
  Registrar hardware, versión y perfil. Probar minimizar, restaurar y salir.
- Completar la campaña continua con Draw activo, despertares y ataques del
  guardián. Comprobar también guardar, cerrar y continuar por separado.
- Jugar en los seis biomas. Revisar movimiento, selección, horizonte,
  animaciones y efectos, tutorial, menús, voces y cinemáticas.
- Comparar la respuesta de cámara y los parones perceptibles en partida nueva
  y avanzada. Medir RAM y VRAM tras varias vueltas al menú. Distinguir las
  pausas del jugador y los intervalos de envío de una congelación visible.
- Resolver los fallos críticos reproducibles. Anotar pruebas pendientes,
  hardware no probado y límites antes de pasar a beta cerrada.
