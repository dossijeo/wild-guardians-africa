# Wild Renderer en WebGPU

## Alcance

La aplicación SDL3 de Windows y la prueba web construyen el mismo descriptor público de SDL_GPU en `ui-pipeline.h`. Windows lo entrega a SDL con sus shaders de Direct3D. En el navegador, `pipeline.h` traduce el estado a la API C de WebGPU y enlaza los módulos generados desde `shaders/ui.hlsl`. La prueba usa cabeceras SDL3, sin un controlador WebGPU de SDL ni un motor de escenas adicional. La superficie procede del canvas de Emscripten.

El adaptador admite el subconjunto de estados implementado explícitamente. Rechaza, entre otros, las tiras sin formato de índice, wireframe, stencil y sesgo de profundidad. La UI tiene Z constante en cero y activa el recorte de profundidad para funcionar sin la extensión opcional de clamp. La cabecera de partida usa la misma función C++ de Wild UI que en Windows para el reloj, el saldo y el día. El empaquetador extrae las tres placas, el blanco y los glifos del atlas nativo. Conserva sus métricas y vuelve a colocar los recortes para evitar descargar los menús y las ilustraciones de las demás pantallas.

`hud.mjs` recibe valores confirmados con `publish(estado, ancho, alto, inglés)`. Conserva únicamente el último día, hora, saldo y parámetros de pantalla hasta el siguiente cuadro del navegador. La campaña sigue en su worker, incluso si se omite un dibujo. `ui-pass.h` conserva la textura, el sampler y el pipeline, amplía el búfer de vértices cuando se agota y reemplaza la profundidad cuando cambia el tamaño. El pase aún limpia el destino. Falta componer el mundo 3D y el resto de la interfaz.

## Compilación

Se ha probado con Emscripten 3.1.64 y cabeceras SDL 3.4.22. Usar la versión de `webgpu.h` del SDK. Este primer destino usa su API `USE_WEBGPU`. No se ha comprobado la compatibilidad con otras revisiones de Dawn. Partir de la raíz de Wild Runtime, con el entorno emsdk activo y los artefactos WGSL del destino `wild-shaders-ui` del proyecto de shaders. No modificar esos artefactos.

```sh
emcmake cmake -S webgpu -B "$GPU" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DWILD_SDL_INCLUDE="$SDL_INCLUDE" -DWILD_WGSL_DIR="$SHADERS/generated" \
  -DWILD_UI_ATLAS="$NATIVE_BUILD/bin/Release/wild-ui.wgu"
cmake --build "$GPU"
```

Para la simulación, usar el directorio de compilación nativo con sus cabeceras de movimiento generadas, y un directorio de salida web nuevo. El primer bloque usa el compilador Emscripten y el segundo usa el compilador de escritorio. Los scripts de empaquetado y el servidor local de pruebas usan Node en desarrollo. En el navegador solo se necesitan archivos estáticos con tipos MIME de módulos JS y WebAssembly, servidos por HTTPS o localhost.

```sh
emcmake cmake -S campaign-physics -B "$PHYSICS" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DWILD_JSON_DIR="$JSON_INCLUDE" -DWILD_GENERATED_DIR="$NATIVE_BUILD"
cmake --build "$PHYSICS" --target wild-campaign-worker
cmake -S . -B "$NATIVE_BUILD" -DWILD_CAMPAIGN_WASM_DIR="$PHYSICS" -DWILD_WEB_CAMPAIGN_DIR="$WEB"
cmake --build "$NATIVE_BUILD" --target wild-web-campaign
node webgpu/verify.cjs "$GPU" "$WEB" "$NATIVE_BUILD/raid-motion.json" "$PLAYWRIGHT_CORE" msedge
```

`PLAYWRIGHT_CORE` es la ruta absoluta al módulo de pruebas. El servidor temporal expone exclusivamente los archivos necesarios en loopback. La partida de prueba con incursión activa queda fuera del paquete. Para integrar en otro sitio conservar las rutas relativas de los archivos de `$WEB` y servir únicamente `index.html`, `hud.mjs`, `hud.wgu`, `wild-webgpu.js` y `wild-webgpu.wasm` del directorio gráfico. La página es un banco de validación. Comprueba los colores de un cuadro de prueba y el dibujo de la cabecera en tres resoluciones. El verificador conecta la cabecera a una partida, omite publicaciones durante los impactos, comprueba el cambio al amanecer y compara la misma zona después de reabrir el guardado. Solo el banco de validación lee píxeles y espera a la cola de la GPU.

## Contrato de campaña

Crear un worker de tipo módulo por sesión con `campaign-worker.mjs`. Enviar un único mensaje pendiente `{id,command}` con identificador entero positivo y acción de comienzo `{action:"start",snapshot}`. El guardado es una cadena. Esperar una respuesta `{id,frame}` con un ArrayBuffer transferido. La cabecera WGP1 ocupa 12 bytes, con longitudes de JSON UTF-8 y bloque de poses en dos enteros de 32 bits little-endian después de la firma ASCII. Verificar los recibos de avance antes de enviar tiempo adicional. Finalizar con `{action:"close"}` y esperar `{id,closed:true}`. Tratar un error como fatal y liberar el worker.

Las rutas de recursos se resuelven desde el módulo. Se descargan 22 archivos de movimiento al iniciar para mantener síncrona la admisión. Al primer uso, MEMFS recibe la propiedad de los bytes y se elimina la referencia de la caché. Falta medir coste de arranque y memoria, y decidir la residencia por demanda. Ninguna orden consulta el dispositivo gráfico.
