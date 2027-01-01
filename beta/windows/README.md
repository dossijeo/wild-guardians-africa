# Windows · Instalación de la beta

[Volver a las descargas](../README.md)

El juego es para Windows x64, con una tarjeta y un controlador compatibles con Direct3D 12. La edición de escritorio incluye la campaña, el motor y los recursos. Para el primer arranque, extrae el ZIP o ejecuta el instalador. No hacen falta Node, Python ni una cuenta de desarrollador.

## Pantalla

Al abrir el juego por primera vez se usa **Pantalla completa** sin bordes a la resolución del escritorio. En **Opciones → Modo** puedes alternar entre **Ventana** y **Pantalla completa**. La tecla **F** hace el mismo cambio. **Tamaño de ventana** conserva tu elección al cambiar de modo y al reiniciar el juego.

**Resolución 3D** empieza en **WSR** si el perfil no tiene un ajuste guardado. WSR reconstruye la imagen desde el 80 % del ancho y el alto. Las dos opciones bilineales usan un 75 % o un 50 % en cada eje. La interfaz conserva la resolución de salida.

## Instalar

1. Guarda **Wild-Guardians-Africa-0.2.0-Windows-x64-Setup.exe** desde la ejecución indicada en el índice. Comprueba su huella antes de abrirlo.
2. Cierra el juego si estaba abierto. Ejecuta el instalador desde tu cuenta de Windows. El acceso del menú Inicio se incluye siempre. El del escritorio es opcional.
3. Abre **Wild Guardians Africa** desde Inicio. El primer control recomendado es comenzar una partida, llegar a la primera siembra, cerrar y volver con **Continuar**.
4. Para actualizar, cierra el juego e instala la nueva versión con la misma cuenta. Para desinstalar, busca el juego en **Configuración → Aplicaciones → Aplicaciones instaladas**.

La ruta de instalación es `%LOCALAPPDATA%\Programs\Wild Guardians Africa`. Las partidas están separadas en `%APPDATA%\Wild Guardians\Wild Native`. Para respaldarlas, cierra el juego y copia esa segunda carpeta. La desinstalación conserva el perfil.

## Comprobar la descarga

En la carpeta de descarga, abre PowerShell y ejecuta

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Wild-Guardians-Africa-0.2.0-Windows-x64-Setup.exe
```

Compara los 64 caracteres del resultado con la huella de ese mismo instalador en [la lista de huellas de esta beta](../SHA256SUMS). Si hay una diferencia, descarta el archivo. La huella comprueba que la descarga es la esperada. No acredita por sí misma quién la firmó.

Esta beta de Windows carece de firma Authenticode de editor. Windows puede identificarla como aplicación desconocida. Si el equipo bloquea el archivo, conserva la protección y comunica el mensaje junto con la versión. No desactives SmartScreen, Smart App Control ni el antivirus. [Cómo trata SmartScreen los programas nuevos](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

## Usar el ZIP portátil

Extrae **Wild-Guardians-Africa-Windows-x64.zip** en una carpeta nueva. Abre `wild-campaign-app.exe` directamente desde ella. No separes la DLL ni las carpetas de recursos. El ZIP usa el mismo perfil que la instalación normal. Cierra una versión antes de abrir la otra.

[Receta para reconstruir y probar los paquetes](../../tools/beta/WINDOWS.md)
