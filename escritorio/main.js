// SaVetia para computador (Windows, Mac, Linux).
// Abre la misma app web desde los archivos del programa, sin depender de ningún sitio web.
// Seguridad: sin acceso de la página a Node, contexto aislado, sandbox, y solo se abren en el navegador los enlaces externos.
const { app, BrowserWindow, protocol, net, shell, session, ipcMain, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ESQUEMA = 'appvet';
protocol.registerSchemesAsPrivileged([{ scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const RAIZ = path.join(__dirname, 'app');
const EXTERNOS = /^(https:\/\/(wa\.me|api\.whatsapp\.com|www\.google\.com\/maps)|mailto:|tel:)/;

function ventana() {
  const w = new BrowserWindow({
    width: 1280, height: 820, minWidth: 360, minHeight: 560, title: 'SaVetia', backgroundColor: '#fdfcfa',
    icon: path.join(RAIZ, 'iconos', 'icono-512.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: true, preload: path.join(__dirname, 'preload.js') }
  });
  // Enlaces externos (WhatsApp, sitio de la clínica, correo, teléfono): en el navegador del equipo, nunca dentro de la app.
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?:|mailto:|tel:)/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ESQUEMA + '://')) return;
    e.preventDefault(); if (/^(https?:|mailto:|tel:)/.test(url) || EXTERNOS.test(url)) shell.openExternal(url);
  });
  w.loadURL(`${ESQUEMA}://app/index.html`);
}

// Cuentas recordadas en este equipo: correo y contraseña cifrada con safeStorage (DPAPI en Windows, Llavero en Mac).
// Solo se guardan si la persona lo pide al entrar; nunca salen del equipo.
const ARCHIVO_CUENTAS = () => path.join(app.getPath('userData'), 'cuentas.json');
const leerCuentas = () => { try { return JSON.parse(fs.readFileSync(ARCHIVO_CUENTAS(), 'utf8')); } catch { return {}; } };
const escribirCuentas = c => fs.writeFileSync(ARCHIVO_CUENTAS(), JSON.stringify(c), { mode: 0o600 });
const desdeApp = e => e.senderFrame && e.senderFrame.url.startsWith(ESQUEMA + '://');
function registrarCuentas() {
  ipcMain.handle('cuentas:disponible', e => desdeApp(e) && safeStorage.isEncryptionAvailable());
  ipcMain.handle('cuentas:listar', e => desdeApp(e) ? Object.keys(leerCuentas()).sort() : []);
  ipcMain.handle('cuentas:clave', (e, correo) => {
    if (!desdeApp(e) || !safeStorage.isEncryptionAvailable()) return null;
    const c = leerCuentas()[correo.toLowerCase()];
    try { return c ? safeStorage.decryptString(Buffer.from(c, 'base64')) : null; } catch { return null; }
  });
  ipcMain.handle('cuentas:guardar', (e, correo, clave) => {
    if (!desdeApp(e) || !safeStorage.isEncryptionAvailable() || !correo || !clave || clave.length > 200) return false;
    const c = leerCuentas(); c[correo.toLowerCase()] = safeStorage.encryptString(clave).toString('base64'); escribirCuentas(c); return true;
  });
  ipcMain.handle('cuentas:olvidar', (e, correo) => { if (!desdeApp(e)) return false; const c = leerCuentas(); delete c[correo.toLowerCase()]; escribirCuentas(c); return true; });
}

app.whenReady().then(() => {
  registrarCuentas();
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
