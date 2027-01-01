# Wild Guardians · Wild UI nativa

Para la beta de Windows, Android y WebGPU, consulta la [entrega](../../beta/README.md) y el [proceso de compilación](../../beta/compilacion.md). Las fases descritas a continuación documentan la migración.

Consulta el [estado y el plan de migración](docs/STATUS.md) y el [protocolo para medir una partida](docs/PERFORMANCE.md). Para auditar las voces del tutorial ejecuta `node native/wild-runtime/tutorial-audio-audit.cjs <ruta-absoluta-al-repositorio-web>` desde la raíz nativa. El inventario excluye las cinemáticas.

La fase 8 recupera los panoramas de día y noche de la Beta 3 WebGPU. Al girar la cámara cambian las nubes y las estrellas visibles. El agua refleja el entorno, las orillas siguen el relieve y la lava de Volcanes tiene su propia animación. Se mantienen los controles para amurallar el poblado, lanzar magias y defenderlo durante las incursiones.

La aplicación de Windows x64 usa C++, SDL3, SDL_GPU y Direct3D 12 para la ventana, el mundo y la interfaz. La variante integrada de campaña ejecuta las reglas en V8 dentro de la aplicación y usa WebAssembly para el motor espacial. La variante clásica incluye un proceso local de Node.js. Ninguna requiere instalar Node.js para jugar. La compilación todavía lo utiliza para preparar recursos y reglas.

## Abrir el menú

Descomprime el ZIP y ejecuta `wild-native.exe`. Mantén a su lado la DLL, los tres archivos de recursos y las carpetas `media`, `loading`, `defense`, `tutorial`, `world`, `engine` y `licenses`. Hace falta un controlador compatible con D3D12 y la biblioteca del sistema `D3DCompiler_47.dll`.

La build genera `tutorial/index.json` y 40 WAV mono de 24 kHz. Para probar el tutorial durante la partida, establece `$env:WG_NATIVE_TUTORIAL="1"` en PowerShell antes de lanzar el ejecutable y abre una partida nueva. El guardián 3D aparece a la izquierda del mensaje. Al activar la construcción del primer centro o la siembra inicial, puede volar hasta el lugar recomendado y señalarlo con la mano. Tú decides dónde colocar cada elemento. Toca o haz clic en el texto para avanzar. Con teclado, pulsa F6 para enfocar el mensaje y después Intro o Espacio. Si aparece Omitir, puedes seleccionarlo o pulsar S con el mensaje enfocado. La contratación no espera a la voz. Puedes quitar la variable con `Remove-Item Env:WG_NATIVE_TUTORIAL`. Esta vista previa es opcional mientras se completa la guía visual.

- **Juego nuevo** combina seis biomas y cinco culturas. Puedes ampliar cada imagen antes de elegir. Elige **Ver poblado** para empezar en un asentamiento fijo o **Terreno al azar** para buscar otro emplazamiento con semilla nueva. Intro sobre una cultura abre su poblado. La ranura se crea cuando la campaña acepta el mundo inicial.
- **Continuar** permite consultar las ranuras, importar una copia JSON de campaña o borrar una ranura local con confirmación. También puedes arrastrar un JSON al menú. La versión nativa guarda los datos por separado en el directorio de preferencias de SDL, bajo `Wild Guardians/Wild Native`. Para pruebas, `WG_NATIVE_PROFILE` permite elegir otro directorio. La aplicación no lee IndexedDB.
- **Opciones** conserva idioma, música, volumen, iluminación, luciérnagas, movimiento, calidad del menú y preferencias de calidad y resolución para el mundo.
- **Biblioteca** reúne tres laboratorios 3D, cinemáticas, dos galerías y los créditos tipográficos. Consulta los detalles más abajo.
- **Salir** abre una confirmación. El botón de cierre de Windows cierra directamente la aplicación.

## Jardín de carga

