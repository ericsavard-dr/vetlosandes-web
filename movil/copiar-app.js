// Copia la app web (carpeta ../app) a www/, sin pruebas ni archivos del servidor.
const fs = require('fs'), path = require('path');
const origen = path.join(__dirname, '..', 'app'), destino = path.join(__dirname, 'www');
fs.rmSync(destino, { recursive: true, force: true });
fs.cpSync(origen, destino, { recursive: true, filter: f => !/[\\/](pruebas|supabase)([\\/]|$)|LEEME\.md$/.test(f) });
console.log('App copiada en', destino);
