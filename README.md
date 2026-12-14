# Espejo QM43C

Transmite la **pantalla completa del Mac** por WebRTC y la reproduce a pantalla completa en el navegador de una Samsung QM43C (Tizen 7.0). La página que se abre en la tele es solo el reproductor: los píxeles son el monitor elegido, con el escritorio, las ventanas y el puntero.

## Requisitos

- macOS con Node.js 22 o superior
- El Mac y la QM43C en la misma red local (Ethernet en la tele, si puedes)
- Permiso de Grabación de pantalla

## Arranque

```bash
npm install
npm start
```

La consola imprime una dirección por cada IPv4 de la red local, por ejemplo:

```text
Abre esta URL en la tele:
  http://192.168.1.23:9477/v/……/
```

Ábrela en el navegador de la QM43C. En la ventana del Mac elige el monitor y pulsa **Transmitir este monitor**. El preset **Fluido** (1280×720 a 30 fps) es el de baja latencia. **Nítido** sube a 1080p30.

La ventana de control también se ve si está sobre el monitor que transmites. Márcala para ocultarla al empezar, o muévela a otro monitor. Command+Shift+M la muestra otra vez.

## Permiso en el Mac

La primera captura pide Grabación de pantalla. Si no llega imagen:

1. Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla
2. Activa Electron, o la terminal desde la que ejecutaste `npm start`
3. Cierra la app y vuelve a abrirla

No se envía audio. En el navegador de la tele, mezclar audio y video agranda el buffer y la latencia.

## En la QM43C

El motor de la tele es Chromium 94 (el firmware puede actualizarlo). Abre el navegador integrado, entra la URL de la consola y deja esa página en pantalla. El video ocupa todo el viewport. Cualquier tecla o toque pide pantalla completa, por si el navegador no lo estaba.

La URL lleva un token de la sesión. Sin ese token la página no existe, así que otro equipo de la red no ve el escritorio solo con conocer el puerto.

## Qué se prioriza

- Solo video, códec H.264, sin candidatos mDNS (la tele no resuelve `*.local`)
- Sin servidores STUN ni TURN: la conexión es directa en la LAN
- Tope de 30 fps y escala hacia abajo, para que el decodificador de la QM43C no acumule frames
