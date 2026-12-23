// Puente mínimo entre la app y el programa: solo para recordar cuentas en este equipo.
// Las contraseñas se guardan cifradas con la protección del sistema (Windows: DPAPI de tu usuario; Mac: Llavero).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('savetiaCuentas', {
  disponible: () => ipcRenderer.invoke('cuentas:disponible'),
  listar: () => ipcRenderer.invoke('cuentas:listar'),
  clave: correo => ipcRenderer.invoke('cuentas:clave', String(correo)),
  guardar: (correo, clave) => ipcRenderer.invoke('cuentas:guardar', String(correo), String(clave)),
  olvidar: correo => ipcRenderer.invoke('cuentas:olvidar', String(correo))
});
