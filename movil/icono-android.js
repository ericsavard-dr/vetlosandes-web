// Pone el ícono de la app en el proyecto Android (reemplaza el ícono por defecto de Capacitor).
const fs = require('fs'), path = require('path');
const res = path.join(__dirname, 'android', 'app', 'src', 'main', 'res');
const icono = path.join(__dirname, 'www', 'iconos', 'icono-512.png');
fs.rmSync(path.join(res, 'mipmap-anydpi-v26'), { recursive: true, force: true });
for (const d of fs.readdirSync(res).filter(d => d.startsWith('mipmap-'))) {
  for (const f of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    const p = path.join(res, d, f); if (fs.existsSync(p)) fs.copyFileSync(icono, p);
  }
}
console.log('Ícono listo');