Juego nuevo, Continuar e Importar abren una parcela con cuatro plantas de maíz. Pulsa sobre terreno libre para sembrar. La cámara se detiene mientras tocas la escena y retoma la órbita al soltar. El reloj del guardado determina la iluminación. De día, un haz dorado ilumina el maíz y la tierra. De noche aparecen la luz azul, las estrellas y el ambiente nocturno. El límite es de 18 plantas, sujeto al espacio disponible. El jardín es temporal y no afecta a los recursos de la partida.

- **Cancelar** o **Esc** vuelve a la pantalla anterior. Si estabas creando una partida o importando una copia, se descarta la escritura provisional.
- **Continuar**, **Intro** o **Espacio** permiten terminar cuando aparece el botón. El jardín también avanza automáticamente tras unos segundos de inactividad. Los últimos brotes tienen tiempo de crecer antes del fundido.
- **Movimiento reducido** detiene la órbita y sustituye la subida de cámara por un fundido breve. El volumen de efectos controla el ambiente y la siembra.

La lectura del archivo y el cálculo de terreno se hacen en segundo plano. El porcentaje sigue el crecimiento del jardín. La transición espera a que el mundo y sus recursos estén preparados.

## Entrar en la partida

Al terminar la carga entras directamente en el poblado. Si eliges una ranura en **Continuar**, recuperas el día, la hora, el saldo y las pausas de la partida. La carga no crea otra ranura ni vuelve a reproducir el prólogo. Si el guardado es incompatible o la partida ya terminó, verás un aviso en el selector. El archivo original se conserva.

| Acción | Ratón o pantalla táctil | Teclado |
| --- | --- | --- |
| Desplazar | Arrastrar con el botón izquierdo o con dos dedos | Flechas |
| Girar e inclinar | Arrastrar con el botón derecho o con un dedo | Q y E para girar |
| Acercar y alejar | Rueda o pinza | + y − |
| Consultar la partida | Menú → Información de partida | I |
| Salir de la partida | Menú → Volver al menú → Volver | Esc abre el menú si no hay herramientas ni fichas abiertas |

Cada una de las 30 parejas de bioma y cultura tiene un emplazamiento fijo. La compilación combina las semillas, posiciones y orientaciones de `content/manifests/site-previews.json` con las geometrías de `public/content/villages.json`. El generador de terreno C++ usa la semilla elegida. Dos partidas nuevas en el mismo poblado comparten terreno y tienen ranuras independientes. La opción de terreno al azar busca un asentamiento al iniciar la sesión.

## Jugar en el poblado

1. Si acabas de empezar, localiza la caja del poblado. Pulsa **R** para recuperar el encuadre inicial. Si te alejas más de 24 m, también puedes pulsar **Al centro**.
2. Pulsa **Construir** o **B** y señala una zona libre. También puedes pulsar **N** para usar el lugar recomendado. La cámara se acercará al centro.
3. Pulsa **Cultivar** o **C**, elige una semilla y señala dónde quieres plantarla. Con teclado puedes usar **Tab** e **Intro** para elegir, desplazar la cámara con las flechas y pulsar **Intro** sobre el terreno marcado por la cruz. Durante el tutorial puedes seguir sembrando con el reloj de la partida detenido hasta que confirmes la primera contratación. El guía y el plazo para seguir sembrando funcionan en tiempo real. Pulsa **Terminar** para abrir la contratación o espera diez segundos desde la última siembra aceptada. Suma trabajadores con **+** y confirma. Puedes ampliar el equipo con **H** mientras esté disponible.
4. En la barra de reproducción de la esquina inferior derecha, el botón izquierdo pausa o reanuda la partida. El derecho alterna entre 1x, 2x y 5x. También puedes usar **P** y **X**. **R** centra la cámara e **I** abre Información.
5. Pulsa **S** o elige **Guardar copia** en el menú y espera la confirmación. Cada guardado crea otra ranura en **Continuar**. El cierre de la ventana descarta los cambios que no hayas guardado.

