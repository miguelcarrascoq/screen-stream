# Historial de versiones

Espejo usa [Semantic Versioning 2.0.0](https://semver.org/lang/es/): `MAYOR.MENOR.PARCHE`.

- **MAYOR** cuando cambia algo que obliga a quien ya lo usa a adaptarse.
- **MENOR** cuando hay una función nueva y lo anterior sigue igual.
- **PARCHE** cuando se corrige un fallo o cambia un detalle que no agrega una función.

Este archivo sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). La versión publicada es la de `package.json`. Esa misma cadena queda en la app de Mac, en el instalador de Windows y en la ventana de control.

Un commit `feat` sube la menor, y `fix` o `perf` suben el parche. El hook `commit-msg` escribe la entrada en este archivo. `docs`, `chore`, `test` y el resto no cambian el número.

## [1.3.0] - 2026-12-15

### Añadido

- Espejo funciona con cualquier navegador de tele que decodifique H.264 o VP8.

## [1.2.0] - 2026-12-15

### Añadido

- La ventana de control usa el ancho del escritorio y el icono tiene fondo transparente.

## [1.1.0] - 2026-12-14

### Añadido

- El enlace de la tele termina en un código de seis dígitos.

## [1.0.1] - 2026-12-14

### Cambiado

- Icono propio de Espejo en macOS y Windows, en lugar del icono de Electron.
- La ventana de control muestra el número de versión.

### Corregido

- Las compilaciones de Mac quedan firmadas con Developer ID y notarizadas. Gatekeeper abre la app descargada sin el aviso de software no verificado.

## [1.0.0] - 2026-12-14

### Añadido

- Primera versión pública.
- Envío del monitor completo o de una sola ventana por WebRTC al navegador de una tele.
- App para Apple Silicon y para Intel, firmada con Developer ID, e instalador de Windows de 64 bits.
- Ventana de control en inglés y en español. La tele sigue el idioma del navegador.

### Conocido en esta versión

- Apple no notarizó las apps de Mac: faltaba un acuerdo vigente del equipo de desarrollo. Gatekeeper bloqueaba la primera apertura.
- El instalador de Windows no está firmado. SmartScreen avisa la primera vez.

[1.0.1]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.0.1
[1.0.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.0.0
[1.1.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.1.0
[1.2.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.2.0
[1.3.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.3.0
