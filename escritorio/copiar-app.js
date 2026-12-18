// Copia la app web (carpeta ../app) dentro del programa de escritorio, sin pruebas ni archivos del servidor.
const fs = require('fs'), path = require('path');
const origen = path.join(__dirname, '..', 'app'), destino = path.join(__dirname, 'app');
fs.rmSync(destino, { recursive: true, force: true });
fs.cpSync(origen, destino, { recursive: true, filter: f => !/[\\/](pruebas|supabase)([\\/]|$)|LEEME\.md$/.test(f) });
fs.copyFileSync(path.join(origen, 'iconos', 'icono-512.png'), path.join(__dirname, 'icono.png'));
console.log('App copiada en', destino);