## Defender el poblado

- **Construir** o **B** después de colocar el primer centro abre la selección de centro y murallas. Elige un material y marca dos puntos sobre el terreno. El trazo muestra la dirección. El motor calcula los tramos que caben, asigna portones y cobra los tramos aceptados. La tarjeta indica el precio por tramo y el máximo según el saldo. **Esc** cancela antes del segundo punto.
- **Magia** o **M** abre los cuatro poderes. Usa **Crecimiento** y **Multiplicar** sobre cultivos vivos durante el día. Las áreas mágicas no pueden solaparse. **Escudo** y **Ataque** se desbloquean la primera noche.
- Pulsa la tarjeta blanca **Incursión** para enfocar una bestia. Pulsa **Ataque** y señala una bestia activa. Si ya está en el suelo debes esperar a que se recupere. El **Escudo** protege la zona elegida durante 20 segundos. Los segundos de la tarjeta indican la recarga de 90 segundos desde el lanzamiento. Si lanzas el Escudo en pausa, reanuda un instante antes de atacar.
- Cuando **Despertar** llegue a 100, señala una planta o un muro y confirma la bendición. Una planta bendecida favorece los cultivos cercanos y deja de ser cosechable. Un muro bendecido mejora la resistencia de sus vecinos. La confirmación empieza en **Cancelar**.
- Con teclado, **Tab** recorre las tarjetas e **Intro** selecciona. Usa el centro de pantalla para apuntar. El menú de poderes detiene el reloj. Tras elegir, el tiempo vuelve a correr salvo que hayas pausado con **P**. Si no se admite el guardado durante un impacto, espera a que el animal se recupere y pulsa **S** otra vez.

El juego usa los modelos y las animaciones de Beta 3. La recuperación parcial, los materiales y las sombras siguen en ajuste. Las reparaciones usan el movimiento de cosecha cuando falta la animación específica. Los cultivos y los daños cambian por etapas. Quedan pendientes los gestos de voz y la guía de hechizos del tutorial, las cinemáticas durante la partida y la validación de una campaña completa de 100 noches.

## Biblioteca

En **Cultivos**, elige una de las ocho especies, planta, cambia el ritmo de crecimiento y recoge la cosecha. En **Bastión**, alterna entre órbita y trazado, prueba muros y portones, golpea, repara o deshaz cambios. En **Destrucción**, explora cinco casas, aplica impactos, derrumba y reinicia. Los tres laboratorios presentan el paisaje del santuario difuminado tras un degradado. Al derrumbar un edificio, el sombreado del daño aparece gradualmente en las zonas afectadas. Los laboratorios guardan sus escenas en el perfil local, separadas de las campañas.

**Cinemáticas** presenta diez actos con cinco escenas cada uno, voz y subtítulos en español e inglés. El acceso sigue el progreso de las partidas locales, con un acto por cada diez noches y el último tras la victoria. Una instalación sin progreso muestra capítulos bloqueados. Puedes importar una copia de tu partida desde Continuar.

Las galerías permiten explorar biomas y culturas sin alterar el mundo seleccionado. **Créditos y licencias** contiene las licencias de Ga Maamli y Banga y la autoría de Banga.

## Controles

| Control | Acción |
| --- | --- |
| Ratón o toque | Pulsar y soltar en el mismo control. En las tarjetas, elegir y después pulsar el botón de avance |
| Flechas | Mover el foco. En los ajustes de luz, izquierda y derecha cambian el valor |
| Tab y Mayús + Tab | Recorrer los controles |
| Intro o Espacio | Activar el control. En la selección de partida, elegir la tarjeta y avanzar |
| Esc | Volver o pedir confirmación de salida desde el inicio |
| V | Ampliar la tarjeta seleccionada en el selector |
| F | Alternar pantalla completa |
| F2 | Alternar entre la interfaz y la cámara libre |

