# Espejo QM43C

Transmite la pantalla de un Mac o un PC con Windows por WebRTC y la reproduce a pantalla completa en el navegador de una Samsung QM43C (Tizen 7.0). La página de la tele es solo el reproductor.

Puedes compartir el monitor completo o una sola ventana. Con una ventana, el resto del escritorio no sale en la tele: puedes seguir trabajando en otras apps encima.

## Requisitos

- macOS o Windows 10, con Node.js 22 o superior
- El equipo y la QM43C en la misma red local (Ethernet en la tele, si puedes)
- En macOS, permiso de Grabación de pantalla. Windows no pide ese permiso

## Arranque

```bash
npm install
npm start
```

La consola imprime una dirección por cada IPv4 de la red local, en el idioma del sistema. Por ejemplo:

```text
Open this URL on the TV:
  http://192.168.1.23:9477/v/……/
```

Ábrela en el navegador de la QM43C. En la ventana de control elige **Entire screen** o **One window** y pulsa compartir. El preset **Smooth** (1280×720 a 30 fps) es el de baja latencia. **Sharp** sube a 1080p30.

## Una ventana

Elige **One window**, selecciona la ventana y compártela. En la tele ocupa la pantalla. Si la proporción no coincide, quedan bandas, sin recortar la app.

Esa ventana tiene que seguir abierta y sin minimizar. Si se minimiza, la tele se queda sin imagen. Otras ventanas pueden taparla en el escritorio: no entran en la imagen. El puntero se ve cuando está sobre la ventana compartida.

No se pueden juntar todas las ventanas de un programa en una sola imagen. Se elige una.

Al compartir el monitor completo, la ventana de control también se ve si está encima. Márcala para ocultarla al empezar. Command+Shift+M en el Mac, o Ctrl+Shift+M en Windows, la muestra otra vez. Al compartir una sola ventana, esa casilla no hace falta: la ventana de control no forma parte de la captura.

## Idioma

Inglés es el idioma por defecto. Si Windows o macOS están en español (`es`, `es-CL`, `es-419` u otro `es*`), el control abre en español. El selector **English / Español** guarda la elección en ese equipo y no vuelve a seguir el idioma del sistema.

La tele no tiene selector. Usa el idioma de su navegador: español si el televisor está en español, inglés en cualquier otro caso.

## Binarios

`npm run dist:mac` genera dos archivos en `dist/`: `Espejo-1.0.0-arm64-mac.zip` (Apple Silicon) y `Espejo-1.0.0-mac.zip` (Intel). Dentro está `Espejo.app`. `npm run dist:win` genera `Espejo Setup 1.0.0.exe`, el instalador de Windows de 64 bits.

Esos archivos no van al repositorio. No hay una página pública de descarga: hay que pasar el zip o el instalador a quien vaya a usarlo.

La firma de Apple no se puede hacer desde Linux. Hace falta un Mac con el certificado **Developer ID Application** en el llavero, y luego notarizar. La cuenta de desarrollador, por sí sola, no firma el archivo. Sin firma, la primera vez en el Mac se abre con clic derecho sobre Espejo → Abrir. El permiso de Grabación de pantalla hay que dárselo a **Espejo**, no a Electron.

El instalador de Windows tampoco está firmado. SmartScreen avisa; se continúa con Más información → Ejecutar de todas formas. El certificado de Apple no firma ejecutables de Windows.

## Permiso en el Mac

La primera captura pide Grabación de pantalla. Si no llega imagen:

1. Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla
2. Activa Electron, o la terminal desde la que ejecutaste `npm start`
3. Cierra la app y vuelve a abrirla

En Windows no hay ese paso.

No se envía audio. En el navegador de la tele, mezclar audio y video agranda el buffer y la latencia.

## En la QM43C

El motor de la tele es Chromium 94 (el firmware puede actualizarlo). Abre el navegador integrado, entra la URL de la consola y deja esa página en pantalla. El video ocupa todo el viewport. Cualquier tecla o toque pide pantalla completa, por si el navegador no lo estaba.

La URL lleva un token de la sesión. Sin ese token la página no existe, así que otro equipo de la red no ve la imagen solo con conocer el puerto.

## Qué se prioriza

- Solo video, códec H.264, sin candidatos mDNS (la tele no resuelve `*.local`)
- Sin servidores STUN ni TURN: la conexión es directa en la LAN
- Tope de 30 fps y escala hacia abajo, para que el decodificador de la QM43C no acumule frames
