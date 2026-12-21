# Paridad al migrar Wild Guardians

Para cada componente, antes de cambiarlo, identifica la versión de referencia y guarda una secuencia reproducible con los mismos ajustes. Repite el recorrido en la versión nativa. Anota por separado lo comprobado, las diferencias intencionadas y lo pendiente. Si falta un comportamiento, mantenlo abierto aunque las pruebas de arranque pasen.

1. Inventaría los estados y transiciones, incluidos los efectos que se ven antes de abrir o después de cerrar un panel. Anota entradas, preferencias, recursos, tiempos y tratamiento de errores.
2. Compara los dos recorridos con el mismo tamaño, idioma, encuadre y ajustes. Conserva capturas en reposo y vídeos de entrada, salida, cancelación y movimiento continuo. Para la animación, contrasta varias marcas de tiempo con la cámara fija y con la cámara en movimiento.
3. Comprueba los controles afectados en horizontal y vertical. Incluye la entrada por teclado, puntero y toque, pérdida de foco, cambio de tamaño, retorno y movimiento reducido. Indica si las entradas son sintéticas y qué hardware se utilizó.
4. Añade una prueba que detecte la pérdida de cada comportamiento verificable y comprueba su sensibilidad con el fallo original o con una copia de control. Conserva separadas las comprobaciones automáticas y la evaluación visual.
5. Registra revisión, plataforma, recursos, resultados y límites. No declares paridad completa mientras queden diferencias sin resolver.

## Comprobaciones del santuario

Referencias de cámara y controles en `src/ui/wild-ui/`, especialmente `journey.js`, `totem.js`, `sanctuary.js`, `menu.js` y `controls.js`. Para la presentación anterior a Wild UI se puede consultar `git show 35d886392:public/menu/native.js`. La bruma, las aves y el agua se recrean sobre la ilustración del valle. No se presupone que los tiempos de sus movimientos sean idénticos en todas las referencias.

| Área | Qué comprobar | Control disponible |
| --- | --- | --- |
| Inicio | Logo, cinco puertas alineadas al tótem, ayuda, recorrido del foco y confirmación de salida | `wild-menu-test` y `wild-native-smoke-input` |
| Cámara | Acercamiento y regreso de 1,7 s por cada terraza, inversión con Esc, salto con una pulsación, submenús sin otro viaje, F2, cambio de tamaño y movimiento reducido | `wild-journey-test` para el reloj. Revisar también el vídeo de las cinco rutas y los fundidos |
| Valle | Batido y planeo de ambas bandadas, deriva de bruma, caída del agua y espuma. Buscar siluetas residuales, cortes y deformación del terreno | `wild-atmosphere-test` compara regiones con la cámara fija a 0, 3 y 0 segundos. El movimiento de píxeles por sí solo no garantiza fidelidad visual |
| Escena | Relieve, materiales, luz diurna, brillo de puertas, luciérnagas, sombras, oclusión, figuras del primer plano y paralaje | `wild-native-smoke` verifica el envío de cuadros y el cambio de tamaño. Contrastar las imágenes en movimiento |
| Paneles | Seis biomas y cinco culturas, nombres, descripciones, precios donde correspondan, selección, imágenes sin recortes, foco y espacio entre elementos | Navegación con `wild-menu-test` y revisión del ejecutable en escritorio, vertical y horizontal bajo |

## Diferencias que siguen abiertas

- Juego nuevo llega a un resumen. Continuar muestra el estado vacío. Faltan la conexión con la simulación, las ranuras, la recuperación, la carga, los errores y la cancelación reales.
- La Biblioteca del prototipo es una galería de biomas y culturas. Faltan los laboratorios, las cinemáticas desbloqueadas y la vista de licencias.
- La interfaz está en español. Faltan la selección de idioma, música y sonido, calidad y resolución, preferencias persistentes y parte de los ajustes del santuario.
- Queda por contrastar la ampliación, la pantalla completa y los atajos Inicio y Fin, así como la accesibilidad con lector de pantalla, el escalado de pantalla y el tacto físico.
