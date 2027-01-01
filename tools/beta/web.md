# Beta jugable en WebGPU

La compilación usa PowerShell 7.3 o posterior en Windows x64, las herramientas de Windows del mismo flujo y los recursos creados por su objetivo de CMake `wild-campaign-package`. Mantén las dependencias de Node instaladas con el fichero de bloqueo de la raíz, incluida sharp. Hace falta Python para iniciar la instalación del [SDK de Emscripten](https://emscripten.org/docs/getting_started/downloads.html). El empaquetador usa después el Python del SDK.

Desde la raíz del checkout, con Node, Python, CMake y Ninja en PATH, usa las rutas de la compilación Windows recién generada. En este ejemplo el directorio de compilación se llama build y el SDK de SDL se ha extraído bajo sdk.

```powershell
./tools/beta/build-web.ps1 `
    -NativeBuild ./build -Runtime ./build/bin/Release -JsonDir ./build/vendor `
    -SdlInclude ./sdk/SDL3-3.4.22/x86_64-w64-mingw32/include `
    -Tools ./sdk/web -Output ./out/web -Jobs 2
```

`-Output` debe ser nuevo y estar fuera del árbol de recursos. Si no existe `-Tools`, el script instala DXC, Tint y Emscripten 3.1.64 en un directorio dedicado. Para reutilizar un SDK de Windows activado con la misma revisión de emsdk se puede indicar `-Emsdk <ruta>`. El parámetro opcional `-Meshoptimizer <ruta>` apunta al código fuente de meshoptimizer 1.3 utilizado por la compilación nativa.

El script genera WGSL a partir del HLSL del checkout y compila tanto la presentación como el worker de campaña. Aplica la lista de distribución que valida `stage-play.cjs`. El tótem interactivo usa el menú C++ compilado a WebAssembly. El jardín comparte el controlador, la distribución de los botones, las animaciones y los shaders de carga con los clientes nativos. Los laboratorios leen el [catálogo compartido](../../native/wild-runtime/lab-rules.json). Los dos motores gráficos necesitan adaptadores distintos para sus materiales y sus comandos de dibujo.

Los bancos de actores WGA y las mallas WGL se comprimen con Brotli. Otras cargas binarias se comprimen con Deflate. El empaquetador verifica la recuperación de los originales byte a byte. Las vistas previas de biomas y culturas usan WebP de calidad 95 y mantienen sus dimensiones. Las capas cinematográficas se convierten a WebP de calidad 81 con sus dimensiones originales. Las máscaras del efecto de dibujo se convierten a WebP de calidad 95 y al tamaño del lienzo que las consume, 512 × 288. Las pistas y el vídeo de apertura se copian sin recodificar. Los módulos usan la extensión .js en el ZIP para que el servidor entregue un tipo MIME de JavaScript.

El archivo para itch.io es **Wild-Guardians-Africa-WebGPU.zip**. Lleva index.html en la raíz y rutas relativas. El proceso comprueba los CRC, los [límites de itch.io](https://itch.io/docs/creators/html5) y la presencia de las 60 combinaciones de inicio. Deja el resumen en web.json y la suma SHA-256 junto al ZIP. Los tiempos y el orden del ZIP están fijados para que los mismos bytes de entrada den el mismo archivo. El subdirectorio work contiene las compilaciones intermedias y queda fuera del ZIP. Este paso solo produce archivos locales.

El proceso de empaquetado ejecuta los controles de sesión y de presentación de WebGPU con los datos que acaba de generar. Se comprueban también la carga del tutorial, los puntos de inicio, los intervalos de audio y la carga de los recursos del juego. Un fallo detiene la creación del ZIP.

## Carga desde el menú

A los 600 ms de mostrar el tótem, el lector del paquete web empieza por el selector y el jardín. Después solicita los cielos, los cultivos, el guardián y los cuatro granjeros. Mantiene una sola descarga anticipada de baja prioridad y conserva los archivos comprimidos hasta que el juego los pide. Al confirmar la partida deja de iniciar descargas anticipadas. El lector normal aprovecha las que ya están en curso.

Si el navegador informa de ahorro de datos, conexión móvil o velocidad efectiva 3G o inferior, la carga espera a que el juego necesite los recursos. Con 2 GB de memoria declarada o menos se anticipan únicamente el selector y el jardín. Ocultar la pestaña detiene el inicio de nuevas descargas. Al entrar en la partida o cancelar la carga se liberan los archivos pendientes.

## Comprobación local

Con Edge, WebGPU y la ruta al módulo playwright-core disponible en la variable PLAYWRIGHT_CORE, ejecuta desde la raíz del checkout la prueba de partida y reanudación. Usa un servidor temporal en loopback con soporte de rangos HTTP para el vídeo y la música. También se puede extraer el ZIP en una carpeta vacía y pasar esa ruta como primer argumento.

```powershell
node ./native/wild-runtime/webgpu/play-test.cjs ./out/web/work/site "$env:PLAYWRIGHT_CORE"
```

El navegador necesita WebGPU, Web Crypto, WebAssembly SIMD, DecompressionStream y un contexto seguro. Al servir el juego en un directorio distinto, comprueba los tipos MIME de JavaScript y WASM, las respuestas HTTP 206 de los bancos de música, la reproducción del vídeo de apertura y los permisos de guardado de la página embebida.