En cámara libre, las flechas giran e inclinan la vista y la rueda controla el zoom. Espacio pausa la animación, R restablece el encuadre y Esc cierra la ventana.

Al activar una puerta, la cámara se acerca a su terraza en 1,7 segundos. Esc invierte el recorrido de ida. Un clic, un toque, Intro o Espacio durante el recorrido lo completan sin activar otro control. Movimiento reducido cambia de encuadre de forma inmediata.

## Recursos

CMake ejecuta `convert-assets.cjs` en la compilación. Lee `public/content/menu.json` y usa el GLB indicado por `totem`, junto con `public/menu/art/sanctuary-*`. El modelo de referencia tiene 147.931 vértices y 85.356 triángulos. La altura se normaliza a 10 unidades como en `src/ui/wild-ui/totem.js`.

El conversor admite el formato concreto del santuario del juego, una malla GLB 2.0 sin compresión, con una primitiva indexada, posiciones, normales y UV en coma flotante e índices de 32 bits. El paquete WGN2 v1 guarda los vértices intercalados, los índices y seis imágenes en RGBA8. Tres de ellas contienen el color base, las normales y los canales de oclusión, rugosidad y metalicidad. Los archivos generados quedan fuera de Git.

El modelo original es estático. El movimiento procede de la cámara, la iluminación y las 43 luciérnagas. Cuatro de ellas iluminan la superficie a su paso. El suelo tiene sombra de contacto. Esta versión aún carece de sombras solares proyectadas y de antialiasing de geometría.

`convert-ui.cjs` prepara el atlas de la interfaz a partir de los TTF del juego, el logotipo, las imágenes de `selector.json` y los diseños de controles. Fontkit obtiene el contorno y las métricas de Banga en peso 700 y Ga Maamli en peso 400. Sharp rasteriza los glifos y las imágenes durante la compilación. Se incluyen las licencias tipográficas en el paquete.

El atlas WGUI v1 guarda dimensiones, rectángulos y métricas seguidos de una textura RGBA8. Wild UI compone el texto en UTF-8 con los glifos disponibles del atlas latino. Un mismo lote de triángulos dibuja imágenes, fondos y rótulos al final de la escena. El foco, la navegación y la detección de pulsaciones se calculan en C++.

El jardín reutiliza las cinco mallas de maíz de `wild-labs.wgl`. Los conversores de carga preparan los cuatro puentes de geometría, las texturas de terreno y montaña y tres sonidos. Las transiciones entre etapas se han alargado para que sean visibles durante el crecimiento acelerado.

## Compilar y comprobar

