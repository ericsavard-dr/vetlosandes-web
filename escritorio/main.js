// App Veterinaria para computador (Windows, Mac, Linux).
// Abre la misma app web desde los archivos del programa, sin depender de ningún sitio web.
// Seguridad: sin acceso de la página a Node, contexto aislado, sandbox, y solo se abren en el navegador los enlaces externos.
const { app, BrowserWindow, protocol, net, shell, session } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const ESQUEMA = 'appvet';
protocol.registerSchemesAsPrivileged([{ scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const RAIZ = path.join(__dirname, 'app');
const EXTERNOS = /^(https:\/\/(wa\.me|api\.whatsapp\.com|www\.google\.com\/maps)|mailto:|tel:)/;

function ventana() {
  const w = new BrowserWindow({
    width: 1280, height: 820, minWidth: 360, minHeight: 560, title: 'App Veterinaria', backgroundColor: '#fdfcfa',
    icon: path.join(RAIZ, 'iconos', 'icono-512.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: true }
  });
  // Enlaces externos (WhatsApp, sitio de la clínica, correo, teléfono): en el navegador del equipo, nunca dentro de la app.
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?:|mailto:|tel:)/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ESQUEMA + '://')) return;
    e.preventDefault(); if (/^(https?:|mailto:|tel:)/.test(url) || EXTERNOS.test(url)) shell.openExternal(url);
  });
  w.loadURL(`${ESQUEMA}://app/index.html`);
}

app.whenReady().then(() => {
  // Archivos de la app servidos desde el programa; nada fuera de la carpeta app.
  protocol.handle(ESQUEMA, req => {
    const ruta = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const archivo = path.normalize(path.join(RAIZ, ruta));
    if (!archivo.startsWith(RAIZ)) return new Response('No permitido', { status: 403 });
    return net.fetch(pathToFileURL(archivo).toString());
  });
  // La app no pide cámara, micrófono, ubicación ni notificaciones.
  session.defaultSession.setPermissionRequestHandler((_wc, _permiso, responder) => responder(false));
  ventana();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) ventana(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
// Una sola instancia abierta.
if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
