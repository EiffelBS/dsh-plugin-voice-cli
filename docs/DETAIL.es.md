# Voice CLI

Hable en lugar de escribir: Voice CLI transcribe su micrófono al borrador del chat con modelos locales de audio.cpp, y puede leer el borrador o las respuestas terminadas del asistente en voz alta con una voz local de síntesis de voz.

## Dictar

- Haga clic en **Dictar con Voice CLI** (el micrófono en la barra de herramientas del cuadro de mensaje), hable y haga clic de nuevo — o use el atajo — para detener. La transcripción se inserta en el cursor, lista para revisar: no se envía nada hasta que pulsa **Enviar**, y la grabación nunca sale de su equipo.
- Cancelar descarta un dictado en curso; si una transcripción llegó al lugar equivocado, el botón de deshacer recupera la última inserción.
- La parada por silencio opcional termina un dictado en modo alterno tras una pausa y transcribe cada segmento hablado en orden mientras sigue grabando.

## Escuchar en voz alta

- **Escuchar el borrador** lee lo que escribió (o acaba de dictar) con la voz de lectura seleccionada. Cada respuesta terminada del asistente recibe además su propio botón **Escuchar** junto a sus acciones.
- Dos ajustes opcionales leen automáticamente en voz alta: **Leer la transcripción después de insertarla** y **Leer automáticamente las respuestas del asistente**. Solo se lee el texto que acaba de terminar — nunca el razonamiento, las llamadas a herramientas ni las respuestas antiguas a las que vuelve al desplazarse —, y un nuevo dictado siempre detiene cualquier lectura en curso.

## Atajos y opciones de voz

- **Voice CLI: iniciar o detener el dictado** y **Voice CLI: deshacer la última transcripción** son editables en el diálogo de atajos de teclado de DSH. El atajo de dictado puede funcionar como alterno o como pulsar para hablar: manténgalo mientras habla y suéltelo para transcribir.
- El botón **Opciones de voz** junto al micrófono cambia el modelo de reconocimiento, la voz de lectura y el historial sin salir del cuadro de mensaje.

## Ajustes

Abra **Plugins → Voice CLI**: indique el programa de audio.cpp y su carpeta de modelos (**Detectar automáticamente** encuentra el programa por usted), elija los modelos de reconocimiento y de lectura, descargue modelos desde el catálogo integrado y ajuste el modo de dictado, la parada por silencio, la duración de la grabación y el alcance de la lectura. Si falta audio.cpp, una instalación guiada puede encargar la configuración a una nueva sesión de DSH.

## Requisitos

- audio.cpp no está incluido: descargue la última versión para Windows, macOS o Linux desde https://github.com/0xShug0/audio.cpp/releases/latest, descomprima todo el archivo y conserve sus carpetas junto al programa.
- Solo modelos de voz GGUF de un solo archivo, guardados en su carpeta de modelos.
- Un micrófono y permiso del navegador para usarlo. Todo funciona en local: los modelos, la transcripción y la síntesis de voz nunca salen de esta máquina.
