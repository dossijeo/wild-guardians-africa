# WebGPU con ASTC en la web

Para servir un mismo sitio a equipos con BC7 y a dispositivos Android con ASTC, usa un directorio de salida nuevo.

```sh
npm run build:webgpu -- dist-web-astc --astc
node tools/check_web_package.mjs dist-web-astc --desktop
```

El verificador usa `--desktop` para comprobar los Workers WebGPU sin aplicar el presupuesto de itch.io. El paquete web dual ocupa más espacio en el servidor. El comando de Windows sigue siendo `npm run build:webgpu`, con BC7 y sin copias ASTC. El servidor de desarrollo también usa el catálogo BC7.

## Selección en ejecución

La selección se hace con las capacidades habilitadas del dispositivo antes de pedir la textura o el banco. Se conserva BC7 cuando el dispositivo lo soporta. En su ausencia, `texture-compression-astc` habilita los bloques nativos ASTC 4×4 si el catálogo los ofrece. Si faltan ambas opciones, el Worker expande BC7 a RGBA. No se piden ambos formatos para compararlos.

El índice del mundo usa `sha256` para BC7 y `astcSha256` para ASTC. Los modelos del guardián y los cultivos comparten la geometría. Animales, trabajadores y centros seleccionan una sola variante de materiales y su banco de texturas. La compresión de bloques se aplica a las texturas 3D de estas rutas, no a imágenes de interfaz ni vídeos.

## Generación y comprobación

El empaquetador parte de las imágenes originales, incluidas las incrustadas en GLB. Genera mipmaps y convierte UASTC a bloques nativos fuera del juego. ASTC 4×4 y BC7 usan 16 bytes por bloque, con dimensiones de base múltiplos de cuatro. La primera generación recorre todo el catálogo. Las siguientes reutilizan los bloques verificados en `.cache/astc-4x4-uastc2-v1`. Cambia la versión del directorio si cambia la receta de codificación.

```sh
node --test tests/webgpu-native-astc.test.js tests/webgpu-biome-bc7.test.js tests/webgpu-campaign-memory.test.js
```

Para comprobar un móvil, sirve la salida por HTTPS. Confirma la característica en el dispositivo WebGPU y coteja en la red los nombres del índice y las peticiones a `astc/textures.bin`. Revisa terreno, vegetación con transparencia, guardián y personajes a distintas distancias. La prueba CPU recorre el formato y el transporte. La compatibilidad del navegador, el controlador y el resto de requisitos de WebGPU se comprueban en el dispositivo.