Se necesitan CMake 3.21 o posterior, Python 3.8 o posterior, Ninja, un compilador C++17 de Windows x64, SDL3 3.4 compartida, FFmpeg y Node con las dependencias del repositorio instaladas mediante `npm ci` para la conversión. Se han usado [LLVM-MinGW UCRT x64](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261215) y [SDL3-devel-3.4.22-mingw.tar.gz](https://github.com/libsdl-org/SDL/releases/tag/release-3.4.22).

La compilación completa y la de datos usan el mismo destino `wild-engine-data`. CMake ejecuta `tools/generate_balance.py` con los datos de `content/balance/`. Las herramientas de `campaign/` generan las plantillas, los emplazamientos, los contornos de los centros y las tablas de reglas. También se comprueba la altura de los trabajadores frente a las puertas. Si hay varios intérpretes de Python, puedes seleccionar uno con `-DPython3_EXECUTABLE=<ruta>`.

Para generar solo los datos desde la raíz del repositorio bastan CMake, Ninja, Python y los recursos de `public/`. Usa un directorio de compilación independiente. Si los recursos están en otro árbol, sustituye `$PWD` por la ruta de su raíz.

```powershell
cmake -S native/wild-runtime -B build/campaign-data -G Ninja -DWILD_CAMPAIGN_DATA_ONLY=ON "-DWILD_ASSET_ROOT=$PWD"
cmake --build build/campaign-data --target wild-engine-data
```

Los resultados quedan en `generated/`. Para compilar el núcleo WebAssembly, `campaign-physics` toma estas tablas de `WILD_GENERATED_DIR/generated` y requiere también las cabeceras de movimiento en `WILD_GENERATED_DIR`. La preparación de animaciones, el empaquetado web y las pruebas de referencia siguen usando Node.

Con `WILD_V8_ROOT` y la campaña integrada configurados, los controles de sesión, contratación, riego y cosecha se ejecutan en `campaign-controls/<configuración>`. CTest abre los ejecutables directamente. Los datos de partida se descomprimen durante la compilación. En una configuración Ninja se puede comprobar también el grafo de dependencias con estas órdenes.

```powershell
cmake --build <directorio> --target wild-live-test wild-live-control-test
ctest --test-dir <directorio> -R '^wild-(live(-control|-water|-harvest|-late-harvest)?|v8-graph)-test$' --output-on-failure
```

Para distribuir la variante clásica usa un ejecutable Node.js x64 con su licencia completa de la misma versión. Indica los archivos con `-DWILD_NODE_RUNTIME` y `-DWILD_NODE_LICENSE`. Por defecto se copia el ejecutable de compilación y se busca `node-license.txt` junto a `json.hpp`. FFmpeg solo convierte medios al compilar. CMake descarga la cabecera y licencia de nlohmann/json 3.12.0 y verifica sus hashes. Para compilar sin red, indica una carpeta con `json.hpp` y `json-license.txt` mediante `-DWILD_JSON_DIR`.

Desde la raíz del repositorio en PowerShell, con CMake, Ninja, Node y Clang en PATH, indica dónde descomprimiste el SDK. En un árbol parcial asigna a `$assets` la raíz del repositorio completo que contiene `public`, `src`, `content` y `node_modules`, incluido `src/world/wild-engine/spatial-savanna.wasm`.

```powershell
$assets = $PWD.Path
$env:WG_FFMPEG = (Get-Command ffmpeg.exe).Source
npm ci --prefix native/wild-runtime --ignore-scripts
$sdk = 'C:\SDK\SDL3-3.4.22\x86_64-w64-mingw32'
cmake -S native/wild-runtime -B .cache/native-win -G Ninja -DCMAKE_CXX_COMPILER=clang++ -DCMAKE_BUILD_TYPE=Release "-DCMAKE_PREFIX_PATH=$sdk" "-DWILD_ASSET_ROOT=$assets" "-DWILD_NODE_LICENSE=$assets\.cache\node-license.txt"
cmake --build .cache/native-win
ctest --test-dir .cache/native-win --output-on-failure -V
.\.cache\native-win\bin\Release\wild-native.exe
```

Para comprobar solo los controles sin GPU usa `ctest --test-dir .cache/native-win -R wild-menu-test --output-on-failure`. El test envía eventos SDL de teclado, ratón y dedo al menú. La prueba `wild-native-smoke` requiere una sesión gráfica de Windows. Comprueba el backend D3D12, la carga de recursos, la geometría de interfaz, el envío de cuadros y el cambio de tamaño.

El test de cámara `wild-journey-test` comprueba la curva, la inversión y el modo reducido. La prueba gráfica de entrada con `--smoke-input` activa el movimiento reducido e introduce eventos sintéticos en la cola de SDL y comprueba las pantallas resultantes en el ejecutable. Para validar una pantalla táctil física hace falta probarla en ese dispositivo.

## Antes de cerrar una migración

Usa la [guía de paridad](PARIDAD.md) para contrastar recorridos y registrar diferencias. El valle anima bruma, aves y cascadas en la GPU. La prueba `wild-atmosphere-test` usa el mismo renderizado del fondo en D3D12 con el encuadre fijo y mide las tres regiones por separado.
