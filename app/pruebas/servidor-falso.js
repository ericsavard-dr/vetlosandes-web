// Servidor falso mínimo con el comportamiento de PostgREST que usa la app (para probar sincronización).
const http = require('http');
const ahora = () => new Date().toISOString();
const firma = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const H = [['09:00','13:00'],['14:00','18:00']];
const db = {
  clinicas: [{ id: 'c1', nombre: 'Vet Prueba', direccion: 'Calle 1', ciudad: 'Los Andes', telefono: '123', correo: 'c@x.cl', minutos_cita: 30, zona: 'America/Santiago', actualizado: ahora() }],
  perfiles: [
    { id: 'u1', clinica_id: 'c1', nombre: 'Eric', correo: 'e@x.cl', rol: 'admin', agenda_nombre: 'Eric', horario: {1:H,2:H,3:H,4:H,5:H,6:H,0:H}, firma, rut: '1-9', titulo: 'MV', activo: true, actualizado: ahora() },
    { id: 'u2', clinica_id: 'c1', nombre: 'Arlette', correo: 'a@x.cl', rol: 'veterinario', agenda_nombre: 'Arlette', horario: {}, activo: true, actualizado: ahora() }],
  invitaciones: [], tutores: [{ id: 't1', clinica_id: 'c1', nombre: 'Camila', correo: 'cam@x.cl', telefono: '987654321', creado: ahora(), actualizado: ahora() }],
  pacientes: [{ id: 'p1', clinica_id: 'c1', tutor_id: 't1', nombre: 'Luna', especie: 'Perro', creado: ahora(), actualizado: ahora() }],
  consultas: [], vacunas: [], citas: [], documentos: [], borrados: []
};
let nb = 0; const llamadas = [];
const cumple = (f, x) => {
  const v = x[f.col];
  switch (f.op) {
    case 'eq': return String(v) === String(f.val); case 'neq': return String(v) !== String(f.val);
    case 'gt': return v > f.val; case 'gte': return v >= f.val; case 'lt': return v < f.val; case 'lte': return v <= f.val;
    case 'in': return f.val.map(String).includes(String(v)); case 'is': return v == null;
  } return true;
};
function q(b) {
  const T = db[b.tabla]; if (!T) return { error: { message: 'no table ' + b.tabla } };
  const filtrar = () => T.filter(x => b.filtros.every(f => cumple(f, x)));
  let out;
  if (b.accion === 'select') { out = filtrar(); if (b.orden) out.sort((a, c) => (a[b.orden] > c[b.orden] ? 1 : -1)); if (b.limite) out = out.slice(0, b.limite); }
  else if (b.accion === 'insert' || b.accion === 'upsert') {
    const filas = [].concat(b.datos).map(f => {
      const i = T.findIndex(x => x.id === f.id);
      if (i >= 0 && b.accion === 'upsert') { T[i] = { ...T[i], ...f, actualizado: ahora() }; return T[i]; }
      if (i >= 0) throw new Error('duplicate');
      const n = { clinica_id: 'c1', ...f, id: f.id || 'srv' + Math.random(), actualizado: ahora() };
      if (b.tabla === 'documentos') n.folio = T.filter(x => x.tipo === n.tipo).length + 1;
      T.push(n); return n;
    }); out = filas;
  } else if (b.accion === 'update') { out = filtrar().map(x => { Object.assign(x, b.datos, { actualizado: ahora() }); return x; }); }
  else if (b.accion === 'delete') { out = filtrar(); out.forEach(x => { T.splice(T.indexOf(x), 1); db.borrados.push({ id: ++nb, clinica_id: 'c1', tabla: b.tabla, fila_id: x.id, en: ahora() }); }); }
  if (b.uno) { if (out.length !== 1 && !b.quizas) return { error: { message: 'not single' } }; out = out[0] || null; }
  return { data: out, error: null };
}
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.end();
  let cuerpo = ''; req.on('data', c => cuerpo += c); req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    try {
      if (req.url === '/q') return res.end(JSON.stringify(q(JSON.parse(cuerpo))));
      if (req.url === '/fn') { const b = JSON.parse(cuerpo); llamadas.push({ id: b.documento_id, largo: (b.pdf_base64 || '').length }); const d = db.documentos.find(x => x.id === b.documento_id);
        return res.end(JSON.stringify({ data: { ok: true, para: [d?.contenido?.tutor?.correo].filter(Boolean) }, error: null })); }
      if (req.url === '/estado') return res.end(JSON.stringify({ db, llamadas }));
    } catch (e) { return res.end(JSON.stringify({ data: null, error: { message: e.message } })); }
    res.end('{}');
  });
}).listen(8799, () => console.log('fake listo'));
