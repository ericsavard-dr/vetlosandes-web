# App Veterinaria para computador

Programa de escritorio que abre la app desde sus propios archivos, sin depender de ningún sitio web.

## Armar el programa

```bash
npm install
npm run iniciar              # abrirlo en este equipo para probar
npm run windows              # dist/App-Veterinaria-<versión>-portable.exe (no se instala, solo se abre)
npm run windows-instalador   # instalador con accesos directos (hay que armarlo en Windows)
```

## Seguridad

- La página no tiene acceso a Node, corre aislada (contextIsolation y sandbox).
- Solo se sirven archivos de la carpeta `app/` del programa.
- Los enlaces externos (WhatsApp, correo, teléfono) se abren en el navegador del equipo.
- Se niegan los permisos de cámara, micrófono, ubicación y notificaciones.
- Sin firma de código todavía: Windows mostrará "Windows protegió su PC". Para venderlo, conviene comprar un certificado de firma.
